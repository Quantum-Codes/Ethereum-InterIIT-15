# Code Review: `policy` (`src/access_layer/policy`)

Reviewed files:
- `src/access_layer/policy/__init__.py`
- `src/access_layer/policy/trust.py`
- `src/access_layer/policy/caps.py`
- `src/access_layer/policy/auto_approve.py`
- `src/access_layer/policy/summaries.py`
- `src/access_layer/policy/receipt.py`
- `src/access_layer/policy/allowance.py`
- `tests/pytest/test_policy.py`
- `docs/specs/WP5_policy.md`, `docs/specs/COMMON.md`, `docs/surfaced/WP5.md`

---

## Findings

### 1. `approval_needed` fails open (returns `None`) when `token_address` is `None` for an ERC-20 token
- Severity: high
- Where: `src/access_layer/policy/allowance.py:approval_needed` (lines 78-79)
- What happens: Line 78 checks `if token.is_native or token_address is None: return None`. If `swap_result.meta["needs_allowance"]` specifies a non-native ERC-20 token (such as `"USDC"`, where `token.is_native` is `False`) but `"token_address"` is `None` or omitted from the dictionary, `approval_needed` silently returns `None` instead of raising `ModuleError("policy.allowance", "bad_allowance_meta", ...)` or checking `token.address`. The executor then skips the required `approve` transaction and submits a swap that will revert on-chain. This decision is not recorded in `docs/surfaced/WP5.md`.
- Spec says: `WP5_policy.md` `allowance.py`: "`approval_needed(ctx, swap_result) -> Optional[dict]`: reads `swap_result.meta["needs_allowance"]` (`token`, `token_address`, `spender`, `amount` in base units). Returns `None` if the swap sells native ETH or the allowance already covers the amount; otherwise returns the arguments for the `approve` tool".
- Kind: bug
- Suggested fix: Return `None` at line 78 only when `token.is_native` is `True`; when `not token.is_native` and `token_address is None`, raise `ModuleError("policy.allowance", "bad_allowance_meta", ...)`.

### 2. `from_tool_result` and `AutoApprover.eligible` Rule 2 are mutually incompatible for `check_registry(<name_i>)`
- Severity: high
- Where: `src/access_layer/policy/trust.py:from_tool_result` (lines 100-103), `src/access_layer/policy/auto_approve.py:AutoApprover.eligible` (lines 62-63), and `tests/pytest/test_policy.py` (lines 94-98, 299-306)
- What happens: `from_tool_result` unions `result.origins` with all input origins (`result_origins.union(*(inp.origins for inp in inputs))`). When `check_registry` resolves a user-supplied `<name_1>` (`origins={"user"}`), `from_tool_result` produces `origins=frozenset({"address_book", "user"})`. However, `AutoApprover.eligible` Rule 2 requires `to_val.origins == frozenset({"address_book"})`, rejecting `frozenset({"address_book", "user"})`. Although `tests/pytest/test_policy.py` explicitly asserts both behaviours in isolation (line 97 and line 300), WP5 did not surface in `docs/surfaced/WP5.md` that combining them prevents any `check_registry`-resolved contact from ever being auto-approved in a DAG.
- Spec says: `WP5_policy.md`: "`from_tool_result(result, spec, inputs: list[Value]) -> Value`: origins = result.origins united with all input origins" and "2. the recipient `Value` has origins exactly `{"address_book"}` (a saved contact)".
- Kind: spec mismatch
- Suggested fix: Record this contradiction in `docs/surfaced/WP5.md` and update `AutoApprover.eligible` Rule 2 to accept `to_val.origins <= frozenset({"address_book", "user"})` when `"address_book" in to_val.origins`.

### 3. `from_dict_entry` marks mixed origins (e.g. `{"web", "address_book"}`) as `trusted=True` and `source_label` orders `"typed by you"` ahead of untrusted origins
- Severity: medium
- Where: `src/access_layer/policy/trust.py:from_dict_entry` (line 82) and `source_label` (lines 31, 115)
- What happens: `from_dict_entry` sets `trusted=bool(origins & _TRUSTED_ORIGINS)`. If a `DictEntry` has mixed origins such as `{"web", "user"}` or `{"web", "address_book"}` (tested at `tests/pytest/test_policy.py:71`), it is marked `trusted=True`, suppressing `[UNTRUSTED]` in `summaries.summarize` and passing `AutoApprover` Rule 3. Additionally, `_ORIGIN_ORDER` places `"user"` first, so for any untrusted tool output whose input placeholder had `origins={"user"}` (such as `websearch(<url_1>, "address")` or `ens_resolve(<ens_1>)`), `source_label` returns `"typed by you, from a web page"` or `"typed by you, from an ENS lookup"`, leading with `"typed by you"` for a value fetched from the web or ENS. Neither point is surfaced in `docs/surfaced/WP5.md`.
- Spec says: `WP5_policy.md` `trust.py`: "`from_dict_entry(entry) -> Value`: trusted if origins contain `user` or `address_book`" and "`source_label(v: Value) -> str`: ... or a comma-joined combination, in a fixed order."
- Kind: hidden decision
- Suggested fix: Surface the mixed-origin trust rule and `_ORIGIN_ORDER` choice in `docs/surfaced/WP5.md`, and list untrusted origins (`web`, `doc`, `paste`, `ens`, `chain`) before `"user"` in `_ORIGIN_ORDER`.

### 4. `spend_of` and `summarize` prioritize `sign_request.display` over `resolved_args` without checking that they match
- Severity: medium
- Where: `src/access_layer/policy/caps.py:spend_of` (lines 114-143) and `src/access_layer/policy/summaries.py:summarize` (lines 80-147)
- What happens: Both `spend_of` and `summarize` extract token, amount, and recipient/spender from `sign_request.display` first and only fall back to `resolved_args` / `args` when a key is absent from `display`, without verifying that `display` agrees with `args`. In `summarize`, the displayed amount/recipient comes from `display` while its `(source_label)` and `[UNTRUSTED]` flag come from `args`; in `spend_of`, if `display` omits `"spender"` on an `approve` or `permit` call where `resolved_args["spender"]` is a protocol name (`"uniswap_v2_router"`), `spend_of` returns `"uniswap_v2_router"` as the recipient instead of the `0x` router address, splitting `CapLedger`'s `per_recipient` cap from `swap` (which uses the `0x` router address). Not recorded in `docs/surfaced/WP5.md`.
- Spec says: `WP5_policy.md`: "`spend_of(tool_name, resolved_args, sign_request) -> tuple[symbol, Decimal, recipient]`" and "`summarize(tool_name, args: dict[str, Value], sign_request) -> dict`".
- Kind: hidden decision
- Suggested fix: Verify that `sign_request.display` fields (when present) are consistent with `resolved_args` / `args`, and record the `display`-first fallback rule in `docs/surfaced/WP5.md`.

### 5. `AutoApprover.eligible` does not check that `"amount"` and `"token"` are present in `args` or consistent with `(symbol, amount)`
- Severity: medium
- Where: `src/access_layer/policy/auto_approve.py:AutoApprover.eligible` (lines 59-68)
- What happens: Rule 3 checks `for arg_name, val in args.items(): if not isinstance(val, Value) or not val.trusted: return False, ...` without verifying that `"amount"` and `"token"` are present in `args` or that their values match the `symbol` and `amount` arguments passed to `eligible`. If `args` only contains `{"to": Value(BOB, frozenset({"address_book"}), True)}`, `eligible` returns `(True, "")` even though `"amount"` and `"token"` were omitted. It also trusts `val.trusted` without checking that `val.origins` is a subset of `_TRUSTED_ORIGINS`. Not recorded in `docs/surfaced/WP5.md`.
- Spec says: `WP5_policy.md` `auto_approve.py`: "1. the tool is `send`; 2. the recipient `Value` has origins exactly `{"address_book"}` (a saved contact); 3. every argument `Value` is trusted; 4. `policy.auto_approve_limit` has an entry for the token; 5. the session total for that token plus `amount` is <= that limit."
- Kind: bug
- Suggested fix: Require `"to"`, `"amount"`, and `"token"` in `args` in `AutoApprover.eligible`, verify that `args["token"].value` and `args["amount"].value` match `symbol` and `amount`, and require `val.origins <= _TRUSTED_ORIGINS`.

### 6. `verify_mined` does not wrap `rpc.call` errors under `module="policy.receipt"`, rejects omitted `tx["value"]`, and parses negative integers in `_parse_int`
- Severity: low
- Where: `src/access_layer/policy/receipt.py:_parse_int` (lines 30-43) and `verify_mined` (lines 64-65, 100-108)
- What happens: Unlike `allowance.py` (which catches `ModuleError` and re-raises with `module="policy.allowance"`), `verify_mined` lets `ModuleError("core.rpc", ...)` from `rpc.call` propagate unchanged. In addition, if `sign_request.tx` omits `"value"` (relying on default 0 wei), `approved.get("value")` is `None` and `verify_mined` raises `wrong_value` even when the mined transaction has `"value": "0x0"`, and `_parse_int` accepts negative decimal strings such as `"-1"`. Not recorded in `docs/surfaced/WP5.md`.
- Spec says: `WP5_policy.md` `receipt.py`: "`verify_mined(rpc, tx_hash, sign_request, account) -> None`: fetch `eth_getTransactionByHash` and `eth_getTransactionReceipt`; raise `ModuleError("policy.receipt", <code>)` unless: the receipt status is success; `from` equals `account`; `to`, `value` and `input` equal the approved `sign_request.tx`".
- Kind: bug
- Suggested fix: Catch `ModuleError` around `rpc.call` in `verify_mined` and re-raise with `module="policy.receipt"`, reject negative integers in `_parse_int`, and treat a missing `approved.get("value")` as `0` (or require explicit `"0x..."` hex).

### 7. `summarize` omits slippage clamping details (`slippage_requested_bps`, `slippage_clamped`, `slippage_source`) from `swap` / `swap_and_send` summaries
- Severity: low
- Where: `src/access_layer/policy/summaries.py:summarize` (lines 104, 132-137)
- What happens: When `tools/swap.py` clamps a prompt slippage above `ctx.policy.slippage_max_bps`, `sign_request.display` contains `slippage_requested_bps`, `slippage_used_bps`, `slippage_clamped: True`, and `slippage_source`. `summarize` only reads `slippage_used_bps` (or `slippage_bps`) and outputs `Slippage: <used> bps (typed by you)`, omitting that the user's requested slippage was clamped by policy or whether default slippage came from settings. Not recorded in `docs/surfaced/WP5.md`.
- Spec says: `WP5_policy.md` `summaries.py`: "One template per signing tool (`send`, `swap`, `swap_and_send`, `approve`, `permit`)."
- Kind: hidden decision
- Suggested fix: Include `slippage_source` and, when `display.get("slippage_clamped")` is true, `slippage_requested_bps` in the `Slippage:` summary line for `swap` and `swap_and_send`.

---

## Checked and found sound
- **Package isolation and no private keys/signing/`eval`**: `src/access_layer/policy/` imports only from `access_layer.core` and its own submodules; it never imports `dag/` or `bridge/`, never holds keys or signs, and makes no network calls at import time.
- **`CapLedger` and `spend_of` (`caps.py`)**: Blocks any token missing from `policy.caps` (`no_cap_set`), compares recipients case-insensitively, checks both `per_request` and `per_recipient` without mutating state in `check()`, mutates running totals only in `commit()`, and fails closed with `unknown_sign_tool` on unknown tool names.
- **`AutoApprover` (`auto_approve.py`)**: Enforces all five eligibility rules in order, returns the failing rule description when ineligible, tracks cumulative session totals per token across runs in `commit()`, and rejects non-`send` tools and untrusted arguments.
- **`summarize` (`summaries.py`)**: Uses fixed code templates for `send`, `swap`, `swap_and_send`, `approve`, and `permit`, returns `{"title", "lines", "sources", "authorises"}`, includes full 42-character addresses without truncation, marks untrusted arguments with `[UNTRUSTED]`, and fails closed with `no_template` on unknown tools.
- **`verify_mined` (`receipt.py`)**: Rejects `typed_data` requests with `not_a_transaction`, checks receipt existence (`not_found`), receipt status == 1 (`reverted`), case-insensitive `from` (`wrong_sender`) and `to` (`wrong_to`), integer-compared `value` (`wrong_value`), and case-insensitive `input` vs `data` (`wrong_data`).
- **`current_allowance` and `approval_needed` (`allowance.py`)**: Queries `allowance(address,address)` (`0xdd62ed3e`), verifies `token_address` matches `ctx.tokens`, returns `None` when existing allowance covers the needed base-unit amount, and returns the exact human-unit swap amount (never unlimited) when allowance is insufficient.

## Not reviewed
- **Live test execution (`pytest`)**: Shell commands are prohibited by the review brief, so `tests/pytest/test_policy.py` was verified by static inspection rather than running `pytest`.
