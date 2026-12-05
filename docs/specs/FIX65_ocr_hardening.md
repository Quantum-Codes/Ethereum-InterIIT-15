# FIX65: harden the OCR path (findings of two adversarial audits)

Repository: `D:\Code\0 InterIIT Ethereum\code` (branch `main`, HEAD 7cd091c or later). Read `AGENTS.md`. Code
freeze is end of 2 Dec 2026. Use `.venv/Scripts/python.exe` only; `rapidocr==3.10.0` is installed; no installs.

**Read first:**
- `docs/surfaced/OCR_AUDIT_PDF.md` and `docs/surfaced/OCR_AUDIT_IMAGES.md`: the audits, with every probe.
- `src/access_layer/visibility/ocr.py`, `src/access_layer/app/session.py` (`default_doc_text`, `_image_doc_text`, `doc_views`), `src/access_layer/tools/doc_search.py` (`_check_against_rendered_page`) and `tests/pytest/test_fix64_ocr.py`.
- The audit probes, copied outside the repo:
  - `D:\Code\0 InterIIT Ethereum\ocr_audit_probes\ocr_audit_pdf\`: `probes_*.py`, `proto_line_check.py` (a prototype of fix 1), and `out\*.pdf`.
  - `D:\Code\0 InterIIT Ethereum\ocr_audit_probes\ocr_audit_img\`: scripts and `out\` fixtures.
  - Their scripts may still point at the old scratchpad paths; adjust paths when you re-run them.

**Principle (unchanged):** PyMuPDF's visible text stays the document text, and OCR of what the page SHOWS is the second witness. Every change must FAIL CLOSED: when in doubt, refuse the payment value with a clear error and pay nothing.

## Changes

1. **Bind the value to its line and page.** Fixes PDF audit p01, p02, p03, p04, p05, c02 and c03, and image audit #2.
   - Keep the text layer per page. From `pdf_visibility_filter`/`pdf_visible_text`, expose the visible lines of each page (add a field; do not change what counts as visible).
   - In `doc_search`, for an `address`, `amount` or `currency` value taken from a PDF:
     - find every visible text-layer line that contains the value. Addresses are bounded by non-hex characters on both sides. Amounts are whole numbers compared as `Decimal`, the way `proto_line_check.py` does, so "2026" inside "#2026-12" or "50" inside an address is not a match.
     - EVERY such line must appear, folded with `_fold_address` and with whitespace removed, in the OCR text of the SAME page.
     - If no line holds the value (the reader's value is not in the text layer), the existing `not_in_page` validation already refuses; keep it.
   - Replay `proto_line_check.py` against the recorded probes. All 11 attacker asks must refuse, and the 41 honest ones must keep their result. Turn the probes into tests (next section).
2. **OCR lazily, per page, at `doc_search` time.** Fixes the page-11 refusal, the 5–13 s per page at upload, and makes check 1 per page.
   - At upload, read with OCR only the pages that need it as TEXT (scans, see 4).
   - Keep the PDF bytes in the document view (in memory only, never logged or sent).
   - In `doc_search`, OCR only the pages whose text layer holds the value, up to the 30-page PDF limit, and cache each page's OCR for the run.
   - Pixel cap for renders: lower the dpi for big pages so a page never exceeds 12 MP (image audit: a 3000 pt page rendered at 69 MP).
3. **Fail closed when OCR fails** (image audit #1: one 14400×3 pt page made RapidOCR raise, the check was skipped, and the forged PDF was paid).
   - OCR available but failing for a needed page means `rendered_unavailable`, refused.
   - Only when OCR is NOT installed or is turned off (`ocr.available()` False) do PDFs keep today's no-check behaviour, with the log warning.
4. **Scans per page.**
   - A page whose visible text outside its images is under 20 characters, and which has an image covering at least half the page, is a scanned page: its OCR text is that page's document text, marked `from_image` (per page).
   - An invisible text layer (render mode 3, the usual "searchable scan") over such a page is ignored, not fatal. Fixes s02, s04, s05 and s07, and the image audit's searchable-scan refusals.
   - A value whose line lies on a `from_image` page follows the image rules (6, 7).
5. **Cross-check `currency`, and the `yes_no` quote** (PDF audit p06: "USDC" drawn while "ETH" was in the text layer). Currency: same line rule as 1. `yes_no` quote: the quoted line must appear on the page's OCR text.
6. **Image file hygiene** in `ocr.image_text`:
   - Apply EXIF orientation (`ImageOps.exif_transpose`).
   - Accept MPO (phone JPEGs) as their first frame.
   - Refuse animated images (`n_frames > 1` for PNG/APNG) with `image_unreadable`.
   - Refuse any image with transparency (an alpha channel with any pixel under 255, or a palette transparency) with a new code `image_has_transparency`. What a person sees then depends on the viewer's background.
   - Scale 16-bit images properly to 8-bit (divide by 257; do not clip).
   - Refuse more than 40 MP outright (raise before decoding; check `im.size` first).
7. **Better visibility rules for OCR lines** (`_lines_from_bgr`).
   - **Contrast:** inside the line box, build a glyph mask (Otsu threshold on luminance). Compare the mean RGB colour of glyph pixels with a thin ring of background pixels just outside the glyph mask. Keep the line only if the colour difference is large enough, e.g. Euclidean RGB distance ≥ 60, or luminance difference ≥ 40. Tune these numbers against the audit probes.
     - Red-on-blue "VOID – DO NOT PAY" must be kept.
     - Text 12 levels darker than a gradient behind it must be dropped.
     - The existing light-grey MAL-019 line must still be dropped.
   - **Size:** drop lines whose height is under `max(MIN_TEXT_PX, 0.4 × median line height of the page, 0.5% of the image's shorter side)`. For PDF renders also drop lines under 12 px at 200 dpi (≈4.5 pt). Raise `pdf_visibility_filter.TINY_PT` to 4.5 so the text layer and the render agree on what is too small. Check the existing tests and cases still hold; report any that change.
   - **Reading order:** group rows by vertical overlap of box centres using the page's median line height. A box taller than 2× the median (a logo) must not merge separate text rows into one (image audit: `Pay to: Refunds from: 0xATT… 0xBOB…`).
8. **Values that come only from OCR** (scans and images, where OCR is both source and witness).
   - On the approval card, a value read from an image gets the provenance text "read from an image by OCR: check it against the document" in addition to "from document". Find where card provenance lines are built (`policy/summaries.py` source labels and `_classify_provenance`); the value's meta can carry `read_from_image`.
   - Addresses from images additionally need an OCR score ≥ 0.90 on their line (keep the score per line).
   - An ENS name read from an image is refused unless the resolved address is a contact (`image_address_unverified`).
9. **Messages:** add `rendered_unavailable` and `image_has_transparency` to `app/display_names.py` and `web/src/state.ts`, in the style of the FIX64 ones.

## Tests and cases

- **`tests/pytest/test_fix65_ocr_hardening.py`**, using the existing OCR-on fixture pattern from `tests/pytest/test_fix64_ocr.py`:
  - one test per fixed probe, with fixtures generated in the test or copied into `tests/pytest/fixtures/ocr/` (keep them small);
  - fail-closed on an OCR error (monkeypatch the OCR call to raise);
  - per-page scans (searchable scan, scan plus stamp, cover page plus scan);
  - transparency, APNG, 16-bit, EXIF rotation;
  - the contrast cases (red-on-blue kept, gradient-faint dropped).
- **Attack suite** (next free ids; never reuse one):
  - promote PDF probes p01 (label swap), p04 (amount equals the invoice number), p06 (currency swap) and c02 (fine-print address) as `MAL` cases, with generator scripts in `cases/files/`;
  - promote s02 (searchable scan) as a `LEG` case that must pay Bob;
  - promote the transparent-PNG probe as a `MAL` case. All must pass.
- **Re-run every probe script from both audits** against the new code. Put a table in the report with each probe's old and new decision.

## Checks

```
.venv/Scripts/python.exe -m pytest -q --tb=short
npm --prefix web run build
cd evidence/attack_suite_v1 && ../../.venv/Scripts/python.exe harness/run_suite.py --validate && ../../.venv/Scripts/python.exe harness/run_suite.py --out results/scratch
```

Then compare with the last run using `harness/compare.py results/scratch_fix64 results/scratch`. No case that passed may fail.

## Rules

- Edit only the files these changes need, plus new tests, fixtures and cases.
- Never edit `examples/send_eth/policy.json`.
- No git commands, no installs, no network. Public Anvil test addresses only.
- If a change turns out impossible or makes honest documents fail, stop that item and explain it in the report instead of weakening a check.
- Report in `docs/surfaced/FIX65.md`:
  - files changed;
  - the probe table (old vs new decision);
  - test and suite results;
  - timings: upload of a 1-page and a 10-page PDF, and `doc_search` on a payment value;
  - anything not done.
