# Review: `tools` (`src/access_layer/tools`, except `websearch.py`)

Spec: `docs/specs/WP3_tools.md`, `docs/specs/COMMON.md`. Surfaced: `docs/surfaced/WP3.md`.
Files read: `__init__.py`, `base.py`, `ask_user.py`, `math.py`, `send.py`, `swap.py`, `swap_and_send.py`,
`approve.py`, `permit.py`, `get_bal.py`, `get_exchange_rate.py`, `check_registry.py`, `ens_resolve.py`;
tests `tests/pytest/test_sign_tools.py`, `tests/pytest/test_read_tools.py`. Consumers checked for mismatches:
`dag/executor.py`, `dag/static_checks.py`, `policy/allowance.py`, `policy/caps.py`, `policy/trust.py`.

I checked every piece of calldata and typed data by hand against the Solidity ABI. The selectors, head
offsets (`0x40`, `0x80`, `0xa0`), the dynamic array tail, the recipient and deadline positions, the
`getAmountsOut` return decoding, the EIP-712 `EIP712Domain` field order and the `Permit` field order are all
correct. The findings below are about values and decisions, not about encoding layout.

---

### `deadline()` takes an undocumented, unchecked override from `ctx.config["deadline_ts"]`
- Severity: medium
- Where: `tools/base.py:deadline` (lines 121-123); used by `swap.py:build_swap` and `permit.py:PermitTool.run`
- What happens: Any `ctx.config["deadline_ts"]` value replaces the 10-minute deadline, without checks. `2**63` gives a permit that is valid for ever. A past value gives a swap that always reverts. `"soon"` raises a bare `ValueError`. A permit is an off-chain signature that anyone can submit until it expires, so its deadline is a security property. The override is not recorded in `WP3.md`. Every test sets `deadline_ts`, so the 10-minute default path is never run.
- Spec says: WP3 §3: "Keep: ... 10-minute deadline"; §7: "`permit` stays EIP-2612 with a 10-minute deadline."
- Kind: hidden decision
- Suggested fix: Remove the override, or move it to a test-only clock injected into `ToolContext` (for example a `now: Callable[[], int]`). Always add exactly 600 seconds. Add a test for the default.

### The protocol name `uniswap` approves Permit2, but `swap` spends through the V2 Router
- Severity: medium
- Where: `tools/base.py:DEFAULT_SPENDERS` (lines 27-31), `resolve_spender`; `tools/swap.py:router_address`
- What happens: `approve(USDC, 'uniswap', 100)` builds `approve(0x000000000022D473030F116dDEE9F6B43aC78BA3, ...)` (Permit2). `swap(USDC, ETH, 100)` calls `0x7a25...488D` (the V2 Router) and puts that router in `meta["needs_allowance"]`. The user signs an approval for a contract that this product never uses. The executor then inserts a second approve for the router. Both approvals show up as "uniswap" in the user's mind.
- Spec says: WP3 §7 keeps "spender still accepts a raw address or a table name". The table's contents are not specified, and the Permit2 choice is not surfaced.
- Kind: hidden decision
- Suggested fix: Map `uniswap` to the router that `swap` actually uses, or rename the entry to `permit2`. Record the choice in `WP3.md`.

### Human amounts are shown in scientific notation in `summary` and `display`
- Severity: medium
- Where: `send.py` line 32, `approve.py` line 30, `permit.py` line 55, `swap.py` lines 100-102: `str(ctx.tokens.from_base_units(...))`
- What happens: `from_base_units` divides two Decimals. For 100,000,000,000 wei (0.0000001 ETH), the result's adjusted exponent is below -6, so `str()` gives `1E-7`. The user's approval text says `Send 1E-7 ETH to 0x...`, and `display["amount"]` is `"1E-7"`. Very small amounts are often how address-poisoning and dust tricks present themselves, and that is exactly when the text is hardest to read.
- Spec says: COMMON: token amounts are `Decimal` in human units. The format of the shown text is not specified.
- Kind: bug
- Suggested fix: Format with `format(d, "f")` (and strip trailing zeros) in one shared helper in `base.py`, and use it everywhere an amount is shown.

### Long amounts are rounded instead of rejected (through `TokenList.to_base_units`)
- Severity: low
- Where: `tools/base.py:base_amount` → `core/tokens.py:to_base_units`
- What happens: An amount with more than 28 significant digits is rounded by the Decimal context and accepted, even when it has more decimals than the token allows. Example: `send(..., "12345678901.1234567890123456789", DAI)`. See `docs/review/core.md`.
- Spec says: WP3 §7: "No rounding of amounts: more decimals than the token has stays an error."
- Kind: spec mismatch
- Suggested fix: Fix it in `core/tokens.py`, and add a test in `test_sign_tools.py`.

### Native ETH `value` has no upper bound, and ERC-20 overflow errors carry the wrong module
- Severity: low
- Where: `tools/base.py:hex_wei`, `send.py:SendTool.run`, `swap.py:build_swap` (ETH input)
- What happens: `send(to, "1e100", ETH)` builds `value = hex(10**118)`, which is not a valid uint256. The ERC-20 path raises `ModuleError("core.abi", "bad_uint")` instead of an error from `tool.send`. In practice the cap check stops this first, but the tool itself builds a malformed request.
- Spec says: COMMON rule 3: "`module` names the raiser".
- Kind: bug
- Suggested fix: Check `raw <= MAX_UINT256` in `base_amount` and raise `tool.<name>` `bad_amount`.

### "Unlimited" is defined as `>= 2**255`, a threshold not written down anywhere
- Severity: low
- Where: `tools/base.py:exact_approval_amount` (line 116)
- What happens: `approve(USDC, aave, 10**60)` is accepted as an "exact" approval of 10^60 USDC, which is unlimited in effect. Only the cap check stands in the way. The `2**255` boundary is an implementer's choice that is not surfaced.
- Spec says: WP3 §7 and the tool description say "never unlimited". No threshold is given.
- Kind: hidden decision
- Suggested fix: Surface the threshold. Optionally reject approvals above the token's total supply, or above the per-request cap, inside the tool.

### `permit` reads the nonce when the request is built, so two permits in one DAG share a nonce
- Severity: low
- Where: `tools/permit.py:PermitTool.run` (lines 48-53)
- What happens: A DAG with two `permit(USDC, ...)` nodes builds both with `nonce = N`. Only the first can ever be used. The second fails on-chain after the user has already signed it.
- Spec says: spec is silent.
- Kind: hidden decision
- Suggested fix: Surface it. Either reject a second permit for the same token in one run (in static checks), or track issued nonces per run.

### Bad slippage is checked only after the RPC quote, and a huge exponent raises `decimal.Overflow`
- Severity: low
- Where: `tools/swap.py:build_swap` (line 83 before line 84), `_resolve_slippage` (line 33)
- What happens: `swap(..., slippage="abc")` still sends an `eth_call` before failing. `slippage="1E+999999"` overflows at `pct * 100` and raises `decimal.Overflow`, which is not a `ModuleError`.
- Spec says: COMMON rule 3. WP3 §3 asks for `bad_slippage`.
- Kind: bug
- Suggested fix: Resolve slippage before quoting. Catch `ArithmeticError` (or cap the exponent) and raise `bad_slippage`.

### `check_registry` silently merges entries that differ only in case or spacing
- Severity: low
- Where: `tools/check_registry.py:CheckRegistryTool.run` (line 22)
- What happens: An address book `{"Bob": A, "bob ": B}` becomes `{"bob": B}`. The result for `bob` is B, marked trusted with origin `address_book`, and nobody is told about the clash.
- Spec says: spec is silent.
- Kind: hidden decision
- Suggested fix: Raise `ambiguous_name` when two entries normalise to the same key.

### Router and registry overrides are inconsistent and partly unchecked
- Severity: low
- Where: `tools/swap.py:router_address` (exact key `uniswap_v2_router`); `tools/base.py:resolve_spender` (keys lower-cased); `tools/get_exchange_rate.py` line 36 (no `check_address`); `tools/ens_resolve.py` line 45 (`ctx.config["ens_registry"]`, no check)
- What happens: With `ctx.spenders={"Uniswap_V2_Router": X}`, `approve(...,'uniswap_v2_router',...)` approves X, but `swap` quotes and swaps through the default router. The ENS registry override is an extra configuration key that is neither documented nor surfaced. The router override in `get_exchange_Rate` is surfaced (#9.4).
- Spec says: spec is silent.
- Kind: hidden decision
- Suggested fix: Look keys up case-insensitively in one helper in `base.py`, validate the address, and list every `config` key the tools read.

### `get_bal`, `get_exchange_Rate`, `check_registry` and `ens_resolve` let foreign or non-`ModuleError` errors escape
- Severity: low
- Where: `get_bal.py` lines 20-21, 26, 29; `get_exchange_rate.py` lines 24-26, 39; `check_registry.py` line 26; `ens_resolve.py` lines 47, 51
- What happens: An unknown token raises `core.tokens/unknown_token`, not `tool.get_bal/...`. A bad address-book entry raises `core.abi/bad_address`. Non-hex RPC data (`"0xzz..."`) raises `ValueError` from `int(..., 16)`. The sign tools wrap these errors through `base` helpers, but the read tools do not.
- Spec says: COMMON rule 3.
- Kind: bug
- Suggested fix: Use `resolve_token` and `address` from `base`, and wrap RPC decoding in `try/except (ValueError, ModuleError)`.

### `math` always returns `trusted=True`
- Severity: low
- Where: `tools/math.py:MathTool.run` (line 118)
- What happens: `math(<web amount> * 2)` returns `ToolResult(trusted=True)`. Today the executor ignores `result.trusted` (`policy/trust.py:from_tool_result`), so there is no harm yet. Any consumer that reads `ToolResult.trusted` directly would treat a web-derived amount as trusted.
- Spec says: WP3 §5: "Sign tools and `math` leave it [origins] empty (the executor computes it from the inputs)." COMMON: a tool output is trusted only if every input is trusted.
- Kind: unsafe default
- Suggested fix: Return `trusted=False` (and let the executor compute trust), or remove the field from the tool's result.

### `ask_user` adds a `bad_question` code that is not in the spec
- Severity: low
- Where: `tools/ask_user.py` lines 19-20
- What happens: An empty question raises `bad_question`. This is conservative and fine, but it is not surfaced.
- Spec says: only `bad_answer` is specified.
- Kind: hidden decision
- Suggested fix: Record it in `WP3.md`.

### Tests miss several decided behaviours, and two tests pass for the wrong reason
- Severity: low
- Where: `tests/pytest/test_sign_tools.py`, `tests/pytest/test_read_tools.py`
- What happens:
  - Never tested: the 10-minute default deadline (every context sets `deadline_ts`); refusal of a zero minimum (`bad_quote`); `quote_failed`; a router returning the wrong number of amounts; full word-by-word calldata for the 3-hop `swapExactTokensForTokens` path (only the recipient word is checked); `summary`/`display` for `send`, `approve` and `permit`; `permit` without an account or RPC; the clamped-slippage case where `slippage_max_bps=0`.
  - `test_send_bad_amounts` only asserts `module`, not `code`.
  - `test_approve_unlimited_rejected` with `str(2**256-1)` passes only because `to_base_units` rounds a 78-digit number to 28 digits. It does not exercise the exact-integer path.
- Spec says: COMMON rule 6: "Every behaviour in your spec gets a unit test".
- Kind: missing test
- Suggested fix: Add the cases listed above. Use a `deadline_ts`-free context with a frozen clock for the deadline test.

---

## Checked and found sound
- No private key, no signing, no `eval`/`exec`, no network at import. Sign tools only build `SignRequest`s.
- `send` ERC-20 calldata is `transfer(address,uint256)` with the recipient left-padded and the amount in base units. Native sends are `{"to": recipient, "value": hex wei, "data": "0x"}`.
- `swap` and `swap_and_send`: selector chosen by direction; path `[token, WETH]`, `[WETH, token]` or `[a, WETH, b]`; ETH↔WETH and same-token pairs rejected; recipient is `ctx.account` for `swap` and `to_address` for `swap_and_send`; `min_out = quote * (10000 - bps) // 10000`; zero minimum refused; `needs_allowance` amount is in base units and is converted back to human units by `policy/allowance.py` before `approve` runs (no unit mismatch).
- Slippage: percent converted to bps exactly with `Decimal`; more than two decimals, zero, negative, NaN, bool and `None` all raise `bad_slippage`; a missing value uses `policy.slippage_default_bps`; values above the maximum are clamped, and `display` shows `slippage_requested_bps`, `slippage_used_bps`, `slippage_clamped`, plus "reduced from requested" in `summary`; `ctx.config["slippage_bps"]` is no longer read.
- `approve`: exact amount, ETH rejected, unlimited words rejected; calldata `approve(spender, raw)` sent to the token address.
- `permit`: only tokens with `supports_permit`; domain `{name, version, chainId, verifyingContract}`; message `{owner, spender, value, nonce, deadline}` in EIP-2612 order; `value` is the same base-unit number as `display["amount"]`.
- `ask_user` accepts `True`/`False` and `yes`/`no` in any case with spaces; rejects `1`, `0`, `y`, lists; `origins={"user"}`.
- Origins per tool match WP3 §5. Sign tools and `math` leave origins empty.
- Accepted kinds match WP3 §4 and §6 (`math` lost `output:websearch` and gained `number`, `output:websearch:yes_no` and `output:websearch:amount`).
- The helpers live in `base.py`. The only tool-to-tool import is `swap_and_send → swap.build_swap`, and the AST-scan test enforces this.
- `Tool.check_args` accepts omitted optional trailing arguments, and the executor omits them (it zips the spec args with the given values).
- `ens_resolve` accepts only ASCII names; namehash matches the EIP-137 vectors.

## Not reviewed
- Runtime behaviour: I was not allowed to run the tests.
- Behaviour against a real Uniswap V2 fork (liquidity, fee-on-transfer tokens such as USDT `approve` from non-zero). It needs a chain.
- How the executor and `policy/summaries.py` render the approval text: those are in the other reviewer's packages. I only checked the `display` keys they read.
- `tools/websearch.py`: reviewed in `docs/review/webfetch.md`.
