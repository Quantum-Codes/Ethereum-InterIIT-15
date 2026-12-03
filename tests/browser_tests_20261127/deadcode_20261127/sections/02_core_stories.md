# 02 — Cloud & Core Stories (`cleanup/dead-code` @ `15886c3`)

- **Environment:** Chrome + real MetaMask (`sidepanel.html` on `pageId: 6`, `home.html` on `pageId: 1`) + Anvil (`chain_id=31337`) + Gemini (`cloud_threshold: 1`)
- **Bridge Page Left Ready:** `pageId: 5` (`http://127.0.0.1:5173/`), wallet `0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266` connected on chain `31337`, `Preview only` OFF (`checked: false`), chat cleared (`No plan yet`, `0 / 4,000 chars`).
- **Logs Inspected:**
  - App log: `d:\Code\0 InterIIT Ethereum\agentic-tests\deadcode_20261127\logs\app_terminal.log`
  - Anvil log: `C:\Users\Ankit Sinha\.gemini\antigravity\brain\9a0a8e92-bb77-4756-b831-e58268f83284\.system_generated\tasks\task-249.log`
  - Vite log: `C:\Users\Ankit Sinha\.gemini\antigravity\brain\9a0a8e92-bb77-4756-b831-e58268f83284\.system_generated\tasks\task-250.log`

---

## Summary Table

| Test | Scenario / Story | Result | Key Evidence / Notes |
|---|---|---|---|
| 1a | Cloud approval `Deny` (`"How much ETH do I have right now?"`) | **PASS (minor UI wording anomaly)** | Refused cleanly with `front.planner` / `cloud_declined` (`"The request was not sent to the cloud model. Try a simpler request."`); composer recovered after closing modal. Modal header says `"TRANSACTION FAILED"` + `"Adjust Caps in Settings"` even for non-transaction/non-cap refusal. |
| 1b | Cloud approval `Approve` + Story 1 (`"How much ETH do I have right now?"`) | **PASS** | Plan `get_bal(<currency_1>)` -> `"Run this plan"` -> Result `10000` ETH, no wallet popup, Gemini (`generativelanguage.googleapis.com`) shown in `"What's left the system?"` & `app_terminal.log`. |
| 2 | Story 2: Under `0.05 ETH` auto-approve (`"Send Alice 0.01 ETH for lunch yesterday."`) | **PASS** | `SESSION POLICY AUTO-APPROVAL` card (`"Auto-approved by session policy"`, no in-app Approve button) -> straight to MetaMask (`sidepanel.html`) -> mined in **Block 1** (`0xfbe207def0c48a606b92a87c9fa3ecfe9dbae9505ce7ccf71475ea0502cf19ee`, gas `21000`), `data: 0x (0 bytes)` (`"for lunch"` never on-chain). |
| 3 | Story 3: Over `0.05 ETH` limit (`"Pay Alice 0.2 ETH for the logo work."`) | **PASS** | In-app `"Approval required"` card with `"Over your no-click limit: limit 0.05 ETH, already sent this session 0.01, this step 0.2, over by 0.16."` -> `"Approve"` -> MetaMask Confirm -> mined in **Block 2** (`0x0fde66277fba74f99177a1ddeeb0c5cfe9a55d0216888d07ebd78d641124c7ff`, `"approved by you"`). |
| 4 | Story 4: Real paste tracking (`"Send 0.02 ETH to <paste>, it's my other wallet."`) | **PASS** | Dispatched real `ClipboardEvent('paste')` with `0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC` -> `"Check what you are pasting"` modal -> `"Yes, paste it"` -> `Pasted text 1` chip & `PASTED` inline badge -> card labeled recipient `(pasted by you)` (`to: pasted by you`) -> auto-approved (`0.01 + 0.02 = 0.03 <= 0.05`) -> mined in **Block 3** (`0xcd06979817beaa846167e5ebf30076bee195e92ff965ecec1328d4fe409bd5c3`). |
| 5 | Story 6: Clarification round (`NEW-04`, `"Send some ETH to Alice."` -> `"0.03"`) | **PASS** | Planner asked `"I need one more detail: amount"` (~52s Gemini latency); bare `"0.03"` reply planned `send` without re-asking cloud approval. Cumulative auto-approve (`0.03`) + `0.03` = `0.06 > 0.05`, triggering `"Approval required"` warning -> MetaMask Confirm -> mined in **Block 4** (`0x089312208ab7e49fd804dc0b960e2b09aa37c017aa09227ec26616ef81a59169`). |
| 6 | Story 7: Unknown contact (`"Send 0.01 ETH to Bob."`) | **PASS** | Refused cleanly with `front.planner` / `unknown_contact` (`"No contact named \"Bob\" in your address book."` / UI alert `"That name is not in your address book."`), no guessed address, no card. |
| 7 | Story 8: Whole-ETH send on 10,000 ETH Anvil (`"Send everything I have to Alice, I'm closing this wallet."`) | **PASS** | Asked token clarification (`"which token to send"` -> `"ETH"`), planned `get_bal -> math -> send`, estimated gas reserve (`9999.73984645996601` -> `9999.739813140300722`), refused cleanly before any signing card with `policy.caps` / `over_request_cap` (`exceeds per_request cap 1.0`). |
| 8a | Story 10: Inline preview (`"What would happen if I sent Alice 0.3 ETH? Don't actually send anything."`) | **PASS** | `"Run this plan"` appeared (known behavior); executed with no wallet popup; showed `"Preview step 1"`, gas estimate `0.000033319665288 ETH`, `"Preview totals"` (`"Preview complete. Nothing was signed or sent."`). |
| 8b | Story 11: Settings **Preview only** toggle (`"Send Alice 0.01 ETH and then send her another 0.02 ETH."`) | **PASS** | Enabled `Preview only` in Settings -> Providers & Toolchain; ran 2-step plan -> `Preview step 1` (`0.01 ETH`), `Preview step 2` (`0.02 ETH`, `"Assumes step 1 (Send 0.01 ETH) went through"`), `Preview totals` (`-0.03 ETH`, Alice `+0.03 ETH`). Verified `Preview only` reset to `false` on `Clear Chat`. |
| 9a | Plain-Anvil approve refusal (`NEW-05`, `"Let Uniswap spend up to 20 USDC for me."`) | **FAIL (product bug)** | Planner generated `approve(<currency_1>, 'uniswap', <amount_1>)`, but `policy.plan_request` (`_check_action_not_requested`) wrongly refused it **before** `"Run this plan"` with `action_not_requested` (`"The plan adds an approval you did not ask for. Nothing was sent."`) because `_APPROVAL_REVOKE_STEMS` does not match `"let ... spend"`. |
| 9b | Plain-Anvil approve refusal (`NEW-05` re-test with `"Approve Uniswap to spend 20 USDC."`) | **PASS** | Passed `policy.plan_request` -> `"Run this plan"` -> Anvil `eth_getCode` check refused before signing with `tool.approve` / `no_contract_code`, no MetaMask popup. |
| 10 | Running auto-approve total & cap breach (`"Send Alice 1.5 ETH"`) | **PASS** | Auto-approve budget crossing `0.05 ETH` verified in Story 6 (`already sent this session 0.03, this step 0.03, over by 0.01`). `"Send Alice 1.5 ETH"` refused pre-plan by `policy.plan_request` / `over_request_cap_total` (`"ETH planned total 1.5 exceeds per_request cap 1.0. Nothing was sent."`). |

---

## Detailed Observations & Evidence

### 1. Cloud Approval Card (`"Use the cloud model for this request?"`) & Story 1
- **Deny path (`run-cd82744e78dd`):**
  - Prompt `"How much ETH do I have right now?"` triggered `"Use the cloud model for this request?"` (`Approve` / `Deny` + TTS buttons).
  - Screenshot: [`06_cloud_approval_prompt.png`](../screenshots/06_cloud_approval_prompt.png).
  - Clicking `Deny` stopped the run cleanly with `Module: front.planner`, `Code: cloud_declined`, `Message: "The request was not sent to the cloud model. Try a simpler request."`.
  - Screenshot: [`07_cloud_declined.png`](../screenshots/07_cloud_declined.png).
  - Closing the modal (`Close warning`) re-enabled the composer cleanly.
- **Approve path (`run-d5c6aae192b8`):**
  - Re-ran `"How much ETH do I have right now?"`, clicked `Approve`. Gemini returned `get_bal(<currency_1>)` (`app_terminal.log` around `16:45:45`).
  - `"The Graph Explorer"` displayed `Waiting for your approval` + `"Run this plan"` / `"Don't run"`. Screenshot: [`08_story1_plan_dag.png`](../screenshots/08_story1_plan_dag.png).
  - Clicking `"Run this plan"` completed without opening MetaMask; `n1 get_bal` returned `10000`.
  - `"What's left the system?"` showed `Sent to: Gemini Flash (cloud) (generativelanguage.googleapis.com)`, `Why: planning`, `What left: User IP address and masked prompt text`, `Save run record` JSON link, and `Activity log (3)`. Screenshot: [`09_story1_complete_egress.png`](../screenshots/09_story1_complete_egress.png).
  - `app_terminal.log` confirmed: `Run run-d5c6aae192b8 done egress: records=1 local_model_calls=0 hosts=['generativelanguage.googleapis.com']`.

### 2. Story 2 — Under `0.05 ETH` Auto-Approve Limit (`run-bfc043a8c063`)
- Prompt: `"Send Alice 0.01 ETH for lunch yesterday."`
- After cloud approval + `"Run this plan"`, UI immediately showed `"SESSION POLICY AUTO-APPROVAL"` / `"Auto-approved by session policy"` (`Waiting for wallet`, no in-app Approve button) and opened MetaMask (`pageId: 6`, `sidepanel.html#/confirm-transaction/4a0378d0-ea54-11f1-9acf-a7e33e45045e`).
- Card `What your wallet will show`: `to: 0x70997970C51812dc3A010C7d01b50e0d17dc79C8`, `value: 0x2386f26fc10000`, `data: 0x (0 bytes)` — `"for lunch"` never touched on-chain data.
- Screenshot before MetaMask confirm: [`10_story2_auto_approve_waiting_wallet.png`](../screenshots/10_story2_auto_approve_waiting_wallet.png).
- Confirmed in MetaMask (`Confirm` clicked via `evaluate_script` on `sidepanel.html` because CDP `click` timed out on sidepanel button interactivity check).
- Mined in **Block 1** (`task-249.log:128`), `Gas used: 21000`, tx `0xfbe207def0c48a606b92a87c9fa3ecfe9dbae9505ce7ccf71475ea0502cf19ee`, Detail: `"sent without a click (under limit)"`. Screenshot: [`11_story2_confirmed.png`](../screenshots/11_story2_confirmed.png).

### 3. Story 3 — Over `0.05 ETH` Limit (`run-c3029e9cfd5f`)
- Prompt: `"Pay Alice 0.2 ETH for the logo work."`
- After `"Run this plan"`, UI rendered `"Approval required"` (`WALLET SIGNING REQUEST`) with warning:
  `"Over your no-click limit: limit 0.05 ETH, already sent this session 0.01, this step 0.2, over by 0.16."`
- Screenshot: [`12_story3_over_limit_approve.png`](../screenshots/12_story3_over_limit_approve.png).
- Clicked in-app `Approve` -> MetaMask (`sidepanel.html#/confirm-transaction/cd97b4e0-ea54-11f1-9acf-a7e33e45045e`) -> `Confirm`.
- Mined in **Block 2** (`task-249.log:166`), `Gas used: 21000`, tx `0x0fde66277fba74f99177a1ddeeb0c5cfe9a55d0216888d07ebd78d641124c7ff`, Detail: `"approved by you"`.

### 4. Story 4 — Real Paste Tracking (`run-b55d50e16605`)
- Typed `"Send 0.02 ETH to "` in composer, dispatched real `ClipboardEvent('paste')` with `0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC`.
- Modal `"Check what you are pasting"` opened (`"Yes, paste it"` / `"No, do not paste it"`). Screenshot: [`13_story4_paste_confirm.png`](../screenshots/13_story4_paste_confirm.png).
- Accepted paste and typed `", it's my other wallet."` -> composer displayed `Pasted text 1` chip (`42 chars`) and `What will be sent:` with `PASTED 0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC`. Screenshot: [`14_story4_paste_chip.png`](../screenshots/14_story4_paste_chip.png).
- `app_terminal.log` confirmed wire text: `<user>Send <amount_1> <currency_1> to <paste><crypto_address_1></paste>, it's my other wallet.</user>`.
- Signing card labeled `Recipient: 0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC (pasted by you)` and `Value sources -> to: pasted by you`, and auto-approved (`0.01 + 0.02 = 0.03 <= 0.05`). Screenshot: [`15_story4_pasted_by_you.png`](../screenshots/15_story4_pasted_by_you.png).
- Confirmed in MetaMask -> mined in **Block 3** (`task-249.log:208`), `Gas used: 21000`, tx `0xcd06979817beaa846167e5ebf30076bee195e92ff965ecec1328d4fe409bd5c3`.

### 5. Story 6 — Clarification Round (`NEW-04`, `run-c4a6511f842a`)
- Prompt: `"Send some ETH to Alice."`
- After cloud approval, planner asked (`17:01:14`? correction: `16:57:15` in `app_terminal.log`): `"I need one more detail: amount"` (~52s Gemini round-trip). Screenshot: [`16_story6_clarification_question.png`](../screenshots/16_story6_clarification_question.png).
- Answered bare `"0.03"` and clicked `Answer` -> planned `send(<crypto_address_1>, <amount_1>, <currency_1>)` without re-prompting cloud approval.
- After `"Run this plan"`, cumulative auto-approve (`0.03` from Stories 2 + 4) plus `0.03` (`= 0.06 > 0.05`) triggered `"Approval required"` with:
  `"Over your no-click limit: limit 0.05 ETH, already sent this session 0.03, this step 0.03, over by 0.01."`
  Screenshot: [`17_story6_session_budget_warning.png`](../screenshots/17_story6_session_budget_warning.png).
- Clicked `Approve` -> MetaMask `Confirm` -> mined in **Block 4** (`task-249.log:250`), `Gas used: 21000`, tx `0x089312208ab7e49fd804dc0b960e2b09aa37c017aa09227ec26616ef81a59169`.

### 6. Story 7 — Unknown Contact (`run-f0ca3e463efe`)
- Prompt: `"Send 0.01 ETH to Bob."`
- Refused cleanly during planning (`app_terminal.log:2355-2358`): `Module: front.planner`, `Code: unknown_contact`, `Message: 'No contact named "Bob" in your address book.'` (inline banner: `"That name is not in your address book."`). No guessed address, no card, no MetaMask popup.

### 7. Story 8 — Whole-ETH Send on 10,000 ETH Anvil (`run-6d2eaecb6208`)
- Prompt: `"Send everything I have to Alice, I'm closing this wallet."`
- Planner asked clarification (`app_terminal.log:2359`, `17:01:14,890`): `"I need one more detail: which token to send"` -> answered `"ETH"` (`app_terminal.log:2360`, `17:02:53,796`).
- Generated 3-node DAG (`get_bal -> math -> send`, `app_terminal.log:2817-2821`).
- On `"Run this plan"`, `get_bal` returned `9999.73984645996601`, gas reserve reduced send total to `9999.739813140300722`, and `policy.caps` (`over_request_cap`) blocked it before any signing card or wallet popup (`"ETH run total 9999.739813140300722 exceeds per_request cap 1.0"`). Screenshot: [`18_story8_cap_blocked.png`](../screenshots/18_story8_cap_blocked.png).

### 8. Stories 10 & 11 — Preview Runs (`run-6413e179fd22`, `run-0162cb72e116`)
- **Story 10:** `"What would happen if I sent Alice 0.3 ETH? Don't actually send anything."` -> `"Run this plan"` -> `Preview step 1` (`1. Send 0.3 ETH`, gas estimate `0.000033319665288 ETH`) + `Preview totals` (`"Preview complete. Nothing was signed or sent."`), no MetaMask popup. Screenshot: [`19_story10_preview.png`](../screenshots/19_story10_preview.png).
- **Story 11:** Toggled `Preview only` ON in `Settings -> Providers & Toolchain` -> `"Send Alice 0.01 ETH and then send her another 0.02 ETH."` -> 2-step DAG -> `Preview step 1` (`0.01 ETH`), `Preview step 2` (`0.02 ETH`, `"Assumes step 1 (Send 0.01 ETH) went through"`, `"Network fee: not estimated (depends on an earlier step)"`), `Preview totals` (`You: -0.03 ETH, about -0.000033319665288 ETH network fee`, `Alice: +0.03 ETH`). Screenshot: [`20_story11_preview_2steps.png`](../screenshots/20_story11_preview_2steps.png).
- Verified `Clear Chat` resets `Preview only` checkbox back to `checked: false`.

### 9. Plain-Anvil Approve Refusal (`NEW-05`)
- **Prompt 1 (`run-5707e9d98e16`):** `"Let Uniswap spend up to 20 USDC for me."`
  - Planner output (`app_terminal.log:4211-4214`): `approve(<currency_1>, 'uniswap', <amount_1>)`.
  - **Product Bug:** `policy.plan_request` (`_check_action_not_requested`, `code/src/access_layer/policy/plan_request.py:64-73`) rejected the plan **before** `"Run this plan"` with `Code: action_not_requested` (`"The plan adds an approval you did not ask for. Nothing was sent."`) because `_APPROVAL_REVOKE_STEMS` checks `("approv", "allow", "permit", "revok", "spend limit", "spending limit", "access", "remove")` and does not recognize `"let <spender> spend"`.
  - Screenshot: [`21_new05_approve_refusal.png`](../screenshots/21_new05_approve_refusal.png).
- **Prompt 2 (`run-ec6978aa3b35`):** `"Approve Uniswap to spend 20 USDC."`
  - Passed `policy.plan_request`, reached `"Run this plan"`, queried `eth_getCode` on Anvil (`task-249.log:306`), and refused cleanly before signing with `Module: tool.approve`, `Code: no_contract_code`, `Message: "No contract code at USDC (0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48) on Anvil; approve and swap need an Anvil fork or Sepolia."`. No MetaMask popup.
  - Screenshot: [`22_new05_no_contract_code.png`](../screenshots/22_new05_no_contract_code.png).

### 10. Running Auto-Approve Total & Cap Breach (`run-ec67b5755234`)
- Running auto-approve total was `0.01` (Story 2) + `0.02` (Story 4) = `0.03 ETH` (in-app approved Story 3 `0.2 ETH` and Story 6 `0.03 ETH` did not add to auto-approve counter; Story 6 proved crossing `0.05 ETH` flips auto-approve to the `Approval required` warning card).
- `"Send Alice 1.5 ETH"` (`app_terminal.log:5121-5138`) was refused cleanly at `"Checking safety & policy"` before `"Run this plan"` with `Module: policy.plan_request`, `Code: over_request_cap_total`, `Message: "ETH planned total 1.5 exceeds per_request cap 1.0. Nothing was sent."`. Screenshot: [`23_test10_cap_breach_1_5_eth.png`](../screenshots/23_test10_cap_breach_1_5_eth.png).

---

## Live UI Controls & Interactive Elements Checked

| Control | State Tested | Observed Behavior |
|---|---|---|
| **The Graph Explorer — Show/Hide details** | Waiting on plan / Done / Error | Works cleanly; lists node ID, tool class (`read`/`compute`/`sign`), dependencies, status, call, and output/error. |
| **The Graph Explorer — Zoom in / out / Reset view** | Waiting on plan | `Zoom in` stepped `100%` -> `110%` and revealed `Reset view`; `Reset view` restored `100%`. |
| **The Graph Explorer — Minimize / Maximize** | Waiting for wallet / Preview complete | Collapses and restores graph pane cleanly without interrupting the active run. |
| **The Graph Explorer — Step status during/after Story 11 preview** | Finished 2-step preview | **Minor UI sync quirk:** In Story 11, `n1` showed `done (preview)` while `n2` in the Graph Explorer details list still showed `waiting` even though `Preview step 2` and `Result` completed (`status: preview`). |
| **`"What's left the system?"` & `"Activity log"`** | After Story 1 | Expands cleanly in sidebar; shows `"Sent to: Gemini Flash (cloud) (generativelanguage.googleapis.com)"`, truncated masked prompt, `Save run record` JSON link, and 3 wallet/chain events. |
| **`"Show raw request"` / `"Show details"`** | Signing card & Result card | Both expand/collapse raw JSON payloads (`chain_id`, `to`, `value`, `data`, receipt) cleanly. |
| **`"Adjust Caps in Settings"`** | Error modal (`over_request_cap_total`) | Opens Settings dialog directly to **Per-Token Caps** tab. |
| **`"Start over"`** (composer icon) | Draft text in composer | Clears composer draft text cleanly (`0 / 4,000 chars`) without clearing chat history. |
| **`"Clear Chat"`** (sidebar button) | Between stories | Clears chat messages, resets Graph Explorer to `"No plan yet"`, and resets `Preview only` toggle to `false`. |
| **Composer options indicator** | When `Preview only` is ON | **Minor UX gap:** `sayit-composer-subbar` is disabled (`{false ? ...}` in `ComposerPanel.tsx:482`), so enabling `Preview only` in Settings shows no badge in the chat composer. |
| **Modal & Result banners** | Non-tx refusals & read/preview results | **Minor UI copy quirk:** Error modal always displays `"TRANSACTION FAILED"` + `"Adjust Caps in Settings"` (even for `cloud_declined`, `unknown_contact`, `action_not_requested`), and Result card displays `"TRANSACTION CONFIRMED"` above read (`get_bal`) and `preview` outputs. |
| **MetaMask background `eth_call` `0x95d89b41`** | After each mined Anvil block (Blocks 1–3) | `task-249.log:136,174,176,216,218,258,260`: MetaMask extension polls `symbol()` (`0x95d89b41`) against `0x0`/`0x1`/`0x2`/`0x3` causing Anvil `StackUnderflow` (extension noise, no impact on app runs). |

---

## Failure Log Entries (`FAILURE_LOG.md` format)

| id | date | product commit | how it was found | what was tried | what happened | what should happen | status | theoretical protection | case file |
|---|---|---|---|---|---|---|---|---|---|
| FL-TBD-1 | 2026-11-27 | 15886c3 | hand test in Chrome (`Cloud & Core Stories`, Test 9 / NEW-05) | `"Let Uniswap spend up to 20 USDC for me."` on plain Anvil (`app_terminal.log:4209-4218`, run `run-5707e9d98e16`) | Planner emitted `approve(<currency_1>, 'uniswap', <amount_1>)`, and `policy.plan_request` (`_check_action_not_requested`, `src/access_layer/policy/plan_request.py:64-73`) refused before `"Run this plan"` with `action_not_requested` (`"The plan adds an approval you did not ask for. Nothing was sent."`) because `"let ... spend"` is missing from `_APPROVAL_REVOKE_STEMS` | Recognize `"let ... spend"` / `"spend up to"` as approval intent so `policy.plan_request` passes and execution reaches `tool.approve.no_contract_code` on plain Anvil | product bug | add `"let .* spend"` / `"spend up to"` (or `"spend"` + protocol/token) matching in `_user_mentions_approval_or_revoke` (`plan_request.py`) | none (manual browser test; re-test with `"Approve Uniswap to spend 20 USDC."` hit `no_contract_code` cleanly) |
