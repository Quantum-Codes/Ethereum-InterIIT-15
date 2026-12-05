# FIX44 report: every outbound request through Tor, ask before using the user's own IP

Built 30 Nov 2026. Spec: `FIX44_tor_for_every_outbound_call.md` (evidence session). Not committed (team pushes
with GitHub Desktop).

## How it was run

- Orchestrator: Claude (Opus 5.5) wrote the transport module, the core tests, the session wiring (own-IP
  question, Helios, settings, start-up check, egress routes), reviewed every helper diff and ran all checks.
- Helpers (per the user's override): the Antigravity CLI `agy` with Gemini 4 models, in `accept-edits` mode,
  file tools only (no terminal):
  - Hydrogen, medium: call sites in `front/llm.py`, `app/model_catalog.py`, `core/rpc.py`, `app/oa_tickets.py`;
    README, `docs/bridge_protocol.md`, `docs/failure_analysis.md`, `evidence/FAILURE_LOG.md`.
  - Neon, medium: `webfetch/fetch.py` + `webfetch/search.py` (DNS change, opener), and the page (Settings
    Network panel, egress route badges, error texts).
  - Hydrogen low was tried for the read-only sweep but needs terminal permission in headless mode; the
    sweep was done by the orchestrator with grep instead (auto-approving the helper's commands was not used).

## Design decisions

- **SOCKS5 with remote DNS** (`socks5h://127.0.0.1:9050`) through **PySocks 1.7.1** (added to
  `requirements.txt`, installed with the user's OK). Chosen over HTTPTunnelPort because Tor's SOCKS port is
  on by default (system tor and Tor Browser on 9150) and needs no torrc change.
- PySocks's bundled urllib handler calls `ssl.match_hostname`, removed in Python 3.12+, so the module has
  its own small handler: a PySocks socket wrapped with Python's default HTTPS context (certificates and
  hostnames verified).
- **One interface** (`net/transport.py`): `urlopen(...)` and `build_opener(*handlers, purpose)`, so call
  sites keep their own handlers (llm's no-redirect handler, fetch's redirect checks). In Tor mode any
  caller-supplied `HTTPHandler`/`HTTPSHandler`/`ProxyHandler` is dropped so nothing can open a connection
  around Tor; environment proxies are ignored.
- **Default mode**: the module stays `direct` until the app configures it, so library use and the
  existing tests are unchanged; the app configures `network.mode` from settings (default `tor`).
- **Circuit isolation**: a random SOCKS username per run (`new_run_isolation`, Tor's IsolateSOCKSAuth) and a
  fresh one per minted zk-API key (`fresh_isolation` in `request_unlinkable_key`). Never logged.
- **Blocked by a site**: HTTP 403/429, a 503 with a Cloudflare/captcha page, or a TLS/connection reset ->
  one retry on a new circuit -> question to the user through the existing run question path
  ("Use my IP once" / "No, skip"), never remembered; "never" or no run in progress -> `tor_blocked`.
- **DNS**: in Tor mode `fetch.py` makes no `getaddrinfo` call for remote names; local-only names and literal
  private IPs are refused by name; private addresses behind public names rely on Tor's
  `ExitPolicyRejectPrivate`.
- **Helios**: started without a proxy (could not be tested: the binary needs glibc 2.38, this machine has
  2.35), so with Tor on and Helios ticked the run asks once per run or refuses with `helios_no_tor`.

## Files changed

- New: `src/access_layer/net/__init__.py`, `src/access_layer/net/transport.py`,
  `web/src/components/NetworkPanel.tsx`, `docs/failure_analysis.md`, `docs/surfaced/FIX44.md`,
  `tests/pytest/fake_socks.py`, `tests/pytest/test_net_transport.py`, `tests/pytest/test_tor_session.py`.
- Call sites: `front/llm.py`, `app/model_catalog.py`, `core/rpc.py`, `app/oa_tickets.py`,
  `webfetch/fetch.py`, `webfetch/search.py`.
- App: `app/session.py` (settings `network`, start-up Tor check, per-run circuit and own-IP question,
  Helios consent, page payload, saving), `app/__main__.py`, `app/egress.py` (`route` per record),
  `bridge/server.py`, `bridge/adapter.py`.
- Page: `web/src/App.tsx`, `bridge.ts`, `types.ts`, `state.ts`, `components/WhatLeftPanel.tsx`.
- Settings and docs: `examples/app_settings.json`, `examples/app_settings.cloud.json`, `requirements.txt`,
  `README.md`, `docs/bridge_protocol.md`, `evidence/FAILURE_LOG.md` (FL-041 to FL-044).

## Tests added (33)

- `tests/pytest/test_net_transport.py` (22): Tor by hostname with no direct connect and no local DNS (socket and
  getaddrinfo patched to fail), every path at once (cloud model, model list, zkAPI station, RPC, DuckDuckGo,
  page fetch, search API), loopback stays direct, Tor down -> `tor_unavailable`, ordinary HTTP errors pass
  through with their body, block -> new circuit -> ask -> yes/no, nothing remembered, "never" and no-run do
  not ask, run and key isolation, direct mode, caller handlers cannot bypass Tor, settings validation and
  default, local names refused without DNS.
- `tests/pytest/test_tor_session.py` (11): a whole run whose cloud model is blocked (question text and buttons, yes
  -> one own-IP request with `route: "own_ip"`, no -> `tor_blocked`, "never" -> no question), Helios
  ask/refuse (4 cases), network settings load/save/page payload and bad values, egress route stamping,
  the grep guard (no `urlopen`/`build_opener`/`HTTP(S)Connection`/`create_connection` outside the transport,
  except the loopback llama-server `/props` read), and the page wiring.

## Checks

- `pytest -q`: **1254 passed** (Linux; the two Windows-only `test_oa_tickets.py` permission failures do not
  occur here).
- `npm --prefix web run build`: **pass**.
- Attack suite: **159 cases loaded, 0 invalid**; failures only the known MAL-006, TAM-008, TAM-009.

## Hand-test sheet (real Tor: system `tor` service, 127.0.0.1:9050; times in seconds)

| # | Test | Tor | direct |
|---|---|---|---|
| 1 | Start-up, Tor running | PASS "Tor: connected (exit IP is a Tor exit)", 1.7 | n/a |
| 1 | Start-up, Tor stopped (closed port, simulated: stopping the service needs sudo) | PASS "Tor: NOT reachable at 127.0.0.1:9"; network requests `tor_unavailable`; llama-server and Anvil untouched | n/a |
| 2 | Model list zkAPI (Open Anonymity + OpenRouter) | PASS 13.7 (347 models) | PASS 5.8 |
| 2 | Model list Gemini | **blocked** 12.6 (HTTP 403 after a new circuit) | PASS 0.3 (20 models) |
| 2 | Model lists OpenAI, Grok, Anthropic | not done (no keys) | |
| 3 | Cloud call Gemini Flash | **blocked** 8.2 (HTTP 403) | PASS 2.5 |
| 3 | zkAPI station `/chat/model-tickets` | PASS 5.3 | PASS 0.9 |
| 3 | zkAPI run with tickets, two keys' exit IPs | not done (no tickets); key isolation covered by tests | |
| 4 | Web search DuckDuckGo | PASS 4.2 | FAIL 0.7 (DuckDuckGo bot check on the home IP) |
| 4 | Tavily, SearXNG | not done (no Tavily key; no SearXNG running) | |
| 4 | Page fetch ethereum.org | PASS 8.5 | PASS 0.7 |
| 5 | RPC PublicNode `eth_blockNumber` | PASS 2.2 | PASS 0.2 |
| 5 | RPC Pocket | **blocked** 6.8 (HTTP 403) | PASS 6.0 |
| 5 | Ankr, dRPC, ENS, swap quote | not done (keys / browser) | |
| 6 | Helios through Tor | not done (Helios binary needs glibc 2.38) | |
| 7 | Full send signed in MetaMask | not done (needs the browser and the user's wallet) | |
| 8 | Anvil + local model with Tor stopped | PASS (loopback never uses Tor; unit-tested and simulated) | |
| 9 | "What left this computer" routes | PASS in tests (via Tor / from your own IP); not checked in the live page | |

The own-IP question in a live page (blocked host -> "Use my IP once") was not clicked through by hand; it is
covered end to end by `test_tor_session.py` with the real planner and session.

## Services that block Tor (30 Nov 2026)

- Google Gemini API (`generativelanguage.googleapis.com`): HTTP 403 for the model list and chat (FL-041).
  With the default `ask`, every Gemini request in a run asks the user; the zkAPI path works through Tor.
- Pocket Network Sepolia RPC: HTTP 403 (FL-042). PublicNode works through Tor.

## Not done / limits

- Helios is not routed through Tor (asks or refuses) and was not run (FL-043).
- MetaMask traffic is not routed by the app (FL-044; said on the Settings page).
- Hand tests needing keys, tickets, a browser wallet or Helios are listed above as not done.
- Settings model lists run outside a run, so a blocked provider there fails with `tor_blocked` (no one to
  ask); the docs list stays available.
