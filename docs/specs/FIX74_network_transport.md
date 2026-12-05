# FIX74 — Network transport and egress panel (red-team D-1, D-2, D-3, D-5, D-6, D-7, E-1, E-2, G-3) · agy Neon high

Read `FIX71_78_COMMON.md` first. Worktree `code_fix74`, branch `fix74-network-transport`.
Your files: `src/access_layer/net/transport.py`, `app/egress.py`, `core/rpc.py`, `app/oa_tickets.py`, `app/model_catalog.py`,
and in `app/session.py` ONLY `_read_llama_context_size` (~L2532-2547).
Details: `redteam_scratch\findings\D.md`, `E.md`, and `DE_verified.md` (its fixes are better than D.md's in places).

1. **D-1 (High)**: `_follow_redirect` (transport.py ~L423) refuses any redirect whose scheme is not http/https; and no
   opener (`_tor_opener`, `_direct_opener`) contains FTPHandler/FileHandler/DataHandler (build an `OpenerDirector` with only
   the handlers needed, or add refusing handlers for `ftp`, `file`, `data`). Test like `repro\D\d1_ftp_redirect_bypass.py`:
   0 direct connections.
2. **D-2**: `_direct_opener` includes `urllib.request.ProxyHandler({})`; `_read_llama_context_size` goes through
   `transport.urlopen(..., purpose="local model")`.
3. **D-3 + E-1**: outside a run scope use `fresh_isolation()` per call (not the last run's credential); inside a run derive a
   per-destination-host credential `hmac(run_credential, host)[:32]` so model host, RPC and search get different circuits;
   `redeem_ticket_code` uses one fresh isolation for its calls.
4. **E-2**: `HttpRpcClient` always sends `"id": 1` (core/rpc.py ~L222-226); check nothing matches responses by id.
5. **D-6**: refuse a redirect from a non-loopback host to a loopback host; `is_loopback_host` (egress.py ~L39) accepts only
   exact `localhost` and loopback IPs, not `*.localhost`.
6. **D-5**: add a `kind="redirect"` egress record when `_follow_redirect` leaves for another host.
7. **D-7**: when `_open` fails before sending (`tor_unavailable`, `tor_blocked`, `tor_impossible`, `pysocks_missing`), note
   route `not_sent` so the panel does not say "User IP address" or show a DNS row for a call that never left.
8. **G-3**: `EgressRecorder._scrub` (egress.py ~L101-106) also runs `screening.secret_scanner.scan_and_redact`.

Tests in `tests/pytest/test_fix74_transport.py`, loopback fakes only.
