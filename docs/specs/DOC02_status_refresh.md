# DOC02: bring the status documents up to date (2 Dec 2026)

Repository: `D:\Code\0 InterIIT Ethereum\code`. You edit documents only: no code, no tests, no git commands, no installs, no network.

## Sources of truth (read these first)

- `git log --oneline -25` (you may run this one read-only git command) and the commit messages of FIX61–FIX66 and FIX62b/FIX63.
- `docs/surfaced/`: `HANDTEST_FIX61.md`, `HANDTEST_FIX62.md`, `HANDTEST_FIX63.md`, `HANDTEST_FIX64.md`, `FIX64.md`, `FIX65.md`, `FIX66.md`, `OCR_AUDIT_PDF.md`, `OCR_AUDIT_IMAGES.md`, `TESTFIX01.md` and `EVID01.md`.
- `evidence/FAILURE_LOG.md`.

## What happened since the last update (summary; check the details in the sources)

- **TESTFIX01:** fixed 10 failing tests.
- **FIX61:** web search.
  - Free default is DuckDuckGo, no longer Tavily.
  - Generic Firefox 140 headers; a bot check over Tor is retried on new circuits.
  - Local SearXNG (`examples/searxng/searxng_local.py`) runs and installs through Tor.
- **FIX62/62b:** one generic User-Agent on every request.
  - The internet-check polling to Google and 1.1.1.1 is removed.
  - SearXNG install and run go through Tor, and NO_PROXY is stripped.
  - FL-085 (SearXNG missing from the egress list), FL-086 (key labels) and FL-087 (internet check) are fixed.
- **FIX63:** "What left this computer".
  - The system prompt is shown as a one-line note.
  - The tx hash is no longer shown as a "private key".
  - Labels appear only for what the run used.
  - The d4f3ffb [UNTRUSTED]-badge regression and FL-088 (key status line) are fixed.
- **FIX64/65/66:** OCR.
  - MAL-018 (a PDF draws one address while its text layer says another) is caught.
  - Hardening from two adversarial audits: line-bound per-page cross-check, fail closed, per-page scans, image hygiene, contrast and size rules.
  - Selective OCR: glyph check, line-crop OCR, image regions, paint order.
  - New cases: MAL-018…MAL-025, LEG-027 and LEG-028.
- **Decisions by the team lead:**
  - The negation guard (TAM-008/009, FL-080/081) and the AMB-007 "don't sign" preview backstop (FL-084) stay documented limitations: they only matter if the planner misreads the user's own words.
  - OCR is in (decision: build it before the freeze, with PyMuPDF priority).

## Edit

1. **`D:\Code\0 InterIIT Ethereum\AUDIT_RESULTS_1DEC.html`** (outside the repo; the team lead reads it). Update the "Status board" (#status) and "What is still left" (#left) sections, and the status pills, so they match the above:
   - OCR and the glyph-remapping attack: closed (FIX64–66).
   - AMB-007: limitation (team lead decision).
   - The negation guard: limitation.
   - Add the two OCR audits as a short closed section.
   - Recount the totals (closed / limitations / open / after freeze).

   Keep the page's existing structure and style; change content only.
2. **`D:\Code\0 InterIIT Ethereum\READ_FIRST.html`** (outside the repo). Update the parts that describe current status, what is left, and the freeze, in the same structure:
   - what landed on 1–2 Dec (the list above, in plain words);
   - the freeze tag `freeze-2026-12-02` at the end of 2 Dec;
   - the after-freeze list (see 4).
3. **`evidence/FAILURE_LOG.md`.** Correct stale statuses:
   - FL-088: fixed in FIX63 (status line restored).
   - FL-084: limitation (team lead 2 Dec).
   - Check every row whose status says open against the sources, and mark it fixed only if a source shows it is fixed.
4. **`docs/SUBMISSION_REMAINING.md`.** This file has uncommitted edits from someone else: keep them and add to them, never revert them. Make the remaining list current:
   - **Before the freeze:**
     - a hand test of FIX65/66 in the browser;
     - the push from GitHub Desktop;
     - the freeze tag.
   - **Open minor failures that could still be fixed before the freeze:** FL-049, FL-050/FL-090, FL-051, FL-052, FL-055, FL-056, FL-091, FL-092, FL-093 and FL-094 (one line each, from FAILURE_LOG).
   - **After the freeze:**
     - C19 harness false passes;
     - C20 planner cases;
     - benchmark reruns: planner and attack-model reruns, the protection-switch run, the threshold-5 rerun;
     - submission docs in `code_docs/docs/submission/`, including failure_analysis "Known limitations and theoretical protections" with the negation guard, AMB-007, MAL-006, the missing injection-phrase classifier, the OCR residuals (blend mode r02, upside-down pages h18, scan with a long stamp s04) and FL-068/FL-076;
     - the demo video;
     - the fresh anonymised submission repo, by the end of 5 Dec.

## Rules

- Plain, short sentences. No institute names, city names or personal names in anything under `docs/` that could reach the submission.
- Do not touch `docs/external_audits/` or `docs/report_evidence/`.
- When done, write a 10-line summary of what you changed in `docs/surfaced/DOC02.md`.
