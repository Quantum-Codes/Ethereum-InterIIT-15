Reflects the code as of 16 Nov 2026

# Module Documentation: `bridge` (`src/access_layer/bridge` and `web/`)

## 1. Purpose
`access_layer.bridge` runs a loopback-only (`127.0.0.1`) WebSocket server (`BridgeServer`) and synchronous thread-backed adapters (`BridgeSubmitter` for single runs and `BridgeSession` for the multi-run app loop) that receive user prompts (with optional document attachments) from the local React browser wallet page (`web/`), relay run status updates, serialize interactive option questions and unsigned `SignRequest` payloads one at a time, send `cancel` messages on timeout/stop/cleanup, and retain non-error late wallet results across timeouts.

## 2. Files
- `src/access_layer/bridge/__init__.py`: Re-exports `BridgeAttachment`, `BridgePrompt`, `BridgeResult`, `BridgeServer`, `BridgeSession`, `BridgeSubmitter`, `MAX_ATTACHMENTS`, `MAX_DOC_BYTES`, `MAX_MESSAGE_BYTES`, `MAX_PROMPT_MESSAGE_BYTES`, and `PROTOCOL_VERSION`.
- `src/access_layer/bridge/server.py`: Implements `BridgeResult`, `BridgeAttachment`, `BridgePrompt`, `BridgeServer`, handshake authentication, `hello` validation (a missing, null, or blank address means disconnect; otherwise the address must pass `check_address` and `chainId` must be a positive integer), strict `prompt` + attachment validation (`bad_prompt`, `too_many_attachments`, `attachment_too_large`), `answer`/`stop` handling, `status` and `question` dispatch, single-prompt serialization across requests and questions (`_request_lock`), `cancel` notifications, late-result retention (`_timed_out`), thread-safe `forget_run`/`begin_run`/`end_run`, and bounded `(run_id, node_id)` idempotent caching of final results (`success`, `reverted`, `rejected`).
- `src/access_layer/bridge/adapter.py`: Implements shared `_BridgeLoopRunner`, `BridgeSubmitter` (single-run adapter for `dag.executor.run_dag`), and `BridgeSession` (multi-run adapter for `access_layer.app`), running `BridgeServer`'s asyncio event loop in a daemon thread.
- `src/access_layer/bridge/__main__.py`: CLI entrypoint (`python -m access_layer.bridge`) that starts `BridgeServer` on `127.0.0.1:8765` and prints `srv.page_url()`.
- `web/index.html` and `web/src/*`: React (`main.tsx`, `App.tsx`, `bridge.ts`, `state.ts`, `components/*`) browser UI with loopback-only Content-Security-Policy (`connect-src 'self' ws://127.0.0.1:* http://127.0.0.1:* http://localhost:*`).
- `docs/bridge_protocol.md`: Wire protocol v1 specification.

## 3. Public Interface

### `server.py`
- `PROTOCOL_VERSION: int = 1`
- `MAX_MESSAGE_BYTES: int = 64 * 1024`, `MAX_ATTACHMENTS: int = 2`, `MAX_DOC_BYTES: int = 2 * 1024 * 1024`, `MAX_PROMPT_MESSAGE_BYTES: int = 5_657_944`
- `BridgeResult(id: str, status: Literal["success", "reverted", "rejected", "pending", "error"], hash: Optional[str] = None, receipt: dict[str, Any] = {}, signature: Optional[str] = None, error: Optional[str] = None, account: Optional[str] = None)`
- `BridgeAttachment(kind: Literal["doc"], mime: Optional[str] = None, data: Optional[bytes] = None)` (`data` excluded from `repr`)
- `BridgePrompt(id: str, text: str, account: str, chain_id: int, attachments: list[BridgeAttachment] = [], reader: Literal["local", "cloud"] = "local")`
- `BridgeServer(host: str = "127.0.0.1", port: int = 8765, allowed_origins: tuple[str, ...] = ("http://127.0.0.1:5173", "http://localhost:5173"), token: Optional[str] = None, max_runs: int = 20, cloud_reader_available: Optional[bool] = None)`
  - Raises `ModuleError("bridge", "non_loopback_host")`: `host != "127.0.0.1"`.
  - Raises `ModuleError("bridge", "bad_config")`: `max_runs < 1`.
  - `set_cloud_reader_available(available: bool) -> None`: sets whether cloud reading is configured and notifies any connected page (`{"v": 1, "type": "hello", "cloud_reader_available": bool}`). When `cloud_reader_available` is not `None`, every accepted page `hello` also receives this reply.
  - Attributes updated on valid page `hello` (and updated on subsequent `hello` messages when the wallet account or chain changes) and cleared to `None` on disconnect: `account: Optional[str]`, `chain_id: Optional[int]`, `wallet: Optional[str]`.
  - `page_url(page_origin: str | None = None) -> str`: returns `f"{origin}/#token={self.token}&port={self.port}"`.
  - `async start() -> None`: records the running event loop and thread ID and starts the WebSocket server (if `port == 0`, updates `self.port` to the bound ephemeral port).
  - `async stop() -> None`: clears `_connected`, fails any pending request/question futures with `ModuleError("bridge", "stopped")`, unblocks `next_prompt()` waiters, closes the WebSocket server, and clears `_loop` and `_loop_thread_id`.
  - `async wait_connected(timeout: float | None = None) -> None`: waits for a connected page to send a valid `hello`.
    - Raises `ModuleError("bridge", "not_connected")`: `timeout` elapsed before a valid `hello` arrived.
  - `async next_prompt(timeout: float | None = None) -> BridgePrompt`: waits for an accepted `prompt` message from the page (`timeout` or `stopped`).
  - `begin_run(run_id: str, account: Optional[str] = None, chain_id: Optional[int] = None) -> None` and `end_run(run_id: str) -> None`: thread-safe run lifecycle markers used by `BridgeSession` to track the active run, snapshot `(account, chain_id)`, and clear busy state on exit.
  - `run_cancel_reason(run_id: str) -> Optional[tuple[str, str]]`: returns `("stopped" | "wallet_changed" | "not_connected", message)` if the active run was cancelled by `stop`, mid-run `hello` change, or disconnect.
  - `async send_status(run_id: str, phase: str, detail: Optional[dict[str, Any]] = None) -> None`: sends a `status` message (`bad_status_phase` on invalid phase; drops with warning if no page is connected).
  - `async question(text: str, options: Sequence[str], run_id: str, timeout: float = 300, question_id: Optional[str] = None, *, input: Optional[str] = None) -> str`: sends a `question` serialized under `_request_lock` (including `"input": "text"` when `input == "text"`), waits for a valid `answer` (accepting `value == "__text__"` with a 1..500-char non-blank `text` field only when `input == "text"`, and rejecting any `text` field on button questions), and sends `cancel` on timeout (`timeout`), `forget_run` (`run_forgotten`), `stop` (`run_stopped`), or mid-run `hello` change (`wallet_changed`).
    - Also raises `bad_run_id`, `bad_question`, `bad_question_id`, `not_connected`, `stopped`.
  - `async request(sign_request: SignRequest, node_id: str, run_id: str, timeout: float = 300) -> BridgeResult`
    - Raises `ModuleError("bridge", "bad_run_id")`: `run_id` is not a non-empty `str`.
    - Raises `ModuleError("bridge", "bad_node_id")`: `node_id` is not a non-empty `str`.
    - Raises `ModuleError("bridge", "request_changed")`: `(run_id, node_id)` already has a stored entry in `_results`, an active in-flight request (`_active_key`), or a timed-out entry in `_timed_out` with a different `SignRequest`.
    - Raises `ModuleError("bridge", "bad_request")`: `sign_request.kind == "transaction"` without `sign_request.tx`, `sign_request.kind == "typed_data"` without `sign_request.typed_data`, or unknown `kind`.
    - Raises `ModuleError("bridge", "not_connected")`: no wallet page is connected (`_conn is None` or `_connected` not set) or `ws.send` failed.
    - Raises `ModuleError("bridge", "timeout")`: lock wait plus wallet response exceeded `timeout` seconds (if the request was already sent on the wire, records `_timed_out[wire_id]` and sends `{"v": 1, "type": "cancel", "id": wire_id}` to the page).
    - Raises `ModuleError("bridge", "run_forgotten")`: `forget_run(run_id)` was called while this request was waiting for the wallet response.
    - Raises `ModuleError("bridge", "run_stopped")` / `ModuleError("bridge", "wallet_changed")`: `stop` or mid-run wallet change cancelled the active run.
    - Raises `ModuleError("bridge", "stopped")`: `stop()` was called while waiting for the wallet response.
  - `forget_run(run_id: str) -> None`: thread-safe; drops cached results (`_results`), timed-out entries (`_timed_out`), and question sequence counters for `run_id`, and if `run_id` has an active pending request or question, fails its future with `ModuleError("bridge", "run_forgotten")` and sends `cancel` to the page.
    - Raises `ModuleError("bridge", "bad_run_id")`: `run_id` is not a non-empty `str`.

### `adapter.py`
- `BridgeSubmitter(server: BridgeServer, run_id: str, timeout: float = 300)`: single-run synchronous adapter for `dag.executor.run_dag` (`start`, `wait_connected`, `submit`, `stop`, `chain_id`).
- `BridgeSession(server: BridgeServer, timeout: float = 300)`: multi-run synchronous adapter for `access_layer.app` exposing `account`, `chain_id`, `page_url()`, `set_cloud_reader_available()`, `start()`, `wait_connected()`, `next_prompt()`, `begin_run()`, `end_run()`, `cancel_reason()`, `send_status()`, `ask_question()` (returns `None` on `timeout`), `ask_text()` (sends `question` with `options=["Cancel request"]` and `input="text"`, returning the typed string on `value="__text__"`, `""` on `"Cancel request"`, or `None` on `timeout`), `submit()`, `forget_run()`, and `stop()`.
  - Both return `_error_dict` (`status: "error"`) on chain mismatch or `timeout` in `submit()`, and propagate `not_connected`, `request_changed`, `bad_request`, `run_forgotten`, `run_stopped`, `wallet_changed`, `stopped`.

## 4. Data That Crosses the Boundary
- **Python caller <-> `BridgeSubmitter.submit` / `BridgeSession.submit`**:
  - Input: `node_id: str` (e.g. `"n6"` or `"n14.approve"`), `sign_request: SignRequest` (with `display["summary"]` populated by `dag.executor`).
  - Output on normal reply (`BridgeResult.model_dump()`):
    ```python
    {
        "id": "<run_id>:<node_id>",
        "status": "success" | "reverted" | "rejected" | "pending" | "error",
        "hash": Optional[str],        # 0x-prefixed 32-byte tx hash for transactions
        "receipt": dict[str, Any],    # {"status", "blockNumber", "gasUsed", "to", "from"}
        "signature": Optional[str],   # 0x-prefixed hex signature for typed_data
        "error": Optional[str],       # truncated to <= 2000 chars by server (<= 500 chars by page)
        "account": Optional[str],     # 0x address from hello
    }
    ```
  - Output on adapter-synthesized timeout or chain mismatch (`_error_dict`):
    `{"status": "error", "hash": None, "receipt": {}, "signature": None, "error": str}` (5 keys; omits `"id"` and `"account"`).
- **WebSocket Wire Protocol (`v = 1`, max 64 KiB UTF-8 JSON)**:
  - Page -> Server `hello`: `{"v": 1, "type": "hello", "address": "0x...", "chainId": 31337, "wallet": "MetaMask"}` when connected; an omitted, `null`, or blank `address` is accepted as a disconnect and clears the server wallet state. With a non-blank address, it must be `0x` + 40 hex characters and `chainId` must be a positive `int` (not `bool`); an invalid connected hello is dropped.
  - Server -> Page `hello` (when `cloud_reader_available` is configured): `{"v": 1, "type": "hello", "cloud_reader_available": true | false}`.
  - Page -> Server `prompt`: `{"v": 1, "type": "prompt", "id": "<client id>", "text": "...", "attachments"?: [...], "reader"?: "local" | "cloud"}` (optional `reader` defaults to `"local"`, invalid values rejected with `bad_prompt`; optional `attachments` list, max 2: `{"kind": "doc", "mime": "text/plain" | "text/csv" | "application/pdf", "data_b64": str, "name"?: str}` <= 2 MiB decoded, with optional `"name"` accepted and ignored; rejects `"paste"`, extra/invalid fields with `bad_prompt`, invalid MIME including `text/markdown` with `unsupported_attachment_type`, >2 with `too_many_attachments`, oversized with `attachment_too_large`; requires current `hello` and no active run else `not_connected` or `busy`).
  - Page -> Server `wallet_pending`: `{"v": 1, "type": "wallet_pending", "id": "<run_id>:<node_id>"}` sent on wallet hand-off so `BridgeServer` records `wallet_pending=True` on timeout.
  - Page -> Server `answer`: `{"v": 1, "type": "answer", "id": "<run_id>:q<n>", "value": "<option>"}`.
  - Page -> Server `stop`: `{"v": 1, "type": "stop", "id": "<run_id>"}`.
  - Server -> Page `status`: `{"v": 1, "type": "status", "run": "<run_id>", "phase": "tagging|planning|checking|running|done|error", "detail": dict}`.
  - Server -> Page `question`: `{"v": 1, "type": "question", "id": "<run_id>:q<n>", "text": str, "options": list[str]}`.
  - Server -> Page `request`:
    - Transaction: `{"v": 1, "type": "request", "id": "<run_id>:<node_id>", "kind": "transaction", "chain_id": int, "summary": str, "display": dict, "tx": {"to": "0x...", "value": "0x..." (hex wei), "data": "0x..."}}`.
    - Typed data: `{"v": 1, "type": "request", "id": "<run_id>:<node_id>", "kind": "typed_data", "chain_id": int, "summary": str, "display": dict, "typed_data": {"domain": dict, "types": dict, "primaryType": str, "message": dict}}`.
  - Server -> Page `cancel`: `{"v": 1, "type": "cancel", "id": "<run_id>:<node_id|q<n>>"}`.
  - Page -> Server `result`: `{"v": 1, "type": "result", "id": "<run_id>:<node_id>", "status": "success" | "reverted" | "rejected" | "pending" | "error", "hash"?: str, "receipt"?: dict, "signature"?: str, "error"?: str}` (sends `"status": "pending"` with `"hash"` if `waitForTransactionReceipt` times out after `RECEIPT_WAIT_TIMEOUT_MS = 60_000` ms or fails after `sendTransaction` returned a hash).
  - Keepalive: `{"v": 1, "type": "ping"}` / `{"v": 1, "type": "pong"}`.

## 5. Behaviour Rules
1. `BridgeServer` refuses to construct unless `host == "127.0.0.1"` (`non_loopback_host`) and `max_runs >= 1` (`bad_config`).
2. During the HTTP upgrade handshake (`_process_request`), `BridgeServer` compares the `token` query parameter using `hmac.compare_digest`, checks the `Origin` header against `self.allowed_origins`, verifies `self._conn is None`, and returns `HTTP 403 Forbidden` on any failure.
3. WebSocket `serve(...)` sets `max_size=MAX_PROMPT_MESSAGE_BYTES` (`5,657,944` bytes); inside `_on_message`, non-`prompt` messages over `64 * 1024` UTF-8 bytes are dropped. `BridgeServer` also drops non-JSON payloads, messages with `v != 1`, unknown message types, connected `hello` messages whose non-blank `address` fails `core.abi.check_address` (`0x` + 40 hex chars) or whose `chainId` is not a positive `int` (a missing or blank address is a valid disconnect), `result` messages with an unknown `id` or invalid `status`, `answer` messages with an unknown/already-answered `id` or invalid button/text fields, and `stop` messages whose `id` does not match the active run. Clarification answers use `input="text"`, `value="__text__"`, and a 1–500 character `text` field; the server rejects text fields on button questions.
4. `prompt` checks top-level fields and `id`/`text` (`bad_prompt`), then requires current `hello` (`not_connected`) and no active run (`busy`), then validates `attachments` (`bad_prompt`, `too_many_attachments`, `attachment_too_large`) without echoing attachment content. When accepted, `BridgeServer` snapshots `(account, chain_id)` and marks a run active immediately.
5. When a page disconnects, `BridgeServer` clears `self._conn`, `self._connected`, `self.account`, `self.chain_id`, and `self.wallet`, and cancels any active run's pending request/question (`not_connected`). A `hello` during an active run with a different `address` (case-insensitive) or `chainId` cancels the active request/question with `wallet_changed` and sends `cancel` on the wire.
6. `BridgeServer.request` requires non-empty strings for both `run_id` (`bad_run_id`) and `node_id` (`bad_node_id`), and sends wire `id = f"{run_id}:{node_id}"`. `BridgeServer.question` sends `id = f"{run_id}:q<n>"` and rejects empty text/options or duplicate options (`bad_question`).
7. Only final results with `status in ("success", "reverted", "rejected")` are cached in `self._results`; results with `status == "error"` or `status == "pending"` (including timeouts) are not cached so transient/pending failures can be re-checked or retried. Repeating `BridgeServer.request` with the same `(run_id, node_id)` and an equal `SignRequest` returns a cached final `BridgeResult` without sending a WebSocket message and refreshes `run_id`'s recency in the LRU `OrderedDict`.
8. Repeating `BridgeServer.request` with the same `(run_id, node_id)` and a different `SignRequest` raises `ModuleError("bridge", "request_changed")`.
9. `BridgeServer._results` keeps at most `max_runs` (default 20) runs, evicting the least-recently-used `run_id` (and its `_timed_out` entries) when a 21st run is stored; `forget_run(run_id)` is thread-safe, removes cached/timed-out entries and question sequence counters for `run_id`, and cancels any active in-flight request or question for `run_id` with `ModuleError("bridge", "run_forgotten")` and a wire `cancel` message.
10. `BridgeServer._request_lock` serializes `request()` and `question()` calls so at most one request or question is pending on the WebSocket connection at any time. On timeout, `request()` and `question()` send `{"v": 1, "type": "cancel", "id": wire_id}` to the page; `request()` also records `_timed_out[wire_id]` so late non-`error` wallet replies are retained in `_results`.
11. `BridgeSubmitter.submit` and `BridgeSession.submit` check `self.server.chain_id` on the event loop before sending and return an error dict without sending if `self.server.chain_id is None` or differs from `sign_request.chain_id`.
12. `web/index.html` enforces `connect-src 'self' ws://127.0.0.1:* http://127.0.0.1:* http://localhost:*`. The React client (`web/src/`) uses React text rendering only (no `innerHTML`/`dangerouslySetInnerHTML`, no `localStorage`/`sessionStorage`).

## 6. Dependencies
- **Depends on**:
  - `access_layer.core.abi`: `check_address`
  - `access_layer.core.contracts`: `SignRequest`
  - `access_layer.core.errors`: `ModuleError`
  - Third-party (Python): `pydantic`, `websockets` (`websockets.asyncio.server`, `websockets.http11`)
  - Third-party (Browser `web/`): `@wagmi/core`, `viem/chains` (`foundry`, `mainnet`, `sepolia`)
- **Depended on by**:
  - Application/CLI runners and `dag.executor.run_dag` (which receives `BridgeSubmitter.submit` as its `submit` callback). Neither `dag` nor `policy` imports `bridge` directly.

## 7. Configuration Read
- `BridgeServer` constructor parameters: `host` (`"127.0.0.1"`), `port` (`8765`), `allowed_origins` (`("http://127.0.0.1:5173", "http://localhost:5173")`), `token` (random 32-byte URL-safe token if `None`), `max_runs` (`20`).
- `BridgeSubmitter` constructor parameters: `server`, `run_id` (must match `ToolContext.run_id` for a DAG run), `timeout` (`DEFAULT_REQUEST_TIMEOUT_SECONDS = 300.0` seconds default, strictly longer than the browser page's `RECEIPT_WAIT_TIMEOUT_MS = 60_000` ms).
- `SignRequest.chain_id`: compared against `BridgeServer.chain_id` in `BridgeSubmitter.submit` and against `getChainId(config)` in `web/src/main.ts`.
- `BridgeServer` and `BridgeSubmitter` do not read `ToolContext` or `PolicyConfig` directly.

## 8. Known Limits and Open Questions

### Surfaced questions and team decisions (`docs/surfaced/` and `docs/DECISIONS_NEEDED.md`)
- `web/index.html` Content-Security-Policy now allows `ws://127.0.0.1:*`, `http://127.0.0.1:*`, and `http://localhost:*` (no remote hosts). Because `web/src/main.ts` uses wagmi's default `http()` transport for `waitForTransactionReceipt`, receipt polling on non-local chains (`mainnet` or `sepolia`) is blocked by CSP after `sendTransaction` broadcasts the transaction, returning `status: "error"` with `hash` populated ([`docs/surfaced/WP1.md` #1](../surfaced/WP1.md), [`docs/surfaced/WP1.md` `## FIX1: Receipt polling on non-local chains (mainnet / sepolia) is blocked by CSP`](../surfaced/WP1.md), [`docs/DECISIONS_NEEDED.md` C20, F5, G3](../DECISIONS_NEEDED.md)).
- `BridgeSubmitter` returns a 5-key dict on timeout and chain mismatch (`status`, `hash`, `receipt`, `signature`, `error`), whereas normal replies return all 7 `BridgeResult` keys including `id` and `account` ([`docs/surfaced/WP1.md` #4](../surfaced/WP1.md)).
- `BridgeResult.id` stores the composite wire ID `"<run_id>:<node_id>"` ([`docs/surfaced/WP1.md` #6](../surfaced/WP1.md)).
- Run eviction in `BridgeServer._results` uses LRU order (`OrderedDict.move_to_end`, 20 runs), and `forget_run(run_id)` is synchronous and thread-safe ([`docs/surfaced/WP1.md` #7](../surfaced/WP1.md), [`docs/DECISIONS_NEEDED.md` D27](../DECISIONS_NEEDED.md)).
- Calling `forget_run(run_id)` while a request for `run_id` is in-flight sends `cancel` to the page and fails the waiting `BridgeServer.request()` call with `ModuleError("bridge", "run_forgotten")` ([`docs/surfaced/WP1.md` `## FIX1: forget_run(run_id) while a request for run_id is in-flight`](../surfaced/WP1.md), [`docs/DECISIONS_NEEDED.md` G4](../DECISIONS_NEEDED.md)).
- `asyncio.timeout(timeout)` in `BridgeServer.request` covers both waiting for `_request_lock` and waiting for the wallet response ([`docs/surfaced/WP1.md` #8](../surfaced/WP1.md), [`docs/DECISIONS_NEEDED.md` D28](../DECISIONS_NEEDED.md)).

### Status of `docs/review/bridge.md` findings
- **Fixed**:
  - [Finding #1](../review/bridge.md) (`F4` & `F8`): On timeout, `BridgeServer` now records the request in `_timed_out` and sends `{"v": 1, "type": "cancel", "id": ...}`; `web/src/main.ts` closes the prompt and clears `busy` if not yet handed to the wallet, or still sends the final `result` if already handed to the wallet, which `BridgeServer` stores in `_results` (when `status != "error"`) so retries do not send a second transaction ([`docs/DECISIONS_NEEDED.md` C18, F4](../DECISIONS_NEEDED.md)).
  - [Finding #2 (local ports and preserved `hash`)](../review/bridge.md) (`F5`): `web/index.html` CSP now allows `ws://127.0.0.1:* http://127.0.0.1:* http://localhost:*` (fixing non-8765 bridge ports and localhost RPC), and `web/src/main.ts` preserves `hash: txHash` in the `error` result if `sendTransaction` succeeded before `waitForTransactionReceipt` failed ([`docs/DECISIONS_NEEDED.md` C20, F5](../DECISIONS_NEEDED.md)).
  - [Finding #3](../review/bridge.md) (`F8`): `BridgeServer` no longer caches results with `status == "error"` in `_results`; only `"success"`, `"reverted"`, and `"rejected"` are cached ([`docs/DECISIONS_NEEDED.md` F8](../DECISIONS_NEEDED.md)).
  - [Finding #4](../review/bridge.md) (`F12`): `BridgeServer.forget_run` is now thread-safe, dispatching onto `self._loop` via `asyncio.run_coroutine_threadsafe` when the event loop is running on another thread ([`docs/DECISIONS_NEEDED.md` F12, G4](../DECISIONS_NEEDED.md)).
  - [Finding #5](../review/bridge.md) (`F11`): `BridgeServer._on_message` now validates `hello.address` with `core.abi.check_address` (`0x` + 40 hex chars) and requires a positive integer `chainId` (`not isinstance(cid, bool) and cid > 0`), and `BridgeSubmitter.submit` fails closed when `self.server.chain_id is None` ([`docs/DECISIONS_NEEDED.md` C21, F11](../DECISIONS_NEEDED.md)).
  - [Finding #6](../review/bridge.md) (and [`docs/surfaced/WP1.md` #3](../surfaced/WP1.md)): `web/src/main.ts:openSocket` now reuses an already-open WebSocket connection (calling `sendHello()`), ignores `WebSocket.CONNECTING` duplicates, guards event handlers with `if (ws !== sock) return;`, and registers `watchAccount` and `watchChainId` to send updated `hello` messages when the wallet's account or chain changes ([`docs/DECISIONS_NEEDED.md` C19](../DECISIONS_NEEDED.md)).
  - Also fixed (`F1` page half): `web/src/main.ts:renderSummary` now renders `msg.display.summary` (`title`, `lines` with `[UNTRUSTED]` visually marked, `authorises`, `sources`, `auto_approved`) or a `"No summary supplied"` warning using `textContent` only ([`docs/DECISIONS_NEEDED.md` F1, G8](../DECISIONS_NEEDED.md)).
- **Still open**:
  - [Finding #2 (non-local chain receipt polling)](../review/bridge.md): Because `web/index.html` CSP forbids remote hosts (`F5`) and `web/src/main.ts` uses wagmi's `http()` transport for `waitForTransactionReceipt`, receipt polling on non-local chains (`mainnet`, `sepolia`) is blocked by CSP after broadcast and returns `status: "error"` (with `hash` included) ([`docs/surfaced/WP1.md` `## FIX1: Receipt polling on non-local chains (mainnet / sepolia) is blocked by CSP`](../surfaced/WP1.md), [`docs/DECISIONS_NEEDED.md` G3](../DECISIONS_NEEDED.md)).
  - [Finding #7](../review/bridge.md): `BridgeSubmitter._error_dict` on timeout and chain mismatch still returns a 5-key dict (`status`, `hash`, `receipt`, `signature`, `error`) omitting `id` and `account`, and `submit` checks `chain_id` before validating `node_id` and `sign_request` ([`docs/surfaced/WP1.md` #4](../surfaced/WP1.md)).

## 9. How to Test It Alone
- **Test file**: `tests/test_bridge.py`
- **Fakes used**: Uses `BridgeServer(port=0, token=...)` bound to an ephemeral `127.0.0.1` port and simulated browser pages implemented with `websockets.asyncio.client.connect(..., origin="http://127.0.0.1:5173")` (both async coroutines for `BridgeServer` tests and a background thread helper `_start_fake_page` for synchronous `BridgeSubmitter` tests), plus static security/protocol contract checks across `web/index.html` and `web/src/*`. No browser, extension wallet, or Ethereum node is required.
