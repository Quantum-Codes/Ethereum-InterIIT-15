# FIX41B: paste the Tavily API key on the page

Team lead, 29 Nov 2026. Builds on FIX41 (commit `c0799a4`, `docs/specs/FIX41_search_providers.md`). The
page must have a place to paste the Tavily key, like the existing cloud-model key in
Settings -> AI Model Engine. Copy that mechanism exactly; do not invent a new one.

Read first: `src/access_layer/app/session.py` (the `setup` message handler around `clear_api_key` /
`new_secret`, `_cloud_setup_models`, how the saved settings file has `api_key` popped before writing,
`_secret_values`), `src/access_layer/bridge/server.py` (`_SETUP_KEYS`, `cloud_setup` in hello,
`_sanitize_search_options`), `web/src/components/SettingsCenter.tsx` (the AI Model Engine key field),
`web/src/App.tsx` (the "API key not set up" guard box, `hasConfiguredApiKey`), `web/src/bridge.ts`,
`web/src/state.ts`, `web/src/types.ts`, and FIX41's search option code.

## Behaviour

1. **Setup message:** accept two new optional fields in the existing `setup` message (add them to
   `_SETUP_KEYS`): `search_api_key` (string, the key) together with `search` (the option id it is for),
   and `clear_search_api_key: true` with `search`. Only options of kind `tavily` accept a key; others ->
   `bad_setup`. Same validation as the model key: one line, no CR/LF/NUL, at most 4096 chars, trimmed.
2. **Storage: memory only.** Keep the pasted key in the running app session only. Never write it to the
   settings file (if the settings save path writes search options, pop any key field first, as it does
   for model keys), never send it back to the page, never log it. Add it to `_secret_values` (redaction)
   the moment it is set, so logs, egress records, run records and error texts scrub it. Clearing removes
   it from use (it may stay in the redaction set).
3. **Precedence:** a pasted key wins over `TAVILY_API_KEY`; clearing it falls back to the env var if set.
4. **Availability:** after a key is set or cleared, the page must see the Tavily option's `available`
   change without restarting (re-send hello / provider options the same way the cloud setup does). Add
   `has_key: true|false` per tavily option in hello (a boolean only, never the key or any part of it).
5. **Page:**
   - Settings: a "Web Search" section next to "AI Model Engine": for each tavily option, a password-type
     input (autocomplete off), a Save button and a Clear key button, and a status line ("Key set (this
     session only)" / "Using TAVILY_API_KEY from the environment" / "No key"). The input clears after
     saving; the page never displays the key again.
   - When Tavily is chosen in the "Web search" dropdown and has no key, show the same kind of
     "API key not set up -> Set up API key" guard box the cloud model uses, opening the new section.
   - Keep light and dark themes working.
6. README: one sentence in the search provider section: the key can be pasted in Settings -> Web Search
   (kept in memory for this run of the app only) or set as `TAVILY_API_KEY`.

## Tests to write FIRST (new `tests/pytest/test_fix41b_search_key.py`)

1. A `setup` message with `search: "tavily"` and a fake key makes the Tavily option `available: true`,
   `has_key: true` in the next hello, and the next Tavily search sends `Authorization: Bearer <that key>`.
2. The key never appears in: hello, any bridge message to the page, captured logs, egress records, the run
   record file, or the settings file after a settings save.
3. `clear_search_api_key` with no env var -> `available: false`, `reason: missing_api_key`; with the env
   var set -> falls back to the env key.
4. A key for a non-tavily option, a multi-line key, a non-string key -> `bad_setup`.
5. Pasted key overrides the env var.

## Checks and rules

```
.venv/Scripts/python.exe -m pytest -q --tb=short     # 1014 pass before FIX41B
npm --prefix web run build
cd evidence/attack_suite_v1 && ../../.venv/Scripts/python.exe harness/run_suite.py --validate && ../../.venv/Scripts/python.exe harness/run_suite.py --out results/after_fix41b
```
Compare every attack case with `results/before_fix39`: all must keep status and outcome.
Edit only `src/access_layer/**`, `web/**`, `tests/pytest/test_fix41b_search_key.py`, `README.md`, and the report
`docs/surfaced/FIX41B.md`. Never write a real key anywhere (tests use `tvly-TEST...`). No git, no
installs, no network, no deleting files you did not create. Report: files changed, tests before/after,
attack suite comparison, anything not done.
