"""Real-browser test of the ByWhen static bundle (no Node server).

Builds app/dist, serves it with Python's static file server, and drives the
sample -> Vietnamese reply -> confirm -> .ics download flow in headless Chromium.
Run: python -m unittest discover -s app/test -p "e2e_*.py" -v
"""
import functools
import http.server
import json
import pathlib
import socket
import subprocess
import sys
import tempfile
import threading
import unittest

from bywhen_pw import block_counter, is_counter_noise
from playwright.sync_api import sync_playwright

APP_DIR = pathlib.Path(__file__).resolve().parents[1]


def free_port():
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        return sock.getsockname()[1]


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *_args):
        pass

    def guess_type(self, path):
        if str(path).replace("\\", "/").endswith("api/health"):
            return "application/json"
        return super().guess_type(path)


class StaticBundleTests(unittest.TestCase):
    def test_build_and_static_vi_flow(self):
        with tempfile.TemporaryDirectory() as tmp:
            dist = pathlib.Path(tmp) / "dist"
            build = subprocess.run(
                [sys.executable, str(APP_DIR / "build_static.py"), "--out", str(dist)],
                capture_output=True,
                text=True,
                encoding="utf-8",
                errors="replace",
            )
            self.assertEqual(build.returncode, 0, build.stderr)
            for name in ("index.html", "app.js", "styles.css", "engine.js", "api/health"):
                self.assertTrue((dist / name).exists(), name)
            self.assertNotIn('src="/engine.js"', (dist / "index.html").read_text(encoding="utf-8"))
            self.assertEqual(json.loads((dist / "api" / "health").read_text(encoding="utf-8"))["service"], "bywhen-static")

            port = free_port()
            handler = functools.partial(QuietHandler, directory=str(dist))
            server = http.server.ThreadingHTTPServer(("127.0.0.1", port), handler)
            thread = threading.Thread(target=server.serve_forever, daemon=True)
            thread.start()
            try:
                base = f"http://127.0.0.1:{port}"
                with sync_playwright() as p:
                    browser = p.chromium.launch(headless=True)
                    page = browser.new_page(accept_downloads=True)
                    block_counter(page)
                    errors = []
                    page.on("pageerror", lambda exc: errors.append(f"pageerror: {exc}"))
                    page.on("console", lambda msg: errors.append(f"console: {msg.text}") if msg.type == "error" and not is_counter_noise(msg) else None)
                    page.goto(base + "/?today=2026-12-18")
                    page.wait_for_function(
                        "document.getElementById('mode-badge').textContent.includes('Runs in your browser')"
                    )
                    page.click('[data-sample="maintenance"]')
                    page.wait_for_selector("#result:not([hidden])")
                    self.assertEqual(page.inner_text("#status-pill"), "OK")
                    self.assertEqual(page.inner_text("#fact-amount"), "₩123,450")

                    page.select_option("#lang", "vi")
                    page.wait_for_function("document.getElementById('reply-text').textContent.includes('Đây có vẻ là')")
                    reply = page.inner_text("#reply-text")
                    self.assertIn("₩123,450", reply)
                    self.assertIn("2026-12-26", reply)
                    self.assertIn("8 ngày", reply)

                    page.check("#confirm-check")
                    page.wait_for_selector("#reminder-box:not([hidden])")
                    self.assertIn("2026-12-23", page.inner_text("#reminder-text"))
                    with page.expect_download() as download_info:
                        page.click("#ics-btn")
                    ics = pathlib.Path(download_info.value.path()).read_text(encoding="utf-8")
                    self.assertIn("DTSTART;VALUE=DATE:20261226", ics)
                    self.assertIn("TRIGGER:-P3D", ics)
                    self.assertIn(
                        "SUMMARY:Thanh toán hóa đơn phí quản lý chung cư ₩123\\,450 (hạn 2026-12-26)",
                        ics,
                    )
                    self.assertEqual(errors, [])
                    browser.close()
            finally:
                server.shutdown()
                server.server_close()


if __name__ == "__main__":
    unittest.main()
