# FIX58: Page bugs from browser hand tests (FL-046, FL-053, FL-054)

## Summary

Fixed all three findings from the 1 Dec 2026 browser hand tests:
- **FL-046**: `RunTimeline` infinite render loop after error/stopped runs.
- **FL-053**: All five wrong/stale message items investigated in code and fixed.
- **FL-054**: Reader choice persistence and reliable restoration after page refresh / re-login / restart.

---

## Item-by-item report

### 1. FL-046: `RunTimeline` render loop
- **Status before fix**: **Really broken.**
- **Cause**: In `web/src/components/RunTimeline.tsx`, the `useEffect` depending on `[targetKey, targetLabel, targetIsError, displayedStage]` called `setDisplayedStage(next)` with a brand-new object literal in the `if (next?.isError)` branch on every render without checking whether `displayedStage` already matched `next`. That mutated `displayedStage` by reference on every render, re-firing the effect in an infinite loop ("Maximum update depth exceeded") while idle after any error or stopped run.
- **Fix**: Extracted a pure helper `isSameStage(a, b)` comparing `key`, `label`, and `isError`, and added an early return at the top of the `useEffect` when `isSameStage(displayedStage, next)` is true.
- **Cases checked**:
  - Active phase → `error` (stopped/error run): sets error stage once, then `isSameStage` returns `true` and settles.
  - Active phase → `done`: fades out and sets `null` once, then `isSameStage(null, null)` settles.
  - Initial `idle`: `isSameStage(null, null)` is `true`, no state updates.
  - Active phase with `stageNote` changing ("Getting ready" ↔ normal label): label differs, fades and settles.

### 2. FL-053: Stale or wrong messages

#### 2.1. "I couldn't plan that request…" after pressing **Cancel request** on a clarification
- **Status before fix**: **Really broken.**
- **Cause**: `src/access_layer/app/session.py` (in the `except ModuleError as exc:` handler for `ambiguous_prompt`) executed bare `raise` when `raw_ans in ("", "Cancel request")`, re-raising the original `front.planner.planner_error`. `display_names.friendly_error_message` mapped `planner_error` to `"I couldn't plan that request as written. Try rephrasing it clearly."`.
- **Fix**:
  - `src/access_layer/app/session.py`: raise `_err("clarification_cancelled", "Cancelled. Nothing was done.") from None` on `""` / `"Cancel request"`, and record `tracking.outcome = "cancelled"` for `"clarification_cancelled"`.
  - `src/access_layer/app/display_names.py`: map `"clarification_cancelled"` to `"Cancelled. Nothing was done."`.
  - `web/src/state.ts` (`explainRunError`): add `"clarification_cancelled"` fallback `"Cancelled. Nothing was done."`.
  - `web/src/resultHeadline.ts`: add `"clarification_cancelled"` to `USER_CANCELLED_CODES` so the result headline reads `"Stopped by you"` instead of `"Request refused"`.

#### 2.2. "Documents and web pages for this request were read by the cloud model." shown on a request with no documents or web pages
- **Status before fix**: **Really broken (backend eager warning, not stale frontend state).**
- **Cause**: On the frontend, `RUN_SUBMITTED` in `web/src/state.ts` already clears `run.warnings` via `emptyRunState()`. However, in `src/access_layer/app/session.py`, the initial `tagging` status unconditionally appended `"reader_cloud"` whenever `reader == "cloud"`, before tagging or planning even ran — so every request (including balance reads and seed-phrase refusals with no attachments or web pages) received `"reader_cloud"` and displayed the banner.
- **Fix**: Removed the eager `"reader_cloud"` emission from the pre-tagging block in `src/access_layer/app/session.py`, and emitted `_on_runtime_warning("reader_cloud")` inside `_recorded_extract` when `reader == "cloud"` so the warning is only sent (and recorded in the run record) when that run actually sends document or web text to the cloud reader.

#### 2.3. "Search API key cleared." repeated on every later Settings save
- **Status before fix**: **Frontend stale display was already removed by the single-Save refactor; backend still had a minor over-reporting bug.**
- **Cause**: In the 1 Dec morning build (`b28796b`), `WebSearchPanel` had its own Save/Delete controls and displayed the global `setupNotice.message`. In the current single-Save Settings architecture, `WebSearchPanel` no longer renders `setupNotice`, resets `clearIds` on save (`finishSettingsSave`), and `collect()` only sets `clearSearchApiKey` when `clearIds[opt.id] && opt.hasKey`. On the backend, however, `apply_page_setup` in `src/access_layer/app/session.py` returned `"Settings saved. Search API key cleared."` whenever `clear_search_api_key: true` was passed even if no key was set (and similarly for `clear_api_key`).
- **Fix**: In `src/access_layer/app/session.py`, tracked `search_key_cleared = bool(search_target.api_key)` and `api_key_cleared = bool(target.api_key)` so `"Search API key cleared."` / `"Saved API key cleared."` is only returned when a key was actually present and cleared in that save.

#### 2.4. User's chat bubble shown twice
- **Status before fix**: **Really broken.**
- **When it happened**: After answering a clarification question (`clarifications.length > 0`).
- **Cause**: `web/src/App.tsx` already renders the user's request in `.kibo-user-bubble`, and `web/src/components/RunTimeline.tsx` rendered a second `<p className="clarification-request-line">` with `requestText` inside `#run-clarifications` whenever `clarifications.length > 0`.
- **Fix**: Removed the duplicate `requestText` paragraph from `web/src/components/RunTimeline.tsx` (and stopped passing `requestText` from `web/src/App.tsx` to `<RunTimeline>`), leaving only the clarification Q&A list under `#run-clarifications`.

#### 2.5. Approval card text `"rule 6 failed: …"`
- **Status before fix**: **Really broken.**
- **Cause**: `src/access_layer/policy/auto_approve.py` (`AutoApprover.eligible`) returned `"rule 6 failed: step runs inside a branch conditioned on document or web output"` when `origin_rules and branch_causes`.
- **Fix**: Replaced it with a plain-English sentence matching the other user-facing reasons in `auto_approve.py`: `"This step depends on an answer from a document or web page, so I'm asking you to confirm."`.

### 3. FL-054: Reader choice resets after page refresh and login
- **Status before fix**: **Backend persistence was already wired into `page_defaults`, but frontend restore/save still had bugs.**
- **Cause**:
  1. In `web/src/App.tsx`, the unlock restore `useEffect` checked `pageDefaults?.reader === "cloud" && state.connection.cloudReaderAvailable`, but omitted `state.connection.cloudReaderAvailable` from its dependency array and immediately set `pageDefaultsAppliedRef.current = true`. If `cloudSetup` arrived before `cloudReaderAvailable` was `true`, `"cloud"` was never restored.
  2. In `web/src/App.tsx`, the chat composer's `onReaderChange` only dispatched `SET_COMPOSER_READER` locally without calling `rememberChoice({ reader })` (unlike the other composer pickers).
- **Fix**:
  - Split `readerDefaultAppliedRef` from `pageDefaultsAppliedRef` in `web/src/App.tsx` and added `cloudReaderAvailable` to the `useEffect` dependencies so `"cloud"` is restored as soon as `cloudReaderAvailable` is true (and `"local"` is also restored explicitly).
  - Added `pickReader` in `web/src/App.tsx` so changing the reader in the chat composer also calls `rememberChoice({ reader })`.
  - Added `test_reader_choice_persists_across_relogin_and_restart` to `tests/pytest/test_settings_save_and_persist.py` covering save-defaults-only (`reader: "cloud"`), re-login on the same server (page refresh), full app restart, and switching back to `"local"`.

---

## Files changed

- `web/src/components/RunTimeline.tsx` (FL-046 `isSameStage` guard; FL-053.4 remove duplicate `requestText`)
- `web/src/App.tsx` (FL-053.4 drop unused `requestText` prop; FL-054 `readerDefaultAppliedRef` + `cloudReaderAvailable` dep + `pickReader`)
- `web/src/state.ts` (FL-053.1 `clarification_cancelled` fallback)
- `web/src/resultHeadline.ts` (FL-053.1 `clarification_cancelled` in `USER_CANCELLED_CODES`)
- `src/access_layer/app/session.py` (FL-053.1 `clarification_cancelled`; FL-053.2 runtime `reader_cloud` warning only when extractor runs; FL-053.3 key-cleared message only when a key was actually cleared)
- `src/access_layer/app/display_names.py` (FL-053.1 `clarification_cancelled` friendly message)
- `src/access_layer/policy/auto_approve.py` (FL-053.5 plain-English branch-cause reason)
- `tests/pytest/test_fix58_page_bugs.py` (new tests for FL-053.1, FL-053.2, FL-053.3, FL-053.5)
- `tests/pytest/test_settings_save_and_persist.py` (FL-054 `test_reader_choice_persists_across_relogin_and_restart`)
- `tests/pytest/test_app.py`, `tests/pytest/test_fix33.py`, `tests/pytest/test_policy.py` (updated 4 assertions that previously checked the old buggy behavior)
- `evidence/FAILURE_LOG.md` (updated FL-046, FL-053, FL-054 rows only)

---

## Checks

- `.venv/Scripts/python.exe -m pytest -q --tb=short`: **1657 passed, 4 failed** (the 4 failures are the known Windows-only failures noted in the spec: 2 in `tests/pytest/test_oa_tickets.py` for POSIX `0o600` file mode and 2 in `tests/pytest/test_local_timeout_and_helios_check.py` for Helios binary execution).
- `npm --prefix web run build`: **passed** (`tsc --noEmit && vite build`, exit code 0).

## Not done

- Nothing left undone from the FIX58 spec. Browser visual re-verification can be done during the next hand-test pass.
