Reflects the code as of the FIX2 round (14 Nov 2026)

# Module Documentation: `app` (`src/access_layer/app`)

## 1. Purpose
`access_layer.app` runs the interactive, browser-driven application loop (`python -m access_layer.app --settings examples/app_settings.json`). It loads and validates `app_settings.json` (reusing `access_layer.runner`'s RPC, address-book, and policy loaders, and reading LLM API keys strictly from `os.environ`), starts the local WebSocket bridge (`BridgeSession` / `BridgeServer`), prints the wallet bridge URL, waits for a wallet `hello`, and loops over browser prompts one run at a time: tagging, planning via `access_layer.front`, static checking, executing `dag.executor.run_dag` with page questions and page-based approvals, logging only placeholder transcripts to the terminal, and reporting live progress, errors, and final tables back to the page.

## 2. Files
- `src/access_layer/app/__init__.py`: Re-exports `AppSession`, `AppSettings`, `LlmSettings`, and `load_settings`.
- `src/access_layer/app/session.py`: Implements `LlmSettings`, `AppSettings`, `load_settings`, and `AppSession` (`start`, `run_once`, `run_forever`, `stop`).
- `src/access_layer/app/__main__.py`: CLI entrypoint parsing `--settings`, `--connect-timeout`, and `--request-timeout`, wiring `access_layer.front` (`make_llm`, `tag_request`, `plan`), `HttpRpcClient`, `BridgeServer`/`BridgeSession`, and `AppSession`.
- `examples/app_settings.json`: Example settings pointing to `http://127.0.0.1:8545`, `send_eth/address_book.json`, `send_eth/policy.json`, and Gemini's OpenAI-compatible endpoint (`gemini-flash-latest` via `ACCESS_LAYER_LLM_API_KEY`).

## 3. Public Interface

### `session.py`
- `LlmSettings(base_url: str, model: str, api_key_env: Optional[str] = None)`: validated LLM endpoint metadata.
- `AppSettings(rpc: str, address_book: dict[str, str], policy: PolicyConfig, llm: LlmSettings, api_key: Optional[str] = None)`: validated app settings whose `__repr__` redacts `api_key`.
- `load_settings(path: str | Path) -> AppSettings`:
  - Raises `ModuleError("app", "bad_settings")`: missing/unreadable/invalid JSON, missing or unknown settings fields, invalid `llm` fields.
  - Raises `ModuleError("app", "key_in_settings_file")`: secret field (`api_key`, `key`, `secret`, `token`, etc.) anywhere in settings JSON, or raw key placed inside `llm.api_key_env`.
  - Raises `ModuleError("app", "missing_api_key")`: `llm.base_url` is not loopback (`127.0.0.1`, `localhost`, `[::1]`) and the env var named by `llm.api_key_env` is unset or empty.
  - Propagates `ModuleError("runner", "rpc_not_local" | "bad_input_file")` from `access_layer.runner` loaders.
- `AppSession(*, bridge, tagger, planner, llm, rpc, address_book, policy, connect_timeout=300.0, run_id_factory=None, write_line=None, secret_values=())`:
  - `start() -> str`: verifies `eth_chainId` on `rpc`, starts `bridge`, prints `page_url()`, waits for wallet `hello`, and returns the connected address.
  - `run_once(timeout: Optional[float] = None) -> str`: waits for one `prompt` from `bridge`, executes tagging -> planning -> checking -> running -> done/error, forgets and ends the run in `finally`, and returns `run_id`.
  - `run_forever() -> None`: loops `run_once()` until `bridge.next_prompt()` raises `ModuleError("bridge", "stopped")`, and calls `stop()` in `finally`.
  - `stop() -> None`: stops `bridge`.

### `__main__.py`
- `main(argv: list[str] | None = None) -> int`: CLI entrypoint (`--settings`, `--connect-timeout`, `--request-timeout`); returns `0` on clean stop / `KeyboardInterrupt`, `1` on `ModuleError` (printing scrubbed error to `stderr`).

## 4. Data That Crosses the Boundary
- **Settings JSON (`examples/app_settings.json`)**: `{"rpc": str, "address_book": str, "policy": str, "llm": {"base_url": str, "model": str, "api_key_env": str}}`.
- **Injected `front` callables**:
  - `tagger(text, address_book) -> TaggedRequest`
  - `planner(tagged, address_book, llm, choose) -> PlanResult` where `choose(question, options)` sends a bridge `question`.
- **Bridge `status` updates**:
  - `tagging`: `{}`
  - `planning`: `{}` at start, then `{"nodes": [{"id", "type", "call", "parents"}, ...]}` once planned.
  - `checking`: `{}`
  - `running`: `{}` at start, live `{"id", "status", "output"|"error"}` on `submit` returns, and per-node final statuses after `run_dag` completes.
  - `done`: `{"run_id": str, "rows": [{"id", "tool", "status", "auto_approved", "output"|"error"}, ...]}`.
  - `error`: `{"module": str, "code": str, "message": str}`.

## 5. Behaviour Rules
1. Never stores or accepts API keys in `app_settings.json`; reads keys strictly from `os.environ` when `api_key_env` is specified, requiring a key whenever `llm.base_url` is not loopback.
2. Never logs, prints, or sends the API key to the browser page (redacts `secret_values` from scrubbed messages and `AppSettings.__repr__`).
3. Logs `PlanResult.transcript` (which contains placeholders only) to the terminal log at `INFO`, never logging Dict values at `INFO`.
4. Snapshots `(prompt.account, prompt.chain_id)` at prompt arrival; cancels the run with `wallet_changed` if `hello` reports a different account or `chainId` mid-run, or `stopped` if the page sends `stop`.
5. Runs `run_dag` with static checks (`check=True`) and receipt verification (`verify_receipt=True`) enabled, `approve` returning `True` (page Approve click on `request` is the in-app approval unless `display.summary.auto_approved === true`, which skips the in-app click while still requiring wallet confirmation), `submit` wired to `bridge.submit` (where `status == "rejected"` from page Deny or wallet rejection cancels the run with node status `"denied"` and `cancel_reason == "denied"`), `ask_user` wired to `["yes", "no"]` page questions, and `preflight` `choose` wired to page contact questions.
6. Keeps a session-scoped `AutoApprover(policy)` in `ToolContext.config["auto_approver"]` across runs.
7. Catches every run failure, sends `status` phase `"error"`, calls `forget_run(run_id)` and `end_run(run_id)` in `finally`, and continues accepting the next prompt.

## 6. Dependencies
- **Depends on**:
  - `access_layer.core`: `HttpRpcClient`, `ModuleError`, `PolicyConfig`, `RpcClient`, `SignRequest`, `ToolContext`, `default_token_list`, `core.abi.check_address`, `core.tokens.format_amount`
  - `access_layer.dag`: `Node`, `RunReport`, `check_dag`, `parse_call`, `run_dag`
  - `access_layer.policy`: `AutoApprover`
  - `access_layer.runner`: `check_rpc_chain_id`, `load_address_book_file`, `load_policy_file`, `validate_local_rpc_url`
  - `access_layer.bridge` (`__main__.py` only): `BridgeServer`, `BridgeSession`
  - `access_layer.front` (`__main__.py` only): `make_llm`, `plan`, `tag_request`
- **Depended on by**:
  - Interactive CLI (`python -m access_layer.app --settings ...`) and `tests/test_app.py`.

## 7. Configuration Read
- `--settings` JSON file: `rpc`, `address_book` (relative to settings file directory or CWD), `policy`, `llm.base_url`, `llm.model`, `llm.api_key_env`.
- Environment variable named by `llm.api_key_env` (e.g. `ACCESS_LAYER_LLM_API_KEY`).
- CLI flags `--connect-timeout` and `--request-timeout` (default `300.0`).

## 8. Known Limits and Open Questions
- See [`docs/surfaced/APP1.md`](../surfaced/APP1.md) (FIX2 resolved entries #1 and #2) for remaining open items: lack of a per-node callback in `run_dag`, non-interruptible synchronous `llm(...)` calls during `stop`/`wallet_changed`, `status` `detail` shapes, `BridgeServer.question` timeout contract, loopback check asymmetry with `front/llm.py`, and untested live browser/wallet/LLM integration.

## 9. How to Test It Alone
- **Test file**: `tests/test_app.py`
- **Fakes used**: `_FakeAppBridge` (and real `BridgeServer` + `BridgeSession` with a fake loopback WebSocket client), `FakeRpc`, fake `tagger`/`planner`/`llm` callables, `tmp_path` settings files, `monkeypatch`, and `caplog`. No network, real chain, live model, or browser wallet is required.
- **Run**: `.venv/Scripts/python.exe -m pytest -q tests/test_app.py` from `code/`.
