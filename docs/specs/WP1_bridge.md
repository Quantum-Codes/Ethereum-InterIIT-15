# WP1: bridge keying and executor adapter

Read `docs/specs/COMMON.md` first. Surfaced file: `docs/surfaced/WP1.md`.

## Files you own
- `src/access_layer/bridge/server.py`
- `src/access_layer/bridge/adapter.py` (new)
- `src/access_layer/bridge/__init__.py`
- `tests/pytest/test_bridge.py`
- `docs/bridge_protocol.md`

Do not edit `web/` (the browser page). If the page must change, surface it.

## Known defect to fix
`BridgeServer._results` is keyed by `node_id` alone and never cleared. A second run that also has node `n6`
gets the first run's stored result back and its transaction is never sent to the wallet.

## Decided behaviour
1. **Key.** Every request is identified by `run_id` and `node_id` together. `request(sign_request, node_id,
   run_id, timeout)`; `run_id` is required and must be a non-empty string, otherwise `ModuleError("bridge",
   "bad_run_id")`. The id sent to the page stays one opaque string: `"<run_id>:<node_id>"`.
2. **Idempotency.** A repeated request with the same `run_id`, same `node_id` AND an identical
   `SignRequest` returns the stored result without re-sending. The same `run_id` and `node_id` with a
   DIFFERENT `SignRequest` is an error: `ModuleError("bridge", "request_changed")`. (An approval is bound to
   the full resolved call, not to the node id.)
3. **Lifetime.** `forget_run(run_id)` drops stored results for that run. Stored results are bounded (keep at
   most the 20 most recent runs).
4. **One request at a time.** The page handles one request at a time; the server must not send a second
   request while one is pending. A second concurrent `request()` waits for the first to finish.
5. **Adapter (`bridge/adapter.py`).** The DAG executor is synchronous and calls
   `submit(node_id: str, sign_request: SignRequest) -> dict`. Provide:

   ```
   class BridgeSubmitter:
       def __init__(self, server: BridgeServer, run_id: str, timeout: float = 300): ...
       def start(self) -> None      # runs the server's event loop in a daemon thread; idempotent
       def wait_connected(self, timeout: float) -> str   # returns the wallet account address
       def submit(self, node_id, sign_request) -> dict   # blocking; returns BridgeResult as a plain dict
       def stop(self) -> None
   ```
   `submit` returns a dict with at least `status` (`success`, `reverted`, `rejected`, `error`), `hash`,
   `receipt`, `signature`, `error`. A timeout returns `{"status": "error", "error": "timeout"}` and must not
   leave a pending entry behind. `chain_id` reported by the page is exposed as a property; if the page's chain
   differs from `sign_request.chain_id`, `submit` returns an error result without sending.
6. Everything already in place stays: loopback-only bind, per-session token compared in constant time,
   Origin allow-list, identical 403 for every refusal, 64 KiB limit, malformed messages dropped.

## Tests
Run-id keying (two runs, same node id, both reach the page); identical replay returns the stored result;
changed request raises; `forget_run`; bound of 20 runs; concurrent requests are serialised; adapter round
trip with a fake page in the same process; adapter timeout; chain mismatch.

Update `docs/bridge_protocol.md` to match exactly what the code does.
