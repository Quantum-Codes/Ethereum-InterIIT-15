Reflects the code as of the 16 Nov 2026 refresh

# Module Documentation: `app` (`src/access_layer/app`)

## 1. Purpose
`access_layer.app` runs the interactive, browser-driven application loop (`python -m access_layer.app --settings examples/app_settings.json`). It loads and validates `app_settings.json` (local `llm`, optional `cloud_llm`, `cloud_threshold`, and `allow_remote_extractor`, reusing `access_layer.runner`'s RPC, address-book, and policy loaders, and reading LLM API keys strictly from `os.environ`), starts the local WebSocket bridge (`BridgeSession` / `BridgeServer`), prints the wallet bridge URL, waits for a wallet `hello`, and loops over browser prompts (with optional document attachments) one run at a time: decoding attachments via `doc_text`, tagging and planning via `access_layer.front`, static checking (`check_dag(..., attachments=...)`), emitting a non-blocking `extractor_not_local` warning when the extractor uses a remote `llm` unless `allow_remote_extractor` is enabled, executing `dag.executor.run_dag` with `extract`/`fetch_url`/`search`/`attachments`, page questions, and page-based approvals, logging only placeholder transcripts to the terminal, and reporting live progress, errors, and final tables back to the page.

16 Nov additions: settings also accept `cloud_planner_ask` (default `true`), `injection_classifier` (default `null`), and per-model `timeout_seconds` (default 180 for local `llm`, 60 for `cloud_llm`, range 5–900). Ambiguous planner requests may ask up to two screened, free-text clarification answers; each answer is appended to the request and planning restarts from scratch. A second unresolved ambiguity ends with `still_unclear`. Attachments are capped at two, PDFs at 30 pages, and document labels use their current position. The session records external calls in its per-run egress report.

## 2. Files
- `src/access_layer/app/__init__.py`: Re-exports `AppSession`, `AppSettings`, `EgressRecorder`, `LlmSettings`, `MAX_RECORDS`, `MAX_SENT_CHARS`, `default_doc_text`, `extract_host`, `is_loopback_host`, `is_loopback_url`, and `load_settings`.
- `src/access_layer/app/egress.py`: Per-run outbound call recorder (`EgressRecorder`) recording non-loopback `cloud_model`, `search`, `web_page`, and summarised `rpc` entries (capped at `50` records and `20,000` chars per `sent` with `truncated`/`original_length`, never including API keys/headers or resolving placeholders), counting local loopback model calls (`local_model_calls`), and producing safe log summaries (`record_count`, `local_model_calls`, hostnames only).
- `src/access_layer/app/session.py`: Implements `default_doc_text`, `LlmSettings`, `AppSettings`, `load_settings`, and `AppSession` (`start`, `run_once`, `run_forever`, `stop`).
- `src/access_layer/app/__main__.py`: CLI entrypoint parsing `--settings`, `--connect-timeout`, and `--request-timeout`, wiring `access_layer.front` (`make_llm`, `tag_request`, `plan`), `HttpRpcClient`, `BridgeServer`/`BridgeSession`, and `AppSession`.
- `examples/app_settings.json`: Default local-only example settings pointing to `http://127.0.0.1:8545`, `send_eth/address_book.json`, `send_eth/policy.json`, loopback local `llm` (`http://127.0.0.1:8080/v1`, `local-model`), `allow_remote_extractor: false`, and no `cloud_llm`.
- `examples/app_settings.cloud.json`: Optional cloud-enabled example settings adding Gemini `cloud_llm` (`gemini-flash-latest` via `ACCESS_LAYER_LLM_API_KEY`) and `cloud_threshold: 10`.

## 3. Public Interface

### `session.py`
- `default_doc_text(data: bytes, mime: str) -> str`: strictly UTF-8 decodes `text/plain`, `text/markdown`, and `text/csv` (stripping MIME parameters; raising `bad_attachment_encoding` on UTF-8 failure), filters `application/pdf` through `access_layer.visibility.pdf_visible_text` (stripping invisible control chars, failing closed with `pdf_too_many_pages` when `> 30` pages with `details={"pages": n, "max_pages": 30}`, `pdf_rejected` / `pdf_unreadable` / `pdf_no_visible_text`, logging counts and flags without PDF text, and returning `_PdfVisibleText(str)` so counts propagate without altering the `(bytes, mime) -> str` signature), and raises `unsupported_attachment_type` for all other MIME types (including `text/html`).
- `LlmSettings(base_url: str, model: str, api_key_env: Optional[str] = None, timeout_seconds: float = 180)`: validated LLM endpoint metadata.
- `AppSettings(rpc: str, address_book: dict[str, str], policy: PolicyConfig, llm: LlmSettings, api_key: Optional[str] = None, cloud_llm: Optional[LlmSettings] = None, cloud_api_key: Optional[str] = None, cloud_threshold: int = 10, allow_remote_extractor: bool = False, cloud_planner_ask: bool = True, injection_classifier: Optional[str] = None)`: validated app settings whose `__repr__` redacts `api_key` and `cloud_api_key`.
- `load_settings(path: str | Path) -> AppSettings`:
  - Raises `ModuleError("app", "bad_settings")`: missing/unreadable/invalid JSON, missing or unknown settings fields, invalid `llm`/`cloud_llm` fields (including `timeout_seconds` outside 5..900 or non-numeric), non-integer/`< 1` `cloud_threshold`, non-boolean `allow_remote_extractor` / `cloud_planner_ask`, duplicate address-book names colliding after `.strip().lower()`, or blank/non-string `injection_classifier`.
  - Raises `ModuleError("app", "key_in_settings_file")`: secret field (`api_key`, `key`, `secret`, `token`, etc.) anywhere in settings JSON, or raw key placed inside `llm.api_key_env` or `cloud_llm.api_key_env`.
  - Raises `ModuleError("app", "missing_api_key")`: `llm.base_url` or `cloud_llm.base_url` is not loopback (`127.0.0.1`, `localhost`, `[::1]`) and its `api_key_env` is unset or empty.
  - Propagates `ModuleError("runner", "rpc_not_local" | "bad_input_file")` from `access_layer.runner` loaders.
- `AppSession(*, bridge, tagger, planner, llm, rpc, address_book, policy, cloud_llm=None, cloud_threshold=10, allow_remote_extractor=False, cloud_planner_ask=True, llm_is_local=True, doc_text=None, extractor_factory=None, fetch_url=..., search=..., connect_timeout=300.0, run_id_factory=None, write_line=None, secret_values=(), injection_classifier=None)`:
  - Validates `address_book` has no case/space-colliding names on init (`bad_settings`).
  - Calls `bridge.set_cloud_reader_available(cloud_llm is not None)` on init (when supported by `bridge`) so the bridge advertises `cloud_reader_available` on `hello`.
  - When `cloud_llm` is configured and `cloud_planner_ask=True`, prompts the user once per run (`"Use the cloud model for this request?"` with options `["Approve", "Deny"]`) before sending a masked request to `cloud_llm`; `"Deny"` or timeout fails the run with `cloud_declined`.
  - Passes `attachment_names=dict(tagged.attachment_names)` into `ToolContext` and replaces raw `plan_failed` parser details on the wire with `"The model could not plan this request. Try rephrasing it."` after logging locally.
  - `doc_text` defaults to `default_doc_text`, `extractor_factory` defaults to `front.make_extractor`, `fetch_url` defaults to `webfetch.make_fetcher()`, and `search` defaults to `webfetch.SEARCH_PROVIDERS.get("duckduckgo").search` (can also be explicitly overridden or set `None` in tests). Installs `access_layer.screening` log redaction and configures screening vocabulary on startup.
  - Supports per-run `prompt.reader` (`"local"` default, or `"cloud"` when `cloud_llm` is configured; `"cloud"` without `cloud_llm` raises `ModuleError("app", "cloud_reader_unavailable")`). On `"cloud"` runs, builds the `doc_search`/`websearch` extractor from `cloud_llm` for that run (after visibility filtering, secret masking, and injection screening), leaves planner routing unchanged, emits `"reader_cloud"` once on `tagging`, and suppresses `"extractor_not_local"`.
  - Emits non-blocking warnings once per run: `"hidden_text_ignored"` / `"unclear_text_ignored"` (on `tagging` for PDFs or `running` for HTML web pages), `"secret_removed"` / `"suspicious_text_removed"` (on `tagging` or `running`), `"injection_classifier_off"` (on `tagging` when `injection_classifier` is unset), `"reader_cloud"` (on `tagging` when `prompt.reader == "cloud"`), and `"extractor_not_local"` (when `prompt.reader == "local"` and `llm` is non-loopback without `allow_remote_extractor`: on `tagging` for attachments, or on `checking` when the DAG contains `websearch` or `doc_search`), logging codes/counts/flags locally without document/request text.
  - `start() -> str`: verifies `eth_chainId` on `rpc`, starts `bridge`, prints `page_url()`, waits for wallet `hello`, and returns the connected address.
  - `run_once(timeout: Optional[float] = None) -> str`: waits for one `prompt` from `bridge`, executes tagging -> planning -> checking -> running -> done/error, forgets and ends the run in `finally`, and returns `run_id`.
  - `run_forever() -> None`: loops `run_once()` until `bridge.next_prompt()` raises `ModuleError("bridge", "stopped")`, and calls `stop()` in `finally`.
  - `stop() -> None`: stops `bridge`.

### `__main__.py`
- `main(argv: list[str] | None = None) -> int`: CLI entrypoint (`--settings`, `--connect-timeout`, `--request-timeout`); returns `0` on clean stop / `KeyboardInterrupt`, `1` on `ModuleError` (printing scrubbed error to `stderr`).

## 4. Data That Crosses the Boundary
- **Settings JSON (`examples/app_settings.json`)**: `{"rpc": str, "address_book": str, "policy": str, "llm": {...}, "cloud_llm"?: {...}, "cloud_threshold"?: int, "cloud_planner_ask"?: bool, "allow_remote_extractor"?: bool, "injection_classifier"?: str | null}`. Each model block accepts `base_url`, `model`, optional `api_key_env`, and optional `timeout_seconds` (5..900; defaults to 180 for `llm`, 60 for `cloud_llm`).
- **Injected `front` callables**:
  - `tagger(text, address_book, attachments) -> TaggedRequest` (or legacy 2-arg signature)
  - `planner(tagged, address_book, llm, choose, *, cloud_llm=..., threshold=...) -> PlanResult` where `choose(question, options)` sends a bridge `question`.
  - `extractor_factory(extractor_llm) -> Extract` wired into `ToolContext.extract` (`cloud_llm` when `prompt.reader == "cloud"`, else `llm`).
- **Bridge `status` updates**:
  - `tagging`: `{}` at start, then `{"manifest": list[str]}` (placeholder descriptions only), optionally including `"warnings": list[str]` (`"hidden_text_ignored"`, `"unclear_text_ignored"`, `"reader_cloud"`, `"extractor_not_local"`, etc.).
  - `planning`: `{}` at start (or `{"clarification_round": 1|2}` during a clarification re-plan), then `{"nodes": [{"id", "type", "call", "parents"}, ...], "model": "local" | "cloud", "complexity": int}` (plus `"clarification_round": 1|2` after a clarification round) once planned. On `ambiguous_prompt` (`front.planner.planner_error`), validates `missing` via `build_clarification_question`, asks the user via `bridge.ask_text(run_id, question_text)` (up to 2 rounds; a 3rd `ambiguous_prompt` fails with `code="still_unclear"` and message `"Still unclear after two questions. Last thing missing: <rendered>"` or `"Still unclear after two questions."` if `missing` is empty or unsafe), screens the answer (`clarification_timeout` on timeout, `bad_clarification` on empty/>500 chars/`<paste>`/wrapper tags, `secret_in_request`/`injection_blocked`), appends `[clarification N] The assistant asked: "..." The user answered: "..."` (with `"` replaced by `'`), re-tags and re-plans from scratch with the same attachments (reusing any prior cloud approval within the same run), and logs only the clarification round number locally.
  - `checking`: `{}`, optionally including `"warnings": ["extractor_not_local"]` if `prompt.reader == "local"`, not already warned in `tagging`, and the DAG uses `websearch` or `doc_search`.
  - `running`: `{}` at start, live `{"id", "status", "output"|"error"}` on `submit` returns, and per-node final statuses after `run_dag` completes (`get_permit2_allowance` appends `" (expired)"` when `meta["expired"]` is true).
  - `done`: `{"run_id": str, "rows": [{"id", "tool", "status", "auto_approved", "output"|"error"}, ...], "egress": {"records": [...], "local_model_calls": int}}`.
  - `error`: `{"module": str, "code": str, "message": str}`, plus optional `"hash"` and optional `"egress"` (whenever outbound or local model calls ran before failure).

## 5. Behaviour Rules
1. Never stores or accepts API keys in `app_settings.json`; reads keys strictly from `os.environ` when `api_key_env` is specified, requiring a key whenever `llm.base_url` or `cloud_llm.base_url` is not loopback.
2. Never logs, prints, or sends API keys, raw attachment text, or extracted document text to the browser page in logs, `status` messages, or error details (redacts `secret_values` and uses `repr=False` on sensitive attachment fields).
3. Logs `PlanResult.transcript` (which contains placeholders only) to the terminal log at `INFO`, never logging Dict values or attachment contents at `INFO`.
4. Warns without blocking on non-local extractors: if `llm.base_url` is non-loopback and `allow_remote_extractor` is `false`, attaches `"warnings": ["extractor_not_local"]` once per run (on `tagging` for attachments, or on `checking` for `websearch`/`doc_search`) and calls `log.warning` without attachment text.
5. Snapshots `(prompt.account, prompt.chain_id)` at prompt arrival; cancels the run with `wallet_changed` if `hello` reports a different account or `chainId` mid-run, or `stopped` if the page sends `stop`.
6. Calls `check_dag(..., enabled_tools=self.policy.enabled_tools, attachments=set(tagged.attachments))`, then runs `run_dag` with `check=True`, `verify_receipt=True`, `ToolContext(attachments=..., extract=..., fetch_url=..., search=...)`, `approve` returning `True` (page Approve click on `request` is the in-app approval unless `display.summary.auto_approved === true`, which skips the in-app click while still requiring wallet confirmation), `submit` wired to `bridge.submit`, `ask_user` wired to `["yes", "no"]` page questions, and `preflight` `choose` wired to page contact questions.
7. Keeps a session-scoped `AutoApprover(policy)` in `ToolContext.config["auto_approver"]` across runs.
8. Catches every run failure, sends `status` phase `"error"`, calls `forget_run(run_id)` and `end_run(run_id)` in `finally`, and continues accepting the next prompt.

## 6. Dependencies
- **Depends on**:
  - `access_layer.core`: `HttpRpcClient`, `ModuleError`, `PolicyConfig`, `RpcClient`, `SignRequest`, `ToolContext`, `default_token_list`, `core.abi.check_address`, `core.tokens.format_amount`
  - `access_layer.dag`: `Node`, `RunReport`, `check_dag`, `parse_call`, `run_dag`
  - `access_layer.front`: `Attachment`, `make_extractor` (and `make_llm`, `plan`, `tag_request` in `__main__.py`)
  - `access_layer.policy`: `AutoApprover`
  - `access_layer.runner`: `check_rpc_chain_id`, `load_address_book_file`, `load_policy_file`, `validate_local_rpc_url`
  - `access_layer.screening`: `configure_vocab`, `install_log_redaction_filter`, `make_injection_classifier`
  - `access_layer.visibility`: `PdfRejected`, `pdf_visible_text`
  - `access_layer.webfetch`: `SEARCH_PROVIDERS`, `make_fetcher`
  - `access_layer.bridge` (`__main__.py` only): `BridgeServer`, `BridgeSession`
- **Depended on by**:
  - Interactive CLI (`python -m access_layer.app --settings ...`) and `tests/test_app.py`.

## 7. Configuration Read
- `--settings` JSON file: required `rpc`, `address_book` (relative to settings file directory or CWD), `policy`, and `llm.{base_url, model}`; model blocks also accept optional `api_key_env` and `timeout_seconds` (5..900; defaults 180 local and 60 cloud). Optional fields are `cloud_llm`, `cloud_threshold` (default `10`, min `1`), `cloud_planner_ask` (default `true`), `allow_remote_extractor` (default `false`), and `injection_classifier` (default `null`, otherwise a non-blank local model directory).
- Environment variables named by `llm.api_key_env` and `cloud_llm.api_key_env` (e.g. `ACCESS_LAYER_LLM_API_KEY`).
- CLI flags `--connect-timeout` and `--request-timeout` (default `DEFAULT_REQUEST_TIMEOUT_SECONDS = 300.0`).

## 8. Known Limits and Open Questions
- See [`docs/surfaced/APP1.md`](../surfaced/APP1.md) and [`docs/surfaced/APP2.md`](../surfaced/APP2.md) for surfaced items, including missing `webfetch` settings on `PolicyConfig` (proxy/provider/timeout/max_bytes), default plain-text decoder risks without a visibility filter, and untested live PDF extractor / LLM / browser wallet integration.

## 9. How to Test It Alone
- **Test file**: `tests/test_app.py`
- **Fakes used**: `_FakeAppBridge` (and real `BridgeServer` + `BridgeSession` with a fake loopback WebSocket client), `FakeRpc`, fake `tagger`/`planner`/`llm` callables, `tmp_path` settings files, `monkeypatch`, and `caplog`. No network, real chain, live model, or browser wallet is required.
- **Run**: `.venv/Scripts/python.exe -m pytest -q tests/test_app.py` from `code/`.
