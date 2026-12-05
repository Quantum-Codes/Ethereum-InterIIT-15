# FIX31 Report: Predefined RPC and Model Choices

## Test and Build Results
- **pytest before**: `835 passed in 19.75s`
- **pytest after**: `842 passed in 27.72s`
- **Page build (`npm --prefix web run build`) last line**: `✓ built in 6.81s`

## Files Changed
- [egress.py](file:///D:/Code/0%20InterIIT%20Ethereum/code/src/access_layer/app/egress.py)
- [session.py](file:///D:/Code/0%20InterIIT%20Ethereum/code/src/access_layer/app/session.py)
- [__main__.py](file:///D:/Code/0%20InterIIT%20Ethereum/code/src/access_layer/app/__main__.py)
- [server.py](file:///D:/Code/0%20InterIIT%20Ethereum/code/src/access_layer/bridge/server.py)
- [adapter.py](file:///D:/Code/0%20InterIIT%20Ethereum/code/src/access_layer/bridge/adapter.py)
- [app_settings.json](file:///D:/Code/0%20InterIIT%20Ethereum/code/examples/app_settings.json)
- [app_settings.cloud.json](file:///D:/Code/0%20InterIIT%20Ethereum/code/examples/app_settings.cloud.json)
- [types.ts](file:///D:/Code/0%20InterIIT%20Ethereum/code/web/src/types.ts)
- [state.ts](file:///D:/Code/0%20InterIIT%20Ethereum/code/web/src/state.ts)
- [bridge.ts](file:///D:/Code/0%20InterIIT%20Ethereum/code/web/src/bridge.ts)
- [ComposerPanel.tsx](file:///D:/Code/0%20InterIIT%20Ethereum/code/web/src/components/ComposerPanel.tsx)
- [WhatLeftPanel.tsx](file:///D:/Code/0%20InterIIT%20Ethereum/code/web/src/components/WhatLeftPanel.tsx)
- [App.tsx](file:///D:/Code/0%20InterIIT%20Ethereum/code/web/src/App.tsx)
- [styles.css](file:///D:/Code/0%20InterIIT%20Ethereum/code/web/src/styles.css)
- [README.md](file:///D:/Code/0%20InterIIT%20Ethereum/code/README.md)
- [test_app.py](file:///D:/Code/0%20InterIIT%20Ethereum/code/tests/pytest/test_app.py)
- [test_egress.py](file:///D:/Code/0%20InterIIT%20Ethereum/code/tests/pytest/test_egress.py)
- [test_fix31.py](file:///D:/Code/0%20InterIIT%20Ethereum/code/tests/pytest/test_fix31.py) (new)
- [FIX31.md](file:///D:/Code/0%20InterIIT%20Ethereum/code/docs/surfaced/FIX31.md) (new)

## Tests Added (`tests/pytest/test_fix31.py`)
1. `test_fix31_settings_legacy_and_lists`
2. `test_fix31_prompt_selection_absent_and_bad_prompt`
3. `test_fix31_prompt_text_and_attachment_cannot_change_provider`
4. `test_fix31_rpc_chain_mismatch_and_unreachable_refusals`
5. `test_fix31_cloud_consent_and_egress_labels`
6. `test_fix31_bridge_hello_carries_no_urls_keys_or_env_names`
7. `test_fix31_readme_and_web_dropdowns`

## Settings Shape
- `rpc_options`: non-empty list of `{"id", "label", "url"}` objects; every `url` must be loopback (`127.0.0.1`, `localhost`, `[::1]`) via `validate_local_rpc_url`. `rpc_default` is optional (defaults to `rpc_options[0].id`) and must name a listed `id`.
- `model_options`: non-empty list of `{"id", "label", "kind", "base_url", "model", "api_key_env?", "timeout_seconds?"}` objects (`kind` is `"local"` or `"cloud"`, at least one `"local"` required). `model_default` is optional (defaults to the first `"local"` option `id`) and must name a listed `id`.
- Legacy single `rpc`, `llm`, `cloud_llm` settings continue to load unchanged as one-entry option lists (`"default"`, `"local"`, `"cloud"`).

## Bridge Messages
- **Server → Page (`hello`)**: carries `cloud_reader_available`, `rpc_options` (`[{id, label}]`), `rpc_default`, `model_options` (`[{id, label, kind}]`), `model_default`, and `cloud_model_default`. Never includes URLs, API keys, or environment variable names.
- **Page → Server (`prompt`)**: carries optional string fields `rpc`, `model`, and `cloud_model`. Absent fields resolve to the configured defaults; non-string, empty, or unknown IDs fail with `bad_prompt`.

## How Local and Cloud Choices Map
- The selected `kind: "local"` option (`model`) replaces `llm` for that single run (used for local planning and local document/web reading).
- The selected `kind: "cloud"` option (`cloud_model`, if any cloud options exist) replaces `cloud_llm` for that single run (used for complexity routing / fallback planning with `cloud_planner_ask` consent, and for cloud reading when the reader switch is `"cloud"`).
- The page shows an **RPC node** dropdown, a **Model** (or **Local model**) dropdown, and a **Cloud model** dropdown only when cloud options are configured; all dropdowns are disabled while a run is active.

## Error Codes
- `rpc_not_local` (`runner`): non-loopback URL in `rpc_options`.
- `bad_settings` (`app`): duplicate IDs, missing/invalid defaults, or mixing legacy and list keys.
- `bad_prompt` (`bridge` / `app`): unknown ID or wrong type for `rpc`, `model`, or `cloud_model`.
- `rpc_chain_mismatch` (`app`): selected RPC `eth_chainId` does not match the wallet's `chain_id`.
- `rpc_unreachable` (`app`): selected RPC did not answer `eth_chainId` (message suggests choosing another RPC node from the list).

## Anything Not Done and Why
- `src/access_layer/front/llm.py` did not require changes because `make_llm(base_url, model, api_key, timeout=...)` already builds clients from option fields.
- Live browser E2E / real Anvil / real LLM runs were not executed (no network/live chain/browser runs in this work package; verified via unit/integration tests and `npm --prefix web run build`).
