# Bridge protocol (v=1)

Python never holds keys or signs. The bridge (`access_layer.bridge.BridgeServer`,
`access_layer.bridge.BridgeSubmitter`, and `access_layer.bridge.BridgeSession`) forwards unsigned
`SignRequest`s, questions, and run status updates to a local browser page (`web/`), which accepts user
prompts and asks the user's extension wallet to sign.

## Transport and security
- WebSocket server bound to `127.0.0.1` only (any other host raises `ModuleError(module="bridge", code="non_loopback_host")`).
- URL: `ws://127.0.0.1:8765/` (no terminal token in the URL; `python -m access_layer.bridge` and `python -m access_layer.app` print the plain page address `http://127.0.0.1:5173`, or `http://127.0.0.1:5173/?port=<port>` for a non-default port). The app stays on until stopped and accepts reconnects across any number of page sessions.
- Handshake checks the `Origin` header against the allowlist (`http://127.0.0.1:5173`, `http://localhost:5173`) and enforces a single active connection at a time. Any wrong/missing `Origin`, or a second page while one is connected, gets `HTTP 403 Forbidden`.
- Max message size:
  - Transport-level WebSocket `max_size` is raised to `MAX_PROMPT_MESSAGE_BYTES` (`5,657,944` bytes: 2 x 2 MiB base64 docs plus `64 KiB` text/envelope overhead) because `websockets` enforces one frame size per server connection.
  - Inside `BridgeServer`, all non-`prompt` incoming messages (`hello`, `pin_auth`, `lock`, `answer`, `stop`, `wallet_pending`, `result`, `pong`, `list_models`, `token_lookup`, `setup`) remain capped at `64 KiB` (`64 * 1024` UTF-8 bytes) and oversized messages are dropped.
- Malformed, wrong-version, unknown-type, unknown-id, invalid-answer, inactive-stop, or bad-status messages are dropped and logged. Malformed or oversized `prompt` messages are rejected with `status` phase `"error"` (details below).

## Messages (JSON, all carry `"v": 1`)
page -> server, after connecting (and again whenever wallet account or `chainId` changes):
```json
{"v":1,"type":"hello","address":"0x..","chainId":31337,"wallet":"MetaMask"}
```
`hello` normally carries a valid `0x` + 40 hex character `address` and a positive integer `chainId`; a `hello` with no `address` (`address` omitted, `null`, or empty string) is accepted as "no wallet / wallet disconnected" and clears the server's `account`, `chain_id`, `wallet`, and connected state (cancelling any active run with `not_connected`). Any non-empty invalid `address` or bad `chainId` when `address` is set is dropped and the page is not considered connected. A `hello` with a different `address` (case-insensitive) or `chainId` while a run is active cancels the active run (`wallet_changed`).

page -> server, 6-digit pincode first-time setup or login (when configured / `pin_required=True`), and session lock:
```json
{"v":1,"type":"pin_auth","mode":"setup|existing","pin":"123456"}
{"v":1,"type":"lock"}
```
server -> page:
```json
{"v":1,"type":"pin_result","ok":true,"message":"Pincode set.","pin_configured":true}
```
- **Locked state (before PIN):** When `pin_required=True` or `pin_configured=True` and the active connection has not yet verified the PIN, the server accepts **only** `hello` and `pin_auth`. Every other message type is refused with `pin_required` (`status` phase `"error"` with `detail.code = "pin_required"`, or `setup_result` / `model_list` / `token_info` with `ok: false, code: "pin_required"`). The pre-PIN `hello` reply carries only `{"v":1,"type":"hello","locked":true,"pin_configured":true|false}` and omits all settings (`cloud_setup`, RPC/model/exchange/search options, address book, token caps).
- **Session start:** On a valid `pin_auth`, the server marks the active connection verified, creates an in-memory session id (`secrets.token_urlsafe(32)`, never logged, never stored on disk, never sent to the page), sends `pin_result` (`ok: true`), and immediately sends the full unlocked `hello` reply (`locked: false` plus settings). First-time `setup` is refused once a pincode is already stored (`SAYIT_PIN_HASH` PBKDF2-SHA256 in `.env`); 5 consecutive wrong PIN attempts trigger a 30 s lockout.
- **Session end:** Disconnecting, reloading, or sending `{"v":1,"type":"lock"}` immediately ends the session (clears verified state and session id, cancels any active run cleanly via the existing cancel path, and on `lock` sends the locked `hello` reply). A session cannot be resumed without re-entering the PIN.

page -> server, user prompt, question answer, and run cancellation:
```json
{
  "v": 1,
  "type": "prompt",
  "id": "p-1",
  "text": "pay this",
  "attachments": [
    {"kind": "doc", "mime": "text/plain", "data_b64": "..."}
  ]
}
{"v":1,"type":"answer","id":"run-1:q1","value":"yes"}
{"v":1,"type":"answer","id":"run-1:q1","value":"__text__","text":"0.5 ETH"}
{"v":1,"type":"stop","id":"run-1"}
```
- `prompt` is accepted only when a wallet `hello` is current and no run is active; otherwise the server replies with `status` phase `"error"` (`"not_connected"` or `"busy"`).
- `prompt.reader` is optional (`"local"` or `"cloud"`; absent means `"local"`). Any other value rejects the prompt with `status` phase `"error"`, `detail.code = "bad_prompt"`. If `"cloud"` is requested when no `cloud_llm` is configured on the server, `app` refuses the run with `status` phase `"error"`, `detail.module = "app"`, `detail.code = "cloud_reader_unavailable"`.
- `prompt.text` may include one or more pasted-text blocks written `<paste>...</paste>` (exact lower case, no attributes), alongside typed text or alone. `front/tagger.py` requires matched, non-nesting, non-empty-after-trim blocks, at most 10 blocks (`"bad_paste_block"`), counts `<paste>`/`</paste>` tags toward the `4,000` character limit, tags values inside `<paste>` with `origins={"paste"}` unless they also appear in typed text (`origins={"user"}`), and keeps `<paste>...</paste>` in `<user>...</user>`.
- `prompt.attachments` is optional; absent means none (at most `2`; more yields `status` error `"too_many_attachments"`).
  - `{"kind": "doc", "mime": str, "data_b64": str, "name"?: str}`: decoded size max `2 MiB` (`"attachment_too_large"`); accepted MIME types are strictly `text/plain`, `text/csv`, and `application/pdf` (`"unsupported_attachment_type"` otherwise, including `text/markdown`); optional `"name"` is accepted and ignored, and file names are never stored or logged.
  - Only `"doc"` attachments are accepted; `"paste"` or any unknown `kind` is rejected with `"bad_prompt"`.
  - Any extra top-level or per-attachment field, `"attachments": null`, unknown `kind`, empty `mime`, wrong type, or invalid base64 rejects the prompt with `status` phase `"error"`, `detail.code = "bad_prompt"` (attachment bytes/text are never echoed).
- `answer` is accepted only when `id` matches the currently pending question:
  - For a standard button question (where `"input"` was absent on `question`), `value` must be strictly one of its offered `options` and no `"text"` field may be present (`"__text__"` or any extra field is rejected/dropped).
  - For a free-text clarification question (sent with `"input": "text"` and `options: ["Cancel request"]`), the server accepts either `{"value": "__text__", "text": "<1..500 chars, non-empty after trim>"}` (resolving with the typed string) or `{"value": "Cancel request"}` with no `"text"` field (resolving with `""` for cancel); anything else is dropped.
- `stop` cancels the active question/request for `id` (sending `cancel` on the wire) and terminates the active run; `stop` for an unknown or inactive run id is dropped.

server -> page (`id` is `"<run_id>:<node_id>"` for requests and `"<run_id>:q<n>"` for questions):
```json
{"v":1,"type":"hello","cloud_reader_available":true}
{"v":1,"type":"status","run":"run-1","phase":"tagging|planning|checking|running|done|error","detail":{...}}
{"v":1,"type":"question","id":"run-1:q1","text":"...","options":["yes","no"]}
{"v":1,"type":"question","id":"run-1:q2","text":"Run this plan?","options":["Run this plan","Don't run"]}
{"v":1,"type":"question","id":"run-1:q1","text":"I need one more detail: ...","options":["Cancel request"],"input":"text"}
{"v":1,"type":"request","id":"run-1:n6","kind":"transaction","chain_id":31337,"summary":"...","display":{"summary":{"title":"...","lines":["..."],"line_math":{"0":["n2: ...","n4: ..."]},"sources":{},"authorises":"...","auto_approved":false}},"tx":{"to":"0x..","value":"0x..","data":"0x"}}
{"v":1,"type":"request","id":"run-1:n7","kind":"typed_data","chain_id":31337,"summary":"...","display":{},"typed_data":{"domain":{},"types":{},"primaryType":"...","message":{}}}
{"v":1,"type":"cancel","id":"run-1:n6"}
```
- When `cloud_reader_available` is configured on `BridgeServer` (always set by `access_layer.app`), every accepted page `hello` (with or without a wallet address) receives `{"v":1,"type":"hello","cloud_reader_available":true|false}` (plus `"pin_configured": true|false` when `AppSession` sets it). The page shows the per-request cloud reader switch only when `cloud_reader_available` is `true`, and defaults the selection back to `"local"` on load and after every run.
- `status` `detail`: `tagging` emits `{}` then `{"manifest": list[str]}` (placeholder descriptions only, never attachment text) and may include `"warnings": list[str]` (containing `"hidden_text_ignored"`, `"unclear_text_ignored"`, `"reader_cloud"` when `"reader": "cloud"` is active, `"extractor_not_local"` when `"reader": "local"` and `llm` is non-loopback without `allow_remote_extractor`, `"secret_removed"`, and/or `"suspicious_text_removed"`, each at most once per run); `checking` emits `{}` and may include `"warnings": ["extractor_not_local"]` once per run if `"reader": "local"`, attachments were absent, and the DAG contains `websearch`/`doc_search`; `planning` emits `{}` (or `{"clarification_round": 1|2}` during a clarification re-plan) then `{"nodes": [{"id", "type", "call", "parents"}, ...], "model": "local" | "cloud", "complexity": int}` (plus `"clarification_round": 1|2` when produced after a clarification round); `running` emits `{}` then `{"id", "status", "output"|"error"}` (with `"source": "document" | "web"` alongside `"output"` for `doc_search` and `websearch` nodes) or `{"warnings": [code]}` for runtime screening/visibility warnings; `done` emits `{"run_id", "rows": [...], "egress": {"records": [...], "local_model_calls": int}}` (each row carries `"id"`, `"tool"`, `"status"`, `"auto_approved"`, `"output"|"error"`, plus `"source"` for `doc_search` and `websearch` outputs); `error` emits `{"module", "code", "message"}` plus optional `"hash"` when a submitted transaction hash is known and optional `"egress"` (`{"records": [...], "local_model_calls": int}`) whenever outbound or local model calls ran before failure (`run` is `""` if a prompt was rejected before a run started; downstream `insufficient_balance` and `insufficient_allowance` `details` are never forwarded to the page). Each `egress.records` entry (at most 50 per run) holds `{"kind": "cloud_model" | "search" | "web_page" | "rpc", "host": str, "purpose": str, "sent": str}` plus `"truncated": true, "original_length": int` when `"sent"` exceeds 20,000 characters; loopback calls increment `local_model_calls` instead of adding records, API keys and headers are never included, and placeholders remain unresolved.
- `display.summary.line_math` (optional, present only when at least one summary line has a multi-step math chain of 2 or more operations): maps the stringified 0-based index into `display.summary.lines` (for example `"0"`) to an ordered list of step strings (`"<node_id>: <left> <op> <right>"`), capped at `12` entries total; when more than `12` math steps contributed, the first `11` steps are followed by a 12th entry `"... (<N> more math steps left out)"`. Single-step math expressions remain inline inside the line string and omit `line_math`.
- Time markers: a node `output` (and an `ask_user` question) may contain the string `<:days_until:SECONDS>` (reserved: `<:date_from_now:SECONDS>`; `SECONDS` is a signed integer in plain digits, regex `^<:(days_until|date_from_now):(-?[0-9]{1,15})>$`). It comes only from a trusted tool output (`get_permit2_expiry_time` with display `'yes'`); the server strips every `<:word:...>` form from document and web text, so the page may render a marker as readable text.

page -> server (wallet hand-off and signing result):
```json
{"v":1,"type":"wallet_pending","id":"run-1:n6"}
{"v":1,"type":"result","id":"run-1:n6","status":"success|reverted|rejected|pending|error","hash":"0x..","block_number":1,"block_hash":"0x..","receipt":{"status":"success","blockNumber":"1","blockHash":"0x..","gasUsed":"21000","to":"0x..","from":"0x.."},"signature":"0x..","error":"..."}
```
`block_number` (optional) is the non-negative integer block number of the mined receipt seen by the page (validated strictly as a non-negative JSON integer; booleans, strings, floats, or negative numbers cause the `result` message to be dropped). `block_hash` (optional) is the 32-byte `0x`-prefixed hex block hash when available (validated strictly if present). Python uses the highest wallet-reported `block_number` in a run as a minimum-block sync barrier so subsequent reads on the app's configured RPC node wait until `eth_blockNumber >= block_number` (or fail with `rpc_behind_wallet`).
`wallet_pending` is sent immediately before invoking the wallet extension (`sendTransaction` / `signTypedData`) so `BridgeServer` distinguishes an in-app approval timeout (`approval_timeout`) from a wallet-extension timeout (`wallet_no_answer`).
Keepalive: server may send `{"v":1,"type":"ping"}`; page answers `{"v":1,"type":"pong"}` (optional; WebSocket-level pings are also used).

### Network (FIX44)
- The unlocked `hello` reply's `setup` object includes `"network"`: `{"mode", "own_ip_fallback", "socks", "tor_ok"?, "tor_detail"?}`.
- The `setup` message accepts `"network_mode"` (`"tor"` or `"direct"`) and `"own_ip_fallback"` (`"ask"` or `"never"`).
- When a site doesn't work over Tor and `own_ip_fallback` is `"ask"`, the own-IP prompt uses the existing `"question"` message (same as other run questions) with `options`: `["Use my IP for this prompt", "No, skip"]`; the page replies with the existing `"answer"` message. The answer covers that host for the rest of that prompt only (at most one question per host per prompt; nothing stored across prompts).

### Custom ERC-20 tokens (per network)
page -> server (PIN required):
```json
{"v":1,"type":"token_lookup","request_id":"req-1","chain_id":11155111,"address":"0x..."}
```
server -> page:
```json
{"v":1,"type":"token_info","request_id":"req-1","ok":true,"token":{"chain_id":11155111,"address":"0x...","symbol":"LINK","name":"ChainLink Token","decimals":18}}
{"v":1,"type":"token_info","request_id":"req-1","ok":false,"code":"no_contract","message":"..."}
```
- `token_lookup` strictly validates fields (`v`, `type`, `request_id` 1..64 chars, positive integer `chain_id`, string `address` 1..128 chars); malformed envelopes are dropped. Reads run off the event loop through the app's configured RPC node for `chain_id` (never a URL from the page), calling `eth_getCode`, `symbol()` (`0x95d89b41`), `name()` (`0x06fdde03`), and `decimals()` (`0x313ce567`) at `"latest"`, decoding ABI `string` and `bytes32` returns, EIP-55 checksumming the address, enforcing the strict symbol charset (`[A-Za-z0-9._+-]{1,11}`) and decimals range (`0..36`), and trimming `name` to 64 printable characters (never sent to the planner model).
- Adding a token: sent inside `setup` as `"add_token": {"chain_id": 11155111, "address": "0x...", "symbol": "LINK", "decimals": 18}`. The app re-reads the contract on-chain and refuses with `token_changed` if `symbol` or `decimals` differ from what the user confirmed. Added tokens are stored with `supports_permit=false`, `approve_zero_first=false`, `verified=false`, persisted in settings under `"custom_tokens"`, and have no spending cap until configured in Per-Token Caps (transfers refuse with `no_cap_set`).
- Removing a token: sent inside `setup` as `"remove_token": {"chain_id": 11155111, "address": "0x..."}`. Only user-added tokens can be removed; built-in tokens are refused with `builtin_token`.
- The unlocked `hello` reply's `cloud_setup` includes `"tokens"`: `{"<chain_id>": [{"symbol", "address" (null for ETH), "decimals", "name", "builtin": true|false}]}` covering every chain the app knows (`1`, `31337`, `11155111`) with built-in and added tokens.
- Failure codes (`token_info` / `setup_result` `code`): `bad_address`, `unknown_chain`, `no_contract`, `not_erc20`, `bad_symbol`, `bad_decimals`, `token_exists`, `symbol_taken`, `too_many_tokens`, `token_changed`, `builtin_token`, `rpc_error`, `pin_required`.

### Remembered composer choices
page -> server (PIN required), sent when the user picks an RPC node, model, exchange, search engine or flips Helios verify / preview:
```json
{"v":1,"type":"defaults","rpc":"sepolia","cloud_model":"zk-gemini","rpc_verify":false}
```
server -> page: `{"v":1,"type":"defaults_result","ok":true,"message":"Saved."}`
- Allowed keys: `rpc`, `model`, `cloud_model`, `exchange`, `search` (ids checked against the configured options), `rpc_verify`, `preview` (booleans) and `reader` (`"local"` or `"cloud"`); any other field is refused. The ids are written to the settings file as `rpc_default`, `model_default`, `cloud_model_default`, `exchange_default`, `search_default`, the rest as `"page_defaults": {"rpc_verify": false, "preview": true, "reader": "local"}`.
- Settings has one Save: it sends every Settings edit in one `setup` message (planner, network, transaction tracking, cloud model and keys, llama.cpp, web search key, address book, token caps, permit expiry), then, once that is saved, one `defaults` message for the pickers. The `hello` reply carries the new defaults and `cloud_setup.page_defaults`.
- It has its own result message, so it never answers a pending `setup`.

### zk-API tickets in `cloud_setup.models`
A `zkapi` model carries `"tickets": {"active", "spent_recent", "spent_total", "window_seconds": 1200, "key_expires_at"?, "key_cost"?}`: counts from the local tickets file (tickets spent in the last 20-minute key window, in total), plus when the live key lease ends and what it cost. Numbers only: never a ticket or a key.

## Semantics
- Every request takes `(sign_request, node_id, run_id, timeout)`; both `run_id` and `node_id` must be non-empty strings (`bad_run_id` / `bad_node_id`). On the wire, `id` is `"<run_id>:<node_id>"`.
- Idempotency is keyed by `(run_id, node_id)` and bound to the full `SignRequest`: repeating a completed `(run_id, node_id)` with an identical `SignRequest` returns the stored `BridgeResult` without re-sending; repeating it with a different `SignRequest` raises `ModuleError(module="bridge", code="request_changed")`.
- Only final statuses (`success`, `reverted`, `rejected`) are cached in `_results`; results with `status="error"` or `status="pending"` are not cached so transient/pending states are re-checked rather than treated as settled. (`"pending"` is sent by the page when `waitForTransactionReceipt` times out after `RECEIPT_WAIT_TIMEOUT_MS = 60_000` ms / 60 s or fails after a transaction `hash` was already obtained.)
- Stored results are bounded to at most the 20 most recent runs (LRU eviction). `forget_run(run_id)` is thread-safe (dispatched through the server's event loop when running), drops stored results and timed-out entries for that run, and cancels any active pending request or question for that run (`cancel` to page, `run_forgotten` to caller).
- Questions and requests are serialised with each other via `_request_lock`: at most one `request` or `question` is active on screen at a time; concurrent calls wait for the active one to finish.
- Timeouts, `cancel`, and page unlock:
  - Both timeouts are named constants so the server waits strictly longer than the page's receipt poll: the page uses `RECEIPT_WAIT_TIMEOUT_MS = 60_000` (60 s in `web/src/bridge.ts`) for `waitForTransactionReceipt`, while the server/bridge default uses `DEFAULT_REQUEST_TIMEOUT_SECONDS = 300.0` (300 s in `access_layer.bridge.server`, used as the default for `BridgeServer.request()`, `BridgeServer.question()`, `BridgeSubmitter`, `BridgeSession`, and `access_layer.app --request-timeout`).
  - When `BridgeServer.request()` times out after sending a request, it clears `_pending`, records the timed-out `(run_id, node_id, SignRequest)` in `_timed_out`, sends `{"v":1,"type":"cancel","id":"<run_id>:<node_id>"}` to the page, and raises `ModuleError("bridge", "timeout")` with `details={"wallet_pending": bool}` (`BridgeSubmitter.submit()` / `BridgeSession.submit()` returns `{"status": "error", "hash": None, "receipt": {}, "signature": None, "error": "timeout", "wallet_pending": bool}`, which `dag.executor` classifies over RPC if a hash is known, or turns into `wallet_no_answer` when `wallet_pending` is `True` and `approval_timeout` when `wallet_pending` is `False`).
  - On the browser page, receiving `status` (`"done"` or `"error"`) for the active run, `cancel` for the open request, a socket disconnect, or clicking `"Start over"` (which sends `stop` for any active run) immediately clears `pending.request` and the wallet-open lock (`busy`, `activeId`), increments the per-request sequence counter (`activeSeq`), and abandons any in-flight wallet promise. When an abandoned promise settles later, the page ignores it (no run/pending state change and no `result` sent on WebSocket) and logs one line; if an abandoned `sendTransaction` itself resolves with a transaction hash after the run ended or was reset, the page shows a persistent `"Notice"` banner with the hash copyable. While the run is still active and uncancelled, the composer remains locked. (For non-browser clients that still send a late non-`error` `result` after timeout, `BridgeServer` continues retaining it in `_results`.)
  - When `BridgeServer.question()` times out after sending a question, it clears `_pending_questions`, sends `{"v":1,"type":"cancel","id":"<run_id>:q<n>"}` to the page, and raises `ModuleError("bridge", "timeout")` (`BridgeSession.ask_question()` returns `None`, treated as no answer). On receiving `cancel`, the page closes the question prompt.
- `BridgeSubmitter(server, run_id, timeout=DEFAULT_REQUEST_TIMEOUT_SECONDS)` runs `BridgeServer` in a daemon thread for the synchronous DAG executor (`start()`, `wait_connected(timeout) -> address`, `submit(node_id, sign_request) -> dict`, `stop()`, and `chain_id` property). `BridgeSession(server, timeout=DEFAULT_REQUEST_TIMEOUT_SECONDS)` provides the multi-run synchronous interface for `access_layer.app` (`next_prompt()`, `begin_run()`, `end_run()`, `cancel_reason()`, `send_status()`, `ask_question()`, `ask_text()`, `confirm_plan()`, `submit()`, `forget_run()`), where `ask_text(run_id, text) -> Optional[str]` sends a `question` with `options=["Cancel request"]` and `input="text"` and returns the typed answer string, `""` when cancelled, or `None` on timeout, and `confirm_plan(run_id) -> Optional[str]` sends `"Run this plan?"` with options `["Run this plan", "Don't run"]` before DAG execution begins. Both return an error dict without sending on `submit` if `chain_id` is `None` or differs from `sign_request.chain_id`.
- The React browser page (`web/index.html`, `web/src/main.tsx`, and components under `web/src/`) enforces CSP `connect-src 'self' ws://127.0.0.1:* http://127.0.0.1:* http://localhost:*`, renders a prompt box with up to 2 `.txt`/`.csv`/`.pdf` attachments + Run/Stop controls, a view-only run panel (phase, manifest, planned DAG, model/complexity, live node status, final table with readable signing summaries and expandable raw JSON details, and a collapsed-by-default `"What left this computer"` egress inspector rendered strictly from `detail.egress` text), a button-only question card, and `display.summary` (`title`, `lines` with `[UNTRUSTED]` and neutral `[CALCULATED]` badges, optional `line_math` rendered via a hoverable/focusable/clickable `math node` React control revealing the ordered steps one per line, `authorises`, `sources`, `auto_approved`) or a refusal-to-approve explanation above the raw request with Approve hidden when no verified summary is supplied (React text rendering only, never `innerHTML`/`dangerouslySetInnerHTML`, nothing typed stored in `localStorage`, `sessionStorage`, or the URL), requires an Approve/Deny click unless `display.summary.auto_approved === true` (strictly boolean `true`, in which case it displays the `"Auto-approved by session policy"` badge, hides the Approve/Deny buttons, keeps the summary visible while the wallet prompt is open, and hands the request straight to the wallet while `cancel` still works before hand-off), watches wallet account/chain changes to send updated `hello` messages, checks `getChainId(config) === msg.chain_id`, and maps wallet rejections to `rejected`.
- `BridgeResult`: `id, status, hash, block_number, block_hash, receipt, signature, error, account`. `BridgeAttachment`: `kind, mime, data` (`data` excluded from `repr`). `BridgePrompt`: `id, text, account, chain_id, attachments, reader`.
