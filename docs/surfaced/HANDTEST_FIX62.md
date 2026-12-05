# Hand test of FIX62 (1 Dec 2026, 22:17–22:30 IST)

- **Build:**
  - The app was restarted from `85cca26` (FIX62), and the page was reloaded.
  - During the test, HEAD moved to `5a550e9`, a merge of the teammate UI commit `8fe04f3` ("flatten Settings section cards"). The page hot-reloaded, so the page results are for `5a550e9`.
  - The backend did not change between the two.
- **Setup:** real Chrome + MetaMask, Sepolia, Gemini Flash as the cloud planner, Tor on unless noted. Keys are only in the OS keystore. SearXNG was left running (it was not stopped or reinstalled).
- **Not changed:** no code, no tracked settings, not `examples/send_eth/policy.json`, nothing committed.
- **Tracked files changed:**
  - `evidence/FAILURE_LOG.md`: FL-088 added.
  - Screenshots 25–26 in `evidence/browser_tests_20261201/screenshots/`.
- **Spent:** one 0.0001 SepoliaETH send to Rohan (`0x3619…202c`) plus its fee.

## Results

| # | Item | Result |
|---|---|---|
| 1a | No outside connectivity polling | **PASS.** I wrapped `WebSocket.send` in the page before it loaded. After PIN login, during 65 s idle, the page sent only `ping` to the bridge: no `internet_check`. Over the whole session it sent only `hello`, `pin_auth`, `list_models` and `ping`. The page made no request to `gstatic`, `connectivitycheck` or `1.1.1.1` (resource timing; DevTools XHR/fetch list empty), and the app log has no internet-check line. |
| 1b | Offline overlay | **PASS.** DevTools network "Offline": "NO INTERNET CONNECTION / No internet, please connect to a different network" appeared within about 1 s (screenshot 25). Back online, it disappeared without a page reload; the page state was kept. |
| 1c | No overlay while online but Google is unreachable | **PASS by design, not reproduced.** There is no outside check left in the page, and the overlay reads only `navigator.onLine` and the online/offline events. I could not block Google alone on this machine. |
| 2 | FL-085 SearXNG in the egress list | **PASS.** "Sent to: … SearXNG (local) (127.0.0.1 (local search server) -> public search engines)". "What left": "Search query, sent on by your local search server to the search engines it uses (through Tor if SearXNG was started by examples/searxng without --no-tor; the app cannot check this)", followed by the masked query. There is no DNS line for it. Screenshot 26. |
| 3a | FL-086 keystore label | **Bridge PASS, label not visible (FL-088).** The page now receives `keySource: "keystore"`. But the teammate commit `8fe04f3` removed the Tavily status line and badge from `WebSearchPanel.tsx`, so the Web Search tab shows no key status at all, only "Tavily API key ••• Delete". |
| 3b | "1 approval" | **PASS.** "1 approval and permit given through this app so far on Sepolia: - 1 hour ago (1 Dec 2026, 20:58): Approval to Rohan (0xD602…97F2), 1 USDC, …". |
| 4 | Generic User-Agent | **PASS.** I captured requests on a local echo server through the app's own code. All of these sent exactly `Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:140.0) Gecko/20100101 Firefox/140.0`, never `Python-urllib` or the app's name: the RPC (`core.rpc.HttpRpcClient.call`, POST), the cloud model (`front.llm.make_llm(...)()`, POST `/v1/chat/completions`), the model list (`model_catalog._http_get`), the Tor check (`net.transport.check_tor`) and the internet check (`check_internet`, HEAD). The last two normally only go to check.torproject.org through Tor, so for this capture their URL and opener were patched to the local server in the test script. That patch is test-only, and the request objects are the real ones. |
| 4 | Helios | **Not tested.** The Helios package is not installed here (the app log says "Helios: The Helios package is not installed"), and Helios cannot use Tor. |
| 4 | Normal send and swap preview with the new headers | **PASS.** The swap preview of 0.0001 ETH → USDC returned a quote ("about +4.788932 USDC, up to about -0.00055 ETH network fee"). The real send of 0.0001 ETH to Rohan was confirmed in MetaMask and mined in about 20 s (`0x3619…202c`). |
| 5 | DuckDuckGo with Tor on | **PASS.** Results came back. The log shows "DuckDuckGo answered with a bot check; trying again on a new Tor circuit (2 of 4)", then the answer. |
| 5 | SearXNG results | **PASS** (item 2). |
| 5 | Settings model list | **PASS.** With Tor off, "20 models from the provider (live list for your key)". Tor was switched back on afterwards. |
| 5 | pytest | **1 failed, 1708 passed** at `5a550e9`. The failure is `tests/pytest/test_planner_mode_and_receipts.py::test_each_setting_lives_in_one_settings_tab`: it looks for `renderSettingsPickers(["models", "reader"])` in `App.tsx`, which `8fe04f3` split into separate `["reader"]` and `["models"]` calls. This is a source-text test, not a behaviour change (FL-088). |

## New failures

- **FL-088 (minor):** caused by the teammate UI commit `8fe04f3`.
  - The Web Search key status line was removed, so the FL-086 fix cannot be seen.
  - One source-text test fails.
  - Fix: restore the status line in `WebSearchPanel.tsx` and update the test to the new layout.

There is no attack-suite case for it, because it is page layout and a test, not a plan.

## Not tested

- Helios (not installed).
- The overlay with Google blocked while online.
