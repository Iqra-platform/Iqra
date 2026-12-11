# Book format support

Which PDF and EPUB variants Iqra reads, with a focus on Arabic and English. Shares are rough estimates, not measurements; [#75](https://github.com/Iqra-platform/Iqra/issues/75) tracks building a fixture set to confirm them. Effort uses the backlog's 1–10 scale.

Hand-test books for these variants live in [`app/e2e/fixtures/test-books/`](../../../app/e2e/fixtures/test-books), and each one states its expected result on its first page. [`app/e2e/test-books.spec.ts`](../../../app/e2e/test-books.spec.ts) imports them in the browser suite. To change them, edit `make-test-books.mjs` and rerun it from `app/`.

## Text encodings

| Variant | Status | Share (estimate) | Effort |
|---|---|---|---|
| EPUB in UTF-8 | Supported | ~97% of EPUBs | — |
| EPUB in UTF-16 (BOM or `<?xml … encoding="UTF-16"?>`) | Supported (`decodeMarkup`) | <1% | — |
| EPUB in a declared legacy code page (Windows-1256, ISO-8859-6, Windows-1252) | Supported (`decodeMarkup`) | 1–2% of Arabic EPUBs | — |
| PDF text with a ToUnicode map | Supported (pdf.js) | Most PDFs | — |
| Arabic presentation forms in the PDF text layer | Supported (`normalizeArabicForms`) | Common in Word exports | — |
| Arabic PDF text stored in visual order | Supported (`reader/arabic-text.ts`) | 5–10% of Arabic PDFs | — |
| Legacy non-Unicode Arabic fonts (ArabicXT and old typesetting fonts) | Partial: pages render, but search and selection get garbled text. One known font encoding is repaired. | 5–15% of Arabic text PDFs | 8 |

## PDF variants

| Variant | Status | Share (estimate) | Effort |
|---|---|---|---|
| Scans without a text layer | Display only; no search, selection or translation | 30–50% of Arabic PDFs, 10–15% of English | 8–9 (OCR, [#75](https://github.com/Iqra-platform/Iqra/issues/75)) |
| Scans with a hidden OCR layer | Supported | Common | — |
| CID fonts with Identity-H | Supported | Common in Arabic | — |
| CID fonts with predefined Adobe CMaps (CJK quotations) | Supported: CMaps ship in `assets/pdfjs/cmaps/` | <1% | — |
| Latin standard-14 fonts not embedded (Times, Helvetica, Courier) | Supported: standard fonts ship in `assets/pdfjs/standard_fonts/` | 1–3% | — |
| Arabic fonts not embedded | Partial: the text layer is correct, but pages render letters unjoined, because pdf.js draws each glyph with a fallback font. | 1–3% | 7 |
| JBIG2, JPX and CCITT images; ICC colour | Supported (wasm decoders) | Common in scans | — |
| Password-protected | Not supported | <1% | 3 |

## EPUB features

| Feature | Status | Share (estimate) | Effort |
|---|---|---|---|
| Media overlays (read-aloud audio) | Text opens; audio is ignored | <1% | — |
| Publisher CSS and embedded fonts | Removed; Iqra's own typography is applied | Nearly every book | 5–6 |
| Fixed layout (children's books, comics) | Rejected | 2–5% | 6 |
| MathML | Supported: presentation MathML with layout attributes only; annotations dropped (`epub/chapter.ts`) | 1–2% | — |
| Quranic text in reflowed EPUBs | Supported: verses inside ﴿ ﴾ and elements with Quranic annotation signs use the bundled Amiri Quran font (`epub/chapter.ts`) | Religious texts | — |
| Font obfuscation (IDPF and Adobe) | Accepted | Common | — |
| DRM (Adobe ADEPT, Readium LCP, Kindle) | Rejected by design | Store purchases | 9+ |

## Arabic script handling

These are supported in display, search and selection:
- tashkeel;
- tatweel, including the U+0467 stretch glyph;
- lam-alef ligatures;
- hamza, alef maqsura and ta marbuta folding;
- Persian and Urdu letters;
- Arabic-Indic and Persian digits;
- mixed-direction text through `dir` and `lang`;
- right-to-left page progression.
