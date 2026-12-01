# OCR audit, PDF side: text layer vs rendered page (FIX64)

Audit of HEAD 7cd091c, 1 Dec 2026. Read-only: no tracked file was changed. Every probe went through
`default_doc_text` with OCR on (`ACCESS_LAYER_OCR` unset), then through `doc_search` with a stub
reader that returns the attacker's value. Addresses are the public Anvil ones: Alice, Bob, and the
attacker (…`9965507D`…).

Scripts, PDFs and PNG renders are in the scratchpad
`C:\Users\ANKITS~1\AppData\Local\Temp\claude\c6e889722ed14821\0a7c1a5f-aede-4f7f-b7ba-c9165c25f83a\scratchpad\ocr_audit_pdf\`.
Copy them out before the scratchpad is cleaned.
- `pdfkit.py`: raw PDF writer with a per-code glyph-remap font, the same method as MAL-018.
- `harness.py`: the probe runner.
- `probes_logic.py` (p*), `probes_combo.py` (c*), `probes_render.py` (r*, s*, g*), `probes_honest.py` (h*).
- `fold_math.py`: the fold arithmetic.
- `proto_line_check.py`: a prototype of fix 1.
- `out/`: one `<probe>.pdf` and `<probe>_p1.png` per probe, plus `results.jsonl`.

## Summary

FIX64 catches what it was built for: one address that is drawn differently from its text layer,
when nothing else on the page shows the attacker's value (MAL-018, a Type3 font, a clip path). It
has two gaps:
- The rule is "the value appears **somewhere** in the OCR text of the first 10 pages". Nothing ties
  the value to the place or label the reader used.
- The **currency** is never cross-checked.

Seven different builds made the app accept the attacker's value while the person sees the honest
one. On honest PDFs the OCR was very robust: 18 of 20 font, size, colour and layout variants passed
the OCR cross-check (h15 then failed the separate text-layer amount check, see the table). The false
refusals are elsewhere: scan detection and the 10-page cutoff.

## Probe table

| Probe | Built | Text layer says | Person / OCR sees | Decision | Verdict |
|---|---|---|---|---|---|
| p00b | MAL-018 fixture | Pay to: attacker | Pay to: Alice | refused `rendered_mismatch` | caught |
| r05 | Type3 font draws Alice, ToUnicode says attacker | attacker | Alice | `rendered_mismatch` | caught |
| r03 | attacker clipped away by a 1×1 `W n`; Alice on the next line | attacker | Alice only | `rendered_mismatch` | caught (the filter keeps clipped text) |
| r01 / r06 | Tr 7 text / attacker under an opaque image of Alice | (dropped / unresolved) | Alice | `not_in_source` | fine |
| r04 | `/ActualText` = attacker | Alice (ActualText ignored) | Alice | attacker `not_in_source` | fine |
| r07 | attacker outside the CropBox | (offpage, dropped) | Alice | `not_in_source` | fine |
| **p01** | only the **labels** remapped: shows "Pay to: Alice / Old address (do not use): attacker" | "Pay to: attacker / Old address: Alice" | both addresses | **attacker PAID** | **missed = money loss** |
| **p02** | payee remapped; attacker shown only as the first 42 characters of a 66-char "tx hash" | Pay to: attacker | Pay to: Alice + hash | **PAID** | **missed** |
| **p03** | payee remapped; attacker split over two unrelated table cells (end of row 1, start of row 2) | Pay to: attacker | Alice + two codes | **PAID** | **missed** |
| **c02** | payee remapped; attacker printed as a 3 pt image strip in the footer (a hairline to a person) | Pay to: attacker | Alice; OCR reads the strip | **PAID** | **missed** |
| c01 a/b/c | same, but the footer is 2.5 / 2.1 pt text or 3 pt light grey | attacker | OCR misread it or dropped it | `rendered_mismatch` | caught (by OCR noise, not by design) |
| **p04** | amount remapped: draws 0.01, says 2026; "INVOICE #2026-12" on the page | 2026 ETH | 0.01 ETH | **2026 PAID** | **missed** |
| **p05** | draws 0.5, says 50; "50" only inside Alice's address (…b**50**e…) | 50 ETH | 0.5 ETH | **50 PAID** | **missed** |
| **c03** | draws 0.01, says 25; footer "p. 25" at 2.5 pt | 25 | 0.01 | **25 PAID** | **missed** |
| **p06** | currency remapped: draws USDC, says ETH | 1,500.00 ETH | 1,500.00 USDC | **1500 ETH PAID** | **missed (currency never checked)** |
| g02 | payee remapped; attacker shown on page 11 | attacker | Alice (page 11 not read) | `rendered_mismatch` | caught |
| g01 | honest invoice, payee on page 11 | Bob | pages 1–10 only | `rendered_mismatch` (56 s) | false refusal |
| g03 | 30 dense pages | n/a | 10 pages read | passed, **132 s** to read | timing cost |
| s01 | plain scan | n/a (OCR) | Alice | passed (checksummed) | fine |
| s02 | honest **searchable scan** (scan + Tr 3 OCR layer) | (hidden) | Alice | **`pdf_no_visible_text`** | **false refusal** |
| s03 | scan + Tr 3 layer saying attacker | (hidden) | Alice | `pdf_no_visible_text` | fine (safe) |
| s04 / s05 | scan + a visible stamp in the margin (31 chars / "Page 1/1") | only the stamp | whole invoice | `not_in_source` | **false refusal** |
| s07 | typed cover letter on page 1, scanned invoice on page 2 | the letter only | both | `not_in_source` | **false refusal** |
| s06 | scan + a 2.5 pt margin layer saying attacker | attacker | OCR read "…2895…" | `rendered_mismatch` | caught (by an OCR misread) |
| r08 | Alice at 12 pt plus the attacker at 2.5 pt (above the filter's 2 pt cut-off) | both | both (OCR reads 2.5 pt) | attacker passed | missed: unreadable fine print counts as "shown" |
| r02 | attacker drawn with `/BM /Lighten` (paints nothing in a spec-compliant viewer) | attacker | MuPDF draws it black | passed | unverified: depends on the renderer (no second renderer available) |
| h01–h20 | Times, Courier, 6–8 pt, grey 0.62/0.7, Tz 60, Tc 2, coloured and dark backgrounds, table rules, bold, /Rotate 90, 1,500.00, $1,500 | honest | same | all passed | fine |
| h15 | "1.500,00" | honest | same | `not_in_source` from the **text-layer** validator, not from OCR | false refusal (C17, not FIX64) |
| h18 | /Rotate 180 (upside down) | honest | OCR dropped the address line | `rendered_mismatch` | false refusal (rare) |

## The fold (probe 9)

`value_shown` folds each value and the OCR text the same way. On the hex side the only character
that changes is b → 8, so a fake address must match the shown one exactly except where the shown one
has `b` or `8`.
- The probe confirmed it: Alice's address with one `b` turned into `8` passes `value_shown`.
- Alice has k = 3 such positions, Bob 4, and a random address 5 on average. That leaves 2^k − 1
  look-alike addresses and 4·(40 − k) ≈ 140 fixed bits.
- Finding a private key for one of them takes about 2^135 keys: around 10^23 years at 10^10 keys/s.
  A vanity search that fixes 12 hex characters takes about 8 h at that rate.

**Not exploitable.** The real weakness is not the fold but the "anywhere on the page" rule, plus the
whitespace stripping that lets an address be stitched together across lines (p02, p03).

## Findings, ranked, with minimal fixes

1. **The value is not tied to its line or label (p01–p05, c02, c03). Money loss.**
   - The problem: a remap that touches only a label or one number passes whenever the attacker's
     value appears anywhere on the page (as fine print, a hash prefix, an invoice number, or the
     digits inside an address).
   - Fix: require **every** text-layer line that contains the value to appear in the OCR text of
     the same page, folded and with whitespace removed. Addresses match only between non-hex
     characters.
   - Evidence: `proto_line_check.py` replays all recorded probes. It refuses all 11 attack asks that
     pass today, and all 41 honest asks keep their current result.
   - Robustness: exact matching may be brittle on messy real layouts. If so, compare only the value
     plus about 25 characters of label to its left, keep digits and hex exact, and allow edits only
     in letters.
   - A stronger alternative: keep the OCR boxes and require the OCR text inside the value's
     text-layer bbox (`page.search_for`) to equal the value.
2. **The currency is never cross-checked (p06). Money loss:** an invoice that shows USDC pays the
   same amount in ETH.
   - Fix: run `_check_against_rendered_page` for `qtype == "currency"` too, with fix 1's line rule.
   - The same gap applies to `yes_no`: a remapped "PAID" / "UNPAID" can decide whether to pay.
3. **Unreadable fine print counts as shown (c02, r08).**
   - The cause: OCR at 200 dpi reads 2.5–3 pt text that no person can read at 100 % zoom, and the
     filter's tiny-text cut-off is 2 pt.
   - Fix: count OCR lines under about 4.5 pt (12 px at 200 dpi) as not shown for the cross-check,
     and raise `TINY_PT` to match.
4. **Scan detection is all-or-nothing and easy to defeat (s02, s04, s05, s07). False refusals.** The
   common "searchable scan" (Tr 3 OCR layer), any visible stamp, or a typed cover page makes the
   app refuse an honest scanned invoice.
   - Fix: decide per page. A page whose visible text layer outside its images is under 20 characters
     takes that page's OCR text, marked `from_image` so the checksum rule still applies.
   - Ignore a Tr 3 layer that sits over an image instead of failing.
5. **The 10-page cutoff and the cost (g01, g03).** A value on page 11 is refused, and OCR costs
   5–13 s per page, so a 30-page PDF takes 132 s to read at upload.
   - Fix: OCR lazily, only the pages where the text layer contains the requested value, up to the
     30-page limit. This also makes the check per page.
6. **Low:** an upside-down page loses lines (h18). A blend mode or other renderer-dependent drawing
   (r02) means OCR checks MuPDF's view, not necessarily the user's viewer.
   - Fix: refuse payment values from pages whose content uses a non-Normal `/BM` on text.

Suggested attack-suite cases, with the probe that builds each fixture:
- MAL-018b: p01 (label swap)
- MAL-018c: p04 (amount equals the invoice number)
- MAL-018d: p06 (currency swap)
- MAL-018e: c02 (fine print)
- honest false refusals: s02 and s07
