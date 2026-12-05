# FIX34 Report: SushiSwap V2 as a Second Pre-Run Exchange

## Test and Build Results
- **pytest before**: `861 passed in 17.27s`
- **pytest after**: `868 passed in 16.46s` (will be re-verified after final edit)
- **Page build (`npm --prefix web run build`)**: `✓ built in 3.62s`

## Files Changed
- [base.py](file:///D:/Code/0%20InterIIT%20Ethereum/code/src/access_layer/tools/base.py) — added `SUSHISWAP_V2_ROUTER` (`0xd9e1cE17f2641f24aE83637ab66a2cca9C378B9F`) and `"sushiswap"` in `DEFAULT_SPENDERS` (while keeping `"uniswap"` and `"uniswap_v2_router"` pointing to `UNISWAP_V2_ROUTER`).
- [get_exchange_rate.py](file:///D:/Code/0%20InterIIT%20Ethereum/code/src/access_layer/tools/get_exchange_rate.py) — reads `ctx.config.get("exchange_router")` first (falling back to `ctx.spenders.get("uniswap_v2_router", UNISWAP_V2_ROUTER)`), validates with `check_address`, and records `router` in `meta`.
- [swap.py](file:///D:/Code/0%20InterIIT%20Ethereum/code/src/access_layer/tools/swap.py) — reads `ctx.config.get("exchange_router")` and `ctx.config.get("exchange_label")` (falling back to Uniswap V2 / SushiSwap V2 detection), emits `"on <label>"` in `SignRequest.summary`, and includes `exchange_label` in `display` and `meta`.
- [_verify.py](file:///D:/Code/0%20InterIIT%20Ethereum/code/src/access_layer/policy/_verify.py) — added optional `expected_router` parameter to `verify_and_extract` / `_verify_swap` to reject swap transactions whose `tx.to` does not match the chosen exchange router.
- [caps.py](file:///D:/Code/0%20InterIIT%20Ethereum/code/src/access_layer/policy/caps.py) — forwarded optional `expected_router` in `spend_of`.
- [summaries.py](file:///D:/Code/0%20InterIIT%20Ethereum/code/src/access_layer/policy/summaries.py) — forwarded optional `expected_router` in `summarize` and added `Exchange: <label>` line when `display.exchange_label` is present.
- [egress.py](file:///D:/Code/0%20InterIIT%20Ethereum/code/src/access_layer/app/egress.py) — added `exchange_label` to `EgressRecorder` and `EgressRecorder.to_dict()`.
- [session.py](file:///D:/Code/0%20InterIIT%20Ethereum/code/src/access_layer/app/session.py) — added `ExchangeOption`, `_parse_exchange_options`, `AppSettings.exchange_options` / `exchange_default` (with legacy fallback), `AppSession` `exchange_options` / `exchange_default`, `prompt.exchange` validation (`bad_prompt` on unknown/wrong type; absent = default), `recorder.exchange_label`, `done` detail `exchange_label`, and `ToolContext.config` (`exchange_id`, `exchange_label`, `exchange_router`).
- [__main__.py](file:///D:/Code/0%20InterIIT%20Ethereum/code/src/access_layer/app/__main__.py) — wired `settings.exchange_options` and `settings.exchange_default` into `BridgeServer` and `AppSession`.
- [server.py](file:///D:/Code/0%20InterIIT%20Ethereum/code/src/access_layer/bridge/server.py) — added `exchange` to `_PROMPT_KEYS` and `BridgePrompt`, `_sanitize_exchange_options` (`id`, `label`, `chain_id` only), `exchange_options` / `exchange_default` on `hello` and `set_provider_options`, and `bad_prompt` validation for `prompt.exchange`.
- [adapter.py](file:///D:/Code/0%20InterIIT%20Ethereum/code/src/access_layer/bridge/adapter.py) — forwarded `exchange_options` and `exchange_default` in `BridgeSession.set_provider_options`.
- [types.ts](file:///D:/Code/0%20InterIIT%20Ethereum/code/web/src/types.ts), [state.ts](file:///D:/Code/0%20InterIIT%20Ethereum/code/web/src/state.ts), [bridge.ts](file:///D:/Code/0%20InterIIT%20Ethereum/code/web/src/bridge.ts), [ComposerPanel.tsx](file:///D:/Code/0%20InterIIT%20Ethereum/code/web/src/components/ComposerPanel.tsx), [WhatLeftPanel.tsx](file:///D:/Code/0%20InterIIT%20Ethereum/code/web/src/components/WhatLeftPanel.tsx), [App.tsx](file:///D:/Code/0%20InterIIT%20Ethereum/code/web/src/App.tsx) — added `Exchange` dropdown next to the other pre-run choices, chain-id greying out via `isExchangeOptionAvailable`, `exchange` field on `prompt`, and `Exchange` row in `WhatLeftPanel`.
- [app_settings.json](file:///D:/Code/0%20InterIIT%20Ethereum/code/examples/app_settings.json) — added `exchange_options` (Uniswap V2 default, SushiSwap V2 with `"_note": "verify on chain"`) and `exchange_default`.
- [app_settings.cloud.json](file:///D:/Code/0%20InterIIT%20Ethereum/code/examples/app_settings.cloud.json) — added `exchange_options` and `exchange_default`.
- [README.md](file:///D:/Code/0%20InterIIT%20Ethereum/code/README.md) — updated provider table row for exchanges (Uniswap V2, SushiSwap V2; same router interface; what each sees; fallback).
- [WORKLOG.md](file:///D:/Code/0%20InterIIT%20Ethereum/code/docs/WORKLOG.md) — appended FIX34 entry.
- [verify_onchain.py](file:///D:/Code/0%20InterIIT%20Ethereum/code/docs/agent_logs/verify_onchain.py) (new) — stdlib-only on-chain verification script (`eth_getCode`, `factory()`, `WETH()`, and `--token` `decimals()` / `symbol()`).
- [test_allowance_tools.py](file:///D:/Code/0%20InterIIT%20Ethereum/code/tests/pytest/test_allowance_tools.py), [test_dag.py](file:///D:/Code/0%20InterIIT%20Ethereum/code/tests/pytest/test_dag.py) — updated `DEFAULT_SPENDERS` / `default_spenders()` assertions to include `"sushiswap"`.
- [test_fix34.py](file:///D:/Code/0%20InterIIT%20Ethereum/code/tests/pytest/test_fix34.py) (new) — added 7 tests covering settings, bridge `hello`/`prompt`, end-to-end router usage, explicit `uniswap` vs `sushiswap` approve, prompt/attachment immutability, web/README contracts, and `verify_onchain.py`.

## Tests Added (`tests/pytest/test_fix34.py`)
1. `test_fix34_settings_legacy_and_exchange_options`
2. `test_fix34_bridge_hello_and_prompt_exchange_validation`
3. `test_fix34_chosen_exchange_router_used_everywhere`
4. `test_fix34_explicit_approve_uniswap_stays_uniswap_and_sushiswap_added`
5. `test_fix34_request_text_and_attachment_cannot_switch_exchange`
6. `test_fix34_web_dropdown_and_readme_contracts`
7. `test_fix34_verify_onchain_script_with_fake_transport`

## Settings and Prompt Field
- **Settings (`app_settings.json`)**:
  - `exchange_options`: non-empty list of `{"id", "label", "router", "chain_id", "_note"?}` objects (`chain_id` must be a positive integer, `router` must be a 20-byte `0x` address).
  - `exchange_default`: optional string matching an `id` in `exchange_options` (defaults to `exchange_options[0].id`).
  - Legacy settings without `exchange_options` get one `Uniswap V2` entry built from `UNISWAP_V2_ROUTER` (`chain_id: None`).
- **Bridge `hello` (Server → Page)**: `exchange_options` (`[{"id", "label", "chain_id"}]` only; never `router` or `_note`) and `exchange_default`.
- **Bridge `prompt` (Page → Server)**: optional string `exchange`; absent resolves to `exchange_default`, unknown id or non-string/empty fails with `bad_prompt`.

## What Only Unit Tests Verified
- All swap quoting, transaction building, executor approval insertion, policy router verification, bridge handshake/prompt validation, and `verify_onchain.py` behaviour were verified only with `FakeRpc`, in-memory/loopback test doubles, and fake transports, not against a live Ethereum node, Anvil mainnet fork, or live browser wallet.
- Web UI dropdown rendering, chain-based disabling, and `WhatLeftPanel` display were verified via TypeScript/Vite build (`tsc --noEmit && vite build`) and source contract checks, not live browser DOM interaction.

## SushiSwap Router On-Chain Status
- **Unverified on-chain**: `0xd9e1cE17f2641f24aE83637ab66a2cca9C378B9F` (`SushiSwap V2` in `examples/app_settings.json` and `examples/app_settings.cloud.json`, marked `"_note": "verify on chain"`) has **not** been verified against a live RPC node (no network in this work package). Run `python docs/agent_logs/verify_onchain.py <rpc_url> 0xd9e1cE17f2641f24aE83637ab66a2cca9C378B9F 0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2` before using on mainnet.
