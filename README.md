# ByWhen

**Translators tell you what a Korean bill says. ByWhen tells you what to do, by when.**

Try it: https://kimbolt1109.github.io/bywhen/ · 49-second demo video: https://youtu.be/drJnumHM7Gk

Paste the text of a Korean bill (apartment maintenance fee, phone bill, health insurance, utilities, local tax), or
take a photo of the paper bill. ByWhen answers the three questions a foreign resident in Korea actually has:

1. **How much?** the amount in won
2. **By when?** the due date and how many days are left
3. **Can I trust it?** the exact Korean line each number came from (the "trust receipt"), with account and phone numbers masked

It also tells you **how to pay** (auto-debit, virtual account, bank transfer, giro), warns you when the bill grows
after the deadline (납기내 vs 납기후), and explains the Korean words on your bill.

It replies in English, Chinese or Vietnamese, and after you confirm the numbers it gives you a calendar reminder 3 days
before the due date.

Most Korean bills arrive on paper (apartment 관리비, 지로 electricity and gas slips), so there is a "Photo of a paper
bill" button. The photo is read on your device with OCR (Tesseract.js, Korean + English); the recognised text goes into
the paste box and goes through the same analysis, with a note above the result reminding you to check each number
against the paper bill.

Live: https://kimbolt1109.github.io/bywhen/

## Privacy

Everything runs in your browser. The photo and the bill text never leave your device: they are not uploaded, stored or
logged. There is no account and no login.

- **Photo reading downloads the OCR tool, not your photo.** The first time you choose a photo, your browser downloads
  the OCR library (Tesseract.js 5.1.1), its WebAssembly core and the Korean and English language data from the
  jsDelivr CDN (`cdn.jsdelivr.net`). I measured about 7 MB for that first photo (6.85 MB: 0.07 MB library, 2.25 MB OCR
  core, 4.53 MB language data, as transferred over the network). jsDelivr sees an ordinary download request from your
  IP address, like any CDN; it never receives the photo or the text. Your browser caches the language data afterwards.
  Nothing is downloaded when you only paste text. The photo is shrunk and converted to grayscale on a canvas in the
  page, then read by a Web Worker in the same page.
- **One anonymous visit counter.** The page loads `https://app.merryshipmas.com/u.js`, which counts visits for the Merry
  Shipmas hackathon. It keeps a random id in your browser's localStorage and sends only that id, the project name
  `bywhen` and the optional `tester_tag` URL parameter. It does not see bill text or photos (I read the script). It is
  blocked in every automated test.

## Honest limits

- Photo reading is OCR and can misread digits. Look at the note above the result and compare each number with the paper.
  It works best with a flat, sharp, well-lit photo of the whole bill. So far only a synthetic bill rendered on a screen
  has been read in tests, not real phone photos of real bills.
- The first photo needs internet (about 7 MB). Offline or blocked, you get a message that suggests your phone's own
  text copy (iPhone Live Text, Google Lens "copy text") and pasting it.
- On many Android phones the photo button opens the camera directly, because the file input asks for the rear camera.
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

The browser tests block `app.merryshipmas.com`. The photo test draws a synthetic Korean bill, uploads it through the file
input and checks the on-time amount and due date; it needs a Korean system font and internet access to jsDelivr, and
skips with a message when jsDelivr is unreachable.

Built for Merry Shipmas 2026 (Open build).
