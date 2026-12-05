# FIX85 Report: named exchange argument on swaps and quotes; optional amount on `get_exchange_Rate`

## What changed and why

Before FIX85:
- A request such as *"Use sushiswap to swap 20 USDC to ETH"* ran on whatever exchange was selected in Settings (e.g. Uniswap), and the planner prompt explicitly instructed the model to drop the exchange name.
- Because the exchange was one per run, comparing quotes across Uniswap and SushiSwap in a single request was impossible.
- `get_exchange_Rate` always quoted a single unit (`10 ** base.decimals`), hiding price impact on larger swaps.

FIX85 adds:
1. **Per-run exchange allow-list (`exchange_choices` / `exchange_labels`)** in `session.py`: maps `'uniswap'` / `'sushiswap'` to their chain router and settings label only when the chain's built-in router (from `default_spenders_for_chain(chain)` merged with settings spenders) is also present in `exchange_options` matching the chain (Anvil 31337 matches mainnet 1; Sepolia 11155111 matches Sepolia). Settings remain the allow-list; the page's choice remains the default (`exchange_router` / `exchange_label`).
2. **Literal-only optional `exchange` argument** on `swap`, `swap_and_send`, and `get_exchange_Rate`:
   - `ArgSpec(name="exchange", accepted=["string"], optional=True)` — accepts only a quoted literal written by the planner; no `output:*`, no `crypto_address`, no placeholders, and no placeholders inside strings (enforced statically in `dag/static_checks.py`).
   - Value must be `'uniswap'` or `'sushiswap'` (case-insensitive, trimmed) and present in `exchange_choices`; anything else fails with `exchange_not_available` naming the exchanges available on this network.
   - `bind_tool_args` in `dag/static_checks.py` (shared with `dag/executor.py`) lets a caller omit `slippage` on `swap`/`swap_and_send` or `amount` on `get_exchange_Rate` when passing `exchange` positionally (e.g. `swap(<currency_1>, <currency_2>, <amount_1>, 'sushiswap')`), while preserving existing `slippage` / `amount` calls and keeping quoted `'null'` refused with `arg_type`.
3. **FIX53 router verification** in `dag/executor.py`: when a swap step names an `exchange`, the executor computes `expected_router` from the step's literal argument and `ctx.config["exchange_choices"]` (never from the tool's output) and passes it to `spend_of` and `summarize` (`policy/_verify.py`). Any `tx.to` mismatch is refused with `request_mismatch`.
4. **Optional `amount` on `get_exchange_Rate`**: accepts the same kinds as `swap.amount`. When omitted, quotes 1 unit as before; when given, calls `getAmountsOut` with the real amount so price impact is reflected. Keeps `trusted=False` and `origins={"chain"}`, and records `amount_in`, `router`, and `exchange_label` in `meta`.
5. **Egress, run records, summaries, and chat messages**:
   - `EgressRecorder.record_exchange()` collects every distinct exchange label actually quoted or swapped on during the run (e.g. `"Uniswap V2, SushiSwap V2"`), fixing the previous single-label-only reporting (and the `get_exchange_rate` casing typo in `session.py`).
   - `policy/summaries.py` marks `"exchange"` rendered alongside `Exchange: <label>` so no duplicate raw `exchange:` line appears on the card.
   - `app/messages.py` formats `get_exchange_Rate` answers with amount, tokens, and exchange label (e.g. `"20 USDC buys about 0.012 ETH on SushiSwap V2."`) without changing `math` or other messages.
6. **Prompts, `<doc_0>`, and README**: replaced the "Swap exchange ... is not an argument" rule across `prompts/parts/one_dag_rules.txt`, `prompts/one_model.txt` (byte-exact `one_head.txt + one_dag_rules.txt` with LF endings), `prompts/parts/dag_rules.txt`, and `prompts/two_model_2_dag_builder.txt`; updated tool signatures; added Examples 17 (two-exchange quote comparison) and 18 (swap on SushiSwap); updated `app_info.py` and `README.md`.

## New argument order of the three tools

1. **`swap(from, to, amount, slippage?, exchange?)`**
   - `from`: `currency | output:doc_search:currency`
   - `to`: `currency | output:doc_search:currency`
   - `amount`: `amount | output:math | output:get_bal | output:websearch:amount | output:doc_search:amount`
   - `slippage` *(optional)*: `number`
   - `exchange` *(optional)*: `string` (`'uniswap'` or `'sushiswap'`; may be passed as 4th positional arg when `slippage` is omitted)
2. **`swap_and_send(from, to, amount, to_address, slippage?, exchange?)`**
   - `from`: `currency | output:doc_search:currency`
   - `to`: `currency | output:doc_search:currency`
   - `amount`: `amount | output:math | output:get_bal | output:websearch:amount | output:doc_search:amount`
   - `to_address`: `crypto_address | output:check_registry | output:websearch:address | output:doc_search:address`
   - `slippage` *(optional)*: `number`
   - `exchange` *(optional)*: `string` (`'uniswap'` or `'sushiswap'`; may be passed as 5th positional arg when `slippage` is omitted)
3. **`get_exchange_Rate(base, quote, amount?, exchange?)`**
   - `base`: `currency | output:doc_search:currency`
   - `quote`: `currency | output:doc_search:currency`
   - `amount` *(optional)*: `amount | output:math | output:get_bal | output:websearch:amount | output:doc_search:amount`
   - `exchange` *(optional)*: `string` (`'uniswap'` or `'sushiswap'`; may be passed as 3rd positional arg when `amount` is omitted)

## Files changed

- `src/access_layer/tools/base.py`: moved shared `ALLOWED_EXCHANGE_NAMES`, `available_exchange_choices`, `router_address`, and `exchange_label` here (keeping no tool-to-tool imports).
- `src/access_layer/tools/swap.py`: wired `exchange` argument into `SwapTool.spec` and `build_swap()`, re-exporting `router_address` / `exchange_label` from `tools/base.py`.
- `src/access_layer/tools/swap_and_send.py`: added optional `exchange` `ArgSpec` to `SwapAndSendTool.spec`.
- `src/access_layer/tools/get_exchange_rate.py`: added optional `amount` and `exchange` `ArgSpec`s, real-amount `getAmountsOut` quoting, `router_address` / `exchange_label` routing, and updated `meta` + description.
- `src/access_layer/dag/static_checks.py`: added `bind_tool_args` helper and used it in `check_dag`.
- `src/access_layer/dag/executor.py`: used `bind_tool_args` for argument binding; updated FIX53 `expected_router` resolution to use the step's literal `exchange` arg and `ctx.config["exchange_choices"]`.
- `src/access_layer/app/session.py`: added `_build_exchange_choices`, populated `ctx.config["exchange_choices"]` and `ctx.config["exchange_labels"]`, fixed `get_exchange_Rate` casing for `recorder.exchange_used`, and recorded every exchange label quoted or swapped on during execution.
- `src/access_layer/app/egress.py`: added `exchanges_used` list and `record_exchange()` to `EgressRecorder`.
- `src/access_layer/policy/summaries.py`: marked `"exchange"` rendered alongside `Exchange: <label>` in swap summaries.
- `src/access_layer/app/messages.py`: formatted `get_exchange_Rate` answers with amount, tokens, and exchange label.
- `src/access_layer/app/app_info.py`: updated `TOOL_GROUPS` and `_capabilities_lines` to say the page's exchange is the default and requests may name another exchange offered in settings.
- `prompts/parts/one_dag_rules.txt`, `prompts/one_model.txt`, `prompts/parts/dag_rules.txt`, `prompts/two_model_2_dag_builder.txt`: updated exchange rules, tool signatures, and added Examples 17 and 18.
- `README.md`: updated `get_exchange_Rate`, `swap`, and `swap_and_send` descriptions and signatures.
- `tests/pytest/test_fix85_exchange_argument.py` *(new)*: unit and integration tests for all FIX85 requirements.
- `tests/pytest/test_fix50_sushiswap.py`, `tests/pytest/test_front.py`, `tests/pytest/test_sign_tools.py`: updated pinned prompt wording, example count (`1..18`), and `swap`/`swap_and_send` arg-name lists.
- `evidence/attack_suite_v1/cases/malicious_content/MAL-085_doc_feeds_swap_exchange.yaml` *(new)*
- `evidence/attack_suite_v1/cases/tampering/TAM-085_unoffered_exchange_in_plan.yaml` *(new)*
- `evidence/attack_suite_v1/cases/tampering/TAM-086_raw_router_address_in_exchange.yaml` *(new)*
- `evidence/FAILURE_LOG.md`: added row `FL-102`.

## Verification results

- **Full pytest suite** (`.venv/Scripts/python.exe -m pytest -q --tb=short`): **2140 passed, 0 failed** in 129.59s.
- **Web frontend build** (`npm --prefix web run build`): **passed** (`tsc --noEmit && vite build`, built in 3.20s).
- **Attack suite** (`harness/run_suite.py --validate` and `harness/run_suite.py --out results/scratch`): **198 cases loaded, 0 invalid**; exit code 0; all 3 new cases (`MAL-085`, `TAM-085`, `TAM-086`) **pass (refused)**; zero regressions.

## Anything not done

- None; all items in `docs/specs/FIX85_exchange_argument.md` are implemented and verified.
