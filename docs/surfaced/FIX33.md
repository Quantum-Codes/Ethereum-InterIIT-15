# FIX33 Report: Under-Limit Signing Straight to Wallet

## Test and Build Results
- **pytest before**: `848 passed in 22.40s`
- **pytest after**: `861 passed in 15.68s`
- **page build (`npm --prefix web run build`) last line**: `✓ built in 3.03s`

## Files Changed
- [auto_approve.py](file:///D:/Code/0%20InterIIT%20Ethereum/code/src/access_layer/policy/auto_approve.py) — expanded `AutoApprover` to all signing tools (`send`, `swap`, `swap_and_send`, `approve`, `revoke_allowance`, `reset_allowance`, `transferfrom`, `permit`, `approve_permit2`, `sign_permit2_permit`), allowed `0` amount for revokes/resets, fixed rule-2/trust origin checks to allow `{"user", "paste", "address_book", "chain"}` (and calculations on those) while blocking `doc`, `web`, `ens`, `planner`-only, and rule-6 branches, and formatted the `Over your no-click limit: ...` message.
- [executor.py](file:///D:/Code/0%20InterIIT%20Ethereum/code/src/access_layer/dag/executor.py) — added `ask_before_every: bool = False` to `run_dag` / `_run_signing_step`, appended `Over your no-click limit: ...` or `Needs your click: <reason>.` to `summary["lines"]` when not auto-approved (unless `ask_before_every` is on), and marked executor-inserted `.approve`/`.reset` system spenders with `address_book` origin.
- [server.py](file:///D:/Code/0%20InterIIT%20Ethereum/code/src/access_layer/bridge/server.py) — added `"auto": true|false` to request payloads, added `ask_before_every` prompt field (bool; non-bool `bad_prompt`), and `ask_before_every_signing` on `hello`.
- [adapter.py](file:///D:/Code/0%20InterIIT%20Ethereum/code/src/access_layer/bridge/adapter.py) — added `BridgeSession.set_ask_before_every_signing`.
- [egress.py](file:///D:/Code/0%20InterIIT%20Ethereum/code/src/access_layer/app/egress.py) — added `record_signing_step` and `signing_steps` in `EgressRecorder.to_dict()`.
- [session.py](file:///D:/Code/0%20InterIIT%20Ethereum/code/src/access_layer/app/session.py) — added `ask_before_every_signing` setting, `prompt.ask_before_every` handling, `approval` labels (`sent without a click (under limit)` / `approved by you`) in `_build_done_detail` and `EgressRecorder`.
- [__main__.py](file:///D:/Code/0%20InterIIT Ethereum/code/src/access_layer/app/__main__.py) — wired `settings.ask_before_every_signing` into `BridgeServer` and `AppSession`.
- [policy.json](file:///D:/Code/0%20InterIIT%20Ethereum/code/examples/send_eth/policy.json) — set `auto_approve_limit` to `ETH: 0.05`, `WETH: 0.05`, `USDC: 50`, `USDT: 50`, `DAI: 50`.
- [app_settings.json](file:///D:/Code/0%20InterIIT%20Ethereum/code/examples/app_settings.json) — added `"ask_before_every_signing": false`.
- [app_settings.cloud.json](file:///D:/Code/0%20InterIIT%20Ethereum/code/examples/app_settings.cloud.json) — added `"ask_before_every_signing": false`.
- [types.ts](file:///D:/Code/0%20InterIIT%20Ethereum/code/web/src/types.ts), [state.ts](file:///D:/Code/0%20InterIIT%20Ethereum/code/web/src/state.ts), [bridge.ts](file:///D:/Code/0%20InterIIT%20Ethereum/code/web/src/bridge.ts), [ComposerPanel.tsx](file:///D:/Code/0%20InterIIT%20Ethereum/code/web/src/components/ComposerPanel.tsx), [ApprovalCard.tsx](file:///D:/Code/0%20InterIIT%20Ethereum/code/web/src/components/ApprovalCard.tsx), [ResultPanel.tsx](file:///D:/Code/0%20InterIIT%20Ethereum/code/web/src/components/ResultPanel.tsx), [WhatLeftPanel.tsx](file:///D:/Code/0%20InterIIT%20Ethereum/code/web/src/components/WhatLeftPanel.tsx), [App.tsx](file:///D:/Code/0%20InterIIT%20Ethereum/code/web/src/App.tsx) — added `"Ask me before every signing action"` toggle, `msg.auto === true` gating, wallet status progression (`Waiting for wallet`, `Sent`, `Mined`, `Rejected in wallet`), and `sent without a click (under limit)` / `approved by you` labels in ResultPanel and WhatLeftPanel.
- [README.md](file:///D:/Code/0%20InterIIT%20Ethereum/code/README.md) — updated approval behaviour and `ask_before_every_signing` setting docs.
- [WORKLOG.md](file:///D:/Code/0%20InterIIT%20Ethereum/code/docs/WORKLOG.md) — appended FIX33 entry.
- [test_dag.py](file:///D:/Code/0%20InterIIT%20Ethereum/code/tests/pytest/test_dag.py), [test_policy.py](file:///D:/Code/0%20InterIIT%20Ethereum/code/tests/pytest/test_policy.py) — updated 8 pre-FIX33 assertions that previously asserted old rule-1/rule-2/rule-5 restrictions.
- [test_fix33.py](file:///D:/Code/0%20InterIIT%20Ethereum/code/tests/pytest/test_fix33.py) (new) — added 13 unit/integration tests for FIX33.

## Tests Added (`tests/pytest/test_fix33.py`)
1. `test_fix33_under_limit_send_skips_approve_callback`
2. `test_fix33_over_limit_shows_warning_and_requires_approval`
3. `test_fix33_doc_origin_recipient_and_rule6_branch_need_click_with_reason`
4. `test_fix33_typed_contact_passes_rule2_and_chain_math_passes`
5. `test_fix33_ask_before_every_forces_approval_without_extra_lines`
6. `test_fix33_wallet_rejection_ends_run_and_does_not_count_toward_total`
7. `test_fix33_running_total_across_two_runs_in_one_session`
8. `test_fix33_hard_cap_still_refuses_and_unlimited_approval_never_auto`
9. `test_fix33_preview_unchanged_and_revoke_counts_zero`
10. `test_fix33_all_signing_tools_and_inserted_approve_eligible`
11. `test_fix33_bridge_auto_field_and_ask_before_every_bad_prompt`
12. `test_fix33_app_session_ask_before_every_and_run_record_and_what_left`
13. `test_fix33_examples_and_web_auto_false_guard`

## Origins Allowed Straight Through
- `user`, `paste`, `address_book`, `chain`, and values computed only from those (where `origins - {"planner"}` is non-empty and a subset of `{"user", "paste", "address_book", "chain"}`, with no `doc`, `web`, or `ens`).

## What the Rule-2 Fault Actually Was
- `dag/preflight.py` resolves `check_registry(<name_k>)` via `from_tool_result(res, check_tool.spec, [input_val])`, which unions `res.origins` (`{"address_book"}`) with `input_val.origins` (`{"user"}` for typed contact names, or `{"paste"}` for pasted names).
- Thus a typed, address-book-resolved contact carried `frozenset({"user", "address_book"})`, which failed the old `to_val.origins != frozenset({"address_book"})` check in `policy/auto_approve.py`.

## Bridge Field
- `"auto": true|false` on `"type": "request"` payloads sent from `BridgeServer._build_payload` to the page (`true` when `display.summary.auto_approved is True`, `false` otherwise).
- `web/src/bridge.ts` checks `msg.auto === true` and waits for `waitForPromptDecision()` whenever `!pending.autoApproved` (never auto-sends `auto: false`).

## Verified Only by Unit Tests
- All wallet behaviour (MetaMask / EIP-6963 prompt opening, immediate wallet call on `auto: true`, waiting/sent/mined/rejected card status transitions, and live browser DOM rendering) was verified only by unit/integration tests (`FakeRpc`, stubbed bridge, and `tsc --noEmit && vite build`), not against a live browser extension wallet or Anvil node.

## Hard-Cap Reading (Flagged for User)
- Hard spending caps (`caps`, `CapLedger`, `over_request_cap` / `over_recipient_cap`) remain unchanged and still refuse transactions that exceed them. This follows the evidence session's reading of the user's words (that `auto_approve_limit` is the no-click threshold, while `caps` is a higher hard ceiling) and is flagged here so the user can veto it if desired.
