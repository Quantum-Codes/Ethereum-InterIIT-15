# FIX50: let the planner and the app name SushiSwap

## Problem
SushiSwap V2 is built into the tools (`src/access_layer/tools/base.py`: `DEFAULT_SPENDERS` and
`_SEPOLIA_SPENDERS` have the spender name `'sushiswap'`; `tools/swap.py` labels the router "SushiSwap V2";
`policy/plan_request.py` `_SWAP_ROUTER_SPENDER_NAMES` already includes it). But the planner prompt never
mentions it, so the model does not recognise SushiSwap in a request:
- the spender-name rule in the prompts lists only `'aave', 'uniswap', 'uniswap_v2_router', 'permit2',
  'uniswap_universal_router'`, so "let SushiSwap spend 20 USDC" / "approve SushiSwap for 20 USDC" /
  "revoke SushiSwap's allowance" / "how much can SushiSwap spend of my USDC" cannot be planned;
- the app's own info document (`<doc_0>`, built in `src/access_layer/app/app_info.py`) says swaps go
  through "Uniswap V2 router contract" only, so "do you support SushiSwap?" is answered wrongly.

## What to change (only these files, plus tests)
1. `prompts/parts/one_dag_rules.txt` (the spender-name rule near line 30): add `'sushiswap'` to the
   allowed quoted spender names. Add ONE short example in the examples section in the same style as
   the existing ones: a SushiSwap approval, e.g.
   `<user>Let SushiSwap spend <amount_1> <currency_1> for me.</user>` →
   `approve(<currency_1>, 'sushiswap', <amount_1>)` (check the exact `approve` signature in the tool
   table and copy the style of an existing approve example; keep the example numbering consistent).
2. `prompts/one_model.txt` MUST stay byte-identical to `prompts/parts/one_head.txt` +
   `prompts/parts/one_dag_rules.txt` (a test checks this). Regenerate it by concatenating the two
   files; do NOT edit it by hand separately. All three files use LF line endings only (no CRLF).
3. `prompts/parts/dag_rules.txt` and `prompts/two_model_2_dag_builder.txt`: add `'sushiswap'` to their
   spender-name lists too (same one-word change; no new examples).
4. `src/access_layer/app/app_info.py`: say that swaps use the exchange chosen in the page
   (Uniswap V2 or SushiSwap V2, whichever the settings offer), and that SushiSwap can be approved,
   revoked or checked as a spender. Read how the swap venue is chosen first (`exchange_options` /
   `exchange_default` in `app/session.py` and `examples/app_settings.json`) and describe it truthfully.
   Do not claim anything the code does not do.
5. `src/access_layer/screening/prompt_injection.py`: add `"sushiswap"` to `WEB3_TERMS` next to
   `"uniswap"`. `src/access_layer/screening/secret_scanner.py`: add `"sushiswap"` and `"uniswap"` to
   `PROSE_STOPWORDS_AND_TICKERS` only if a test shows a SushiSwap sentence is misread there; otherwise
   leave that file alone and say so in your report.
6. Swap venue in the request ("swap 10 USDC to ETH on SushiSwap"): find out what happens today (the
   `swap` tool has no venue argument; the router comes from the settings' exchange). Do NOT build a new
   venue argument or a new check. Only, if the prompt has nothing about it, add one sentence to the swap
   tool's notes in `one_dag_rules.txt` saying that a named exchange (Uniswap or SushiSwap) is not an
   argument: plan an ordinary `swap`, and the swap runs on the exchange chosen in the page, which the
   signing card shows. Report what you found.

## Tests to add (`tests/pytest/test_fix50_sushiswap.py`)
- the spender rule in `one_dag_rules.txt`, `dag_rules.txt` and `two_model_2_dag_builder.txt` contains
  `'sushiswap'`; the new example is present and uses `'sushiswap'`;
- `one_model.txt == one_head.txt + one_dag_rules.txt` (bytes) and contains no `\r`;
- `approve` with spender `'sushiswap'` resolves to the SushiSwap router on chain 1/31337 and on Sepolia
  (11155111), using the tool code (look at existing approve tests for how to build a context);
- a plan with `approve(<currency_1>, 'sushiswap', <amount_1>)` for the request "Let SushiSwap spend 20 USDC
  for me" passes the plan/intent checks in `policy/plan_request.py` (copy an existing Uniswap approval
  test that goes through the same check and change only the name);
- the `<doc_0>` text from `app_info.py` mentions SushiSwap;
- "Let SushiSwap spend 20 USDC" is not flagged by the prompt-injection screen.
Fix any existing test that pins the old spender list or the old prompt text (for example in
`tests/pytest/test_front.py`, `tests/pytest/test_fix22*.py`, `tests/pytest/test_fix39_messages.py`) by updating the pinned
text to the new one, never by deleting the check.

## Rules
- Work in `D:\Code\0 InterIIT Ethereum\code`. Other sessions have uncommitted edits in
  `app/session.py`, `dag/executor.py`, `policy/auto_approve.py`, `policy/plan_request.py` and
  `web/src/*`: do NOT edit those files (read them freely).
- You may run only: `.venv/Scripts/python.exe -m pytest -q --tb=short` (whole suite or single files).
  No git, no installs, no deletes, no network, no starting the app.
- Never write an API key, private key or seed phrase anywhere.
- Done = the whole test suite passes except these known Windows-only failures:
  `test_local_timeout_and_helios_check.py::test_helios_check_binary_that_cannot_run`,
  `::test_helios_check_working_binary`, `test_oa_tickets.py::test_redeem_end_to_end_writes_oa_sdk_ticket_file`,
  `::test_crash_after_server_signs_resumes_without_reusing_the_code`.
- Write a report to `docs/surfaced/FIX50.md`: every file changed and why, what you found for item 6,
  the test results, and anything you did not do.
