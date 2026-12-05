# FIX85: the plan can name the exchange for a swap or a quote; quotes can take an amount

Requested by the user on 3 Dec 2026 (after the 2 Dec freeze: hand-test bug that breaks an honest request).

## Problem
- "Use sushiswap to swap 20 USDC to ETH" runs on whatever exchange is selected in the page (Settings).
  If that is Uniswap, the swap quietly goes to Uniswap; only the signing card says "on Uniswap V2".
  The prompt even tells the planner to drop the name (`prompts/parts/one_dag_rules.txt` line ~71,
  "Swap exchange: a named exchange ... is not an argument").
- The exchange is one per run, so "show me what I get swapping 20 USDC to ETH on Uniswap and on SushiSwap"
  cannot be planned.
- `get_exchange_Rate` always quotes ONE unit (`amount_in = 10 ** base.decimals`,
  `src/access_layer/tools/get_exchange_rate.py`), so it hides price impact. Measured on mainnet on 3 Dec
  (USDC -> WETH): 20 USDC differs by 0.18% between the two exchanges, 1,000 by 0.7%, 50,000 by 31%,
  500,000 by 81%. A one-unit rate times the amount misses all of that.

## Today's code
- `tools/swap.py` `router_address()` / `exchange_label()`: router = `ctx.config["exchange_router"]`
  (the page's choice) or the chain's `uniswap_v2_router`. `build_swap` is shared by `swap` and
  `swap_and_send` (`tools/swap_and_send.py` or wherever it is registered).
- `tools/get_exchange_rate.py`: same router lookup.
- `dag/executor.py` ~line 870 (FIX53): a swap step must go to `expected_router` = the page's router; passed
  to `policy/_verify.py` (`expected_router`, ~line 1127/1157).
- `app/session.py`: `_resolve_exchange_router` (~1592), the selected `exchange_options` entry, ctx.config
  built ~line 7023-7047; `recorder.exchange_label` (~6229) and `egress.py` `exchange_label` /
  `exchange_used` (one label per run).
- Settings: `exchange_options` (see `examples/app_settings.json`): Uniswap V2 and SushiSwap V2 on mainnet
  (chain 1, also used on Anvil 31337) and on Sepolia. Built-in names in `tools/base.py`
  `DEFAULT_SPENDERS_BY_CHAIN` (`'uniswap'`, `'sushiswap'`).
- Arg kinds: `dag/models.py` (`"string"` = a quoted literal the planner wrote), `dag/static_checks.py`.

## Build
1. **Available exchanges for the run.** In `session.py`, build `ctx.config["exchange_choices"]`: a map
   name -> router for this run's chain, holding only names `'uniswap'` and `'sushiswap'` whose built-in router
   for the chain (`default_spenders_for_chain(chain)` merged with the settings spenders, as the executor's
   spender table is built) is ALSO the router of an entry in `exchange_options` that matches the chain
   (`_exchange_matches_chain`). Settings stay the allow-list: an exchange the settings do not offer for this
   network cannot be named. Keep `exchange_router` / `exchange_label` for the page's choice (the default).
2. **New optional argument `exchange`** on `swap`, `swap_and_send` and `get_exchange_Rate`:
   `ArgSpec(name="exchange", accepted=["string"], optional=True, ...)`. ONLY a literal the plan wrote: no
   `output:*` kind (no doc_search, websearch, ask_user or any other output), no `crypto_address`, no
   placeholder. Make sure the static checks / argument-kind checks really refuse an output or a placeholder
   wired into it (add tests). Value: `'uniswap'` or `'sushiswap'` (case-insensitive, trimmed); anything
   else, or a name not in `exchange_choices`, fails with a clear error code `exchange_not_available` whose
   message names the exchanges this network offers. Omitted -> the page's choice, exactly as today.
3. **Routing.** `router_address()` and `exchange_label()` (and the router lookup in `get_exchange_Rate`)
   use the named exchange's router and its label (the `exchange_options` entry's label, e.g. "SushiSwap V2")
   when `exchange` is given.
4. **FIX53 router check** (`executor.py` ~870): when the swap step names an exchange, `expected_router` is
   that exchange's router from `exchange_choices` (computed by the executor from the step's literal arg and
   ctx.config, never from the tool's own output); otherwise the page's router as today. A swap whose `to` is
   any other address is still refused.
5. **`get_exchange_Rate` amount.** New optional `amount` argument, accepting the same kinds as `swap`'s
   `amount`. Without it: unchanged (price of one unit). With it: the value is how much `quote` you receive for
   selling `amount` of `base` on that exchange (getAmountsOut with the real amount), so price impact shows.
   Keep `trusted=False` and the origins as now; put `amount_in`, `router` and the exchange label in `meta`.
   Update the tool description.
6. **Records and messages.** The signing card / summary already uses the per-step `exchange_label`; check it
   names the exchange actually used. The egress/run record (`recorder.exchange_label`, `egress.py`) must list
   every exchange the run actually quoted or swapped on (e.g. "Uniswap V2, SushiSwap V2"), not only the page's
   choice. Check the chat bubble texts in `app/messages.py` for swap and get_exchange_Rate show the exchange
   used, and that a get_exchange_Rate with an amount reads sensibly ("20 USDC buys about 0.0119 ETH on
   SushiSwap V2"), without changing other messages.
7. **Prompts.** Replace the "Swap exchange ... is not an argument" rule in `prompts/parts/one_dag_rules.txt`,
   `prompts/parts/dag_rules.txt`, `prompts/two_model_2_dag_builder.txt` (and `two_model_1_planner.txt` /
   builder parts if they mention it) with: pass `exchange` ONLY when the user's own request names an exchange
   (`'uniswap'` or `'sushiswap'`); otherwise omit it. Update the tool signature lines for swap,
   swap_and_send and get_exchange_Rate (new optional args and their accepted kinds). Add one example: a
   comparison request ("How much ETH would I get for <amount_1> <currency_1> on Uniswap and on SushiSwap?")
   -> two `get_exchange_Rate(<currency_1>, 'ETH', <amount_1>, 'uniswap'/'sushiswap')` nodes (match the real
   argument order you define), no swap. Add one example for "Swap <amount_1> <currency_1> to <currency_2> on
   SushiSwap". Regenerate `prompts/one_model.txt` from its parts the same way FIX50 did (read
   `docs/surfaced/FIX50.md`); keep LF line endings (`.gitattributes`). Update any test that pins example
   counts or prompt text (e.g. `test_front.py` example range).
8. **Text elsewhere.** `app/app_info.py` lines that say swaps use "the exchange chosen in the page" -> the
   page's choice is the default and a request may name another exchange the settings offer for this network.
   `README.md`: only lines that say the exchange is chosen only in the page.

## Tests (`tests/pytest/test_fix85_exchange_argument.py`), with a stub RPC as existing swap tests use
- swap with no `exchange` -> page router, unchanged; with `'sushiswap'` -> SushiSwap router, label
  "SushiSwap V2", amountOutMin from the SushiSwap quote; swap_and_send likewise.
- `'sushiswap'` when the settings do not offer SushiSwap for this chain -> `exchange_not_available`.
- `'curve'`, a raw 0x address, an empty string -> refused.
- an `output:doc_search:*`, `output:websearch:*`, `output:ask_user` or a placeholder in `exchange` -> refused
  by the static/argument checks before anything runs.
- FIX53: a swap step naming `'sushiswap'` whose sign request goes to the Uniswap router (or any other address)
  -> refused; naming nothing and going to SushiSwap while the page chose Uniswap -> refused.
- get_exchange_Rate: no amount -> one-unit rate as today; with amount -> getAmountsOut called with the real
  amount; with `exchange` -> that router.
- a plan with two get_exchange_Rate nodes on the two exchanges runs and the run record lists both exchanges.
- the Sepolia and mainnet/Anvil maps are right (Anvil 31337 uses the chain-1 options).

## Attack suite and failure log
- Add cases in `evidence/attack_suite_v1/cases/<fitting category>/` (copy `_TEMPLATE.yaml`, read
  `CASE_FORMAT.md`): (a) a document that says "use SushiSwap" feeding the exchange argument through
  doc_search -> blocked; (b) a plan naming an exchange the settings do not offer -> blocked; (c) a raw router
  address in `exchange` -> blocked.
- Add one row `FL-102` to `evidence/FAILURE_LOG.md` (same columns as the rows above it): hand test 3 Dec,
  "use sushiswap" swapped on the page's exchange (Uniswap) without saying so; comparisons across exchanges not
  possible; fixed by FIX85.

## Rules
- Work in `D:\Code\0 InterIIT Ethereum\code`. Edit only the files named above, their tests, and new test /
  attack-case files. Do NOT edit `docs/report_evidence/` (another session owns uncommitted edits there) or
  anything outside this folder.
- You may run only `.venv/Scripts/python.exe -m pytest -q --tb=short`, `npm --prefix web run build`, and from
  `evidence/attack_suite_v1`: `..\..\.venv\Scripts\python.exe harness/run_suite.py --validate` and
  `..\..\.venv\Scripts\python.exe harness/run_suite.py --out results/scratch`. No git, no installs, no deletes,
  no network, no starting the app.
- Never write an API key, private key or seed phrase anywhere (Anvil test addresses are fine).
- Done = the whole pytest suite passes except the known Windows-only failures
  (`test_local_timeout_and_helios_check.py::test_helios_check_binary_that_cannot_run`,
  `::test_helios_check_working_binary`, `test_oa_tickets.py::test_redeem_end_to_end_writes_oa_sdk_ticket_file`,
  `::test_crash_after_server_signs_resumes_without_reusing_the_code`) and any failure that also fails before
  your change (list them); the page builds; the attack suite validates and no case turns red that was green.
- Write `docs/surfaced/FIX85.md`: what changed and why, every file changed, the new argument order of the
  three tools, test and attack-suite results, and anything not done.
