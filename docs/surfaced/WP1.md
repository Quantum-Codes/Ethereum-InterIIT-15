# Surfaced decisions and findings: WP1 (bridge)

## 1. `web/index.html` CSP hardcodes WebSocket port 8765
- Where: `web/index.html` line 6 (`connect-src 'self' ws://127.0.0.1:8765 ...`) vs `BridgeServer.page_url()` / `BridgeServer(port=...)`
- Question: `BridgeServer` accepts any `port` (including `port=0`) and passes `&port=<port>` in `page_url()`, but `web/index.html` has a Content-Security-Policy allowing only `ws://127.0.0.1:8765`. Should `web/index.html` allow local ports or should non-8765 ports be forbidden outside tests?
- What I did for now: Kept `BridgeServer(port=8765)` default unchanged and left `web/` untouched (outside WP1 ownership).
- Options: (a) Update `web/index.html` CSP (or generate/serve it with the chosen port); (b) Keep port `8765` fixed for browser runs and use `port=0` only in Python unit tests.
- Risk if left as is: Any real browser session launched against a `BridgeServer` on a port other than `8765` will have its WebSocket connection blocked by browser CSP.

## 2. No protocol `cancel` message after server-side timeout (`web/src/main.ts` stays `busy`)
- Where: `web/src/main.ts:handleRequest` and `docs/specs/WP1_bridge.md` items 4 & 5
- Question: When `BridgeServer.request()` times out, the server removes `_pending[wire_id]` and releases its request lock, but `web/src/main.ts` has no `cancel` message handler. The page keeps the approval prompt open with `busy = true` until the user clicks Approve or Deny.
- What I did for now: Cleared `_pending` and released `_request_lock` on timeout in Python as required, without adding an unimplemented `cancel` message to the wire protocol or editing `web/`.
- Options: (a) Add `{"v": 1, "type": "cancel", "id": "..."}` to the protocol and handle it in `web/src/main.ts` to dismiss the prompt and reset `busy = false`; (b) Leave as is and require the user to click Deny on any timed-out prompt before the next request.
- Risk if left as is: After a timeout, a subsequent `submit()` call will immediately fail with `{"status": "error", "error": "page busy"}` if the user has not yet clicked Approve/Deny on the previous prompt, or the user may approve a timed-out prompt whose result Python drops as unknown.

## 3. Stale `account` / `chainId` in `web/src/main.ts` if wallet switches after connect
- Where: `web/src/main.ts:openSocket` and `src/access_layer/bridge/server.py:_handler`
- Question: `web/src/main.ts` sends `hello` only once on `ws.onopen`, so switching account or network in the browser wallet afterward does not update `BridgeServer.account` or `BridgeServer.chain_id`. (Previously `BridgeServer._handler` also retained `account`, `chain_id`, and `wallet` after disconnect.)
- What I did for now: Cleared `self.account`, `self.chain_id`, and `self.wallet` in `_handler`'s `finally:` block on disconnect, ignored boolean `chainId` values in `hello`, and left `web/` untouched.
- Options: (a) Watch account/chain changes in `web/src/main.ts` (`watchAccount` / `watchChainId`) and send updated `hello` messages; (b) Keep `hello` once per connection and rely on the page's signing-time `getChainId` check.
- Risk if left as is: `BridgeSubmitter.chain_id` can report a stale chain after a mid-session wallet network switch, causing `BridgeSubmitter.submit()` to reject a valid switched chain (or pass through a mismatched one to the page's check).

## 4. Shape of `BridgeSubmitter.submit()` error dict on timeout and chain mismatch
- Where: `docs/specs/WP1_bridge.md` item 5 and `src/access_layer/bridge/adapter.py:_error_dict`
- Question: The spec states `submit` returns a dict with at least `status`, `hash`, `receipt`, `signature`, `error`, and then states "A timeout returns `{"status": "error", "error": "timeout"}`". It is ambiguous whether timeout and chain-mismatch error dicts should include `hash: None, receipt: {}, signature: None` or omit them.
- What I did for now: Included all five keys (`{"status": "error", "hash": None, "receipt": {}, "signature": None, "error": ...}`) so every return value from `submit()` satisfies the "at least `status`, `hash`, `receipt`, `signature`, `error`" contract.
- Options: (a) Keep the 5-key dict; (b) Return strictly the 2-key dict `{"status": "error", "error": ...}` for adapter-synthesised errors.
- Risk if left as is: A caller or test asserting exact dict equality `res == {"status": "error", "error": "timeout"}` would fail; conversely, omitting the other 3 keys would break callers expecting all 5 keys on every `submit()` return.

## 5. Behaviour when `hello` omits `chainId` in `BridgeSubmitter.submit()`
- Where: `src/access_layer/bridge/adapter.py:BridgeSubmitter.submit` and `src/access_layer/bridge/server.py:_on_message`
- Question: `BridgeServer._on_message` allows a `hello` message without `chainId` (leaving `self.chain_id = None`). Should `BridgeSubmitter.submit()` fail closed when `self.chain_id is None`, or only when `self.chain_id` is known and differs from `sign_request.chain_id`?
- What I did for now: Rejected in `submit()` only when `self.server.chain_id is not None and self.server.chain_id != sign_request.chain_id`.
- Options: (a) Fail closed with an error result if `chain_id is None`; (b) Require `chainId` in `hello` in `_on_message`; (c) Keep current behaviour (delegate to page's signing-time check when `chainId` was omitted).
- Risk if left as is: If a custom page omits `chainId` in `hello`, `BridgeSubmitter` will forward the request to the page instead of pre-rejecting it on chain mismatch.

## 6. Value of `BridgeResult.id` (`"<run_id>:<node_id>"` vs `node_id`)
- Where: `src/access_layer/bridge/server.py:_on_message` and `docs/specs/WP1_bridge.md` item 1
- Question: The wire `id` sent to the page is `"<run_id>:<node_id>"`, which the page echoes back in `result`. Should `BridgeResult.id` store `"<run_id>:<node_id>"` or strip the prefix back to `node_id`?
- What I did for now: Stored the wire id `"<run_id>:<node_id>"` in `BridgeResult.id` directly as received from the page.
- Options: (a) Keep `BridgeResult.id == "<run_id>:<node_id>"`; (b) Strip `<run_id>:` and store `node_id` in `BridgeResult.id`.
- Risk if left as is: Any downstream consumer reading `result["id"]` expecting bare `node_id` will see `"<run_id>:<node_id>"`.

## 7. Run-eviction policy (LRU vs FIFO), `forget_run` synchronicity, and `:` in IDs
- Where: `src/access_layer/bridge/server.py:forget_run`, `_lookup_result`, `_store_result`
- Question: (a) Does "keep at most the 20 most recent runs" mean LRU (replaying a run refreshes recency) or FIFO (insertion order)? (b) Should `forget_run(run_id)` be synchronous or `async`? (c) Are `:` characters allowed in `run_id` / `node_id`?
- What I did for now: Used `OrderedDict` with LRU (`move_to_end` on store and replay); made `forget_run(run_id)` synchronous (validating non-empty `run_id`, no-op if absent); keyed `_results` as `OrderedDict[run_id, dict[node_id, _StoredEntry]]` so `:` in `run_id` cannot cause cache collisions while `_request_lock` ensures only one request is in `_pending` at a time.
- Options: Use strict FIFO instead of LRU; make `forget_run` async; reject `:` in `run_id` or `node_id`.
- Risk if left as is: Calling `await server.forget_run(...)` would fail with `TypeError`; FIFO vs LRU differs only if >20 runs are interleaved with replays of older runs.

## 8. Timeout scope for queued concurrent requests and non-timeout `ModuleError`s in `BridgeSubmitter`
- Where: `src/access_layer/bridge/server.py:request` and `src/access_layer/bridge/adapter.py:BridgeSubmitter.submit`
- Question: (a) When a concurrent `request()` waits for an active request to finish, should `timeout` include the lock-wait time or start only once the request is sent? (b) Should `BridgeSubmitter.submit()` convert non-timeout `ModuleError`s (such as `not_connected`, `stopped`, `request_changed`) into `{"status": "error", ...}` dicts or raise them?
- What I did for now: Applied `asyncio.timeout(timeout)` across the whole `request()` (lock wait + wallet wait) so `request(..., timeout=T)` never blocks longer than `T`; converted only `timeout` (and `chain_id` mismatch) to an error dict in `submit()`, letting other `ModuleError`s propagate (which `dag/executor.py` catches as `submit_error`).
- Options: (a) Apply `timeout` only after acquiring `_request_lock`; (b) Catch `not_connected`/`stopped` in `submit()` and return error dicts while still raising `request_changed`.
- Risk if left as is: If a prior request holds the page for nearly `timeout` seconds, a queued second request with the same `timeout` may time out before receiving a reply.

## 9. Tests not executed (Rule 8)
- Where: `tests/pytest/test_bridge.py`
- Question: Rule 8 forbids running shell commands in this session, so `pytest` has not been executed after these edits.
- What I did for now: Wrote and reviewed all 18 tests in `tests/pytest/test_bridge.py` against `src/access_layer/bridge/server.py` and `src/access_layer/bridge/adapter.py` statically.
- Options: Orchestrator runs `.venv/Scripts/python.exe -m pytest -q tests/pytest/test_bridge.py`.
- Risk if left as is: Runtime or environment-specific issues (e.g. `websockets` version behaviour or timing flakiness) remain unverified until the orchestrator runs the suite.

## FIX1: Receipt polling on non-local chains (`mainnet` / `sepolia`) is blocked by CSP
- Where: `web/index.html` (`Content-Security-Policy` `connect-src`) and `web/src/main.ts` (`transports`, `waitForTransactionReceipt`)
- Question: `web/index.html` CSP now restricts `connect-src` to `'self' ws://127.0.0.1:* http://127.0.0.1:* http://localhost:*` (no remote hosts). However, `web/src/main.ts` configures wagmi with `http()` transports for `mainnet` and `sepolia` and calls `waitForTransactionReceipt(config, { hash, chainId })`, which uses viem's default remote public HTTP RPC URLs on non-local chains and is blocked by CSP after `sendTransaction` broadcasts the transaction.
- What I did for now: Updated `web/index.html` CSP as specified without adding any remote hosts, and preserved `hash` in the `error` result in `web/src/main.ts` when `sendTransaction` already succeeded before `waitForTransactionReceipt` failed.
- Options: (a) Poll `eth_getTransactionReceipt` through the connected wallet connector's EIP-1193 provider (`connector.getProvider()`) instead of wagmi's remote `http()` transport; (b) Have the page return immediately with `hash` after `sendTransaction` and let Python's `verify_mined` poll the mined receipt via `ctx.rpc`.
- Risk if left as is: Transactions broadcast on `mainnet` or `sepolia` will succeed in the wallet extension and then return `status="error"` (with `hash` populated) when `waitForTransactionReceipt` is blocked by CSP.

## FIX1: `forget_run(run_id)` while a request for `run_id` is in-flight
- Where: `src/access_layer/bridge/server.py:_forget_run_on_loop` and `request`
- Question: When `forget_run(run_id)` sends `cancel` to the page for an active request, the page closes the prompt and answers nothing further for that `id`. What should the waiting `BridgeServer.request()` call return or raise?
- What I did for now: Rejected the active future with `ModuleError("bridge", "run_forgotten", ...)` so `request()` unblocks immediately without caching a result or recording a timed-out entry.
- Options: (a) Raise `ModuleError("bridge", "run_forgotten", ...)` (current); (b) Return a `BridgeResult(status="error", error="run_forgotten")` without caching.
- Risk if left as is: A caller invoking `forget_run(run_id)` concurrently with an active `submit()` receives `ModuleError("bridge", "run_forgotten")` instead of an error dict.

## FIX1: Python and TypeScript checks not executed
- Where: `tests/pytest/test_bridge.py`, `web/src/main.ts`
- Question: Shell commands are prohibited in this session, so neither `pytest` nor `tsc --noEmit` / `vite build` was run after the FIX1 edits.
- What I did for now: Reviewed all Python and TypeScript changes statically and added unit tests in `tests/pytest/test_bridge.py`.
- Options: Orchestrator runs `.venv/Scripts/python.exe -m pytest -q tests/pytest/test_bridge.py` and `npm --prefix web run build` (or `tsc --noEmit`).
- Risk if left as is: TypeScript type errors or runtime test issues remain unverified until executed by the orchestrator.
