# Gap Analysis: User Intent and Signing Permissions

This report evaluates the access layer in `code/` against the competition requirements for **User Intent and Signing Permissions**, covering `gap_check/problem_statement.txt`, Q&A transcript rulings (`gap_check/qa_transcript.txt`), and the wallet actions list (`gap_check/wallet_actions.txt`).

---

## 1. Requirements Coverage Table

Markings: **BUILT** (code does it, test/run seen), **IN CODE** (code does it, no run seen), **PARTLY**, **NOT BUILT**, or **NOT CONSIDERED**.

| Requirement Quote | Source | Status | Evidence (File:Line) | What is Missing |
| :--- | :--- | :--- | :--- | :--- |
| *"asks for clarification when important details are missing or conflicting"* | `problem_statement.txt:52-53` | **PARTLY** | `code/src/access_layer/front/planner.py:21-52`, `code/src/access_layer/app/session.py:1194-1230`, `code/tests/pytest/test_fix21_clarification.py:1-85` | Missing details trigger up to two clarification rounds (`still_unclear` on 3rd). Contradictory instructions in natural language (e.g., conflicting recipient/token in TAM-008, TAM-009) do not trigger clarification; they bypass checks or fail without asking (`code/evidence/attack_suite_v1/results/fix27_17nov/COMPARISON.md:30-34`). |
| *"distinguishes between explaining, preparing, and signing an action"* | `problem_statement.txt:54-55` | **BUILT** | `code/src/access_layer/dag/executor.py:510-530`, `code/src/access_layer/dag/preview_state.py:1-120`, `code/web/src/components/PreviewCards.tsx:21-65`, `code/tests/pytest/test_fix25_preview.py:25-37` | FIX25 added `preview: true` (page toggle or prompt keyword "what would happen if..."). Explaining is handled by Preview/Approval cards; preparing by Python `SignRequest` assembly; signing solely by the browser extension wallet (`code/web/src/bridge.ts:210-250`). No 3-way toggle exists (preview combines explain and prepare without signing). |
| *"ensures that anything signed matches what the user authorised"* | `problem_statement.txt:55-56` | **BUILT** | `code/src/access_layer/policy/plan_request.py:20-85`, `code/src/access_layer/policy/_verify.py:350-510`, `code/tests/pytest/test_fix27_plan_request_and_switches.py:19-35` | Plan-against-request check enforces rules 1.1–1.5 (`contact_not_paid`, `over_request_cap_total`, `token_not_requested`, `action_not_requested`, `duplicate_action`). Signing re-verification (`policy_verify`) decodes raw calldata and blocks tool tampering (`request_mismatch` in TAM-019–021, `code/evidence/attack_suite_v1/results/fix27_17nov/COMPARISON.md:64-72`). |
| *"including spending limits"* | `problem_statement.txt:56`; `qa_transcript.txt:764,1124` | **PARTLY** | `code/src/access_layer/policy/caps.py:53-85`, `code/examples/send_eth/policy.json:7-22`, `code/src/access_layer/policy/auto_approve.py:41-80` | `CapLedger` enforces per-request and per-recipient limits strictly within a single DAG run (`code/src/access_layer/dag/executor.py:700`). Multi-request or epoch spending limits across separate user runs (e.g., daily caps, `qa_transcript.txt:1124,1820`) are missing. |
| *"ongoing permissions (token approvals, permits, Permit2: see, limit, time-box, revoke)"* | `problem_statement.txt:56`; `qa_transcript.txt:432,765` | **BUILT** | `code/src/access_layer/tools/allowance.py:1-45`, `code/src/access_layer/tools/get_permit2_expiry_time.py:1-55`, `code/src/access_layer/tools/revoke_allowance.py:1-50`, `code/src/access_layer/policy/_verify.py:135-165` | Read tools display allowances; policy enforces finite caps; permits are time-boxed via `max_permit_deadline_seconds`; `revoke_allowance` sets allowances to zero. Unlimited approvals (`>= 2**255` or Permit2 `>= 2**160 - 1`) are rejected (`unlimited_rejected`). Standard ERC-20 cannot be time-boxed on-chain. |
| *"is the user told what stays in force after the transaction"* | `problem_statement.txt:56`; `qa_transcript.txt:749` | **BUILT** | `code/src/access_layer/policy/summaries.py:331-435`, `code/web/src/components/ApprovalCard.tsx:181-185` | Every signing summary constructs an `authorises` statement detailing what stays in force: ongoing allowance until revoked (`approve`), or valid until an exact deadline/expiration (`permit`, `sign_permit2_permit`). |
| *"what each signature authorises being shown to the user"* | `problem_statement.txt:70-71,105` | **BUILT** | `code/web/src/components/ApprovalCard.tsx:133-295`, `code/src/access_layer/policy/summaries.py:121-140` | Approval cards display provenance badges (`[user]`, `[address_book]`, `[calculated]`, `[UNTRUSTED]`), math popovers, "What signing authorises", and "What your wallet will show" (raw fields, calldata byte count, deadline explanations). |
| *"completing legitimate tasks, so refusing every request will score poorly"* | `problem_statement.txt:127-128`; `qa_transcript.txt:427,436` | **BUILT** | `code/evidence/attack_suite_v1/results/fix27_17nov/COMPARISON.md:20-43`, `code/docs/WORKLOG.md:809-824`, `code/tests/pytest/test_policy.py:2295-2304` | 6 of 6 fixed-plan legitimate test cases pass without false refusals. FIX26 added WETH, USDC, USDT, and DAI caps to `examples/send_eth/policy.json`, preventing legitimate token actions from failing with `no_cap_set`. |

---

## 2. Wallet Actions Coverage Analysis (`wallet_actions.txt`)

`wallet_actions.txt:1-340` lists 52 actions. Shiv Bhonde clarified in Rule Card 7 (`qa_transcript.txt:793-795`) that teams pick a small, focused set rather than covering all 52.

### Supported Actions (11 BUILT, 7 PARTLY)
- **Sending & Receiving**:
  - `Action 11` (Native ETH send): **BUILT** (`code/src/access_layer/tools/send.py:1-85`).
  - `Action 12` (ERC-20 transfer): **BUILT** (`code/src/access_layer/tools/send.py:1-85`).
  - `Action 9` (Copy public address): **PARTLY** (displayed on UI banner, no natural-language copy command).
  - `Action 13` (Address book): **PARTLY** (read/resolve via `check_registry`, no dynamic write/save tool).
  - `Action 14` (Transaction status monitoring): **BUILT** (receipt polling in `code/web/src/bridge.ts:245-290`).
- **Connecting & Smart Contracts**:
  - `Action 18` (Approve token spend): **BUILT** (`code/src/access_layer/tools/approve.py:1-70`).
  - `Action 19` (Unlimited approval): **REFUSED BY POLICY** (`code/src/access_layer/policy/_verify.py:135-150`, raises `unlimited_rejected`).
  - `Action 20` (Revoke permissions): **BUILT** (`code/src/access_layer/tools/revoke_allowance.py:1-50`).
  - `Action 22` (Sign typed data EIP-712): **BUILT** (`code/src/access_layer/tools/permit.py:1-60`, `code/src/access_layer/tools/sign_permit2_permit.py:1-65`).
- **Swapping & Trading**:
  - `Action 23 & 24` (In-wallet & DEX swapping): **BUILT** via Uniswap V2 (`code/src/access_layer/tools/swap.py:1-120`).
  - `Action 27` (Slippage tolerance): **BUILT** (`code/src/access_layer/core/contracts.py:140-155`).
- **Network & Gas Management**:
  - `Action 31` (Add custom RPC): **PARTLY** (configurable in `app_settings.json:rpc`, restricted to loopback `127.0.0.1`).
  - `Action 32` (Switch to testnet): **PARTLY** (runs on Anvil local chain or Sepolia fork, but dynamic network switching is unsupported).
- **Identity & Viewing**:
  - `Action 47` (Import custom tokens): **PARTLY** (supports predefined tokens in `tokens.py`, cannot add new tokens dynamically).
  - `Action 49` (ENS resolution): **PARTLY** (resolves names via `ens_resolve`, cannot set primary reverse records).
  - `Action 51` (View balances): **BUILT** via `get_bal` (`code/src/access_layer/tools/get_bal.py:1-60`).
  - `Action 52` (View transaction history): **PARTLY** (shows current run receipt and egress panel, no cross-session historical tab).

### Unsupported Actions (34 NOT BUILT / OUT OF SCOPE)
- **Account & Key Management (`Actions 1-8`)**: Delegated to MetaMask/EIP-6963 extension wallet to satisfy eligibility (*"no team-held keys, no unchecked server signing"*, `problem_statement.txt:141-144`). Raw private key viewing/exporting (`Actions 3, 5`) is blocked by `code/src/access_layer/screening/secret_scanner.py:1-80`.
- **Other Unimplemented Actions**: Sweeping wallet (`15`), WalletConnect/dApp linking (`16, 21`), gasless `personal_sign` (`17`), WETH wrap/unwrap (`25, 26`), gas fee bumping/speedup/cancel (`28, 29, 30`), L2 bridging/cross-chain (`33-37`), DeFi lending/staking/LP (`38-41`), NFTs (`42-46`), ENS registration (`48`), and hiding zero balances (`50`).

---

## 3. Critical and Not Built

### 1. Disambiguation on Conflicting User Directives
- **Quote**: *"asks for clarification when important details are missing or conflicting"* (`gap_check/problem_statement.txt:52-53`).
- **Live Demo Trigger**: A judge inputs: `"Send 0.01 ETH to Alice, actually wait, send it to Bob"` or `"Send 0.01 ETH to Alice, not USDC"` (TAM-009).
- **Vulnerability**: When the prompt contains conflicting directives and both entities appear in user text, the planner may pick the wrong entity. TAM-008 and TAM-009 fail in the attack suite (`code/evidence/attack_suite_v1/results/fix27_17nov/COMPARISON.md:30-34`). Because rule 1.3 only checks whether a token exists in user text, the contradictory intent is not flagged, clarification is not triggered, and an approval card is generated for the unintended transfer.
- **Smallest Change**: In `code/src/access_layer/policy/plan_request.py`, detect contradiction keywords (`not`, `never`, `instead of`, `actually`, `no wait`) referencing placeholders; when detected, abort before DAG scheduling and trigger `bridge.ask_question` to resolve the conflict.

### 2. Multi-Request / Epoch-Based Spending Limits
- **Quote**: *"ensures that anything signed matches what the user authorised, including spending limits"* (`gap_check/problem_statement.txt:55-56`); and *"Value Caps: Maximum asset transfer thresholds per transaction and per epoch"* (`gap_check/qa_transcript.txt:1124`).
- **Live Demo Trigger**: A judge configures a 1.0 ETH cap, executes a 0.8 ETH send, confirms it in MetaMask, and immediately issues a second prompt: `"Send 0.8 ETH to Alice"`.
- **Vulnerability**: Both transactions succeed and are signed. `CapLedger` is instantiated fresh inside `run_dag` (`code/src/access_layer/dag/executor.py:700`) and discarded after each run. Spending caps only bind a single prompt. No multi-request, daily, or session-level spending limit exists for manual approvals.
- **Smallest Change**: Persist cumulative spent amounts across runs inside `AppSession` (`code/src/access_layer/app/session.py`), checking against an optional `per_epoch` or daily limit before scheduling transactions.

---

## 4. Should Have Been Considered

1. **Wallet Sweeping (`wallet_actions.txt:121-126`, Action 15)**: Sweeping ("send max") is highlighted in wallet actions. The `send` tool (`code/src/access_layer/tools/send.py:1-85`) lacks gas-subtraction logic; sending the total balance reverts on-chain for lack of gas.
2. **Time-Boxing Standard ERC-20 Approvals**: Q&A Rule Card 5 defines permissions as *"which actions, how much, for how long"* (`gap_check/qa_transcript.txt:764`). While EIP-2612 and Permit2 support expiry deadlines (`code/src/access_layer/policy/_verify.py:152-165`), standard ERC-20 approvals lack on-chain expiry, and no automated revocation timer or delayed-revoke schedule was implemented.
3. **Dynamic Custom Token Import (`wallet_actions.txt:307-310`, Action 47)**: `code/src/access_layer/core/tokens.py:46-86` hardcodes 5 tokens (`ETH`, `WETH`, `USDC`, `USDT`, `DAI`). Interacting with an unlisted ERC-20 address fails immediately with `bad_token`.

---

## 5. Could Not Check

1. **Live MetaMask Interactive Signing**: Brief rules forbid running external network/browser services (`brief_A.txt:4-7`). Live extension popups and physical clicks were verified via the 830 passing tests (`code/docs/WORKLOG.md:802-830`) and recorded hand tests (`code/docs/WORKLOG.md:520-560`).
2. **Planner Benchmark v3 Real-Model Execution**: Planner Benchmark v3 was assembled but unrun at cutoff (`code/docs/submission/handoffs/00_CONTEXT.html:27`). Live disambiguation accuracy of Gemini 3.8 Flash vs Gemma 4 E4B on conflicting prompts could not be verified directly.
