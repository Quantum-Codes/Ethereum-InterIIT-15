# 01 — Visual & Wallet Connection Pass (`cleanup/dead-code` @ `15886c3`)

## Active Session State (Handoff for Subagent 2)
- **Active Bridge Tab:** `pageId: 5` (`Access Layer Wallet Bridge`, `http://127.0.0.1:5173/`, resized to `1440×900`)
- **MetaMask Extension Pages:** `pageId: 1` (`home.html#/`), `pageId: 6` (`sidepanel.html#/`)
- **Wallet Connected:** `0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266` (`Imported Account 1`)
- **Chain:** `31337` (`Local / Anvil`, custom RPC `http://127.0.0.1:8545`, currency `ETH`)
- **Bridge WebSocket:** Connected to `127.0.0.1:8765` (opened at `16:36:11,940` in `logs/app_terminal.log`)
- **UI State:** Unlocked LoginGate (`123456`), Settings closed, Sidebar collapsed, no `"missing token"` or `"Connect a wallet first."` banner, composer (`What would you like to do?`, `Attach file`, `Run`) enabled.

---

## 1. Tab Cleanup, LoginGate & MetaMask Connection
1. Closed pre-existing bridge tabs (`pageId: 3` and `pageId: 4`); kept MetaMask (`pageId: 1`).
2. Read `logs/app_terminal.log` and opened a single new tab (`pageId: 5`) to:
   `http://127.0.0.1:5173/#token=zQOopnXAQtACzf-4gKUlUkbH4-MVy_90nzFZ1uZC2yU&port=8765`
3. **Initial WebSocket 403 Race Observed (StrictMode Double-Mount):**
   - On initial `new_page`, `app_terminal.log` recorded:
     - `16:33:25,800 INFO websockets.server: connection open`
     - `16:33:25,819 WARNING access_layer.bridge: bridge handshake refused` → `403 Forbidden`
     - `16:33:25,819 INFO websockets.server: connection closed`
     - `16:33:25,823 INFO websockets.server: connection closed`
   - Cause: React StrictMode mounted → unmounted → remounted immediately; the second WebSocket handshake (`16:33:25,819`) hit `access_layer/bridge/server.py` (`busy = self._conn is not None`) 4 ms before the first socket's close finished (`16:33:25,823`). Both sockets closed, leaving the UI at `"Bridge disconnected."` before wallet connection.
   - Note: In `HeaderBar.tsx:161`, the `"Reconnect bridge"` button is gated on `tokenPresent && address && bridgeStatus === "disconnected"`, so it was not shown while `address` was `null`. However, once the user connects a wallet (`bridge.ts:1083`), `connectWallet()` calls `openSocket()`, which re-established the WebSocket cleanly (`16:36:11,940`).
4. Unlocked LoginGate (`LOGIN` → `123456` → `NEXT`).
5. Clicked `Connect` in `Wallet & Bridge`, approved `Imported Account 1` in MetaMask (`pageId: 6`, `sidepanel.html#/connect/...`).
6. Added custom network **Anvil Local** (`http://127.0.0.1:8545`, Chain ID `31337`, symbol `ETH`) in MetaMask (`pageId: 1`) and switched the dapp connection to chain `0x7a69` (`31337`).
   - Verified in UI: `Bridge connected as 0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266 (chain 31337)`, `Bridge: Connected (127.0.0.1:8765)`, `Chain: 31337 (Local / Anvil)`, `Next step: Ready. Describe what you want to do below and click Run.`
   - Verified in `logs/app_terminal.log`: `2026-11-27 16:36:11,940 INFO websockets.server: connection open` and `Wallet connected: 0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266 (chain_id=1)` (subsequent chain switch to `31337` updated the bridge UI state cleanly).

---

## 2. Visual Pass (`1440×900` & `720×900`)

### Screenshots Captured & Inspected
- [`02_workspace_connected.png`](../screenshots/02_workspace_connected.png) (`1440×900`):
  - Collapsed green sidebar renders cleanly with Ethereum logo, expand toggle, Clear Chat, Current session, `What's left the system?` shield icon, Settings gear, `0x` wallet indicator, red Disconnect button, and Lock icon.
  - Top bar (`The Graph Explorer | No plan yet`), central dark-denim canvas (`Consider me your crypto-savvy friend who actually picks up.`), and bottom composer (`eg: send 5ETH to my manager`, `0 / 4,000 chars`, `0 / 2 files`, Start over / Attach / Run buttons) render cleanly with zero clipping or CSS breakage.
- [`03_settings_caps.png`](../screenshots/03_settings_caps.png) (`1440×900`):
  - **Per-Token Caps** tab renders 2-column grid cards for `ETH`, `WETH`, `USDC`, `USDT`, `DAI` with sliders, `Freeze`, `Whitelist Only`, `Auto-approve ≤`, `+ Add Token Cap`, and sidebar action buttons (`Save Policy`, `View JSON Config`, `Reset`).
  - Minor a11y/HTML note: in the DOM snapshot, `ETH` and `WETH` `Auto-approve ≤` spinbuttons report `invalid="true"` (`value="0.05000000074505806"` due to float/step precision), though visually they render cleanly as `0.05`.
- [`04_settings_ai.png`](../screenshots/04_settings_ai.png) (`1440×900`):
  - **AI Model Engine** tab renders `llama.cpp Server Endpoint & Inference Parameters` (`http://127.0.0.1:8080/v1`, `Temperature 0.0`, `Top-P 0.95`, `Max Tokens 2048`, `Context Size 8192`, `Repeat Penalty 1.1`) and `Temporary setup` (`Gemini Flash (cloud)`, API key, Model id `gemini-flash-latest`, Timeout `120`, Base URL, Complexity score threshold `1`, checkboxes, `Save setup`) with clean alignment and scrolling.
- **Remaining Settings Tabs Checked (all intact after CSS cleanup):**
  - **Providers & Toolchain**: RPC node (`Local Anvil (test chain)`), Local model (`Gemma 4 E4B (local)`), Cloud model (`Gemini Flash (cloud)`), Exchange (`Uniswap V2 (Mainnet)` / `SushiSwap V2 (Mainnet)`), reader toggle, checkboxes.
  - **RPC Providers**: Chain tabs (`Ethereum`, `Arbitrum`, `Base`, `OP Mainnet`), provider cards (`Flashbots Protect`, `Alchemy Mainnet`, `Ankr Public`, `Local Anvil / Helios`), Primary/Fallback buttons, custom RPC form.
  - **Web Search Tool**: `SEARCH: ENABLED` toggle and 5 search engine cards (`DuckDuckGo`, `SearXNG`, `Tavily`, `Exa`, `Brave`).
  - **Feature Flags**: All 6 toggles (`Pre-Sign EVM Simulation`, `MEV Shield & Private Mempool`, `Auto-Execute Read Nodes`, `Voice Checksum Readout`, `Placeholder PII Redaction`, `Strict Address Whitelist`).
  - **Wallet & Bridge**: Connected status, address copy button, chain readout, Connected / Disconnect wallet / Refresh wallets buttons.
  - **Theme toggle check:** Confirmed in `web/src/styles.css` (`color-scheme: dark;`) that there is no light/dark theme toggle in this UI.
- [`05_narrow.png`](../screenshots/05_narrow.png) (`720×900`, then restored to `1440×900`):
  - Zero horizontal overflow (`scrollWidth: 707 <= innerWidth: 722`).
  - Minor visual observation: at `720×900`, the collapsed sidebar stacks vertically above the main pane as full-width icon bars (~440 px tall), causing `scrollHeight: 974` (`innerHeight: 876`) so the bottom composer action icons are partially below the fold until scrolled.

---

## 3. Console Messages (`pageId: 5`, `types: ["error", "warn", "issue"]`)
- **App / Bridge Messages:**
  - `msgid=12 [warn]` & `msgid=13 [error]`: Initial `WebSocket connection to 'ws://127.0.0.1:8765/?token=...' failed` (caused by the StrictMode double-mount 403 race at `16:33:25`, resolved upon wallet connect at `16:36:11`).
  - `msgid=20 [issue]`: `A form field element should have an id or name attribute (count: 37)`.
- **MetaMask Extension Noise (filtered):**
  - `msgid=1 [issue]`: `Content Security Policy of your site blocks the use of 'eval' in JavaScript` (count: 1).
  - `msgid=2 [issue]`: `Deprecated feature used` (count: 1).
  - `msgid=3, 4 [warn]`: `MaxListenersExceededWarning` (11 `close` / `end` listeners).
  - `msgid=5, 7 [warn]`: `ObjectMultiplex - orphaned data for stream "app-init-liveness"` / `"background-liveness"` (×2 each).
