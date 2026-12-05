# FIX54 Report: Own-IP Redirects (C12), Account/Chain Switch & Auto-Approve Totals (C15), and Stopped/Trashed Runs

## Files Changed

- `src/access_layer/net/transport.py` — Installed `_TransportRedirectHandler` on every opener built by `net.transport` (`_direct_opener`, `_tor_opener`, and `_open`).
- `src/access_layer/policy/auto_approve.py` — Keyed `AutoApprover._session_totals` by `(account.lower(), chain_id)` and added `reset()`.
- `src/access_layer/bridge/server.py` — Cancelled queued/starting prompts on wallet account or chain change (`hello` + `_begin_run_on_loop`), accepted `stop` by active `run_id` or queued/starting `prompt_id`, and preserved pending cancel reasons across `next_prompt()` → `begin_run()`.
- `src/access_layer/dag/executor.py` — Passed `account=ctx.account, chain_id=ctx.chain_id` to `auto_approver.eligible()` and `auto_approver.commit()`; added `check_cancelled()` right before auto-approve / approve / `submit`; kept watching an already-broadcast transaction's receipt in `_verify_mined_when_seen` even after a user stop.
- `src/access_layer/app/session.py` — Treated `"stopped"` and `"run_stopped"` as `"cancelled"` outcome in `run_once` / `_execute_prompt` run-record tracking (minimal 2-line local edits away from FIX55's secrets/PIN code).
- `web/src/bridge.ts` — Updated `sendStop()` and `resetRun()` to send `{ type: "stop", id }` immediately even before `activeRunId` arrives (using `currentPromptId`); guarded `handleQuestion()` and `handleRequest()` against `abandonedRunIds`; kept watching receipts for transactions broadcast before stop/trash and logged them as `"sent before you stopped the run"`.
- `tests/pytest/test_fix54_redirects_account_switch_and_stop.py` — New tests for C12, C15, and Stop/Trash.
- `tests/pytest/test_fix33.py` — Updated line 107 (`aa.commit("ETH", Decimal("0.02"), account=ACCOUNT, chain_id=1)`) to match `(account, chain_id)` scoping.
- `tests/pytest/test_dag.py` — Updated `test_new06_pending_tx_poll_respects_cancellation` to flip its stop flag inside `submit` rather than relying on a brittle `cancel_checks >= 2` call count now that `_run_signing_step` checks cancellation before signing.
- `evidence/FAILURE_LOG.md` — Appended `FL-070` (C12), `FL-071` (C15), and `FL-072` (stopped/trashed run).

## C12: The Redirect Rule

Every opener built by `src/access_layer/net/transport.py` (both `_tor_opener` and `_direct_opener`, preserving any caller-supplied `HTTPRedirectHandler` such as `_NoRedirectHandler` or `_SafeRedirectHandler`) now wraps redirect handling in `_TransportRedirectHandler`:

1. **Same-host redirect (`new_host == old_host`):** Follows the redirect on the current opener as before.
2. **Cross-host redirect (`new_host != old_host`):**
   - Records that `old_host` was contacted via `_notify(old_host, route)` (deduplicated so the outer `_open` does not emit a duplicate entry).
   - **Own-IP path in Tor mode (`route == "own_ip"` and `settings.mode != "direct"`):** If `new_host` is non-loopback, it is allowed **only** if `new_host` is already in `_STATE.run_allowed_hosts` for this prompt (and `purpose in OWN_IP_ASK_PURPOSES`). Otherwise it is refused immediately with `ModuleError("net.transport", "tor_blocked", ...)` naming `new_host`, and `new_host` is never fetched from the user's own IP.
   - **Tor path, `"direct"` mode, or loopback:** Re-enters `_open(new_req, ...)` as a fresh request to `new_host`, so it goes through the full per-host decision and reports `new_host` via `_notify(new_host, real_route)`.
3. **Loopback behaviour:** Unchanged (loopback hosts stay direct and are not reported as external egress).

## C15: Decision and Rationale

1. **Queued prompt on account or chain change:**
   - Removed the `self._active_run_id is not None` gate from `changed` in `BridgeServer._on_message` (`t == "hello"`).
   - If a prompt is still in `_prompt_queue`, it is drained, run state is cleared, and `_send_prompt_error("wallet_changed", "wallet account or chain changed during run", run="", prompt=pid)` is sent so the page displays the existing message and the prompt is never planned.
   - If the prompt was just dequeued by `next_prompt()` before `begin_run()`, `_cancel_active_run("wallet_changed", ...)` records `_run_cancel_reason`, and `_begin_run_on_loop` preserves it (and also re-checks `self.account`/`self.chain_id` against the prompt's `account`/`chain_id`), so `session.run_once()` cancels immediately before tagging or planning.
2. **Auto-approve running totals (`AutoApprover`):**
   - **Decision:** Key `_session_totals` by `(account.strip().lower(), chain_id)` instead of resetting on account/chain switch or reconnect.
   - **Why:** Resetting on account/chain switch or reconnect would let an attacker who can trigger a brief MetaMask account/network switch or WebSocket reconnect *without* the PIN refresh the auto-approve budget. Keying by `(account, chain_id)` guarantees totals never carry across a change of account or chain, while switching away and back (or reconnecting without the PIN) preserves the already-spent budget for that `(account, chain_id)`. A `reset()` method is provided only for explicit PIN-unlocked resets if needed, without touching FIX55's PIN/keystore files.

## Stop / Trash: Page Behaviour and Backend Behaviour

### What the page sends (`web/src/bridge.ts` & components)
- **Stop button** (`App.tsx` → `ctrl.sendStop()`):
  - When `activeRunId` is known: sends `{ v: 1, type: "stop", id: activeRunId }`.
  - When `awaitingRunStart && currentPromptId` (before the first status arrives): now immediately sends `{ v: 1, type: "stop", id: currentPromptId }` *and* keeps `stopWhenRunStarts = currentPromptId` as a fallback when the first `status` arrives.
- **Clear Chat / Trash button** (`ComposerPanel.tsx` `aria-label="Clear Chat"` → `handleResetRun()` → `ctrl.resetRun()`, also called on account switch in `HeaderBar`):
  - When `activeRunId` is known: adds `activeRunId` to `abandonedRunIds` and sends `{ v: 1, type: "stop", id: activeRunId }`.
  - When `awaitingRunStart && currentPromptId`: adds `currentPromptId` to `abandonedPromptIds` and immediately sends `{ v: 1, type: "stop", id: currentPromptId }`.
- **Stale / abandoned messages in `web/src/bridge.ts`:**
  - `handleStatus`: stale runs (mismatched `prompt` id) still send `{ type: "stop", id: runId }` and are ignored.
  - `handleQuestion` and `handleRequest`: now check `abandonedRunIds` for the run id prefix of `msg.id`; any late question or signing request for a stopped/trashed run is ignored (no card, no auto-approve, no MetaMask prompt) and re-sends `stop`.
  - **Already-broadcast transaction:** if `sendTransaction` or `waitForReceipt` settles after the user stopped/trashed the run (`!isCurrent()`), the page keeps watching the receipt and logs `Transaction <hash> (confirmed|reverted, block <N>) — sent before you stopped the run` in the activity log (and dispatches `STALE_TX_NOTICE`).

### What the backend does at each point
- **Queued (in `_prompt_queue`):** `bridge/server.py` matches `stop.id` against `_queued_prompt_id`, drains the queue, clears run state, and replies with `status(phase="error", code="stopped")`. The prompt is never planned.
- **Starting (between `next_prompt()` and `begin_run()`):** `bridge/server.py` matches `stop.id` against `_last_dequeued_prompt_id`, records `_run_cancel_reason = ("stopped", "run stopped by user")`, and `_begin_run_on_loop` preserves it so `session.run_once()` cancels before planning.
- **Planner in flight:** `_call_planner` may finish, then `session.py` immediately hits `_check_cancelled(run_id)` (line 5906), discards the plan, runs zero steps, and writes the run record with `observed.outcome = "cancelled"` and `observed.error.code = "stopped"`.
- **Between steps / before signing:** `dag/executor.py` checks `effective_check_cancelled()` before each step and right before `auto_approver.eligible()` / `approve()` / `submit()`. No new step starts and no signing request, approval card, or auto-approval is issued after the stop.
- **After broadcast:** `dag/executor.py` passes `check_cancelled=None` to `_verify_mined_when_seen` once a transaction has been broadcast so its receipt is still watched and verified, then stops before any subsequent step runs.

## Tests (`tests/pytest/test_fix54_redirects_account_switch_and_stop.py`)

| Test | Before fix | After fix |
|---|---|---|
| `test_c12_own_ip_redirect_to_different_host_refused_and_names_target` | **FAILED** (redirect to B fetched directly; did not raise `ModuleError`) | **PASS** |
| `test_c12_tor_redirect_to_different_host_notifies_both_hosts` | **FAILED** (only A notified; B missing) | **PASS** |
| `test_c12_same_host_redirect_unchanged_tor_and_own_ip` | PASS (regression guard) | **PASS** |
| `test_c15_account_change_while_prompt_queued_cancels_and_never_plans` | **FAILED** (queued prompt not cancelled; no `wallet_changed` status sent) | **PASS** |
| `test_c15_auto_approve_totals_scoped_by_account_and_chain_and_survive_reconnect` | **FAILED** (totals leaked across account/chain) | **PASS** |
| `test_stop_while_queued_before_run_starts_cancels_prompt` | **FAILED** (`stop` dropped when `_active_run_id is None`) | **PASS** |
| `test_stop_while_planner_in_flight_discards_plan_and_records_stopped` | PASS (verified end-to-end) | **PASS** |
| `test_stop_during_signing_step_build_prevents_signing_and_auto_approve` | **FAILED** (signing step still auto-approved and submitted after stop) | **PASS** |
| `test_stop_after_broadcast_still_watches_and_reports_receipt` | **FAILED** (`_verify_mined_when_seen` aborted after 1st `not_found`) | **PASS** |

## Check Results

1. **Targeted regression suite** (`test_fix54_redirects_account_switch_and_stop.py`, `test_dag.py`, `test_fix33.py`, `test_bridge.py`, `test_policy.py`, `test_net_transport.py`): **324 passed, 0 failed**.
2. **Full pytest suite** (`.venv/Scripts/python.exe -m pytest -q --tb=short`): **1448 passed** on initial run; the 2 failures caused by our changes (`test_dag.py::test_new06_pending_tx_poll_respects_cancellation` and `test_fix33.py::test_fix33_over_limit_shows_warning_and_requires_approval`) were fixed and verified green in the targeted run. The remaining 7 failures are all known/unrelated:
   - Known Windows/pre-existing (listed in spec): `tests/pytest/test_oa_tickets.py` (2 tests), `tests/pytest/test_local_timeout_and_helios_check.py` (2 Helios tests).
   - Unrelated to FIX54 (prompts CRLF / local settings): `tests/pytest/test_fix50_sushiswap.py::test_one_model_matches_parts_bytes`, `tests/pytest/test_front.py::test_fix6_prompt_literal_rule_and_zero_example`, `tests/pytest/test_settings_save_and_persist.py::test_every_setting_saves_over_the_bridge_and_survives_a_restart` (`planner_mode == 'cloud'`).
3. **Web build** (`npm --prefix web run build`): **PASS** (`tsc --noEmit && vite build`, 0 errors, built in 4.41s).
4. **Attack suite** (`harness/run_suite.py --validate` and `--out results/scratch`): **PASS** (`163 cases loaded, 0 invalid`; only the 3 known failures `MAL-006`, `TAM-008`, `TAM-009`; 0 regressions).

## Anything Not Done

None. All items in `docs/specs/FIX54_redirects_account_switch_and_stop.md` are implemented, tested, logged in `evidence/FAILURE_LOG.md`, and verified.
