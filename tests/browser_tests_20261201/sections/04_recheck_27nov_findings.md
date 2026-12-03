# 04: Re-check of the 27 Nov findings (FL-DEAD-01..08)

| 27 Nov finding | FAILURE_LOG | 1 Dec result | How it was checked |
|---|---|---|---|
| FL-DEAD-01 StrictMode WebSocket 403 race leaves "Bridge disconnected." | FL-028 | **Fixed (in effect)** | Page reloads: the console still shows one "WebSocket is closed before the connection is established" warning (the StrictMode double mount), but the always-on bridge (FIX43) connects and no "Bridge disconnected" state appears. |
| FL-DEAD-02 "Let Uniswap spend up to 20 USDC for me." refused `action_not_requested` | FL-025 | **Fixed** | Approve card "Approve 20 USDC", spender "Uniswap V2 (Sepolia) (0xeE56…CfE3)". Denied. |
| FL-DEAD-03 `math(<paste>)` drops "pasted by you" | FL-030 | **Fixed** | Pasted 0.004 into "Send Omkar half of … ETH" → "calculated from your request (0.004 / 2; pasted by you)". Cancelled in MetaMask. |
| FL-DEAD-04 UI locked in "Submitting request" on an early error | FL-022 | **Fixed for the path tested** | Anvil is not installed, so `rpc_unreachable` could not be produced. A pre-run error (Ankr RPC with no key: `missing_api_key`) ends cleanly: "STOPPED. An API key is missing…", the request box and Run stay usable. |
| FL-DEAD-05 stale wagmi connector after reconnect (`getChainId is not a function`) | FL-023 | **Fixed** | After a page reload and PIN login, "Send Kartik 0.001 ETH." opened MetaMask's confirmation normally (then cancelled there). |
| FL-DEAD-06 "TRANSACTION FAILED" + "Adjust Caps" on every error; "TRANSACTION CONFIRMED" on every finished run | FL-029 | **Partly fixed** | Error popups now fit: "STOPPED BY YOU" for a MetaMask reject; errors show their own text. Still open: a balance read, a web lookup and a **preview** finish with the "TRANSACTION CONFIRMED" result button. |
| FL-DEAD-07 Reset + Save raises caps 5–10×; mock Settings controls; LoginGate accepts any 6 digits | FL-024 | **Fixed (Reset, PIN); mocks largely gone** | Reset → "Policy reset to current backend settings."; caps stayed ETH 1 / auto-approve 0.05 / USDC 500; Save left `policy.json` unchanged. Wrong PIN refused. Settings tabs are now Providers & Toolchain, Per-Token Caps, Address book, AI Model Engine, Web Search, Wallet & Bridge, Activity Logs; every control used in this test was wired (the Feature Flags tab is gone). Not every control was audited. |
| FL-DEAD-08 (a) 720 px layout | FL-031 | **Fixed** | 720×900 with the sidebar closed and open: request box fully on screen, no sideways scroll. Screenshots `09_layout_720px.png`, `10_layout_720px_sidebar_open.png`. |
| FL-DEAD-08 (b) egress text cut at 20,000 chars | FL-031 | **Fixed** | Cloud-model egress record is ~37,000 chars and ends with the masked `<user>` request. |
| FL-DEAD-08 (c) payment memos unmasked to the cloud | FL-031 | **Still open** | "for lunch yesterday" sent to Gemini as plain text (run-79ebca906a63). |
| Story 11 Graph Explorer `n2` "waiting" | (in FL-029 note) | not re-checked | — |
