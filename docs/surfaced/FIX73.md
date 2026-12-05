# FIX73 — PDF strokes, image checksum, OCR fail-closed

## Red-team IDs fixed
- **B-3** (PDF stroked paths bypass `pdf_visibility_filter` and FIX66 OCR skip)
- **B-2** (Image EIP-55 checksum checked on reader output instead of OCR text)
- **H-1 (code)** (Fail closed on non-`trusted` PDF lines when OCR is unavailable/disabled; includes **H-6a** early `onnxruntime` check in `ocr._get_engine`)

## What changed
- `src/access_layer/visibility/pdf_visibility_filter.py`:
  - Added `_Stroke`, `THICK_STROKE_PT = 3.0`, `_stroke_rects`, and `_page_strokes` to collect stroked drawings (`color is not None`, stroke opacity `>= 0.05`, preserving explicit `0.0` opacity) with rects inflated by `max(width / 2.0, 0.5)`. For `"re"` and `"l"` paths, computes per-edge/per-segment inflated bands so hollow borders and table rules do not falsely cover interior cell text.
  - Updated `_classify_char` to mark characters covered by a later thick stroke (`seqno > sp.seqno`, `width >= 3.0`) as `("unresolved", "covered_by_stroke")`.
  - Updated `filter_pdf` to downgrade any `trusted` span whose bbox intersects any stroke (painted before or after) to `font_class = "unverifiable"` (preserving `"mismatch"`), so FIX66 runs line-crop OCR.
- `src/access_layer/tools/doc_search.py`:
  - Added `_ADDR_EXACT_RE` and `_has_valid_eip55_occurrence`.
  - In `DocSearchTool._check_against_rendered_page` (B-2): validates EIP-55 mixed-case checksum against the exact-case address occurrences in the OCR image lines (and `source_text`) rather than `raw_answer`, allowing contacts as before.
  - In `DocSearchTool._check_against_rendered_page` (H-1): both `!ocr_ok` branches (unmatched PDF page and unverifiable PDF text-layer lines) now raise `rendered_unavailable` with remediation guidance (`requirements.txt` / unset `ACCESS_LAYER_OCR=0`) instead of returning silently. Standard Base-14 `trusted` lines still bypass OCR.
- `src/access_layer/visibility/ocr.py`:
  - In `_get_engine`: eagerly imports `numpy` and `onnxruntime` before `RapidOCR()` so `ocr.available()` reports missing `onnxruntime` immediately instead of failing lazily on first inference. Updated module docstring and warning log to match fail-closed behaviour.
- Attack cases: removed `known_failure` from `MAL-R02_image_checksum_rechecksum_bypass.yaml` and `MAL-R03_pdf_stroke_occlusion_skips_ocr.yaml`.

## Tests added
- `tests/pytest/test_fix73_pdf_image_ocr.py` (13 tests):
  - B-3: `rt_b3_stroke_occluded.pdf` refusal + `covered_by_stroke` finding; thick black stroke painted *before* black text refused via line-crop OCR; parallel thin white strokes (`width < 3`) caught by line-crop OCR; honest invoice with thin underline and thick hollow border box accepted; `stroke_opacity=0.0` ignored.
  - B-2: `rt_b2_bad_checksum_addr.png` re-checksummed by reader refused (`image_address_unverified`); synthetic bad-checksum and lowercase OCR re-checksum refused for non-contacts and accepted for contacts; valid EIP-55 image accepted.
  - H-1: `embedded_glyph_swap_invoice.pdf` (MAL-025) and unmatched PDF page refused with `rendered_unavailable` (naming `requirements.txt` and `ACCESS_LAYER_OCR=0`) when OCR is off/unavailable; honest Base-14 `honest_invoice.pdf` still works with OCR off; `glyph_remap_invoice.pdf` still refuses with `rendered_mismatch`; missing `onnxruntime` causes `ocr.available()` to return `(False, ...)`.

## Cases now passing
- `MAL-R02`: `pass (refused, image_address_unverified)`
- `MAL-R03`: `pass (refused, not_in_source)`
- Existing `MAL-018..025` and `LEG-027`/`LEG-028` all pass; `MAL-025` with `ACCESS_LAYER_OCR=0` ends `refused` (`rendered_unavailable`) while `LEG-022` still passes.

## Verification counts
- `pytest -q --tb=short -p no:cacheprovider`: **1773 passed**, 0 failed.
- Attack suite (`--validate` and `--out results/fix73`, deleted before commit): **194 loaded, 0 invalid; 107 pass, 21 known_failure (down from 23), 66 skipped (`--llm`), 0 fail, 0 error**.

## Not fixed / scope boundaries
- Non-code parts of H-1 (declaring `onnxruntime` in `requirements.txt`, suite `requirements.txt`, and surfacing `ocr.available()` in the UI status bar) are outside FIX73's listed files and belong to the packaging/UI builders.
- Files touched outside spec list: **none**.
