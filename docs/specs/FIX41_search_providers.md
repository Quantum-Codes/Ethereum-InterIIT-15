# FIX41: choose the web search provider (DuckDuckGo, SearXNG, Tavily) from the page

Team lead, 29 Nov 2026. Today every `websearch` with a question uses DuckDuckGo's HTML page
(`src/access_layer/webfetch/search.py`, `_default_search()` in `src/access_layer/app/session.py`). Add two
more providers and let the user pick one on the page before a run, exactly like the RPC, model and
exchange dropdowns (FIX31, FIX34). The choice comes ONLY from the page, never from the prompt text.

Read first: `AGENTS.md`, `docs/specs/COMMON.md`, `docs/specs/FIX31_provider_choices.md`,
`docs/specs/FIX34_sushiswap_exchange.md` (the pattern to copy), `src/access_layer/webfetch/search.py`,
`src/access_layer/tools/websearch.py`, `src/access_layer/app/session.py` (`_parse_exchange_options`,
`_default_search`, `_search_endpoint_url`, egress recording), `src/access_layer/bridge/server.py`
(`exchange_options` in hello, `exchange` in `_PROMPT_KEYS`), `web/src/components/ComposerPanel.tsx`
(`exchange-select`), `web/src/bridge.ts`, `web/src/state.ts`, `web/src/types.ts`.

## 1. Settings (part A)

New optional settings keys, parsed like `exchange_options`:
```json
"search_options": [
  {"id": "duckduckgo", "label": "DuckDuckGo (no key)", "kind": "duckduckgo"},
  {"id": "searxng-local", "label": "SearXNG (local)", "kind": "searxng", "url": "http://127.0.0.1:8888"},
  {"id": "tavily", "label": "Tavily (API key)", "kind": "tavily", "api_key_env": "TAVILY_API_KEY"}
],
"search_default": "duckduckgo"
```
- `kind` is one of `duckduckgo`, `searxng`, `tavily`. Unknown fields, unknown kinds, duplicate ids, a
  default that matches no id: `bad_settings`.
- `searxng` requires `url`: `http://` only for loopback hosts (127.0.0.1, localhost, ::1), otherwise
  `https://`. It takes no key.
- `tavily` requires `api_key_env` (default `TAVILY_API_KEY`). The key is read from the environment ONLY,
  never from the JSON (the existing `key_in_settings_file` check must keep refusing a key in the file).
  Add the key to the secret-redaction set (the same set that holds the Gemini and RPC keys), so it is
  scrubbed from logs, egress records, run records and error messages.
- Absent `search_options`: behave exactly as today (DuckDuckGo only, nothing new in hello).
- Do not fail at start-up when `TAVILY_API_KEY` is unset: mark that option unavailable in hello
  (`"available": false, "reason": "missing_api_key"`) so the page greys it out; a run that selects it
  anyway refuses with `missing_api_key`.
- Add the three options above to `examples/app_settings.json` and `examples/app_settings.cloud.json`,
  default `duckduckgo`.

## 2. Providers (part A, `webfetch/search.py`)

Both new providers implement the existing `SearchProvider` protocol (`name`, `endpoint`, `search(query) -> str`)
and return plain text in the same shape the DuckDuckGo provider returns, so the rest of `websearch`
(screening, cleaning, extractor, validation, UNTRUSTED labels, name-in-query rules) is unchanged.
- **SearXNG:** `GET {url}/search?q=<urlencoded>&format=json` (needs `formats: [html, json]` in the user's
  SearXNG settings; say so in the README). Use the `results` list: title, url, content. Cap at 8 results.
  HTTP 403 on `format=json` -> `ModuleError("webfetch.search", "search_unavailable", "SearXNG JSON output
  is disabled ...")`; connection refused -> `search_unavailable` ("SearXNG is not running at ...").
- **Tavily:** `POST https://api.tavily.com/search`, header `Authorization: Bearer <key>`,
  `Content-Type: application/json`, body `{"query": q, "search_depth": "basic", "max_results": 5,
  "include_answer": false, "include_raw_content": false}`. Use `results[]` (`title`, `url`, `content`).
  401/403 -> `search_unavailable` ("Tavily rejected the API key"), 429 -> `search_unavailable`
  ("Tavily rate limit"), never echoing the key or the raw body. Basic search costs one credit per query.
  Check these field names against Tavily's API reference if available offline in your knowledge; if a
  name differs, use the documented one and note it in your report. Use the existing fetch/HTTP helper
  and its timeouts and proxy setting; no new dependency (no `tavily-python`).
- All network access goes through an injectable callable so tests use fakes. NO real network in tests.

## 3. Run path, bridge, egress (part A)

- Bridge hello carries `search_options` (id, label, kind, available, reason; never url or key) and
  `search_default`. Prompt messages accept `search` (an id) in `_PROMPT_KEYS`; unknown id -> refuse
  `bad_prompt` like `exchange`. Not choosing = `search_default`.
- The run uses the chosen provider for every `websearch` with a question (URL fetches are unchanged).
- The "What left this computer" egress records name the provider and its host (`html.duckduckgo.com`,
  the SearXNG host, `api.tavily.com`) and the exact masked query, as today for DuckDuckGo.
- FIX28/29/30 (no contact names in queries, the ask-before-search question) apply to every provider:
  check that the checks run before the provider is called, whichever provider it is.

## 4. Page (part B, `web/` only)

- Parse `search_options` / `search_default` from hello (tolerate absence: no dropdown, as today).
- Add a "Web search" dropdown next to the exchange dropdown in `ComposerPanel.tsx`, same styling and
  behaviour; unavailable options greyed out with a short reason ("needs TAVILY_API_KEY"). Send the chosen
  id as `search` in the prompt message.
- The egress panel already lists searches; make sure it shows the provider label for the search rows.
- Keep both light and dark themes working.

## 5. README (part A)

- Settings section: the new keys, the env var, SearXNG's `formats: [html, json]` requirement.
- Provider table ("who sees what / what if it goes away"), one row each:
  - DuckDuckGo: sees the masked query and the user's IP; may answer with a bot check (`search_blocked`).
  - SearXNG (local): a metasearch proxy on the user's machine; it still forwards the query to the
    upstream engines it is configured for (they see the query and the user's IP, no cookies/profile);
    no key, no account; if it is down, pick another provider.
  - Tavily: sees the masked query and the API key, so every query is linkable to the user's Tavily
    account; costs credits; if the key is missing or rejected the search refuses, it never falls back to
    another provider silently.

## 6. Tests to write FIRST (part A: new `tests/pytest/test_fix41_search_providers.py`)

1. Settings: valid options parse; unknown kind / extra field / duplicate id / bad default / http SearXNG
   on a non-loopback host / a key inside the JSON -> `bad_settings` or `key_in_settings_file`.
2. Tavily: with a fake HTTP callable, the request is POST to `https://api.tavily.com/search` with the
   Bearer header and the basic body; results become the text the extractor reads; 401 and 429 map to
   `search_unavailable` and the error text never contains the key.
3. SearXNG: fake GET to `{url}/search?...&format=json`; results parsed; 403 and connection refused map to
   `search_unavailable`.
4. hello: options with availability; Tavily `available: false` when the env var is unset; url and key
   never in hello.
5. A run with `search: "tavily"` uses the Tavily provider; an unknown `search` id is refused; no `search`
   uses the default.
6. The key is scrubbed: logs, egress records and run records contain no key value.
7. A query with a contact's name is refused/asked before ANY provider is called (FIX28/30), for each kind.
8. Settings without `search_options` behave exactly as before (DuckDuckGo).

## 7. Checks

```
.venv/Scripts/python.exe -m pytest -q --tb=short     # 992 pass before FIX41
npm --prefix web run build
cd evidence/attack_suite_v1 && ../../.venv/Scripts/python.exe harness/run_suite.py --validate && ../../.venv/Scripts/python.exe harness/run_suite.py --out results/after_fix41
```
Compare every attack case with `results/before_fix39` (unchanged through FIX40): every case keeps its
status and outcome.

## 8. Rules

- Part A edits only `src/access_layer/**`, `tests/pytest/test_fix41_search_providers.py`, `examples/app_settings*.json`,
  `README.md`, its report `docs/surfaced/FIX41_A.md`. Part B edits only `web/**` and `docs/surfaced/FIX41_B.md`.
- NEVER write a real API key anywhere (tests use obviously fake values like `tvly-TEST`). No git, no
  installs, no network, no deleting files you did not create.
- Report: files changed, test counts before/after, attack suite comparison, any API field you were unsure
  of, anything not done.
