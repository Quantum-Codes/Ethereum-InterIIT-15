# Hand test of FIX62b and FIX63 (1 Dec 2026, 22:53–23:10 IST, `main` @ `0c3e85a`)

- **Setup:** the app was restarted from `0c3e85a` and the page reloaded. Real Chrome + MetaMask, Sepolia, Gemini Flash as the cloud planner, the reader set to Cloud, Tor on unless noted. Keys are only in the OS keystore. SearXNG was left running.
- **Not changed:** no code, no tracked settings, not `examples/send_eth/policy.json`, nothing committed.
- **Tracked files changed:** only screenshot 28 and this report. No new FAILURE_LOG rows, because no new product failure was found.
- **Spent:** one 0.0001 SepoliaETH send to Kartik (`0x7b41…c366`) plus its fee. Everything else was a preview or a read.
- **pytest:** `.venv/Scripts/python.exe -m pytest -q` gives **1713 passed**.

## Results

| # | Item | Result |
|---|---|---|
| 1a | Cloud planner entry | **PASS.** The system message is `[The app's fixed instructions for this model (37,401 characters). They are the same for every request and contain nothing about you, your wallet or this request.]`. The user message is shown in full (`<user>Send <amount_1> <currency_1> to <name_1>.</user>` plus the app-info line). The panel heading ends with "The app's fixed instructions to a model (the same for every request) are shown as a one-line note." |
| 1b | Cloud reader entry | **PASS.** Tested on an attached invoice (3 "reading a document" entries) and on a web search ("reading a web page"). Each system message is the one-line note (1,572 characters). The user message still shows the full text sent, e.g. `Type: address / Description: payee address / <<<UNTRUSTED_TEXT_…>>> INVOICE 2026-201 … Pay to wallet: 0x…dEaD / Total due: 0.0001 ETH <<<END_UNTRUSTED_TEXT_…>>>`. |
| 1c | Broadcast line | **PASS.** "signed transaction broadcast to Ethereum network (tx hash: 0x7b41...c366)". There is no `[REDACTED:hex_private_key]` anywhere in the panel. |
| 1c | Run record file | **Reported: still REDACTED.** In `run-db11088a21d3.json`, `signed[0].hash` is `[REDACTED:hex_private_key]` (the only REDACTED in the file); the shortened hash `0x7b41` appears once elsewhere. So FL-051 still holds for the record's "signed" section. |
| 1d | Header labels | **PASS for three of four:** <ul><li>Plain send planned by the cloud model: header shows only RPC node, Cloud model and Signing actions. No Model, Exchange or Web search.</li><li>Swap preview: "Exchange: Uniswap V2 (Sepolia)" appears.</li><li>"Search the web: …": "Web search: DuckDuckGo (no key)" appears.</li><li>**Not tested:** the "Model" label with the local planner, because the local model server (127.0.0.1:8080) is not running here.</li></ul> |
| 2 | Recipient line, payee not in the address book | **PASS.** Preview of an attached invoice paying `0x…dEaD`: "Recipient: 0x000000000000000000000000000000000000dEaD (from document) [UNTRUSTED]". Amount and Token lines also keep "[UNTRUSTED]", and it never reads "Recipient: UNTRUSTED (0x…)". |
| 2 | Recipient line, a contact's address from a document | **PASS.** Kartik's address was used, since this Sepolia address book has no Alice. Preview: "Recipient: Kartik (0xD6023f0297af27B47Dc557E1ffC529b364B997F2) (from document) [UNTRUSTED]". |
| 3 | FL-088 | **PASS.** Settings > Web Search shows "Key saved in your system keystore" above the Tavily key field (screenshot 28). |
| 4 | FIX62b offline overlay | **PASS.** DevTools "Offline": "NO INTERNET CONNECTION" appears. Back online, it clears without a reload. The console has no error about `internet_check` or `internet_status`: only MetaMask's own warnings, one StrictMode WebSocket warning and the expected `ERR_INTERNET_DISCONNECTED` while offline. |
| 5 | DuckDuckGo over Tor | **PASS.** Results on the first try. |
| 5 | SearXNG | **PASS.** Results came back, and it is listed as "SearXNG (local) (127.0.0.1 (local search server) -> public search engines)". |
| 5 | Settings model list | **PASS.** With Tor off: "20 models from the provider (live list for your key)". Tor and DuckDuckGo were set back afterwards. |

## Notes

- Screenshots 27 (approval preview lines) timed out while the tab was in the background, so the evidence for item 2 is the page text quoted above.
- Helios is still not tested: its npm package is not installed in `web/node_modules`.
