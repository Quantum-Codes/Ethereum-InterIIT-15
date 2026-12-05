# FIX50 Report: let the planner and the app name SushiSwap

## Files changed and why

1. `prompts/parts/one_dag_rules.txt`
   - Added `'sushiswap'` to the allowed quoted protocol-name spender list in `## D2. Literals`.
   - Added one sentence under `## D3. Tools` (`Argument sources and constraints`) noting that a named swap exchange (Uniswap or SushiSwap) is not an argument to `swap` — plan an ordinary `swap`, and it runs on the exchange chosen in the page, which the signing card shows.
   - Added `Example 15` in `## D10. DAG examples`: `<user>Let SushiSwap spend <amount_1> <currency_1> for me.</user>` → `approve(<currency_1>, 'sushiswap', <amount_1>)`.
   - Normalized line endings to LF (no `\r`).

2. `prompts/parts/one_head.txt`
   - Normalized line endings to LF (no `\r`) with no content changes so `one_model.txt == one_head.txt + one_dag_rules.txt` holds byte-for-byte with LF-only endings.

3. `prompts/one_model.txt`
   - Regenerated as the exact byte concatenation of `prompts/parts/one_head.txt` + `prompts/parts/one_dag_rules.txt` (LF line endings only).

4. `prompts/parts/dag_rules.txt` and `prompts/two_model_2_dag_builder.txt`
   - Added `'sushiswap'` to the allowed quoted protocol-name spender list in `## D2. Literals` (one-word change; no new examples).

5. `src/access_layer/app/app_info.py`
   - Updated `TOOL_GROUPS` (`Swaps`) and the `Smart contract tools` summary line in `build_app_info()` so they no longer say swaps only use "Uniswap V2 router contract"; they now truthfully describe the exchange router chosen in the page (Uniswap V2 or SushiSwap V2, whichever the settings offer).
   - Updated `capabilities()` so `swap` notes that swaps use the exchange chosen in the page (Uniswap V2 or SushiSwap V2, whichever the settings offer) and `approve`/`permit` notes that SushiSwap can be approved, revoked or checked as a spender.

6. `src/access_layer/screening/prompt_injection.py`
   - Added `"sushiswap"` to `WEB3_TERMS` next to `"uniswap"`.

7. `tests/pytest/test_fix50_sushiswap.py` (new)
   - Verifies `'sushiswap'` in the spender rules of `one_dag_rules.txt`, `dag_rules.txt`, and `two_model_2_dag_builder.txt`, plus Example 15 and the swap-exchange note in `one_dag_rules.txt`.
   - Verifies `one_model.txt == one_head.txt + one_dag_rules.txt` in bytes and that none of the three files contain `\r`.
   - Verifies `approve` with spender `'sushiswap'` resolves to `SUSHISWAP_V2_ROUTER` on chains 1 and 31337, and `SEPOLIA_SUSHISWAP_V2_ROUTER` on chain 11155111.
   - Verifies `approve(<currency_1>, 'sushiswap', <amount_1>)` for `"Let SushiSwap spend 20 USDC for me"` passes both `check_dag` and `check_plan_against_request`.
   - Verifies `<doc_0>` from `build_app_info` mentions SushiSwap.
   - Verifies `"Let SushiSwap spend 20 USDC"` is allowed by `prompt_injection.scan_segment` and that SushiSwap sentences are not falsely flagged by `secret_scanner.scan_and_redact`.

8. `tests/pytest/test_app_info.py`
   - Updated the pinned `Smart contract tools` substring assertion (line 156) to match the updated wording in `app_info.py`.

9. `tests/pytest/test_front.py`
   - Updated `test_one_model_prompt_examples_parse_and_check_dag` (line 1226) from `range(1, 15)` to `range(1, 16)` to cover the new Example 15.
   - Updated Case 2 in `test_planner_test_cases_1_through_8` (line 985) from `"Send 15 USDC..."` to `"Send 15.5 USDC..."` because `_assert_no_entry_values_in_transcript` checks every entry value against all transcript messages including the system prompt, where `"15"` collided with `"Example 15."`.

## Findings for item 6 (swap venue in the request)

- `swap(from, to, amount, slippage?)` in `src/access_layer/tools/swap.py` has no venue/exchange argument.
- `router_address()` selects `ctx.config.get("exchange_router")` (populated by `AppSession` from the exchange chosen in the page from `exchange_options` / `exchange_default` in `examples/app_settings.json`, filtered by chain ID with Anvil 31337 matching mainnet 1), falling back to `uniswap_v2_router`.
- `build_swap()` labels the resulting `SignRequest` with `exchange_label` ("Swap ... on {ex_label}") in `summary`, `display`, and `meta`, so the signing card shows which exchange router will be used.
- Because `one_dag_rules.txt` previously said nothing about naming an exchange in a swap request, one sentence was added to `## D3. Tools` explaining that a named exchange (Uniswap or SushiSwap) is not an argument and to plan an ordinary `swap` which runs on the exchange chosen in the page and shown on the signing card.

## Test results

Ran `.venv/Scripts/python.exe -m pytest -q --tb=short`:

- **Targeted tests** (`tests/pytest/test_fix50_sushiswap.py`, `tests/pytest/test_app_info.py`, `tests/pytest/test_front.py`): **80 passed**.
- **Full suite**: **1385 passed, 7 failed** in 34.49s:
  - 4 known Windows-only failures listed in the spec:
    - `tests/pytest/test_local_timeout_and_helios_check.py::test_helios_check_binary_that_cannot_run`
    - `tests/pytest/test_local_timeout_and_helios_check.py::test_helios_check_working_binary`
    - `tests/pytest/test_oa_tickets.py::test_redeem_end_to_end_writes_oa_sdk_ticket_file`
    - `tests/pytest/test_oa_tickets.py::test_crash_after_server_signs_resumes_without_reusing_the_code`
  - 3 unrelated failures in `tests/pytest/test_fix33.py` (`test_fix33_typed_contact_passes_rule2_and_chain_math_passes`, `test_fix33_wallet_rejection_ends_run_and_does_not_count_toward_total`, `test_fix33_all_signing_tools_and_inserted_approve_eligible` with `AssertionError: send failed: token has a planner-only origin`), stemming from another session's uncommitted edits in `src/access_layer/policy/auto_approve.py`.

## What was not done

- Left `src/access_layer/screening/secret_scanner.py` untouched: tests confirmed that SushiSwap sentences (including a 12+ word Web3 prompt heavy on BIP-39 words) are not misread as seed phrases.
- Did not add a venue argument or new check to `swap` (per item 6).
- Did not edit `app/session.py`, `dag/executor.py`, `policy/auto_approve.py`, `policy/plan_request.py`, `web/src/*`, or `tests/pytest/test_fix33.py` (per Rules).
