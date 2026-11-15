# `access_layer.visibility` — Static Visibility Filter

## Public contract (`src/access_layer/visibility/__init__.py`)
- `MAX_PDF_PAGES = 30`: maximum accepted PDF page count (team decision of 15 Nov 2026: measured extraction accuracy on 60 documents was ~80–90% under 50 pages and fell to ~70% above 50 pages).
- `PdfText` / `HtmlText` (frozen dataclasses):
  - `text: str` — normalised visible text only; hidden and unresolved text are never included.
  - `hidden_count: int` — number of `severity == "suspicious"` findings.
  - `unresolved_count: int` — number of `severity == "unresolved"` findings.
  - `flags: tuple[str, ...]` — deduplicated, sorted finding reason codes for `suspicious` and `unresolved` findings (audit-only `"info"` findings such as `pdf_metadata`, `html_comment`, or `non_rendered_tag` are excluded).
- `pdf_visible_text(data: bytes) -> PdfText`: accepts raw PDF bytes (`bytes` or `bytearray`, raising `TypeError` otherwise so file paths cannot trigger disk reads), checks `MAX_BYTES`, opens the PDF with PyMuPDF to reject encrypted PDFs (`PdfRejected("encrypted_pdf")`) and count pages (`doc.page_count`) so PDFs with `> MAX_PDF_PAGES` pages are refused with `PdfTooManyPages` rather than silently truncated, then invokes `filter_pdf(bytes(data), max_pages=MAX_PDF_PAGES)` and returns `PdfText`.
- `html_visible_text(html: str) -> HtmlText`: accepts an HTML string (raising `TypeError` otherwise), invokes `filter_html(html)`, and returns `HtmlText` with visible text and `suspicious` / `unresolved` counts and flags. Used by `webfetch.fetch.make_fetcher()` for `text/html` and `application/xhtml+xml` responses.
- `PdfRejected(ValueError)`: re-exported from `pdf_visibility_filter.py`; raised for encrypted (`encrypted_pdf`), oversized (`pdf_too_large`), or unreadable (`unreadable_pdf:<ExcName>`) PDFs.
- `PdfTooManyPages(PdfRejected)`: raised when `doc.page_count > MAX_PDF_PAGES`; carries `.pages` and `.max_pages` (`30`).

## Files
- `hidden_text_filter.py`: copied from `reference_experiments/Code Experiments/hidden_text_filter.py` (15 Nov 2026) with only the indentation fix at line 570 (`clip = ...`). Shared types (`FilteredPage`, `HiddenFinding`, `WebExtraction`), HTML filter (`filter_html`), and Unicode hygiene helpers (`_decode_tag_smuggling`, `_strip_invisible`, `_normalise_ws`, `_contrast`, `_blend`, `_HOMOGLYPH_RE`). HTML filtering is exposed as `html_visible_text` and wired into `webfetch/fetch.py` for HTML MIME types (`text/html`, `application/xhtml+xml`).
- `pdf_visibility_filter.py`: copied from `reference_experiments/Code Experiments/pdf_visibility_filter.py` (15 Nov 2026) with a relative import from `.hidden_text_filter`. Classifies PDF spans/characters into **VISIBLE**, **HIDDEN**, and **UNRESOLVED**.

## What the PDF filter covers
- **HIDDEN** (`severity="suspicious"`):
  - Invisible render mode (`Tr 3`, unless `trust_ocr_layer=True`), transparent text (`alpha < 0.05`), tiny font (`size <= 2.0 pt`).
  - Off-page character centers, characters `>= 90%` covered by a later opaque (`alpha >= 0.95`) axis-aligned rectangle.
  - Low-contrast foreground over resolved axis-aligned backgrounds (`contrast < 1.25`).
  - Hidden Optional Content Groups (`hidden_layers_present`), Unicode tag-block smuggling (`U+E0020..U+E007E`), invisible Unicode stripping, homoglyph address-like tokens.
- **UNRESOLVED** (`severity="unresolved"`):
  - Partially covered characters (`30%..90%` overlap with a later opaque rect), low contrast over images or non-rect fills (`low_contrast_unknown_background`).
  - Annotations (`annotation_text`), form-field values (`form_field_value`), embedded files (`embedded_file`), page-limit skips (`> 200` pages), image-only pages (`image_only_page`).
- **Audit-only** (`severity="info"`): PDF metadata (`pdf_metadata`), excluded from `PdfText.flags` and counts.

## What the PDF filter does NOT cover (from `pdf_visibility_filter.py` docstring)
- **No OCR**: image-only pages are flagged `image_only_page`; text inside raster images is not read.
- **Clip/mask/blend/pattern/gradient**: PDF clipping paths, soft masks, blend modes, and pattern/gradient backgrounds are not resolved.
- **Images painted after text**: text covered by an image drawn later is not detected (images lack paint-order `seqno` in this pass).
- **Multi-column reading order**: approximate line/word reconstruction by character `(y, x)` geometry.
- **OCR layers**: invisible text (`Tr 3`) over scanned pages is treated as hidden by default (`trust_ocr_layer=False`).
- **Limits**: `MAX_PDF_PAGES = 30` enforced as a hard refusal in `pdf_visible_text` (`pdf_visibility_filter.py`'s internal defaults are `MAX_PAGES = 200` and `MAX_BYTES = 50 MB`; `AppSession` bridge payload limit is 2 MB).
- **Depends on**: `pymupdf`, `beautifulsoup4`.
