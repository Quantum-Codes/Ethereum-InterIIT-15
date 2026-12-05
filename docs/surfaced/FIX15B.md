# Surfaced Questions and Assumptions: FIX15B

## 1. Where `"Start over"` appears while waiting on the wallet
- **Where**: `web/src/components/RunTimeline.tsx` (`RunTimeline`), `web/src/components/ResultPanel.tsx` (`ResultPanel`), `web/src/App.tsx`.
- **Question**: Should `"Start over"` during an active run (including while waiting on the wallet) live on `RunTimeline`, `ApprovalCard`, or `ResultPanel`?
- **What I did for now**: Kept `"Start over"` in `ResultPanel` for `"done"`/`"error"` states and added a matching `"Start over"` button in the `RunTimeline` header whenever `phase` is active (`submitting`, `tagging`, `planning`, `checking`, or `running`), both wired to `ctrl.resetRun()`.
- **Options**: (a) Place it in `RunTimeline` header during active phases (current); (b) also duplicate a `"Start over"` button inside `ApprovalCard` while `phase === "awaiting_wallet" | "awaiting_receipt"`.
- **Risk if left as is**: Users who focus solely on `ApprovalCard` during a stalled wallet prompt must glance down slightly to `RunTimeline` to click `"Start over"`, though `RunTimeline` is visible right below `ApprovalCard` without scrolling on normal viewports.

## 2. Clearing active wallet request on WebSocket disconnect (`sock.onclose`)
- **Where**: `web/src/bridge.ts` (`sock.onclose`), `web/src/state.ts` (`SET_BRIDGE_STATUS`).
- **Question**: When the WebSocket disconnects while a wallet promise is still pending, should the page preserve the lock until reconnect or immediately unlock and abandon the request?
- **What I did for now**: Called `abandonActiveRequest("bridge disconnected")` in `sock.onclose` and cleared `pending.request` in `SET_BRIDGE_STATUS` on `"disconnected"` / `"missing_token"`, so late settlement logs and triggers `STALE_TX_NOTICE` (if a transaction hash arrives) without touching run state or sending over a new socket.
- **Options**: (a) Unlock and abandon on disconnect (current); (b) keep locking until reconnect if `handedToWallet` was true (old behavior, which could permanently wedge the page if the app exited).
- **Risk if left as is**: If the user reconnects a brief transient WebSocket drop while the MetaMask popup is still open and later approves it, the new connection will treat that transaction as stale (`Notice`) instead of delivering its `result`.

## 3. Keeping `BridgeServer._timed_out` cache for non-browser / legacy clients
- **Where**: `src/access_layer/bridge/server.py` (`_timed_out`, `request()`).
- **Question**: Since the browser page no longer sends a WebSocket `result` after `cancel` or run end, should `BridgeServer`'s `_timed_out` late-result cache be removed?
- **What I did for now**: Left `_timed_out` intact on `BridgeServer` because `tests/pytest/test_bridge.py::test_timeout_late_result_kept_and_returned_on_retry` explicitly asserts this server behavior for clients that do send a late `result`.
- **Options**: (a) Keep `_timed_out` in `BridgeServer` (current); (b) reject late `result` messages on `cancel` at the server as well (would break existing `test_timeout_late_result_kept_and_returned_on_retry`).
- **Risk if left as is**: Low; dead weight only for browser sessions that follow the FIX15B page rule, while still useful for direct WebSocket callers/tests.

## 4. Server timeout with a `hash` when `ctx.rpc is None`
- **Where**: `src/access_layer/dag/executor.py` (`_classify_non_success_tx`).
- **Question**: What error code should `_classify_non_success_tx` raise if `receipt` has `status == "error"`, `error == "timeout"`, a non-empty `hash`, AND `ctx.rpc is None`?
- **What I did for now**: Raised `wallet_no_answer` (`"The wallet did not answer in time. Check the wallet window before trying again."`) whenever `is_timeout` is true and either `tx_hash` is empty or `ctx.rpc is None` (note real `app` sessions always provide `ctx.rpc`).
- **Options**: (a) Raise `wallet_no_answer` on timeout when `ctx.rpc is None` (current); (b) raise `tx_failed` whenever `tx_hash` is present and `ctx.rpc is None`.
- **Risk if left as is**: Only affects synthetic unit tests passing `rpc=None` with both `error="timeout"` and `hash`; normal `app` runs always supply `ctx.rpc` and classify by RPC when a hash is present.

## 5. Verification commands not executed (`pytest`, `tsc --noEmit`, `vite build`)
- **Where**: All files edited in `FIX15B`.
- **Question**: Were the test suite, TypeScript type-checker, and production page bundle verified by running commands?
- **What I did for now**: Did not execute any shell commands because `FIX15B` disallowed running shell commands; performed careful line-by-line review of edited TypeScript types, strict-mode compatibility, CSS classes, Python imports/signatures, and test fixtures instead.
- **Options**: Run `.venv/Scripts/python.exe -m pytest -q` and `npm --prefix web run build` (`tsc --noEmit && vite build`), plus an end-to-end browser + wallet test of stale approval & Start over while awaiting the wallet.
- **Risk if left as is**: Syntax, strict-TS, or runtime integration issues would not be caught until the test suite and Vite build are run by the coordinator/next step.
