"""Shared helpers for the Playwright tests.

The page carries one outside-user counter script (app.merryshipmas.com/u.js). Tests must never
reach it, so every Playwright test blocks that host; Chromium then logs one console error for the
aborted request, which is_counter_noise() recognises so the tests' "no console errors" checks
still mean what they say for everything else.
"""
import re

COUNTER_URL = re.compile(r"^https?://app\.merryshipmas\.com/")


def block_counter(page_or_context):
    page_or_context.route(COUNTER_URL, lambda route: route.abort())


def is_counter_noise(msg):
    return "app.merryshipmas.com" in (msg.location or {}).get("url", "")
