# FIX67: Local planner failure asks before using the cloud model

## What changed and why

In Local planner mode (`planner_mode == "local"`), commit `2bd1b64` had passed `fallback_to_cloud=False` to `plan()` and only passed `confirm_cloud` when `self.cloud_planner_ask` was true. As a result, a failing or unreachable local model (`plan_failed`, `too_many_turns`, or `front.llm` `request_failed`) ended the run immediately instead of offering to use the configured cloud model.

Changes made:

1. **`src/access_layer/app/session.py`**
   - In `_execute_prompt` (`_call_planner` call site): changed `fallback_to_cloud=False` to `fallback_to_cloud=not cloud_mode`, always passed `confirm_cloud=None if cloud_mode else _confirm_cloud`, and updated the inline comment.
   - In `_confirm_cloud`: added an early `if reason == "complex" and not self.cloud_planner_ask: return True` so `cloud_planner_ask=False` keeps skipping the prompt for complexity-threshold routing while local failures (`local_failed`, `local_unreachable`) ALWAYS ask `"Use the cloud model for this request?"` (`["Approve", "Deny"]`) with the existing wording.
   - Cloud mode (`planner_mode == "cloud"`), no-cloud-configured errors, and model-returned `action: error` (which `plan()` never escalates) remain unchanged.

2. **`src/access_layer/front/planner.py`**
   - Updated the `cloud_declined` error message to:
     `"The request was not sent to the cloud model. Try a simpler request, or rephrase it."`
   - Updated the `plan()` docstring so it no longer states that Local mode disables fallback on local failure.

3. **`web/src/state.ts`**
   - Updated `explainRunError` for `cloud_declined` from the complexity-only wording (`"Raise the cloud threshold in Settings or turn off the cloud model to keep requests local."`) to:
     `"I didn't send this to the cloud model. Try a simpler request or rephrase it; to keep complex requests local, raise the cloud threshold in Settings."`
     so it fits both complexity-threshold declines and local-failure declines without contradiction.
   - Checked how the page shows which model planned the run: `session.py` sends `"model": getattr(plan_res, "used", "local")` in the `"planning"` status detail, `web/src/bridge.ts` maps `detail.model` to `plannerModel`, and `web/src/components/RunTimeline.tsx` renders `"Planned by the cloud model"` when `plannerModel === "cloud"`. No change was needed there.

4. **`README.md`**
   - Updated line 223 (`planner_mode` description) so it states that Local mode asks Approve / Deny before switching to the cloud when the local model fails or is not running.

5. **Tests**
   - Added `tests/pytest/test_fix67_local_fallback.py` (11 test cases) covering:
     - `plan_failed` -> asks -> Approve -> cloud plans, planning status reports `"model": "cloud"`, egress records 2 local calls + 1 `cloud_model` record (`purpose: "planning"`, cloud host, masked request), and run record captures it;
     - `plan_failed` -> asks -> Deny -> no cloud record, `cloud_declined` with the new `"or rephrase it"` message;
     - `local_unreachable` (`front.llm` `request_failed`) -> asks with `"not running"` wording -> Approve -> cloud plans;
     - `too_many_turns` -> asks -> Approve -> cloud plans;
     - `cloud_planner_ask=False` -> still asks on local failure, still does NOT ask on complex (`score >= threshold`);
     - no cloud model configured -> `plan_failed` without asking;
     - model-returned `action: error` (`ambiguous_prompt`, `unknown_contact`, `unsupported_action`) -> no cloud question, no cloud call;
     - Cloud mode unchanged (no question, cloud plans);
     - cloud call failure (`http_error`) after Approve -> attempted cloud call is still recorded in both `detail["egress"]` and `session.last_run_record["external"]["egress"]`.
   - Updated `tests/pytest/test_planner_mode_and_receipts.py` (`test_local_mode_does_not_switch_to_the_cloud_when_local_fails` -> `test_local_mode_asks_and_switches_to_the_cloud_when_local_fails`) which previously pinned `fallback_to_cloud=False`.

## Egress on this path ("What left this computer" — before and after)

- **Before:** In Local mode, `fallback_to_cloud=False` prevented any cloud call after a local failure, so only local model calls (`local_model_calls`) were recorded.
- **After:**
  - `front/planner.py` (`_call_with_retry`, line 248) calls `notify_llm_call(url=getattr(llm, "base_url", None), messages=call_messages, slot=slot, purpose="planning")` **before** invoking `llm(call_messages)` (and `front/llm.py` line 343 also notifies before sending the HTTP request when not suppressed).
  - On escalation after Approve, `plan()` calls `_run_attempt(..., cloud_llm, ..., slot="cloud")`. `_on_planner_llm_call` in `session.py` sees `slot == "cloud"` and calls `recorder.record_model(...)` with `is_local=False`, `purpose="planning"`, the cloud URL/host, label, unlinkable/zk-API metadata, and the masked messages. Because this runs inside `net_transport.run_scope(_ask_own_ip, recorder.note_route, ...)`, the route (`tor` or `own_ip`) is attached to the cloud record identically to Cloud mode.
  - Local attempts before escalation stay recorded as local (`local_model_calls`).
  - On Deny, `_ensure_cloud_approved` raises `cloud_declined` before `_run_attempt(..., cloud_llm, ...)` runs, so zero cloud records are written.
  - If the cloud call fails after Approve (e.g. `http_error`, `request_failed`, or `plan_failed`), `notify_llm_call` has already fired before the request was attempted, and `AppSession.run_once` attaches `recorder.to_dict()` to both `error` status `detail["egress"]` and the finalized run record (`external.egress`). No changes to `front/llm.py` or `app/egress.py` were needed.

## `docs/report_evidence/` lines to update (not edited here)

Per Rules, `docs/report_evidence/` was not modified. The following lines need updating in that session:

- **`docs/report_evidence/04_PRIVACY.md:88`**:
  > `In \`planner_mode: "local"\`, a failing local model errors rather than switching to cloud.`
  - Update to reflect that in `planner_mode: "local"`, a failing or unreachable local model (`plan_failed`, `too_many_turns`, `local_unreachable`) asks the user (`Approve` / `Deny`) before switching to the cloud model (always asking even if `cloud_planner_ask` is `false`).
- **`docs/report_evidence/04_PRIVACY.md:89`**:
  > `When \`cloud_planner_ask\` is \`true\` (default) and \`planner_mode == "local"\`, \`AppSession._confirm_cloud\` prompts the browser page once per run (\`["Approve", "Deny"]\`). Denying or timing out raises \`cloud_declined\`.`
  - Clarify that `cloud_planner_ask` governs complexity-threshold routing, whereas local-failure fallback always prompts `Approve` / `Deny`.
- Note: `docs/report_evidence/01_BUILT_AND_REUSED.md:26`, `docs/report_evidence/02_HOW_IT_WORKS.md:100`, and `docs/report_evidence/03_USER_CONTROL.md:72, 99` already describe local-failure fallback to cloud; they may also be checked to mention `local_unreachable` and that failure fallback always asks even when `cloud_planner_ask` is `false`.

## Verification results

- **Web build** (`npm --prefix web run build`): **PASSED** (`tsc --noEmit && vite build`, built in 3.09s).
- **Full pytest suite** (`.venv/Scripts/python.exe -m pytest -q --tb=short`): **2018 passed, 2 failed** (146.19s).
  - All 11 new tests in `tests/pytest/test_fix67_local_fallback.py` and all tests in `tests/pytest/test_planner_mode_and_receipts.py` passed.
  - The 2 failures are pre-existing and unrelated to FIX67 (none of their files were edited):
    1. `tests/pytest/test_fix46_human_outputs.py::test_all_answer_messages_friendly_and_mapped` (`AssertionError: assert 'document' in 'total due: 42 usdc.'`)
    2. `tests/pytest/test_front.py::test_fix22_extractor_prompt_types_block` (`EXTRACTOR_SYSTEM_PROMPT` text mismatch)

## Anything not done

- None for FIX67. (`docs/report_evidence/` lines are listed above for the session that owns those uncommitted edits.)
