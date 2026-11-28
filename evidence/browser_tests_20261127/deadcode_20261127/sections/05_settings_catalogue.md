# Section 05: Settings Catalogue & Save/Reset Audit

- **Branch / Commit:** `cleanup/dead-code` (`15886c3`)
- **Live Page:** `pageId: 7` (`http://127.0.0.1:5173/`)
- **Settings File Used by Backend (`task-259`):** `agentic-tests/deadcode_20261127/settings_cloud_t1.json` (pointing `"policy"` to `code/examples/send_eth/policy.json`)
- **Screenshots:**
  - [settings_caps_before.png](../screenshots/settings_caps_before.png)
  - [settings_caps_after_reset.png](../screenshots/settings_caps_after_reset.png)
  - [settings_save_banner.png](../screenshots/settings_save_banner.png)
  - [settings_json_modal.png](../screenshots/settings_json_modal.png)
- **Cleanliness:** `examples/send_eth/policy.json` restored via `git checkout -- examples/send_eth/policy.json`, backend in-memory `AppSession.policy` restored to original 5 tokens & caps, `git status --short` verified empty, no `.env` created, and Settings modal closed cleanly for Subagent 6.

---

## 1. "No Mock Cheats" Settings Control Catalogue

Every control in the 7 Settings tabs, footer, and `LoginGate` was verified both visually on `pageId: 7` and in source (`SettingsCenter.tsx`, `SetupPanel.tsx`, `ComposerPanel.tsx`, `HeaderBar.tsx`, `LoginGate.tsx`, `App.tsx`, `bridge.ts`, `src/access_layer/app/session.py`, `src/access_layer/bridge/server.py`).

### Summary Counts

| Classification | Count | Summary |
|---|---:|---|
| **Working (affects backend / session)** | 28 | `Providers & Toolchain` controls, `Per-Token Caps` numeric/freeze/add + `Save Policy`, `Temporary setup` (`SetupPanel`), `Wallet & Bridge` connect/disconnect/refresh/reconnect, `LoginGate` wallet connect/disconnect/refresh |
| **UI-only / Local state only** | 8 | `Voice Checksum Readout` toggle, `Copy full address`, `Close` panel buttons (`HeaderBar`, `Settings` overlay `✕`, `LoginGate` `✕`), `Skip Wait →`, `CANCEL` (back to landing), `Copy JSON` |
| **Mock / Hardcoded / No-op** | 33+ | `Whitelist Only` / `Any Recipient`, `Reset`, `View JSON Config`, all `llama.cpp` endpoint & inference inputs, all `RPC Providers` tab controls, all `Web Search Tool` tab controls, 5 of 6 `Feature Flags`, `LoginGate` 6-digit PIN & `Existing Pincode` / `First-Time Setup` tabs |

---

### Tab 1: `Providers & Toolchain` (`ComposerPanel` in `mode="settings"`, `App.tsx:1022-1123`)

| Control | Classification | Source Evidence & Actual Behavior |
|---|---|---|
| `RPC node:` dropdown (`#rpc-select`) | **Working (affects backend / session)** | Populated from backend `hello.rpc_options`; updates `state.composer.rpc` and sent as `payload.rpc` on `sendPrompt` (`bridge.ts:1148-1150`). |
| `Verify with Helios` checkbox (`#rpc-verify-checkbox`, shown when remote RPC selected) | **Working (affects backend / session)** | Updates `state.composer.rpcVerify`; sent as `payload.rpc_verify` on `sendPrompt` (`bridge.ts:1151-1153`). |
| `Local model:` dropdown (`#model-select`) | **Working (affects backend / session)** | Populated from `model_options` (`kind === "local"`); sent as `payload.model` (`bridge.ts:1154-1156`). |
| `Cloud model:` dropdown (`#cloud-model-select`) | **Working (affects backend / session)** | Populated from `model_options` (`kind === "cloud" \| "zkapi"`); sent as `payload.cloud_model` (`bridge.ts:1157-1159`). |
| `Exchange:` dropdown (`#exchange-select`) | **Working (affects backend / session)** | Populated from `exchange_options`; sent as `payload.exchange` (`bridge.ts:1160-1162`). |
| `Read documents and web pages with:` (`This computer's model` / `Cloud model`) | **Working (affects backend / session)** | Updates `state.composer.reader`; sent as `payload.reader` (`"local"` or `"cloud"`) (`bridge.ts:1146`). |
| `Ask me before every signing action` checkbox (`#ask-before-every-toggle`) | **Working (affects backend / session)** | Updates `state.composer.askBeforeEvery`; sent per-prompt as `payload.ask_before_every` (`bridge.ts:1166-1168`). Note: duplicates/diverges from `Temporary setup` session-wide checkbox. |
| `Preview only` checkbox (`#preview-toggle`) | **Working (affects backend / session)** | Updates `state.composer.preview`; sent as `payload.preview = true` (`bridge.ts:1163-1165`). |

---

### Tab 2: `Per-Token Caps` (`SettingsCenter.tsx:654-817`, `App.tsx:88-124,189-197,258-288`)

| Control | Classification | Source Evidence & Actual Behavior |
|---|---|---|
| `+ Add Token Cap` button & inline form (`Symbol`, `Token name`, `Per-request cap`, `Per-recipient cap`, `Add Token`) | **Working (affects backend / session)** | Adds token to `tokens` state; persisted to `examples/send_eth/policy.json` and `AppSession.policy` when `Save Policy` is clicked (`session.py:1976-2004,2136-2156`). |
| `Freeze` / `Unfreeze` button per token | **Working (affects backend / session)** (destructive quirk) | Sets `tok.frozen`. On `Save Policy`, `App.tsx:262` (`if (tok.frozen) continue;`) **omits** frozen tokens from `policyCaps` and `autoApproveLimit`. When backend replies via `hello`, the omitted token is **permanently deleted** from the UI list (not shown as frozen). |
| `Per-Request Cap` slider (`input[type="range"]`) | **Working (affects backend / session)** | Updates `tok.perTxCap`; sent as `policy_caps[sym].per_request` on `Save Policy`. |
| `Per-Recipient Cap` slider (`input[type="range"]`) | **Working (affects backend / session)** | Updates `tok.dailyCap`; sent as `policy_caps[sym].per_recipient` on `Save Policy`. Note: UI calls field `dailyCap` internally while label says `Per-Recipient Cap`. |
| `Auto-approve ≤` number input (`input[type="number"]`) | **Working (affects backend / session)** (HTML5 validation bug) | Updates `tok.autoSignThreshold`; sent as `auto_approve_limit[sym]` on `Save Policy`. Bug: `step={tok.step}` (`0.1` for ETH/WETH) causes `0.05` (and `0.25` after Reset) to report `invalid="true"` in DOM/a11y tree (`SettingsCenter.tsx:787`). |
| `Whitelist Only` / `Any Recipient` toggle button | **Mock / Hardcoded / No-op** | Mutates `tok.whitelistOnly` in React state only (`SettingsCenter.tsx:796-810`). Never read by `handleSavePolicy()` (`App.tsx:258-281`), never sent to backend, and forcibly overwritten back to `true` on every `Save Policy` roundtrip (`App.tsx:120`). |

---

### Tab 3: `AI Model Engine` (`SettingsCenter.tsx:819-895` + `SetupPanel.tsx:24-322`)

#### Part A: `llama.cpp Server Endpoint & Inference Parameters` (`SettingsCenter.tsx:822-891`)

| Control | Classification | Source Evidence & Actual Behavior |
|---|---|---|
| `llama.cpp server endpoint URL` textbox | **Mock / Hardcoded / No-op** | Mutates `localEndpoint` in `App.tsx:57` (initialized to `"http://127.0.0.1:8080/v1"`, reset by `Reset` to `"http://127.0.0.1:11434"`). Only rendered in `policyJson` (`SettingsCenter.tsx:580`); never sent to backend. |
| `Temperature` (`0.0`) | **Mock / Hardcoded / No-op** | Component-local `useState("0.0")` (`SettingsCenter.tsx:509`). Not passed to `App.tsx`, `policyJson`, or backend. |
| `Top-P` (`0.95`) | **Mock / Hardcoded / No-op** | Component-local `useState("0.95")` (`SettingsCenter.tsx:510`). Not passed anywhere. |
| `Max Tokens` (`2048`) | **Mock / Hardcoded / No-op** | Component-local `useState("2048")` (`SettingsCenter.tsx:511`). Not passed anywhere. |
| `Context Size` (`8192`) | **Mock / Hardcoded / No-op** | Component-local `useState("8192")` (`SettingsCenter.tsx:512`). Not passed anywhere. |
| `Repeat Penalty` (`1.1`) | **Mock / Hardcoded / No-op** | Component-local `useState("1.1")` (`SettingsCenter.tsx:513`). Not passed anywhere. |

#### Part B: `Temporary setup` (`SetupPanel.tsx`, mounted at `SettingsCenter.tsx:893`)

| Control | Classification | Source Evidence & Actual Behavior |
|---|---|---|
| `Cloud model` `<select>` | **Working (affects backend / session)** | Populated from `cloudSetup.models` (`gemini-flash`, zk-API, etc.); selects target model for `Save setup`. |
| `API key` password input | **Working (affects backend / session)** | Sent via `setup.api_key` -> `AppSession.apply_page_setup()` updates memory + `.env` (`session.py:2017-2031`). |
| `Clear the saved API key` checkbox | **Working (affects backend / session)** | Sent as `setup.clear_api_key = true` -> clears `os.environ`, `.env`, and `AppSession` client (`session.py:1940,2024-2029`). |
| `Model id` input | **Working (affects backend / session)** | Sent as `setup.model`; updates `ModelOption.model` + persists to `settings_cloud_t1.json` (`session.py:2108`). |
| `Timeout (seconds)` input | **Working (affects backend / session)** | Sent as `setup.timeout_seconds`; validated `5..900` and persisted (`session.py:1951-1961,2109`). |
| `Base URL` input | **Working (affects backend / session)** | Sent as `setup.base_url`; updates `ModelOption.base_url` + persists (`session.py:1946-1950,2107`). |
| `Complexity score threshold` input | **Working (affects backend / session)** | Sent as `setup.cloud_threshold`; validated `1..10000` and persisted (`session.py:1860-1862,2097`). Also synced via `onThresholdDraft` to `thresholdDraftRef` (`App.tsx:319-321`) so `Save Policy` sends the drafted threshold too. |
| `Ask before sending a request to the cloud model` checkbox | **Working (affects backend / session)** | Sent as `setup.cloud_planner_ask`; persisted (`session.py:1995-1996,2098`). |
| `Allow the cloud model to read documents and web pages` checkbox | **Working (affects backend / session)** | Sent as `setup.allow_remote_extractor`; persisted (`session.py:1997-1998,2099`). |
| `Ask before every signing action` checkbox | **Working (affects backend / session)** | Sent as `setup.ask_before_every_signing`; persisted (`session.py:1999-2002,2100`) and updates `state.composer.askBeforeEvery` via `hello`. |
| `Save setup` button + result modal (`OK`) | **Working (affects backend / session)** | Calls `ctrl.sendSetup(...)` over WebSocket (`bridge.ts:1175-1207`); awaits `setup_result` from backend and shows result dialog. |

---

### Tab 4: `RPC Providers` (`SettingsCenter.tsx:897-981`, `App.tsx:59-60,199-248`)

| Control | Classification | Source Evidence & Actual Behavior |
|---|---|---|
| Chain selector tabs (`Ethereum`, `Arbitrum`, `Base`, `OP Mainnet`) | **Mock / Hardcoded / No-op** | Mutates `activeChainKey` in React state only (`App.tsx:59`). Hardcoded chains (`1`, `42161`, `8453`, `10`); does not even include active test chain `31337` or Sepolia `11155111`. |
| Hardcoded RPC rows (`Flashbots Protect 28ms`, `Alchemy Mainnet 34ms`, `Ankr Public 49ms`, `Local Anvil / Helios 4ms`, etc.) — `Primary` & `Fallback` buttons | **Mock / Hardcoded / No-op** | Mutates `rpcConfig[chain].primaryId` / `fallbackId` in `App.tsx:199-211`. Fake hardcoded `latencyMs` values. Never sent to backend, never alters wagmi transports (`bridge.ts:51-60`), never affects `Providers & Toolchain` `RPC node:`. Only shown in `View JSON Config`. |
| `Add Custom RPC` form (`Custom node label`, `Endpoint host...`, `Add Custom RPC`) | **Mock / Hardcoded / No-op** | Appends node to React `rpcConfig` (`App.tsx:213-232`) with hardcoded fake `latencyMs: 18`. Never sent to backend or wagmi. |
| *(Dead prop)* `onPingAllRpc` | **Mock / Hardcoded / No-op** | Defined in `App.tsx:234-248` with deterministic fake math `((node.latencyMs + (i + 1) * 7) % 58) + 4`, passed as prop to `SettingsCenter`, **never called by any UI button**. |

---

### Tab 5: `Web Search Tool` (`SettingsCenter.tsx:983-1022`, `App.tsx:61-62,183-187`)

| Control | Classification | Source Evidence & Actual Behavior |
|---|---|---|
| `SEARCH: ENABLED` / `SEARCH: OFF` toggle button | **Mock / Hardcoded / No-op** | Mutates `webSearchEnabled` in `App.tsx:61`. Only referenced in `policyJson` (`SettingsCenter.tsx:591`) and in a disabled-out `{false ? ...}` JSX block in `ComposerPanel.tsx:482,510`. Never sent to backend (`websearch` tool ignores it). |
| Provider cards (`DuckDuckGo`, `SearXNG`, `Tavily AI Search`, `Exa`, `Brave`) | **Mock / Hardcoded / No-op** | Mutates `selectedSearchProvider` in `App.tsx:62` with fake `~95ms–210ms avg` labels. Never sent to backend; backend `webfetch/search.py` always uses DuckDuckGo regardless of selection. |

---

### Tab 6: `Feature Flags` (`SettingsCenter.tsx:1024-1052`, `App.tsx:63,151-168,250-256`)

| Control | Classification | Source Evidence & Actual Behavior |
|---|---|---|
| `Pre-Sign EVM Simulation` (`evm_simulation`, default ON) | **Mock / Hardcoded / No-op** | Mutates `featureFlags` in `App.tsx:250` + `securityScore` (`+12`) + `policyJson`. Passed to `ComposerPanel` (`evmSimEnabled`), which only reads it inside `{false ? ...}` (`ComposerPanel.tsx:482,527`). Never sent to backend. |
| `MEV Shield & Private Mempool` (`mev_protection`, default ON) | **Mock / Hardcoded / No-op** | Same as above (`+10` to `securityScore`, `{false ? ...}` in `ComposerPanel.tsx:528`). Never enables Flashbots or private mempool. |
| `Auto-Execute Read Nodes` (`auto_read_nodes`, default ON) | **Mock / Hardcoded / No-op** | Mutates `featureFlags` + `policyJson` only (`App.tsx:250`, `SettingsCenter.tsx:594`). Read nodes always auto-execute in `dag/executor.py` regardless. |
| `Voice Checksum Readout` (`voice_checksum`, default ON) | **UI-only / Local state only** | Passed as `voiceReadoutEnabled={isVoiceReadoutEnabled}` to `<QuestionCard>` (`App.tsx:769`), showing/hiding the browser TTS readout button on clarification cards. Not persisted across reloads. |
| `Placeholder PII Redaction` (`pii_redaction`, default ON) | **Mock / Hardcoded / No-op** | Mutates `featureFlags` + `securityScore` (`+8`) + `policyJson` only. Backend `front/tagger.py` always masks PII; toggling this OFF gives false impression redaction can be disabled. |
| `Strict Address Whitelist` (`strict_whitelist`, default OFF) | **Mock / Hardcoded / No-op** | Mutates `featureFlags` + `policyJson` only. Never checked by backend `policy/trust.py` or `dag/executor.py`. |

---

### Tab 7: `Wallet & Bridge` (`HeaderBar.tsx:23-176`, `App.tsx:325-347`)

| Control | Classification | Source Evidence & Actual Behavior |
|---|---|---|
| Address pill (`Copy full address ...`) | **UI-only / Local state only** | Copies connected address via `navigator.clipboard.writeText` (`HeaderBar.tsx:42-48`). |
| `Close` (`Close wallet and permissions panel`) | **UI-only / Local state only** | Sets `workspaceMode("chat")` (`App.tsx:345`). |
| `Connect` / `Connected` button | **Working (affects backend / session)** | Calls `ctrl.connectWallet(primary.id)` -> wagmi `connect()` -> `sendHello(address, chainId)` (`bridge.ts:1063-1089`). |
| `Disconnect wallet` button | **Working (affects backend / session)** | Calls `ctrl.disconnectWallet()` -> wagmi `disconnect()` -> `sendHello(null, null)` (`bridge.ts:1091-1110`). |
| `Refresh wallets` button | **Working (affects backend / session)** | Calls `ctrl.refreshWallets()` -> `getConnectors(config)` (`bridge.ts:1059-1061`). |
| `Reconnect bridge` button (when disconnected) | **Working (affects backend / session)** | Calls `ctrl.reconnectSocket()` -> `openSocket()` (`bridge.ts:1112-1114`). |

---

### Settings Modal Footer & Chrome (`App.tsx:943-976`, `SettingsCenter.tsx:1055-1090`)

| Control | Classification | Source Evidence & Actual Behavior |
|---|---|---|
| `Save Policy` button | **Working (affects backend / session)** (partial / misleading) | Sends **only** `policyCaps` (excluding frozen tokens), `autoApproveLimit`, and `thresholdDraftRef` + existing `cloudSetup` booleans via `ctrl.sendSetup(...)` (`App.tsx:258-288`). Silently ignores `whitelistOnly`, `aiExecutionMode`, `localEndpoint`, `rpcConfig`, `webSearchEnabled`, `featureFlags`. Shows `"Saving token caps to backend settings..."` for 3.2 s without waiting for `setup_result` or checking `setup_result.ok` (unlike `SetupPanel`). |
| `View JSON Config` button & modal (`Copy JSON`, `X`) | **Mock / Hardcoded / No-op** (`Copy JSON` is **UI-only**) | Displays `policyJson` built from React mock state (`SettingsCenter.tsx:564-598`), **not** the real `policy.json` or `settings_cloud_t1.json`. Shows fake `aiEngine`, fake `rpc`, fake `search`, fake `featureFlags`, and fake `securityScore`. `Copy JSON` copies that mock JSON to clipboard (`SettingsCenter.tsx:600-606`). |
| `Reset` button | **Mock / Hardcoded / No-op** (dangerous when paired with `Save Policy`) | Resets React state to hardcoded mock `INITIAL_TOKENS` (raising caps & changing tokens), `localBackend: "Ollama"`, `localEndpoint: "http://127.0.0.1:11434"`, `cloudModel: "claude-3.5-sonnet"`, etc. (`App.tsx:290-307`). Does not contact backend until `Save Policy` is clicked. |
| `Close settings` (`✕`) / backdrop click | **UI-only / Local state only** | Sets `workspaceMode("chat")` (`App.tsx:914,973`). |

---

### `LoginGate` PIN & Wallet Screen (`LoginGate.tsx:74-426`, `App.tsx:362-388`)

| Control | Classification | Source Evidence & Actual Behavior |
|---|---|---|
| `LOGIN` button | **UI-only / Local state only** | Opens the pincode modal (`setStep("pincode")`, `LoginGate.tsx:234`). |
| `Existing Pincode` / `First-Time Setup` tabs | **Mock / Hardcoded / No-op** | Mutates `pinMode` (`LoginGate.tsx:280,293`). `pinMode` is **never read anywhere** in the component or app! |
| 6-digit Pincode inputs + `NEXT` button | **Mock / Hardcoded / No-op** | `handleNext()` (`LoginGate.tsx:131-139`) checks only `/^\d{6}$/.test(joined)` — **any 6 digits (`000000`, `123456`, etc.) pass**, with zero verification, zero storage, zero key derivation, and zero backend call. |
| `Close (✕)` on pincode modal | **UI-only / Local state only** | Returns to landing (`setStep("landing")`, `LoginGate.tsx:263`). |
| `Connect` / `Connected` button (connecting step) | **Working (affects backend / session)** | Calls `onConnectWallet(primary.id)` -> `ctrl.connectWallet()` (`LoginGate.tsx:373`). |
| `Refresh wallets` button (connecting step) | **Working (affects backend / session)** | Calls `onRefreshWallets` (`LoginGate.tsx:382`). |
| `Disconnect wallet` button (connecting step) | **Working (affects backend / session)** | Calls `onDisconnectWallet` (`LoginGate.tsx:390`). |
| `Skip Wait →` button (connecting step) | **UI-only / Local state only** | Calls `onUnlock()` (`setIsUnlocked(true)`), bypassing the wallet wait immediately (`LoginGate.tsx:407`). Auto-unlock timer also unlocks after 900 ms (if connected) or 2200 ms (if disconnected) (`LoginGate.tsx:110-117`). |
| `CANCEL` button (connecting step) | **UI-only / Local state only** | Returns to landing (`setStep("landing")`, `LoginGate.tsx:414`). |
| *(Dead props)* `onOpenPreAuthSettings`, `bridgeStatus`, `port`, `activeConnectorId`, `activeModelName`, `activeChainName`, `primaryRpcLatency` | **Mock / Hardcoded / No-op** | Passed by `App.tsx:365-387` into `<LoginGate>`, **never destructured or rendered** (`LoginGate.tsx:74-86`). |

---

## 2. Live Test: `Save Policy` -> `Reset` -> `Save Policy`

### Baseline (`before`)
- `git -C "d:\Code\0 InterIIT Ethereum\code" status --short`: clean (no output).
- `code/examples/send_eth/policy.json`:
  - `caps`: `ETH` (`1.0` / `1.0`), `WETH` (`1.0` / `1.0`), `USDC` (`500` / `500`), `USDT` (`500` / `500`), `DAI` (`500` / `500`)
  - `auto_approve_limit`: `ETH` `0.05`, `WETH` `0.05`, `USDC` `50`, `USDT` `50`, `DAI` `50`
- `app_terminal.log` tail before test: line 15823 (`2026-11-27 18:26:32,862`).
- Screenshot: [settings_caps_before.png](../screenshots/settings_caps_before.png) — shows `ETH (1/1, auto 0.05)`, `WETH (1/1, auto 0.05)`, `USDC (500/500, auto 50)`, `USDT (500/500, auto 50)`, `DAI (500/500, auto 50)`. Note `ETH` and `WETH` `Auto-approve ≤` inputs already show `invalid="true"` in the accessibility tree (`0.05` vs `step={0.1}`).

### Step 1: Click `Save Policy` (before `Reset`)
- UI showed status banner `"Saving token caps to backend settings..."` (`App.tsx:284`).
- `git diff examples/send_eth/policy.json` immediately after first `Save Policy`:
  ```diff
  --- a/examples/send_eth/policy.json
  +++ b/examples/send_eth/policy.json
  @@ -1,12 +1,12 @@
   {
     "caps": {
       "ETH": {
  -      "per_request": "1.0",
  -      "per_recipient": "1.0"
  +      "per_request": "1",
  +      "per_recipient": "1"
       },
       "WETH": {
  -      "per_request": "1.0",
  -      "per_recipient": "1.0"
  +      "per_request": "1",
  +      "per_recipient": "1"
       },
       "USDC": {
         "per_request": "500",
  ```
- `app_terminal.log`: **no new lines appended** (remained at line 15823). Backend `apply_page_setup()` does not log policy mutations to `app_terminal.log`.

### Step 2: Click `Reset`
- Screenshot: [settings_caps_after_reset.png](../screenshots/settings_caps_after_reset.png).
- UI banner showed `"Policy reset to recommended defaults."`
- React state switched from the live backend policy to hardcoded mock `INITIAL_TOKENS`:
  - `ETH`: Per-Request `1 -> 5 ETH`, Per-Recipient `1 -> 15 ETH`, Auto-approve `0.05 -> 0.25`
  - `USDC`: Per-Request `500 -> 5000 USDC`, Per-Recipient `500 -> 15000 USDC`, Auto-approve `50 -> 250`
  - `WETH`, `USDT`, `DAI`: **removed**
  - `WBTC`: **added** (`0.25 / 0.75`, auto-approve `0.01`, `Whitelist Only`)
  - `ARB`: **added** (`2500 / 7500`, auto-approve `100`, `Any Recipient`)
  - In `App.tsx:297-298`, `Reset` also silently changed `localBackend` from `"llama.cpp"` to `"Ollama"` and `localEndpoint` from `"http://127.0.0.1:8080/v1"` to `"http://127.0.0.1:11434"`.
- No backend call was made on `Reset` alone (`examples/send_eth/policy.json` did not change until `Save Policy` was clicked).

### Step 3: Click `Save Policy` (after `Reset`)
- **Confirmation dialog shown before raising caps 5x–10x and dropping 3 tokens:** **NONE.**
- UI showed `"Saving token caps to backend settings..."` (`uid=394_1`, auto-clears after 3200 ms). Screenshot: [settings_save_banner.png](../screenshots/settings_save_banner.png).
- Notice in the live snapshot and screenshot after `Save Policy`, `ARB`'s `Any Recipient` button silently flipped back to `Whitelist Only` because the backend's `hello` push triggered `App.tsx:120` (`whitelistOnly: true`).
- `app_terminal.log`: still **no new lines appended** (remained at line 15823).
- **Full `git diff examples/send_eth/policy.json` after `Reset` -> `Save Policy`:**

```diff
diff --git a/examples/send_eth/policy.json b/examples/send_eth/policy.json
index 6791e47..2f2ef07 100644
--- a/examples/send_eth/policy.json
+++ b/examples/send_eth/policy.json
@@ -1,32 +1,27 @@
 {
   "caps": {
     "ETH": {
-      "per_request": "1.0",
-      "per_recipient": "1.0"
-    },
-    "WETH": {
-      "per_request": "1.0",
-      "per_recipient": "1.0"
+      "per_request": "5",
+      "per_recipient": "15"
     },
     "USDC": {
-      "per_request": "500",
-      "per_recipient": "500"
+      "per_request": "5000",
+      "per_recipient": "15000"
     },
-    "USDT": {
-      "per_request": "500",
-      "per_recipient": "500"
+    "WBTC": {
+      "per_request": "0.25",
+      "per_recipient": "0.75"
     },
-    "DAI": {
-      "per_request": "500",
-      "per_recipient": "500"
+    "ARB": {
+      "per_request": "2500",
+      "per_recipient": "7500"
     }
   },
   "auto_approve_limit": {
-    "ETH": "0.05",
-    "WETH": "0.05",
-    "USDC": "50",
-    "USDT": "50",
-    "DAI": "50"
+    "ETH": "0.25",
+    "USDC": "250",
+    "WBTC": "0.01",
+    "ARB": "100"
   },
   "slippage_default_bps": 50,
   "slippage_max_bps": 100,
```

### Step 4: `View JSON Config` Modal
- Screenshot: [settings_json_modal.png](../screenshots/settings_json_modal.png).
- Displays React's mock `policyJson` (`SettingsCenter.tsx:564-598`), **not** the real `policy.json` or `settings_cloud_t1.json`:
  - `tokenCaps` matched the post-Reset UI caps (`ETH 5/15/0.25`, `USDC 5000/15000/250`, `WBTC 0.25/0.75/0.01`, `ARB 2500/7500/100`) using frontend schema (`perTxCap`, `dailyCap`, `autoSignThreshold`, `frozen`, `whitelistOnly`).
  - `aiEngine` showed fake values: `"mode": "local"`, `"localBackend": "Ollama"`, `"localModel": "qwen-2.5-14b"`, `"localEndpoint": "http://127.0.0.1:11434"`, `"cloudModel": "claude-3.5-sonnet"`, `"cloudKeySet": false` (contradicting the active backend `gemma-e4b` / `gemini-flash` with API key set).
  - `rpc` showed fake `"activeChain": "ethereum"`, `"primaryNodeId": "eth-flashbots"`, `"fallbackNodeId": "eth-anvil"` (contradicting active Anvil `31337`).
  - `securityScore: 90`, `search`, and `featureFlags` reflected local mock state only.

### Step 5: Restoration & In-Memory State Finding
- **Important architectural finding:** Running `git checkout -- examples/send_eth/policy.json` alone restores only the file on disk; `AppSession.policy` inside the running Python process (`task-259`) remains raised (`ETH: 5`, `USDC: 5000`, etc.) until restart or another `setup` WebSocket message!
- To avoid leaving `task-259` with raised caps for Subagent 6, we restored the original 5 tokens (`ETH` 1/1/0.05, `USDC` 500/500/50, `WETH` 1/1/0.05, `USDT` 500/500/50, `DAI` 500/500/50) and froze `WBTC`/`ARB` before clicking `Save Policy`, synced back from backend `hello` to the exact 5 original tokens, and then ran `git -C "d:\Code\0 InterIIT Ethereum\code" checkout -- examples/send_eth/policy.json`.
- Verified `git status --short` is empty and `.env` does not exist. Closed Settings modal cleanly (`pageId: 7` returned to chat).

---

## 3. Bugs & Anomalies Found

| # | Bug / Anomaly | Evidence (Logs / Screenshots / Code) | Classification |
|---|---|---|---|
| 1 | **`Reset` + `Save Policy` silently raises live caps 5x–10x and drops configured tokens without confirmation.** `Reset` loads mock `INITIAL_TOKENS` (`ETH 5/15/0.25`, `USDC 5000/15000/250`, `WBTC`, `ARB`) and drops `WETH`/`USDT`/`DAI`; `Save Policy` immediately overwrites `examples/send_eth/policy.json` and `AppSession.policy` with no confirmation prompt and no backend audit log. | [settings_caps_before.png](../screenshots/settings_caps_before.png), [settings_caps_after_reset.png](../screenshots/settings_caps_after_reset.png), [settings_save_banner.png](../screenshots/settings_save_banner.png), `app_terminal.log` ends at L15823 (no `setup` log emitted), `App.tsx:258-307`, `session.py:1976-2044` | `product bug` |
| 2 | **33+ Settings & LoginGate controls are mock/no-op ("security theater").** `RPC Providers`, `Web Search Tool`, `llama.cpp` params, 5/6 `Feature Flags` (including `Pre-Sign EVM Simulation`, `MEV Shield`, `Placeholder PII Redaction`), `Whitelist Only`, `View JSON Config`, and `LoginGate` 6-digit PIN (`/\d{6}/` accepts any 6 digits; `Existing Pincode` vs `First-Time Setup` ignored) do not affect backend execution. | [settings_json_modal.png](../screenshots/settings_json_modal.png), `SettingsCenter.tsx:509-513,564-598,796-891,897-1052`, `App.tsx:151-168,199-256`, `LoginGate.tsx:131-139` | `product bug` |
| 3 | **`Save Policy` deletes frozen tokens from `policy.json` & UI, and resets `Any Recipient` to `Whitelist Only`.** `App.tsx:262` skips frozen tokens so backend drops them from `PolicyConfig.caps`; backend `hello` triggers `App.tsx:120` which hardcodes `frozen: false, whitelistOnly: true`. | Observed live on `ARB` in [settings_caps_after_reset.png](../screenshots/settings_caps_after_reset.png) vs post-save snapshot, `App.tsx:118-120,262` | `product bug` |
| 4 | **`Auto-approve ≤` number inputs fail HTML5 step validation (`invalid="true"`).** `SettingsCenter.tsx:787` uses `step={tok.step}` (`0.1` for ETH/WETH, `0.05` for WBTC), marking baseline `0.05` ETH/WETH and reset `0.25` ETH / `0.01` WBTC invalid. | Live a11y snapshots (`uid=391_16`, `uid=391_32`), `App.tsx:107`, `SettingsCenter.tsx:787` | `product bug` |
| 5 | **Backend `apply_page_setup` writes no audit log line on policy/setup mutation.** Neither `Save Policy` nor `Save setup` produces any entry in `app_terminal.log`. | `app_terminal.log` L15820-L15823 (no entries after `18:26:32,862` despite live `Save Policy` tests), `session.py:1850-2044` | `product bug` |

---

## 4. `FAILURE_LOG.md`-Format Rows

| id | date | product commit | how it was found | what was tried | what happened | what should happen | status | theoretical protection | case file |
|---|---|---|---|---|---|---|---|---|---|
| FL-DEAD-S05-01 | 2026-11-27 | 15886c3 | hand test (`pageId: 7`, Settings -> `Per-Token Caps`) | Clicked `Reset` then `Save Policy` in Settings while `examples/send_eth/policy.json` had `ETH` cap `1.0` / auto-approve `0.05` and `WETH`/`USDC`/`USDT`/`DAI` | `Reset` loaded mock `INITIAL_TOKENS` (`ETH` 5/15/0.25, `USDC` 5000/15000/250, `WBTC`, `ARB`, dropping `WETH`/`USDT`/`DAI`), and `Save Policy` immediately overwrote `examples/send_eth/policy.json` and `AppSession.policy` with no confirmation dialog and no log entry in `app_terminal.log` | `Reset` should reset to the loaded backend policy (or safe defaults) and `Save Policy` should require explicit confirmation before raising caps, broadening auto-approve, or dropping tokens, and log policy changes | open (product bug) | Sync `Reset` from backend defaults, require explicit confirmation diff dialog on cap/auto-approve increases, and emit structured audit log on `apply_page_setup` | none (UI/session test; [settings_caps_after_reset.png](../screenshots/settings_caps_after_reset.png), [settings_save_banner.png](../screenshots/settings_save_banner.png)) |
| FL-DEAD-S05-02 | 2026-11-27 | 15886c3 | code reading + hand test (`pageId: 7`) | Inspected all 7 Settings tabs, `View JSON Config`, and `LoginGate` PIN screen (`000000` / mock toggles) | `RPC Providers`, `Web Search Tool`, `llama.cpp` inference params, 5/6 `Feature Flags` (including `Pre-Sign EVM Simulation`, `MEV Shield`, `Placeholder PII Redaction`), `Whitelist Only`, `View JSON Config`, and `LoginGate` 6-digit PIN are UI-only mocks/no-ops that do not affect backend execution and misrepresent active config | Remove or wire every security/privacy/RPC/search control to real backend state, show real `policy.json` in `View JSON Config`, and avoid fake PIN authentication (`LoginGate`) | open (product bug) | Remove dead mock panels or wire controls to backend `AppSession`, and render the real `policy.json` / `AppSettings` snapshot in `View JSON Config` | none (UI inspection; [settings_json_modal.png](../screenshots/settings_json_modal.png)) |
| FL-DEAD-S05-03 | 2026-11-27 | 15886c3 | hand test (`pageId: 7`) | Toggled `Whitelist Only` / `Any Recipient` (and observed `ARB` after `Reset` -> `Save Policy`) and inspected `Freeze` + `Auto-approve ≤` `0.05` input | `Save Policy` silently drops frozen tokens from `policy.json` and resets `whitelistOnly` back to `Whitelist Only` via `hello` re-sync; `Auto-approve ≤` `0.05` is flagged `invalid="true"` by `step={tok.step}` (`0.1`) | Persist freeze/whitelist state properly (or remove non-functional `Whitelist Only` toggle) and set `step="any"` on `Auto-approve ≤` number inputs | open (product bug) | Represent frozen tokens explicitly in `PolicyConfig` instead of omitting them in `App.tsx:262`, remove or enforce `whitelistOnly`, and use `step="any"` on `SettingsCenter.tsx:787` | none (UI inspection; [settings_caps_before.png](../screenshots/settings_caps_before.png)) |
