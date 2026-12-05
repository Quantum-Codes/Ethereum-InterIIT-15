# WP3 Surfaced Issues and Design Questions

## 1. `dag/static_checks.py` rejects optional `slippage` argument
- Where: `src/access_layer/dag/static_checks.py:check_dag` (line 138) vs `WP3_tools.md` section 3
- Question: `swap` and `swap_and_send` now declare `slippage` as `ArgSpec(optional=True)`, yet `check_dag` still enforces `len(pc.args) != len(spec.args)`. Any DAG calling `swap(USDC, ETH, <amount_1>)` or `swap_and_send(...)` without `slippage` will be rejected with `arg_count`.
- What I did for now: Implemented `ArgSpec(optional=True)` on `swap` and `swap_and_send` and updated `Tool.check_args` in `src/access_layer/tools/base.py` to support optional trailing arguments; left `src/access_layer/dag/static_checks.py` untouched per Rule 5.
- Options: Update `check_dag` in the DAG WP to check `required_count <= len(pc.args) <= len(spec.args)`.
- Risk if left as is: Every DAG using `swap` or `swap_and_send` with default slippage fails static validation.

## 2. `dag/static_checks.py` and `dag/parser.py` vs `output:websearch:*` and `number` kinds
- Where: `src/access_layer/dag/static_checks.py:check_dag` (lines 113-128), `src/access_layer/dag/parser.py`, `WP3_tools.md` sections 3, 4, 6
- Question: `WP3_tools.md` adds `output:websearch:yes_no`, `output:websearch:amount`, `output:websearch:address`, and `number` to tool `ArgSpec.accepted` lists. Currently `check_dag`'s `kind_of()` returns `"output:websearch"` (without subtype) and `parse_call` tokenizes bare numbers as `"literal"` (which `check_dag` rejects outside `math`).
- What I did for now: Updated the tool `spec.args` exactly as specified in `WP3_tools.md` and left `dag/` untouched per Rule 5.
- Options: Update `dag/static_checks.py` (and `tools/websearch.py`) in their WPs so typed websearch outputs resolve properly, and confirm whether `slippage` in DAG calls is always `<number_i>` or also a bare numeric literal.
- Risk if left as is: DAGs passing `websearch` outputs to `math`/`send`/`swap`/`swap_and_send`/`approve`/`permit`, or bare numeric slippage to `swap`, fail static checks.

## 3. Explicit `slippage=None` vs omitted `"slippage"` key
- Where: `src/access_layer/tools/swap.py:_resolve_slippage` and `WP3_tools.md` section 3
- Question: The spec says "Missing: use `ctx.policy.slippage_default_bps`" and "Given: it must be > 0 (`bad_slippage` otherwise)". When a caller passes `{"slippage": None}` in Python, it is ambiguous whether `None` counts as missing or as an invalid given value.
- What I did for now: Fail closed: `"slippage" not in args` uses `ctx.policy.slippage_default_bps`; passing `"slippage": None` raises `ModuleError(tool.module, "bad_slippage", ...)`.
- Options: (a) Keep rejecting explicit `None` as `bad_slippage` (current, conservative). (b) Treat `args.get("slippage") is None` as missing.
- Risk if left as is: Direct Python callers passing `slippage=None` for default will receive `bad_slippage`; DAG execution omits missing optional keys so DAG runs are unaffected.

## 4. Huge `slippage` values (`>= 100%`, i.e. `>= 10000` bps)
- Where: `src/access_layer/tools/swap.py:_resolve_slippage` and `WP3_tools.md` section 3
- Question: If a prompt supplies `slippage >= 100` (meaning >= 100%, e.g. user wrote `50` intending 50 bps / 0.5% or `100` intending 100%), should values `>= 100%` be clamped to `ctx.policy.slippage_max_bps` or rejected with `bad_slippage`?
- What I did for now: Clamped all valid positive percents (with <= 2 decimal places) exceeding `ctx.policy.slippage_max_bps` down to `ctx.policy.slippage_max_bps` and flagged `slippage_clamped: True` (since `PolicyConfig` enforces `slippage_max_bps < 10000`, clamping always yields a valid `< 10000` bps bound).
- Options: (a) Clamp all values above `slippage_max_bps` (current). (b) Reject `slippage >= 100` (or `> 50`) as `bad_slippage` before clamping.
- Risk if left as is: A user who confuses bps with percent (e.g. `50` instead of `0.5`) silently gets clamped to `slippage_max_bps` (e.g. 1%) instead of an explicit error; while strictly safer, it may not match what they meant.

## 5. Exact `display` and `meta` key names for slippage visibility
- Where: `src/access_layer/tools/swap.py:build_swap` and `WP3_tools.md` section 3
- Question: The spec requires `slippage_requested_bps`, `slippage_used_bps`, and `slippage_clamped: true` when clamped, and says `display` and `summary` show the slippage actually used and whether it came from prompt or settings, without specifying exact key names for the source or non-clamped fields.
- What I did for now: Included `slippage_bps` (preserved for backwards compatibility), `slippage_used_bps`, `slippage_source` (`"prompt"` or `"settings"`), and `slippage_clamped` (`bool`) in `display` and `meta`; included `slippage_requested_bps` whenever `slippage` came from `"prompt"` (and omitted it when from `"settings"`).
- Options: (a) Keep current keys. (b) Always include `slippage_requested_bps: None` when from settings, or drop legacy `slippage_bps`.
- Risk if left as is: Frontend or bridge display code expecting different key names (e.g., `slippage_origin` vs `slippage_source`) will need to align with `display`.

## 6. `ToolContext.ask_user` return type annotation vs `bool | str`
- Where: `src/access_layer/core/contracts.py:ToolContext` (line 118) vs `src/access_layer/tools/ask_user.py`
- Question: `ToolContext.ask_user` is typed as `Optional[Callable[[str], str]]`, while `WP3_tools.md` section 2 specifies `ctx.ask_user(question)` may return `bool` or `str`.
- What I did for now: Handled `bool` (`isinstance(answer, bool)` checked before truthiness/int) and `str` (`yes`/`no` case-insensitive after `.strip()`) in `ask_user.py`, rejecting everything else with `ModuleError("tool.ask_user", "bad_answer", ...)`; left `core/contracts.py` untouched per Rule 5.
- Options: Widen `ToolContext.ask_user` in `core/contracts.py` to `Optional[Callable[[str], Union[bool, str]]]`.
- Risk if left as is: Static type checkers may flag `ToolContext(ask_user=...)` callbacks returning `bool`.

## 7. `get_exchange_Rate` identity pair (`base == quote` or `ETH`/`WETH`) origin
- Where: `src/access_layer/tools/get_exchange_rate.py:GetExchangeRateTool.run` (line 30-32)
- Question: When `base` and `quote` resolve to the same wrapped/token address (e.g. `ETH` and `WETH`), `get_exchange_Rate` returns `Decimal(1)` without calling RPC. Should its `origins` still be `{"chain"}`?
- What I did for now: Set `origins={"chain"}` and `trusted=False` on both return paths in `get_exchange_rate.py` to match Section 5 uniformly.
- Options: Keep `origins={"chain"}` on all `get_exchange_Rate` results (current), or leave `origins` empty for the short-circuit `1` path.
- Risk if left as is: Low; `trusted` remains `False` in both cases.

## 8. Shared helpers moved to `base.py` (including `deadline`, `DEFAULT_SPENDERS`, `exact_approval_amount`)
- Where: `src/access_layer/tools/base.py`, `approve.py`, `permit.py`, `swap.py`, `get_exchange_rate.py`
- Question: Besides the four helpers named in Section 1 (`address`, `base_amount`, `resolve_token`, `hex_wei`), `approve.py` previously imported `UNISWAP_V2_ROUTER` from `swap.py`, and `permit.py` previously imported `exact_approval_amount`/`resolve_spender` from `approve.py` and `deadline` from `swap.py`.
- What I did for now: Moved `UNLIMITED_WORDS`, `UNISWAP_V2_ROUTER`, `DEFAULT_SPENDERS`, `resolve_spender`, `exact_approval_amount`, and `deadline` into `tools/base.py` as well so there are zero tool-to-tool imports except `swap_and_send` importing `build_swap` from `swap`.
- Options: Keep them in `base.py` (current); if external code imported `resolve_spender` from `approve` or `address` from `send`, those callers should import from `base`.
- Risk if left as is: Any external test or module outside `tools/` that imported `address` from `access_layer.tools.send` or `resolve_spender` from `access_layer.tools.approve` directly will raise `ImportError`.

## 9. Section 7 items kept unchanged (safety / UX concerns to revisit)
- Where: `src/access_layer/tools/base.py`, `send.py`, `approve.py`, `permit.py`, `get_exchange_rate.py` (`WP3_tools.md` section 7)
- Question: Per Section 7, four behaviours were intentionally not changed:
  1. `approve`/`permit` accept arbitrary raw `0x` spender addresses (risk of phishing/drainer approvals if an address comes from an untrusted source) and `DEFAULT_SPENDERS` hardcodes mainnet addresses regardless of `ctx.chain_id`.
  2. No rounding of amounts: `math` division (`get_bal / 3`) frequently produces repeating decimals that fail `too_many_decimals` when passed to `send`/`swap`/`approve`/`permit`.
  3. No gas reserve logic: sending full ETH balance leaves 0 ETH for gas.
  4. `permit` hardcodes `chainId`/domain fields from `TokenList` without on-chain `DOMAIN_SEPARATOR()`/`version()` checks, uses a 10-minute deadline (which can expire while a user reviews in a browser wallet), and `get_exchange_rate.py` reads `ctx.spenders.get("uniswap_v2_router", ...)` without `check_address`.
- What I did for now: Left all four behaviours unchanged as instructed by Section 7.
- Options: Address these in dedicated policy/UX/safety WPs (e.g. spender allowlisting or origin checks on spenders, explicit floor-rounding helper or precision policy, ETH gas buffer, on-chain EIP-712 domain verification).
- Risk if left as is: Repeating-decimal math outputs fail at sign-tool time; max-ETH sends fail gas payment; raw spenders rely solely on DAG/policy/UI review; non-mainnet chains need explicit `ctx.spenders` overrides.

## 10. Tests not executed (Rule 8: no shell commands)
- Where: `tests/pytest/test_sign_tools.py`, `tests/pytest/test_read_tools.py`
- Question: Rule 8 prohibits running shell commands, so `pytest` was not executed in this session.
- What I did for now: Verified all modified source and test files by reading and cross-checking imports, types, and assertions against `core/` and `dag/`.
- Options: Orchestrator runs `.venv/Scripts/python.exe -m pytest -q`.
- Risk if left as is: Any runtime, import, or cross-WP test issue will only surface when the orchestrator runs the suite.
