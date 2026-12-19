# ByWhen ship log

Every version below lists what changed and why. Peer notes are quoted word for word when a change comes from one.
Times are KST (UTC+9).
Repo versions run one ahead of the Merry Shipmas app: repo v2 was shipped there as app v1, v3 as app v2, v4 as app v3,
v5 as app v4, v6 as app v5, v7 as app v6.

## v7 (2026-12-20, an auto-debited bill was told to "pay by")

Peer note from @mukesh on app v4 (Merry Shipmas feedback, 2026-12-20 00:19 KST), word for word:
"Typed my own 한전 bill using 청구금액/납기일 labels plus a 자동이체 line, not a sample. It got ₩48,320, due 2026-12-26,
the ₩1,450 late difference, and quoted each source line. Nice trust receipt. One mismatch: the headline still says
"Pay on time / Pay by 12-26" while How to pay says it's auto-debited. For 자동이체 bills, lead with "Keep ₩48,320 in
your 신한 account by 12-26"."

- When the payment line is 자동이체 and the bill has a late amount, the headline is now "Keep the money in your account"
  and reads "Keep ₩48,320 in your 신한 account by 2026-12-26: this bill is paid by automatic debit. If the debit
  fails, after the deadline the bill becomes ₩49,770 (₩1,450 more)." In 中文 and Tiếng Việt too.
- The bank name comes only from the 자동이체 line (14 banks; 신한카드 is a card, not a bank account). With no bank name
  it says "your linked bank account". Giro and other bills keep "Pay by".
- Tests: 1 new engine test (EN, ZH, VI, no bank, card, giro unchanged); the browser test types an auto-debit bill.

## v6 (2026-12-20, the result card was still half English)

Why: in 中文 or Tiếng Việt mode the reply, the late-fee box and the glossary were translated, but the labels a reader
scans first were not: "Amount", "Due date", "Time left", "6 days left", "Trust receipt", the evidence lines and the
"I checked these numbers" box. A Vietnamese or Chinese reader had to read English to find the two numbers that matter.

- Every fixed label on the result card now follows the language picker: facts, days left ("Còn 6 ngày", "还剩 6 天"),
  trust receipt, evidence lines, suggested reply, how-to-pay source line, confirm box and reminder.
- Tests: the browser end-to-end test switches the electricity result to Tiếng Việt, then 中文, then back to English and
  checks the labels and the days-left text each time.

## v5 (2026-12-20, the "I will not guess" answer had to be retyped)

Peer note from @duc-34 on app v3 (Merry Shipmas feedback, 2026-12-19 23:49 KST), word for word:
"The incomplete sample was even better — it refused to guess, listed what's missing, and offered a safe next step. A
one-tap copy of that action line would make it complete."

(The same note quotes "₹1,842, due 28 Dec", which ByWhen never shows: the electricity sample reads ₩48,520. I asked the
tester where they saw it.)

- New "Copy reply" button on the suggested reply, for every result: OK, check-the-date, and the incomplete "I will not
  guess" answer. Labels in EN, 中文 and Tiếng Việt.
- On phones the facts grid now wraps to two columns, so the due date no longer splits across two lines.
- Tests: the browser end-to-end test copies the incomplete reply and reads it back from the clipboard.

## v4 (2026-12-20, a peer tester could not see where the amount came from)

Peer note from @john-2 on app v2 (Merry Shipmas feedback, 2026-12-19 23:36 KST), word for word:
"The electricity sample correctly separated ₩48,520 on time from ₩49,970 late, and the incomplete sample left both
fields blank. The Trust receipt showed the due-date source first; show the amount source beside the main amount too,
so I can verify both without expanding All evidence lines."

- The Korean line each number came from now sits right under the amount and under the due date ("from: 납기내 금액
  48,520원"), in English, 中文 and Tiếng Việt.
- The trust receipt shows the amount line and the due-date line together, without opening "All evidence lines".
- Fixed the English reply's article: "This looks like an electricity bill", not "a electricity bill".
- The static build now writes `docs/.nojekyll` itself.
- Tests: 31 Node tests (2 new), browser end-to-end test extended to the source lines and the reply wording; 30 prep
  checks and 6 browser tests pass.

## v3 (2026-12-19, most Korean bills are on paper)

Why: apartment 관리비 notices and 지로 electricity and gas slips arrive on paper, so there was no text to paste. The
paste box was the hardest step for a real user. v3 reads a photo of the bill, on the device.

- New "Photo of a paper bill" button (EN, 中文, Tiếng Việt). The photo is shrunk to about 2000 px on its long edge, turned
  to grayscale with a contrast stretch, then read with Tesseract.js 5.1.1 (Korean + English) in a Web Worker.
- The OCR library, its WebAssembly core and the language data are loaded from jsDelivr only when a photo is chosen,
  never on page load. About 7 MB the first time (6.85 MB measured); nothing is downloaded for pasted text. The photo
  itself is never sent anywhere.
- Progress is shown ("Reading your photo on this device… 42%"), the page stays usable, and only one photo is read at a
  time.
- New `normalizeOcrText` clean-up before the normal analysis: joins letter-spaced Hangul ("납 기 내 금 액") and split bill
  words, fixes O/0 and l/1 inside amounts and dates, and 48.520원 to 48,520원, only next to 원, KRW or ₩ and only when
  the result is a valid amount or calendar date. Anything it cannot justify (a bad digit grouping, a leading "l" that
  may be a table border) is left as read, and a missing amount or due date still gives the "I will not guess" answer.
- The recognised text goes into the paste box and gets the usual analysis, with a note above the result: "Read from
  your photo — check each number against the paper bill." The trust receipt still shows the source line of each number.
- If the CDN or OCR fails (offline, blocked), a friendly message suggests the phone's own text copy (iPhone Live Text,
  Google Lens "copy text") and pasting it.
- Tesseract.js defaults to "one block of text", which dropped the table cells of the test bill; the app now uses
  page-segmentation mode 4 (single column).
- Added the anonymous Merry Shipmas visit counter (one `u.js` line). It is blocked in every browser test.
- Tests: 29 Node tests (6 new, for the OCR clean-up), 30 prep checks unchanged, 6 browser tests (4 new). The online
  one draws a synthetic Korean bill, uploads it through the file input on the built static site and gets the on-time
  amount (48,520원) and the due date (2026-12-24) back. On this machine that took about 2 to 3 seconds including the
  first download. Only a synthetic bill has been tried so far, not real phone photos.

## v2 (2026-12-19, real Korean bills print two amounts)

Why: Korean utility and maintenance bills often print an on-time amount (납기내) and a bigger late amount (납기후).
v1 picked the largest number on the bill, so on those bills it showed the late amount. v2 reads the words around
each number.

- Picks the on-time amount (납기내 / 납부할 금액 / 청구금액 / 합계) over the late amount (납기후 / 연체), and over
  discounts and past arrears lines.
- New "Pay on time" warning: "after the deadline the bill becomes ₩49,970 (₩1,450 more)".
- Due date ignores usage periods (사용기간 11.01~11.30), issue dates and after-deadline dates.
- New "How to pay" card: auto-debit (자동이체), virtual account (가상계좌), bank transfer, giro (지로) or card, with
  the masked line it came from.
- New glossary: the Korean bill words found on your bill, explained in English, Chinese or Vietnamese.
- Copy-summary button; the calendar reminder now includes the late-fee and how-to-pay advice.
- Sample bills are dated relative to today, so "days left" is realistic whenever you open it. New electricity sample
  with a late fee.
- Fixed the static-site health check path so it works under a subpath.
- Tests: 23 Node tests (6 new), 12-case eval set unchanged and passing, browser end-to-end test extended to the new
  cards.

## v1 (2026-12-19, first public version)

- Paste Korean bill text and get amount, due date and days left.
- Trust receipt: the exact source line for each number, with account, phone, email and registration numbers masked.
- Replies in English, Chinese and Vietnamese. Missing amount or due date gives an "I will not guess" answer.
- Confirm checkbox, then a downloadable calendar reminder (.ics) 3 days before the due date.
- Four synthetic SAMPLE bills so anyone can try it in one click.
- Runs fully in the browser: nothing uploaded, stored or logged.
- Tests: 17 Node tests, 12-case eval set, validator spike.

## Next

- Try photo reading on real phone photos of real bills; so far only a synthetic bill has been read.
