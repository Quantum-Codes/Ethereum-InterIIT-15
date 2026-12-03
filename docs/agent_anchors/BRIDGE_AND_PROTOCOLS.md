# Bridge & Data Protocols (`v=1`)

> **Verified baseline:** `main` @ `ad7d9c2` (2–3 Dec 2026, incorporating PIN-Encrypted Vault, Exponential-Backoff Rate Limiter, 23 Tools, `FIX85`–`FIX90`). Consolidates `docs/bridge_protocol.md`, `deep_check_results_20261124/09_BRIDGE_CONTRACT.md`, and live `src/access_layer/bridge/server.py`, `src/access_layer/app/session.py`, `src/access_layer/app/egress.py`, `src/access_layer/app/run_record.py`, and `web/src/bridge.ts`.

---

## 1. Transport, Auth & Wire Limits

- **Loopback only:** `BridgeServer` binds strictly to `127.0.0.1` (default port `8765`, `ws://127.0.0.1:8765/`). Any non-loopback host raises `ModuleError("bridge", "non_loopback_host")`.
- **Origin & single-client lock:** HTTP `Origin` must be in `DEFAULT_ORIGINS = ("http://127.0.0.1:5173", "http://localhost:5173")` (HTTP `403` otherwise); only one active WebSocket connection is allowed at a time.
- **No URL token; PIN-gated session (`FIX43` + `FIX55` OS Keystore):**
  - Terminal prints plain `http://127.0.0.1:5173` (stays open across reconnects).
  - With `pin_required=True` / `pin_configured=True`, unauthenticated connections may send **only** `hello` and `pin_auth`. Any other message receives `pin_required`.
  - **PIN & Secrets Storage (`FIX55` OS Keystore):** `SAYIT_PIN_HASH` and API/search/RPC keys are stored in the OS keystore (`keyring==25.6.0`, service `"access-layer"`) with automatic startup migration (`migrate_secrets_on_start`) from legacy `.pin.key`/`.env` files (and `0o600` file fallback only on headless systems without a usable keystore). Pin keystore read errors fail closed (`get_checked()`, `FIX75` `C-2`). `.zkapi_tickets.json` and `.pending.json` are AES-256-GCM encrypted using `ZKAPI_TICKETS_FILE_KEY` in the OS keystore. Standing permissions are logged to `approvals_record.json` (`0o600`, gitignored, containing no raw signatures or private keys). Credentials are never sent to the page.
  - **Lockout & end-of-session:** 5 consecutive wrong 6-digit PINs trigger a 30s lockout. Refreshing, disconnecting, or sending `{"v":1,"type":"lock"}` destroys the in-memory `secrets.token_urlsafe(32)` session token, cancels any active run, and returns to the locked `hello` state. Lock/disconnect in the `next_prompt()` -> `begin_run()` gap cancels active runs (`FIX75` `C-1`), and `lockedPromptId` keeps run status visible on Lock (`FIX81`).
- **Frame limits (`FIX64`, `FIX73`):** WebSocket `max_size = MAX_PROMPT_MESSAGE_BYTES` (`31,457,344` B: `2 * ceil_b64(15 MiB) + 64 KiB`). All non-`prompt` incoming messages are capped at `MAX_MESSAGE_BYTES = 64 KiB` (`65,536` UTF-8 bytes).

---

## 2. Client -> Server Messages (`"v": 1`)

| Type | Key Fields | Validation & Behaviour |
|---|---|---|
| `hello` | `address?`, `chainId?`, `wallet?` | Reports real wallet chain (`getAccount(config).chainId` via `walletChainId()`). Omitted/null/`""` `address` clears connected wallet (`not_connected` cancels active run). Changing `address` or chain ID (`wallet_changed`) cancels queued/starting prompts and active runs. |
| `pin_auth` | `mode: "setup"\|"existing"`, `pin: "^[0-9]{6}$"` | Verifies or initializes OS keystore PIN hash; on success emits `pin_result(ok: true)` + full unlocked `hello`. |
| `lock` | — | Clears session verification, cancels active run, emits locked `hello`, preserving `lockedPromptId` (`FIX81`). |
| `prompt` | `id`, `text` (`<=4000`), `attachments?` (`<=2`), `reader?` (`"local"\|"cloud"`), `preview?`, `ask_before_every?`, `rpc?`, `rpc_verify?`, `model?`, `cloud_model?`, `exchange?`, `search?` | Accepted only when unlocked, wallet connected, and idle (`not_connected` / `busy` otherwise). Attachments accept strictly `kind="doc"`, `mime` in `{"text/plain","text/csv","application/pdf","image/png","image/jpeg"}`, optional `name` (ignored), decoded `<= 15 MiB` (`FIX64`); `.md`/`.markdown` refused (`unsupported_attachment_type`). Attachments can open in a new tab on the UI. `<paste>...</paste>` blocks `<=10`, non-nesting. Pre-DAG clarification/Tor/cloud confirmation prompts run without timeout (`timeout=None`, `9039aae`). Outgoing `request` messages carry `account` checked immediately before wallet signing (`FIX75` `C-3`). |
| `answer` | `id`, `value`, `text?` (`1..500` chars) | Matches active question only. Button questions reject extra `"text"`; free-text clarification accepts `{"value":"__text__","text":...}` or `{"value":"Cancel request"}`. |
| `stop` | `id` | Matches either `prompt_id` (queued/starting) or `run_id`. Cancels active question/request (`cancel` sent to page) and aborts run. |
| `wallet_pending` | `id` | Sent right before calling `sendTransaction` / `signTypedData` so timeouts distinguish `approval_timeout` vs `wallet_no_answer`. |
| `result` | `id`, `status` (`success\|reverted\|rejected\|pending\|error`), `hash?`, `block_number?` (int >=0), `block_hash?`, `receipt?`, `signature?`, `error?` | Final statuses (`success`, `reverted`, `rejected`) cached in LRU (`MAX_STORED_RUNS = 20`) keyed by `(run_id, node_id, SignRequest)`. `block_number` sets `SyncedRpcClient` minimum block barrier. |
| `setup` | Strict `_SETUP_KEYS` (30 keys) | PIN-gated. Saves planner, cloud/local models, API keys (to OS keystore), zkAPI ticket redemption, `network_mode`, `own_ip_fallback`, `receipt_source`, `ask_before_every_signing`, `permit_expiry_seconds`, `policy_caps`, `auto_approve_limit`, `address_book` (per `address_book_chain_id`), `add_token`/`remove_token`, `search`/`search_api_key`. Replies with `setup_result` + refreshed `hello`. |
| `defaults` | Subset of `rpc`, `model`, `cloud_model`, `exchange`, `search`, `rpc_verify`, `preview`, `reader` | PIN-gated. Persists composer dropdown/toggle choices (`*_default` + `page_defaults`) to settings JSON; replies with `defaults_result`. |
| `list_models` | `request_id`, `target`, `api_key?`, `option_id?` | PIN-gated. Fetches live models from provider / llama-server / zkAPI price list (respecting Tor/`tor:false` rules). Replies `model_list`. |
| `token_lookup` | `request_id`, `chain_id`, `address` | PIN-gated. Reads `eth_getCode`, `symbol()`, `name()`, `decimals()` via configured RPC. Replies `token_info`. |
| `pong` | — | Optional keepalive response to `ping`. (`internet_check` removed in `FIX62b`/`FL-087`; offline demo banner uses browser online/offline events via `FIX77`). |

---

## 3. Server -> Client Messages (`"v": 1`)

- **`hello`:**
  - When locked: `{"v":1,"type":"hello","locked":true,"pin_configured":true|false}` (withholds all settings, models, RPCs, address book, caps).
  - When unlocked: adds `cloud_reader_available`, `cloud_setup` (`models` incl. zkAPI `tickets: {active, spent_recent, spent_total, window_seconds, key_expires_at?, key_cost?}`, `tokens` per chain, `page_defaults`, `address_books`, `policy_caps`, `auto_approve_limit`, `network`, `helios_available`, etc.).
- **`status` (`phase`: `tagging | planning | checking | running | done | error`):**
  - `tagging`: `{"manifest": [...]}` + optional `"warnings"` (`hidden_text_ignored`, `unclear_text_ignored`, `reader_cloud`, `extractor_not_local`, `secret_removed`, `suspicious_text_removed`) + `"display_names": {"0x...": "Name"}` (`FIX48`).
  - `planning`: `{"nodes": [...], "model": "local"|"cloud", "complexity": int, "clarification_round"?: 1..5}`.
  - `checking`: `{}` or `{"warnings": ["extractor_not_local"]}`.
  - `running`: `{"id", "status", "output"|"error", "source"?: "document"|"web"}` or `{"warnings": [...]}`.
  - `done`: `{"run_id", "rows": [...], "egress": {"records": [...], "local_model_calls": int}, "display_names": {...}}`.
  - `error`: `{"module", "code", "message", "hash"?, "egress"?}`.
- **`question`:** `{"v":1,"type":"question","id":"run-1:q1","text":"...","options":[...],"input"?:"text"}` — used for `ask_user`, clarification, `"Run this plan?"`, cloud escalation approval, `"Use my IP for this prompt"`, and Helios non-Tor confirmation. Runs without timeout (`timeout=None`, `9039aae`).
- **`request`:** `{"v":1,"type":"request","id":"run-1:n6","kind":"transaction"|"typed_data","chain_id":int,"summary":str,"display":{...},"tx"| "typed_data":{...}}`. Carries `account` checked immediately before wallet signing (`FIX75` `C-3`).
  - `display.summary`: `title`, `lines`, `line_math` (multi-step `math` chains capped at 12 entries), `sources`, `authorises`, `auto_approved` (strict `bool`; `true` skips Approve/Deny click while still showing card), `display_names` (`FIX48`).
  - Time markers `<:days_until:SECONDS>` / `<:date_from_now:SECONDS>` only emitted by trusted `get_permit2_expiry_time` (`display='yes'`); stripped from all untrusted doc/web text.
- **`cancel`:** `{"v":1,"type":"cancel","id":"run-1:n6"}` — sent on `DEFAULT_REQUEST_TIMEOUT_SECONDS = 300.0` or `stop`; browser increments `activeSeq` and ignores late wallet settlements (showing a persistent copyable tx-hash Notice if an abandoned `sendTransaction` later mined).

---

## 4. Egress Records & Per-Run Record Schema

- **Egress record (`app/egress.py`, max `50` records/run, `sent` truncated at `20,000` chars):**
  - Kinds: `cloud_model`, `zkapi_station`, `search`, `web_page`, `rpc`, `consensus_rpc`, `dns`, `wallet_broadcast`, `wallet_rpc`, `redirect` (`FIX74`).
  - `EgressRecorder` replaces the bulky 30–40 KB fixed planner prompt with a 1-line summary/length note (`FIX63`).
  - Adds `kind="redirect"` for cross-host redirects (`FIX74`), drops `dns` rows on blocked/failed requests (`FIX74`), and exempts known tx hashes & URL paths (`/tx/`, `/block/`, `/address/`) from key redaction (`FIX79`).
  - Each record includes `kind`, `host`, `purpose`, `sent` (placeholders unmasked, secrets redacted), `route` (`"tor"` / `"own_ip"` / `"wallet"` / `"direct"`), and optional `unencrypted: true` (e.g. `http://` Nimbus beacon).
  - With Tor active, `dns` rows for Tor-routed (`socks5h://`) hosts are suppressed because DNS resolves inside Tor; local-only loopback calls increment `local_model_calls` instead of adding egress records.
- **Run record (`app/run_record.py`, `evidence/attack_suite_v1/RUN_RECORD.md`):**
  - Written when `run_record_dir` is set or downloaded via `"Save run record"` (`WhatLeftPanel.tsx`).
  - Schema: `"run_record/1"`, recording `id`, `mode`, `outcome`, `request`, `plan`, `nodes`, `questions`, `signing_cards`, `signed`, `egress`, `warnings`, `errors`, `logs`. Structural metadata fields (`schema`, `id`, `started_at`, `mode`) are protected from placeholder scrub collision. Scrubs addresses (`<your_account>`) and writes atomically `0o600` (`FIX76`).
- **AutoApprover session totals (`FIX54`):**
  - `AutoApprover._session_totals` is keyed per `(account.lower(), chain_id)` to isolate spending limits across different wallets and networks.
