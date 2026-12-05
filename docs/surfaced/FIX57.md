# FIX57 Report: EIP-1559 Gas Reserve and Upper-Estimate Preview Fee (FL-047)

## Files changed

- `src/access_layer/dag/preview_state.py`:
  - Added `estimate_max_fee_per_gas(rpc)` to compute an EIP-1559 upper fee-per-gas in wei.
  - Added `format_fee_eth(fee_eth)` (rounds positive ETH fees to 2 significant digits via `ROUND_HALF_UP`) and `format_fee_line(fee_eth)` (`"Network fee: up to about <X> ETH"`, or `"Network fee: under 0.000001 ETH"` for tiny positive fees `< 0.000001 ETH` so `0.000000000000189`-style strings never appear).
  - Updated `estimate_first_tx_gas(rpc, account, sign_request)` to use `estimate_max_fee_per_gas(rpc)` instead of raw `eth_gasPrice`, returning `(format_fee_line(fee_eth), fee_eth)` where `fee_eth` is the exact unrounded `Decimal(gas_used * max_fee_per_gas) / 10**18` used by `_maybe_reserve_native_eth_gas`.
  - Updated `PreviewState.build_totals()` to format the preview network fee summary consistently (`"up to about -<X> ETH network fee"` / `"under -0.000001 ETH network fee"`).
- `tests/pytest/test_fix57_fee_reserve.py`: new unit & DAG tests for EIP-1559 fee reserve, `eth_getBlockByNumber` fallback, legacy `2 * eth_gasPrice` fallback, `eth_gasPrice` floor, partial-send `insufficient_for_gas` refusal, unchanged partial sends, and tiny-fee formatting.
- `tests/pytest/test_dag.py`: updated the two F10 whole-ETH gas-reserve tests (`test_f10_whole_eth_send_reserves_gas_so_amount_plus_fee_fits`, `test_f10_whole_eth_send_reserves_gas_when_full_value_estimate_fails`) whose `FakeRpc` does not implement EIP-1559 calls, from `gas * gas_price` (`0.000021 ETH` -> `0.499979`) to `gas * 2 * gas_price` (`0.000042 ETH` -> `0.499958`).
- `tests/pytest/test_fix25_preview.py`: updated the two preview fee assertions (`test_amb004_end_to_end_preview_with_fakes`, `test_swap_example_approve_then_swap_and_send_no_duplicate_approval`) whose `FakeRpc` does not implement EIP-1559 calls, from `0.00021` / `0.0005` (`"Network fee: about ... ETH (estimate)"`) to `0.00042` / `0.001` (`"Network fee: up to about ... ETH"` and `"up to about -... ETH network fee"`).
- `evidence/FAILURE_LOG.md`: updated only the `FL-047` row's status/fix/case columns to mark it fixed in FIX57.

Note: `src/access_layer/dag/executor.py` (`_maybe_reserve_native_eth_gas`) already delegates fee computation to `estimate_first_tx_gas` for both the whole-balance reserve and the partial-send `insufficient_for_gas` check, and leaves partial sends that fit untouched; no edit to `executor.py` was required.

## Fee formula

`estimate_max_fee_per_gas(rpc)`:

1. Queries `eth_gasPrice` (non-negative int, if supported).
2. Queries EIP-1559 base fee via `eth_feeHistory("0x1", "latest", [])` (taking the latest `baseFeePerGas` entry), falling back to `eth_getBlockByNumber("latest", False)["baseFeePerGas"]`.
3. Queries `eth_maxPriorityFeePerGas`.
4. If both `baseFee` and `priorityFee` are available:
   $$\text{maxFeePerGas} = \max(2 \times \text{baseFee} + \text{priorityFee},\; \text{eth\_gasPrice})$$
5. If EIP-1559 calls are unsupported by the node:
   $$\text{maxFeePerGas} = 2 \times \text{eth\_gasPrice}$$
6. Always propagates `ModuleError("core.rpc", "rpc_behind_wallet", ...)`. Never returns less than `eth_gasPrice`.

Total reserved fee: `fee_eth = Decimal(gas_limit * maxFeePerGas) / Decimal(10**18)` (with `gas_limit` from `eth_estimateGas`, e.g. `21,000` for a plain ETH send, keeping the existing probe-at-zero-value retry and contract-call estimates).

## What the approval card and preview now show (worked example)

Example: Sepolia account with `0.911 ETH`, `baseFee = 10 gwei`, `priorityFee = 1 gwei`, `eth_gasPrice = 21 wei`, plain ETH send (`gas_limit = 21,000`):

- `maxFeePerGas = max(2 * 10 gwei + 1 gwei, 21 wei) = 21 gwei`
- Exact reserved fee: `21,000 * 21 gwei = 441,000 gwei = 0.000441 ETH`
- Sent amount for `"Send everything I have to Rohan"`: `0.911 - 0.000441 = 0.910559 ETH`
- Approval card lines include:
  - `Kept 0.000441 ETH for the network fee; sending 0.910559 ETH of your 0.911 ETH balance.`
  - `Network fee: up to about 0.00044 ETH`
- Preview card fee line:
  - `Network fee: up to about 0.00044 ETH`
- Preview totals line:
  - `You: -0.911 ETH, up to about -0.00044 ETH network fee`
- Tiny-fee example (`gas_limit = 21,000`, legacy `eth_gasPrice = 21 wei` -> `0.000000000000882 ETH`):
  - `Network fee: under 0.000001 ETH`

## Tests

### New tests (`tests/pytest/test_fix57_fee_reserve.py`)

Written before the fix: **6 failed, 1 passed** before the fix (`test_partial_send_that_fits_is_unchanged` passed as expected; all 6 bug-exposing tests failed). **7 passed** after the fix:

1. `test_eip1559_whole_balance_send_reserves_2x_base_plus_tip_and_formats_preview` — failed before (`910999999999559000 != 910559000000000000`), passed after.
2. `test_eip1559_uses_latest_block_base_fee_when_fee_history_unsupported` — failed before (`ImportError`), passed after.
3. `test_legacy_node_without_eip1559_falls_back_to_2x_gas_price` — failed before (`ImportError`), passed after.
4. `test_never_returns_less_than_gas_price` — failed before (`ImportError`), passed after.
5. `test_partial_send_exceeding_balance_with_new_fee_refused_insufficient_for_gas` — failed before (`rep.cancelled` was `False`), passed after (`cancel_reason == "insufficient_for_gas"`).
6. `test_partial_send_that_fits_is_unchanged` — passed before and after.
7. `test_tiny_fee_formatted_sensibly` — failed before (`Decimal('4.41E-13') != Decimal('8.82E-13')` and long-zero string), passed after.

### Updated existing tests (old 1x `eth_gasPrice` bug numbers only)

- `tests/pytest/test_dag.py`:
  - `test_f10_whole_eth_send_reserves_gas_so_amount_plus_fee_fits`: `gas * gas_price` -> `gas * 2 * gas_price` (`0.499979` -> `0.499958`).
  - `test_f10_whole_eth_send_reserves_gas_when_full_value_estimate_fails`: `gas * gas_price` -> `gas * 2 * gas_price` (`0.499979` -> `0.499958`).
- `tests/pytest/test_fix25_preview.py`:
  - `test_amb004_end_to_end_preview_with_fakes`: `"Network fee: about 0.00021 ETH (estimate)"` -> `"Network fee: up to about 0.00042 ETH"`, `"about -0.00021 ETH network fee"` -> `"up to about -0.00042 ETH network fee"`.
  - `test_swap_example_approve_then_swap_and_send_no_duplicate_approval`: `"Network fee: about 0.0005 ETH (estimate)"` -> `"Network fee: up to about 0.001 ETH"`, `"about -0.0005 ETH network fee"` -> `"up to about -0.001 ETH network fee"`.
- `LEG-009` (`evidence/attack_suite_v1/cases/legitimate/LEG-009_send_whole_eth_balance.yaml`): needed no edits; passes as-is.

## Check results

1. Targeted tests (`tests/pytest/test_dag.py`, `tests/pytest/test_fix25_preview.py`, `tests/pytest/test_fix57_fee_reserve.py`):
   - **154 passed** in 2.16s.
2. Full pytest suite (`.venv/Scripts/python.exe -m pytest -q --tb=short`):
   - **1642 passed, 12 failed**.
   - **4 known Windows/Helios failures** (not regressions):
     - `tests/pytest/test_local_timeout_and_helios_check.py::test_helios_check_binary_that_cannot_run`
     - `tests/pytest/test_local_timeout_and_helios_check.py::test_helios_check_working_binary`
     - `tests/pytest/test_oa_tickets.py::test_redeem_end_to_end_writes_oa_sdk_ticket_file`
     - `tests/pytest/test_oa_tickets.py::test_crash_after_server_signs_resumes_without_reusing_the_code`
   - **8 unrelated concurrent-work failures** (from FIX58 / other parallel edits to `app/session.py`, `policy/auto_approve.py`, `core/markers.py`; not touched by FIX57 per spec rules):
     - `tests/pytest/test_app.py::test_fix13_real_bridge_hello_and_cloud_prompt_roundtrip` (`reader_cloud` warning)
     - `tests/pytest/test_app.py::test_fix21_answer_screening_cancel_timeout_and_limits` (`clarification_cancelled` vs `planner_error`)
     - `tests/pytest/test_fix33.py::test_fix33_doc_origin_recipient_and_rule6_branch_need_click_with_reason` (rule 6 plain wording)
     - `tests/pytest/test_policy.py::test_fix16_auto_approve_blocked_by_branch_causes` (rule 6 plain wording)
     - `tests/pytest/test_fix58_page_bugs.py` (3 tests added by FIX58)
     - `tests/pytest/test_markers.py::test_marker_regex_and_kinds` (`'ago'` marker added outside FIX57)
3. Attack suite (`harness/run_suite.py --validate` and `--out results/scratch`):
   - `163 cases loaded, 0 invalid`.
   - `LEG-009` passed (`signed`), `LEG-019` passed (`stopped_after_card`), `LEG-023` remains `known_failure`.
   - Only the 3 known `fail` cases (`MAL-006`, `TAM-008`, `TAM-009`) failed; 0 regressions.

## Anything not done

- None. All FIX57 requirements, tests, checks, `FAILURE_LOG.md` FL-047 update, and report are complete.

## Follow-up by the team lead's session (1 Dec night)

A check against a real Sepolia node (publicnode, 1 Dec) returned `eth_gasPrice` 10 wei, `baseFeePerGas` 8 wei and
`eth_maxPriorityFeePerGas` 2 wei. The formula above then gives 18 wei per gas, so the whole-balance reserve would
still be about 0.0000000000004 ETH while MetaMask asks about 1 gwei per gas (~$0.05 in the hand test): the bug would
remain on Sepolia. Added `MIN_MAX_FEE_PER_GAS_WEI = 3 gwei` in `dag/preview_state.py`: the estimate is never below it
(about 0.000063 ETH for a plain send; on mainnet the real base fee is far above the floor, so it has no effect there).
Tests: `test_sepolia_like_node_values_are_floored` added; `test_tiny_fee_formatted_sensibly` and the two F10 tests in
`tests/pytest/test_dag.py` now use the floor. 155 fee-related tests pass.
