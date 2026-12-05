# FIX82 — Stop during "Submitting request…" gives immediate feedback

## Issue fixed
- **STOP_DELAY (`redteam_scratch/findings/STOP_DELAY.md`)**: Pressing Stop while the page showed `"Submitting request…"` gave no timeline feedback for 10–20 s while `check_rpc_chain_id(rpc)` (`eth_chainId`) ran over Tor, and after `eth_chainId` returned the session continued through attachment extraction, tagging, and ENS resolution before checking cancellation.

## What changed
- `web/src/components/RunTimeline.tsx` (`RunTimelineProps`, `resolveTargetStage`, `RunTimeline`):
  - Added optional `stopRequested?: boolean` prop.
  - When `stopRequested` is true and `phase` is non-terminal (not `"idle"`, `"done"`, or `"error"`), `resolveTargetStage` returns `{ key: "stopping", label: "Stopping…", isError: false }`, bypassing `stageNote` override and the 150 ms fade delay so `"Stopping…"` appears immediately with existing active-stage styling (no new colours).
  - Clears automatically when the terminal status arrives (`state.ts` resets `stopRequested` to `false` on terminal `STATUS_RECEIVED`, and `RunTimeline` switches to the terminal stopped/error line).
- `web/src/App.tsx` (`App` render):
  - Passed `stopRequested={state.run.stopRequested}` into `<RunTimeline>`.
- `src/access_layer/app/session.py` (`AppSession._execute_prompt`):
  - Added `self._check_cancelled(run_id)` immediately after `check_rpc_chain_id(rpc)` returns (before `rpc_chain_id` mismatch check, attachment extraction, tagging, and `resolve_tagged_ens`), so a stopped run exits as `stopped` as soon as `eth_chainId` returns.

## Tests added
- `tests/pytest/test_fix82_stop_feedback.py`:
  - `test_stop_during_check_rpc_chain_id_ends_stopped_before_ens_doc_or_planner`: fake RPC sets the cancel reason during `eth_chainId`; verifies the run ends with `status: error` (`code: "stopped"`) without calling `doc_text`, `tagger`, `resolve_tagged_ens`, `planner`, `llm`, or any later RPC method.
  - `test_run_timeline_reads_stop_requested_and_renders_stopping`: source-contract test checking `RunTimeline.tsx` reads `stopRequested` and renders `"Stopping"`, and `App.tsx` passes `stopRequested={state.run.stopRequested}`.

## Checks
- `pytest tests/pytest/test_fix82_stop_feedback.py`: **2 passed**.
- Full `pytest -q --tb=short -p no:cacheprovider`: **1990 passed, 2 failed** (the 2 failures are pre-existing `ApprovalCard.tsx` contract assertions in `tests/pytest/test_bridge.py`: `test_fix16_web_ui_contracts` and `test_fix22_web_ui_still_unclear_question_gap_and_approval_brackets`, untouched by FIX82).
- `npm --prefix web run build`: **passed** (`tsc --noEmit && vite build`).
- Attack suite (`harness/run_suite.py --validate` & `--out results/fix82`, deleted afterwards): **195 loaded, 0 invalid; 118 pass, 11 known_failure, 0 fail, 0 error, 66 skipped**. No attack cases changed.

## Not fixed (by design / documented limitation)
- Timeouts, Tor retry logic (`net/transport.py`), and active socket interruption were not changed per spec. An in-flight `eth_chainId` over a slow/blocked Tor circuit can still take up to 10–20 s to return, though the UI now displays `"Stopping…"` immediately and the backend aborts as soon as `eth_chainId` returns.

## Files touched outside spec list
- None.
