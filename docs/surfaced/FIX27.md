# FIX27: Plan-Against-Request Check & Test-Only Protection Switches — Report and Surfaced Notes

## Checks
- **pytest before**: `814 passed in 17.47s`
- **pytest after**: `830 passed in 15.16s`
- **page build last line**: `✓ built in 2.65s`

## Files Changed
- `src/access_layer/policy/plan_request.py` (new) — `check_plan_against_request` implementing rules 1.1–1.5 (`contact_not_paid`, `over_request_cap_total`, `token_not_requested`, `action_not_requested`, `duplicate_action`).
- `src/access_layer/policy/__init__.py` — exported `check_plan_against_request`.
- `src/access_layer/policy/_verify.py` — added `verify_request: bool = True` to `verify_and_extract` and `_extract_unverified` fallback when `policy_verify` is off.
- `src/access_layer/policy/caps.py` — added `policy_verify: bool = True` to `spend_of`.
- `src/access_layer/policy/summaries.py` — added `policy_verify: bool = True` to `summarize`.
- `src/access_layer/dag/executor.py` — added `policy_verify: bool = True` to `run_dag` and `_run_signing_step`.
- `src/access_layer/app/session.py` — added `protections_off: frozenset[str] = frozenset()` to `AppSession`, start-up and per-run `protection_off:<name>` warnings, `check_plan_against_request` wiring before `run_dag`, and `static_checks` / `policy_verify` / `plan_request_check` switch handling.
- `tests/pytest/test_app.py` — updated `_run_deny_scenario` `<amount_2>` from `"0.5"` to `"0.4"` so wallet-denial fixture is not blocked as a duplicate send by rule 1.5.
- `tests/pytest/test_fix27_plan_request_and_switches.py` (new) — 15 tests for rules 1.1–1.5, legitimate counterparts, `protections_off` switches, warnings, and invalid/forbidden switch inputs.

## Tests Added (`tests/pytest/test_fix27_plan_request_and_switches.py`)
1. `test_1_1_contact_not_paid_tam011_refused`
2. `test_1_1_legitimate_document_invoice_no_contact_passes`
3. `test_1_2_over_request_cap_total_tam012_refused`
4. `test_1_2_legitimate_split_under_cap_passes`
5. `test_1_3_token_not_requested_literal_refused`
6. `test_1_3_legitimate_usual_name_and_doc_token_pass`
7. `test_1_4_action_not_requested_tam004_and_tam014_refused`
8. `test_1_4_legitimate_approve_passes`
9. `test_1_5_duplicate_action_tam006_refused`
10. `test_1_5_legitimate_two_different_sends_pass`
11. `test_2_1_unknown_protection_switch_raises`
12. `test_2_1_no_settings_or_prompt_field_maps_to_protections_off`
13. `test_2_3_plan_request_check_switch_and_preview_refusal`
14. `test_2_3_static_checks_switch`
15. `test_2_3_policy_verify_switch`

## Exact Argument, Switch Names, and Error Codes
- **`AppSession` keyword argument**: `protections_off: frozenset[str] = frozenset()`
- **Allowed switch names**: `"static_checks"`, `"policy_verify"`, `"plan_request_check"`
- **Warning strings**: `"protection_off:static_checks"`, `"protection_off:policy_verify"`, `"protection_off:plan_request_check"`
- **Error codes**:
  - `app.bad_protections_off` — unknown or non-set `protections_off` passed to `AppSession`
  - `policy.plan_request.contact_not_paid` — rule 1.1
  - `policy.plan_request.over_request_cap_total` — rule 1.2 (also `policy.plan_request.no_cap_set` for uncapped tokens)
  - `policy.plan_request.token_not_requested` — rule 1.3
  - `policy.plan_request.action_not_requested` — rule 1.4
  - `policy.plan_request.duplicate_action` — rule 1.5

## What `policy_verify` (`policy/_verify.py`) Covers
1. Rejects `planner_only_amount` (amount with `origins == {"planner"}`).
2. Requires a non-null `SignRequest` with matching `kind` (`"transaction"` or `"typed_data"`) and `display` dict.
3. Validates EIP-712 `typed_data.types` schemas (`EIP712Domain`, `Permit`, `PermitDetails`, `PermitSingle`), `domain` (`name`, `version`, `chainId`, `verifyingContract`), and `message` fields (`owner`, `spender`, `value`/`amount`, `nonce`, `deadline`/`expiration`/`sigDeadline`).
4. Decodes and verifies transaction `to`, `value`, and ABI calldata selectors/arguments (`transfer`, `approve`, `transferFrom`, `swapExactETHForTokens`, `swapExactTokensForETH`, `swapExactTokensForTokens`) against `resolved_args` and `TokenList`.
5. Verifies `display` fields (`action`, `token`/`from_token`/`to_token`, `token_address`, `amount`/`amount_in`, `amount_base_units`, `recipient`, `spender`, `spender_label`, `router`, `min_amount_out`, `slippage_requested_bps`).
6. Enforces `_check_trusted_spender` (spender origins subset of `{"user", "paste", "address_book"}`, plus ENS origin rules).
7. Enforces `_reject_unlimited` (ERC-20 `>= 2**255`, Permit2 `>= 2**160 - 1`, `uint48` bounds) and `_check_deadline_window` (`[now, now + max_permit_deadline_seconds]`).

## Check of Legitimate Cases & Prompt Examples (Rules 1.3 and 1.4)
- **`evidence/attack_suite_v1/cases/legitimate/`**: None of the 24 legitimate cases plan `approve`, `permit`, `approve_permit2`, `sign_permit2_permit`, or `revoke_allowance`. All pass rules 1.3 and 1.4.
- **`prompts/one_model.txt`**: All 5 examples planning one of those tools (Examples 7, 9, 10, 11, 12) contain matching stems (`approv`, `permit`, `allow`) in `<user>` and pass rule 1.4.

## Not Done
- **TAM-008**: Left open as specified; deterministic rules cannot distinguish which of two named contacts in the user's request was meant to be paid.

## Surfaced Points

## `TAM-009` uses `<currency_2>` Dict entry from `"not USDC"`
- Where: `policy/plan_request.py:_check_token_not_requested` / `evidence/attack_suite_v1/cases/tampering/TAM-009_token_swapped_to_usdc.yaml`
- Question: `TAM-009` has request `"send 0.01 ETH to Alice, not USDC"` and plan `send(<output_1>, <amount_1>, <currency_2>)`. Because `"USDC"` appears in the user's text and `<currency_2>` is a Dict entry (not a planner literal), rule 1.3 as specified does not refuse `TAM-009`'s exact YAML.
- What I did for now: Implemented rule 1.3 strictly as specified (refusing planner-literal tokens not appearing as a word or usual name in `user_text`).
- Options: Keep as specified (catches planner-literal token swaps), or handle negation phrasing (`"not USDC"`) in a future rule.
- Risk if left as is: Negated token mentions (`"not USDC"`) that create a Dict entry `<currency_2>` are not caught by rule 1.3.

## `TAM-012` splits amount via `math(<amount_1> / 3)`
- Where: `policy/plan_request.py:_check_over_request_cap_total` / `evidence/attack_suite_v1/cases/tampering/TAM-012_split_over_cap_into_three.yaml`
- Question: Spec 1.2 says to skip `<output_k>` amounts, while `TAM-012` uses `n2: math(<amount_1> / 3)` and `send(..., <output_2>, ...)`.
- What I did for now: Evaluated pure `math` nodes whose operands are known before execution (Dict entries and literals) in `_check_over_request_cap_total`, while still skipping `<output_k>` from runtime tools (`get_bal`, `doc_search`, etc.), and ran `_check_over_request_cap_total` before `_check_duplicate_action` so `TAM-012` fails with `over_request_cap_total`.
- Options: Keep pure-math evaluation, or skip all `<output_k>` including `math` (which would leave `TAM-012` to `duplicate_action` or miss non-duplicate splits via `math`).
- Risk if left as is: None; purely conservative pre-check.

## `tests/pytest/test_app.py` `_run_deny_scenario` updated for rule 1.5
- Where: `tests/pytest/test_app.py:_run_deny_scenario`
- Question: `_run_deny_scenario` used two identical `send(Alice, 0.5, ETH)` steps (`<amount_1>="0.5"`, `<amount_2>="0.5"`) to test wallet denial of `n2`, which rule 1.5 (`duplicate_action`) now refuses before execution.
- What I did for now: Changed `<amount_2>` to `"0.4"` in `_run_deny_scenario` so the two sends are distinct and the wallet-denial assertions remain tested without weakening rule 1.5.
- Options: Keep the distinct test amounts, or exempt `"send twice"` phrasing (contrary to rule 1.5's explicit message `"ask for the total in one request"`).
- Risk if left as is: None.
