# FIX9: PDFs are capped at 30 pages; friendly wording for PDF errors

Read `docs/specs/COMMON.md` and `docs/specs/FIX7B_visibility_filter.md`. Surfaced file `docs/surfaced/FIX9.md`.
Another agent is working ONLY under `bench/planner_bench_v2/`; do not touch `bench/`.
You may edit: `src/access_layer/visibility/__init__.py`, `src/access_layer/app/`, `tests/`, `README.md`,
`docs/modules/`, and in `web/src/state.ts` ONLY the function that explains run errors (`explainRunError`).
Do NOT edit the team's two filter files in `src/access_layer/visibility/` (pass arguments instead).
You cannot run anything. Every change gets a test that fails without it; the suite (700) must still pass.

## 1. Page cap
Team decision of 15 Nov, from the team's own measurement on 60 documents: extraction accuracy was about
80 to 90% on documents under 50 pages and fell to about 70% above 50. The cap is set at 30 pages.
- A PDF with more than 30 pages is REFUSED, not truncated: `ModuleError("app", "pdf_too_many_pages")`,
  details `{"pages": n, "max_pages": 30}`, no PDF text. Read how the team's `filter_pdf` treats its
  `max_pages` argument (reject or truncate) and do whatever gives a refusal without editing that file;
  if it truncates silently, count the pages yourself first (PyMuPDF `page_count`) inside
  `visibility/__init__.py`.
- The number is one named constant, `MAX_PDF_PAGES = 30`, in `visibility/__init__.py`, with the reason in
  a comment. Exactly 30 pages is accepted (test 30 and 31, built with PyMuPDF inside the test).
- README: state the cap and the measured reason in two sentences.

## 2. Friendly wording on the page
`explainRunError` gains plain-language lines for `pdf_too_many_pages` ("This PDF has more than 30 pages.
Attach a shorter document, or type the values yourself."), `pdf_rejected`, `pdf_unreadable`,
`pdf_no_visible_text` ("No readable text was found in this PDF. Scanned documents are not supported."),
`bad_paste_block`, `placeholder_in_description`, `planner_only_amount`. Read how the existing lines are
written and match them. Change nothing else in the page.

## When you finish
Files changed, tests added, surfaced entries, anything not done with the reason.
