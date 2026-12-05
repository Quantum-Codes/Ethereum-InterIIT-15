# FIX9 Surfaced Decisions & Findings

Date: 2026-11-15  
Work package: **FIX9** (`docs/specs/FIX9_pdf_page_cap.md`)

---

## `filter_pdf` truncates at `max_pages` instead of raising
- Where: `src/access_layer/visibility/pdf_visibility_filter.py:filter_pdf` (lines 291–296) and `src/access_layer/visibility/__init__.py:pdf_visible_text`
- Question: The team's `filter_pdf(..., max_pages=...)` breaks out of the page loop at `pno >= max_pages` and records an `unresolved` `HiddenFinding("page_limit_exceeded", ...)` instead of raising `PdfRejected`, and `pdf_visibility_filter.py` cannot be edited. Also, `visibility/__init__.py` previously had no dependency on `access_layer.core` while the app error must be `ModuleError("app", "pdf_too_many_pages")` with `details={"pages": n, "max_pages": 30}`.
- What I did for now: Defined `MAX_PDF_PAGES = 30` and `PdfTooManyPages(PdfRejected)` in `src/access_layer/visibility/__init__.py`. `pdf_visible_text` checks `MAX_BYTES`, opens the PDF with PyMuPDF to reject encrypted PDFs (`PdfRejected("encrypted_pdf")`) and count `doc.page_count` first, raises `PdfTooManyPages(page_count, MAX_PDF_PAGES)` if `page_count > MAX_PDF_PAGES`, and passes `max_pages=MAX_PDF_PAGES` to `filter_pdf`. `default_doc_text` in `src/access_layer/app/session.py` catches `PdfTooManyPages` before `PdfRejected` and raises `ModuleError("app", "pdf_too_many_pages", ..., pages=exc.pages, max_pages=exc.max_pages)`.
- Options: (a) Raise `PdfTooManyPages(PdfRejected)` in `visibility` and translate to `ModuleError("app", "pdf_too_many_pages")` in `app` (implemented); (b) Raise `ModuleError("visibility", "pdf_too_many_pages", ...)` directly from `visibility`, which would break callers expecting `PdfRejected` from `pdf_visible_text` and add a `core` dependency to `visibility`.
- Risk if left as is: Any caller invoking `filter_pdf(...)` directly instead of `pdf_visible_text(...)` still uses `MAX_PAGES = 200` and silent truncation because `pdf_visibility_filter.py` is owned by the team and untouched.

## Unprescribed `explainRunError` copy and existing `bad_paste_block` / `pdf_extractor_missing` branches
- Where: `web/src/state.ts:explainRunError` and `docs/specs/FIX9_pdf_page_cap.md` Section 2
- Question: The spec gives exact wording for `pdf_too_many_pages` and `pdf_no_visible_text`, leaves exact wording open for `pdf_rejected`, `pdf_unreadable`, `placeholder_in_description`, and `planner_only_amount`, lists `bad_paste_block` even though `explainRunError` already handled `bad_paste_block` (line 1035), and does not mention whether to remove the obsolete `pdf_extractor_missing` branch (flagged in `docs/surfaced/FIX7B.md`).
- What I did for now: Used the exact spec wording for `pdf_too_many_pages` and `pdf_no_visible_text`, wrote matching plain-language sentences for `pdf_rejected`, `pdf_unreadable`, `placeholder_in_description`, and `planner_only_amount`, left the existing `bad_paste_block` branch as-is, and left `pdf_extractor_missing` untouched.
- Options: (a) Keep `bad_paste_block` and `pdf_extractor_missing` and add the six missing branches (implemented); (b) Remove `pdf_extractor_missing` or reword `bad_paste_block`.
- Risk if left as is: `pdf_extractor_missing` remains harmless dead code unless explicitly removed; the four self-authored messages may need copy review if exact phrasing is desired.

## Tests and TypeScript check not executed locally
- Where: `tests/pytest/test_visibility.py`, `tests/pytest/test_app.py`, `web/src/state.ts`
- Question: Shell commands are disallowed in this work package, so `pytest` and `npm --prefix web run build` (`tsc --noEmit`) could not be run after editing.
- What I did for now: Added PyMuPDF-built 30-page and 31-page unit tests in `tests/pytest/test_visibility.py` and `tests/pytest/test_app.py`, plus a static check of `explainRunError` in `tests/pytest/test_app.py`, and inspected all modified files line-by-line.
- Options: Orchestrator runs `.venv/Scripts/python.exe -m pytest -q` and `npm --prefix web run build` to verify all 700+ tests and TypeScript compilation.
- Risk if left as is: Changes are unexecuted until the orchestrator runs the suite and frontend build.
