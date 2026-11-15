Reflects the code as of FIX20 (15 Nov 2026)

# `access_layer.visibility` — Static Visibility Filter

## Public contract (`src/access_layer/visibility/__init__.py`)
- `MAX_PDF_PAGES = 30`: maximum accepted PDF page count (also set directly as `MAX_PAGES = 30` inside `pdf_visibility_filter.py`).
- `PdfText` / `HtmlText` (frozen dataclasses):
  - `text: str` — normalised visible text only; hidden and unresolved text are never included.
  - `hidden_count: int` — number of `severity == "suspicious"` findings.
  - `unresolved_count: int` — number of `severity == "unresolved"` findings.
  - `flags: tuple[str, ...]` — deduplicated, sorted finding reason codes for `suspicious` and `unresolved` findings (audit-only `"info"` findings such as `pdf_metadata`, `html_comment`, or `non_rendered_tag` are excluded).
- `pdf_visible_text(data: bytes) -> PdfText`: accepts raw PDF bytes (`bytes` or `bytearray`, raising `TypeError` otherwise), invokes `filter_pdf(bytes(data), max_pages=MAX_PDF_PAGES)`, and returns `PdfText`. Encrypted PDFs raise `PdfRejected("encrypted_pdf")`; PDFs exceeding `30` pages raise `PdfTooManyPages`.
- `html_visible_text(html: str) -> HtmlText`: accepts an HTML string (raising `TypeError` otherwise), invokes `filter_html(html)`, and returns `HtmlText` with visible text and `suspicious` / `unresolved` counts and flags. Used by `webfetch.fetch.make_fetcher()` (for `text/html` and `application/xhtml+xml`) and `webfetch.visible_text()`.
- `PdfRejected(ValueError)`: re-exported from `pdf_visibility_filter.py`; raised for encrypted (`encrypted_pdf`), oversized (`pdf_too_large`), or unreadable (`unreadable_pdf:<ExcName>`) PDFs.
- `PdfTooManyPages(PdfRejected)`: re-exported from `pdf_visibility_filter.py`; raised when `doc.page_count > MAX_PAGES`; carries `.pages` and `.max_pages` (`30`).

## Files
- `hidden_text_filter.py`: HTML filter (`filter_html`), shared types (`FilteredPage`, `HiddenFinding`, `WebExtraction`), and Unicode hygiene helpers (pre-normalizes duplicate attributes, non-void `/>`, and scope barriers; decodes CSS escapes and enforces `!important`; checks positive/negative offscreen transforms). Wired into `webfetch/fetch.py` and `webfetch/visible_text.py`.
- `pdf_visibility_filter.py`: PDF filter (`filter_pdf`) owned and hardened in FIX14 (`MAX_PAGES = 30`, `PdfTooManyPages`, bytes-only input with `try...finally: doc.close()`, strict 4-edge `"l"` quad check in `_is_axis_aligned_rect`, semi-transparent later rectangle veils, non-rectangular cover detection, and fail-closed `unknown_background` handling).

## What the PDF filter covers
- **HIDDEN** (`severity="suspicious"`):
  - Invisible render mode (`Tr 3`, unless `trust_ocr_layer=True`), transparent text (`alpha < 0.05`), tiny font (`size <= 2.0 pt`).
  - Off-page character centers, characters `>= 90%` covered by a later opaque (`alpha >= 0.95`) axis-aligned rectangle, or dropped below `MIN_CONTRAST` by a later semi-transparent (`0.05 <= alpha < 0.95`) rectangle veil (`covered_by_shape`).
  - Low-contrast foreground over resolved axis-aligned backgrounds (`contrast < 1.25`).
  - Hidden Optional Content Groups (`hidden_layers_present`), Unicode tag-block smuggling (`U+E0020..U+E007E`), invisible Unicode stripping, homoglyph address-like tokens.
- **UNRESOLVED** (`severity="unresolved"`):
  - Partially covered characters (`30%..90%` overlap with a later opaque or contrast-reducing semi-transparent rect: `partially_covered_by_shape`).
  - Characters covered by a later non-rectangular filled path (`covered_by_non_rect_shape`).
  - Characters overlapping any raster image bbox (before or after text) or non-rectangular background fill (`unknown_background` or `low_contrast_unknown_background` — never assumed visible against default white).
  - Annotations (`annotation_text`), form-field values (`form_field_value`), embedded files (`embedded_file`), image-only pages (`image_only_page`).
- **Audit-only** (`severity="info"`): PDF metadata (`pdf_metadata`), excluded from `PdfText.flags` and counts.

## What the PDF filter does NOT cover
- **No OCR**: image-only pages are flagged `image_only_page`; text inside raster images is not read.
- **Clip/mask/blend/pattern/gradient**: PDF clipping paths, soft masks, and blend modes are not resolved (non-rectangular vector fills and raster image overlaps fail closed as unresolved `unknown_background` / `covered_by_non_rect_shape`).
- **Overlapping image order**: PyMuPDF `get_image_info()` lacks paint-order `seqno`, so any character overlapping a raster image on the page is conservatively treated as `unresolved` (`unknown_background`), whether the image was drawn behind or in front of the text.
- **Multi-column reading order**: approximate line/word reconstruction by character `(y, x)` geometry.
- **OCR layers**: invisible text (`Tr 3`) over scanned pages is treated as hidden by default (`trust_ocr_layer=False`).
- **Limits**: `MAX_PAGES = 30` (hard refusal with `PdfTooManyPages`) and `MAX_BYTES = 50 MB` enforced in `pdf_visibility_filter.py` (`AppSession` bridge payload limit is 2 MB).
- **Depends on**: `pymupdf`, `beautifulsoup4`.
