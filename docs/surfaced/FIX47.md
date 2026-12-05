# FIX47 report: ask once per prompt before using the user's own IP; skip Tor where it cannot work

Built 30 Nov 2026. Spec: `docs/specs/FIX47_tor_per_prompt_own_ip.md`. Not committed (team pushes with GitHub Desktop).

## Cause of Problem 2 (Pocket Network verification failure)

With Tor on and Pocket Network (`eth-sepolia-testnet.api.pocket.network`) selected as the Sepolia RPC:

1. `net/transport.py` remembered nothing after the user clicked "Use my IP once". Every individual JSON-RPC call (`eth_chainId`, `get_bal`, `eth_getTransactionCount`, `eth_estimateGas`, each `eth_blockNumber` poll in `SyncedRpcClient.wait_until_synced` / `wait_for_block`, and `eth_getTransactionByHash` / `eth_getTransactionReceipt` in `verify_mined`) retried Tor twice (~6.8 s per blocked call) and asked the user again.
2. During post-transaction block-sync polling and receipt verification (all of which run synchronously inside `run_scope`), every poll re-tried Tor and re-asked. A subsequent "No, skip", question timeout, or deadline expiry ended verification with `tor_blocked` (whose message said Pocket refused the request through Tor) or `rpc_behind_wallet`, even though the user had already allowed their own IP earlier in the prompt.
3. Outside a prompt (start-up RPC checks in `_startup_rpc_note` and Settings live model lists in `list_models_for_page`), there is no asker, so Tor-impossible hosts retried Tor twice and failed with `tor_blocked` instead of reporting a clear status without touching Tor.

## What was built

- **Per-prompt own-IP memory & Tor-impossible skipping (`src/access_layer/net/transport.py`):**
  - Added per-prompt `run_allowed_hosts`, `run_denied_hosts`, `run_block_counts`, and `run_learned_impossible` sets in `_State`, reset by `new_run_isolation()` and scoped/restored by `run_scope(...)` (nothing stored on disk or across prompts).
  - Thread-safe per-host locking (`_host_lock(host)`) ensures concurrent requests to the same blocked host within a prompt ask at most once.
  - Added `set_tor_impossible_hosts(...)` and `is_tor_impossible(...)`. Hosts marked `"tor": false` in settings (or blocked twice within the same prompt) skip Tor attempts completely (zero SOCKS connections).
  - Inside a prompt with `own_ip_fallback: "ask"`, a Tor-impossible or blocked host asks at most once per host; "Yes" allows direct (`own_ip`) for the rest of that prompt, "No" denies for the rest of that prompt (`tor_blocked`, no further questions). `own_ip_fallback: "never"` and `mode: "direct"` keep their previous behaviour.
  - Outside a prompt (`asker is None`), a Tor-impossible host makes no Tor attempt and no direct request, raising `ModuleError("net.transport", "tor_impossible", ...)`.
- **Session, RPC, display names & bridge (`src/access_layer/app/session.py`, `src/access_layer/app/display_names.py`, `src/access_layer/core/rpc.py`, `src/access_layer/bridge/server.py`):**
  - Updated `OWN_IP_YES` to `"Use my IP for this prompt"` (keeping `OWN_IP_NO = "No, skip"`).
  - Added `HOST_DISPLAY_NAMES` and `format_host_name(...)` in `app/display_names.py`, plus `tor_impossible` in `ERROR_MESSAGES` and `_PASSTHROUGH_SPECIFIC_CODES`.
  - Updated `_ask_own_ip` wording to `"<Service> (<purpose>) doesn't work over Tor. Use your own IP address for it for the rest of this prompt? It will see your IP address."`.
  - Added boolean-only `tor` validation on `rpc_options` and `model_options` (`RpcOption.tor`, `ModelOption.tor`, default `True`), synced to `net_transport` and passed into `run_scope`.
  - `_startup_rpc_note` skips Tor-impossible RPCs in Tor mode with `"<Service> doesn't work over Tor; you'll be asked when a prompt needs it"`; `list_models_for_page` raises `tor_impossible` with the same clear message without trying Tor or going direct.
  - `HttpRpcClient.call()` passes `tor_impossible` through without wrapping it as `rpc_unreachable`.
  - `BridgeServer` preserves `"tor": false` on sanitized RPC and model options sent to the page.
- **Settings, UI & docs (`examples/app_settings*.json`, `web/src/*`, `README.md`, `docs/bridge_protocol.md`, `docs/failure_analysis.md`, `evidence/FAILURE_LOG.md`):**
  - Marked `"tor": false` on `pocket-sepolia` and `gemini-flash` in `examples/app_settings.json` and `examples/app_settings.cloud.json`.
  - Updated `NetworkPanel.tsx` fallback option wording, added `tor_impossible` handling in `web/src/state.ts`, and displayed `"doesn't work with Tor"` next to `tor: false` options in `ComposerPanel.tsx` (RPC and cloud model pickers) and `SetupPanel.tsx` (Settings provider picker).
  - Updated all "once" / "one request" wording in `README.md`, `docs/bridge_protocol.md`, and `docs/failure_analysis.md`.
  - Logged the hand-test failure as `FL-045` in `evidence/FAILURE_LOG.md`.

## Hosts marked `"tor": false` and why

Checked against the hand-test table in `docs/surfaced/FIX44.md`:

- **Pocket Network Sepolia RPC (`pocket-sepolia`, `eth-sepolia-testnet.api.pocket.network`)**: returned HTTP 403 over Tor (FL-042).
- **Google Gemini API (`gemini-flash`, `generativelanguage.googleapis.com`)**: returned HTTP 403 over Tor on both model list and chat (FL-041).

No other entries were marked `"tor": false` because PublicNode passed over Tor and the remaining providers (Ankr, dRPC, OpenAI, Grok, Anthropic) were not tested in FIX44.

## Files changed

- `src/access_layer/net/transport.py`
- `src/access_layer/core/rpc.py`
- `src/access_layer/app/display_names.py`
- `src/access_layer/app/session.py`
- `src/access_layer/bridge/server.py`
- `examples/app_settings.json`
- `examples/app_settings.cloud.json`
- `web/src/types.ts`
- `web/src/bridge.ts`
- `web/src/state.ts`
- `web/src/components/NetworkPanel.tsx`
- `web/src/components/ComposerPanel.tsx`
- `web/src/components/SetupPanel.tsx`
- `tests/pytest/test_net_transport.py`
- `tests/pytest/test_tor_session.py`
- `README.md`
- `docs/bridge_protocol.md`
- `docs/failure_analysis.md`
- `evidence/FAILURE_LOG.md`
- `docs/surfaced/FIX47.md` (this report)

## Tests added / updated

- `tests/pytest/test_net_transport.py` (7 new, 1 updated):
  - `test_blocked_answer_yes_covers_all_requests_in_prompt_and_resets_next_prompt`
  - `test_blocked_answer_no_fails_and_is_remembered_for_prompt`
  - `test_two_blocked_hosts_in_one_prompt_ask_once_each`
  - `test_tor_impossible_host_skips_socks_completely_and_asks_once`
  - `test_tor_impossible_host_outside_run_skips_tor_and_direct_with_clear_code`
  - `test_tor_impossible_host_with_never_fallback_fails_tor_blocked_without_socks`
  - `test_learned_tor_impossible_after_two_blocks_in_prompt`
  - `test_concurrent_requests_to_same_blocked_host_ask_once`
- `tests/pytest/test_tor_session.py` (2 new, 3 updated):
  - `test_block_sync_polling_against_tor_blocked_pocket_asks_once_and_verifies` (reproduces Problem 2 end-to-end with `HttpRpcClient`, `SyncedRpcClient` block-sync polling, and `verify_mined`)
  - `test_settings_validate_tor_boolean_and_startup_skips_tor_impossible_rpc`
  - Updated existing blocked-cloud-model tests to the new wording (`"Use my IP for this prompt"`, `"doesn't work over Tor"`).

## Check results

1. `.venv/Scripts/python.exe -m pytest -q --tb=short`: **1316 passed, 2 failed** — the 2 failures are the known Windows file-permission checks in `tests/pytest/test_oa_tickets.py` (`0o600`). Zero regressions.
2. `npm --prefix web run build`: **pass** (`tsc --noEmit && vite build`, 0 errors).
3. Attack suite (`--validate` and `--out results/scratch`): **159 cases loaded, 0 invalid**; failures only the known `MAL-006`, `TAM-008`, `TAM-009`.

## Not done

- Live hand test with real Tor, MetaMask, Gemini, and Pocket Network (no network calls allowed in this pass; covered end-to-end by `tests/pytest/test_net_transport.py` and `tests/pytest/test_tor_session.py`).
