# FIX43 Surfaced Report: Always-on Bridge & PIN-Started Sessions

## Summary of Changes

Implemented FIX43 (`docs/specs/FIX43_always_on_bridge_pin_session.md`): removed the terminal URL token, made the bridge always-on across reconnects, enforced strict pre-PIN locking (including stripping settings from pre-PIN `hello`), tied sessions to PIN verification with an in-memory session id, and added the `lock` wire message to end sessions cleanly.

### `--connect-timeout` decision
Kept `--connect-timeout` in `access_layer.app.__main__` as an accepted, deprecated, and ignored CLI flag (default `None`; logs a deprecation warning if passed) so existing launch scripts do not break. `AppSession.start()` no longer blocks waiting for a page or exits with `not_connected`.

## Files Changed

### Backend
- `src/access_layer/bridge/server.py`
  - Removed `token` parameter, `self.token`, and query-token verification in `_process_request()`; kept `127.0.0.1` loopback binding, `Origin` allowlist check, and single-connection (`busy`) enforcement.
  - Updated `page_url()` to return the plain page origin (`http://127.0.0.1:5173`) for the default port `8765`, or `http://127.0.0.1:5173/?port=<port>` for a non-default port.
  - Added `self._session_id` (`secrets.token_urlsafe(32)` created on successful `pin_auth`, never logged, never persisted, never sent on the wire; cleared on disconnect, `lock`, and `stop()`).
  - Updated `_hello_reply_payload()` to withhold all settings (`cloud_setup`, RPC/model/exchange/search options, `cloud_reader_available`, `ask_before_every_signing`) while locked, sending only `{"v": 1, "type": "hello", "locked": true, "pin_configured": ...}`. Sends the full unlocked `hello` (`locked: false` + settings) immediately after `pin_auth` succeeds.
  - Enforced pre-PIN refusal (`pin_required`) for every incoming message type other than `hello` and `pin_auth` (`setup` -> `setup_result` with `code="pin_required"`, `list_models` -> `model_list` with `code="pin_required"`, all other types -> `status` error with `detail.code="pin_required"`).
  - Added `"lock"` message handler (`_LOCK_KEYS = {"v", "type"}`): resets `_pin_verified` and `_session_id`, cancels any active run cleanly via `_cancel_active_run("run_stopped", "session locked by user", send_cancel=True)` (or drains queued prompts), and sends the locked `hello`.
- `src/access_layer/bridge/__main__.py`: updated docstring (no token).
- `src/access_layer/app/session.py`: updated `AppSession.start()` to start the bridge, print `Open the page: <url>`, and return immediately without calling `wait_connected()`.
- `src/access_layer/app/__main__.py`: deprecated and ignored `--connect-timeout` (default `None`, logs warning if provided).

### Web Frontend
- `web/src/bridge.ts`: replaced `readParams()` token parsing with `readPort()` (reads `#port=` / `?port=`, defaults to `8765`), removed `missing_token` state, connected directly to `ws://127.0.0.1:${port}/`, added `sendLock()`, and dispatched `SESSION_LOCKED` on `hello` with `locked: true`.
- `web/src/types.ts` & `web/src/state.ts`: removed `missing_token` and `tokenPresent`, added `pinVerified` and `SESSION_LOCKED`, cleared `pinVerified` / `cloudSetup` / stale `pin_required` notices on disconnect or lock.
- `web/src/components/HeaderBar.tsx`: removed `tokenPresent` / `missing_token`; always shows "Reconnect bridge" when disconnected.
- `web/src/components/LoginGate.tsx`: guarded unlock strictly on `pinVerified`, added reconnect trigger when disconnected, replaced "Skip Wait →" with `pinVerified`-gated "Continue →", and wired `CANCEL` on the connecting step to `onCancelSession` (`sendLock`).
- `web/src/App.tsx`: wired Lock button to `ctrl.sendLock()`, added `useEffect` to return to the PIN screen whenever the bridge disconnects or `pinVerified` becomes `false` (no stuck `pin_required` error), and updated `handleRelogin`.

### Tests
- Added `tests/pytest/test_fix43_bridge_pin_session.py` (7 tests covering tokenless handshake, wrong/missing Origin 403, second-page 403, repeated reconnects, always-on `AppSession.start()`, deprecated `--connect-timeout`, pre-PIN `hello` stripping, `pin_required` refusal for all non-`hello`/`pin_auth` messages, post-PIN full `hello` & silent `_session_id`, 5-attempt 30 s brute-force lockout over WebSocket, and session end + active run cancellation on disconnect/reload/`lock`).
- Updated existing tests for the tokenless handshake and always-on `start()`:
  `tests/pytest/test_bridge.py`, `tests/pytest/test_app.py`, `tests/pytest/test_fix25_preview.py`, `tests/pytest/test_fix31.py`, `tests/pytest/test_fix32.py`, `tests/pytest/test_fix33.py`, `tests/pytest/test_fix34.py`, `tests/pytest/test_fix37.py`, `tests/pytest/test_fix41_search_providers.py`, `tests/pytest/test_fix41b_search_key.py`, `tests/pytest/test_model_catalog.py`, `tests/pytest/test_one_settings_both_networks.py`.

### Documentation & Failure Log
- `README.md`: updated Run section (plain address `http://127.0.0.1:5173`, always-on bridge, PIN starts session, Lock/reload/disconnect ends session, and first-time PIN known limitation).
- `docs/bridge_protocol.md`: documented tokenless handshake, locked state, pre-PIN vs post-PIN `hello`, `lock` message, and in-memory session id semantics.
- `evidence/FAILURE_LOG.md`: logged `FL-040` (first-time PIN setup without a terminal setup code, status: `known limitation`, theoretical protection: one-time setup code printed in the terminal).

## Check Results
- `.venv/Scripts/python.exe -m pytest -q --tb=short`: **1177 passed, 2 failed** (only the 2 known Windows `0o600` permission failures in `tests/pytest/test_oa_tickets.py`; +7 new tests vs. 1170 baseline, 0 regressions).
- `npm --prefix web run build`: **PASS** (`tsc --noEmit && vite build`, built in 2.48s).
- `evidence/attack_suite_v1`: **PASS** (`159 cases loaded, 0 invalid`; only known failures `MAL-006`, `TAM-008`, `TAM-009`).

## Anything Not Done
- None. All items in `FIX43_always_on_bridge_pin_session.md` are implemented and verified.
