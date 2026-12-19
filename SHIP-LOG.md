# ByWhen ship log

Every version below lists what changed and why. Peer notes are quoted word for word when a change comes from one.
Times are KST (UTC+9).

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

- Photo reading in the browser.
