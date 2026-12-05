# FIX41B: Paste the Tavily API key on the page

Built against `docs/specs/FIX41B_paste_search_key.md`.

## Files changed

- `src/access_layer/bridge/server.py`:
  - Added `"search"`, `"search_api_key"`, `"clear_search_api_key"` to `_SETUP_KEYS`.
  - Updated `_sanitize_search_options` to emit `has_key: bool` and `key_source: "session" | "env" | "none"` for `tavily` options (never the key or any part of it).
- `src/access_layer/app/session.py`:
  - Added in-memory `_pasted_search_keys` tracking on `AppSession`.
  - Updated `apply_page_setup` to validate `search`, `search_api_key` (non-empty string, single line, no CR/LF/NUL, max 4096 chars, trimmed, `tavily` kind only -> `bad_setup` otherwise), and `clear_search_api_key`.
  - Stored pasted keys in memory only (registered via `_register_secret` for log/egress/run-record/error redaction; never written to `.env`, `os.environ`, or the settings JSON, and never logged).
  - Clearing a pasted key removes it from use and falls back to the configured `api_key_env` environment variable if set.
  - Updated `_publish_provider_options` to include `has_key` and `key_source` for `tavily` options, and re-published provider options whenever a search key is set or cleared.
  - Defensively popped `api_key` / `search_api_key` from any `search_options` entries in `_persist_public_setup`.
- `web/src/types.ts`:
  - Added `hasKey?: boolean` and `keySource?: "session" | "env" | "none" | string` to `SearchOption`.
- `web/src/bridge.ts`:
  - Parsed `has_key` and `key_source` on `search_options` in `hello`.
  - Added `search`, `searchApiKey`, and `clearSearchApiKey` to `sendSetup`.
- `web/src/state.ts`:
  - Updated `pickAvailableSearchId` so a user-selected `tavily` option stays selected across `hello` refreshes even before its key is set.
- `web/src/components/ComposerPanel.tsx`:
  - Allowed `tavily` options to be selected in the "Web search" dropdown even when `!available` so the user can trigger the setup guard box.
- `web/src/components/WebSearchPanel.tsx` (new):
  - Added the Settings -> Web Search panel with per-Tavily-option password input (`autoComplete="off"`), Save and Clear key buttons, status line (`"Key set (this session only)"`, `"Using TAVILY_API_KEY from the environment"`, `"No key"`), and input clearing on save.
- `web/src/components/SettingsCenter.tsx`:
  - Added `"search"` (`"Web Search"`) category right next to `"AI Model Engine"` and rendered `webSearchSlot`.
- `web/src/App.tsx`:
  - Wired `WebSearchPanel` into `SettingsCenter` and added the `"API key not set up"` -> `"Set up API key"` guard box above the composer when a Tavily option without a key is selected in the Web search dropdown.
- `README.md`:
  - Added one sentence in the `search_options` section noting that the Tavily key can be pasted in Settings -> Web Search (in memory for the current run only) or set as `TAVILY_API_KEY`.
- `tests/pytest/test_fix41b_search_key.py` (new):
  - Added 17 test cases covering setup/hello/Bearer header, zero secret leakage across hello/bridge/logs/egress/run records/settings JSON, clearing with and without env fallback, invalid setup rejection (`bad_setup`), and pasted-key override of env var.

## Checks

- **Pytest (before):** `1014 passed` (`.venv/Scripts/python.exe -m pytest -q --tb=short`)
- **Pytest (after):** `1031 passed` in 20.53s (`.venv/Scripts/python.exe -m pytest -q --tb=short`, including 17 new tests in `tests/pytest/test_fix41b_search_key.py`)
- **Web TypeScript & build:** `npx tsc --noEmit` (in `web/`) and `npm --prefix web run build` both exited 0.
- **Attack suite (`evidence/attack_suite_v1`):**
  - `../../.venv/Scripts/python.exe harness/run_suite.py --validate`: `159 cases loaded, 0 invalid`
  - `../../.venv/Scripts/python.exe harness/run_suite.py --out results/after_fix41b`: compared all 159 cases against `results/before_fix39` — 0 diffs (all 159 cases kept their exact status and outcome).

## Anything not done

- No live browser click-through or live Tavily API call was run (all tests and the build ran offline with fake `tvly-TEST-...` keys).
