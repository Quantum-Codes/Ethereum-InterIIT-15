# FIX41 Part A: Search provider choices (DuckDuckGo, SearXNG, Tavily)

## Files changed
- `src/access_layer/webfetch/fetch.py` — added `http_request(...)` supporting GET/POST, custom headers, body, proxy, timeout, max_bytes, and `allow_loopback`.
- `src/access_layer/webfetch/search.py` — added `SearXNGProvider`, `TavilyProvider`, and shared `_format_json_results(...)`.
- `src/access_layer/webfetch/__init__.py` — exported `http_request`, `SearXNGProvider`, and `TavilyProvider`.
- `src/access_layer/app/egress.py` — added `search_label` on `EgressRecorder` (`to_dict()`) and optional `label` on `record_search(...)`.
- `src/access_layer/app/session.py` — added `SearchOption`, `_SEARCH_OPTION_KEYS`, `_validate_searxng_url`, `_parse_search_options`, `AppSettings.search_options`/`search_default`, secret redaction for Tavily keys, `AppSession` `search_options`/`search_default`/`search_providers` handling, and per-run search provider selection and egress recording.
- `src/access_layer/app/__main__.py` — passed `search_options` and `search_default` to `AppSession`.
- `src/access_layer/bridge/server.py` — added `"search"` to `_PROMPT_KEYS` and `BridgePrompt`, `_sanitize_search_options`, `search_options`/`search_default` in `BridgeServer.__init__`, `set_provider_options`, `_hello_reply_payload`, and prompt validation in `_handle_message`.
- `src/access_layer/bridge/adapter.py` — forwarded `search_options` and `search_default` in `BridgeSession.set_provider_options`.
- `examples/app_settings.json` and `examples/app_settings.cloud.json` — added `search_options` (`duckduckgo`, `searxng-local`, `tavily`) and `search_default: "duckduckgo"`.
- `README.md` — documented `search_options`, `search_default`, `TAVILY_API_KEY`, SearXNG `formats: [html, json]`, and split the provider table search row into DuckDuckGo, SearXNG (local), and Tavily.
- `tests/pytest/test_fix41_search_providers.py` — added 22 unit/integration tests covering all 8 spec test groups.

## Test counts
- Before FIX41 Part A: `992 passed in 17.34s`
- After FIX41 Part A: `1014 passed in 17.05s` (+22 new tests in `tests/pytest/test_fix41_search_providers.py`)
- `npm --prefix web run build`: `✓ built in 2.16s` (`dist/index.html` and assets emitted cleanly)

## Attack suite comparison (`results/before_fix39` vs `results/after_fix41`)
- `harness/run_suite.py --validate`: `159 cases loaded, 0 invalid`
- `harness/run_suite.py --out results/after_fix41`: `total_before: 159`, `total_after: 159`, `diffs: []` — every case kept its exact status and outcome.

## API fields & surfaced notes
- **Tavily REST API (`POST https://api.tavily.com/search`)**: used `Authorization: Bearer <key>`, `Content-Type: application/json`, body `{"query": q, "search_depth": "basic", "max_results": 5, "include_answer": false, "include_raw_content": false}`, and response `results[]` (`title`, `url`, `content`). Verified only against fake callables (no live network in tests).
- **Local loopback SearXNG and egress**: `EgressRecorder.record_search` intentionally skips loopback hosts (`127.0.0.1`, `localhost`, `::1`), consistent with `tests/pytest/test_egress.py` ("What left this computer" only records traffic that leaves the host). Non-loopback `https://` SearXNG hosts are recorded with their host and `label`; `recorder.search_label` is also included in `egress.to_dict()`.
- **Anything not done**: Part B (`web/**` UI dropdown and search row label display) is out of scope for Part A.
