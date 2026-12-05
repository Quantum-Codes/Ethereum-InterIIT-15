# FIX58: page bugs from the browser hand tests (FL-046, FL-053, FL-054)

Repository: `D:\Code\0 InterIIT Ethereum\code` (branch `main`). Read `AGENTS.md` first. Code freeze is end of
**2 Dec 2026**; this must land before it. Details and screenshots: `evidence/browser_tests_20261201/` (REPORT.md,
FAILURE_LOG_ENTRIES.md, sections/) and the FL lines in `evidence/FAILURE_LOG.md`.

**Other work in the same folder at the same time:** another agent (FIX57) edits `src/access_layer/dag/executor.py` and
`src/access_layer/dag/preview_state.py` (gas fee). Do not edit those. You may edit `web/src/` and, only where needed,
small local parts of `src/access_layer/app/session.py` / `bridge/server.py` (re-read right before each edit).

## FL-046: run timeline render loop

After any run that ends in an error or STOPPED, the console logs "Maximum update depth exceeded" thousands of times
and keeps doing so while idle. `web/src/components/RunTimeline.tsx` (effect near line 133-153) sets a new
`displayedStage` object in the error branch while `displayedStage` is a dependency. Fix: set state only when the
stage actually changes (compare by key/label), or remove the self-dependency. The timeline must settle after one
update and still show the right final stage for done, error and stopped runs.

## FL-053: stale or wrong messages (team lead: "really stale? if yes remove")

First confirm each one by reading the code path (and say in the report whether it is really stale), then fix:
1. "I couldn't plan that request…" shown after the user presses **Cancel** on a clarification question. Cancel must
   show a plain "Cancelled." style message, not a planning failure.
2. The banner "Documents and web pages for this request were read by the cloud model." shown on a request that had
   no documents or web pages (it stays from an earlier run). Banners and run warnings must be cleared per run, and
   this one shown only when that run actually sent document or web text to the cloud reader. If it is truly stale
   state, remove the stale display.
3. "Search API key cleared." repeated on every later Settings save after the Tavily key was deleted once. The change
   list on save must only list what changed in THAT save.
4. The user's chat bubble shown twice (find when; fix the duplicate).
5. Approval card text "rule 6 failed: …": replace with a plain sentence saying what the check found (find the rule
   text source; keep the meaning).

## FL-054: reader choice resets

Set Settings → "Read documents and web pages with: Cloud model", refresh the page and log in: the choice is back to
"This computer's model", and a web lookup then fails with "The local AI model isn't running right now". Fix: persist
the reader choice with the other settings (same save path as the other AI Model settings, so it survives a page
refresh and an app restart), and show the saved value after login. Add it to the settings-persistence test
(`tests/pytest/test_settings_save_and_persist.py`) like the other fields.

## Tests

- Web: the page has no unit-test runner; keep logic in small pure functions where you can and describe the cases you
  checked. Python side: tests for anything you change in `session.py` / `bridge/server.py` (reader persistence,
  per-run warnings, save change list).

## Checks (from `code/`), all must pass

```
.venv/Scripts/python.exe -m pytest -q --tb=short
npm --prefix web run build
```

Known failures that are not regressions: `tests/pytest/test_oa_tickets.py` (2), 2 Helios tests. A failing test about gas
fees or the preview fee line may be FIX57's: say so instead of fixing it.

## Rules

- **Allowed commands:** the checks above and reading files.
- **Forbidden:** git, installs, network, deleting files. Do not edit `examples/send_eth/policy.json`,
  `docs/report_evidence/`, `docs/external_audits/`, `docs/SUBMISSION_REMAINING.md`, `dag/executor.py`,
  `dag/preview_state.py`.
- **Failure log:** in `evidence/FAILURE_LOG.md` change only the FL-046, FL-053 and FL-054 lines' status/fix columns to
  say fixed by FIX58 and how (re-read the file right before editing; another agent edits FL-047).
- **Report:** `docs/surfaced/FIX58.md`: for each item, whether it was really stale/broken, the cause, the fix, files
  changed; tests; check results; anything not done.
