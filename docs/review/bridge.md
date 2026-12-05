# Code Review: `bridge` (`src/access_layer/bridge` and `web/`)

Reviewed files:
- `src/access_layer/bridge/__init__.py`
- `src/access_layer/bridge/server.py`
- `src/access_layer/bridge/adapter.py`
- `src/access_layer/bridge/__main__.py`
- `web/src/main.ts`, `web/index.html`
- `docs/bridge_protocol.md`
- `tests/pytest/test_bridge.py`
- `docs/specs/WP1_bridge.md`, `docs/specs/COMMON.md`, `docs/surfaced/WP1.md`

---

## Findings

### 1. Server timeout drops late wallet results and leaves `web/src/main.ts` busy, enabling duplicate sends or cached `"page busy"` errors
- Severity: high
- Where: `src/access_layer/bridge/server.py:request` (lines 317-354), `_on_message` (lines 209-214), and `web/src/main.ts:handleRequest` (lines 100-140)
- What happens: When `BridgeServer.request()` times out, its `finally` block deletes `self._pending[wire_id]` and releases `self._request_lock`, while `web/src/main.ts` receives no cancellation message and keeps `busy = true`. Two bugs follow:
  1. If the user already signed and broadcast the transaction in their wallet and `web/src/main.ts` was awaiting `waitForTransactionReceipt` when Python timed out (or the user approves the prompt after the timeout), the page's `"result"` message is dropped by `_on_message` (`result for unknown id dropped`) and never recorded in `self._results`. A subsequent retry of `(run_id, node_id, sign_request)` misses the idempotency cache and sends the transaction to the wallet a second time.
  2. If another request is submitted after the timeout while the first prompt is still open on the page, `web/src/main.ts` immediately returns `{"status": "error", "error": "page busy"}`, which `BridgeServer.request()` stores permanently in `self._results[run_id][node_id]`. (The missing `cancel` message is noted in `docs/surfaced/WP1.md` #2; dropping late-mined results and caching `"page busy"` in `_results` are not.)
- Spec says: `WP1_bridge.md` items 2, 4, 5: "A repeated request with the same `run_id`, same `node_id` AND an identical `SignRequest` returns the stored result without re-sending", "The page handles one request at a time; the server must not send a second request while one is pending", and "A timeout returns `{"status": "error", "error": "timeout"}` and must not leave a pending entry behind."
- Kind: bug
- Suggested fix: Add a protocol `cancel` message on timeout, record late-arriving `"result"` messages for timed-out `(run_id, node_id)` entries in `self._results` so replays do not re-broadcast, and do not cache `"page busy"` error results.

### 2. `web/index.html` Content-Security-Policy blocks `waitForTransactionReceipt` on `mainnet`/`sepolia` after broadcast and blocks non-`8765` ports
- Severity: high
- Where: `web/index.html` (line 6) and `web/src/main.ts` (lines 10-15, 25-28, 63, 113-136)
- What happens: `web/index.html` restricts `connect-src` to `'self' ws://127.0.0.1:8765 http://127.0.0.1:8545 ws://127.0.0.1:5173`. First, if `BridgeServer` runs on any port other than `8765` (passed via `#port=<port>`), the browser blocks the WebSocket connection (recorded in `docs/surfaced/WP1.md` #1). Second (not recorded in `WP1.md`), `web/src/main.ts` configures wagmi with `chains: [foundry, mainnet, sepolia]` and `http()` transports. On `mainnet` or `sepolia`, `sendTransaction` (line 113) broadcasts the user's signed transaction via the injected wallet extension, and then `waitForTransactionReceipt` (line 118) polls the chain via wagmi's `http()` transport from the browser page, which is blocked by `connect-src`. The `catch` block (line 132) then returns `{"status": "error", "error": ...}` without `hash`, even though the transaction was already broadcast on-chain.
- Spec says: `WP1_bridge.md`: "Do not edit `web/` (the browser page). If the page must change, surface it."
- Kind: bug
- Suggested fix: Surface the `mainnet`/`sepolia` `waitForTransactionReceipt` CSP failure and lost `hash` in `docs/surfaced/WP1.md`; in `web/src/main.ts`, use the connected wallet connector's EIP-1193 provider for receipt polling and include `hash` in the result whenever `sendTransaction` succeeded before an error.

### 3. `BridgeServer._store_result` caches all error results in `_results`, preventing retries after transient wallet errors
- Severity: medium
- Where: `src/access_layer/bridge/server.py:request` (line 353) and `_store_result` (lines 253-262)
- What happens: `request()` calls `self._store_result(run_id, node_id, sign_request, res)` unconditionally for every `BridgeResult` returned by the page, including `status="error"` (such as `wallet chain 1 != requested 31337` when the user's wallet was on the wrong chain and they switch networks to retry, or `"page busy"`). Any subsequent call with the same `(run_id, node_id, sign_request)` returns the cached error from `_lookup_result` without re-sending unless `forget_run(run_id)` is called (which also wipes completed nodes for that run). Not recorded in `docs/surfaced/WP1.md`.
- Spec says: `WP1_bridge.md` item 2: "A repeated request with the same `run_id`, same `node_id` AND an identical `SignRequest` returns the stored result without re-sending."
- Kind: hidden decision
- Suggested fix: Surface in `docs/surfaced/WP1.md` whether transient `status="error"` results should be cached in `_results` or excluded so retries can reach the page.

### 4. `BridgeServer.forget_run` mutates `self._results` without thread synchronization when `BridgeSubmitter` is running
- Severity: medium
- Where: `src/access_layer/bridge/server.py:forget_run` (lines 264-266) and `src/access_layer/bridge/adapter.py:BridgeSubmitter`
- What happens: `BridgeSubmitter` runs `BridgeServer` inside a daemon thread's asyncio event loop, where `_lookup_result` and `_store_result` mutate `self._results` (`OrderedDict.move_to_end`, `popitem`, and dict assignment). `BridgeServer.forget_run(run_id)` is a synchronous method that calls `self._results.pop(run_id, None)` directly on the caller's thread without a lock or dispatching onto `self._loop`, creating a thread-safety race on `self._results`.
- Spec says: `WP1_bridge.md` items 3 & 5: "`forget_run(run_id)` drops stored results for that run" and "`BridgeSubmitter` ... runs the server's event loop in a daemon thread".
- Kind: bug
- Suggested fix: Guard `self._results` with a `threading.Lock` or schedule `forget_run` onto the server's event loop thread when running under `BridgeSubmitter`.

### 5. `BridgeServer._on_message` accepts non-hex 42-character addresses and missing/invalid `chainId` in `hello`
- Severity: medium
- Where: `src/access_layer/bridge/server.py:_on_message` (lines 198-209) and `src/access_layer/bridge/adapter.py:BridgeSubmitter.submit` (lines 142-146)
- What happens: In `_on_message`, the `"hello"` handler checks `isinstance(addr, str) and addr.startswith("0x") and len(addr) == 42` without checking that the 40 characters after `0x` are hexadecimal digits (so `"0x" + "zz" * 20` is accepted as `self.account`). It also allows `chainId` to be missing, a string (`"31337"`), or `<= 0` (setting `self.chain_id = None` or a non-positive int) while still calling `self._connected.set()`. When `self.chain_id is None`, `BridgeSubmitter.submit` skips its pre-send chain mismatch check (`if page_chain is not None and page_chain != sign_request.chain_id`) and sends the request over the WebSocket.
- Spec says: `WP1_bridge.md` item 5: "`chain_id` reported by the page is exposed as a property; if the page's chain differs from `sign_request.chain_id`, `submit` returns an error result without sending."
- Kind: bug
- Suggested fix: Validate `address` in `hello` with `core.abi.check_address`, require a positive integer `chainId` in `hello` before setting `self._connected`, and fail closed in `BridgeSubmitter.submit` if `self.server.chain_id is None`.

### 6. Reconnecting a wallet in `web/src/main.ts` races `ws.close()` against the new WebSocket handshake and triggers `HTTP 403`
- Severity: low
- Where: `web/src/main.ts:openSocket` (lines 60-77) and `src/access_layer/bridge/server.py:_process_request` (lines 152-158)
- What happens: Clicking a wallet connect button when `ws` is already open calls `ws?.close()` and immediately opens `ws = new WebSocket(...)` without waiting for the old connection to close. If the new WebSocket upgrade request arrives at `BridgeServer._process_request` before the old connection's close frame is processed (`self._conn is not None`), the server rejects the new connection with `403 Forbidden`. In addition, the old socket's `onclose` handler unconditionally sets `$("status").textContent = "Bridge disconnected."`, overwriting the new socket's status. Not recorded in `docs/surfaced/WP1.md`.
- Spec says: `WP1_bridge.md`: "Do not edit `web/` (the browser page). If the page must change, surface it."
- Kind: bug
- Suggested fix: Surface this in `docs/surfaced/WP1.md`; in `web/src/main.ts`, ignore `onclose` events from superseded WebSocket instances and wait for close completion (or reuse the existing open socket to send an updated `hello`).

### 7. `BridgeSubmitter` error dicts on timeout and chain mismatch omit `id` and `account` keys present on `BridgeResult`
- Severity: low
- Where: `src/access_layer/bridge/adapter.py:_error_dict` (lines 39-46) and `submit` (lines 141-155)
- What happens: When `self.server.request(...)` returns a `BridgeResult`, `submit()` returns `res.model_dump()`, which has 7 keys (`id`, `status`, `hash`, `receipt`, `signature`, `error`, `account`). On timeout or chain mismatch, `_error_dict()` returns a 5-key dict (`status`, `hash`, `receipt`, `signature`, `error`), omitting `id` and `account`, and on chain mismatch it returns before validating `node_id` or `sign_request`. (5-key vs 2-key dict shape is noted in `docs/surfaced/WP1.md` #4, but omitting `id` and `account` relative to `BridgeResult` is not.)
- Spec says: `WP1_bridge.md` item 5: "`submit(node_id, sign_request) -> dict # blocking; returns BridgeResult as a plain dict`. `submit` returns a dict with at least `status` (`success`, `reverted`, `rejected`, `error`), `hash`, `receipt`, `signature`, `error`."
- Kind: hidden decision
- Suggested fix: Build adapter error responses via `BridgeResult(id=f"{self.run_id}:{node_id}", status="error", error=..., account=self.server.account).model_dump()` after validating `node_id` and `sign_request`.

---

## Checked and found sound
- **No private keys, no signing, loopback-only bind**: `BridgeServer` refuses any host other than `"127.0.0.1"` (`non_loopback_host`), holds no keys, and only forwards unsigned `SignRequest` payloads; `web/src/main.ts` uses `textContent` exclusively (never `innerHTML` or `eval`).
- **Handshake security**: Per-session `secrets.token_urlsafe(32)` token compared with `hmac.compare_digest`, `Origin` checked against `DEFAULT_ORIGINS` (`http://127.0.0.1:5173`, `http://localhost:5173`), single active page connection enforced, and every handshake refusal returns the same `HTTP 403 Forbidden`.
- **Message size and malformed input handling**: 64 KiB (`64 * 1024` bytes) limit enforced both on the WebSocket server and in `_on_message`; malformed JSON, wrong protocol version (`v != 1`), unknown message types, unknown/completed request IDs, and invalid statuses are dropped and logged without crashing.
- **Run-scoped idempotency and 20-run bound**: Requests are keyed by `(run_id, node_id)` with wire ID `"<run_id>:<node_id>"`; replaying the same `(run_id, node_id)` with an identical deep-copied `SignRequest` returns the cached `BridgeResult` without re-sending, while a modified `SignRequest` raises `ModuleError("bridge", "request_changed")`; stored runs are bounded to `max_runs=20` with `forget_run(run_id)` support.
- **Request serialization**: `self._request_lock` ensures at most one request is in flight to the browser page at a time, and timeouts clean up `self._pending[wire_id]`.
- **`BridgeSubmitter` lifecycle**: Starts `BridgeServer` in a daemon thread (`idempotent`), waits for wallet connection (`wait_connected`), exposes `chain_id`, blocks on `submit(node_id, sign_request)`, and cleanly stops the server and event loop (`idempotent`).

## Not reviewed
- **Live test execution (`pytest`) and live browser wallet session**: Shell commands are prohibited by the review brief, so `tests/pytest/test_bridge.py` and `web/src/main.ts` were verified by static inspection rather than running `pytest` or a live browser with MetaMask/Anvil.
