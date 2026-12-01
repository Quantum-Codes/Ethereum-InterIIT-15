# 01: Setup, start-up, PIN and wallet connection

## Setup actually used

- **Build:** `main` at `73c5f1a` when the test started. Commits `a210471` (11:33, "zk-API ticket summary,
  remembered composer choices, rerun on cloud after local timeout") and `b28796b` (11:36, "Show the complexity
  score in the Planned by line") landed on `main` during the test; the page hot-reloaded, and the app was
  restarted at 11:40, so **everything from Story 1 on ran on `b28796b`**.
- **Chain:** the user moved the test from Anvil to **Sepolia testnet** (Anvil is not installed on this machine).
  MetaMask: the user's own test account `0xcEaE…63f0` (0.979 SepoliaETH at start), not the Anvil key.
- **Address book (Sepolia):** only the user's three teammates, at the user's request: Kartik
  `0xD6023f0297af27B47Dc557E1ffC529b364B997F2`, Baishalli `0x72c8198C8AFC2935f5F16Af58e2D7f6f88B98F3e`,
  Omkar `0x349270D776Cb3a36f266816C76D09B3e7FEfF4EC`. Every confirmed transaction went to one of them;
  every card that paid any other address (invoices, ENS) was **denied**.
- **Settings:** a temporary copy outside git (`settings_sepolia.json` in the tester's scratch folder) with
  `rpc_default: publicnode-sepolia`, `model_default: gemini-flash`, `planner_mode: cloud`, copies of
  `policy.json` and the address books, and `run_record_dir` = `logs/run_records/`. Network mode stayed
  **Tor** (Tor was running on 127.0.0.1:9050). No tracked file under `examples/` changed (checked with
  `git status`).
- **Browser:** real Chrome with `--remote-debugging-port=9222`, attached with `chrome-devtools-mcp`
  (`--browserUrl http://127.0.0.1:9222 --categoryExtensions`), so MetaMask's own side panel could be read
  and clicked.
- **Processes:** page dev server and the app each in the user's Terminal panel.

## Results

| Check | Result |
|---|---|
| App start | PASS. Tor seen; PublicNode (Sepolia) answers through Tor; Pocket skipped (blocks Tor); "Local Anvil is not answering" (expected, not installed). |
| Helios | Greyed out: "The Helios package is not installed. Run: npm --prefix web install" (environment) and "Helios cannot use Tor" (by design). Not tested. |
| PIN first-time setup | PASS. The PIN the user chose was set; the dialog then shows "Connecting to your wallet" with a 5 s countdown. |
| Countdown | NOTE: the countdown enters the app even if the wallet is not yet connected ("Connect a wallet first."). Connecting later works. |
| MetaMask connect | PASS. MetaMask's own "Connect" page; the page then shows Sepolia, Disconnect wallet, Lock. (Harness: the Connect button in the side panel did not accept a CDP click and was clicked by script; logged as a harness note.) |
| Wrong PIN | PASS. `000000` gives "Incorrect pincode." (27 Nov FL-DEAD-07 "any 6 digits accepted" is fixed.) |
| App restart | PASS. After the app restart the page returns to LOGIN; the existing PIN works and the wallet is still connected. |
| Gemini over Tor | PASS (as designed). Every prompt asks "Google Gemini (cloud model) doesn't work over Tor. Use your own IP address for it for the rest of this prompt?" with "Use my IP for this prompt / No, skip". |
| Gemini key | FAIL (environment). The key in `code/.env` was rejected by Google ("Please pass a valid API key", HTTP 400). The page showed only "LLM endpoint returned HTTP 400." (UX finding FL-055). The user pasted a new key in Settings → AI Model Engine; that saved it to the `.env` next to the settings file ("Updated API key in ACCESS_LAYER_LLM_API_KEY and …\.env (not written to settings file)"), and it worked after the restart. |

Screenshots: `screenshots/01_connected_sepolia.png`.
