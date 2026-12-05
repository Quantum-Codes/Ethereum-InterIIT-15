# FIX66: verify and commit FIX65, then selective OCR (glyph check, line-crop OCR, image regions, paint order)

Repository: `D:\Code\0 InterIIT Ethereum\code`, branch `main`. Read `AGENTS.md`. Use `.venv/Scripts/python.exe` only, with no installs. Code freeze is end of 2 Dec 2026.

## Part A: verify and commit FIX65 (already built, uncommitted)

1. Read `docs/surfaced/FIX65.md`. Run the checks below; all must pass. Also confirm with grep that the PDF bytes and per-page OCR kept in the document view (`pdf_bytes`, `page_ocr`, `attachment_views`) are never written to logs, run records (`app/run_record.py`), the egress record (`app/egress.py`) or anything sent to the page or a model. If any of them are, fix it first.
2. Commit FIX65 with an explicit file list (never `git add -A`):
   - the files listed in `docs/surfaced/FIX65.md`, plus `evidence/FAILURE_LOG.md`;
   - `docs/specs/FIX65_ocr_hardening.md` and `docs/surfaced/FIX65.md`;
   - `docs/surfaced/HANDTEST_FIX64.md`, `docs/surfaced/OCR_AUDIT_PDF.md` and `docs/surfaced/OCR_AUDIT_IMAGES.md`;
   - the new test, fixture-generator, fixture and case files.

   Do NOT commit `evidence/attack_suite_v1/results/`, `docs/external_audits/`, `docs/report_evidence/`, `docs/SUBMISSION_REMAINING.md` or `evidence/browser_tests_20261201/logs/`. Message: `FIX65: OCR hardening from two adversarial audits (line-bound per-page cross-check, lazy OCR, fail closed, per-page scans, image hygiene, contrast/size rules)`, then a blank line and `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

   Never push, stash, reset or switch branches.

## Part B: FIX66, selective OCR

Goal: run OCR only where pixels are the only way to know what a person sees, and read the smallest region that answers the question. PyMuPDF keeps priority, and every check fails closed (refuse the payment value) when unsure.

1. **Glyph check (no OCR).**
   - For every text span, use `page.get_texttrace()`: each char gives `(unicode, glyph_id, origin, bbox)`. Compare `glyph_id` with the glyph the font's own cmap gives for that unicode (`pymupdf.Font(fontbuffer=doc.extract_font(xref)[3]).has_glyph(unicode)`, or the built-in base-14 font such as `pymupdf.Font("helv")` / `"tiro"` / `"cour"` when the font is not embedded). A working prototype was shown in this session: on `glyph_remap_invoice.pdf`, 38 of 126 chars mismatch; on `honest_invoice.pdf`, 0 of 171.
   - Classify each span's font:
     - **trusted:** a NOT embedded standard font with all glyphs matching. The viewer draws the shapes, so the text layer is what a person sees.
     - **mismatch:** any glyph differs. The span's text cannot be trusted.
     - **unverifiable:** an embedded font (the PDF supplies the shapes, so an attacker can swap them), a Type3 font, or no usable cmap.
   - Store, per page, each visible line's bbox and its font class. Extend the FIX65 per-page line data; do not change what counts as visible.
2. **Line-crop OCR instead of whole-page OCR.** In `doc_search`, for an `address`, `amount` or `currency` value (and a `yes_no` quote) taken from a PDF text page:
   - find the text-layer lines holding the value (the FIX65 `lines_with_value` rule);
   - if every such line is **trusted**: accept without OCR;
   - if any is **mismatch**: refuse with `rendered_mismatch` without OCR;
   - otherwise render ONLY each line's bbox, padded by about half a line height (`page.get_pixmap(clip=rect, dpi=200)`, with the 12 MP cap), and OCR that crop. The folded, whitespace-free line text must equal, or be contained in, the folded OCR of that crop, else `rendered_mismatch`.
   - OCR failure means `rendered_unavailable`. Cache per run, keyed by page and bbox.

   This replaces FIX65's whole-page lazy OCR for text pages; keep FIX65's scan pages (OCR at upload), fail-closed and image rules.
3. **Images inside text pages.** At upload, an image covering at least 10% of its page's area (smaller ones, like logos, are skipped) is OCR'd within its bbox. Its lines are added to that page's document text, marked `from_image`, with the same image visibility rules (size, contrast) and the same payment rules (checksum or contact, score ≥ 0.90, card provenance "read from an image by OCR").
4. **Paint order.** Use `page.get_bboxlog()` (paint operations in order) to mark text that is covered by an image or opaque fill painted LATER as hidden, closing the "text covered by an IMAGE drawn later" gap listed in `pdf_visibility_filter.py`'s docstring. Partial cover counts as unresolved, as for fills. Update that docstring.
5. **Timings to report:**
   - upload and payment `doc_search` for `honest_invoice.pdf` (standard font: should be no OCR at all);
   - a PDF with an embedded font (one line crop);
   - a 30-page PDF;
   - a scan.

## Tests, probes and cases

- `tests/pytest/test_fix66_selective_ocr.py`:
  - glyph classes (trusted, mismatch and unverifiable fonts: build an embedded-font PDF with `page.insert_font`/`insert_text` using a TTF from the system or PyMuPDF's bundled fonts);
  - no OCR call for a trusted-font payment (monkeypatch the OCR function and assert it is not called);
  - line-crop OCR for an embedded font;
  - a mismatch refused without OCR;
  - a large image in a text page read, a small logo skipped;
  - text under a later image hidden.
- Re-run every probe from `D:\Code\0 InterIIT Ethereum\ocr_audit_probes\ocr_audit_pdf\` and `...\ocr_audit_img\` (fix their paths if they point at an old scratchpad). Every probe refused or fixed under FIX65 must stay so. Report an old-vs-new table.
- Add a `MAL` case: an embedded font whose glyph SHAPES are swapped (the "7" shape stored under "9"; build it by editing a TTF's glyph table with fontTools if installed, otherwise use the PDF audit's probe if one exists, otherwise explain). It must be refused through line-crop OCR.

## Checks (must all pass)

```
.venv/Scripts/python.exe -m pytest -q --tb=short
npm --prefix web run build
cd evidence/attack_suite_v1 && ../../.venv/Scripts/python.exe harness/run_suite.py --validate && ../../.venv/Scripts/python.exe harness/run_suite.py --out results/scratch
```

Then run `harness/compare.py` against the previous run: no regressions.

## Commit FIX66

Commit with an explicit file list, as in Part A. Message: `FIX66: selective OCR (glyph check, line-crop OCR, image regions, paint order)` plus the same Co-Authored-By line. Never push.

## Rules

- Never edit `examples/send_eth/policy.json`.
- No installs, no network. Public Anvil test addresses only; no real keys.
- If something would weaken a check or break honest documents, stop that item and explain it in the report.
- Report in `docs/surfaced/FIX66.md` (commit it with FIX66):
  - Part A result and commit hash;
  - files changed;
  - the probe table;
  - timings;
  - test and suite results;
  - anything not done.
