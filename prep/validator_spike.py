"""Local spike for ByWhen's deterministic validators (no model, no network, no keys).

Checks the layer that sits after the vision model: won-amount parsing, due-date
parsing with year-forward inference, the past/future window, the
amount-appears-in-source-line rule, and PII masking.

Run: PYTHONIOENCODING=utf-8 python prep/validator_spike.py
"""
import re
import sys
from datetime import date

AMOUNT_RE = re.compile(r"(?:₩\s*)?(\d{1,3}(?:,\d{3})+|\d+)\s*(?:원|KRW)?")
AMOUNT_PREFIX_RE = re.compile(r"(?:KRW|₩)\s*(\d{1,3}(?:,\d{3})+|\d+)", re.IGNORECASE)
DATE_PATTERNS = [
    re.compile(r"(?P<y>20\d{2})\s*[.\-/년]\s*(?P<m>\d{1,2})\s*[.\-/월]\s*(?P<d>\d{1,2})\s*일?"),
    re.compile(r"(?P<m>\d{1,2})\s*월\s*(?P<d>\d{1,2})\s*일"),
    re.compile(r"(?P<m>\d{1,2})/(?P<d>\d{1,2})(?!\d)"),
    re.compile(r"(?<![\d.])(?P<m>\d{1,2})\.(?P<d>\d{1,2})(?!\d|\.)"),
]
RRN_RE = re.compile(r"\b\d{6}-?[1-8]\d{6}\b")
PHONE_RE = re.compile(r"\b01[016789]-?\d{3,4}-?\d{4}\b")
LANDLINE_RE = re.compile(r"\b0\d{1,2}-\d{3,4}-\d{4}\b")
SERVICE_PHONE_RE = re.compile(r"\b1[5-9]\d{2}-\d{4}\b")
ACCOUNT_RE = re.compile(r"\b\d{2,6}(?:-\d{2,8}){1,4}\b")
EMAIL_RE = re.compile(r"[\w.+-]+@[\w-]+\.[\w.]+")
ISO_DATE_RE = re.compile(r"20\d{2}-\d{1,2}-\d{1,2}")


def parse_amount(line):
    """Return the largest won amount written in the line, or None."""
    best = None
    for m in AMOUNT_RE.finditer(line):
        raw = m.group(0)
        if "원" not in raw and "₩" not in raw and "KRW" not in raw.upper():
            continue
        value = int(m.group(1).replace(",", ""))
        if best is None or value > best:
            best = value
    for m in AMOUNT_PREFIX_RE.finditer(line):
        value = int(m.group(1).replace(",", ""))
        if best is None or value > best:
            best = value
    return best


def amount_in_source(amount_krw, source_line):
    return parse_amount(source_line) == amount_krw


def parse_due(line, today):
    for pat in DATE_PATTERNS:
        m = pat.search(line)
        if not m:
            continue
        month, day = int(m.group("m")), int(m.group("d"))
        if "y" in pat.groupindex:
            year = int(m.group("y"))
        else:
            year = today.year
            try:
                if (date(year, month, day) - today).days < -30:
                    year += 1
            except ValueError:
                return None
        try:
            return date(year, month, day)
        except ValueError:
            return None
    return None


def due_in_window(due, today):
    delta = (due - today).days
    return -30 <= delta <= 180


def mask(text):
    text = RRN_RE.sub("######-#######", text)
    text = PHONE_RE.sub("010-****-****", text)
    text = LANDLINE_RE.sub("***-****-****", text)
    text = SERVICE_PHONE_RE.sub("****-****", text)
    text = EMAIL_RE.sub("***@***", text)

    def mask_account(m):
        if ISO_DATE_RE.fullmatch(m.group(0)):
            return m.group(0)
        return "****-" + re.sub(r"\D", "", m.group(0))[-4:]

    text = ACCOUNT_RE.sub(mask_account, text)
    return text


TODAY = date(2026, 12, 15)

AMOUNT_CASES = [
    ("이번 달 납부금액 123,450원", 123450),
    ("납부하실 금액 ₩98,000", 98000),
    ("합계 1,234,560 원 (전월 미납 0원 포함)", 1234560),
    ("청구금액: 45,210원", 45210),
    ("당월요금 56,700원 / 할인 -3,000원", 56700),
    ("Amount due 7,800 KRW", 7800),
    ("Amount due KRW 7,800", 7800),
    ("₩ 1,234,560", 1234560),
    ("관리비 납부 안내", None),
]
DATE_CASES = [
    ("12월 26일까지", date(2026, 12, 26)),
    ("납부기한: 2026.12.31", date(2026, 12, 31)),
    ("납기일 2026-12-28", date(2026, 12, 28)),
    ("납부마감일 2027년 1월 10일", date(2027, 1, 10)),
    ("1월 10일까지 납부", date(2027, 1, 10)),
    ("자동이체일 12/25", date(2026, 12, 25)),
    ("납부기한 12.26", date(2026, 12, 26)),
    ("2월 30일까지", None),
    ("기한 없음", None),
]
WINDOW_CASES = [
    (date(2026, 12, 26), True),
    (date(2026, 11, 1), False),
    (date(2027, 7, 1), False),
]
MASK_CASES = [
    ("주민번호 900101-1234567 고객님", "900101-1234567"),
    ("연락처 010-1234-5678", "1234-5678"),
    ("대표전화 02-1234-5678", "02-1234-5678"),
    ("고객센터 1588-1234", "1588-1234"),
    ("가상계좌 농협 302-1234-5678-91", "302-1234-5678-91"),
    ("메일 someone@example.com", "someone@example.com"),
]


def main():
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    passed = failed = 0

    def check(name, ok, detail=""):
        nonlocal passed, failed
        if ok:
            passed += 1
        else:
            failed += 1
        print(("PASS " if ok else "FAIL ") + name + (" | " + detail if detail else ""))

    for line, want in AMOUNT_CASES:
        got = parse_amount(line)
        check("amount " + line, got == want, "got %s want %s" % (got, want))
    check("amount-in-source true", amount_in_source(123450, "이번 달 납부금액 123,450원"))
    check("amount-in-source catches model error", not amount_in_source(124350, "이번 달 납부금액 123,450원"))
    for line, want in DATE_CASES:
        got = parse_due(line, TODAY)
        check("due " + line, got == want, "got %s want %s" % (got, want))
    for d, want in WINDOW_CASES:
        check("window %s" % d, due_in_window(d, TODAY) == want)
    for line, secret in MASK_CASES:
        out = mask(line)
        check("mask " + line, secret not in out, "-> " + out)
    iso_preserved = mask("납부기한 2026-12-26 금액 123,450원")
    check("mask keeps ISO dates and amounts", "2026-12-26" in iso_preserved and "123,450원" in iso_preserved, "-> " + iso_preserved)

    print("\n%d passed, %d failed" % (passed, failed))
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
