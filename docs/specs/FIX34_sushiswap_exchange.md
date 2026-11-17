# FIX34: SushiSwap V2 as a second exchange, chosen before the run

Read this whole file, then the brief `../gap_check/EVIDENCE_brief_FIX33_35.md` section FIX34, then
`docs/specs/COMMON.md`, `docs/surfaced/FIX31.md`, `docs/surfaced/FIX33.md`. Surfaced file:
`docs/surfaced/FIX34.md`.

## 0. Ground rules
- You may edit: `src/access_layer/tools/` (swap, swap_and_send, get_exchange_rate, base), `src/access_layer/
  policy/` (only where the router/spender is checked), `src/access_layer/dag/executor.py` (only the swap
  approval insertion), `src/access_layer/app/`, `src/access_layer/bridge/`, `web/src/`,
  `examples/app_settings*.json`, `README.md`, `docs/WORKLOG.md` (append), `tests/`, `docs/modules/`,
  and create `docs/agent_logs/verify_onchain.py` (section 3). Not: `front/`, `prompts/`, `screening/`,
  `bench/`, `evidence/`.
- Run ONLY `.venv/Scripts/python.exe -m pytest -q --tb=short` and `npm --prefix web run build`, in a loop
  until both pass. No git, installs, deletions or network.

## 1. Build
1.1 Settings `exchange_options: [{"id", "label", "router", "chain_id"}]` and `exchange_default`; legacy
    settings without it get one Uniswap V2 entry built from today's `uniswap_v2_router`. Examples: Uniswap V2
    (default) and SushiSwap V2, router `0xd9e1cE17f2641f24aE83637ab66a2cca9C378B9F` with
    `"_note": "verify on chain"` (the orchestrator verifies it with the script in section 3).
1.2 Page dropdown next to the other pre-run choices (FIX31 pattern); prompt field `exchange` (string id;
    unknown or wrong type `bad_prompt`; absent = default). `hello` carries id, label and chain_id only.
    Entries for another chain are greyed out as in FIX32.
1.3 For the run, the chosen router is used everywhere today's Uniswap V2 router is: quote
    (`get_exchange_rate`, swap's amountOutMin), the swap transaction's `to`, the approval the executor
    inserts before a swap (spender = chosen router), the policy check of the swap's router, the card text
    ("on SushiSwap V2"), the run record and egress panel. The spender NAME `uniswap` typed by a user in an
    explicit approve stays Uniswap; add the spender name `sushiswap` for the SushiSwap router.
1.4 Nothing in request text, a document, a web page or a plan can switch the exchange.
1.5 README: provider table row for exchanges (Uniswap V2, SushiSwap V2; same router interface; what each
    sees; fallback).

## 2. Tests
Chosen exchange's router in quote, tx `to`, inserted approval spender and policy check; card label;
unknown id `bad_prompt`; request text or attachment naming the other exchange changes nothing; legacy
settings still work; existing swap tests unchanged.

## 3. On-chain verification script
`docs/agent_logs/verify_onchain.py <rpc_url> <router> [<expected_weth>]`: calls `eth_getCode` (non-empty),
`factory()` and `WETH()` on the router and prints them; for each extra `--token <address>` prints
`decimals()` and `symbol()`. Stdlib only (urllib, json). Do not run it (no network); test it with a fake
transport.

## 4. Report
`docs/surfaced/FIX34.md`: pytest before/after, page build, files changed, tests added, settings and prompt
field, what only unit tests verified, and that the SushiSwap router is unverified until the script runs.
