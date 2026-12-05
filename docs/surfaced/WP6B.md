# WP6B Surfaced Issues, Design Questions, and Assumptions

## 1. Unverified contract addresses in `DEFAULT_SPENDERS` and mainnet-only table
- Where: `src/access_layer/tools/base.py:DEFAULT_SPENDERS` / `WP6B_allowance_tools.md` section 2
- Question: `DEFAULT_SPENDERS` hardcodes `uniswap_universal_router` (`0x3fC91A3afd70395Cd496C647d5a6CC9D4B2b7FAD`), `permit2` (`0x000000000022D473030F116dDEE9F6B43aC78BA3`), `aave` (`0x87870Bca3F3fD6335C3F4ce8392D69350B4fA4E2`), and `uniswap_v2_router` (`0x7a250d5630B4cF539739dF2C5dAcb4c659F2488D`) without live on-chain verification (no network/RPC access in this task), and regardless of `ctx.chain_id`. Uniswap has also deployed multiple Universal Router versions on mainnet (v1.0, v1.1, v1.2, v2), and non-mainnet chains (other than Anvil fork 31337 and Permit2's deterministic CREATE2 deployment) use different router/pool addresses.
- What I did for now: Used the exact addresses specified in `WP6B_allowance_tools.md` section 2, keeping `ctx.spenders` overrides active in `resolve_spender`.
- Options: (a) Verify all four addresses against live mainnet/Anvil fork bytecode before release; (b) Make `DEFAULT_SPENDERS` chain-id-aware or warn/fail when `ctx.chain_id` is not in `(1, 31337)` without a `ctx.spenders` override.
- Risk if left as is: On testnets or L2s without `ctx.spenders` overrides, `approve`, `permit`, `sign_permit2_permit`, and allowance reads target mainnet addresses (wrong or empty contracts).

## 2. Non-standard ERC-20 `approve` / `transferFrom` return behaviour and USDT reset-to-zero rule
- Where: `src/access_layer/tools/approve.py`, `approve_permit2.py`, `transferfrom.py`, `src/access_layer/core/tokens.py` (`USDT`), `WP6B_allowance_tools.md` section 7
- Question: `USDT` (`0xdAC17F958D2ee523a2206206994597C13D831ec7`, in `default_token_list()`) does not return a `bool` from `approve` or `transferFrom`, and reverts on `approve(spender, amount)` when `current_allowance > 0` and `amount > 0` unless reset to `0` first (`revoke_allowance`). Additionally, `transferfrom` builds the unsigned transaction without simulating `eth_call` to check whether a token's `transferFrom` succeeds or returns a bool.
- What I did for now: Left USDT's reset-to-zero behaviour unchanged per section 7 (`approve` and `approve_permit2` build a single `approve`), added `revoke_allowance` so callers/models can explicitly zero an allowance first, and did not simulate `transferFrom` via `eth_call` (only read `allowance(from, ctx.account)` as specified).
- Options: (a) Require explicit `revoke_allowance` before raising non-zero USDT allowance; (b) Teach `policy/allowance.py` or `approve`/`approve_permit2` to emit a two-step `[0, amount]` sequence when `0 < have < needed` on non-standard tokens like USDT.
- Risk if left as is: An `approve` or `approve_permit2` on USDT when a non-zero allowance already exists will revert on-chain.

## 3. What a browser wallet displays for a Permit2 `PermitSingle` typed-data request
- Where: `src/access_layer/tools/sign_permit2_permit.py` and `web/src/main.ts:handleRequest`
- Question: `web/src/main.ts` passes `typed_data` directly to `@wagmi/core`'s `signTypedData`. For `PermitSingle`, extension wallets (e.g., MetaMask `eth_signTypedData_v4`) display raw EIP-712 fields: `details.token` as a hex address (not symbol), `details.amount` in raw base units (e.g., `"15250000"` rather than `"15.25 USDC"`), `details.expiration` and `sigDeadline` as raw Unix epoch seconds, `details.nonce`, and `spender` as a raw hex address.
- What I did for now: Built `typed_data` with the exact `PermitSingle` schema from the spec, put human-readable fields (`token`, `amount`, `spender_label`, `expiration`) in `SignRequest.display` and `summary`, and kept numeric values in `typed_data.message` as decimal strings matching `permit.py`.
- Options: Ensure `policy/summaries.py` renders a clear summary card in the bridge UI before handing off to the wallet, and consider formatting `expiration` as ISO-8601/relative time in the bridge UI summary.
- Risk if left as is: Users reviewing only the browser wallet popup see raw base units, timestamps, and hex addresses instead of human-readable amounts and protocol names.

## 4. `sign_permit2_permit` `allow_raw=True` in Section 3 vs `dag/static_checks.py` and `policy/allowance.py`
- Where: `src/access_layer/tools/sign_permit2_permit.py:SignPermit2PermitTool.run`, `src/access_layer/dag/static_checks.py` line 273, `WP6B_allowance_tools.md` section 3
- Question: Section 3 states that `approve`, `permit`, and `sign_permit2_permit` accept only `string` for `spender`, and that "Their `run` still calls `resolve_spender` with `allow_raw=True`, because the executor's own inserted approval before a swap passes the router address directly (see `policy/allowance.py`)". However: (1) `policy/allowance.py` only inserts `approve`, never `sign_permit2_permit`; and (2) `dag/static_checks.py` line 273 only checks `pc.tool in ("approve", "permit")` against `known_spenders`, NOT `sign_permit2_permit`. If a model wrote `sign_permit2_permit(<currency_1>, '0x...', <amount_1>)`, `static_checks.py` would accept the quoted string as kind `"string"`, and `allow_raw=True` would allow a raw spender at runtime.
- What I did for now: Implemented the conservative fail-closed behaviour in `sign_permit2_permit.py` (`resolve_spender(..., allow_raw=False)`), while keeping `allow_raw=True` in `approve.py` and `permit.py` (which `dag/static_checks.py` line 273 already guards and `dag/executor.py` relies on for `approve`). Left `dag/static_checks.py` untouched per Rule 5.
- Options: (a) Add `"sign_permit2_permit"` to `dag/static_checks.py` line 273 and keep `allow_raw=False` in `sign_permit2_permit.py` unless auto-inserted Permit2 permits are added later; (b) Change `sign_permit2_permit.py` to `allow_raw=True` once `dag/static_checks.py` blocks raw quoted strings for it.
- Risk if left as is: If `sign_permit2_permit` is ever auto-inserted by the executor with a raw address, `allow_raw=False` will reject it (`raw_spender_rejected`); meanwhile, until `dag/static_checks.py` is updated, static checks allow unknown protocol strings on `sign_permit2_permit` (caught at runtime by `unknown_spender`).

## 5. `policy/_verify.py`, `policy/caps.py`, and `policy/summaries.py` do not support the 4 new sign tools
- Where: `src/access_layer/policy/_verify.py:verify_and_extract`, `src/access_layer/policy/summaries.py:_REQUIRED_ARGS`, `src/access_layer/policy/caps.py` (outside WP6B owned files)
- Question: `dag/executor.py` invokes `spend_of()` and `summarize()` on every tool with `exec_class == "sign"`. Currently `policy/_verify.py` and `policy/summaries.py` only handle `send`, `swap`, `swap_and_send`, `approve`, and `permit`. Executing `transferfrom`, `revoke_allowance`, `approve_permit2`, or `sign_permit2_permit` through `run_dag()` will fail with `unknown_sign_tool` / `no_template`. In addition, `CapLedger` and `_verify.parse_amount` require `amount > 0`, which rejects `revoke_allowance` (`amount == "0"`).
- What I did for now: Implemented the 4 new sign tools with complete `tx`/`typed_data` and `display` dicts per WP6B; left `src/access_layer/policy/` untouched per Rule 5.
- Options: Add verification and summary templates for `transferfrom`, `revoke_allowance`, `approve_permit2`, and `sign_permit2_permit` in `policy/_verify.py` and `policy/summaries.py` (and exempt or handle zero-amount revocations in `policy/caps.py` / `dag/executor.py`).
- Risk if left as is: The 4 new sign tools work standalone via `TOOLS.get(...).run(...)`, but fail inside `dag.executor.run_dag()`.

## 6. `dag/static_checks.py` gaps for `output:doc_search:*` and `'me'`-only `string` arguments
- Where: `src/access_layer/dag/static_checks.py` lines 33, 186-193, 270-276 (outside WP6B owned files)
- Question: `dag/static_checks.py` `kind_of()` only extracts subtypes for `websearch` (not `doc_search`), and `YES_NO_OUTPUT_KINDS` does not yet include `"output:doc_search:yes_no"`. Also, `allowance.owner`, `transferfrom.to`, and `get_permit2_allowance.owner` declare `"string"` in `accepted` to permit `'me'`, and `static_checks.py` does not currently reject other quoted strings (e.g. `'alice'`) statically, deferring rejection to runtime (`bad_address`).
- What I did for now: Set exact `ArgSpec.accepted` lists per sections 3, 5, and 6; left `src/access_layer/dag/static_checks.py` untouched per Rule 5.
- Options: Update `dag/static_checks.py` in the DAG WP for `doc_search` subtypes and optionally enforce `'me'` statically for those three arguments.
- Risk if left as is: DAGs piping `doc_search` outputs into tools/math fail `arg_type` until `static_checks.py` is updated; non-`'me'` quoted strings in `owner`/`to` pass static checks and fail at runtime.

## 7. `resolve_spender` `allow_raw` default, `'me'` trimming, and `0x` prefix handling
- Where: `src/access_layer/tools/base.py:resolve_spender`, `resolve_account_or_address`
- Question: The spec states `resolve_spender` gains keyword `allow_raw: bool` and `allow_me: bool = False` without specifying the default for `allow_raw`, whether `'me'` allows surrounding whitespace, or whether malformed `0x` strings (length != 42) should raise `raw_spender_rejected` when `allow_raw=False`.
- What I did for now: Defaulted `allow_raw: bool = False` (fail-closed), stripped whitespace before checking `.lower() == "me"` (consistent with `resolve_spender` table lookup, `check_registry`, `ask_user`, and `base_amount`), and rejected any `0x`/`0X`-prefixed string with `raw_spender_rejected` when `allow_raw=False` (while preserving `len == 42` -> `address(...)` when `allow_raw=True`).
- Options: (a) Keep current fail-closed defaults and `.strip()`; (b) Require `allow_raw` with no default or disallow leading/trailing spaces on `'me'`.
- Risk if left as is: Low; direct callers omitting `allow_raw` must pass `allow_raw=True` if they intend to accept raw addresses.

## 8. `get_permit2_allowance` expiry boundary (`<=` vs `<`), error codes, and `meta`/`display` field conventions
- Where: `src/access_layer/tools/get_permit2_allowance.py`, `allowance.py`, `transferfrom.py`, `revoke_allowance.py`, `approve_permit2.py`, `sign_permit2_permit.py`, `core/abi.py`
- Question: Several small points were unspecified in `WP6B_allowance_tools.md`:
  1. In `get_permit2_allowance`, whether `expiration == now_ts` counts as `expired=True` (`<=`) or `False` (`<`, matching Solidity Permit2 `block.timestamp > allowed.expiration`), and what error code RPC failure raises.
  2. In `allowance`, whether `meta["unlimited"]` is always included as a `bool` or omitted when `False`, and whether `meta["token"]` is symbol or address.
  3. In `transferfrom`, what error code an RPC failure during the pre-check `allowance(from, ctx.account)` raises, and whether `from == ctx.account` comparison is case-insensitive.
  4. In `approve_permit2` and `sign_permit2_permit`, whether `PERMIT2` is always the constant or overridable via `ctx.spenders["permit2"]`.
  5. In `core/abi.py:dec_permit2_allowance`, whether words exceeding `uint160`/`uint48` bounds or non-hex strings should raise `ModuleError("core.abi", "bad_return", ...)`.
- What I did for now:
  1. Used conservative `expiration <= now_ts` (so uninitialized `expiration == 0` and exact-boundary `expiration == now_ts` are flagged `expired=True`), and raised `allowance_failed` on RPC/return errors.
  2. Always set `meta["unlimited"] = (raw >= 2**255)` (`bool`) and `meta["token"] = token.symbol`.
  3. Raised `allowance_failed` on pre-check RPC errors, compared `from_addr.lower() == account.lower()`, and put `allowance=have_human` (`format_amount` string) in `insufficient_allowance` details.
  4. Used the `PERMIT2` constant directly (deterministic CREATE2 address across chains).
  5. Enforced `<= MAX_UINT160` / `<= MAX_UINT48` and valid `0x` hex in `dec_permit2_allowance`, raising `bad_return` on violations.
- Options: Adjust `<=` to `<` in `get_permit2_allowance.py` if exact Solidity `>` parity at the boundary second is preferred; allow `ctx.spenders.get("permit2", PERMIT2)` if custom local Permit2 deployments are needed on non-fork chains.
- Risk if left as is: At the exact `expiration == now_ts` second, `get_permit2_allowance` conservatively warns `expired=True` 1 second before Permit2 reverts on-chain.

## 9. Existing `tests/pytest/test_dag.py` fixtures outside WP6B owned files
- Where: `tests/pytest/test_dag.py:make_tools` lines 237-249 (outside WP6B owned files)
- Question: `tests/pytest/test_dag.py` constructs `Fake` entries for `approve` and `permit` with `spender` accepted `["crypto_address", "string"]` and delegates to `REAL_TOOLS`. Any test in `tests/pytest/test_dag.py` relying on `approve`/`permit` accepting `crypto_address` in `spec.args` or `"uniswap"` resolving to `PERMIT2` will diverge from the updated `REAL_TOOLS`.
- What I did for now: Left `tests/pytest/test_dag.py` untouched per Rule 5.
- Options: Update `tests/pytest/test_dag.py` in the DAG/integration pass to align `Fake` specs and expectations with WP6B.
- Risk if left as is: Existing or future `test_dag.py` assertions checking `approve`/`permit` accepted kinds or `"uniswap"` spender address may fail.

## 10. Tests not executed (Rule 8: no shell commands)
- Where: `tests/pytest/test_allowance_tools.py`, `tests/pytest/test_sign_tools.py`, `tests/pytest/test_read_tools.py`
- Question: Rule 8 prohibits running shell commands, so `pytest` was not executed in this session.
- What I did for now: Verified all modified and new files by reading and cross-checking imports, ABI selectors, byte offsets, type hints, and assertions against `core/` and existing tests.
- Options: Orchestrator runs `.venv/Scripts/python.exe -m pytest -q tests/pytest/test_allowance_tools.py tests/pytest/test_sign_tools.py tests/pytest/test_read_tools.py` (and the full suite).
- Risk if left as is: Any runtime, import, or cross-WP test issue will only surface when the orchestrator runs pytest.
