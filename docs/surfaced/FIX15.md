# Surfaced items — FIX15 (First-hand test fixes)

## Cap accounting for `tx_pending` and `tx_stuck_nonce_gap`
- Where: `src/access_layer/dag/executor.py:_run_signing_step`
- Question: How does cap and auto-approve accounting handle `tx_pending` and `tx_stuck_nonce_gap` today, and should broadcast transactions whose final status is pending or stuck on a nonce gap reserve spending cap budget?
- What I did for now: Left cap accounting completely unchanged as instructed (`CapLedger.commit` and `AutoApprover.commit` are called only after `submit` returns `"success"`—or an on-chain receipt with `status == 1` is found—and `verify_mined` passes). As a result, `tx_pending`, `tx_stuck_nonce_gap`, `tx_not_found`, `tx_reverted`, and `tx_failed` all record `0` spent against `CapLedger` and `AutoApprover`.
- Options:
  1. Keep committing only on confirmed mined success (current behavior).
  2. Reserve the step's spend in `CapLedger` / `AutoApprover` whenever a transaction hash was broadcast (`tx_pending`) and release only if proved dropped or replaced.
- Risk if left as is: If a `tx_pending` transaction eventually mines on-chain after the run stops and reports `tx_pending`, the session's `CapLedger` / `AutoApprover` will not have debited that transfer, allowing an immediate retry in a new run without counting the in-flight spend.

## Removal of `examples/app_settings.local.json` without a delete/shell tool
- Where: `examples/app_settings.local.json`
- Question: Can `examples/app_settings.local.json` be deleted from disk and git now that `examples/app_settings.json` is local-only and cloud config lives in `examples/app_settings.cloud.json`?
- What I did for now: Updated `examples/app_settings.json` to the local-only configuration, created `examples/app_settings.cloud.json` with the previous `cloud_llm` configuration, and removed all references to `examples/app_settings.local.json` from `README.md`, `docs/modules/app.md`, and `tests/pytest/test_app.py`. Because shell commands are forbidden and no file-deletion tool is available here, `examples/app_settings.local.json` still exists on disk.
- Options:
  1. Run `git rm examples/app_settings.local.json` in the orchestrator cleanup step (Recommended).
  2. Delete the file manually before committing.
- Risk if left as is: Extra redundant file left in `examples/`, though no code, docs, or tests reference it.

## Non-caching of `"pending"` results and `ctx.rpc is None` fallback
- Where: `src/access_layer/bridge/server.py` (`_FINAL_STATUSES`, `_on_message`, `request`) and `src/access_layer/dag/executor.py:_classify_non_success_tx`
- Question: Should `BridgeServer._results` cache `"pending"` results, and how should `_classify_non_success_tx` behave when a non-success result includes a `hash` but `ctx.rpc` is `None`?
- What I did for now: Excluded `"pending"` from `BridgeServer._results` caching (only `"success"`, `"reverted"`, `"rejected"` are cached) so `"pending"` results are never treated as settled on retry; and when `ctx.rpc is None`, fell back to `ModuleError("dag.executor", "tx_failed", "The wallet could not send the transaction.", {"node_id": step_id, "hash": tx_hash, "receipt": receipt})`.
- Options:
  1. Keep `"pending"` uncached and fall back to `tx_failed` when `ctx.rpc is None` (current conservative behavior).
  2. Map `"pending"` -> `tx_pending` and `"reverted"` -> `tx_reverted` even when `ctx.rpc is None`.
- Risk if left as is: Negligible in live `AppSession` runs (which always supply `HttpRpcClient`), while synthetic tests calling `run_dag` with `rpc=None` and a hashed failure receive `tx_failed` instead of an unverified on-chain classification.

## Paste range updates on repeated boundary characters without cursor selection
- Where: `web/src/state.ts:updatePasteRangesForEdit`
- Question: When the user edits plain text immediately adjacent to a paste range that starts or ends with repeated identical characters (e.g., typing `"1"` right before `"10"` where `"10"` is pasted), pure `(oldText, newText, pastes)` string diffing via common prefix + suffix cannot always distinguish whether the edit occurred before the boundary or inside the identical character run.
- What I did for now: Implemented `updatePasteRangesForEdit(oldText, newText, pastes)` using longest common prefix and longest common suffix as specified, and documented all five edit cases (`before`, `after`, `inside`, `crossing left/right boundary`, `empty drop`) cleanly. For `"Yes, paste it"` insertions and `"Remove"` chip clicks, exact `(start, end)` selection/range offsets are passed explicitly via `ACCEPT_PASTE` and `REMOVE_PASTE` so adjacent boundary pastes never misalign.
- Options:
  1. Keep pure `(oldText, newText, pastes)` common-prefix/suffix tracking on typing.
  2. Extend `SET_COMPOSER_TEXT` with the textarea's selection offsets before/after change if exact boundary disambiguation on identical characters is desired.
- Risk if left as is: Rare off-by-one boundary shift when inserting or deleting the exact same boundary character touching a paste range; the `"What will be sent"` preview immediately makes the active paste boundaries visible to the user before Run.

## Tests and frontend build not executed (no shell commands)
- Where: `tests/` (`pytest`), `web/` (`npm run build` / `tsc --noEmit`)
- Question: Do all existing and new unit tests and the strict TypeScript + Vite build pass after FIX15 changes?
- What I did for now: Static-checked all modified Python modules, test files, and TypeScript/React components (`strict: true`) against existing interfaces and contract tests; could not execute `pytest`, `tsc`, or `vite build` because shell commands are disabled in this session.
- Options:
  1. Run `.venv/Scripts/python.exe -m pytest -q` and `npm --prefix web run build`, and `git rm examples/app_settings.local.json`.
- Risk if left as is: Unexecuted runtime/compiler verification until the orchestrator runs the test suite and frontend build.
