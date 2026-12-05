# Surfaced Notes for FIX18: ENS Spender Support for Approvals and Permits

## 1. Test suite execution and failure resolution
- Where: `docs/agent_logs/FIX18_failures_1.txt`, `src/access_layer/policy/summaries.py`, `tests/pytest/test_sign_tools.py`
- Question: Orchestrator reported 2 test failures in `tests/pytest/test_integration.py` (`test_reference_dag_25_nodes_static_checks_and_all_four_paths`) and `tests/pytest/test_sign_tools.py` (`test_sign_tools_accepted_kinds_and_optional_slippage`).
- What I did for now: 
  1. Fixed `src/access_layer/policy/summaries.py` so that ENS provenance classification as neutral calculated/resolved badge is scoped to approval spender arguments (`approve`, `permit`, `sign_permit2_permit`), preserving the untrusted classification for non-approval tools (`send` recipient in `test_integration.py`).
  2. Updated `tests/pytest/test_sign_tools.py` accepted kinds assertion for `approve` and `permit` spenders to include `"output:ens_resolve"` per FIX18 spec.
  3. Ran `.venv/Scripts/python.exe -m pytest -q --tb=short` directly; all 767 tests pass.
- Options: Scoped approval spender classification (current) vs global change (breaks `send` untrusted recipient contract).
- Risk if left as is: None; all tests in the full suite pass cleanly.

## 2. ENS Name formatting in summary when `meta["ens"]` is missing
- Where: `src/access_layer/policy/summaries.py:_classify_provenance`
- Question: If a synthetic `Value` has `"ens"` in origins and trusted user origins, but `val.meta` does not contain `"ens"` (e.g. constructed manually in a unit test without `meta={"ens": ...}`), how should the spender line be formatted?
- What I did for now: If `val.meta.get("ens")` is present, formats as `resolved from the ENS name <ens>`; if absent, falls back safely to `resolved from an ENS name` with Level-2 badge `[CALCULATED]`, never raising an exception.
- Options: (a) Fall back to `resolved from an ENS name` (current); (b) Raise `ModuleError("policy.summaries", "bad_arg")` if `meta["ens"]` is missing.
- Risk if left as is: None; real `ens_resolve` outputs always set `meta={"ens": name}` via `ToolResult.meta`.

## 3. Auto-approval eligibility for approvals with limits
- Where: `src/access_layer/policy/auto_approve.py:AutoApprover.eligible`
- Question: Spec condition 2 requires "the approval is NEVER auto-approved, whatever the limits say". In existing architecture, `AutoApprover.eligible` Rule 1 restricts auto-approval strictly to `tool_name == "send"`.
- What I did for now: Maintained Rule 1 in `AutoApprover.eligible` and verified in unit tests and DAG tests that `approve`, `permit`, and `sign_permit2_permit` with an ENS spender return `eligible(...) == (False, "rule 1 failed: only 'send' is eligible for auto-approval")` and `run_dag` leaves `rep.auto_approved == []` even when `auto_approve_limit` is set higher than the requested amount.
- Options: (a) Rely on Rule 1 (`tool_name != "send"`) (current); (b) Add redundant explicit checks in `AutoApprover` for `tool_name in ("approve", "permit", "sign_permit2_permit")`.
- Risk if left as is: None; approvals are strictly blocked from auto-approval by Rule 1.

## 4. Example count in `test_front.py:test_one_model_prompt_examples_parse_and_check_dag`
- Where: `prompts/parts/one_dag_rules.txt` and `tests/pytest/test_front.py`
- Question: Spec 4 asks to "add or adjust one short example (`ens_resolve(<ens_1>)` feeding `permit`)". Existing `test_front.py` strictly asserted `assert [num for num, _, _ in matches] == [str(i) for i in range(1, 12)]`.
- What I did for now: Added Example 12 to `prompts/parts/one_dag_rules.txt` (`ens_resolve(<ens_1>)` feeding `permit(<currency_1>, <output_1>, <amount_1>)`) and updated `tests/pytest/test_front.py` to assert `range(1, 13)`.
- Options: (a) Add Example 12 and update test to `range(1, 13)` (current); (b) Replace/adjust an existing example (e.g. Example 6 or 9) instead of adding Example 12.
- Risk if left as is: None; both `test_one_model_prompt_examples_parse_and_check_dag` and `test_fix3a_prompt_tool_table_matches_tool_specs_and_parts` pass cleanly with Example 12.
