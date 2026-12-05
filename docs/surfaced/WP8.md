# WP8 Surfaced Issues, Design Questions, and Assumptions

## 1. `sign_permit2_permit` unlimited threshold disagreement (`2**160` vs `2**160 - 1`)
- Where: `src/access_layer/tools/sign_permit2_permit.py` line 80 vs `src/access_layer/policy/_verify.py:_verify_sign_permit2_permit` and `WP8_policy_new_tools.md` section 1
- Question: `sign_permit2_permit.py` checks `if raw >= 2**160:`, which permits `2**160 - 1` (`MAX_UINT160`, Permit2's unlimited allowance sentinel), whereas `WP8_policy_new_tools.md` specifies rejecting `2**160 - 1` for Permit2 with `unlimited_rejected`.
- What I did for now: Rejected `>= 2**160 - 1` with `ModuleError(module, "unlimited_rejected", ...)` in `policy/_verify.py` (both for the resolved argument and the decoded typed-data amount). Left `tools/sign_permit2_permit.py` untouched per Rule 5.
- Options: Update `src/access_layer/tools/sign_permit2_permit.py` line 80 to `if raw >= 2**160 - 1:` (or `>= MAX_UINT160`) so tool and policy agree at the boundary.
- Risk if left as is: Calling `sign_permit2_permit` with `2**160 - 1` base units succeeds in the tool and is rejected later by `policy/_verify.py` (`unlimited_rejected`).

## 2. `transferfrom` cannot verify `decoded_to == ctx.account` when `to == 'me'` or detect `ctx.account` passed as a raw address
- Where: `src/access_layer/policy/_verify.py:_verify_transferfrom`, `src/access_layer/policy/caps.py:spend_of`, `src/access_layer/policy/summaries.py:summarize`, and `src/access_layer/tools/transferfrom.py`
- Question: WP8 forbids changing public signatures in `policy/` (`spend_of(tool_name, resolved_args, sign_request)` and `summarize(tool_name, args, sign_request)` receive neither `ctx` nor `account`), and `TransferFromTool` does not record `account` in `SignRequest.display`. As a result:
  1. When `args["to"] == "me"`, `_verify_transferfrom` cannot check that `decoded_to` in calldata actually equals `ctx.account`. A buggy or compromised tool could encode `to = ATTACKER` in calldata while `args["to"] == "me"`, and `spend_of` would return `amount = 0` while `summarize` would display `"your account (<attacker>)"`.
  2. Conversely, when `args["to"]` is a `0x` address (e.g. from `check_registry` or `<crypto_address_1>`) that happens to equal `ctx.account`, `_verify_transferfrom` cannot tell it is the user's account, so `caps.py` charges the full amount and `summaries.py` shows the `0x` address instead of `"your account"`.
- What I did for now: When `args["to"]` is `"me"` (case-insensitive), enforced `decoded_to != decoded_from`, verified `display["to"] == decoded_to` if present, rendered `"your account (<decoded_to>)"` in `summaries.py` (so the actual destination address is never hidden), and returned `Decimal(0)` from `spend_of`. When `args["to"]` is a `0x` address, verified `decoded_to == args["to"]` and charged the full amount.
- Options: (a) Thread `account` into `spend_of`/`summarize` (or an optional keyword param) from `dag/executor.py` (which already holds `ctx.account`); (b) Include `"account"` or `"to_is_self"` in `TransferFromTool`'s `SignRequest.display` (still untrusted unless `ctx.account` is passed directly from `executor.py`).
- Risk if left as is: If `TransferFromTool` (or a replacement tool in `TOOLS`) constructs calldata with `to != ctx.account` while `args["to"] == "me"`, policy charges `0` to caps and labels the destination as `"your account (<attacker>)"`.

## 3. `transferfrom` tool does not enforce `>= 2**255` unlimited check
- Where: `src/access_layer/tools/transferfrom.py` line 69 vs `src/access_layer/policy/_verify.py:_verify_transferfrom`
- Question: `TransferFromTool` calls `base_amount` (which rejects `UNLIMITED_WORDS` like `"max"`), whereas `approve`, `permit`, and `approve_permit2` call `exact_approval_amount` (which also rejects `raw >= 2**255` with `unlimited_rejected`).
- What I did for now: Enforced `>= 2**255` -> `unlimited_rejected` in `policy/_verify.py` for `transferfrom` (as well as `approve`, `permit`, and `approve_permit2`), and left `tools/transferfrom.py` untouched per Rule 5.
- Options: Add a `raw >= 2**255` check in `tools/transferfrom.py` (or `base_amount`) so the tool fails early with `unlimited_rejected` too.
- Risk if left as is: Numeric `transferfrom` amounts `>= 2**255` pass `TransferFromTool.run` and fail in `policy/_verify.py`.

## 4. Cap-accounting interactions and value-movement paths for the new sign tools
- Where: `src/access_layer/policy/caps.py`, `src/access_layer/dag/executor.py`, and `src/access_layer/policy/receipt.py`
- Question: Several cap-accounting properties of the 4 new tools stem from `CapLedger`'s per-step model:
  1. **`approve_permit2` + `sign_permit2_permit` double-counting vs pre-existing Permit2 allowance**: In a single DAG that runs `approve_permit2(USDC, X)` followed by `sign_permit2_permit(USDC, router, X)`, `CapLedger` charges `2 * X` against `USDC.per_request` (`X` to `PERMIT2` and `X` to `router`). Conversely, if a prior session already approved `PERMIT2` for a large amount, a later run executing `sign_permit2_permit` only counts the permit amount in that run.
  2. **`sign_permit2_permit` is off-chain (`typed_data`)**: `dag/executor.py` skips `verify_mined` for `typed_data`, so `CapLedger` commits on signature submission without an on-chain receipt check.
  3. **`transferfrom(..., to='me', amount)` moves tokens into the user's wallet with zero cap charge**: A third party's allowance to `ctx.account` is consumed without incrementing `CapLedger` (and works on uncapped tokens), which is safe only if `decoded_to == ctx.account` (see entry 2 above).
  4. **`CapLedger.check` / `commit` zero-amount exception is not tool-scoped**: Because `CapLedger.check(token_symbol, amount, recipient)` does not take `tool_name` (and WP8 forbids signature changes), allowing `amount == 0` for uncapped tokens applies to any caller passing `amount == 0` (currently `spend_of` only returns `0` for `revoke_allowance` and `transferfrom` to `'me'`; negative and non-finite amounts still raise `bad_amount`).
- What I did for now: Implemented the exact cap charges required by WP8 section 3 (`spend_of` returning `0` for `revoke_allowance` and `transferfrom(..., to='me', ...)`; narrow zero-amount exception in `CapLedger.check`/`commit`).
- Options: If `CapLedger` should distinguish `revoke_allowance` from other zero-amount calls explicitly, add an optional `allow_uncapped_zero: bool = False` or `tool_name` parameter in a future cross-WP update.
- Risk if left as is: Minimal given `verify_and_extract` enforces positive amounts for all other tools; see entry 2 for the `transferfrom` `to == 'me'` caveat.

## 5. `source_label("doc")` changed to `"from document"`, breaking assertions in `tests/pytest/test_dag.py` and `tests/pytest/test_integration.py`
- Where: `src/access_layer/policy/trust.py:_ORIGIN_LABELS["doc"]`, `tests/pytest/test_dag.py` lines 724 and 1125, `tests/pytest/test_integration.py` line 406
- Question: `trust.py` previously mapped `"doc"` to `"from a document"`. `WP8_policy_new_tools.md` section 2 requires `source_label` to label `"doc"` as `"from document"` (and section Tests requires testing the `"from document"` label). However, `tests/pytest/test_dag.py` (lines 724, 1125) and `tests/pytest/test_integration.py` (line 406) assert `"from a document"`, and those test files are outside WP8's owned files.
- What I did for now: Updated `trust.py` (`"doc": "from document"`) and `tests/pytest/test_policy.py` per WP8, and left `tests/pytest/test_dag.py` and `tests/pytest/test_integration.py` untouched per Rule 5.
- Options: Update `"from a document"` -> `"from document"` in `tests/pytest/test_dag.py` (lines 724, 1125) and `tests/pytest/test_integration.py` (line 406) in the orchestrator/integration pass, or decide if `"from a document"` was intended everywhere.
- Risk if left as is: Those three assertions in `tests/pytest/test_dag.py` and `tests/pytest/test_integration.py` will fail when the orchestrator runs the full pytest suite.

## 6. Added optional `meta` field to `Value` dataclass and propagated `ToolResult.meta`
- Where: `src/access_layer/policy/trust.py:Value`, `from_tool_result`, and `src/access_layer/policy/summaries.py:_append_sum_line`
- Question: `Value` previously only held `(value, origins, trusted)` with no field for metadata such as `doc_search` `amount_sum` line `items`. WP8 asks to add an optional field with a default so existing callers keep working and surface that we did.
- What I did for now: Added `meta: dict[str, Any] = field(default_factory=dict)` to `Value`, updated `from_tool_result` to shallow-copy `result.meta` (when `result.meta` is a `dict`), and updated `summaries.py` to insert `"Sum of: a + b + c"` immediately below the amount line when `args["amount"].meta.get("items")` is a non-empty list/tuple.
- Options: Keep `meta: dict[str, Any]` (matches `ToolResult.meta`); note that if a `doc_search(..., 'amount_sum', ...)` output is passed through `math` before a sign tool, `math` produces a new `ToolResult` with empty `meta={}`, so `"Sum of: ..."` is only shown when the `amount_sum` output feeds the sign tool directly.
- Risk if left as is: Because `meta` is a `dict`, calling `hash(Value(...))` would raise `TypeError` (though `Value.value` can already be a `dict` and nothing in the codebase hashes `Value`).

## 7. Clock source and boundary assumptions for `sign_permit2_permit` verification
- Where: `src/access_layer/policy/_verify.py:_verify_sign_permit2_permit`
- Question: No shared clock object existed in `access_layer` (`tools/base.py` and `tools/get_permit2_allowance.py` both call `time.time()`). Also, `get_permit2_allowance.py` treats `expiration <= now_ts` as expired, whereas WP8 says "more than 24 hours after now, or in the past -> `bad_deadline`", and `SignPermit2PermitTool` puts `owner` in `display` even though `PermitSingle.message` does not contain `owner`.
- What I did for now: Added injectable `_clock: Callable[[], float] = time.time` and optional `now: Optional[float] = None` on `verify_and_extract`, checking `expiration < int(now)` or `expiration > int(now) + 24 * 3600` -> `bad_deadline`. Syntax-checked `display["owner"]` via `check_address` when present (cannot verify equality with `ctx.account` since `ctx.account` is unavailable).
- Options: Change `expiration < now_ts` to `expiration <= now_ts` if exact-second expiration should also fail `bad_deadline`.
- Risk if left as is: Low; at the exact `expiration == int(now)` second `_verify_sign_permit2_permit` accepts while `get_permit2_allowance` flags `expired=True`.

## 8. Tests not executed (Rule 8: no shell commands)
- Where: `tests/pytest/test_policy.py` and full pytest suite
- Question: Rule 8 prohibits running shell commands, so `pytest` was not run in this session.
- What I did for now: Cross-checked all edits, imports, ABI selectors, byte offsets, error codes, and test assertions by reading all modified files and their tool dependencies.
- Options: Orchestrator runs `.venv/Scripts/python.exe -m pytest -q tests/pytest/test_policy.py` and the full test suite.
- Risk if left as is: Any runtime/import issue or cross-WP test drift (including entry 5) will surface when the orchestrator runs pytest.
