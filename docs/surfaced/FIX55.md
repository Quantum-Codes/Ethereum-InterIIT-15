# FIX55: OS keystore for secrets — Report

Date: 2026-12-01

## 1. Secret & Sensitive-Value Inventory

| Item | Where used / stored | Decision | Rationale |
| --- | --- | --- | --- |
| Cloud LLM API keys (`ACCESS_LAYER_LLM_API_KEY`, `ACCESS_LAYER_OPENAI_API_KEY`, `ACCESS_LAYER_XAI_API_KEY`, `ACCESS_LAYER_ANTHROPIC_API_KEY`) | `app/session.py` (`load_settings`, `apply_page_setup`, `list_models_for_page`), `examples/app_settings*.json` | **OS keystore** (`keyring`, service `"access-layer"`, entry = env var name) | Long-lived bearer credentials; small strings fit comfortably in all OS keystores. |
| Search API key (`TAVILY_API_KEY`) | `app/session.py` (`_parse_search_options`, `apply_page_setup`), `examples/app_settings*.json` | **OS keystore** (entry `"TAVILY_API_KEY"`) | Same as cloud LLM keys; pasted/cleared in Settings. |
| Remote RPC API keys (`ANKR_API_KEY`, `DRPC_API_KEY`, plus any custom `api_key_env` in `app_settings.json`) | `app/session.py` (`_parse_rpc_options`), `examples/app_settings*.json` | **OS keystore** (entry = env var name) | Long-lived API keys; migrated from `.env` on start when present. |
| 6-digit PIN hash (`KIBO_PIN_HASH`, previously `.pin.key`) | `app/session.py` (`AppSession.__init__`, `apply_pin_auth`) | **OS keystore** (entry `"KIBO_PIN_HASH"`, same PBKDF2-SHA256 format) | Removes the copied-file offline brute-force path against `.pin.key`. |
| zkAPI tickets (`.zkapi_tickets.json` and `.zkapi_tickets.json.pending.json`) | `app/oa_tickets.py`, `app/session.py` (`_extract_ticket_secrets_from_file`, `_redeem_zkapi_ticket_code`) | **Encrypted file on disk (AES-256-GCM) with a random 256-bit key in OS keystore** (entry `"ZKAPI_TICKETS_FILE_KEY"`) | Ticket files hold bearer secrets worth money and can be several KB, exceeding Windows Credential Manager's ~2.5 KB per-secret limit. |
| `ZKAPI_TICKETS_FILE` | `app/session.py`, `.env` | **Stays as is** (`.env` / env var) | Holds a filesystem path, not a secret. |
| Ephemeral leased zkAPI / OpenRouter key (`ZkApiLlm._active_key`) | `app/session.py` (`ZkApiLlm`) | **Stays as is** (memory only) | Short-lived (~20 min) key, never written to disk. |
| Bridge WebSocket session token (`BridgeServer._session_id`) | `bridge/server.py` | **Stays as is** (memory only) | Ephemeral per-connection `secrets.token_urlsafe(32)`, never written to disk. |
| `approvals_record.json` | `core/approval_record.py` | **Stays as is** (owner-only `0o600` file) | Privacy record of past approvals/permits, not a secret. |
| Run records (`run_record_dir/<run_id>.json`) & stdout logs | `app/run_record.py`, `screening/` | **Stays as is** | Scrubbed placeholders only; no secrets stored. |
| `app_settings.json`, `policy.json`, `address_book*.json`, `ENGLISH_WORDLIST` | `app/session.py`, `screening/prompt_injection.py` | **Stays as is** | Public config / paths; settings loader rejects embedded secrets. |

## 2. Files Changed

- **Added `src/access_layer/app/secrets_store.py`**:
  - `get(name)`, `set(name, value)`, `delete(name)`, `available()` backed by `keyring` (`SERVICE_NAME = "access-layer"`).
  - AES-256-GCM encrypted JSON file helpers (`write_encrypted_json`, `read_encrypted_json`, `is_encrypted_bytes`, `get_or_create_file_key`, `get_file_key`) using `Crypto.Cipher.AES` (`pycryptodome`), binary header `ALENC1\x00\x00` + 12-byte nonce + 16-byte GCM tag + ciphertext, atomically written with `0o600` permissions.
  - Startup migration helpers: `migrate_env_file`, `migrate_pin_file`, `migrate_ticket_file`.
- **Updated `src/access_layer/app/oa_tickets.py`**:
  - `_write_private_json` writes AES-GCM encrypted JSON via `secrets_store.write_encrypted_json` (preserving atomic temp-file + `fsync` + `os.replace` crash-safety for both `.zkapi_tickets.json` and `.pending.json`).
  - `_load_ticket_file` and pending-file resume read transparently via `secrets_store.read_encrypted_json`.
  - `_ticket_bucket` wraps decryption/key errors (`ValueError`) as `TicketRedeemError("tickets_unreadable", ...)`.
  - Updated CLI message in `main()` to mention Settings alongside `.env`.
- **Updated `src/access_layer/app/session.py`** (localized edits to `.env` / API-key / PIN-file / ticket-secret paths only; untouched FIX54 and team-lead areas):
  - Added `_get_api_key` implementing the reading order: shell `os.environ` > OS keystore > `.env`.
  - Updated `load_env_file` so `.env` never overrides a shell env var or a keystore entry.
  - Added `migrate_secrets_on_start(settings_path, env_path)` collecting inventory + settings `api_key_env` names and migrating `.env`, `.pin.key`, and plain zkAPI ticket files.
  - Updated `_parse_llm_settings`, `_parse_rpc_options`, `_parse_search_options`, and `list_models_for_page` to read keys via `_get_api_key`.
  - Updated `_extract_ticket_secrets_from_file` to use `secrets_store.read_encrypted_json` so encrypted ticket tokens remain registered for log/egress redaction.
  - Updated `apply_page_setup` (cloud model keys and Tavily search key) to persist via `_save_api_key_secret` (saves to keystore and removes/comments out any stale `.env` copy; clearing removes from keystore, `.env`, and `os.environ`).
  - Updated `AppSession.__init__` and `apply_pin_auth` to load/migrate/save `KIBO_PIN_HASH` via the keystore (`_load_pin_hash`, `_save_pin_hash`), falling back to `.pin.key` only when no keystore is available.
  - Updated RPC missing-key user-facing error messages to mention saving in the system keystore or `.env`.
- **Updated `src/access_layer/app/__main__.py`**:
  - Calls `migrate_secrets_on_start(settings_path, env_path)` before `load_env_file(env_path)` and `load_settings(settings_path)`.
- **Updated `requirements.txt`**:
  - Added `keyring==25.6.0  # OS keystore for API keys, PIN hash, and ticket file key, FIX55`.
- **Updated `README.md`**:
  - Updated "What is stored on disk" with where keys, PIN hash, and encrypted tickets live, fallback/migration behaviour, and an honest threat-model note on what the OS keystore does and does not protect against.
- **Updated `tests/pytest/conftest.py`**:
  - Added an `autouse=True` fixture (`_isolated_in_memory_keyring`) installing a fresh `InMemoryKeyring(keyring.backend.KeyringBackend)` per test so no test ever reads or writes the real user's OS keystore.
- **Added `tests/pytest/test_fix55_os_keystore.py`**:
  - Full unit/integration coverage for FIX55.
- **Updated existing tests that asserted the old `.env` / `.pin.key` / plaintext-ticket behaviour**:
  - `tests/pytest/test_app.py`: `test_page_setup_keeps_cloud_key_out_of_settings`, `test_pin_auth_first_time_setup_and_blocks_repeat_setup`, `test_pin_hash_migrates_from_legacy_env`.
  - `tests/pytest/test_cloud_providers_and_llama.py`: `test_add_anthropic_from_the_page`.
  - `tests/pytest/test_fix41b_search_key.py`: `test_clear_search_key_removes_it`, `test_pasted_search_key_survives_restart`.
  - `tests/pytest/test_fix43_bridge_pin_session.py`: `test_locked_state_strips_hello_and_refuses_all_other_messages`.
  - `tests/pytest/test_oa_tickets.py`: updated direct `json.loads(out.read_text(...))` reads in 4 test helpers/cases to `secrets_store.read_encrypted_json(...)` (left the 2 Windows `stat.S_IMODE == 0o600` assertions untouched).

## 3. Fallback and Migration Behaviour

- **Fallback (no usable keystore):**
  - Detects `keyring.backends.fail.Keyring`, null backends, missing `keyring`, or any `KeyringError` / backend exception.
  - Emits one `WARNING` log line per process: `"No system keystore found; your keys are kept in files on this computer."`
  - Keeps prior file-based behaviour unchanged: API keys saved to `.env`, PIN hash saved to `.pin.key`, zkAPI tickets written as owner-only plain JSON, and startup migration does nothing.
- **Startup migration (when keystore is available):**
  - `.env`: copies each inventoried secret (plus any custom `api_key_env` in `app_settings.json` and `KIBO_PIN_HASH`) into the keystore, reads it back to confirm, and only then replaces that line in `.env` with `# <NAME> moved to the system keystore`. Non-secret lines (e.g. `ZKAPI_TICKETS_FILE`, unrelated vars, comments) are preserved.
  - `.pin.key`: copies valid PBKDF2 hash to keystore under `KIBO_PIN_HASH`, reads it back to confirm, and only then deletes `.pin.key`.
  - Plain zkAPI ticket files (`.zkapi_tickets.json` and `.pending.json`): encrypts to a temp file with the keystore-held 256-bit key, reads back both the keystore key and the temp file to decrypt and verify equality, and only then atomically replaces the plain file.
  - If any write or read-back fails, the original plain file/entry is left untouched and a warning is logged.

## 4. What the User Sees

- **Normal operation (keystore available):** Pasting/clearing API keys in Settings and setting/verifying the 6-digit PIN work identically in the UI, but secrets are kept in the OS keystore instead of `.env` / `.pin.key`, and zkAPI ticket files on disk are AES-256-GCM ciphertext rather than plaintext JSON.
- **Headless / no-keystore fallback:** The app logs `"No system keystore found; your keys are kept in files on this computer."` once and continues working with `.env`, `.pin.key`, and plain ticket files. (No existing generic setup-warnings channel exists on the page, and `bridge/server.py` / `web/src/bridge.ts` were off-limits due to concurrent FIX54 edits.)
- **Missing-key error messages:** Mention saving the key in the system keystore or `.env` (and Settings for zkAPI tickets).

## 5. Tests & Check Results

- **`tests/pytest/test_fix55_os_keystore.py`:** 7 passed (save/read/clear API key via Settings, shell > keystore > `.env` reading order, PIN set & verify via keystore, encrypted ticket file round-trip + tamper rejection, startup migration of `.env` / `.pin.key` / plain tickets, read-back failure safety leaving old copies intact, and `fail.Keyring` fallback warning once).
- **Full `pytest` suite (`.venv/Scripts/python.exe -m pytest -q --tb=short`):** **1445 passed, 12 failed** (0 failures caused by FIX55):
  - **4 known pre-existing failures listed in spec:**
    - `tests/pytest/test_oa_tickets.py::test_redeem_end_to_end_writes_oa_sdk_ticket_file` (Windows `0o600` stat mode; ticket encryption itself passes)
    - `tests/pytest/test_oa_tickets.py::test_crash_after_server_signs_resumes_without_reusing_the_code` (Windows `0o600` stat mode; encrypted pending resume passes)
    - `tests/pytest/test_local_timeout_and_helios_check.py::test_helios_check_binary_that_cannot_run`
    - `tests/pytest/test_local_timeout_and_helios_check.py::test_helios_check_working_binary`
  - **5 concurrent FIX54 tests (not touched):**
    - `tests/pytest/test_fix54_redirects_account_switch_and_stop.py` (`test_c15_account_change_while_prompt_queued_cancels_and_never_plans`, `test_c15_auto_approve_totals_scoped_by_account_and_chain_and_survive_reconnect`, `test_stop_while_queued_before_run_starts_cancels_prompt`, `test_stop_during_signing_step_build_prevents_signing_and_auto_approve`, `test_stop_after_broadcast_still_watches_and_reports_receipt`)
  - **3 unrelated pre-existing / other-session failures (not touched):**
    - `tests/pytest/test_fix50_sushiswap.py::test_one_model_matches_parts_bytes` (CRLF/LF line-ending diff on Windows)
    - `tests/pytest/test_front.py::test_fix6_prompt_literal_rule_and_zero_example`
    - `tests/pytest/test_settings_save_and_persist.py::test_every_setting_saves_over_the_bridge_and_survives_a_restart` (`planner_mode`: `'cloud' == 'local'`)
- **Frontend build (`npm --prefix web run build`):** Passed (`tsc --noEmit && vite build` exited 0).

## 6. Anything Not Done

- No new page-level banner was added for the no-keystore fallback notice because `bridge/server.py` and `web/src/bridge.ts` are currently being edited by FIX54 and no existing setup-warnings slot exists in `runtime_setup`; the notice is logged once at `WARNING` level as specified.
- Did not run migration against the real repository `.env` or real user OS keystore (per spec rules).
