# Surfaced Items — APP2

Per [`docs/specs/COMMON.md`](../specs/COMMON.md) Rule 7 and [`docs/specs/APP2_attachments_app.md`](../specs/APP2_attachments_app.md), every interpretation, missing dependency setting, unvalidated page input, default decoder limitation, and attacker-controlled value that can reach the user's screen is recorded here.

---

## 1. WebSocket single `max_size` vs per-message limits
- **Where:** `src/access_layer/bridge/server.py` (`MAX_PROMPT_MESSAGE_BYTES`, `BridgeServer.start`, `BridgeServer._on_message`)
- **What was interpreted:** `websockets.asyncio.server.serve(..., max_size=...)` only accepts a single frame limit per connection. We set `serve(..., max_size=MAX_PROMPT_MESSAGE_BYTES)` (`5 * (((2 * 1024 * 1024 + 2) // 3) * 4) + 64 * 1024 = 14,046,556` bytes), and inside `BridgeServer._on_message` we continue to enforce `MAX_MESSAGE_BYTES = 64 * 1024` UTF-8 bytes for all non-`prompt` messages (`hello`, `answer`, `stop`, `result`, `pong`), dropping oversized non-`prompt` messages.
- **Alternative:** Enforcing 64 KiB on non-`prompt` messages only after JSON parsing means `json.loads` still parses non-`prompt` frames up to `14,046,556` bytes before dropping them; if strict pre-parse 64 KiB framing is required for control messages, prompts would have to use a separate channel or chunked transfer.

## 2. `prompt` validation order and error-code choices
- **Where:** `src/access_layer/bridge/server.py` (`BridgeServer._on_message`, `_parse_prompt_attachments`)
- **What was interpreted:**
  - `paste` attachments exceeding `200,000` characters return `detail.code = "attachment_too_large"` (same code as `doc` decoded size > 2 MiB), rather than `"bad_prompt"`.
  - `"attachments": null` is rejected with `"bad_prompt"` (only omitting `"attachments"` or supplying a JSON array is accepted).
  - Top-level unknown fields or non-string/empty `id` / non-string `text` return `"bad_prompt"` before checking `not_connected` / `busy`; `not_connected` and `busy` are checked before base64-decoding `attachments` so an idle or disconnected abuse message cannot trigger 10+ MiB base64 decoding.
  - MIME strings are stripped of outer whitespace and must be non-empty (`mime.strip()`), keeping any parameters such as `; charset=utf-8`.

## 3. `webfetch` settings missing from `PolicyConfig`
- **Where:** `src/access_layer/app/session.py` (`AppSession.__init__`), `src/access_layer/core/policy_config.py`, `docs/specs/APP2_attachments_app.md` §3.6
- **What was interpreted:** `APP2` §3.6 instructs wiring `fetch_url` and `search` from `access_layer.webfetch` *"configured from the policy settings (read how `webfetch` expects to be configured; if a setting it needs does not exist, leave that callback `None` and surface it)"*. `PolicyConfig` currently has **no** `webfetch` fields (no proxy URL, search provider name, fetch timeout, or max response bytes). Because `webfetch.make_fetcher(proxy=None, timeout=15, max_bytes=2_000_000)` and `webfetch.SEARCH_PROVIDERS.get("duckduckgo").search` operate with safe defaults when no proxy is configured, `AppSession` defaults `fetch_url` to `make_fetcher()` and `search` to `SEARCH_PROVIDERS["duckduckgo"].search` (and allows callers/tests to override or explicitly pass `None`) so `websearch` can execute rather than always failing with `missing_context`.
- **Action needed:** Confirm whether `PolicyConfig` should later gain `webfetch` configuration fields (e.g., `search_provider`, `fetch_proxy`, `fetch_timeout_s`, `fetch_max_bytes`), or whether `make_fetcher()` defaults should remain unconditional in `AppSession`.

## 4. What `default_doc_text` lets through that a visibility filter would remove
- **Where:** `src/access_layer/app/session.py` (`default_doc_text`)
- **What happens:** For `text/plain`, `text/markdown`, and `text/csv`, `default_doc_text` strictly UTF-8 decodes the raw bytes and passes the entire decoded string unchanged to `ToolContext.attachments` and the extractor (`front.make_extractor`). Unlike a visibility filter:
  - Invisible / deceptive Unicode characters pass through unstripped: zero-width characters (`U+200B..U+200D`, `U+FEFF`), bidirectional control overrides (`U+202A..U+202E`, `U+2066..U+2069`), soft hyphens, and C0/C1 control characters or ANSI terminal escapes.
  - Markdown/CSV syntax that a human viewer might not notice as "visible body text" passes through verbatim: HTML comments (`<!-- ... -->`) inside `.md`, Markdown reference link definitions / hidden URLs, CSV formula cells, and whitespace-padded text.
  - MIME charset parameters (e.g. `text/plain; charset=iso-8859-1`) are ignored after splitting on `;`; non-UTF-8 bytes fail with `bad_attachment_encoding` instead of transcoding.
  - `text/html` is rejected (`unsupported_attachment_type`) specifically because `default_doc_text` cannot filter hidden DOM/CSS/script text (`APP2` §2).

## 5. Page inputs that `BridgeServer` does not validate
- **Where:** `src/access_layer/bridge/server.py`, `src/access_layer/app/session.py`
- **What is not validated at the bridge/app layer:**
  1. **MIME type vs actual bytes:** `BridgeServer` accepts any non-empty `mime` string and `AppSession.default_doc_text` trusts it without sniffing file magic bytes (e.g. `%PDF-` header inside `text/plain` fails only on UTF-8 decoding or passes if ASCII-clean).
  2. **Empty attachments:** A `paste` with `text: ""` or a `doc` with `data_b64: ""` (`b""`) passes protocol validation; `doc_search` later rejects empty attachments at runtime with `empty_attachment`.
  3. **`U+FFFC` vs `paste` count mismatch:** Not validated in `BridgeServer`; accepted into `BridgePrompt` and deferred to `front.tag_request` inside `AppSession`, which raises `ModuleError("front.tagger", "paste_marker_mismatch")`.
  4. **`prompt.text` length alone:** Individual `prompt` text has no standalone character cap smaller than `MAX_PROMPT_MESSAGE_BYTES` (~14 MB when no docs are attached).
  5. **Custom `doc_text` output:** When an external PDF visibility filter is injected via `doc_text`, `AppSession` only verifies that the return value is a `str`, not its length or sanitization properties.
  6. **Unknown `detail` shapes from `planner` / custom callbacks:** `dag_nodes` and `status` forward `plan_res.used` / `plan_res.complexity` as supplied by `planner`.

## 6. Attachment-author text that can reach the user's screen
- **Where:** `src/access_layer/app/session.py` (`_emit_report_nodes`, `_build_done_detail`), `src/access_layer/tools/doc_search.py`, `src/access_layer/policy/summaries.py`
- **What raw data is blocked:** Raw attachment bytes (`BridgeAttachment.data`), raw attachment text (`BridgeAttachment.text`, `tagged.attachments`), and `doc_text` return values are excluded from `repr` and are never written to logs, `status` `tagging`/`planning`/`checking`/`error` payloads, or `ModuleError` messages/details created by `bridge` or `app`.
- **What attacker-controlled values *can* appear on screen:**
  1. **Validated extractions in approval summaries (`SignRequest.display["summary"]`):** Arguments extracted by `doc_search` (`address`, `amount`, `amount_sum`, `currency`, `yes_no`, or `text`) and passed into signing tools appear in `summary.lines` and `summary.authorises` (including `Sum of: ...` breakdown lines for `amount_sum`), always tagged with origin `from document` / `from pasted text` and `[UNTRUSTED]`. Because `doc_search(..., "text", ...)` permits short extracted strings (`front.extractor.validate_answer`), an attacker-authored substring matching that validation can appear in a signing card's extra arguments if a tool accepts it, though tagged `[UNTRUSTED]`.
  2. **Tool outputs in `status` `"running"` and `"done"`:** `_emit_report_nodes` and `_build_done_detail` send `_json_safe(report.outputs[sid])` to the page for every node so the run timeline and summary table can show results. Any value returned by `doc_search` (for instance an extracted `address`, `amount`, or `text` string) is visible in that node's output row on screen.
  3. **Custom `doc_text` error messages:** If an externally injected PDF `doc_text` raises a `ModuleError`, `AppSession.run_once` forwards its scrubbed `exc.message` in `status` phase `"error"` — that external implementation must ensure it does not echo raw PDF text into its `ModuleError.message`.

## 7. `AppSession` `extractor_locality` and `cloud_llm: null` choices
- **Where:** `src/access_layer/app/session.py` (`load_settings`, `AppSession.__init__`, `AppSession._execute_prompt`)
- **Details:**
  - `load_settings` accepts `"cloud_llm": null` as omitted (`None`), sets defaults `cloud_threshold = 10` (rejecting booleans or integers `< 1`), and `allow_remote_extractor = False` (rejecting non-booleans).
  - `AppSession` defaults `llm_is_local = True` so unit tests injecting fake `llm` callables work without settings files; `python -m access_layer.app` computes `llm_is_local = _is_loopback_url(settings.llm.base_url)`.
  - Note an existing asymmetry with `front/llm.py`: `AppSession` checks loopback hosts `{127.0.0.1, localhost, ::1}` (the same allowlist used in `runner` and `APP1`); if a DAG has `doc_search(<doc_1>, ...)` without any prompt attachments, `check_dag(..., attachments=set(tagged.attachments))` rejects the unknown `<doc_1>` before the post-`check_dag` locality check runs, whereas prompt attachments are rejected *before* calling `doc_text`/`tagger`/`planner` and `websearch` is rejected *before* calling `run_dag`/`extract`.

## 8. Items untested in this run (no shell commands per Rule 8 + no live external services)
- All modified and new tests in [`tests/pytest/test_bridge.py`](../../tests/pytest/test_bridge.py), [`tests/pytest/test_app.py`](../../tests/pytest/test_app.py), and [`tests/pytest/test_runner.py`](../../tests/pytest/test_runner.py) were written without executing `pytest` (Rule 8 forbids shell commands in this task).
- Live end-to-end execution with the React page (`web/`), an injected external PDF visibility filter via `doc_text`, a real loopback llama.cpp / Ollama model, Gemini `cloud_llm`, and live DuckDuckGo web fetching could not be executed offline.
