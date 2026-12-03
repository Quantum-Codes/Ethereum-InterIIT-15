# Section 4: Mid-Run Failure Injection & Recovery (`cleanup/dead-code` @ `15886c3`)

- **Tester:** Subagent 4 (`Failure Injection Tester`)
- **Date:** 2026-11-27
- **Target:** `cleanup/dead-code` (`15886c3`), Gemini (`cloud_threshold: 1`), Anvil (`chain_id=31337`), MetaMask (`pageId: 1` `home.html`, `pageId: 6` `sidepanel.html`), Bridge UI (`pageId: 5` initially, then `pageId: 7` after Test 7 reload/reconnect).
- **Baseline Anvil state before Test 1:** `block: 7`, `nonce: 7`, `chain: 31337` (`0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266`).
- **Final Anvil state after Test 8 restart:** `block: 0`, `nonce: 0`, `chain: 31337` (restarted detached via `task-465`, `PID 23824`, MetaMask activity/nonce cleared, verified `get_bal` = `10000` ETH).

---

## Summary Table

| # | Test Scenario | Run ID | Anvil Block / Nonce (Before -> After) | Outcome | Findings / Notes |
|---|---|---|---|---|---|
| 1 | Press `Stop` during `planning` | `run-3d1981a0597f` | `7/7 -> 7/7` | **PASS (with UI defect)** | Stopped cleanly (`app.stopped`); 0 txs; modal wrongly says `TRANSACTION FAILED` + `Adjust Caps in Settings` |
| 2A | Press `Stop` on `"Run this plan"` gate | `run-428527977899` | `7/7 -> 7/7` | **PASS (with UI defect)** | Stopped cleanly (`app.stopped`); 0 txs; same `TRANSACTION FAILED` modal label |
| 2B | Press `Stop` on `"Approval required"` card | `run-5bfcea45f9ee` (1st pass stopped at `approval`, wait — `run-f05382902246`) | `7/7 -> 7/7` | **PASS (with UI defect)** | Stopped cleanly (`app.stopped`); 0 txs; same `TRANSACTION FAILED` modal label |
| 3 | Double-click `Approve` (`dblClick: true`) | `run-5bfcea45f9ee` | `7/7 -> 8/8` | **PASS** | Only 1 MetaMask prompt (`bed03ea0-...`), 1 tx mined (`0xaf6b877f...`, block `8`, gas `21000`) |
| 4 | Reject in MetaMask (`Cancel`) | `run-a3e242955855` | `8/8 -> 8/8` | **PASS (with UI defect)** | Clean `dag.executor.denied` (`user denied signing`), 0 txs mined; modal says `Adjust Caps in Settings` |
| 5 | Press `Stop` with MetaMask prompt open (+ receipt note) | `run-63ae4a6b7fec` | `8/8 -> 8/8` | **PASS (EIP-1193 caveat)** | App stopped (`app.stopped`); MetaMask popup stays open (dApp cannot close extension); `Cancel` left 0 txs. Instant Anvil mines in ~0ms so receipt-poll `Stop` requires `--block-time` (covered by unit tests FL-015/017) |
| 6 | Switch MetaMask network / account mid-run | `run-703b2b4a6e07` (recovery: `run-79cb0d842b75`) | `8/8 -> 8/8` | **PASS (MetaMask v13 caveat)** | Global network UI switch in `home.html` did not change per-site chain (`31337`); switching connected account (`0xcEaE...63f0`) triggered `app.wallet_changed` immediately. Switched back to `0xf39Fd...92266` + `Anvil Local`, verified `get_bal` (`9999.4297... ETH`) |
| 7 | Reload page mid-signing + reconnect | `run-6ba468f17539` (post-reconnect: `run-942ddd997ce2`, `run-3c4c9c93fd6b`) | `8/8 -> 8/8` | **FAIL (Product Bug)** | Reload stripped `#token` (`replaceState`) and closed WS cleanly (`status error dropped`). Reconnect (`pageId: 7`) allowed `get_bal` (`run-942ddd997ce2`), **but** signing failed with `connection.connector.getChainId is not a function` (`run-3c4c9c93fd6b`) until manual `Disconnect wallet` -> `Connect` |
| 8 | Kill `anvil.exe` mid-run + restart + recovery | `run-7e80296c126b` (post-kill `get_bal`, recovery: `run-469a72c6e89f`) | `8/8 -> (killed) -> 0/0` | **PARTIAL / FAIL (Product Bug)** | MetaMask confirm while Anvil dead cleanly returned `dag.executor.tx_failed` (`Details: Failed to fetch`). Subsequent `get_bal` while Anvil dead triggered `app.rpc_unreachable` notice **but locked the UI in `Submitting request` / `ACTIVE` with `Stop` disabled** until `Start over`. Restarted Anvil (`task-465`, PID `23824`), cleared MetaMask activity/nonce, verified `get_bal` = `10000` |
| 9 | Timeout expiry check (300s default) | Code inspection | N/A | **INSPECTED** | `DEFAULT_REQUEST_TIMEOUT_SECONDS = 300.0` (`bridge/server.py:74`); `_await_plan_approval` (`app/session.py:2204-2225`) raises `timeout`. Kept live `task-259` alive; recommend dedicated `--request-timeout 8` run |

---

## Detailed Test Results

### 1. Press `Stop` during `planning`
- **Prompt:** `"Pay Alice 0.2 ETH"` (`run-3d1981a0597f`)
- **Action:** Clicked `Approve` on `"Use the cloud model for this request?"` and immediately clicked `Stop` while `Planning steps` was `ACTIVE`.
- **Observed:**
  - Button transitioned to `Stopping...` (disabled), then run ended as `STOPPED` with `"This run was stopped by your request."`
  - Error details dialog showed `Module: app`, `Code: stopped`, `Message: run stopped by user`.
  - **Anvil:** `block: 7`, `nonce: 7` (0 transactions sent).
  - **Log (`app_terminal.log`):** Lines `9771` (`Run run-3d1981a0597f planner transcript`), `10229-10234` (`Run run-3d1981a0597f error egress: records=2 ... hosts=['generativelanguage.googleapis.com']`).
  - **Screenshot:** [t1_stop_planning.png](file:///d:/Code/0%20InterIIT%20Ethereum/agentic-tests/deadcode_20261127/screenshots/t1_stop_planning.png)
  - **UI Defect Observed:** The modal header says **`TRANSACTION FAILED`** and offers **`Adjust Caps in Settings`** even though the user stopped the run during planning before any transaction or cap check occurred.
- **Recovery:** Closed modal; next run (`run-428527977899`) started and planned cleanly.

### 2. Press `Stop` on `"Run this plan"` & `"Approval required"` card
- **2A (`Stop` on `"Run this plan"` gate — `run-428527977899`):**
  - Prompt: `"Pay Alice 0.2 ETH"` -> approved cloud model -> Graph Explorer showed `"Waiting for your approval"`, `"Nothing runs until you approve this plan."`, buttons `"Run this plan"` / `"Don't run"`.
  - Clicked `Stop`: Run stopped cleanly (`STOPPED`, `"This run was stopped by your request."`), Anvil `block: 7, nonce: 7`.
  - **Log (`app_terminal.log`):** Lines `10235` (`Run run-428527977899 planner transcript`), `10693-10698` (`Run run-428527977899 error egress: records=2`).
- **2B (`Stop` on `"Approval required"` card — `run-f05382902246`):**
  - Prompt: `"Pay Alice 0.2 ETH"` -> approved cloud model -> clicked `"Run this plan"` -> `"Approval required"` card appeared (`Over your no-click limit: limit 0.05 ETH, already sent this session 0.05, this step 0.2, over by 0.2.`).
  - Clicked `Stop`: Run stopped cleanly (`STOPPED`, `"This run was stopped by your request."`), Anvil `block: 7, nonce: 7`.
  - **Log (`app_terminal.log`):** Lines `11145-11162` (`Run run-f05382902246 error egress: records=2`).

### 3. Double-click `Approve`
- **Prompt:** `"Pay Alice 0.2 ETH"` (`run-5bfcea45f9ee`)
- **Action:** On `"Approval required"`, double-clicked `Approve` (`click` with `dblClick: true`).
- **Observed:**
  - Page transitioned once to `"Waiting for wallet"`.
  - Checked `list_pages`, `pageId: 6` (`sidepanel.html#/confirm-transaction/bed03ea0-ea5e-11f1-9acf-a7e33e45045e`), and `pageId: 1` (`home.html#/`): **exactly 1** MetaMask signing request existed.
  - Note on test harness interaction: `chrome-devtools` `click` on MetaMask `sidepanel.html` `Confirm` timed out on Puppeteer interactability check; `evaluate_script` `(el) => el.click()` clicked `Confirm` cleanly.
  - Confirmed once in MetaMask: transaction mined once (`0xaf6b877fb42f2347f5e626553d413ca4de1542b7d8fda29b18e0cec9ec1480f8`, block `8`, gasUsed `21000`).
  - **Anvil:** `block: 7 -> 8`, `nonce: 7 -> 8` (never sent twice).
  - **Log (`app_terminal.log`):** Lines `11163`, `11621-11631` (`Run run-5bfcea45f9ee done egress: records=4`).

### 4. Reject in MetaMask
- **Prompt:** `"Send Alice 0.01 ETH"` (`run-a3e242955855`)
- **Action:** Approved `"Approval required"` card (shown because cumulative session spend `0.05` already hit the no-click limit) -> MetaMask opened `#/confirm-transaction/1c0c31f0-ea5f-11f1-9acf-a7e33e45045e` -> clicked `Cancel` in MetaMask (`pageId: 6`).
- **Observed:**
  - Page immediately stopped (`STOPPED`), banner: `"Signing was denied. No further transactions were submitted."`
  - Error details: `Module: dag.executor`, `Code: denied`, `Message: user denied signing`.
  - **Anvil:** `block: 8, nonce: 8` (0 transactions mined).
  - **Log (`app_terminal.log`):** Lines `12078-12106`:
    - `12090: WARNING access_layer.app: Run run-a3e242955855 step n1 submit status=rejected error=User rejected the request.`
    - `12099: Details: MetaMask Tx Signature: User denied transaction signature.`
  - **Screenshot:** [t4_mm_reject.png](file:///d:/Code/0%20InterIIT%20Ethereum/agentic-tests/deadcode_20261127/screenshots/t4_mm_reject.png)
- **Recovery:** Closed modal; next run (`run-63ae4a6b7fec`) ran normally.

### 5. Press `Stop` while MetaMask sidepanel is open (+ receipt-poll note)
- **Prompt:** `"Send Alice 0.01 ETH"` (`run-63ae4a6b7fec`)
- **Action:** Approved `"Approval required"` -> verified MetaMask (`pageId: 6`) opened `#/confirm-transaction/630523f0-ea5f-11f1-9acf-a7e33e45045e` -> switched to `pageId: 5` and clicked `Stop`.
- **Observed:**
  - `pageId: 5` stopped cleanly (`STOPPED`, `"This run was stopped by your request."`).
  - MetaMask (`pageId: 6`) **still kept the pending confirmation open** (EIP-1193 extensions do not support programmatic request cancellation from a dApp).
  - Clicked `Cancel` in MetaMask (`pageId: 6`): no late error affected `pageId: 5`; Anvil remained `block: 8, nonce: 8`.
  - *(Note: If a user manually clicked `Confirm` in MetaMask after pressing `Stop`, MetaMask would still broadcast the tx, and `web/src/bridge.ts:591-594` would emit `STALE_TX_NOTICE`.)*
  - **Receipt-polling `Stop` check:** Local Anvil runs with instant block mining (~0ms, no `--block-time`), so `waitForTransactionReceipt` resolves immediately before a user can click `Stop` mid-poll. Catching `Stop` during receipt polling requires `--block-time` or a delayed RPC (unit-tested in `tests/test_dag.py` / `tests/test_app.py`, FL-015 & FL-017).
  - **Log (`app_terminal.log`):** Lines `12553-12570`.

### 6. Switch MetaMask account or network mid-run
- **Prompt:** `"Pay Alice 0.2 ETH"` (`run-703b2b4a6e07`) -> paused at `"Approval required"` (`Chain ID: 31337`).
- **Action & Observed:**
  1. **Global Network switch (`pageId: 1` `home.html`):** Switched MetaMask network dropdown from `Anvil Local` to `Ethereum`. Both `pageId: 1` and `pageId: 6` showed `Network: Ethereum`, **but** `pageId: 5` remained `31337 (Local / Anvil)` and did **not** cancel (`MetaMask v13+` isolates per-site chain permissions from the global wallet UI network view; per-site chain selector is the `"A"` button next to `127.0.0.1:5173` in `sidepanel.html`).
  2. **Account switch (`pageId: 1` -> `Account 1` `0xcEaE5...363f0` + `Connect` in `pageId: 6`):** Immediately updated sidebar to `0xcEaE...63f0` and cancelled the active run with:
     - Alert: `"The run was cancelled because your wallet account or network changed mid-run."`
     - Modal details: `Module: app`, `Code: wallet_changed`, `Message: wallet account or chain changed during run`.
  - **Anvil:** `block: 8, nonce: 8` (0 transactions sent).
  - **Log (`app_terminal.log`):** Lines `13017-13034` (`Run run-703b2b4a6e07 error egress: records=2`).
  - **Screenshot:** [t6_wallet_changed.png](file:///d:/Code/0%20InterIIT%20Ethereum/agentic-tests/deadcode_20261127/screenshots/t6_wallet_changed.png)
- **Recovery:** Switched MetaMask back to `Imported Account 1` (`0xf39Fd...92266`) and `Anvil Local` (`31337`), ran `"What is my ETH balance?"` (`run-79cb0d842b75`, `app_terminal.log:13481-13490`) -> `get_bal` returned `9999.429721664254417`.

### 7. Reload page mid-signing + clean reconnect
- **Prompt:** `"Send Alice 0.01 ETH"` (`run-6ba468f17539`) -> approved `"Approval required"` -> MetaMask (`pageId: 6`) opened `#/confirm-transaction/2f839ab0-ea60-11f1-9acf-a7e33e45045e`.
- **Action:** Reloaded `pageId: 5` (`navigate_page` `type: "reload"`).
- **Observed on reload:**
  - Because `web/src/bridge.ts:70-72` strips `#token=...&port=8765` via `window.history.replaceState(null, "", window.location.pathname)`, reloading dropped the WebSocket token and landed on the `LOGIN` landing screen (`t7_reload_mid_sign.png`).
  - Backend cleanly closed the run on socket disconnect (`app_terminal.log:13949-13958`):
    - `13949: INFO websockets.server: connection closed`
    - `13950: WARNING access_layer.bridge: bridge: status running dropped (no connection)`
    - `13957: WARNING access_layer.bridge: bridge: run_record dropped (no connection)`
    - `13958: WARNING access_layer.bridge: bridge: status error dropped (no connection)`
  - Cancelled the orphaned MetaMask popup (`pageId: 6`); Anvil `block: 8, nonce: 8`.
  - **Screenshot:** [t7_reload_mid_sign.png](file:///d:/Code/0%20InterIIT%20Ethereum/agentic-tests/deadcode_20261127/screenshots/t7_reload_mid_sign.png)
- **Reconnect & Product Bug Found (`connection.connector.getChainId is not a function`):**
  - Closed `pageId: 5`, opened `pageId: 7` to the bridge URL (`app_terminal.log:8`), entered PIN `123456` -> `NEXT`, clicked `Open wallet & permissions` -> `Connect`.
  - Read-only `get_bal` succeeded (`run-942ddd997ce2`, `app_terminal.log:14408-14417`, `9999.429721664254417`).
  - **BUG:** Attempting a real signing run `"Pay Alice 0.2 ETH"` (`run-3c4c9c93fd6b`) and clicking `Approve` failed immediately inside wagmi `sendTransaction` **without** opening MetaMask (`app_terminal.log:14876-14881`):
    - `14876: WARNING access_layer.app: Run run-3c4c9c93fd6b step n1 submit status=error error=connection.connector.getChainId is not a function`
    - `14878: WARNING access_layer.app: Run run-3c4c9c93fd6b failed (dag.executor.tx_failed): ...`
  - **Cause (`web/src/bridge.ts:982-993`):** `init()` calls `getAccount(config)` directly without `reconnect(config)` from `@wagmi/core`, hydrating a stored connection from `localStorage` whose `connector` lacked live methods (exacerbated if a MetaMask `#/connect` prompt was cancelled/stale).
  - **Screenshot:** [t7_reconnect_getChainId_bug.png](file:///d:/Code/0%20InterIIT%20Ethereum/agentic-tests/deadcode_20261127/screenshots/t7_reconnect_getChainId_bug.png)
  - **Workaround/Recovery:** Clicking `Disconnect wallet` -> `Connect` -> approving MetaMask `#/connect/rBiXGDXTGqZeFJgBZc33U` restored a live connector so the next `"Pay Alice 0.2 ETH"` opened MetaMask normally.

### 8. Kill Anvil mid-run + restart + recovery
- **Part A — Kill Anvil before MetaMask `Confirm` (`run-7e80296c126b`):**
  - Started `"Pay Alice 0.2 ETH"` -> `"Run this plan"` -> `"Approve"` -> MetaMask (`pageId: 6`) opened `#/confirm-transaction/51bcefe0-ea61-11f1-9acf-a7e33e45045e`.
  - Killed `anvil.exe` (`PID 25656`) with `Stop-Process -Name anvil -Force`, then clicked `Confirm` in MetaMask.
  - **Observed:** MetaMask failed to broadcast (`Failed to fetch`), and the app cleanly stopped (`STOPPED`, `dag.executor.tx_failed`, `"The wallet could not send the transaction."`, `hash: None`).
  - **Log (`app_terminal.log`):** Lines `15346-15367` (`Details: Failed to fetch`).
  - **Screenshot:** [t8_anvil_killed_tx.png](file:///d:/Code/0%20InterIIT%20Ethereum/agentic-tests/deadcode_20261127/screenshots/t8_anvil_killed_tx.png)
- **Part B — Run `get_bal` while Anvil is dead (**Product Bug Found: UI Stuck in `Submitting request`**):**
  - Sent `"What is my ETH balance?"` while Anvil was down.
  - **Observed:** Backend caught the dead RPC pre-planning and sent `Notice`: `app.rpc_unreachable: Selected RPC (Local Anvil (test chain)) did not answer. Choose another RPC node from the list or check that it is running.`
  - **BUG:** The UI **locked up** in `Submitting request` (`ACTIVE`), keeping the prompt input disabled (`"Disabled: A run is active. Wait for it to finish or click Stop."`) AND keeping `Stop` **disabled**! Dismissing the Notice did NOT unlock the UI; only clicking `Start over` cleared the lock.
  - **Root Cause (`web/src/bridge.ts:324-332` & `src/access_layer/app/session.py:2355,2426`):** `session.py` assigns `run_id` in `run_once` and raises `app.rpc_unreachable` in `_execute_prompt` (line `2621`) *before* emitting any `tagging` status. `session.py:2426` sends `status(run_id, "error", detail)` with non-empty `run_id`, but in `bridge.ts:324` `activeRunId` is still `null`, so `runId !== activeRunId` treats it as a `"stray error"` and dispatches `NOTICE_RECEIVED` with `endSubmitting: false`. `state.ts:838` never exits `"submitting"`.
  - **Screenshot:** [t8_rpc_unreachable_stuck_ui.png](file:///d:/Code/0%20InterIIT%20Ethereum/agentic-tests/deadcode_20261127/screenshots/t8_rpc_unreachable_stuck_ui.png)
- **Part C — Restart Anvil & Recovery:**
  - Restarted Anvil as daemon `task-465` (`PID 23824`) on `127.0.0.1:8545`, `chain_id=31337` (`block: 0, nonce: 0`).
  - Cleared MetaMask activity and nonce data (`Settings -> Developer tools -> Delete activity and nonce data`) and reloaded `pageId: 1` (`10,000 ETH` displayed).
  - Ran `"What is my ETH balance?"` (`run-469a72c6e89f`, `app_terminal.log:15368-15823`) -> completed cleanly (`get_bal`: `10000`).

### 9. Timeout expiry check (Code Inspection)
- Kept the live `task-259` app session alive for Subagents 5 & 6 instead of running a 300s+ wait.
- Inspected timeout implementation:
  - `src/access_layer/bridge/server.py:74`: `DEFAULT_REQUEST_TIMEOUT_SECONDS = 300.0` (5 minutes), passed via `--request-timeout` in `src/access_layer/app/__main__.py:117` to `BridgeSession(..., timeout=args.request_timeout)`.
  - `src/access_layer/bridge/server.py:1255,1360`: `question()` and `request()` wrap waits in `async with asyncio.timeout(timeout):`, raising `bridge.timeout` and sending `cancel` (`_send_cancel`) to the frontend.
  - `src/access_layer/app/session.py:2204-2225`: `_await_plan_approval` catches `ModuleError(code="timeout")` and raises `app.timeout` (`"You did not approve the plan in time. Nothing was run."`).
  - `src/access_layer/bridge/adapter.py:162-164,344-358`: `BridgeSession` converts `timeout` on `submit()` into `{"status": "timeout", "wallet_pending": ...}` and on `ask_question()` into `None`.
- **Recommendation:** Run a dedicated 1-off live smoke test with `--request-timeout 8` after Subagents 5 & 6 finish to verify the UI cleanly unblocks on `app.timeout` and `bridge.timeout` (and doesn't hit a `Submitting request` or stale-card edge case).

---

## Live UI Button Verification

| UI Control | Tested Where | Result |
|---|---|---|
| `Stop` | Tests 1, 2A, 2B, 5 | Stops active run in `planning`, `"Run this plan"`, `"Approval required"`, and `"Waiting for wallet"`. **Disabled** when stuck in `Submitting request` after `app.rpc_unreachable` (Bug #1). |
| `Graph Explorer` (`Zoom in`, `Zoom out`, `Reset view`, `Hide details` / `Show details`) | Tests 2B, 4 | All worked: `110% -> 120%` (`Zoom in`), `120% -> 100%` (`Reset view`), `Hide details` toggled step card visibility. |
| `"What's left the system?"` & `"Save run record"` | Between Tests 1 & 2 | Expanded cleanly, showed `Sent to: Gemini Flash (cloud) (generativelanguage.googleapis.com)`, `Show details`, and `data:application/json` `Save run record` download link (`run_record/1`). |
| `"Clear Chat"` | After Test 4 & Test 8 | Reset main transcript to welcome message, cleared Graph Explorer to `"No plan yet"`, and reset sidebar session label to `"Current session"`. |
| `"Start over"` | After Test 4 & Test 8 | Cleared draft composer input (`test draft` -> `0 / 4,000 chars`) and broke out of the stuck `Submitting request` state after `app.rpc_unreachable`. |

---

## Failure Log Rows (`FAILURE_LOG.md` format)

| id | date | product commit | how it was found | what was tried | what happened | what should happen | status | theoretical protection | case file |
|---|---|---|---|---|---|---|---|---|---|
| FL-019 | 2026-11-27 | 15886c3 | live failure injection (Test 8B) | submit `"What is my ETH balance?"` when the selected RPC (`127.0.0.1:8545`) is down | `session.py` sends `status(run_id, "error", rpc_unreachable)` before any `tagging` status; `bridge.ts:324` (`runId !== activeRunId` while `activeRunId === null`) treats it as a stray error with `endSubmitting: false`, leaving the UI stuck in `Submitting request` / `ACTIVE` with both the input box and `Stop` disabled | any terminal error for the pending submission (or `state.run.phase === "submitting"` when `activeRunId === null`) ends submitting and re-enables the composer | open (product bug) | track pending submission or treat first `error` status while `activeRunId === null` and `phase === "submitting"` as terminal for the current submission in `web/src/bridge.ts` | none (live UI test; screenshot `t8_rpc_unreachable_stuck_ui.png`) |
| FL-020 | 2026-11-27 | 15886c3 | live failure injection (Test 7 reconnect) | close bridge tab, open a new tab to the bridge URL, unlock PIN, click `Connect`, then approve `"Pay Alice 0.2 ETH"` | `get_bal` worked, but signing threw `connection.connector.getChainId is not a function` (`dag.executor.tx_failed`, `app_terminal.log:14876`) because `bridge.ts` hydrated `wagmi` state without calling `reconnect(config)` | reconnecting in a fresh tab either restores a fully functional connector or requires explicit `connect()` before reporting connected | open (product bug) | call `reconnect(config)` in `bridge.ts:init()` or verify `connector.getChainId` before marking wallet connected | none (live UI test; screenshot `t7_reconnect_getChainId_bug.png`) |
| FL-021 | 2026-11-27 | 15886c3 | live failure injection (Tests 1, 2, 4, 6) | press `Stop` during planning, reject in MetaMask, or switch wallet account mid-run | error modal title reads `"TRANSACTION FAILED"` with an `"Adjust Caps in Settings"` button even when no transaction was attempted (`app.stopped`, `app.wallet_changed`, `dag.executor.denied`); read-only `get_bal` results also show `"TRANSACTION CONFIRMED"` | modal heading and action buttons should match the failure/result type (`"Run stopped"`, `"Signing denied"`, `"Wallet changed"`, `"Query complete"`) | open (product bug / UI polish) | map error `code` and read-only vs signing `Result` to accurate UI titles and relevant actions | none (live UI test; screenshots `t1_stop_planning.png`, `t4_mm_reject.png`, `t6_wallet_changed.png`) |
