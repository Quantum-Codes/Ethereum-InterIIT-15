Reflects the code as of 16 Nov 2026

# Module: `tools` (`src/access_layer/tools`)

## 1. Purpose
`tools` holds the 22 registered tools a DAG node can call: 10 read tools (`ask_user`, `allowance`,
`get_permit2_allowance`, `get_permit2_expiry_time`, `get_bal`, `get_exchange_Rate`, `check_registry`, `ens_resolve`, `doc_search`,
`websearch`), 1 compute tool (`math`), and 11 sign tools (`send`, `swap`, `swap_and_send`, `approve`, `permit`,
`transferfrom`, `revoke_allowance`, `approve_permit2`, `sign_permit2_permit`, `set_permit2_allowance`,
`permit2_transferfrom`). Each tool takes resolved real
values and a `ToolContext` and returns a `ToolResult`. Read tools return data. `math` computes. Sign tools
return an unsigned `SignRequest` that the executor sends to the bridge. Nothing here holds a key or signs.

## 2. Files
The package contains `__init__.py`, `base.py`, and 20 tool modules (20 registered tools total):
| File | Holds |
|---|---|
| `__init__.py` | Imports every module in the package except `base`, so each one registers itself in `TOOLS`. Exports `TOOLS`, `Tool`, `CalculatedDecimal`, `is_calculated_amount`, and `round_down_amount`. |
| `base.py` | `Tool` base class, `TOOLS` registry, `CalculatedDecimal`, `is_calculated_amount`, `round_down_amount`, and shared helpers: `hex_wei`, `resolve_token`, `base_amount`, `address`, `resolve_spender`, `resolve_account_or_address`, `read_erc20_allowance`, `read_permit2_allowance`, `exact_approval_amount`, `deadline`. Constants `UNLIMITED_WORDS`, `UNISWAP_V2_ROUTER`, `PERMIT2`, `PERMIT_DEADLINE_SECONDS`, `SWAP_DEADLINE_SECONDS`, `DEFAULT_SPENDERS`. It also imports `format_amount` from `core.tokens`, and the sign tools import it from `base`. |
| `ask_user.py` | `ask_user` |
| `math.py` | `math` and the expression parser (`parse_expression`, `evaluate`, `MathExpr`, `MATH_OPS`, `COND_OPS`, `COMPLEMENT`). |
| `send.py` | `send` |
| `swap.py` | `swap`, plus `build_swap` (shared with `swap_and_send`), `router_address`, and the private slippage, path, quote and percent-format helpers. |
| `swap_and_send.py` | `swap_and_send` |
| `approve.py` | `approve` |
| `permit.py` | `permit`, `EIP712_DOMAIN`, `PERMIT_TYPE` |
| `allowance.py` | `allowance` |
| `transferfrom.py` | `transferfrom` |
| `set_permit2_allowance.py` | `set_permit2_allowance` |
| `permit2_transferfrom.py` | `permit2_transferfrom` |
| `revoke_allowance.py` | `revoke_allowance` |
| `approve_permit2.py` | `approve_permit2` |
| `sign_permit2_permit.py` | `sign_permit2_permit`, `PERMIT2_DOMAIN_TYPE`, `PERMIT_DETAILS_TYPE`, `PERMIT_SINGLE_TYPE` |
| `get_permit2_allowance.py` | `get_permit2_allowance` |
| `get_permit2_expiry_time.py` | `get_permit2_expiry_time` |
| `get_bal.py` | `get_bal` |
| `get_exchange_rate.py` | `get_exchange_Rate` (capital `R` in the registered name) |
| `check_registry.py` | `check_registry` |
| `ens_resolve.py` | `ens_resolve`, `namehash`, `keccak256`, `ENS_REGISTRY` |
| `doc_search.py` | `doc_search`, `MAX_DESCRIPTION`, `VALID_TYPES`, `APP_INFO_SOURCE` (`<doc_0>`, the app info document; `'text'` only) |
| `websearch.py` | `websearch` (with optional `description`), re-exports `strip_tags` from `webfetch.validate`. Base rules in `docs/modules/webfetch.md`. |

## 3. Public interface

### `base.py`
- `class Tool(ABC)`. Has `spec: ToolSpec` and `run(args: dict, ctx: ToolContext) -> ToolResult`.
  - `module` is `"tool.<spec.name>"`.
  - `error(code, message, **details)` returns a `ModuleError` (it does not raise it).
  - `check_args(args)` raises `bad_arguments` if a required argument is missing or an unknown key is
    present. Optional arguments may be left out.
  - `require(value, what)` raises `missing_context` if `value is None`, and otherwise returns it.
- `TOOLS: Registry[Tool]` (`Registry("tool")`).
- Helpers. Each re-raises a `core` error under the tool's own module and keeps its `code`:
  - `resolve_token(tool, symbol, ctx)`: `bad_symbol`, `unknown_token`.
  - `CalculatedDecimal(Decimal)`: `Decimal` subclass with `calculated = True` used by `policy.trust.from_tool_result` to tag `math`-node `Decimal` outputs across `dag.executor` argument unwrapping.
  - `is_calculated_amount(amount) -> bool`: `True` when `isinstance(amount, CalculatedDecimal)` (and not `bool`) or `getattr(amount, "calculated", False) is True`.
  - `round_down_amount(amount: Decimal, decimals: int) -> tuple[Decimal, bool]`: quantizes `amount` toward zero (`ROUND_DOWN`) at `10**-decimals` when `amount` has more fractional digits than `decimals`, returning `(rounded, was_rounded)`.
  - `base_amount(tool, amount, token, ctx) -> int`:
    - `bad_amount` for `bool`, `None`, a type other than `int`, `float`, `str` or `Decimal`, a value that does
      not parse, a value `<= 0` (including a `CalculatedDecimal` that rounds down to `0`), or one that is not finite.
    - `unlimited_rejected` for the words in `UNLIMITED_WORDS` (`max`, `unlimited`, `infinite`, `infinity`,
      `all`, `inf`, after trimming and lower-casing).
    - When `is_calculated_amount(amount)` is `True` and `amount` has more decimal places than `token.decimals`,
      `base_amount` rounds it down (`ROUND_DOWN`) to `token.decimals` before calling `TokenList.to_base_units`.
    - `too_many_decimals` from `TokenList.to_base_units` for any non-calculated amount with more fractional
      digits than `token.decimals`, which never rounds (see `docs/modules/core.md`).
    - There is no upper bound on the result.
  - `address(tool, addr, what) -> str`: `bad_address`.
  - `resolve_spender(tool, spender, ctx, allow_raw=False, allow_me=False) -> (address, label)`:
    - With `allow_me=True`, `"me"` (case-insensitive, trimmed) resolves to `ctx.account` (`missing_context`
      if unset, `bad_address` if invalid) with label `"you"`.
    - A `0x` string (trimmed, case-insensitive prefix): rejected with `raw_spender_rejected` when
      `allow_raw=False`; when `allow_raw=True`, a 42-character string is checked as an address (`bad_address`)
      and returned as `(addr, addr)`.
    - Any other non-empty string is looked up, after trimming and lower-casing, in `DEFAULT_SPENDERS`
      merged with the lower-cased `ctx.spenders`. The context wins. Errors: `unknown_spender` (with
      `details={"known"}`), or `bad_spender` for a non-string or blank value. The table address is checked
      (`bad_address`).
  - `resolve_account_or_address(tool, value, ctx, what) -> str`: resolves `'me'` (trimmed, any case) to
    `ctx.account` (`missing_context` if unset) or checks `value` as a `0x` address (`bad_address`).
  - `read_erc20_allowance(tool, ctx, token_address, owner, spender) -> int`: calls ERC-20
    `allowance(owner, spender)` at `latest`, raising `allowance_failed` on RPC/return errors.
  - `read_permit2_allowance(tool, ctx, token_address, owner, spender, *, error_code) -> (amount, expiration, nonce)`:
    calls Permit2 `allowance(owner, token, spender)` at `latest`, raising `error_code` on RPC/return errors.
  - `exact_approval_amount(tool, token, amount, ctx) -> int`:
    - `native_not_approvable` for ETH.
    - The `base_amount` codes.
    - `unlimited_rejected` when the base-unit amount is `>= 2**255`.
  - `deadline(ctx, default_seconds=PERMIT_DEADLINE_SECONDS) -> int` returns `int(ctx.config["deadline_ts"])`
    when that key is set, and otherwise `int(time.time()) + default_seconds` (`PERMIT_DEADLINE_SECONDS = 1800`,
    30 minutes; `swap` passes `SWAP_DEADLINE_SECONDS = 600`, 10 minutes). The override is not range-checked.
    A non-numeric value raises a raw `ValueError` or `TypeError`.
  - `hex_wei(n) -> str` returns `hex(int(n))`.
  - `format_amount` (from `core.tokens`): plain decimal string, no exponent, no trailing fractional zeros.
- `PERMIT2`: `0x000000000022D473030F116dDEE9F6B43aC78BA3`.
- `DEFAULT_SPENDERS`:
  - `aave`: `0x87870Bca3F3fD6335C3F4ce8392D69350B4fA4E2` (Aave V3 Pool)
  - `uniswap`: `0x7a250d5630B4cF539739dF2C5dAcb4c659F2488D` (Uniswap V2 Router02)
  - `uniswap_v2_router`: `0x7a250d5630B4cF539739dF2C5dAcb4c659F2488D`
  - `permit2`: `0x000000000022D473030F116dDEE9F6B43aC78BA3`
  - `uniswap_universal_router`: `0x3fC91A3afd70395Cd496C647d5a6CC9D4B2b7FAD`

### Tool table
"Reads" lists the `ToolContext` fields used. Every tool also raises `bad_arguments` from `check_args`. All
error modules are `tool.<name>` unless another module is named. In every sign tool, each human amount in
`value`, `summary` and `display` is `format_amount(from_base_units(raw, token))`, so it never uses scientific
notation and has no trailing fractional zeros (`"10.5000"` USDC is shown as `10.5`).

#### `ask_user(question)`
- Class `read`, `output_trusted=True`. `question` accepts `string`.
- Reads `ctx.ask_user`.
- Output: `value` is `"yes"` or `"no"` (a `bool` answer is mapped). `trusted=True`, `origins={"user"}`,
  `meta={"question"}`.
- Errors:
  - `bad_question`: not a string, or blank.
  - `missing_context`: no callback.
  - `bad_answer`: anything other than a `bool` or `yes`/`no` in any case with surrounding spaces. `1`, `y`
    and lists are rejected.

#### `math(expression)`
- Class `compute`, `output_trusted=True`.
- `expression` accepts `amount`, `number`, `literal`, `output:get_bal`, `output:get_exchange_Rate`,
  `output:math`, `output:ask_user`, `output:websearch:yes_no`, `output:websearch:amount`,
  `output:doc_search:amount`, `output:doc_search:yes_no`,
  `output:allowance`, `output:get_permit2_allowance`, `output:get_permit2_expiry_time`.
- Reads nothing from `ctx`.
- Two input shapes:
  - `{"expression": str}` is parsed with `parse_expression`. Placeholders still present give
    `unresolved_operand`.
  - `{"left", "op", "right"}` holds real values put in by the executor.
- Grammar: `operand [op operand]`. An operand is `<word_N>`, an unsigned decimal, or a single-quoted string
  of `[A-Za-z0-9 _-]`. The operators are `+ - * /` (math mode, returns `Decimal`) and
  `> >= < <= == !=` (cond mode, returns `bool`).
- With no operator, the left operand is returned as a `Decimal`.
- Strings compare only with `==`/`!=`, trimmed and case-insensitive.
- Output: `trusted=True`, `origins` empty, `meta={"mode": "math"|"cond"}`. The `Decimal` result is not
  formatted and can print in scientific notation.
- Errors (module `tool.math`):
  - `parse_error`: not a string, or outside the grammar.
  - `unresolved_operand`.
  - `bad_arguments`: wrong keys, or a right operand with no operator.
  - `bad_operand`: not a number, not finite, `bool`, `None`, or a string used with a numeric operator.
  - `division_by_zero`.
  - `unknown_operator`.

#### `send(to, amount, token)`
- Class `sign`.
- `to` accepts `crypto_address`, `output:check_registry`, `output:ens_resolve`, `output:websearch:address`,
  `output:doc_search:address`.
- `amount` accepts `amount`, `output:math`, `output:websearch:amount`, `output:doc_search:amount`.
- `token` accepts `currency`, `output:doc_search:currency`.
- Reads `ctx.tokens`, `ctx.chain_id`.
- Checks run in order: address, token, amount.
- Output:
  - `value = {"to", "amount": human str, "token": symbol}`. `origins` is empty.
  - ETH: `tx = {"to": recipient, "value": hex wei, "data": "0x"}`.
  - ERC-20: `tx = {"to": token address, "value": "0x0", "data": transfer(to, raw)}`.
  - `summary`: `"Send {human} {SYM} to {to}"`.
  - `display`: `action` (`"send"`), `recipient`, `amount`, `token`, `amount_base_units` (decimal str),
    `token_address` (`None` for ETH).
- Errors:
  - `bad_address`, `bad_symbol`, `unknown_token`.
  - `bad_amount`, `unlimited_rejected`, `too_many_decimals`.
  - `core.abi`/`bad_uint` for an ERC-20 amount above `2**256-1`. An ETH amount has no upper bound: `"1e100"`
    ETH builds `value = hex(10**118)`.

#### `swap(from, to, amount, slippage?)`
- Class `sign`.
- `from` and `to` accept `currency`, `output:doc_search:currency`. `amount` accepts `amount`, `output:math`,
  `output:websearch:amount`, `output:doc_search:amount`. `slippage` accepts `number` and is optional.
- Reads `ctx.account`, `ctx.tokens`, `ctx.chain_id`, `ctx.rpc`, `ctx.spenders["uniswap_v2_router"]` (exact
  key), `ctx.policy.slippage_default_bps`, `ctx.policy.slippage_max_bps`, `ctx.config["deadline_ts"]`
  (default `SWAP_DEADLINE_SECONDS = 600`, 10 minutes).
- The recipient is `ctx.account` (`missing_context` if unset).
- `build_swap` steps, in order:
  1. Check the recipient address.
  2. Resolve both tokens.
  3. Compute `amount_in` in base units.
  4. Find the router (`router_address`, checked as an address).
  5. Build the path: `[a, b]` when either side is ETH or either address is WETH, otherwise `[a, WETH, b]`.
     ETH is replaced by WETH in the path. Same address on both sides (compared lower-case) is
     `unsupported_pair`.
  6. Require `rpc`.
  7. Quote with `getAmountsOut` (one `eth_call`).
  8. Resolve slippage.
  9. `min_out = quote * (10000 - bps) // 10000`; a zero result is `bad_quote`.
  10. Get the deadline.
  11. Build the calldata. The selector depends on direction: `swapExactETHForTokens`,
      `swapExactTokensForETH` or `swapExactTokensForTokens`.
- Slippage:
  - Left out: `policy.slippage_default_bps`, source `"settings"`.
  - Given: a percent; bps = percent times 100 with `Decimal`. It must be an `int`, `float`, `str` or `Decimal`
    (not `bool`, not `None`), finite, > 0, and give a whole number of bps (at most 2 decimal places of
    percent).
  - Values above `policy.slippage_max_bps` are clamped (`slippage_clamped=True`). `ctx.config` is not read
    for slippage.
- Output:
  - `value = {"from", "to", "amount_in", "min_amount_out", "recipient"}` (amounts are human strings).
  - `tx = {"to": router, "value": hex wei | "0x0", "data"}`.
  - `summary`: `"Swap {in} {FROM} for at least {min_out} {TO} on Uniswap V2"`, then `", sent to {recipient}"`
    when the recipient is not `ctx.account` (case-insensitive), then a slippage note:
    - settings: `" (max slippage {pct}% [{bps} bps] from settings)"`;
    - prompt: `" (max slippage {pct}% [{bps} bps] from prompt)"`;
    - clamped: `" (max slippage {pct}% [{bps} bps] from prompt, reduced from requested {pct}% [{bps} bps])"`.
    Percent values use `format_amount`, so 50 bps is `0.5%`.
  - `display`: `action` (the tool name), `from_token`, `to_token`, `amount_in`, `min_amount_out`,
    `quoted_amount_out` (human strings), `recipient`, `router`, `slippage_bps`, `slippage_used_bps`,
    `slippage_source`, `slippage_clamped`, `deadline`, and `slippage_requested_bps` when one was given.
  - `meta`: `router`, `path`, `quoted_out` (base units, `str`), `slippage_bps`, `slippage_used_bps`,
    `slippage_source`, `slippage_clamped`, `deadline`, optional `slippage_requested_bps`, and, when `from`
    is an ERC-20, `needs_allowance = {"token", "token_address", "spender": router, "amount": base units
    str}`.
- Errors:
  - `missing_context`: no `account`, or no `rpc`.
  - `bad_address`, `bad_symbol`, `unknown_token`.
  - The `base_amount` codes.
  - `unsupported_pair`: same token, or ETH with WETH.
  - `bad_quote`: the router returned the wrong number of amounts, a zero quote, or a zero minimum.
  - `quote_failed`: any `ModuleError` from `rpc` or `dec_uint` other than the tool's own.
  - `bad_slippage`. It is raised after the quote, so one `eth_call` has already been made.
  - Raw `ValueError` for non-hex RPC data, and `decimal.Overflow` for a huge slippage exponent
    (`"1E+999999"`).

#### `swap_and_send(from, to, amount, to_address, slippage?)`
- Same as `swap`, with one more argument. `to_address` accepts `crypto_address`, `output:check_registry`,
  `output:ens_resolve`, `output:websearch:address`, `output:doc_search:address`.
- The recipient is `to_address`. `ctx.account` must still be set (`missing_context`).
- Same output keys and errors as `swap`. `display["action"]` is `"swap_and_send"`.

#### `approve(token, spender, amount)`
- Class `sign`.
- `spender` accepts `string`, `crypto_address`, or `output:ens_resolve`.
- `amount` accepts `amount`, `output:math`, `output:websearch:amount`, `output:doc_search:amount`.
- Reads `ctx.tokens`, `ctx.chain_id`, `ctx.spenders` (and `ctx.account`, `ctx.rpc` when `token.approve_zero_first`
  and `amount > 0`). When `token.approve_zero_first` is `True`, `amount > 0`, and current ERC-20 allowance `!= 0`,
  `ToolResult.reset_sign_request` carries the `approve(spender, 0)` pre-step (`display["action"] = "revoke_allowance"`).
- Errors:
  - `missing_context` (when `approve_zero_first` needs `account`/`rpc`), `allowance_failed` (RPC error),
  - `bad_symbol`, `unknown_token`, `bad_address`, `bad_spender`, `unknown_spender`,
  - `native_not_approvable`, `unlimited_rejected`, `bad_amount`, `too_many_decimals`.

#### `permit(token, spender, amount)`
- Class `sign`. Same accepted kinds as `approve` (`spender` accepts `string`, `crypto_address`, or `output:ens_resolve`; `run`
  passes `allow_raw=True`, with static/policy checks enforcing trusted `user`/`paste`/`address_book` origins).
- Reads `ctx.tokens`, `ctx.chain_id`, `ctx.account`, `ctx.spenders`, `ctx.rpc`, `ctx.config["deadline_ts"]`
  (default 30 minutes via `PERMIT_DEADLINE_SECONDS = 1800`).
- Checks run in order: token and permit support, account, spender, amount, rpc, nonce.
- The nonce comes from `eth_call nonces(owner)` when the request is built.
- Output:
  - `typed_data`:
    - `domain = {"name": permit_name, "version": permit_version, "chainId": ctx.chain_id,
      "verifyingContract"}`.
    - `types = {"EIP712Domain", "Permit"}`, `primaryType = "Permit"`.
    - `message = {"owner", "spender", "value", "nonce", "deadline"}`. The numbers are decimal strings.
  - `summary`: `"Sign a permit letting {label} ({spender}) spend up to {human} {SYM}"`.
  - `display`: `action`, `token`, `token_address`, `owner`, `spender`, `spender_label`, `amount`,
    `deadline` (int).
  - `value = {"token", "spender", "amount", "deadline"}`.
- Errors:
  - `permit_unsupported`: ETH, or a token without `supports_permit`. Today only USDC supports it.
  - `missing_context`: no account, or no rpc.
  - `bad_address`.
  - The spender and amount codes, as for `approve`.
  - `nonce_failed`: a `ModuleError` from the RPC or `dec_uint`. A non-hex nonce word raises a raw
    `ValueError`.

#### `allowance(token, owner, spender)`
- Class `read`, `output_trusted=False`.
- `token` accepts `currency`. `owner` accepts `string` (`'me'` only), `crypto_address`,
  `output:check_registry`, `output:ens_resolve`. `spender` accepts `string` (table name or `'me'`),
  `crypto_address`, `output:check_registry`, `output:ens_resolve`.
- Reads ERC-20 `allowance(owner, spender)` at `latest`. Rejects ETH with `native_not_approvable`.
- Output: `value` is `Decimal` in human units. `origins={"chain"}`, `trusted=False`.
  `meta = {"owner", "spender", "spender_label", "token", "unlimited"}` (`unlimited=True` when raw `>= 2**255`,
  exact value still returned).
- Errors: `missing_context`, `bad_symbol`, `unknown_token`, `native_not_approvable`, `bad_address`,
  `bad_spender`, `unknown_spender`, `allowance_failed`.

#### `transferfrom(token, from, to, amount)`
- Class `sign`.
- `token` accepts `currency`. `from` accepts `crypto_address`, `output:check_registry`. `to` accepts
  `string` (`'me'` only), `crypto_address`, `output:check_registry`, `output:ens_resolve`. `amount` accepts
  `amount`, `output:math`, `output:allowance`.
- Rejects ETH (`native_not_approvable`), `from == ctx.account` (`bad_arguments`), and amounts `>= 2**255`
  (`unlimited_rejected`). Before building, reads `allowance(from, ctx.account)` and raises
  `insufficient_allowance` (`details={"allowance": human_str}`) if below `amount`.
- Output:
  - `value = {"token", "from", "to", "amount"}`.
  - `tx = {"to": token address, "value": "0x0", "data": transferFrom(from, to, raw)}`.
  - `summary`: `"Pull {human} {SYM} from {from} to {to}"`.
  - `display`: `action` (`"transferfrom"`), `token`, `token_address`, `from`, `to`, `amount`,
    `amount_base_units`.
- Errors: `missing_context`, `bad_arguments`, `bad_symbol`, `unknown_token`, `native_not_approvable`,
  `bad_address`, `bad_amount`, `unlimited_rejected`, `too_many_decimals`, `allowance_failed`,
  `insufficient_allowance`.

#### `revoke_allowance(token, spender)`
- Class `sign`.
- `token` accepts `currency`. `spender` accepts `string` (table name) or `crypto_address` (`allow_raw=True`).
- Does not use `exact_approval_amount`. Builds `approve(spender, 0)` (rejecting ETH with
  `native_not_approvable`).
- Output:
  - `value = {"token", "spender", "amount": "0"}`.
  - `tx = {"to": token address, "value": "0x0", "data": approve(spender, 0)}`.
  - `summary`: `"Revoke {label} ({spender}) allowance for {SYM}"`.
  - `display`: `action` (`"revoke_allowance"`), `token`, `token_address`, `spender`, `spender_label`,
    `amount` (`"0"`), `amount_base_units` (`"0"`).
- Errors: `bad_symbol`, `unknown_token`, `native_not_approvable`, `bad_address`, `bad_spender`,
  `unknown_spender`.

#### `approve_permit2(token, amount)`
- Class `sign`.
- `token` accepts `currency`. `amount` accepts `amount`, `output:math`.
- Uses `exact_approval_amount` (never unlimited, rejects ETH with `native_not_approvable`). When `token.approve_zero_first` is `True` and `amount > 0`, checks ERC-20 `allowance(account, PERMIT2)` and sets `ToolResult.reset_sign_request` (`approve(PERMIT2, 0)`) when non-zero.
- Output:
  - `value = {"token", "spender": PERMIT2, "amount"}`.
  - `tx = {"to": token address, "value": "0x0", "data": approve(PERMIT2, raw)}`.
  - `summary`: `"Allow permit2 ({PERMIT2}) to spend up to {human} {SYM}"`.
  - `display`: `action` (`"approve_permit2"`), `token`, `token_address`, `spender` (`PERMIT2`),
    `spender_label` (`"permit2"`), `amount`, `amount_base_units`.
- Errors: `missing_context`, `allowance_failed` (when `approve_zero_first` is `True`), `bad_symbol`, `unknown_token`, `native_not_approvable`, `bad_amount`, `unlimited_rejected`, `too_many_decimals`.

#### `sign_permit2_permit(token, spender, amount)`
- Class `sign`.
- `token` accepts `currency`. `spender` accepts `string` (table name), `crypto_address`, or `output:ens_resolve` (`run` calls
  `resolve_spender(..., allow_raw=True)`, with static/policy checks enforcing trusted `user`/`paste`/`address_book`
  origins). `amount` accepts `amount`, `output:math`.
- Rejects ETH (`native_not_approvable`) and amounts `>= 2**160 - 1` (`unlimited_rejected`). Reads Permit2
  `allowance(owner, token, spender)` for `nonce` (`nonce_failed` on error). `expiration` and
  `sigDeadline` are both `base.deadline(ctx)` (30 min default or `ctx.config["deadline_ts"]`).
- Output:
  - `typed_data`: `domain = {"name": "Permit2", "chainId": ctx.chain_id, "verifyingContract": PERMIT2}` (no
    `version`), `types = {"EIP712Domain", "PermitDetails", "PermitSingle"}`, `primaryType = "PermitSingle"`,
    `message = {"details": {"token", "amount", "expiration", "nonce"}, "spender", "sigDeadline"}` (numeric
    fields as decimal strings).
  - `summary`: `"Sign a Permit2 permit letting {label} ({spender}) spend up to {human} {SYM}"`.
  - `display`: `action` (`"sign_permit2_permit"`), `token`, `token_address`, `owner`, `spender`,
    `spender_label`, `amount`, `expiration` (int), `nonce` (int).
  - `value = {"token", "spender", "amount", "expiration"}`.
- Errors: `missing_context`, `bad_symbol`, `unknown_token`, `native_not_approvable`, `bad_address`,
  `bad_spender`, `unknown_spender`, `bad_amount`, `unlimited_rejected`,
  `too_many_decimals`, `nonce_failed`.

#### `set_permit2_allowance(token, spender, amount)`
- Class `sign`. The owner records a Permit2 allowance on chain without a signature.
- `token` accepts `currency`. `spender` accepts `string` (table name), `crypto_address`, or `output:ens_resolve`
  (`resolve_spender(..., allow_raw=True)`; static/policy checks enforce trusted `user`/`paste`/`address_book`
  origins, as for `approve`). `amount` accepts `amount`, `output:math`.
- Rejects ETH (`native_not_approvable`), the connected account as spender (`bad_arguments`) and amounts
  `>= 2**160 - 1` (`unlimited_rejected`). `expiration` is `base.deadline(ctx)` (30 min default). Reads the owner's
  ERC-20 allowance to Permit2 for the card only (no refusal).
- Output: `tx = {"to": PERMIT2, "value": "0x0", "data": approve(address,address,uint160,uint48)}` (selector
  `0x87517c45`: token, spender, amount, expiration). `display`: `action`, `token`, `token_address`, `spender`,
  `spender_label`, `amount`, `amount_base_units`, `expiration`, `permit2`, `erc20_allowance_to_permit2`.
- Policy (`_verify_set_permit2_allowance`) decodes the calldata and checks `tx.to == PERMIT2`, token, spender,
  amount, and the expiration window (`max_permit_deadline_seconds`).

#### `permit2_transferfrom(token, from, to, amount)`
- Class `sign`. The connected account is the spender.
- `token` accepts `currency`. `from` accepts `crypto_address`, `output:check_registry` (trusted origins only).
  `to` accepts `'me'`, `crypto_address`, `output:check_registry`, `output:ens_resolve`. `amount` accepts
  `amount`, `output:math`, `output:get_permit2_allowance`.
- Before building, reads Permit2 `allowance(from, token, account)` and the owner's ERC-20 allowance to Permit2.
  Errors: `insufficient_allowance` (`details.via` = `"permit2"` or `"erc20_to_permit2"`),
  `permit2_allowance_expired`, `bad_arguments` (from is the account, or from == to), `native_not_approvable`,
  `unlimited_rejected` (`>= 2**160 - 1`).
- Output: `tx = {"to": PERMIT2, "value": "0x0", "data": transferFrom(address,address,uint160,address)}`
  (selector `0x36c78516`: from, to, amount, token). Policy (`_verify_permit2_transferfrom`) decodes and checks
  every field; a transfer to the connected account is charged 0 against caps, like `transferfrom`.
- A signed Permit2 permit (`sign_permit2_permit`) is not submitted by the app; the spender can use it only
  after submitting it to `Permit2.permit` outside the app. `set_permit2_allowance` is the in-app route.

#### `get_permit2_allowance(token, owner, spender)`
- Class `read`, `output_trusted=False`.
- `token` accepts `currency`. `owner` accepts `string` (`'me'` only), `crypto_address`,
  `output:check_registry`. `spender` accepts `string` (table name) or `crypto_address`.
- Reads Permit2 `allowance(owner, token, spender)` at `latest`. Rejects ETH (`native_not_approvable`).
- Output: `value` is the stored `Decimal` amount in human units (not zeroed when expired). `origins={"chain"}`,
  `trusted=False`. `meta = {"expiration": int, "expired": bool, "nonce": int, "owner", "spender",
  "spender_label"}` (`expired` compares `expiration` with `int(ctx.config["now_ts"])` when `now_ts` is
  supplied, including zero, and otherwise with `int(time.time())`).
- Errors: `missing_context`, `bad_symbol`, `unknown_token`, `native_not_approvable`, `bad_address`,
  `bad_spender`, `unknown_spender`, `allowance_failed`.

#### `get_permit2_expiry_time(token, owner, spender, display)`
- Class `read`, `output_trusted=False`.
- `token` accepts `currency`. `owner` accepts `string` (`'me'` only), `crypto_address`,
  `output:check_registry`. `spender` accepts `string` (table name) or `crypto_address`.
- Reads Permit2 `allowance(owner, token, spender)` at `latest`. Rejects ETH (`native_not_approvable`).
- `display` (required, accepts `string`) is exactly `'no'` or `'yes'`; anything else is `bad_display`.
- Let `left = expiration - now_ts` (whole seconds, signed; `now_ts` is `ctx.config["now_ts"]` or the wall clock).
  Zero or negative means expired. An allowance never set (expiration 0) gives a large negative number; it is
  not clamped.
- Output with `display='no'`: `value` is the `int` `left` (output kind `output:get_permit2_expiry_time`, for
  `math`, conditions and `ask_user` questions). With `display='yes'`: `value` is the string
  `<:days_until:LEFT>` built by `core.markers.build_marker` (output kind
  `output:get_permit2_expiry_time:display`, accepted only inside an `ask_user` question and as a final output).
  If `left` has more than 15 digits (for example under an extreme `now_ts` override; any `uint48` expiry fits under normal clocks) the marker cannot be built and the tool raises `expiry_out_of_range`.
  `origins={"chain"}`, `trusted=False`. `meta = {"expiration": int, "expired": bool, "seconds_left": int
  (signed, equal to `left`), "nonce": int, "owner", "spender", "spender_label"}` (`expired` is `left <= 0`).
- Errors: `missing_context`, `bad_symbol`, `unknown_token`, `native_not_approvable`, `bad_address`,
  `bad_spender`, `unknown_spender`, `allowance_failed`, `bad_display`, `expiry_out_of_range`.

#### `get_bal(token)`
- Class `read`, `output_trusted=False`. `token` accepts `currency`, `output:doc_search:currency`.
- Reads `ctx.rpc`, `ctx.account`, `ctx.tokens`, `ctx.chain_id`.
- ETH uses `eth_getBalance`. An ERC-20 uses `balanceOf(account)`.
- Output: `value` is a `Decimal` in human units from `from_base_units` (exact, but `str()` can give `1E-7`).
  `origins={"chain"}`, `meta={"raw", "symbol", "account"}`.
- Errors:
  - `missing_context`: rpc is checked before account.
  - `bad_rpc_result`: `eth_getBalance` did not return a `0x` string.
  - Errors not wrapped in `tool.get_bal`: `core.abi`/`bad_address` (account), `core.tokens`/`unknown_token`
    and `bad_symbol`, `core.abi`/`bad_return`, and a raw `ValueError` for non-hex data.

#### `get_exchange_Rate(base, quote)`
- Class `read`, `output_trusted=False`. `base` and `quote` accept `currency`, `output:doc_search:currency`.
- Reads `ctx.rpc`, `ctx.tokens`, `ctx.chain_id`, `ctx.spenders["uniswap_v2_router"]` (exact key, not
  checked as an address).
- Quotes `10**base.decimals` through `getAmountsOut`.
- Output: `value` is a `Decimal`, the amount of `quote` per 1 `base`. `origins={"chain"}`,
  `meta={"path", "source"}`. When both resolve to the same address (ETH with WETH, or the same token), it
  returns `Decimal(1)` with `meta={"path": [a]}` and no RPC call, but `rpc` must still be set.
- Errors:
  - `missing_context`.
  - `bad_rpc_result`: the amount count does not match the path.
  - `no_liquidity`: the quote is 0.
  - Not wrapped: `core.tokens`/`unknown_token`, `core.abi`/`bad_return`, `core.rpc` errors, and a raw
    `ValueError` for non-hex data.

#### `check_registry(name)`
- Class `read`, `output_trusted=True`. `name` accepts `name`.
- Reads `ctx.address_book`. Keys and the lookup name are trimmed and lower-cased. Keys that differ only in
  case or spaces collapse into one, and the last one wins.
- Output: `value` is the stored address (case kept). `trusted=True`, `origins={"address_book"}`,
  `meta={"name"}`.
- Errors:
  - `bad_name`: not a string, or blank.
  - `not_in_address_book`.
  - `core.abi`/`bad_address`: the stored entry is not an address.

#### `ens_resolve(ens)`
- Class `read`, `output_trusted=False`. `ens` accepts `ens`.
- Reads `ctx.rpc`, and `ctx.config["ens_registry"]` (default `ENS_REGISTRY` =
  `0x00000000000C2E074eC69A0dFb2997BA6C7d2e1e`, not checked).
- The name is trimmed and lower-cased. It needs at least two labels, each matching `[a-z0-9-]+`, so it is
  ASCII only.
- It computes the EIP-137 namehash, then calls `resolver(bytes32)` on the registry and `addr(bytes32)` on the
  resolver.
- Output: `value` is `"0x"` + 40 lower-case hex characters. `origins={"ens"}`, `meta={"ens", "resolver"}`.
- Errors:
  - `missing_context`.
  - `bad_ens`.
  - `no_resolver`: the resolver word is short or zero.
  - `no_address`.
  - Not wrapped: `core.rpc` errors, and a raw `ValueError` for non-hex data.
- `keccak256` imports `Crypto.Hash.keccak` (pycryptodome) when it is called.

#### `doc_search(source, type, description)`
- Class `read`, `output_trusted=False`. `source` accepts `doc`. `type` accepts `string`.
  `description` accepts `string`. All three are required.
- `VALID_TYPES`: `address`, `amount`, `currency`, `yes_no`, `text` (`amount_sum` deleted in FIX7A).
- Reads `ctx.attachments[source]`, `ctx.extract` and `ctx.tokens`. Makes no network call and never passes
  any other attachment to `ctx.extract`.
- `source` must match `^<doc_[1-9][0-9]*>$` and exist in `ctx.attachments` (`unknown_attachment`).
- `description` must be a non-empty plain-word string of at most 80 characters after stripping (`bad_description`,
  `description_too_long`) and must not contain a `0x`+40-hex address (`wallet_data_in_question`).
- Strips delimiter tags (`strip_tags`) to a fixed point, calls `ctx.extract(cleaned, type, desc)`, rejects
  `"not_found"` (any case, surrounding whitespace ignored), and validates via
  `validate_yes_no_with_quote` (for `yes_no`, requiring `answer: yes|no` + verbatim `quote:` of `10..300`
  characters, else `no_evidence`) or `validate_answer(reply, type, cleaned, ctx.tokens)`.
- Output:
  - `origins={"doc"}`. `trusted=False`.
  - `meta={"source", "type", "description", "source_name"}` (plus `"quote"` when `type == "yes_no"`).
- Errors (module `tool.doc_search`): `bad_arguments`, `bad_type`, `bad_description`, `description_too_long`,
  `wallet_data_in_question`, `unknown_attachment`, `empty_attachment`, `missing_context`,
  `bad_backend_result`, `no_evidence`, and `not_in_source` (`details={"type", "reason"}`, never containing
  attachment text or raw extractor output).

#### `websearch(source, type, description?)`
- Class `read`, `output_trusted=False`. `source` accepts `url` or `string`. `type` accepts `string`.
  `description` accepts `string` and is optional.
- Reads `ctx.fetch_url`, `ctx.search` and `ctx.extract`. It does not read `ctx.web_search`.
- `type` set is unchanged (`address`, `amount`, `yes_no`, `text`).
- When `description` is given, it is checked with the same rules as `doc_search` (`bad_description`,
  `description_too_long`, `wallet_data_in_question`), passed as `question` to `ctx.extract` for both URL
  fetches and searches, and stored in `meta["description"]`. When absent, URL fetches pass `""`, searches
  pass `source`, and `meta` has no `description`.
- Output: the bare validated value. `origins={"web"}`, `meta={"source", "type", "kind", ...optional
  "description"}`.
- Errors: `bad_arguments`, `bad_type`, `bad_description`, `description_too_long`, `bad_question`,
  `question_too_long`, `bad_url`, `wallet_data_in_question`, `missing_context`, `bad_backend_result`, and
  `webfetch.validate`/`not_in_page` or `bad_answer`. Base rules are in `docs/modules/webfetch.md`.

## 4. Data that crosses the boundary
- In: `args` is a `dict[str, Any]` keyed by `ArgSpec.name`, holding real values that the executor already
  substituted. Amounts arrive as `str`, `int`, `float` or `Decimal` in human units. Optional arguments are
  left out, not set to `None`.
- Out: `ToolResult`.
  - Sign tools set `sign_request` and leave `origins` empty. The executor computes trust from the inputs
    (`policy/trust.py`).
  - Human amounts in sign-tool `value`, `display` and `summary` are plain decimal strings from
    `format_amount`. Read tools and `math` return unformatted `Decimal` values.
  - Base-unit amounts are decimal strings (`amount_base_units`, `quoted_out`, `needs_allowance.amount`).
  - The `display` keys are a contract with `policy`. `policy/_verify.py` (used by `spend_of` in
    `policy/caps.py` and by `policy/summaries.py`) takes token, amount and recipient from the resolved
    arguments, decodes `tx`/`typed_data`, and compares them with `display` keys (`action`, `token`,
    `token_address`, `amount`, `amount_base_units`, `recipient`, `spender`, `spender_label`, `deadline`,
    `min_amount_out`, `quoted_amount_out`, `slippage_requested_bps`). A difference raises
    `request_mismatch`. Renaming or reformatting a key here can break that check.
  - `meta["needs_allowance"]` is read by `policy/allowance.py`. For a non-native token it must have a valid
    `token_address` that matches the token list, a `spender` and a base-unit `amount`; otherwise
    `policy.allowance`/`bad_allowance_meta`.
  - RPC calls are `rpc.call("eth_call", [{"to", "data"}, "latest"])` and
    `rpc.call("eth_getBalance", [account, "latest"])`.

## 5. Behaviour rules
1. Importing `access_layer.tools` registers `ask_user`, `math`, `send`, `swap`, `swap_and_send`, `approve`,
   `permit`, `allowance`, `transferfrom`, `revoke_allowance`, `approve_permit2`, `sign_permit2_permit`,
   `get_permit2_allowance`, `get_permit2_expiry_time`, `get_bal`, `get_exchange_Rate`, `check_registry`,
   `ens_resolve`, `doc_search` and `websearch`.
2. Each tool raises `bad_arguments` when an argument key is missing or extra. Optional `slippage` may be left
   out.
3. No tool imports another tool, except `swap_and_send`, which imports `build_swap` from `swap`.
4. Sign tools never return a signature. They return `SignRequest` with `kind` `"transaction"` or
   `"typed_data"`.
5. `send(to, "1.5", "USDC")` builds `transfer(to, 1500000)` sent to the USDC contract with `value "0x0"`.
6. `send(to, "0.01", "ETH")` builds `{"to": to, "value": hex(10**16), "data": "0x"}`.
7. `send`, `approve`, `permit`, `swap` and `swap_and_send` reject `max`, `unlimited`, `all`, `inf`,
   `infinite` and `infinity` with `unlimited_rejected`.
8. `approve` and `permit` reject a base-unit amount `>= 2**255` with `unlimited_rejected`, and reject ETH
   with `native_not_approvable` (`approve`) or `permit_unsupported` (`permit`). `str(2**256 - 1)` DAI is
   rejected through the exact integer path.
9. A non-calculated amount with more decimals than the token allows raises `too_many_decimals`, at any length:
   `send(..., "12345678901.1234567890123456789", "DAI")` raises `too_many_decimals`. When the amount came out of
   a `math` node (`CalculatedDecimal`) and has more decimal places than `token.decimals`, `base_amount` rounds it
   down (`ROUND_DOWN`) to `token.decimals` (raising `bad_amount` if it rounds to `0`).
10. No sign tool shows scientific notation: `send(..., "0.0000001", "ETH")` has `display["amount"] ==
    "0.0000001"` and the summary contains `0.0000001 ETH`. `"10.5000"` USDC is shown as `10.5`.
11. `swap` with no `slippage` uses `policy.slippage_default_bps`. A `slippage` above `policy.slippage_max_bps`
    is clamped to the maximum and flagged `slippage_clamped=True`.
12. `swap` with `slippage` of 0, a negative value, NaN, `bool`, `None` or `"0.001"` raises `bad_slippage`.
13. `swap` without `rpc` raises `missing_context` and never builds a zero `amountOutMin`.
14. `swap` from an ERC-20 sets `meta["needs_allowance"]` with the router as spender. `swap` from ETH does not.
15. `swap` sends the output to `ctx.account`. `swap_and_send` sends it to `to_address`.
16. `resolve_spender("Aave")` returns the Aave V3 Pool and label `"aave"`. A `ctx.spenders` entry overrides a
    default with the same lower-cased name.
17. `permit` and `sign_permit2_permit` read the nonce from the chain once per call. `deadline` is
    `config["deadline_ts"]` when set, and otherwise now + 1800 s (30 minutes). `swap` and `swap_and_send`
    keep 600 s (10 minutes).
18. `ask_user` returns `"yes"` for `True`, `"YES "` or `"yes"`, and raises `bad_answer` for `"y"` or `1`.
19. `math("2 + 3")` returns `Decimal(5)`. `math` with `{"left": "yes", "op": "==", "right": "'YES'"}` returns
    `True`. `math` with `/` and a right operand of 0 raises `division_by_zero`.
20. `check_registry("Bob ")` finds the key `"bob"`.
21. `ens_resolve` rejects `"vitalik"` (one label) and non-ASCII names with `bad_ens`.
22. Read tools set `origins`: `get_bal`, `get_exchange_Rate`, `allowance`, `get_permit2_allowance` and
    `get_permit2_expiry_time` use `{"chain"}`, `ens_resolve` `{"ens"}`, `check_registry` `{"address_book"}`,
    `ask_user` `{"user"}`, `websearch` `{"web"}`, and `doc_search` `{"doc"}`.

## 6. Dependencies
- Depends on:
  - `access_layer.core`: contracts, `ModuleError`, `Registry`, `TokenList`, `core.tokens.format_amount`, and
    `core.abi`.
  - `access_layer.webfetch.validate`: `validate_answer` and `strip_tags` (`websearch` and `doc_search`).
  - `pycryptodome` (only `ens_resolve`, imported lazily).
- Used by:
  - `dag/static_checks.py`: `spec.args`, `accepted`, `optional`, `exec_class`.
  - `dag/executor.py`: `TOOLS.get(...).run`.
  - `policy/caps.py`, `policy/summaries.py` and `policy/_verify.py`: `display`, `tx`, `typed_data`.
  - `policy/allowance.py`: `meta["needs_allowance"]`, and it calls `approve`.
  - `policy/trust.py`: `spec.output_trusted`.
  - Tests.

## 7. Configuration it reads
- `ToolContext` fields: `rpc`, `chain_id`, `account`, `tokens`, `address_book`, `spenders`, `ask_user`,
  `fetch_url`, `search`, `extract`, `config`, `policy`. No tool reads `run_id` or `web_search`.
- `ctx.config` keys:
  - `deadline_ts`: `swap`, `swap_and_send`, `permit`, `sign_permit2_permit`.
  - `now_ts`: `get_permit2_allowance`, `get_permit2_expiry_time`.
  - `ens_registry`: `ens_resolve`.
- `ctx.spenders` keys:
  - `uniswap_v2_router` (exact case): `swap`, `swap_and_send`, `get_exchange_Rate`.
  - Any name (lower-cased): `approve`, `permit`, `allowance`, `revoke_allowance`, `sign_permit2_permit`,
    `get_permit2_allowance`, `get_permit2_expiry_time`.
- `PolicyConfig` fields: `slippage_default_bps`, `slippage_max_bps` (both swap tools). Caps, auto-approve
  limits and `enabled_tools` are applied by `policy` and `dag`, not by the tools.

## 8. Known limits and open questions

### Status of the findings in `docs/review/tools.md` (checked against the code, not the fix spec)
Fixed:
- "Human amounts are shown in scientific notation in `summary` and `display`": fixed (FIX1 F7). Every sign
  tool formats with `format_amount`, and the swap slippage percent does too. Tested by
  `tests/test_sign_tools.py::test_f7_sign_tools_never_emit_scientific_notation`. Read-tool and `math` values
  are still unformatted `Decimal`s, but tools do not show them.
- "Long amounts are rounded instead of rejected (through `TokenList.to_base_units`)": fixed (FIX1 F16), with
  `test_f16_no_rounding_in_token_conversions`.

Partly fixed:
- "Tests miss several decided behaviours, and two tests pass for the wrong reason": `test_send_bad_amounts`
  now asserts `code`; `test_approve_unlimited_rejected` with `str(2**256-1)` now goes through the exact
  integer path because nothing rounds; `summary`/`display` are now tested for `send`, `approve`, `permit`,
  `swap` and `swap_and_send`. Still untested: the 10-minute default deadline (every test context sets
  `deadline_ts`), a zero minimum (`bad_quote`), `quote_failed`, a router returning the wrong number of
  amounts, word-by-word calldata for the 3-hop path, `permit` without account or RPC (`nonce_failed` too),
  and clamping with `slippage_max_bps=0`.

Still open (confirmed by running the code):
- "`deadline()` takes an undocumented, unchecked override from `ctx.config["deadline_ts"]`": `"soon"` raises a
  raw `ValueError`; `2**63` is accepted. Waits on `docs/DECISIONS_NEEDED.md` F22.
- "The protocol name `uniswap` approves Permit2, but `swap` spends through the V2 Router": waits on
  `docs/DECISIONS_NEEDED.md` F20.
- "Native ETH `value` has no upper bound, and ERC-20 overflow errors carry the wrong module": `"1e100"` ETH
  still builds a 118-digit `value`; `"1e100"` USDC still raises `core.abi`/`bad_uint`.
- "'Unlimited' is defined as `>= 2**255`, a threshold not written down anywhere": waits on
  `docs/DECISIONS_NEEDED.md` F23.
- "`permit` reads the nonce when the request is built, so two permits in one DAG share a nonce": moved to a
  decision, `docs/DECISIONS_NEEDED.md` G2 (formerly F15).
- "Bad slippage is checked only after the RPC quote, and a huge exponent raises `decimal.Overflow`": both still
  happen.
- "`check_registry` silently merges entries that differ only in case or spacing".
- "Router and registry overrides are inconsistent and partly unchecked": `ctx.spenders={"Uniswap_V2_Router":
  X}` is used by `approve` but ignored by `swap`; `get_exchange_Rate` and `ens_resolve` do not check their
  override addresses. Partly surfaced in `docs/surfaced/WP3.md` #9.4.
- "`get_bal`, `get_exchange_Rate`, `check_registry` and `ens_resolve` let foreign or non-`ModuleError` errors
  escape".
- "`math` always returns `trusted=True`". Related: `docs/surfaced/WP0.md`, "`ToolResult.origins` validation
  and consistency with `ToolResult.trusted`".
- "`ask_user` adds a `bad_question` code that is not in the spec": still not recorded in
  `docs/surfaced/WP3.md`.

### Other limits and open questions
- The `display` key names and formats are checked by `policy/_verify.py` (`request_mismatch`). The executor
  passes `ctx.tokens`, including custom tokens, to policy verification and summaries; direct callers that
  omit the token list use the built-in default. This settles the surfaced G1 request-mismatch issue.
- `format_amount` drops fractional trailing zeros: `docs/surfaced/WP5.md`, "FIX1: `format_amount`
  normalization of fractional trailing zeros".
- Optional `slippage`, explicit `None`, and values `>= 100%`: `docs/surfaced/WP3.md` #1, #3, #4;
  `docs/DECISIONS_NEEDED.md` #9 and #25.
- Slippage `display`/`meta` key names: `docs/surfaced/WP3.md` #5.
- `ask_user` callbacks returning `bool`: `docs/surfaced/WP3.md` #6.
- `get_exchange_Rate` identity pair origin: `docs/surfaced/WP3.md` #7; `docs/DECISIONS_NEEDED.md` #24.
- Helpers moved to `base.py`: `docs/surfaced/WP3.md` #8.
- Raw spenders accepted; mainnet-only `DEFAULT_SPENDERS`; no rounding helper (so `get_bal / 3` usually fails
  with `too_many_decimals`); no gas reserve; permit domain not checked on chain: `docs/surfaced/WP3.md` #9;
  `docs/DECISIONS_NEEDED.md` section E.
- USDT allowance must be reset to zero before a change, and the inserted approval does not do this:
  `docs/DECISIONS_NEEDED.md` #31.
- Addresses need a lower-case `0x` and the checksum is not verified: `docs/DECISIONS_NEEDED.md` #30 and F21.
- `docs/surfaced/WP3.md` #10 ("tests not executed") is out of date: the full suite passes.
- `websearch` limits: `docs/modules/webfetch.md`, section 8.

## 9. How to test it alone
- `tests/test_sign_tools.py` (48 tests): `send`, `approve`, `permit`, `swap`, `swap_and_send`, slippage,
  origins, accepted kinds, no rounding (`test_f16_...`) and no scientific notation (`test_f7_...`). Its fake
  is `make_rpc(quote_out, nonce)`, a `FakeRpc` that answers `getAmountsOut` and `nonces`. Its `ctx()` sets
  `chain_id=1`, a fixed `account` and `config={"deadline_ts": 2_000_000_000}`.
- `tests/test_read_tools.py` (48 tests): the registry, `get_bal`, `get_exchange_Rate`, `check_registry`,
  `ens_resolve` (namehash vectors), `math`, `ask_user`, origins, and an AST scan for tool-to-tool imports and
  the helpers that must live in `base.py` (including `format_amount`). Its fake is `ctx(handler)`, which
  builds a `FakeRpc`.
- `tests/test_allowance_tools.py`: ABI selectors/decoder, `DEFAULT_SPENDERS`, `PERMIT2`, `resolve_spender`,
  deadlines, accepted kinds across sections 3/5/6, `allowance`, `transferfrom`, `revoke_allowance`,
  `approve_permit2`, `sign_permit2_permit`, `get_permit2_allowance`.
- `tests/test_websearch.py`: `websearch`.
- Run: `.venv/Scripts/python.exe -m pytest -q tests/test_sign_tools.py tests/test_read_tools.py tests/test_allowance_tools.py` from `code/`.
- No network, chain or wallet is needed. Pass callables for `ask_user`, `fetch_url`, `search` and `extract`.
