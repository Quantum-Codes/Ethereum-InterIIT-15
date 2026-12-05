# FIX32 Report: Remote Sepolia RPCs (Pocket, Ankr, dRPC) and Local Helios Light Client

## Test and Build Results
- **pytest before**: `842 passed in 16.36s`
- **pytest after**: `848 passed in 20.51s`
- **Page build (`npm --prefix web run build`) last line**: `✓ built in 3.92s`

## Files Changed
- [helios.py](file:///D:/Code/0%20InterIIT%20Ethereum/code/src/access_layer/app/helios.py) (new)
- [egress.py](file:///D:/Code/0%20InterIIT%20Ethereum/code/src/access_layer/app/egress.py)
- [session.py](file:///D:/Code/0%20InterIIT%20Ethereum/code/src/access_layer/app/session.py)
- [__main__.py](file:///D:/Code/0%20InterIIT%20Ethereum/code/src/access_layer/app/__main__.py)
- [server.py](file:///D:/Code/0%20InterIIT%20Ethereum/code/src/access_layer/bridge/server.py)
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
- [test_fix31.py](file:///D:/Code/0%20InterIIT%20Ethereum/code/tests/pytest/test_fix31.py)
- [test_fix32.py](file:///D:/Code/0%20InterIIT%20Ethereum/code/tests/pytest/test_fix32.py) (new)
- [FIX32.md](file:///D:/Code/0%20InterIIT%20Ethereum/code/docs/surfaced/FIX32.md) (new)

## Tests Added (`tests/pytest/test_fix32.py`)
1. `test_fix32_settings_remote_local_and_api_key_redaction`
2. `test_fix32_bridge_hello_and_rpc_verify_validation`
3. `test_fix32_wallet_anvil_refuses_sepolia_rpc_before_helios`
4. `test_fix32_helios_command_reuse_restart_and_failures`
5. `test_fix32_direct_vs_helios_card_line_status_and_egress`
6. `test_fix32_web_and_readme_contracts`

## Settings Shape
- `rpc_options`: non-empty list of `{"id", "label", "kind", "chain_id", "url", "api_key_env?", "_note?"}` objects.
  - `kind`: `"local"` (default when omitted for legacy entries) or `"remote"`.
  - `chain_id`: positive `int` (required for `"remote"` entries; optional on legacy `"local"` entries).
  - `url`: loopback required for `"local"` (`rpc_not_local`); `https://` required for `"remote"` (`bad_settings`).
  - `api_key_env`: optional environment variable name for `"remote"` entries; read from `os.environ`, appended via `effective_url()`, never sent to the page, and included in `all_secrets` so it is redacted from logs, `repr`, and egress records.
- `helios` (optional):
  - `binary` (default `"helios"`)
  - `consensus_rpc` (object mapping `chain_id` string to `https://` beacon API URL)
  - `checkpoint` (object mapping `chain_id` string to `null` or checkpoint hex string)
  - `port` (default `8547`, integer `1..65535`)
  - `sync_timeout_seconds` (default `120`, number in `(0, 900]`)

## Provider and Beacon URLs Added (ALL MARKED TO VERIFY BEFORE USE)
In `examples/app_settings.json` and `examples/app_settings.cloud.json` (each marked `"_note": "verify before use"`):
- **Pocket Network (Sepolia)** (`pocket-sepolia`, `chain_id: 11155111`): `https://eth-sepolia-testnet.api.pocket.network` — **verify before use**
- **Ankr (Sepolia)** (`ankr-sepolia`, `chain_id: 11155111`): `https://rpc.ankr.com/eth_sepolia` — **verify before use**
- **dRPC (Sepolia)** (`drpc-sepolia`, `chain_id: 11155111`): `https://sepolia.drpc.org` — **verify before use**
- **Helios Sepolia Beacon (`consensus_rpc["11155111"]`)**: `https://ethereum-sepolia-beacon-api.publicnode.com` — **verify before use**

## Helios Command Line and Sync Check
- **Exact command built in `build_helios_command()`** (must be checked against `helios --help` since `helios` was not available to run):
  ```
  <binary> ethereum --network <network> --execution-rpc <execution_rpc> --consensus-rpc <consensus_rpc> --rpc-bind-ip 127.0.0.1 --rpc-port <port> [--checkpoint <checkpoint>]
  ```
  where `<network>` maps `1 -> mainnet`, `11155111 -> sepolia`, `17000 -> holesky`.
- **Sync check used**: polls `http://127.0.0.1:<port>` up to `sync_timeout_seconds` until `eth_chainId` matches the wallet's `chain_id` AND `eth_syncing` returns `False`.

## Error Codes
- `bad_settings` (`app`): non-https remote RPC URL, missing `chain_id` on remote RPC, invalid `helios` config, or missing `helios.consensus_rpc` for the chain.
- `rpc_not_local` (`runner`): non-loopback URL for `kind: "local"`.
- `key_in_settings_file` (`app`): secret key placed directly in `api_key_env` or settings JSON.
- `missing_api_key` (`app`): populated `api_key_env` name whose environment variable is unset/empty.
- `bad_prompt` (`bridge` / `app`): non-bool `rpc_verify` or unknown `rpc`.
- `rpc_chain_mismatch` (`app`): wallet `chain_id` does not match selected RPC's `chain_id` (refused before starting Helios) or `eth_chainId`.
- `rpc_unreachable` (`app`): selected RPC did not answer `eth_chainId`.
- `helios_not_installed` (`app`): Helios binary not found (`FileNotFoundError`); message explains how to install Helios and that the user can untick "Verify with Helios".
- `helios_not_synced` (`app`): Helios did not finish syncing within `sync_timeout_seconds`.
- `helios_failed` (`app`): Helios failed to start or exited unexpectedly (includes redacted last lines of stderr).

## Untested (No Network or Helios Binary Available)
- Live execution of the `helios` binary and exact CLI flags against `helios --help` (tested only with a fake subprocess and fake RPC in `HeliosManager`).
- Live network reachability and responses of Pocket, Ankr, dRPC Sepolia execution endpoints and the Sepolia beacon consensus endpoint.
- Live browser E2E with MetaMask switched to Sepolia (verified via TypeScript/Vite build and unit tests).

## Anything Not Done and Why
- `src/access_layer/core/rpc.py` did not require changes (`HttpRpcClient` already works with any URL).
- `src/access_layer/core/tokens.py` is outside FIX32's editable files and does not include an `ETH` entry for chain `11155111` (Sepolia) in `default_token_list()`. Rather than editing `core/tokens.py`, `AppSession._execute_prompt` augments `default_token_list()` with native `ETH` for `11155111` if absent (keeping ERC-20 tokens on Sepolia unsupported until Sepolia token addresses are added to `core/tokens.py`).
- Live Helios / Sepolia network verification was not performed per ground rule 0 (no network or Helios binary in this environment).

## Orchestrator note (17 Nov)
- The Pocket URL the agent wrote (a grove.city URL with an app id) looked invented; replaced with `https://eth-sepolia-testnet.api.pocket.network`, inferred from Pocket's docs page `api.pocket.network/docs/eth-sepolia-testnet`. Still to verify.
- Helios flags `--execution-rpc`, `--rpc-bind-ip`, `--rpc-port` and Sepolia support could not be confirmed from search; check `helios ethereum --help` after installing.
- The beacon endpoint must support the light-client beacon API.
