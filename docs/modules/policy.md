Reflects the code as of 16 Nov 2026

# Module Documentation: `policy` (`src/access_layer/policy`)

## 1. Purpose
`access_layer.policy` implements the pure policy and verification rules that govern DAG execution: provenance and trust tracking (`Value`), `SignRequest` calldata/typed-data verification against resolved arguments (`_verify`), per-token spending caps (`CapLedger`), session auto-approval (`AutoApprover`), deterministic approval summaries (`summarize`), on-chain receipt verification (`verify_mined`), and ERC-20 swap allowance checks (`approval_needed`). It has no dependency on `dag` or `bridge` and performs chain reads solely through `ToolContext.rpc`.

## 2. Files
- `src/access_layer/policy/__init__.py`: Re-exports `Value`, `from_dict_entry`, `from_literal`, `from_tool_result`, `source_label`, `CapLedger`, `spend_of`, `AutoApprover`, `summarize`, `verify_mined`, `current_allowance`, and `approval_needed`.
- `src/access_layer/policy/trust.py`: Defines `Value` and functions `from_dict_entry`, `from_literal`, `from_tool_result`, and `source_label`.
- `src/access_layer/policy/_verify.py`: Defines `VerifiedSpend`, `unwrap`, `norm_symbol`, `parse_amount`, `norm_nonempty_str`, and `verify_and_extract`, decoding unsigned transaction calldata (`to`, `value`, `data`) and EIP-712 typed data (`primaryType`, `domain`, `message`) and verifying that both raw fields and `display` fields match the resolved arguments.
- `src/access_layer/policy/caps.py`: Defines `CapLedger` and `spend_of` for per-run, per-token, and per-recipient human-unit spending limits.
- `src/access_layer/policy/auto_approve.py`: Defines `AutoApprover` for session-scoped auto-approval of eligible small `send` calls to address-book contacts.
- `src/access_layer/policy/summaries.py`: Defines `summarize`, rendering fixed per-tool approval summaries with plain-decimal human amounts (`format_amount`), full addresses, source labels, and `[UNTRUSTED]` markers after verifying `SignRequest`.
- `src/access_layer/policy/receipt.py`: Defines `verify_mined`, checking `eth_getTransactionByHash` and `eth_getTransactionReceipt` against the approved `SignRequest` and sender account.
- `src/access_layer/policy/allowance.py`: Defines `current_allowance` and `approval_needed` for exact-amount ERC-20 `approve` insertion before swaps.

## 3. Public Interface

### `trust.py`
- `Value(value: Any, origins: frozenset[str], trusted: bool, meta: dict[str, Any] = {})`: frozen dataclass holding a resolved value, its provenance set, its trust flag, and optional metadata (`ToolResult.meta` is still copied on non-math results).
- `from_dict_entry(entry: Any) -> Value`: accepts an object or `dict` with `value` and `origins`. Sets `trusted = bool(origins & {"user", "paste", "address_book"})`.
  - Raises `ModuleError("policy.trust", "bad_entry")`: `entry` lacks `value` or `origins`.
  - Raises `ModuleError("policy.trust", "bad_origin")`: `origins` is not a set/frozenset/list/tuple of strings, is empty, or contains a string not in `ALLOWED_ORIGINS`.
- `from_literal(x: Any) -> Value`: returns `Value(value=x, origins=frozenset({"planner"}), trusted=True)` (FIX6). `planner` is ignored by every trust check (spender trust, auto-approve) and by `source_label`; an amount whose origins are exactly `{"planner"}` is refused by `verify_and_extract` with `planner_only_amount`.
- `from_tool_result(result: Any, spec: ToolSpec, inputs: list[Value]) -> Value`: returns `Value(value=result.value, origins=result_origins | union(inp.origins), trusted=bool(spec.output_trusted) and all(inp.trusted for inp in inputs), meta=dict(result.meta) if isinstance(getattr(result, "meta", None), dict) else {})`. When `spec.name == "math"`, sets `meta["calculated"] = True` and wraps a `Decimal` `result.value` in `CalculatedDecimal(result.value)` so signing tools and `_verify.py` recognize `math`-computed amounts and round them down (`ROUND_DOWN`) to `token.decimals` when they have excess fractional places.
  - Raises `ModuleError("policy.trust", "bad_result")`: `result` lacks `value` or `origins`.
  - Raises `ModuleError("policy.trust", "bad_spec")`: `spec` lacks `output_trusted`.
  - Raises `ModuleError("policy.trust", "bad_input")`: any item in `inputs` is not a `Value`.
  - Raises `ModuleError("policy.trust", "bad_origin")`: `result.origins` is malformed or contains an unknown origin.
- `source_label(v: Value) -> str`: joins origin phrases in fixed order `("user", "paste", "address_book", "doc", "web", "ens", "chain")`; returns `"literal"` if `v.origins` without `planner` is empty and `v.trusted` is `True`.
  - Raises `ModuleError("policy.trust", "bad_value")`: `v` is not a `Value`.
  - Raises `ModuleError("policy.trust", "bad_origin")`: `v.origins` contains an unknown origin, or `v.origins` is empty and `v.trusted` is `False`.

### `caps.py` (and `_verify.py`)
- `CapLedger(policy: PolicyConfig)`
  - `check(token_symbol: str, amount: Decimal, recipient: str) -> None`: validates caps without mutating state. Zero amount (`amount == 0`) passes even for tokens without an entry in `policy.caps` (used for `revoke_allowance` and `transferfrom` to `'me'`).
  - `commit(token_symbol: str, amount: Decimal, recipient: str) -> None`: calls `self.check(...)` and (when `amount > 0`) adds `amount` to the run's token total and `(token, recipient.lower())` total.
  - Raises `ModuleError("policy.caps", "bad_token")`: `token_symbol` is not a non-empty `str`.
  - Raises `ModuleError("policy.caps", "bad_amount")`: `amount` is `bool`, `float`, `None`, non-numeric, non-finite, or `< 0`.
  - Raises `ModuleError("policy.caps", "bad_recipient")`: `recipient` is not a non-empty `str`.
  - Raises `ModuleError("policy.caps", "no_cap_set")`: `token_symbol.strip().upper()` has no entry in `policy.caps` (when `amount > 0`).
  - Raises `ModuleError("policy.caps", "over_request_cap")`: cumulative run total for the token plus `amount` exceeds `cap.per_request`.
  - Raises `ModuleError("policy.caps", "over_recipient_cap")`: cumulative run total for `(token, recipient.lower())` plus `amount` exceeds `cap.per_recipient`.
- `spend_of(tool_name: str, resolved_args: dict[str, Any], sign_request: Optional[SignRequest], *, account: Optional[str] = None, tokens: Optional[TokenList] = None, max_permit_deadline_seconds: Optional[int] = None) -> tuple[str, Decimal, str]`
  - Unwraps `Value` or raw entries in `resolved_args`, verifies `sign_request` via `_verify.verify_and_extract`, and returns `(UPPER_SYMBOL, Decimal_amount, recipient_str)` for `"send"`, `"swap"`, `"swap_and_send"`, `"approve"`, `"permit"`, `"transferfrom"`, `"revoke_allowance"`, `"approve_permit2"`, and `"sign_permit2_permit"` (returning `Decimal(0)` for `"revoke_allowance"` and for `"transferfrom"` when `to == "me"`).
  - Raises `ModuleError("policy.caps", "unknown_sign_tool")`: `tool_name` is not one of the nine signing tools.
  - Raises `ModuleError("policy.caps", "bad_token" | "bad_amount" | "bad_recipient")`: token symbol, amount, or recipient/from/to/spender in `resolved_args` is missing or malformed (including when `to`, `to_address`, `from`, or a `0x`-prefixed `spender` fails `check_address`).
  - Raises `ModuleError("policy.caps", "unlimited_rejected")`: base-unit amount is `>= 2**255` for ERC-20 (`approve`, `permit`, `approve_permit2`, `transferfrom`) or `>= 2**160 - 1` for Permit2 (`sign_permit2_permit`).
  - Raises `ModuleError("policy.caps", "bad_deadline")`: `permit` deadline or `sign_permit2_permit` expiration/sigDeadline is in the past (`< int(now)`) or more than `max_permit_deadline_seconds` ahead (`> int(now) + max_permit_deadline_seconds`, default `86400`), using injectable `_verify._clock` (`time.time` by default).
  - Raises `ModuleError("policy.caps", "untrusted_spender")`: `approve`, `permit`, or `sign_permit2_permit` has a `spender` whose `Value` is untrusted: for direct 0x addresses, `origins` is not a non-empty subset of `{"user", "paste", "address_book"}` or `trusted=False`; for an address resolved from ENS (`"ens"` in `origins`), the resolved ENS name itself does not originate strictly from a non-empty subset of `{"user", "paste", "address_book"}` (e.g. from document or web).
  - Raises `ModuleError("policy.caps", "request_mismatch")`: `sign_request` is `None`, has the wrong `kind`, lacks a valid `tx` or `typed_data` dict, uses a token/chain unknown to the supplied `tokens` list (or `default_token_list()` when omitted) or a non-calculated amount with too many decimals (calculated amounts from `math` with more than `token.decimals` fractional places are rounded down via `ROUND_DOWN`, so `sign_request` must carry `floor(computed_value * 10^decimals)`), or has decoded `tx` (`to`, `value`, `data` selector/arguments/path, including non-zero `revoke_allowance` or non-`PERMIT2` `approve_permit2`), `typed_data` (`primaryType`, exact EIP-712 `types` schema for `permit`/`sign_permit2_permit`, `domain.name`, `domain.verifyingContract`, `domain.chainId`, `message.details.*` with `0 <= nonce <= 2**48 - 1`, `message.spender`, `message.value`, `message.deadline`, `message.sigDeadline`), or `display` fields (including `display["nonce"]` for `sign_permit2_permit`) that disagree with `resolved_args`.

### `auto_approve.py`
- `AutoApprover(policy: PolicyConfig)`
  - `eligible(tool_name: str, args: dict[str, Value], symbol: str, amount: Decimal, *, branch_causes: Any = None) -> tuple[bool, str]`: never raises `ModuleError`; returns `(True, "")` if all five rules hold and `branch_causes` is empty/None, or `(False, "<which rule failed>")`.
  - `commit(symbol: str, amount: Decimal) -> None`: adds `amount` to the session total for `symbol.strip().upper()`.
    - Raises `ModuleError("policy.auto_approve", "no_limit_set")`: `symbol` is invalid or has no entry in `policy.auto_approve_limit`.
    - Raises `ModuleError("policy.auto_approve", "bad_amount")`: `amount` is not a finite positive `Decimal`/`int`/`str`.
    - Raises `ModuleError("policy.auto_approve", "over_auto_approve_limit")`: session total plus `amount` exceeds `policy.auto_approve_limit[sym]`.

### `summaries.py`
- `summarize(tool_name: str, args: dict[str, Value], sign_request: Optional[SignRequest], *, account: Optional[str] = None, tokens: Optional[TokenList] = None, max_permit_deadline_seconds: Optional[int] = None, branch_causes: Any = None) -> dict[str, Any]`
  - Returns `{"title": str, "lines": list[str], "sources": dict[str, str], "authorises": str}`.
  - Raises `ModuleError("policy.summaries", "no_template")`: `tool_name` is not in `{"send", "swap", "swap_and_send", "approve", "permit", "transferfrom", "revoke_allowance", "reset_allowance", "approve_permit2", "sign_permit2_permit"}`.
  - `"reset_allowance"` renders title `"Reset {TOKEN} allowance to zero first"` and explains `"This token requires the old allowance to be cleared before a new one is set"`, charging `0` to caps and never eligible for auto-approval.
  - Raises `ModuleError("policy.summaries", "bad_arg")`: any value in `args` is not a `Value`, or an extracted token symbol, amount, or recipient/from/to/spender in `args` is invalid.
  - Raises `ModuleError("policy.summaries", "missing_arg")`: a required argument for `tool_name` is missing from `args`.
  - Raises `ModuleError("policy.summaries", "unlimited_rejected" | "bad_deadline" | "request_mismatch")`: `sign_request` is `None`, malformed, exceeds unlimited/deadline bounds, or its decoded `tx`/`typed_data` or `display` disagrees with `args`.
  - Propagates `ModuleError("policy.trust", "bad_origin")` if `source_label` fails on any `Value` in `args`, or `ModuleError("core.tokens", "bad_amount")` if `format_amount` fails on an extra `Decimal` argument.

### `receipt.py`
- `verify_mined(rpc: RpcClient, tx_hash: str, sign_request: SignRequest, account: str) -> None`
  - Raises `ModuleError("policy.receipt", "not_a_transaction")`: `sign_request` is not a `SignRequest`, `sign_request.kind != "transaction"`, or `sign_request.tx is None`.
  - Raises `ModuleError("policy.receipt", "missing_rpc")`: `rpc is None`.
  - Raises `ModuleError("policy.receipt", "bad_tx_hash")`: `tx_hash` is not a non-empty `str`.
  - Raises `ModuleError("policy.receipt", "bad_address")`: `account` fails `core.abi.check_address`.
  - Raises `ModuleError("policy.receipt", "not_found")`: `eth_getTransactionByHash` or `eth_getTransactionReceipt` did not return a `dict`, or receipt `"status"` is missing/unparseable.
  - Raises `ModuleError("policy.receipt", "reverted")`: parsed integer receipt `"status"` != `1`.
  - Raises `ModuleError("policy.receipt", "wrong_sender")`: `tx["from"].lower() != account.lower()`.
  - Raises `ModuleError("policy.receipt", "wrong_to")`: `tx["to"].lower() != sign_request.tx["to"].lower()`.
  - Raises `ModuleError("policy.receipt", "wrong_value")`: integer value of `tx["value"]` != integer value of `sign_request.tx["value"]`.
  - Raises `ModuleError("policy.receipt", "wrong_data")`: `tx["input"].lower() != sign_request.tx["data"].lower()`.

### `allowance.py`
- `current_allowance(rpc: RpcClient, token_address: str, owner: str, spender: str) -> int`
  - Calls `eth_call` with `allowance(address,address)` (`0xdd62ed3e`) at `"latest"` and returns base-unit `int`.
  - Raises `ModuleError("policy.allowance", "missing_rpc")`: `rpc is None`.
  - Raises `ModuleError("policy.allowance", "bad_address" | "bad_return" | <rpc_code>)`: address validation, ABI decoding, or RPC call failed.
- `approval_needed(ctx: ToolContext, swap_result: ToolResult) -> Optional[dict[str, Any]]`
  - Returns `None` or `{"token": token.symbol, "spender": spender_addr, "amount": human_Decimal}`.
  - Raises `ModuleError("policy.allowance", "bad_swap_result")`: `swap_result` is `None` or lacks a `dict` `.meta`.
  - Raises `ModuleError("policy.allowance", "bad_allowance_meta")`: `meta["needs_allowance"]` is not a `dict`, `token` symbol is empty, or (for a non-native token) `token_address` or `spender` is `None` or fails `check_address`, or `amount` is not a positive `int`/digit-string.
  - Raises `ModuleError("policy.allowance", "unknown_token" | "bad_symbol")`: token lookup in `ctx.tokens` failed.
  - Raises `ModuleError("policy.allowance", "token_mismatch")`: `token_address` does not match `ctx.tokens.get(symbol, ctx.chain_id).address` (case-insensitive).
  - Raises `ModuleError("policy.allowance", "missing_account" | "missing_rpc")`: `ctx.account` or `ctx.rpc` is `None`.
  - Propagates `ModuleError("policy.allowance", ...)` from `current_allowance` or `ctx.tokens.from_base_units`.

## 4. Data That Crosses the Boundary
- **`Value`**: `Value(value: Any, origins: frozenset[str], trusted: bool)` where `origins` is a subset of `{"user", "address_book", "doc", "web", "ens", "chain"}`.
- **Amounts and units**:
  - `CapLedger`, `spend_of`, `AutoApprover`, and `approval_needed` return/accept token amounts in **human units** as `Decimal` (for example `Decimal("250")` for 250 USDC).
  - `summarize` formats all human-unit amounts with `core.tokens.format_amount` (plain decimal string, no scientific notation, trailing fractional zeros stripped).
  - `current_allowance`, `swap_result.meta["needs_allowance"]["amount"]`, and decoded ERC-20/Uniswap/Permit calldata and message amounts in `_verify.py` use **base units** (`int` or decimal digit `str`, such as `"250000000"` for 250 USDC with 6 decimals).
  - `verify_mined` and `_verify.py` compare `tx["value"]` in **wei** (`"0x..."` hex in `_verify.py`; `"0x..."` hex or base-10 string in `verify_mined`).
- **Summary dict (`summarize`)**:
  ```python
  {
      "title": str,
      "lines": list[str],          # each arg line ends with " (<source_label>)" and optional " [UNTRUSTED]" / " [CALCULATED]"
      "sources": dict[str, str],   # arg_name -> source_label(val)
      "authorises": str,           # one-sentence explanation of what signing grants
      # Optional, included only when at least one line has multi-step (>= 2) math_trace:
      "line_math": dict[str, list[str]],  # str(line_index) -> ordered steps (capped at 12 entries total)
  }
  ```
- **Allowance request (`approval_needed`)**: `{"token": str, "spender": str, "amount": Decimal}` ready to pass directly to `ApproveTool.run(needed, ctx)`.

## 5. Behaviour Rules
1. `from_dict_entry` sets `trusted=True` if and only if `origins` contains `"user"` or `"address_book"`; empty `origins` raises `bad_origin`.
2. `from_literal` sets `origins=frozenset({"planner"})` and `trusted=True`, and `source_label` formats it as `"literal"`.
3. `from_tool_result` sets `origins` to `result.origins` united with all `inp.origins`, sets `trusted=True` if and only if `spec.output_trusted` is truthy and every input `Value.trusted` is `True`, and copies `result.meta` (when a `dict`) onto `Value.meta`.
4. `source_label` maps `"user" -> "typed by you"`, `"address_book" -> "from your address book"`, `"doc" -> "from document"`, `"web" -> "from a web page"`, `"paste" -> "from pasted text"`, `"ens" -> "from an ENS lookup"`, and `"chain" -> "read from the chain"`, joined with `", "` in that exact order.
5. `CapLedger.check` blocks any token not in `policy.caps` (`no_cap_set`) when `amount > 0`, allows `amount == 0` even on uncapped tokens, rejects cumulative run token totals above `per_request` (`over_request_cap`), rejects cumulative run `(token, recipient.lower())` totals above `per_recipient` (`over_recipient_cap`), and never mutates state; `CapLedger.commit` mutates state after re-checking.
6. `spend_of` extracts token and amount from `resolved_args` (mapping `send` to `(token, amount, to)`, `swap` to `(from, amount, router)`, `swap_and_send` to `(from, amount, to_address)`, `approve`/`permit`/`sign_permit2_permit` to `(token, amount, spender_address)`, `approve_permit2` to `(token, amount, PERMIT2)`, `revoke_allowance` to `(token, 0, spender_address)`, and `transferfrom` to `(token, 0 if to == 'me' else amount, to_address)`), decodes `sign_request.tx` or `sign_request.typed_data` and checks `sign_request.display` via `_verify.verify_and_extract`, enforces `unlimited_rejected` and `bad_deadline`, and raises `request_mismatch` on any discrepancy.
7. `AutoApprover.eligible` returns `(True, "")` only when `tool_name == "send"`, `args["to"].origins == frozenset({"address_book"})` and `args["to"].trusted`, every `Value` in `args` has `trusted=True`, `symbol` is in `policy.auto_approve_limit`, and the session cumulative total plus `amount` is `<= limit`.
8. `summarize` raises `no_template` for unknown tools, verifies `sign_request` against `args` via `_verify.verify_and_extract` (`request_mismatch` / `unlimited_rejected` / `bad_deadline` / `untrusted_spender` on mismatch or untrusted origins), formats human amounts via `format_amount` (never scientific notation), labels values using three provenance tiers (external untrusted -> `[UNTRUSTED]`, calculated -> `calculated from your <TOKEN> balance` / `calculated from your request` + `[CALCULATED]` without `typed by you` or `[UNTRUSTED]`, resolved ENS spender -> `resolved from the ENS name <name>` + `[CALCULATED]` and appends `"Spender is not in the known-contract list"`, direct user/paste/address_book/literal -> `source_label`), renders `branch_causes` lines (`"This step runs because <source> answered \"<answer>\" to: <description> [UNTRUSTED]"` and `'Quoted from the document: "<quote>" [UNTRUSTED]'`), appends `"Rounded down to <decimals> decimal places from <full computed value>"` immediately after the amount line when a `math`-computed amount was rounded down to `token.decimals`, appends `"Sum of: ..."` under the amount line when `args["amount"].meta["items"]` is present, and never truncates `0x` addresses. Approvals for resolved ENS spenders are never auto-approved.
9. `verify_mined` raises `not_a_transaction` on `typed_data` requests, fetches `eth_getTransactionByHash` and `eth_getTransactionReceipt`, and verifies `receipt.status == 1`, `from == account`, `to == approved.to`, `int(value) == int(approved.value)`, and `input.lower() == approved.data.lower()`.
10. `approval_needed` returns `None` only when `needs_allowance` is absent, `token.is_native` is `True`, or `current_allowance >= needed_raw`; for any non-native token, a missing or malformed `token_address`, `spender`, or `amount` raises `bad_allowance_meta`, a `token_address` differing from `token.address` raises `token_mismatch`, and when `current_allowance < needed_raw` it returns `{"token": token.symbol, "spender": spender_addr, "amount": ctx.tokens.from_base_units(needed_raw, token)}`.

## 6. Dependencies
- **Depends on**:
  - `access_layer.core`: `ALLOWED_ORIGINS`, `ModuleError`, `PolicyConfig`, `RpcClient`, `SignRequest`, `Token`, `ToolContext`, `ToolResult`, `ToolSpec`
  - `access_layer.core.abi`: `SELECTORS`, `check_address`, `dec_uint`, `enc_address`
  - `access_layer.core.tokens`: `default_token_list`, `format_amount`
  - `access_layer.tools.base`: `PERMIT2`
- **Depended on by**:
  - `access_layer.dag.preflight` (`Value`, `from_dict_entry`, `from_tool_result`)
  - `access_layer.dag.executor` (`AutoApprover`, `CapLedger`, `Value`, `approval_needed`, `from_dict_entry`, `from_literal`, `from_tool_result`, `spend_of`, `summarize`, `verify_mined`)

## 7. Configuration Read
- `PolicyConfig.caps`: `dict[str, TokenCap]` (`per_request: Decimal`, `per_recipient: Decimal`) read by `CapLedger`.
- `PolicyConfig.auto_approve_limit`: `dict[str, Decimal]` read by `AutoApprover`.
- `PolicyConfig.max_permit_deadline_seconds`: `int = 86400` (whole seconds in `60..31536000`), passed by `dag.executor` to `spend_of` and `summarize` (and forwarded to `_verify.verify_and_extract`, defaulting to `86400` when omitted) to bound EIP-2612 `permit` deadlines and Permit2 `expiration`/`sigDeadline`. `access_layer.app` rejects values below `PERMIT_DEADLINE_SECONDS` (`1800`) at start-up with `ModuleError("app", "bad_settings")`.
- `ToolContext.rpc`: `Optional[RpcClient]` read by `approval_needed` (and passed to `current_allowance` and `verify_mined`).
- `ToolContext.account`: `Optional[str]` read by `approval_needed` (and passed to `verify_mined`).
- `ToolContext.tokens` and `ToolContext.chain_id`: read by `approval_needed` to resolve the token and convert base units to human units. (Note: `spend_of` and `summarize` pass `tokens` and `account` from `ToolContext` when called by `dag.executor`; direct callers that omit `tokens` fall back to `default_token_list()`.)

## 8. Known Limits and Open Questions

### Surfaced questions and team decisions (`docs/surfaced/` and `docs/DECISIONS_NEEDED.md`)
- Auto-inserted `approve` + `swap` both charge `CapLedger`, consuming `2 * amount` of `per_request` and `router`'s `per_recipient` cap ([`docs/surfaced/WP5.md` #1](../surfaced/WP5.md), [`docs/surfaced/WP4.md` #2](../surfaced/WP4.md), [`docs/DECISIONS_NEEDED.md` A2](../DECISIONS_NEEDED.md)).
- `per_request` in `CapLedger` tracks the cumulative total for a token across the entire DAG run rather than a single transaction ([`docs/surfaced/WP5.md` #2](../surfaced/WP5.md), [`docs/DECISIONS_NEEDED.md` A4](../DECISIONS_NEEDED.md)).
- `spend_of("swap_and_send", ...)` charges the sold token (`from`) against `to_address`'s `per_recipient` cap ([`docs/surfaced/WP5.md` #3](../surfaced/WP5.md), [`docs/DECISIONS_NEEDED.md` A5](../DECISIONS_NEEDED.md)).
- `approval_needed` returns a single exact-amount `approve` call; tokens like `USDT` with a non-zero existing allowance `< needed_raw` revert on non-zero-to-non-zero `approve` ([`docs/surfaced/WP5.md` #4](../surfaced/WP5.md), [`docs/DECISIONS_NEEDED.md` D31](../DECISIONS_NEEDED.md)).
- `from_dict_entry` marks mixed origin sets containing `"user"` or `"address_book"` (e.g. `{"web", "user"}`) as `trusted=True`, and `source_label` orders `"typed by you"` first, returns `"literal"` for empty `origins` when `trusted=True`, and raises `bad_origin` when `trusted=False` ([`docs/surfaced/WP0.md` #1](../surfaced/WP0.md), [`docs/surfaced/WP5.md` #5](../surfaced/WP5.md), [`docs/DECISIONS_NEEDED.md` A6](../DECISIONS_NEEDED.md)).
- `AutoApprover.eligible` returns `(True, "")` on success ([`docs/surfaced/WP5.md` #6](../surfaced/WP5.md)), and its Rule 2 (`origins == frozenset({"address_book"})`) rejects `check_registry` outputs produced via `from_tool_result` because they carry `origins=frozenset({"address_book", "user"})` ([`docs/surfaced/WP4.md` #3](../surfaced/WP4.md), [`docs/DECISIONS_NEEDED.md` A1](../DECISIONS_NEEDED.md)).
- `summarize` marks untrusted arguments by appending `" [UNTRUSTED]"` to `lines` entries rather than adding a fifth key to the returned dict ([`docs/surfaced/WP5.md` #7](../surfaced/WP5.md), [`docs/DECISIONS_NEEDED.md` D29](../DECISIONS_NEEDED.md)).
- `dag.executor` passes `ToolContext.tokens` and `ToolContext.account` to `spend_of` and `summarize`, so runtime verification uses the active chain's token list; direct callers that omit `tokens` use the built-in list for chain IDs 1 and 31337. The built-in spender table remains separate from `ToolContext.spenders` overrides.
- `core.tokens.format_amount` strips trailing fractional zeros (e.g. `"10.5000"` -> `"10.5"`) so summaries and display fields never use scientific notation ([`docs/surfaced/WP5.md` `## FIX1: format_amount normalization of fractional trailing zeros`](../surfaced/WP5.md), [`docs/DECISIONS_NEEDED.md` F7](../DECISIONS_NEEDED.md)).

### Status of `docs/review/policy.md` findings
- **Fixed**:
  - [Finding #1](../review/policy.md) (`F3`): `approval_needed` now returns `None` before checking `token_address`/`spender` only when `token.is_native` is `True`; a non-native token with a missing or malformed `token_address`, `spender`, or `amount` raises `ModuleError("policy.allowance", "bad_allowance_meta")` ([`docs/DECISIONS_NEEDED.md` F3](../DECISIONS_NEEDED.md)).
  - [Finding #4](../review/policy.md) (`F14`, plus `F7` amount formatting): `spend_of` and `summarize` now extract token, amount, and recipient from `resolved_args` / `args` and verify via `policy/_verify.py:verify_and_extract` that `sign_request` (`tx.to`, `tx.value`, `tx.data` or `typed_data.primaryType`, `domain`, `message`, plus `display`) agrees, raising `request_mismatch` on any mismatch ([`docs/DECISIONS_NEEDED.md` F14, F7, G1](../DECISIONS_NEEDED.md)).
- **Still open**:
  - [Finding #2](../review/policy.md): `from_tool_result` (`origins = result.origins | union(inp.origins)`) and `AutoApprover.eligible` Rule 2 (`origins == frozenset({"address_book"})`) remain mutually incompatible for `check_registry(<name_i>)` where `<name_i>` has `origins={"user"}` ([`docs/DECISIONS_NEEDED.md` A1](../DECISIONS_NEEDED.md)).
  - [Finding #3](../review/policy.md): `from_dict_entry` still marks mixed origins (such as `{"web", "address_book"}`) as `trusted=True` (`bool(origins & _TRUSTED_ORIGINS)`), and `source_label` still orders `"user"` (`"typed by you"`) ahead of untrusted origins in `_ORIGIN_ORDER` ([`docs/DECISIONS_NEEDED.md` A6](../DECISIONS_NEEDED.md)).
  - [Finding #5](../review/policy.md): `AutoApprover.eligible` still does not verify that `"amount"` and `"token"` are present in `args` or that their values match the `symbol` and `amount` parameters ([`docs/surfaced/WP5.md` `## FIX1: Review findings in policy outside FIX1 assignment`](../surfaced/WP5.md), [`docs/DECISIONS_NEEDED.md` G9](../DECISIONS_NEEDED.md)).
  - [Finding #6](../review/policy.md): `verify_mined` still lets `ModuleError("core.rpc", ...)` from `rpc.call` propagate without wrapping it under `module="policy.receipt"`, raises `wrong_value` when `sign_request.tx` omits `"value"`, and accepts negative integer strings in `_parse_int` ([`docs/surfaced/WP5.md` `## FIX1: Review findings in policy outside FIX1 assignment`](../surfaced/WP5.md), [`docs/DECISIONS_NEEDED.md` G9](../DECISIONS_NEEDED.md)).
  - [Finding #7](../review/policy.md): `summarize` still renders only `slippage_used_bps` (or `slippage_bps`) on the `Slippage:` line for `swap` and `swap_and_send`, omitting `slippage_clamped`, `slippage_requested_bps`, and `slippage_source` ([`docs/surfaced/WP5.md` `## FIX1: Review findings in policy outside FIX1 assignment`](../surfaced/WP5.md), [`docs/DECISIONS_NEEDED.md` G9](../DECISIONS_NEEDED.md)).

## 9. How to Test It Alone
- **Test file**: `tests/test_policy.py`
- **Fakes used**: `access_layer.core.FakeRpc` (for `verify_mined`, `current_allowance`, and `approval_needed`), lightweight `_Entry(value, origins)` dataclasses, and ABI-encoded `SignRequest`, `ToolResult`, `ToolSpec`, `PolicyConfig`, and `ToolContext` fixtures. No network, chain, model, or wallet is needed.
