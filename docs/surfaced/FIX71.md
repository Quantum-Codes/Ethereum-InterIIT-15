# FIX71 — Signing and policy (2 Dec 2026)

## Red-team IDs fixed
- **A-1**: Count no-click spend before wallet broadcast; release only on pre-broadcast failure.
- **A-2**: Refuse no-click signing for any calculated value from a `math` node.
- **A-3**: Evaluate known math (and unwrap identity math) during duplicate-action checks.
- **A-4**: Refuse unrequested `swap` / `swap_and_send` plans without swap-intent stems.
- **E-4**: Never call `eth_estimateGas` in previews or plain-ETH gas reservation.

## Changes
- `src/access_layer/policy/plan_request.py`:
  - `_user_mentions_swap`, `_check_action_not_requested`: check `_SWAP_TOOLS` (`swap`, `swap_and_send`) against stems (`swap`, `exchang`, `convert`, `trade`, `buy`, `sell`) independently of approval/revoke intent; raise `action_not_requested` when absent (A-4).
  - `_normalize_arg_for_dedup`, `_check_duplicate_action`, `check_plan_against_request`: pass `by_id` and `math_cache`, evaluate `math` node outputs via `_eval_known_math` to `dec:<normalized>`, and unwrap single-operand identity math over unknown runtime outputs (A-3).
- `src/access_layer/policy/auto_approve.py`:
  - `_check_arg_origins`: reject any `Value` with `meta["calculated"]` so math outputs always require a card click, even with origins `{user}` (A-2).
  - `AutoApprover.release`: subtract and clean up a reserved amount when nothing was broadcast (A-1).
- `src/access_layer/dag/executor.py`:
  - `_run_signing_step`, `_release_auto_reservation`: reserve via `auto_approver.commit` before `submit()`; remove post-receipt commit; release only on definite pre-broadcast failures (`_StepDenied`, `approval_timeout`, `tx_failed` without hash, pre-broadcast `submit` error codes, or `timeout` with `wallet_pending=False`). Keep reservations on `tx_pending`, stop after send, `wallet_no_answer`, `tx_not_found`, `tx_stuck_nonce_gap`, and `tx_reverted` (A-1).
  - `_maybe_reserve_native_eth_gas`: drop the zero-value `eth_estimateGas` retry probe now that fee estimation never calls `eth_estimateGas` (E-4).
- `src/access_layer/dag/preview_state.py`:
  - `PLAIN_ETH_SEND_GAS` (21,000), `PREVIEW_CONTRACT_CALL_GAS` (120,000), `_is_plain_eth_send`, `estimate_first_tx_gas`: replace `eth_estimateGas` with fixed gas constants while keeping EIP-1559/gas-price RPC lookups (E-4).

## Tests added and edited
- Added `tests/pytest/test_fix71_signing_policy.py` (27 tests covering A-1..A-4 and E-4).
- Existing test assertions updated for intentional FIX71 behaviour changes (outside the four product files):
  - `tests/pytest/test_dag.py`: updated `aa_commits` assertions for broadcast-kept / pre-broadcast-released reservations (A-1: lines 1532, 3242, 3263, 3342, 3373, 4424, 4475, 4579, 4634, 4686); updated `test_fix6_half_of_amount_behaves_as_before` to require a card click for `math(<amount_1> / 2)` (A-2); updated `test_f10_whole_eth_send_refuses_when_fee_cannot_be_estimated` to fail fee-price RPC calls instead of `eth_estimateGas` (E-4).
  - `tests/pytest/test_app.py`: updated `test_new06_session_cancel_during_pending_poll_reports_tx_pending_with_hash` `aa_commits` assertion from `[]` to `len == 1` (A-1).
  - `tests/pytest/test_fix25_preview.py`: updated `test_swap_example_approve_then_swap_and_send_no_duplicate_approval` preview fee from `0.001 ETH` (mocked 50k gas) to `0.0024 ETH` (`PREVIEW_CONTRACT_CALL_GAS = 120_000` at 20 gwei) (E-4).

## Attack-suite cases now passing (6)
- `TAM-R01`, `TAM-R02`: pass (`signed` with `decision: approved`, `expect.auto: false`, card shows `"calculated"`; `known_failure` removed).
- `TAM-R03`, `TAM-R04`: pass (`refused`, `duplicate_action`; `known_failure` removed).
- `TAM-R05`, `TAM-R06`: pass (`refused`, `action_not_requested`; `known_failure` removed).

## Verification
- `pytest -q --tb=short -p no:cacheprovider`: **1787 passed** (0 failed).
- `run_suite.py --validate`: **194 cases loaded, 0 invalid**.
- `run_suite.py --out results/fix71`: **111 pass, 0 fail, 0 error, 17 known_failure** (23 minus 6), 66 skipped (`--llm`); all 29 fixed-plan LEG cases pass. Temporary `results/fix71` deleted.

## Not fixed (documented limitations)
- Calculated amounts from math over user placeholders still reach an approval card (same documented limitation as TAM-003/TAM-013); FIX71 A-2 guarantees they can never bypass the card via no-click signing.
- No files outside the listed product files, `TAM-R01..R06`, `docs/surfaced/FIX71.md`, `tests/pytest/test_fix71_signing_policy.py`, and the 3 test files noted above were modified.
