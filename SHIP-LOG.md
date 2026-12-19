# ByWhen ship log

Every version below lists what changed and why. Peer notes are quoted word for word when a change comes from one.
Times are KST (UTC+9).

## v1 (2026-12-19, first public version)

- Paste Korean bill text and get amount, due date and days left.
- Trust receipt: the exact source line for each number, with account, phone, email and registration numbers masked.
- Replies in English, Chinese and Vietnamese. Missing amount or due date gives an "I will not guess" answer.
- Confirm checkbox, then a downloadable calendar reminder (.ics) 3 days before the due date.
- Four synthetic SAMPLE bills so anyone can try it in one click.
- Runs fully in the browser: nothing uploaded, stored or logged.
- Tests: 17 Node tests, 12-case eval set, validator spike.

## Next

- Pick the on-time amount (납기내) over the late amount (납기후) on bills that print both.
- Photo reading in the browser.
