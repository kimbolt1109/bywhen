"""Real-browser tests for reading a paper bill from a photo (Tesseract.js, on the device).

Builds the static bundle, serves it locally and drives headless Chromium:
- offline checks: nothing OCR-related loads until a photo is chosen, labels follow the reply
  language, and a blocked CDN gives the friendly "use Live Text / Google Lens" message;
- online checks: a synthetic Korean bill is rendered to a PNG, uploaded through the file input,
  and the on-time amount and due date must be extracted. These skip, with a message, only when
  the jsDelivr CDN is unreachable.

Needs a Korean system font to draw the synthetic bill (Malgun Gothic on Windows, Noto Sans CJK KR
or Apple SD Gothic Neo elsewhere). Run: python -m unittest discover -s app/test -p "e2e_*.py" -v
"""
import collections
import functools
import http.client
import http.server
import pathlib
import re
import subprocess
import sys
import tempfile
import threading
import time
import unittest
import urllib.request

from bywhen_pw import block_counter
from e2e_static import QuietHandler, free_port
from playwright.sync_api import sync_playwright

APP_DIR = pathlib.Path(__file__).resolve().parents[1]
CDN = re.compile(r"^https://cdn\.jsdelivr\.net/")
CDN_PROBES = (
    "https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js",
    "https://cdn.jsdelivr.net/npm/tesseract.js-core@5.1.1/tesseract-core-simd-lstm.wasm.js",
    "https://cdn.jsdelivr.net/npm/@tesseract.js-data/kor/4.0.0_best_int/kor.traineddata.gz",
)
OCR_TIMEOUT_MS = 300_000

BILL_HTML = """<!doctype html><html lang="ko"><body style="margin:0;background:#888">
<div id="bill" style="width:820px;padding:28px 36px 30px;background:#f6f3ea;color:#111;
  font:22px/1.55 'Malgun Gothic','Apple SD Gothic Neo','Noto Sans CJK KR','Noto Sans KR',sans-serif">
  <div style="font-size:13px;letter-spacing:.18em;color:#444">SAMPLE · SYNTHETIC BILL</div>
  <div style="font-size:36px;font-weight:700;margin:2px 0 16px">전기요금 고지서</div>
  <table style="width:100%;border-collapse:collapse">
    <tr><td style="border:1px solid #333;padding:8px 12px;width:34%">사용기간</td>
        <td style="border:1px solid #333;padding:8px 12px">2026.11.01 ~ 2026.11.30</td></tr>
    <tr><td style="border:1px solid #333;padding:8px 12px">납기내 금액</td>
        <td style="border:1px solid #333;padding:8px 12px;font-size:28px;font-weight:700">48,520원</td></tr>
    <tr><td style="border:1px solid #333;padding:8px 12px">납기후 금액</td>
        <td style="border:1px solid #333;padding:8px 12px">49,970원</td></tr>
    <tr><td style="border:1px solid #333;padding:8px 12px">납부기한</td>
        <td style="border:1px solid #333;padding:8px 12px;font-weight:700">2026.12.24</td></tr>
    <tr><td style="border:1px solid #333;padding:8px 12px">가상계좌</td>
        <td style="border:1px solid #333;padding:8px 12px">국민은행 302-1234-5678-91</td></tr>
  </table>
  <div style="font-size:17px;margin-top:14px">지로 납부 가능 · 예금주 한국전력공사 (SAMPLE)</div>
</div></body></html>"""


def cdn_reachable():
    for url in CDN_PROBES:
        try:
            with urllib.request.urlopen(urllib.request.Request(url, method="HEAD"), timeout=10) as res:
                if res.status != 200:
                    return False
        except (OSError, http.client.HTTPException):
            return False
    return True


ONLINE = cdn_reachable()
SKIP_MESSAGE = "jsDelivr CDN is unreachable from this machine: online OCR test skipped"


class OcrTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        cls.dist = pathlib.Path(cls.tmp.name) / "dist"
        build = subprocess.run(
            [sys.executable, str(APP_DIR / "build_static.py"), "--out", str(cls.dist)],
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            check=False,
        )
        assert build.returncode == 0, build.stderr
        port = free_port()
        handler = functools.partial(QuietHandler, directory=str(cls.dist))
        cls.server = http.server.ThreadingHTTPServer(("127.0.0.1", port), handler)
        threading.Thread(target=cls.server.serve_forever, daemon=True).start()
        cls.base = f"http://127.0.0.1:{port}"
        cls.pw = sync_playwright().start()
        cls.browser = cls.pw.chromium.launch(headless=True)
        cls.bill_png = pathlib.Path(cls.tmp.name) / "bill.png"
        cls.tiny_png = pathlib.Path(cls.tmp.name) / "tiny.png"
        shot = cls.browser.new_page(viewport={"width": 900, "height": 700}, device_scale_factor=3)
        shot.set_content(BILL_HTML)
        shot.locator("#bill").screenshot(path=str(cls.bill_png))
        shot.set_content('<div id="t" style="width:120px;height:60px;background:#fff;font:20px sans-serif">tiny</div>')
        shot.locator("#t").screenshot(path=str(cls.tiny_png))
        shot.close()

    @classmethod
    def tearDownClass(cls):
        cls.browser.close()
        cls.pw.stop()
        cls.server.shutdown()
        cls.server.server_close()
        cls.tmp.cleanup()

    def new_page(self):
        context = self.browser.new_context(accept_downloads=True)
        self.addCleanup(context.close)
        block_counter(context)
        page = context.new_page()
        requests = []
        page.on("request", lambda req: requests.append(req))
        return context, page, requests

    def open(self, page):
        page.goto(self.base + "/?today=2026-12-18")
        page.wait_for_function("document.getElementById('mode-badge').textContent.includes('Runs in your browser')")

    def test_nothing_is_downloaded_until_a_photo_is_chosen_and_labels_follow_the_language(self):
        _context, page, requests = self.new_page()
        self.open(page)
        page.click('[data-sample="maintenance"]')
        page.wait_for_selector("#result:not([hidden])")
        page.wait_for_timeout(500)
        outside = [r.url for r in requests if not r.url.startswith(self.base)]
        self.assertEqual([u for u in outside if "jsdelivr" in u or "tesseract" in u.lower()], [])
        self.assertEqual(page.evaluate("typeof window.Tesseract"), "undefined")
        self.assertEqual(page.get_attribute("#photo-input", "accept"), "image/*")
        self.assertEqual(page.get_attribute("#photo-input", "capture"), "environment")
        self.assertEqual(page.inner_text("#photo-btn"), "Photo of a paper bill")
        self.assertIn("never uploaded", page.inner_text("#photo-hint"))
        self.assertTrue(page.locator("#photo-note").is_hidden())
        page.select_option("#lang", "zh")
        self.assertEqual(page.inner_text("#photo-btn"), "拍摄纸质账单")
        page.select_option("#lang", "vi")
        self.assertEqual(page.inner_text("#photo-btn"), "Chụp ảnh hóa đơn giấy")
        self.assertIn("không bao giờ được tải lên", page.inner_text("#photo-hint"))
        self.assertEqual(page.inner_text("#mode-badge"), "Runs in your browser · nothing uploaded")

    def test_blocked_cdn_shows_a_friendly_message_in_the_chosen_language_and_the_page_stays_usable(self):
        context, page, requests = self.new_page()
        context.route(CDN, lambda route: route.abort())
        self.open(page)
        page.select_option("#lang", "zh")
        page.set_input_files("#photo-input", str(self.tiny_png))
        page.wait_for_selector("#photo-status.error", timeout=60_000)
        text = page.inner_text("#photo-status-text")
        self.assertIn("实况文本", text)
        self.assertIn("Google Lens", text)
        self.assertIn("没有被上传", text)
        page.select_option("#lang", "en")
        text = page.inner_text("#photo-status-text")
        self.assertIn("Live Text", text)
        self.assertIn("Google Lens", text)
        self.assertIn("not uploaded", text)
        self.assertTrue(page.locator("#photo-btn").is_enabled())
        self.assertTrue(page.locator("#photo-note").is_hidden())
        page.fill("#bill-text", "이번 달 납부금액 123,450원\n납부기한 12월 26일")
        page.click("#analyze-btn")
        page.wait_for_selector("#result:not([hidden])")
        self.assertEqual(page.inner_text("#fact-amount"), "₩123,450")
        self.assertEqual(page.inner_text("#fact-due"), "2026-12-26")
        self.assertEqual([r.url for r in requests if r.method != "GET"], [])

    @unittest.skipUnless(ONLINE, SKIP_MESSAGE)
    def test_blocked_ocr_core_fails_with_the_friendly_message_instead_of_hanging(self):
        context, page, _requests = self.new_page()
        context.route(re.compile(r"^https://cdn\.jsdelivr\.net/npm/tesseract\.js-core"), lambda route: route.abort())
        self.open(page)
        page.set_input_files("#photo-input", str(self.tiny_png))
        page.wait_for_selector("#photo-status.error", timeout=120_000)
        self.assertIn("Live Text", page.inner_text("#photo-status-text"))
        self.assertTrue(page.locator("#photo-btn").is_enabled())

    @unittest.skipUnless(ONLINE, SKIP_MESSAGE)
    def test_photo_of_a_synthetic_korean_bill_is_read_on_the_device(self):
        _context, page, requests = self.new_page()
        finished = []
        page.on("requestfinished", lambda req: finished.append(req))
        errors = []
        page.on("pageerror", lambda exc: errors.append(f"pageerror: {exc}"))
        self.open(page)

        timings = []
        for attempt in ("first photo (cold: downloads the OCR tool and language data)", "same photo again (warm)"):
            started = time.perf_counter()
            page.set_input_files("#photo-input", str(self.bill_png))
            page.wait_for_selector("#photo-status:not([hidden])", timeout=30_000)
            self.assertTrue(page.locator("#photo-btn").is_disabled(), "only one OCR job at a time")
            progress = page.inner_text("#photo-status-text")
            self.assertTrue(progress, "progress text is shown")
            page.wait_for_function(
                "document.getElementById('photo-note') && !document.getElementById('photo-note').hidden "
                "&& document.getElementById('photo-status').hidden",
                timeout=OCR_TIMEOUT_MS,
            )
            timings.append((attempt, time.perf_counter() - started))
            ocr_text = page.input_value("#bill-text")
            amount = page.inner_text("#fact-amount")
            due = page.inner_text("#fact-due")
            self.assertEqual(amount, "₩48,520", f"on-time amount; OCR text was:\n{ocr_text}")
            self.assertEqual(due, "2026-12-24", f"due date; OCR text was:\n{ocr_text}")
            self.assertEqual(page.inner_text("#status-pill"), "OK")
            self.assertEqual(
                page.inner_text("#photo-note"),
                "Read from your photo — check each number against the paper bill.",
            )
            self.assertTrue(page.locator("#photo-btn").is_enabled())
            if attempt.startswith("first"):
                first_text, first_late = ocr_text, (page.locator("#late-box").is_visible(), page.inner_text("#late-text"))
                first_pay = (page.locator("#pay-box").is_visible(), page.inner_text("#pay-text"))
                first_evidence = page.inner_text("#evidence-primary")
                page.select_option("#lang", "zh")
                self.assertEqual(page.inner_text("#photo-note"), "从照片中识别——请对照纸质账单核对每个数字。")
                page.select_option("#lang", "en")

        # The trust receipt still shows the source line, and a sample resets the photo note.
        self.assertIn("2026", first_evidence)
        page.click('[data-sample="phone"]')
        page.wait_for_function("document.getElementById('fact-amount').textContent === '₩56,700'")
        self.assertTrue(page.locator("#photo-note").is_hidden())

        # Privacy: only this site and jsDelivr were contacted, only with GET, and nothing carried a body.
        hosts = {re.sub(r"^https?://([^/:]+).*$", r"\1", r.url) for r in requests if r.url.startswith("http")}
        self.assertLessEqual(hosts, {"127.0.0.1", "cdn.jsdelivr.net", "app.merryshipmas.com"}, hosts)
        self.assertEqual([(r.method, r.url) for r in requests if r.method != "GET"], [])
        self.assertEqual([r.url for r in requests if r.post_data], [])
        self.assertEqual(errors, [])

        sizes = {"library": 0, "ocr core (wasm)": 0, "language data": 0, "other cdn": 0}
        for req in finished:
            if not CDN.match(req.url):
                continue
            s = req.sizes()
            n = s["responseBodySize"] + s["responseHeadersSize"]
            if "traineddata" in req.url:
                sizes["language data"] += n
            elif "tesseract-core" in req.url:
                sizes["ocr core (wasm)"] += n
            elif "tesseract.js@" in req.url:
                sizes["library"] += n
            else:
                sizes["other cdn"] += n
        total = sum(sizes.values())
        cdn_counts = collections.Counter(r.url for r in requests if CDN.match(r.url))
        cdn_urls = sorted(cdn_counts)
        print("\n--- online OCR test report ---")
        print("OCR text (first photo):\n" + first_text)
        print(f"amount={amount} due={due}")
        print(f"late box: {first_late}")
        print(f"pay box: {first_pay}")
        for label, seconds in timings:
            print(f"{label}: {seconds:.1f} s from choosing the file to the result")
        for label, n in sizes.items():
            print(f"downloaded {label}: {n / 1e6:.2f} MB")
        print(f"downloaded total from jsDelivr: {total / 1e6:.2f} MB over {len(cdn_urls)} files")
        for url in cdn_urls:
            print(f"  {cdn_counts[url]}x {url}")
        print("--- end report ---")


if __name__ == "__main__":
    unittest.main()
