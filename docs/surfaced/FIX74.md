# FIX74 — Network transport and egress panel

- **Branch / worktree:** `fix74-network-transport` (`code_fix74`)
- **Red-team IDs fixed:** **D-1 (High), D-2, D-3, D-5, D-6, D-7, E-1, E-2, G-3**

## What changed

- **`src/access_layer/net/transport.py`**
  - `_build_http_opener`, `_direct_opener`, `_tor_safe_handlers`, `_tor_opener` (**D-1, D-2**): replaced `urllib.request.build_opener` with `_build_http_opener`, which constructs an `OpenerDirector` without `FTPHandler`, `FileHandler`, or `DataHandler` and strips those handlers if passed by callers. `_direct_opener` installs `ProxyHandler({})` by default so `HTTP(S)_PROXY` and the Windows system proxy are ignored on loopback/direct/own-IP calls (preserving an explicit caller `ProxyHandler` such as `make_fetcher(proxy=...)` in direct mode).
  - `_TransportRedirectHandler._handle_redirect`, `redirect_request`, `_follow_redirect`, `_open`, `_is_local_redirect_target` (**D-1, D-6**): refuse any non-`http(s)` scheme (direct or redirected, cross-host or same-host) and any redirect from a non-loopback host to a loopback IP, `localhost`, or `*.localhost` with `ModuleError("net.transport", "tor_blocked", ...)`.
  - `_open`, `_host_credential` (**D-3, E-1**): inside `run_scope`, derive per-destination-host SOCKS credentials `hmac(run_credential, host)[:32]` (and preserve `isolation=None` across cross-host redirects so targets get their own circuit); outside `run_scope`, use `fresh_isolation()` per call.
  - `_notify_redirect`, `_follow_redirect` (**D-5**): notify `EgressRecorder.record_redirect` when a cross-host redirect is followed.
  - `_open` (**D-7**): call `_notify(host, "not_sent")` before raising `pysocks_missing`, `tor_unavailable`, `tor_blocked`, or `tor_impossible`.
- **`src/access_layer/app/egress.py`**
  - `is_loopback_host` (**D-6**): accept only exact `localhost` and loopback IPs (reject `*.localhost`).
  - `EgressRecorder.record_redirect` (**D-5**): append a `kind="redirect"` record (plus DNS row, dropped automatically for `tor`/`not_sent`).
  - `EgressRecorder.note_route`, `to_dict`, `_with_route` (**D-7**): accept `"not_sent"` without overriding `"tor"`/`"own_ip"`, rewrite `disclosed` to `"Not sent (Tor unavailable or the site refused Tor)"`, and drop `"dns"` rows for `"not_sent"`.
  - `EgressRecorder._scrub` (**G-3**): also run `screening.secret_scanner.scan_and_redact(..., "[REDACTED:{kind}]")`.
- **`src/access_layer/core/rpc.py`**
  - `HttpRpcClient.__init__`, `HttpRpcClient.call` (**E-2**): remove session-long `_id` counter and always send constant `"id": 1` (verified nothing matches responses by id).
- **`src/access_layer/app/oa_tickets.py`**
  - `redeem_ticket_code`, `fetch_model_ticket_cost` (**D-3, E-1**): bind one `transport.fresh_isolation()` across both `redeem_ticket_code` calls (`GET /api/ticket/issue/public-key` and `POST /api/alpha-register`), and use `fresh_isolation()` in `fetch_model_ticket_cost` when using default `_http_json`.
- **`src/access_layer/app/session.py`**
  - `_read_llama_context_size` only (**D-2**): route `GET /props` through `net_transport.urlopen(..., purpose="local model")`.
- **`src/access_layer/app/model_catalog.py`**: no edit needed; `_http_get` already calls `transport.urlopen(..., purpose="model list")` and propagates `ModuleError`, so D-1/D-3/D-6/D-7 protect it centrally.

## Tests added and existing tests updated

- **Added:** `tests/pytest/test_fix74_transport.py` (26 test cases, loopback fakes only) covering D-1 (openers, direct & redirected `ftp://`/`file://`/`data:` for `urlopen`, `HttpRpcClient`, `model_catalog`, `oa_tickets`, 0 direct FTP connects), D-2 (env proxy ignored on loopback + `_read_llama_context_size`), D-3 + E-1 (per-host circuits, cross-host redirect isolation, outside-run fresh circuits, `redeem_ticket_code`, `fetch_model_ticket_cost`), E-2 (constant `id=1`), D-6 (`is_loopback_host`, loopback/`*.localhost` redirects), D-5 (`kind="redirect"`), D-7 (`not_sent` route & DNS drop), and G-3 (`secret_scanner` scrubbing). Also re-ran `redteam_scratch/repro/D/d1_ftp_redirect_bypass.py`: 0 direct FTP connects across all 3 callers.
- **Updated existing tests (intentional behaviour changes):**
  - `tests/pytest/test_net_transport.py::test_runs_and_keys_get_separate_circuits`: wrapped same-run calls in `t.run_scope(None, None)` (D-3 gives calls outside `run_scope` fresh circuits).
  - `tests/pytest/test_tor_session.py::test_no_module_opens_connections_outside_the_network_layer`: removed `app/session.py` from `allowed` and updated `urllib.request.urlopen(` count assertion from `1` to `0` (D-2).

## Verification counts

- **pytest:** `1786 passed` (0 failed, 0 skipped).
- **Attack suite (`--validate` + fixed-plan run):** 194 cases loaded, 0 invalid; **105 pass, 23 known_failure, 66 skipped (`--llm`), 0 fail, 0 error**; all LEG cases pass. (No attack-suite YAML cases map to FIX74 IDs.)

## Not fixed / Files outside list

- **Not fixed:** None — all assigned FIX74 items (D-1, D-2, D-3, D-5, D-6, D-7, E-1, E-2, G-3) are fixed.
- **Files touched outside spec list:** Only the two existing tests listed above (`tests/pytest/test_net_transport.py`, `tests/pytest/test_tor_session.py`), whose assertions directly tested the pre-D-2/D-3 behaviour.
