# FIX7B Surfaced Decisions & Findings

Date: 2026-11-15  
Work package: **FIX7B** (`docs/specs/FIX7B_visibility_filter.md`)

---

## 1. Team filter files: indentation bug fixed & unedited bugs surfaced

1. **Syntax-blocking `IndentationError` in `hidden_text_filter.py` line 570**:
   - In `reference_experiments/Code Experiments/hidden_text_filter.py` line 570 (`_Filter._subtree_hidden_reason`), the statement `clip = g("clip", "") + " " + g("clip-path", "")` had **9** leading spaces instead of **8**, causing `IndentationError: unexpected indent` on import.
   - `src/access_layer/visibility/hidden_text_filter.py` fixes only that single extra space on line 570 (so Python can compile and import the package) and leaves everything else identical; `reference_experiments/Code Experiments/hidden_text_filter.py` was left untouched.

2. **Bugs / quirks observed in `pdf_visibility_filter.py` (left untouched per FIX7B Section 1)**:
   - **Non-rectangular later shapes covering text (`pdf_visibility_filter.py:182`)**: `_classify_char` only inspects `fills` painted after text (`f.seqno > sp.seqno`) when `f.is_rect` is `True`. An opaque circle or non-axis-aligned polygon painted on top of text is skipped and leaves the covered text classified `"visible"`.
   - **Dark text over unknown image / non-rect background (`pdf_visibility_filter.py:188, 200-201`)**: `bg` starts as opaque white `(255, 255, 255, 1.0)` even when `bg_unknown` is `True` (text over an image or non-rect fill). Dark text (e.g., black) over a dark raster image evaluates contrast against white (`21.0 >= 1.25`) and is classified `"visible"` instead of `"unresolved"`.
   - **Direct `str | Path` branch in `filter_pdf` (`pdf_visibility_filter.py:245-249`)**: `filter_pdf` reads files from disk if passed a `str` or `Path`. `pdf_visible_text(data: bytes)` validates `isinstance(data, (bytes, bytearray))` first (raising `TypeError` otherwise) so disk reads are impossible through the public API.
   - **Mapping of corrupt PDFs to `PdfRejected` (`pdf_visibility_filter.py:252-253`)**: `filter_pdf` wraps PyMuPDF open failures in `PdfRejected(f"unreadable_pdf:{type(exc).__name__}")`, so corrupt/garbage PDF bytes map to `ModuleError("app", "pdf_rejected", reason="unreadable_pdf:...")`; `pdf_unreadable` in `session.py` handles any other unexpected exception escaping `pdf_visible_text`.

---

## 2. Design choices in `visibility/__init__.py` and `app/session.py`

1. **Excluding `"info"` findings from `PdfText.flags`**:
   - `pdf_visibility_filter.filter_pdf` records document metadata (`pdf_metadata`, including PyMuPDF's default `producer` field present in newly generated PDFs) with `severity="info"`.
   - `pdf_visible_text` counts only `severity == "suspicious"` in `hidden_count`, `severity == "unresolved"` in `unresolved_count`, and includes only `severity in ("suspicious", "unresolved")` in `flags`, so clean PDFs produce `flags == ()` and do not trigger spurious warnings.

2. **Carrying finding counts out of `default_doc_text` (`_PdfVisibleText(str)`)**:
   - `default_doc_text(data: bytes, mime: str) -> str` and `AppSession(doc_text=...)` keep the `(bytes, mime) -> str` contract so injected custom `doc_text` callers work unchanged.
   - `default_doc_text` returns a private `_PdfVisibleText(str)` subclass carrying `.hidden_count`, `.unresolved_count`, and `.flags` for PDFs.
   - `AppSession._execute_prompt` reads `hidden_count` and `unresolved_count` via `getattr` to emit `"hidden_text_ignored"` / `"unclear_text_ignored"` on the initial `"tagging"` status once per run, logs warning codes locally (and `default_doc_text` logs `hidden=... unresolved=... flags=...` without PDF text even when `pdf_no_visible_text` is subsequently raised), and converts the text to plain `str` via `_strip_doc_chars` before building `Attachment(kind="doc", text=...)`. Injected `doc_text` callables returning plain `str` default to zero warnings.

---

## 3. Out-of-scope items & untouched `web/src/state.ts` note

1. **Comparison: `hidden_text_filter.filter_html` vs `webfetch.visible_text` (NOT wired)**:
   `src/access_layer/webfetch/visible_text.py` currently parses HTML with Python's stdlib `HTMLParser`, drops a fixed blocklist of non-rendered tags (`script`, `style`, `noscript`, `template`, `svg`, `textarea`, etc.) and `[hidden]` / `aria-hidden="true"` subtrees, strips control/bidi characters, and enforces `max_bytes`, without inspecting `<style>` sheets, inline CSS contrast/opacity/font-size/offscreen properties, overlays, or CSS generated content. By contrast, `hidden_text_filter.filter_html` (`beautifulsoup4`) evaluates inline and `<style>` CSS, colour contrast, font size, offscreen positioning, sibling z-index overlays, Unicode tag smuggling, and homoglyph address tokens into separate `visible`, `hidden`, and `unresolved` buckets. It **could replace** the DOM-parsing core of `webfetch.visible_text` if wrapped inside `webfetch`'s existing size/timeout/encoding limits and whitespace normalization, while keeping in mind that it does not fetch external stylesheets or execute JavaScript and introduces `beautifulsoup4`/`soupsieve` parsing cost on large web pages.

2. **Hidden text in markdown and CSV attachments**: Out of scope; `text/plain`, `text/markdown`, and `text/csv` undergo strict UTF-8 decoding and `_strip_doc_chars` (bidi/control stripping) only.

3. **OCR**: Out of scope; image-only / scanned PDFs fail closed with `ModuleError("app", "pdf_no_visible_text")`.

4. **Untouched `web/src/state.ts:explainRunError`**: `web/src/state.ts` (around line 1059) still maps `"pdf_extractor_missing"` in `explainRunError` and does not yet map `"pdf_rejected"`, `"pdf_unreadable"`, or `"pdf_no_visible_text"`. Left untouched because FIX7B restricts `web/src/state.ts` edits strictly to `formatRunWarning`.
