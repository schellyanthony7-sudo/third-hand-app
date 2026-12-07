# Card reader (third-party, self-hosted)

Used only by the Shop Rolodex business-card scanner (`cardscan.js`). Loaded only when a card is scanned.
Everything runs on the phone; no image or text is sent anywhere.

| File | From | License |
|---|---|---|
| tesseract.min.js, worker.min.js | tesseract.js 7.0.0 (npm, dist/, source-map comment removed) | Apache-2.0 — LICENSE-tesseract.js.txt |
| tesseract-core-*-lstm.wasm.js | tesseract.js-core 7.0.0 (Tesseract OCR compiled to WebAssembly) | Apache-2.0 — LICENSE-tesseract.js-core.txt |
| eng.traineddata.gz | @tesseract.js-data/eng 1.0.0, 4.0.0_best_int (from tesseract-ocr/tessdata) | Apache-2.0 (Tesseract OCR / Google) |

Bundled third-party notices inside the minified files are listed in THIRD-PARTY-NOTICES-bundled.txt
(regenerator-runtime MIT, buffer MIT, ieee754 BSD-3-Clause, zlib.js MIT).
