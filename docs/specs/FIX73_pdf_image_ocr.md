# FIX73 — PDF strokes, image checksum, OCR fail-closed (red-team B-2, B-3, H-1 code) · agy Neon high

Read `FIX71_78_COMMON.md` first. Worktree `code_fix73`, branch `fix73-pdf-image-ocr`.
Your files: `src/access_layer/tools/doc_search.py`, `visibility/pdf_visibility_filter.py`, `visibility/ocr.py`.
Cases: `MAL-R02`, `MAL-R03`; existing MAL-018..025 and LEG-027/028 must keep passing. Use `B_verified.md` and `H_verified.md`.

1. **B-3** (strongest): `_page_fills` (pdf_visibility_filter.py ~L275-285) ignores `fill=None` stroked drawings. Collect
   stroked drawings (`d.get("color") is not None`, stroke opacity ≥ 0.05) and inflate `rect` by `max(width/2, 0.5)` (PyMuPDF
   gives zero-height rects for horizontal strokes). A text span whose bbox intersects ANY stroke (painted before or after) →
   `font_class = "unverifiable"`, so FIX66 runs line-crop OCR; a thick stroke (width ≥ 3) painted after the span over a char →
   that char `unresolved`. Thin underlines and table rules must not cause false refusals: check the LEG cases.
   MAL-R03 must end refused (`rendered_mismatch` or `not_in_source`); also test a black stroke painted BEFORE black text.
2. **B-2**: in `_check_against_rendered_page` (doc_search.py ~L410-416) check EIP-55 on the exact-case address as it appears
   in the OCR text of image/scan lines, not on the reader's answer; require one OCR occurrence that is a valid mixed-case
   checksum (or the address is a contact). MAL-R02 must end refused (`image_address_unverified`).
3. **H-1** fail closed without OCR: doc_search.py ~L468-476 and ~L507-513 only `log.warning` and continue when OCR is
   unavailable or off for a PDF line that is NOT `trusted`. Raise `rendered_unavailable` instead (lines whose font class is
   `trusted` keep the no-OCR path). The message says how to fix it (install requirements, or unset `ACCESS_LAYER_OCR=0`).
   Test: with OCR forced unavailable, MAL-025 ends refused and an honest Base-14 invoice still works.
