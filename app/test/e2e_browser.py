"""Real-browser end-to-end test for the ByWhen local prototype.

Starts app/server.mjs on a free local port, drives app/public in headless
Chromium via Playwright, checks the full bill -> reply -> confirm -> .ics flow
and the incomplete-bill path. Run: python -m unittest discover -s app/test -p "e2e_*.py" -v
"""
import os
import pathlib
import socket
import subprocess
import sys
import time
import unittest
import urllib.request

from bywhen_pw import block_counter, is_counter_noise
from playwright.sync_api import sync_playwright

APP_DIR = pathlib.Path(__file__).resolve().parents[1]


def free_port():
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        return sock.getsockname()[1]


def wait_health(base, timeout=8.0):
    deadline = time.time() + timeout
    last_err = None
    while time.time() < deadline:
        try:
            with urllib.request.urlopen(base + "/api/health", timeout=1) as res:
                if res.status == 200:
                    return
        except Exception as exc:  # server may still be starting
            last_err = exc
        time.sleep(0.1)
    raise RuntimeError(f"server did not start: {last_err}")


class BrowserFlowTests(unittest.TestCase):
    def test_full_bill_flow_in_real_browser(self):
        port = free_port()
        env = dict(os.environ, PORT=str(port), HOST="127.0.0.1")
        proc = subprocess.Popen(
            ["node", "server.mjs"],
            cwd=APP_DIR,
            env=env,
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            text=True,
            encoding="utf-8",
            errors="replace",
        )
        base = f"http://127.0.0.1:{port}"
        try:
            wait_health(base)
            with sync_playwright() as p:
                browser = p.chromium.launch(headless=True)
                page = browser.new_page(accept_downloads=True, permissions=["clipboard-read", "clipboard-write"])
                block_counter(page)
                errors = []
                page.on("pageerror", lambda exc: errors.append(f"pageerror: {exc}"))
                page.on("console", lambda msg: errors.append(f"console: {msg.text}") if msg.type == "error" and not is_counter_noise(msg) else None)
                page.goto(base + "/?today=2026-12-18")
                page.wait_for_function("document.getElementById('mode-badge').textContent.includes('Local server online')")

                page.click('[data-sample="maintenance"]')
                page.wait_for_selector("#result:not([hidden])")
                self.assertEqual(page.inner_text("#status-pill"), "OK")
                self.assertEqual(page.inner_text("#fact-amount"), "₩123,450")
                self.assertEqual(page.inner_text("#fact-due"), "2026-12-26")
                self.assertEqual(page.inner_text("#fact-days"), "8 days left")
                self.assertIn("12월 26일", page.inner_text("#evidence-primary"))
                page.click("#evidence-more summary")
                receipt = page.inner_text("#receipt")
                self.assertIn("Amount line: 이번 달 납부금액 123,450원", receipt)
                self.assertIn("Due line: 납부기한 12월 26일", receipt)
                self.assertNotIn("302-1234-5678-91", page.content())
                reply = page.inner_text("#reply-text")
                self.assertIn("₩123,450", reply)
                self.assertIn("2026-12-26", reply)

                page.select_option("#lang", "zh")
                page.wait_for_function("document.getElementById('reply-text').textContent.includes('请确认')")
                self.assertEqual(page.inner_text("#fact-amount"), "₩123,450")
                page.select_option("#lang", "en")
                page.wait_for_function("document.getElementById('reply-text').textContent.includes('This looks like')")

                page.check("#confirm-check")
                page.wait_for_selector("#reminder-box:not([hidden])")
                self.assertIn("2026-12-23", page.inner_text("#reminder-text"))
                with page.expect_download() as download_info:
                    page.click("#ics-btn")
                download = download_info.value
                self.assertEqual(download.suggested_filename, "bywhen-reminder-2026-12-26.ics")
                ics = pathlib.Path(download.path()).read_text(encoding="utf-8")
                self.assertIn("BEGIN:VCALENDAR", ics)
                self.assertIn("DTSTART;VALUE=DATE:20261226", ics)
                self.assertIn("TRIGGER:-P3D", ics)
                self.assertIn("UID:bywhen-2026-12-26-123450@local.prototype", ics)
                self.assertIn("SUMMARY:Pay apartment maintenance bill ₩123\\,450 (due 2026-12-26)", ics)

                page.click('[data-sample="incomplete"]')
                page.wait_for_function("document.getElementById('status-pill').textContent === 'INCOMPLETE'")
                self.assertTrue(page.locator("#confirm-row").is_hidden())
                self.assertTrue(page.locator("#reminder-box").is_hidden())
                self.assertEqual(page.locator("#fact-amount").inner_text(), "—")
                self.assertEqual(page.locator("#fact-due").inner_text(), "—")
                # Peer feedback (@duc-34): the "will not guess" next step can be copied in one tap.
                self.assertTrue(page.locator("#copy-reply-btn").is_visible())
                page.click("#copy-reply-btn")
                page.wait_for_function("document.getElementById('copy-reply-btn').textContent === 'Copied'")
                copied = page.evaluate("navigator.clipboard.readText()")
                self.assertEqual(copied, page.inner_text("#reply-text"))
                self.assertIn("will not guess", copied)

                page.click('[data-sample="electricity"]')
                page.wait_for_function("document.getElementById('fact-amount').textContent === '₩48,520'")
                self.assertEqual(page.inner_text("#fact-due"), "2026-12-24")
                # Peer feedback (@john-2): the amount's source line is visible beside the amount, not only the due line.
                self.assertTrue(page.locator("#fact-amount-src").is_visible())
                self.assertIn("48,520원", page.inner_text("#fact-amount-src"))
                self.assertIn("2026.12.24", page.inner_text("#fact-due-src"))
                self.assertTrue(page.locator("#evidence-amount").is_visible())
                self.assertIn("48,520원", page.inner_text("#evidence-amount"))
                self.assertIn("2026.12.24", page.inner_text("#evidence-primary"))
                self.assertIn("This looks like an electricity bill", page.inner_text("#reply-text"))
                self.assertTrue(page.locator("#late-box").is_visible())
                late = page.inner_text("#late-text")
                self.assertIn("₩49,970", late)
                self.assertIn("₩1,450", late)
                self.assertTrue(page.locator("#pay-box").is_visible())
                self.assertIn("지로", page.inner_text("#pay-text"))
                terms = page.inner_text("#terms-list")
                for ko in ("납기내", "납기후", "사용기간", "납부기한"):
                    self.assertIn(ko, terms)

                # The whole result card follows the chosen language, not only the reply.
                page.select_option("#lang", "vi")
                page.wait_for_function("document.querySelector('[data-i18n=cAmount]').textContent === 'Số tiền'")
                self.assertRegex(page.inner_text("#fact-days"), r"^Còn \d+ ngày$")
                self.assertEqual(page.locator("[data-i18n=cReceipt]").inner_text(), "Bằng chứng đối chiếu")
                self.assertIn("Dòng số tiền: ", page.locator("#evidence-list").text_content() or "")
                page.select_option("#lang", "zh")
                page.wait_for_function("document.querySelector('[data-i18n=cAmount]').textContent === '金额'")
                self.assertRegex(page.inner_text("#fact-days"), r"^还剩 \d+ 天$")
                page.select_option("#lang", "en")
                page.wait_for_function("document.querySelector('[data-i18n=cAmount]').textContent === 'Amount'")
                self.assertRegex(page.inner_text("#fact-days"), r"^\d+ days? left$")

                page.click('[data-sample="phone"]')
                page.wait_for_function("document.getElementById('fact-amount').textContent === '₩56,700'")
                self.assertTrue(page.locator("#late-box").is_hidden())
                self.assertIn("자동이체", page.inner_text("#pay-text"))
                self.assertNotIn("110-123-456789", page.content())

                # Peer feedback (@mukesh): an auto-debited bill leads with "keep the money in the account".
                page.fill("#bill-text", "전기요금 고지서\n납기내 금액 48,320원 / 납기후 금액 49,770원\n"
                          "납부기한 2026.12.30\n자동이체 신한은행 110-987-654321")
                page.click("#analyze-btn")
                page.wait_for_function("document.getElementById('fact-amount').textContent === '₩48,320'")
                self.assertTrue(page.locator("#late-box").is_visible())
                self.assertEqual(page.inner_text("#late-title"), "Keep the money in your account")
                self.assertIn("Keep ₩48,320 in your 신한 account by 2026-12-30", page.inner_text("#late-text"))
                page.select_option("#lang", "vi")
                page.wait_for_function("document.getElementById('late-title').textContent === 'Giữ đủ tiền trong tài khoản'")
                self.assertIn("tài khoản 신한", page.inner_text("#late-text"))
                page.select_option("#lang", "en")
                self.assertNotIn("110-987-654321", page.content())
                self.assertEqual(errors, [])
                browser.close()
        finally:
            proc.terminate()
            try:
                proc.wait(timeout=5)
            except subprocess.TimeoutExpired:
                proc.kill()


if __name__ == "__main__":
    unittest.main()
