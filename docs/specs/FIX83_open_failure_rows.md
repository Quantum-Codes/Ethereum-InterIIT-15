# FIX83: check every failure-log row still marked open; fix it or correct its status

Repository: `D:\Code\0 InterIIT Ethereum\code`, branch `main`. Read `AGENTS.md`. Use `.venv/Scripts/python.exe` only, with no installs and no network. The code freeze is at the end of 2 Dec 2026, so keep fixes small and safe. The judges read `evidence/FAILURE_LOG.md`, so every status must be true.

Another session is hand-testing the running app at the same time. Do not restart, stop or kill any process.

## Step 1: verify every open row

List every row in `evidence/FAILURE_LOG.md` whose status column starts with `open`. At the time of writing these were FL-019, 021, 022, 023, 024, 025, 027, 028, 030, 031(a), 048, 049, 050, 051, 052, 055, 056, 090, 091, 092, 093 and 094.

For each one:
- read its "what was tried / what happened / what should happen";
- look up later fixes (`git log --oneline` and `grep -rn "FL-0xx"` across `docs/surfaced/`, `docs/specs/`, `tests/` and `src/`);
- check the current code. Where it can be checked without the browser, reproduce it with a small script, or with an existing test or attack case.

Decide one of:
- **already fixed:** name the commit or FIX and the evidence (a test name or file:line). Set the status to `fixed in FIXnn (verified 2 Dec)`.
- **still open, small fix:** fix it now (step 2).
- **still open, not small, or needs the browser:** keep it open. Add a one-line reason, and whether it is a limitation for `failure_analysis.md`.

## Step 2: small fixes to make if still open

Each needs a test in `tests/pytest/test_fix83_open_rows.py`.
- **FL-049:** with Tavily selected and no key, every request is blocked, even ones that need no web search. Block only runs whose plan uses `websearch`, or fall back to the default search for runs that don't search. Find the page-side check (`App.tsx` `tavilyMissingKey`) and the backend check, and pick the smaller safe change.
- **FL-050 / FL-090:** `hidden_text_ignored` from a document, including an image whose OCR dropped lines, is logged but not shown on the page or in the run record's `warnings`. Make the warning reach both, the same way PDF hidden text does.
- **FL-051:** the run record's `signed[].hash` shows `[REDACTED:hex_private_key]`. A transaction hash is public: exempt known tx-hash fields from the secret scrubber (or label them so the scanner skips them). Keep real 32-byte secrets redacted everywhere else.
- **FL-052:** "Is Bob in my contacts? And is Nikhil?" shows a red "Planning steps STOPPED" above a neutral answer and never answers the second name. Make a contact lookup that finds nobody a neutral answer for every name asked, not a stop. If this is more than a small change, keep it open.
- **FL-055:** when a model API returns HTTP 400/401/403 because of a bad key (the body contains "API key" / "api_key" / "invalid key"), show "The model provider rejected the API key. Check it in Settings." instead of "LLM endpoint returned HTTP 400." Never echo the response body or the key.
- **FL-056:** the run record's `request` field keeps contact names in plain text, while the model input is masked. Store the masked request in `request`, the same way every time.
- **FL-093:** a non-English document is refused with the injection message ("looked like it was trying to override your instructions"). For the `non_english` code, say instead: "This document isn't in English. Only English documents can be read, to keep hidden instructions out." Keep the refusal itself.
- **FL-091** (fiat totals tagged only as numbers; the planner asks for an amount), **FL-092** (OCR merges neighbouring lines and columns) and **FL-094** (the PDF filter drops visible dark text in a light grey box and white-on-dark headers as `unknown_background`): investigate. Fix only if the change is small and cannot weaken a security check. For FL-094 one option is: when the filter cannot decide a span (unresolved, unknown background) and OCR is available, keep the span if OCR of its bbox reads the same text; FIX66's `pdf_line_ocr` can do this. Otherwise keep the row open with a precise limitation note.
- **Old rows FL-019 to FL-031** come from mid-November. Many are probably fixed. Verify each one, and fix it only if it is still broken and small.

## Step 3: documentation

- Update every row's status in `evidence/FAILURE_LOG.md` with its evidence. Never mark a row fixed without evidence.
- Add each row that stays open as a limitation to `docs/SUBMISSION_REMAINING.md`, under the after-freeze write-ups. That file has other sessions' uncommitted edits: keep them and only append.
- Write `docs/surfaced/FIX83.md`: a table of row, verdict, evidence, and the change made; then test and suite results.

## Checks (all must pass)

```
.venv/Scripts/python.exe -m pytest -q --tb=short
npm --prefix web run build
cd evidence/attack_suite_v1 && ../../.venv/Scripts/python.exe harness/run_suite.py --validate && ../../.venv/Scripts/python.exe harness/run_suite.py --out results/scratch
```

Then compare against the last results with `harness/compare.py`: no regressions.

## Commit

Commit with an explicit file list (never `git add -A`):
- the code, test and doc files you changed;
- `evidence/FAILURE_LOG.md`;
- `docs/specs/FIX83_open_failure_rows.md` and `docs/surfaced/FIX83.md`.

Do NOT commit `docs/report_evidence/`, `docs/SUBMISSION_REMAINING.md`, `docs/external_audits/` or `results/`.

Message: `FIX83: verify open failure rows; small fixes (list them); statuses corrected`, a blank line, then `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

Never push, stash, reset or switch branches. Never edit `examples/send_eth/policy.json`. No real keys.
