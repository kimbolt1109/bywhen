# ByWhen

**Translators tell you what a Korean bill says. ByWhen tells you what to do, by when.**

Paste the text of a Korean bill (apartment maintenance fee, phone bill, health insurance, utilities, local tax).
ByWhen answers the three questions a foreign resident in Korea actually has:

1. **How much?** the amount in won
2. **By when?** the due date and how many days are left
3. **Can I trust it?** the exact Korean line each number came from (the "trust receipt"), with account and phone numbers masked

It also tells you **how to pay** (auto-debit, virtual account, bank transfer, giro), warns you when the bill grows
after the deadline (납기내 vs 납기후), and explains the Korean words on your bill.

It replies in English, Chinese or Vietnamese, and after you confirm the numbers it gives you a calendar reminder 3 days
before the due date.

Live: https://kimbolt1109.github.io/bywhen/

## Privacy

Everything runs in your browser. The bill text is never uploaded, stored or logged. There is no account and no login.

## Honest limits

- Text only for now: paste or type the bill text. Photo reading is on the roadmap in [SHIP-LOG.md](SHIP-LOG.md).
- If the amount or due date is missing, ByWhen says so and does not guess.
- Sample bills are synthetic and marked SAMPLE.

## Run locally

```sh
node app/server.mjs          # http://127.0.0.1:8787
python app/build_static.py --out docs   # static bundle served by GitHub Pages
```

## Tests

```sh
node --test app/test/engine.test.mjs app/test/server.test.mjs
python -m unittest discover -s prep -p "test_*.py"
python -m unittest discover -s app/test -p "e2e_*.py"   # needs Playwright + Chromium
```

Built for Merry Shipmas 2026 (Open build).
