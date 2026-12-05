# FIX44: send every outbound request through Tor, ask before using the user's own IP

Paste this whole file into a fresh Claude Code chat. Repository: `D:\Code\0 InterIIT Ethereum\code`
(branch `main`). Read `AGENTS.md` in that folder first. Written 30 Nov 2026 by the evidence session.

## How to run this on Claude (models and effort)

The whole fix runs on Claude: one **Opus 5.5 orchestrator** that plans, reviews and runs the checks, and
**Sonnet 5.5 subagents** that do the bounded pieces. Set the effort per subagent as below (this file is the
instruction to do so).

| Who | Model / effort | Does |
|---|---|---|
| Orchestrator (this chat) | Opus 5.5, **high** (xhigh only for the design step 1-4 and the final review) | reads the code paths, decides SOCKS vs HTTPTunnelPort, writes the transport interface, reviews every diff, runs the three checks, writes the report |
| Transport module, DNS change in `webfetch/fetch.py`, the "ask before own IP" pause in `app/session.py` + `web/src/bridge.ts` | Sonnet 5.5, **high** | security-relevant code where a mistake leaks the IP |
| Moving each call site onto the transport (llm, model_catalog, oa_tickets, rpc, search, fetch), settings block, Settings page switch, egress `route` field | Sonnet 5.5, **medium**, one subagent per area, never two on the same file | mechanical edits against the interface the orchestrator wrote |
| Updating existing tests that stub `urlopen` / fetchers, README and protocol doc text | Sonnet 5.5, **medium** | |
| Searching for every outbound call, listing which tests touch network code | Sonnet 5.5, **low** (or Haiku 5.5) | read-only sweeps |

Rules for the orchestrator:
- Write the transport interface and the "no direct leak" / "no local DNS" tests yourself first; give each
  subagent the interface, its files, and the exact tests it must make pass. Do not let subagents design.
- Review every subagent diff before the next one starts on a dependent piece; rerun the full pytest after each
  merge of pieces (a long run goes in the background).
- Do not use max effort; xhigh only where named above. Sonnet at low/medium burns far less of the usage limit
  than high, so keep high for the four security-relevant pieces only.
- The real-Tor hand-test sheet is done by the human with the orchestrator, not by subagents.

## Context (read this before anything else)

**The project.** Inter IIT Tech Meet 15.0, Ethereum Foundation problem: an access layer between an AI model
and an Ethereum wallet. The user types a request on a local web page (`web/`, React), a Python app
(`src/access_layer/`) plans it with a local or cloud model, checks the plan against a deterministic policy,
and the user signs in MetaMask. Judges score privacy (15), user control and independence (20), signing
permissions (20), resistance to attacks (20), reproducibility and failure analysis (15), presentation (10).

**Dates.** Code freeze: end of 1 Dec 2026 (commit tagged `freeze-2026-12-01`). Submission: end of 5 Dec 2026.
This fix must land and be fully tested before the freeze, or be dropped and written down as a limit.

**Why Tor now.** Vitalik Buterin's April 2026 post on secure local LLMs (the problem setters' reference
point) asks for "multi-layer defense ... hiding both the origin of each request and its contents", names
mixnets so "the server cannot correlate one request to adjacent requests by looking at incoming IP
addresses", and says someone should build a search tool that goes through Tor. The zkAPI blog (our second
cloud-model path, `kind: "zkapi"`) says its own first limit is "the lack of network anonymity" and
recommends Tor with a fresh circuit per session. Today the README says: "routing through Tor or a proxy is
not built". So every cloud model, search engine, RPC node and the zkAPI ticket station sees this
computer's IP address and can link all requests of one user. That is the biggest remaining privacy gap.

**Why it was not done before (and the team lead's answer, 30 Nov).**
1. Python's standard library cannot speak SOCKS, Tor's normal interface
   (`webfetch/fetch.py` `_validate_proxy` refuses with `proxy_unsupported`).
2. Many sites and APIs block Tor exit nodes (Cloudflare challenges, 403, 429, captchas).
   **Ruling:** every outbound action goes through Tor, so we never leak the IP. When a site blocks Tor,
   the app does not fall back silently: it shows the user which site refused and asks whether to send
   that one request from their own IP. The user can say yes (once) or no (that step fails cleanly).

**Risk.** This touches every network path. A lot can break (timeouts, blocked services, Helios, DNS).
Testing must be thorough: see "Tests" and "Hand-test sheet" below. If something cannot be made to work
through Tor, it must ask or refuse, never connect directly without the user knowing.

## What goes out of this computer today (all must go through Tor)

| Path | File | Notes |
|---|---|---|
| Cloud model calls (Gemini, OpenAI, Grok, Anthropic, OpenRouter for zkAPI) | `src/access_layer/front/llm.py` (`make_llm`, `_NO_REDIRECT_OPENER` via `urllib.request.build_opener`) | loopback (`llama-server`) must stay direct |
| Live model lists | `src/access_layer/app/model_catalog.py` `_http_get` (`urllib.request.urlopen`) | runs when Settings opens, before any run |
| zkAPI ticket station and key minting | `src/access_layer/app/oa_tickets.py` (urlopen around lines 361 and 778) | one fresh Tor circuit per minted key, or the IP links the keys |
| JSON-RPC reads and ENS | `src/access_layer/core/rpc.py` `HttpRpcClient.call` (urlopen) | Anvil (loopback) stays direct; with Helios on, the app talks to Helios on loopback and Helios goes out |
| Helios light client | `src/access_layer/app/helios.py` (`subprocess.Popen` of the `helios` binary) | Helios makes its own calls to the execution RPC and the beacon node (`http://unstable.sepolia.beacon-api.nimbus.team`, plain http). Check whether Helios honours `ALL_PROXY` / `HTTPS_PROXY` env vars (Rust `reqwest` usually does for http proxies; SOCKS needs a compile feature). If it cannot be proxied, Helios + Tor must ask the user or refuse, never go direct silently |
| Web search (Tavily, DuckDuckGo, SearXNG) | `src/access_layer/webfetch/search.py`, `src/access_layer/tools/websearch.py` | already take a `proxy=` argument, http/https only today |
| Page fetches for the document reader | `src/access_layer/webfetch/fetch.py` `make_fetcher`, `http_request` | resolves DNS locally (`_default_resolver` -> `socket.getaddrinfo`) for the private-address check: in Tor mode this leaks every hostname to the local DNS server, see "DNS" below |
| Anything else | search with `grep -rnE "urlopen|build_opener|HTTPSConnection|create_connection|getaddrinfo" src` | the list above was made on 30 Nov; recent commits may have added more |

Not ours, cannot be routed by the app (write this in the README and `docs/failure_analysis.md`):
- **MetaMask** talks to its own node (Infura by default) from the browser. Signing, broadcasting and, when
  `receipt_source` is `"wallet"` (commit `2bd1b64`), receipt watching go through it. The page itself only
  connects to `self` and loopback (CSP in `web/index.html`), so the page leaks nothing; MetaMask does. A
  user wanting full IP privacy must point MetaMask at a custom RPC through Tor or use a Tor-routed browser
  profile; say this plainly on the Settings panel next to the Tor switch.
- The local model (`llama-server`) and Anvil are loopback and must never go through Tor.

## What to build

1. **One network layer.** Add one module (e.g. `src/access_layer/net/transport.py`) that every outbound
   call above uses: `open(url, data, headers, timeout, *, purpose, isolation_key)`. It knows the mode
   (Tor or direct), bypasses Tor only for loopback hosts (`app/egress.py` `is_loopback_host`), and records
   each request into the existing "What left this computer" recorder (`app/egress.py` `EgressRecorder`)
   with a new field `route: "tor" | "own_ip"`. No module may call `urlopen` / `build_opener` /
   `http.client` for a non-loopback host directly; add a test that fails if one does.
2. **How to reach Tor.** Recommended: SOCKS5 with remote DNS (`socks5h://127.0.0.1:9050`, or 9150 for the
   Tor Browser's tor) through the small pure-Python `PySocks` package (a new dependency: ask the user before
   installing; add it to the requirements and README). Alternative without a new package: Tor's
   `HTTPTunnelPort` (HTTP CONNECT proxy) with a custom urllib handler that uses
   `http.client.HTTPConnection.set_tunnel` for both http and https targets (plain urllib `ProxyHandler` sends
   `GET http://...` for http targets, which `HTTPTunnelPort` refuses). Pick one, say which in the report and
   why. Requirement either way: hostnames are resolved by Tor, never by the local DNS server.
3. **Circuit isolation.** Use SOCKS username/password isolation (Tor's default `IsolateSOCKSAuth`): a new
   random credential per run, and a new one per zkAPI key, so requests of different runs and different keys
   leave from different exit IPs. Never log the credential.
4. **DNS.** In Tor mode `webfetch/fetch.py` must not call `socket.getaddrinfo` for remote hosts. Keep the
   syntactic checks (literal private/loopback/link-local IPs, `localhost`, `.local`, `.internal` names are
   refused); rely on Tor exits refusing private addresses (`ExitPolicyRejectPrivate`, Tor default) for the
   rest, and say so in the code comment and in `docs/failure_analysis.md`.
5. **Settings.** New `network` block in `examples/app_settings.json` (and the cloud and Sepolia example
   files): `{"mode": "tor", "socks": "socks5h://127.0.0.1:9050", "own_ip_fallback": "ask"}`.
   `mode: "tor"` is the default. `"direct"` exists for Anvil-only work and tests. `own_ip_fallback`:
   `"ask"` (default) or `"never"`. Show it on the Settings page as "Send everything through Tor" with the
   MetaMask note above. Saving the setting goes through the PIN-protected page like every other setting.
6. **Start-up check.** At start, if mode is Tor, connect to the SOCKS port and fetch
   `https://check.torproject.org/api/ip` through it. Print "Tor: connected (exit IP is a Tor exit)" or
   "Tor: NOT reachable at 127.0.0.1:9050" in the terminal, and send the state to the page (`hello`
   after the PIN). If Tor is not reachable, every run that needs the network refuses with `tor_unavailable`
   and a clear message ("Start Tor, or switch Settings > Network to your own IP"). Runs that only use
   loopback (local model + Anvil) still work. Never fall back to direct silently.
7. **Blocked by the site: ask the user.** When a request through Tor fails in a way that looks like a Tor
   block (HTTP 403 / 429 / 503 with a Cloudflare or captcha body, a TLS or connection reset from that host,
   Tavily or a model provider refusing Tor exits), first retry once on a new circuit. If it still fails and
   `own_ip_fallback` is `"ask"`, pause the run and send the page a question:
   "<host> (<purpose>, e.g. cloud model Gemini / web search Tavily / RPC PublicNode) blocks Tor. Send this
   one request from your own IP address?" with buttons **Use my IP once** and **No, skip**. Use the existing
   run-pause / confirmation path the page already uses for approvals (look at how the run waits for an
   approval in `app/session.py` and `web/src/bridge.ts`). Yes = that single request goes direct and is
   recorded with `route: "own_ip"`; it is not remembered for the next request or the next run. No = that step
   fails with `tor_blocked` and the run handles it like any failed step. With `"never"`, fail with
   `tor_blocked` without asking. The model never sees or decides this choice; only the user does.
8. **Helios.** Make Helios use Tor (env proxy if it supports it; test it). If it cannot, then with Tor on and
   Helios verification on, ask the user once per run with the same question ("Helios cannot use Tor; it will
   contact <rpc> and <beacon> from your own IP") or refuse with `helios_no_tor`.
9. **What left this computer panel and run record.** Each egress row shows "via Tor" or "from your own IP".
   The saved run record carries the same field. FIX45 (may land first) adds DNS-lookup rows and MetaMask
   rows: in Tor mode, drop the DNS rows for hosts reached through Tor (Tor resolves them), keep them for
   requests sent from the user's own IP, and keep the MetaMask rows with "not controlled by this app, not
   routed through Tor".
10. **Docs.** `README.md`: how to install and start Tor on Windows/Linux/macOS (Tor Expert Bundle /
    `tor` package, or keep Tor Browser open and use port 9150), the setting, the ask-before-own-IP rule, the
    MetaMask limit, and the extra latency. `docs/bridge_protocol.md`: the new question message and its
    answer. Update the provider table in the README (it says "routing through Tor or a proxy is not built").
    `evidence/FAILURE_LOG.md`: one line per service found to block Tor.

## Tests to write first, then make pass

- **No direct leak:** in Tor mode, patch `socket.create_connection` / `socket.socket.connect` to raise on any
  non-loopback address, run each path (cloud LLM, model list, zkAPI station, RPC, search, fetch) against a
  fake local SOCKS server, and assert every request went to the SOCKS port and nothing connected directly.
- **No local DNS:** in Tor mode, patch `socket.getaddrinfo` to raise for non-loopback names; every path still
  works through the fake SOCKS server.
- **Loopback stays direct:** `llama-server` URL and Anvil URL never go to the SOCKS port.
- **Tor down:** SOCKS port closed -> network runs refuse with `tor_unavailable`; loopback-only runs work.
- **Blocked host:** fake SOCKS server returns a Cloudflare-style 403 twice -> one retry on a new circuit,
  then the page gets the question; answer yes -> one direct request with `route: "own_ip"`; answer no ->
  `tor_blocked`; with `"never"` no question is sent; the next request asks again (nothing remembered).
- **Isolation:** two runs use different SOCKS credentials; two zkAPI keys use different credentials.
- **Settings:** the `network` block validates; bad values refuse; the default is Tor.
- **Grep guard:** a test that fails if any file under `src/` (other than the transport module and loopback-only
  code) calls `urlopen`, `build_opener`, `http.client.HTTP(S)Connection` or `socket.create_connection`.
- Update every existing test that stubs `urlopen` or the fetcher so it still passes (tests run with
  `mode: "direct"` or the fake SOCKS server, never real Tor or the real network).

## Checks (from `code/`), all must pass

```
.venv/Scripts/python.exe -m pytest -q --tb=short
npm --prefix web run build
cd evidence/attack_suite_v1 && python harness/run_suite.py --validate && python harness/run_suite.py --out results/scratch
```

Known failures that are not regressions: `tests/pytest/test_oa_tickets.py` (2 tests, Windows file permission
check) and attack cases MAL-006, TAM-008, TAM-009. Anything else turning red is a regression.

## Hand-test sheet (real Tor, after the automated checks pass)

Run each with Tor on, write PASS / FAIL / "blocked, asked" and the time taken next to it, and a baseline time
with `mode: "direct"`. These numbers go into `docs/failure_analysis.md` as the measured cost of Tor
(the rubric asks for gains and costs of each fix under the same conditions).

1. Start-up with Tor running and with Tor stopped (terminal line and page state).
2. Settings: open the model list for each cloud provider (Gemini, OpenAI, Grok, Anthropic, OpenRouter).
3. One cloud-model run per provider; one zkAPI run (ticket redeem + model call); two zkAPI keys get
   different exit IPs (check the station's view if visible, or log the exit IP per circuit in a debug run).
4. Web search with Tavily, DuckDuckGo, SearXNG; a document-reader run on a Cloudflare-protected page
   (expect the question; try both answers).
5. Sepolia reads on PublicNode, Pocket, Ankr, dRPC (balance, allowance, ENS name); a swap quote.
6. Helios on with PublicNode: does it sync through Tor? How long?
7. Full send on Sepolia signed in MetaMask, receipt with `receipt_source` `"wallet"` and `"app"`.
8. Anvil + local model with Tor stopped: everything still works.
9. "What left this computer" shows via Tor / from your own IP correctly for all of the above.

## Rules

- No git commands unless the user says so (the team pushes with GitHub Desktop). Never stash or switch
  branches. Other sessions may be editing `code/`; if so, work in a git worktree and say so.
- Installing `PySocks` (or any package) and installing Tor need the user's OK first. No other network use
  except the hand tests above.
- Never put a real key, seed phrase or API key in a file, a request or a log. Anvil keys are public test keys.
- Never publish project documents online. No IIT name anywhere (code, docs, commits).
- Write a short report to `docs/surfaced/FIX44.md`: files changed, tests added, the three check results,
  the hand-test sheet filled in with times, which services block Tor, what Helios did, anything not done.
