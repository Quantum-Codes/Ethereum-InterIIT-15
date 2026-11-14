# FIX7B: the team's visibility filter becomes part of the flow (PDF attachments)

Read `docs/specs/COMMON.md` (rule 7 above all), `docs/specs/APP2_attachments_app.md` section 2, then IN FULL
the team's two files:
- `reference_experiments/Code Experiments/hidden_text_filter.py`
- `reference_experiments/Code Experiments/pdf_visibility_filter.py`
and `src/access_layer/app/session.py` (`default_doc_text` and where `doc_text` is called).
Surfaced file: `docs/surfaced/FIX7B.md`. You cannot run anything; the orchestrator runs the suite.
PyMuPDF (`pymupdf`) and BeautifulSoup (`beautifulsoup4`) are already installed in `.venv`.
No other agent is running.

You may edit: `src/access_layer/` (new package `visibility/`, and `app/`), `tests/`, `requirements.txt`,
`README.md`, `docs/modules/`, `docs/bridge_protocol.md`, and ONLY the function that turns a warning code
into text in `web/src/state.ts` (`formatRunWarning`). Do not edit `reference_experiments/`, `bench/`,
prompts, or anything else in `web/`.
Every change gets a test that fails without it; the suite must still pass.

## 1. Bring the team's code in unchanged
- New package `src/access_layer/visibility/`. Copy the two files into it VERBATIM. The only edits
  allowed: the import of `hidden_text_filter` inside `pdf_visibility_filter.py` becomes a relative
  import; `import fitz` becomes `import pymupdf as fitz` only if the file imports `fitz` (the `fitz` name
  is deprecated); and a header comment naming the source path and date (15 Nov 2026). Do not refactor,
  rename or "improve" them: the team owns this code. If you believe something in them is a bug, write it
  in the surfaced file and leave it.
- `visibility/__init__.py` exposes one function for the app and documents the package:
  `pdf_visible_text(data: bytes) -> PdfText`, where `PdfText` is a small frozen dataclass with
  `text: str` (the filter's `visible_text` only), `hidden_count: int` and `unresolved_count: int`
  (number of findings of each class; read the filter's `findings` to see how they are classified) and
  `flags: tuple[str, ...]` (the filter's own short codes such as `image_only_page`,
  `hidden_layers_present`, deduplicated, sorted). Text classified HIDDEN or UNRESOLVED is never returned.

## 2. PDFs in the app
- `default_doc_text` handles `application/pdf` through `pdf_visible_text`. The visible text then goes
  through the same invisible-character stripping as every other document. `pdf_extractor_missing` is
  removed. A caller may still inject its own `doc_text`.
- Errors, all `ModuleError("app", ...)`, with messages and details that contain NO text from the PDF:
  - the filter's `PdfRejected(reason)` -> `pdf_rejected`, with the filter's reason code in details;
  - any other exception while reading the PDF -> `pdf_unreadable` (details: exception class name only);
  - no visible text at all (for example a scanned, image-only PDF) -> `pdf_no_visible_text`.
- Warnings: the app already sends `detail.warnings` on `status` messages (see how
  `extractor_not_local` is sent). When a PDF had hidden findings add the code `hidden_text_ignored`;
  when it had unresolved findings add `unclear_text_ignored`; send them on the `tagging` status, once per
  run. Log the counts and flags (never the text). To carry the counts out of `doc_text` without changing
  its `(bytes, mime) -> str` signature for injected callers, do the smallest thing that works and surface
  what you chose.
- The 2 MB attachment limit stays; if the filter has its own lower limits they apply too.
- `web/src/state.ts` `formatRunWarning`: `hidden_text_ignored` -> "This document contains text that is
  not visible when you read it. That hidden text was ignored."; `unclear_text_ignored` -> "Some text in
  this document could not be confirmed as visible and was ignored. If a value is missing, type it
  yourself." Change nothing else in the page.

## 3. Not in scope (surface, do not do)
- Using `hidden_text_filter.filter_html` for web pages in `webfetch/`: compare it in two or three
  sentences with what `webfetch` does today and say whether it could replace it. Do not wire it.
- Hidden text in markdown and CSV attachments.
- OCR.

## 4. Tests (build the PDFs inside the tests with PyMuPDF; no binary fixtures)
Visible text is returned; white-on-white text, 1-point text, invisible render mode, text placed off the
page and text fully covered by a later opaque rectangle are NOT returned and set `hidden_text_ignored`;
an address that exists only in hidden text cannot be extracted by `doc_search` in an end-to-end app test
with fakes (the extractor fake returns that address; the node fails with `not_in_source`); an image-only
PDF gives `pdf_no_visible_text`; garbage bytes give `pdf_unreadable` or `pdf_rejected`; no PDF text
appears in any log, status message or error (scan them); the old `pdf_extractor_missing` tests are
rewritten. Add `pymupdf` and `beautifulsoup4` to `requirements.txt`. Update `README.md` (PDFs are
accepted; what the filter does and does not cover, taken from the docstring of the team's file) and
`docs/modules/`.

## When you finish
Files changed, tests added and rewritten, entries in the surfaced file, anything not done with the reason.
