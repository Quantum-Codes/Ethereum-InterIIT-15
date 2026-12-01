# Hand test of everything new on `main` @ `a138836` (1 Dec 2026, 20:44–21:05 IST)

- **Setup:** real Chrome + MetaMask, Sepolia, cloud planner (Gemini Flash), Tor on unless noted. App restarted from
  `a138836`, page reloaded. Keys come from the OS keystore only (none in the shell). Scratch settings copy outside git,
  with `search_default` set to `duckduckgo` to match `examples/app_settings.json`.
- **Not changed:** no code, no tracked settings, not `examples/send_eth/policy.json`, nothing committed.
- **Tracked files changed:**
  - `evidence/FAILURE_LOG.md`: 2 rows added, FL-085 and FL-086.
  - Screenshots 18–24 in `evidence/browser_tests_20261201/screenshots/`.
- **Spent:**
  - One 0.0001 SepoliaETH send to Kartik (`0x852f…a568`, mined in about 15 s).
  - One USDC `approve` of 1 USDC to Kartik (`0xda15…4ade`), made so the approvals list had something to show.
  - Gas for both.

## Results

| # | Item | Result |
|---|---|---|
| 1a | DuckDuckGo default | **PASS.** Settings > Web Search shows "DuckDuckGo (no key)" selected. |
| 1a | DuckDuckGo with Tor on | **PASS, 4/4.** Four "Search the web: …" requests all answered, each marked "From the web · Untrusted". One needed a retry: the log shows "DuckDuckGo answered with a bot check; trying again on a new Tor circuit (2 of 4)", then results. The 4-circuit failure message never came up, so it was not seen. Nothing solved or bypassed a bot check. |
| 1a | DuckDuckGo with Tor off | **WORKS AS DESIGNED, 0/2 results.** One try each, then "The search engine asked for a bot check instead of returning results. Try again later or switch search engines in Settings." The cause is this network: a plain `curl` GET or POST to `html.duckduckgo.com` from this IP got the bot-check page 4/4. The "12/12 direct" in the commit is not true from this IP today. |
| 1a | Questions answered without a search | "what is the Uniswap V2 router address on Sepolia? just tell me…" was answered from the app's own info document (`doc_search(<doc_0>…)`, the router is in Settings). It gave the right address and made no web search. To force a search, the requests used "Search the web: …". |
| 1b | SearXNG (local), Tor on | **PASS for results, FAIL for the egress panel (FL-085).** Results came back from 127.0.0.1:8888. "What's left the system?" and the egress hosts list show no SearXNG entry, because `record_search` skips loopback hosts. The masked query does leave this computer through SearXNG, so the panel under-reports. Side note: the web answer named `0xF62c…80E6`, not the configured router `0xeE56…CfE3`. It was marked Untrusted and nothing was sent. |
| 1c | Headers | **PASS** (captured on a local echo server through the app's own `make_fetcher` and `model_catalog._http_get`). Page fetch and search send exactly the Firefox 140 User-Agent, `Accept: text/html,…`, `Accept-Language: en-US,en;q=0.5` and `Accept-Encoding: gzip, deflate`, with no Cookie, Referer or app name. The model list sends the same Firefox User-Agent plus `Accept: application/json`, not "access-layer/1". Headers are not shown in the egress record. |
| 1c | Egress wording for DuckDuckGo over Tor | **PASS.** "A Tor exit IP address (not yours) and search query … via Tor", and there is no DNS line for `html.duckduckgo.com`. (The app's terminal log line still says "User IP address", because it is written before the Tor rewrite.) |
| 1c | Settings model list | **PASS.** With Tor on, "Load models" for Gemini says "Google Gemini doesn't work over Tor; you'll be asked…" as designed. With Tor off: "20 models from the provider (live list for your key)". Nothing was saved from that list. |
| 1d | Tavily without a key | **PASS (unchanged).** After Delete + Save the option reads "Tavily (API key) (needs TAVILY_API_KEY)" and stays selectable. Choosing it shows "Web search needs an API key … Set up API key". **FL-049 still present:** with Tavily selected and no key, even "Check my ETH balance." does not start. The real key was then put back into the keystore from the backup (not typed), and the search choice reset to DuckDuckGo. |
| 2 | FIX57 network fee | **PASS.** Preview of 0.0001 ETH to Kartik: "You: -0.0001 ETH, up to about -0.000063 ETH network fee" (21,000 × 3 gwei). Screenshot 19. |
| 2 | FIX57 no stuck transaction | **PASS.** The real 0.0001 ETH send was mined in about 15 s, with MetaMask's "Market" fee. The whole-balance send was not tried, because it would empty the test wallet. |
| 2 | FIX58 stale-transaction banner | **PASS.** No "late wallet transaction" banner after the send or the approve. The stop-after-confirm case (FL-077) was not repeated. |
| 2 | FIX58 reader choice | **PASS.** "Read documents and web pages with: Cloud" is still selected after an app restart, a page reload and a PIN login. |
| 2 | FIX58 no timeline loop | **PASS.** 0 "Maximum update depth exceeded" in the console after 13 runs, including 2 stopped runs, 1 blocked by caps, and idle time. |
| 2 | FIX58 other texts | **PASS.** "Search API key cleared." appears only on the save that cleared it. No duplicate user bubble seen. |
| 2 | FIX59 list_approvals names | **PASS.** "Approval to Kartik (0xD602…97F2), 1 USDC, tx …". Nit: "1 approvals and permits…" (in FL-086). Screenshot 20. |
| 2 | FIX59 relative times | **PASS.** The approvals list says "just now (1 Dec 2026, 20:58)". The activity log shows "just now / 1 minute ago / 5 minutes ago", updating while the page stays open. Screenshot 23. |
| 2 | FIX60 "1,500" | **PASS.** An attached invoice with "Total due: 1,500 USDC" was read as 1500 (not refused as `not_in_page`). The preview then stopped at "USDC run total 1500 exceeds per_request cap 500", as it should. Screenshot 21. |
| 2 | FL-069 (from FIX52) | The preview result now reads "Here's what would happen: I'd send 0.0001 ETH to Kartik (0xD602…97F2)." instead of the raw "status: preview…". |
| 3 | TESTFIX01 | **PASS.** `.venv/Scripts/python.exe -m pytest -q` → **1699 passed** in 32 s. |
| 4 | 8f078e6 account selector | **PASS.** Settings > Wallet & Bridge: "ACTIVE ACCOUNT", a dropdown "Account 1 · 0xcEaE…63f0", then "Refresh wallets" and "Disconnect wallet" on one row, and "Only one account is shared with this app…". Screenshot 22. |
| 4 | b2974d5 sidebar footer | **PASS.** Footer order: Disconnect, Lock, Settings, Your Wallet; all work. Screenshot 18. |
| 4 | b2974d5 Unsaved tag | **PASS.** A draft contact shows a yellow "Unsaved" tag and "Contact changes are not saved yet". The draft was removed again and never reached the address book file. Screenshot 24. |

## New failures

- **FL-085 (minor, egress record):** SearXNG (local) searches are missing from "What's left the system?"
  (`src/access_layer/app/egress.py` `record_search` returns early for a loopback host).
- **FL-086 (minor, UX):**
  - The Tavily key in the keystore still shows "from the environment": `src/access_layer/bridge/server.py:248` drops
    `key_source` values other than "session", "env" and "none", so the "keystore" and "saved" labels added in
    f9da80e never reach the page.
  - The approvals list says "1 approvals".

Neither has an attack-suite case. Both are in the page or the egress record, and a fixed plan cannot express them,
the same reason as for FL-046…FL-057.

## Skipped (already tested in an earlier round, or not asked for)

- **FIX54 Stop checks and FIX55 keystore migration:** tested in section 06 of
  `evidence/browser_tests_20261201`.
- **FL-077 and FL-078 fixes (f9da80e):** not re-tested here.
- **Not testable here:**
  - The 4-failed-circuits message (never happened).
  - zkAPI.
  - An account switch (only one account is shared).

## Still present

- FL-049 (Tavily with no key blocks every request).
