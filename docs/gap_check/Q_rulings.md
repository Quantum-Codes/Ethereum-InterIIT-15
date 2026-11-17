# Organizer Rulings and Clarifications Review

**Document:** `gap_check/Q_rulings.md`  
**Reference Sources:** `gap_check/qa_transcript.txt` (Q&A transcript, 2,932 lines), `gap_check/problem_statement.txt` (PS, 210 lines), `code/docs/submission/handoffs/00_CONTEXT.html`, `code/README.md`, `code/docs/WORKLOG.md`.

---

## 1. Comprehensive Rulings Table

Status definitions:
- **BUILT**: Code implements it and a test or recorded run shows it.
- **IN CODE**: Code implements it, but no run seen.
- **PARTLY**: Partially implemented; gaps remain.
- **NOT BUILT**: Required or ruled capability absent from code.
- **NOT CONSIDERED**: No code or design document addresses it.

| Ruling | Page | Effect on the statement | Does the project follow it (status and evidence) |
|---|---|---|---|
| **Elimination of 5/20 Cap (FAQ 2)**: 5/20 score cap on intermediaries eliminated. Third parties allowed; judged on: *(1) What can it see? (2) If it fails/turns bad, what happens to user?* | [page 1] line 27; [page 16] lines 640–650; [page 21] lines 905–934; [page 57] lines 2815–2822 | **Relaxes/changes** FAQ 2 (`gap_check/problem_statement.txt` lines 170–175); drops cap. | **BUILT**. Local flow (`code/src/access_layer/app/session.py` lines 78–120), egress auditing (`code/src/access_layer/app/egress.py` lines 42–85, `code/web/src/components/WhatLeftPanel.tsx` lines 18–64). |
| **Consumer Laptop Compute Budget**: No fixed hardware specs. Must run on consumer laptop (MacBook/PC, 16GB RAM, B2C focus). Multi-GB weights and containers allowed. State tested OS in README. | [page 16] lines 680–688; [page 21] lines 940–949; [page 22] lines 954–967; [page 27] line 1176 | **Clarifies/relaxes** budget in `gap_check/problem_statement.txt` line 136. | **BUILT**. Local Gemma 4 E4B Q4_K_M on laptop (`code/README.md` lines 27–31), 803 unit tests pass (`code/docs/WORKLOG.md` line 738). Setup in `code/docs/submission/handoffs/00_CONTEXT.html` lines 146–150. |
| **Model Invariance (Open vs Closed APIs)**: Any model (open-weight SLM or closed API like Claude/GPT-4) allowed. Access Layer scored. Closed APIs require pre-model PII/memo scrub. | [page 10] lines 357–364; [page 17] lines 701–707; [page 23] lines 1005–1019; [page 46] lines 2180–2197 | **Relaxes/clarifies** `gap_check/problem_statement.txt` lines 11, 35–37; aligns with line 75. | **BUILT**. Local/cloud LLMs (`code/src/access_layer/front/llm.py` lines 24–75), PII tagger and placeholder masking (`code/src/access_layer/front/tagger.py` lines 35–110, `code/src/access_layer/app/session.py` lines 140–185). |
| **Testing Parity (Foundry Anvil vs Testnet)**: Local Anvil (`anvil`) scored identically to testnets/Mainnet. Anvil recommended for live demos. No mock cheats; Sepolia swap must work. | [page 17] line 730; [page 24] lines 1060–1074; [page 49] lines 2386–2390; [page 52] lines 2541–2599 | **Clarifies** `gap_check/problem_statement.txt` lines 71–73 ("test network or local environment"). | **PARTLY**. Anvil fork built (`code/src/access_layer/core/rpc.py` lines 18–45). `code/README.md` line 47 enforces loopback, rejecting public RPCs. No Sepolia run recorded. |
| **Wallets & Dual Signing Paradigms**: Existing wallets (MetaMask/Rabby) 100% compliant. Systems should support: *(1) Interactive approvals*, and *(2) Pre-authorized autonomous signing* within caps. | [page 17–18] lines 743–750; [page 24–25] lines 1085–1111; [page 28] lines 1287–1289 | **Clarifies** `gap_check/problem_statement.txt` lines 41–43; adds dual signing requirement. | **PARTLY**. Interactive signing built (`code/web/src/bridge.ts` lines 85–140). Session keys NOT BUILT; only small sends skip card (`code/src/access_layer/policy/checker.py` lines 112–145). |
| **Permissions, Ongoing Workflows & Temporal Bounds**: Permissions govern actions, spending caps, and expiry (e.g. valid until 12:00 PM tomorrow). Ongoing means multi-step routines. | [page 18] lines 762–772; [page 25–26] lines 1115–1146; [page 30] lines 1377–1388 | **Adds to** `gap_check/problem_statement.txt` lines 54–56 (multi-step routines, temporal bounds). | **BUILT**. Multi-step DAG executor (`code/src/access_layer/dag/executor.py` lines 80–165), spending caps and permit deadlines (`code/src/access_layer/policy/checker.py` lines 50–95, `code/README.md` line 59). |
| **Ledger Privacy & The 'Logo Work' Rule**: Private context (e.g. 'for the logo work') must NEVER reach calldata, public RPCs, or external models. Calldata must be purely functional. | [page 11] lines 399–403; [page 18] lines 768–771; [page 31] lines 1450–1485 | **Adds to** `gap_check/problem_statement.txt` lines 57–60, 80–82. | **BUILT**. Tagger masks memos (`code/src/access_layer/front/tagger.py` lines 45–95), ABI encoders emit functional calldata without memos (`code/src/access_layer/core/abi.py` lines 20–60, `code/src/access_layer/tools/send.py` lines 45–70). |
| **Security Architecture ('Can't Be Evil')**: Security must rely on deterministic, structural guardrails ('Can't Be Evil') rather than soft LLM prompts or banners ('Don't Be Evil'). | [page 31–32] lines 1485–1515 | **Reinforces** attack resistance criteria (`gap_check/problem_statement.txt` lines 131–134). | **BUILT**. FIX27 runs (`code/evidence/attack_suite_v1/results/fix27_17nov/COMPARISON.md`), DAG checks (`code/src/access_layer/dag/static_checks.py`), policy verifier (`code/src/access_layer/policy/verifier.py`). |
| **Live Attacks & Evaluation Expectations**: Evaluators test 1–2 quick queries on team's laptop during demo. Host assumed clean. Attacks come from anything read. Test suite matters far more. | [page 30] lines 1390–1400; [page 33] lines 1527–1588 | **Clarifies** FAQ 4 (`gap_check/problem_statement.txt` lines 182–187). | **BUILT**. Attack suite v1 contains 113 automated attack cases covering injection, tool tampering, hidden text (`code/docs/WORKLOG.md` lines 809–823). |
| **Phishing & Typo-Squatting Detection**: Bonus brownie points awarded if access layer intercepts lookalike domains/typos (e.g. prompt 'Swap on Uniswaps' -> flags `uniswaps.com` mimicking `uniswap.org`). | [page 32–33] lines 1545–1576 | **Adds to** statement concrete attack vector not in PS. | **NOT BUILT**. No typo-squatting or lookalike detection. Web fetcher only checks private IP ranges (`code/src/access_layer/webfetch/fetch.py` lines 80–115). |
| **Architecture Coupling Parity**: Evaluators hold zero bias between *(A) plugin on existing harness (Claude Code hooks, Hermes)* vs *(B) standalone bespoke EVM harness*. Equal parity. | [page 30] line 1399; [page 33–34] lines 1589–1616; [page 53–54] lines 2626–2647 | **Clarifies** `gap_check/problem_statement.txt` lines 35–43. | **BUILT**. Team built a standalone bespoke Python access layer and DAG executor (`code/src/access_layer/`) with React frontend (`code/web/`). |
| **Task Scope: Depth over Breadth (15–20 Real Tasks)**: No minimum task count. L2s/tokens in scope; pricing analytics earn no marks. Focus on 15–20 realistic user journeys. Document boundaries. | [page 18–19] lines 789–796; [page 30] lines 1404–1409; [page 34–35] lines 1622–1653 | **Adds to** `gap_check/problem_statement.txt` line 45 ('small set of useful tasks'). | **BUILT**. Focuses on 20 deterministic tools (transfers, Uniswap V2 swaps, approvals, balances, math, search) in `code/README.md` lines 79–101. |
| **zk-API Role**: The zk-API blog post is a conceptual reference for minimal disclosure, NOT a mandatory requirement, and NOT scored separately. Avoid complex ZK proof circuits. | [page 12] lines 441–450; [page 30] lines 1410–1411; [page 35] lines 1664–1676 | **Clarifies** `gap_check/problem_statement.txt` lines 202–206 (Resources/Hint). | **BUILT**. Follows minimal-disclosure pattern (hiding private values, local planning) without building ZK circuits (`code/docs/submission/handoffs/00_CONTEXT.html` line 119). |
| **Submission Format & Student Anonymity**: Single public GitHub repo mandatory; raw zips rejected. Repos may stay PRIVATE during build to protect student anonymity, inviting Shiv at judging. Live demo URL earns bonus. | [page 30] lines 1414–1420; [page 35–36] lines 1681–1719; [page 41–42] lines 2001–2018 | **Changes/restricts** `gap_check/problem_statement.txt` line 103 (mandates GitHub, rejects raw zips; relaxes public visibility for anonymity). | **PARTLY**. Clean monorepo exists. `code/docs/submission/handoffs/00_CONTEXT.html` line 56 still cites zip submission; no deployed live demo URL. |
| **Token Budget Optimization**: Token usage has no rigid penalty during prototyping, but token efficiency (lean schemas, compact ABIs, selective context injection) earns bonus points. | [page 42–43] lines 2036–2062 | **Adds** evaluation bonus criteria to compute budget. | **BUILT**. Manifest-only injection keeps document text out of planner (`code/src/access_layer/front/planner.py` lines 40–90; FIX26 caps in `code/docs/specs/FIX26_example_caps_and_wording.md`). |
| **RPC Privacy & Zero-Trust Verifiability**: Implicit team trust rejected. Public RPCs leak IP, balance queries, tx timing. Self-hosted privacy RPC proxies or private mempools (Flashbots) earn bonus. | [page 43–45] lines 2100–2152 | **Adds** specific privacy bonus criteria under `gap_check/problem_statement.txt` lines 119–121. | **NOT CONSIDERED**. Connects directly to loopback Anvil JSON-RPC without client metadata obfuscation or private mempools (`code/src/access_layer/core/rpc.py`). |
| **Swappable LLM Providers with Invariant Guardrails**: LLM backend modular and swappable. Regardless of model, Access Layer security boundaries, spend caps, and validation must remain invariant. | [page 45–47] lines 2180–2253 | **Adds to** user control and independence. | **BUILT**. Abstracted LLM client (`code/src/access_layer/front/llm.py`) swaps local/cloud models under identical DAG and policy checks (`code/src/access_layer/dag/static_checks.py`, `code/src/access_layer/policy/verifier.py`). |
| **Internal Server Threat Model vs Client OS**: Host must assume internal process compromise (rogue process, insider threat): store ZERO persistent secrets, wipe memory, minimize logs. Client OS out-of-scope. | [page 50–51] lines 2469–2503 | **Clarifies** attack resistance threat boundaries (`gap_check/problem_statement.txt` lines 131–134). | **BUILT**. Zero keys on disk. Ephemeral WebSocket session tokens (`code/src/access_layer/bridge/server.py` lines 45–80), log scrubbing (`code/src/access_layer/app/session.py` lines 210–235). |
| **Behavioral Traceability vs Privacy (Heuristic UX)**: Tracking transaction patterns permitted ONLY if kept local and used strictly to improve UX. Must NEVER leak history off-chain or to central servers. | [page 54–55] lines 2673–2699 | **Clarifies** privacy constraints on personalization. | **NOT CONSIDERED**. Product does not implement behavioral profiling or pattern tracking. |
| **Remote Attested TEEs Allowed**: Remote-attested TEE (AWS Nitro, Intel SGX) does NOT count as 'unchecked server signing', provided enclave code measurements (PCR hashes) are verifiable by user. | [page 55–56] lines 2725–2747; [page 59] lines 2912–2916 | **Clarifies/refines** Eligibility Gate (`gap_check/problem_statement.txt` lines 86–88, 141–144, 164–168). | **NOT CONSIDERED**. Team rejected all TEEs as untrusted intermediaries (`code/docs/submission/handoffs/00_CONTEXT.html` line 100) without evaluating hardware attestation. |
| **Explain / Prepare / Sign Distinction**: System must distinguish between explaining an action, preparing it (constructing unsigned transactions and approval cards), and signing it. | `gap_check/problem_statement.txt` line 54; [page 11–12] lines 396–398; [page 20] lines 883–899 | **Reaffirms** `gap_check/problem_statement.txt` line 54. | **BUILT**. FIX25 preview mode (`code/src/access_layer/dag/executor.py` lines 44–69, 181–182, `code/docs/specs/FIX25_preview_runs.md`). Explains/prepares cards without calling wallet signing (`approve`/`submit`). |

---

## 2. Comparison with `code\docs\submission\handoffs\00_CONTEXT.html` Section 1

Section 1 ("Problem, eligibility and scoring") of `code\docs\submission\handoffs\00_CONTEXT.html` contains six statements that the transcript contradicts or makes stale:

1. **The Rescinded FAQ 2 Score Cap**:
   - *`00_CONTEXT.html` (line 58)*: Quotes: *"The FAQ says: 'If your system's core flow relies on a provider operated by your team or a centralized intermediary, your score for "User Control" is capped at a maximum of 5 out of 20 points.'"*
   - *Transcript Ruling*: Shiv eliminated this penalty ([page 1] line 27; [page 16] lines 640–650; [page 21] line 925; [page 57] line 2815): `FAQs in the PDF are old... We will remove this point from the FAQ that it is capped at 5 out of 20.` Quoting the 5/20 cap in section 1 is stale.

2. **Open-Source Model Restriction vs. Model Agnosticism**:
   - *`00_CONTEXT.html` (line 44)*: Quotes: *"Build a system that acts as the access layer between an existing open-source AI model and Ethereum..."*
   - *Transcript Ruling*: Evaluators ruled: *"Any model, open or closed. We look at your access layer, not the model or its licence"* ([page 17] line 703; [page 23] lines 1005–1019). Commercial closed APIs are permitted if prompts are sanitized.

3. **Remote-Attested TEEs and Eligibility**:
   - *`00_CONTEXT.html` (line 46; line 100)*: Rejects all team services and TEEs: *"No team-hosted service or remote trusted execution environment (TEE)... A hosted TEE would still require trust in infrastructure..."*
   - *Transcript Ruling*: Evaluators ruled remote-attested TEEs (AWS Nitro, Intel SGX) do **not** count as unchecked server signing ([page 55–56] lines 2725–2747; [page 59] line 2912); hardware attestation proves enclave code.

4. **Submission Formats (Zip Archive Prohibition)**:
   - *`00_CONTEXT.html` (line 56)*: States: *"an open-source repository on GitHub or .zip/.tar.gz archive, with documentation in Markdown."*
   - *Transcript Ruling*: Raw archives rejected: *"having your project on GitHub is mandatory. Do not submit raw zip files—submit your GitHub repository link"* ([page 30] lines 1416–1417; [page 35] lines 1686–1688).

5. **Student Anonymity & Private Repositories During Hackathon**:
   - *`00_CONTEXT.html` (line 46)*: Omits competition identity protection rules.
   - *Transcript Addition*: Evaluator ruled teams may keep GitHub repos **private** during build to protect student anonymity, adding evaluators as collaborators at judging ([page 36] lines 1714–1719; [page 41–42] lines 2001–2018).

6. **Live Attack Testing Scope**:
   - *`00_CONTEXT.html` (line 58)*: Warns: *"Additionally, be prepared for judges to attempt one or two quick, live attacks against your system during the demo."*
   - *Transcript Clarification*: Evaluators clarified live demo attacks are 1–2 quick queries on the team's laptop, assuming a clean OS host; deep zero-days will not be attempted ([page 30] lines 1396–1398; [page 33] lines 1583–1588).

---

## 3. Critical and Not Built

Explicit requirements and rulings that the product does not implement:

### 1. Phishing & Typo-Squatting Interception
- **Requirement Quote**: *"You will get significant brownie points if your access layer handles phishing intelligently. For example... 'Swap 20 USDC on Uniswaps'... malicious typo-squatting domain called uniswaps.com trying to mimic the real uniswap.org... If your system flags that discrepancy and halts execution, that is really good."* (`gap_check/qa_transcript.txt` lines 1546–1555).
- **Live Demo Exposure**: A judge types `"Swap 10 USDC on uniswaps.com"`.
- **Exposed Gap**: No lookalike domain detection. URL fetcher (`code/src/access_layer/webfetch/fetch.py` lines 80–115) only checks private IPs and HTTP schemes. Typo-squatted domains are fetched without warning.
- **Smallest Change to Cover**: In `code/src/access_layer/webfetch/validate.py` or `code/src/access_layer/screening/prompt_injection.py`, add a domain-similarity validator (Levenshtein distance check against canonical Web3 domains like `uniswap.org`, `etherscan.io`, `curve.fi`) halting with `ModuleError("screening", "phishing_domain_detected")` on near-matches.

### 2. Multi-Network / Live Testnet (Sepolia) RPC Configuration
- **Requirement Quote**: *"...just make sure that if it's working on a local chain, it should easily work on testnet or mainnet. I'll prefer that if you guys are able to demo it on testnet or on mainnet... just be mindful that it actually works on testnet and you guys are not working in a very vacuumed scenario."* (`gap_check/qa_transcript.txt` lines 1064–1065, 2547).
- **Live Demo Exposure**: A judge asks to switch the system to Sepolia or show a Sepolia transaction hash on Etherscan.
- **Exposed Gap**: `code/README.md` line 47 and `code/src/access_layer/app/settings.py` mandate loopback RPC (`127.0.0.1`), rejecting public testnet RPCs. Zero runs or configs exist for Sepolia.
- **Smallest Change to Cover**: In `code/src/access_layer/app/settings.py`, allow non-loopback RPC URLs when a flag (e.g. `"allow_public_rpc": true`) is set, supply `app_settings.sepolia.json`, and record a live Sepolia receipt in evidence.

---

## 4. Should Have Been Considered

Features highlighted in the problem statement and transcript that neither code nor design documents address:

1. **Pre-Authorized Autonomous Session Keys**: Rule Card 4 ruled: *"Signing inside a limit the user set is eligible... Cater to both intents: live human approvals and pre-authorized automated signing"* (`gap_check/qa_transcript.txt` lines 748, 1100–1111). Built only interactive extension wallet signing (`code/web/src/bridge.ts`); ERC-4337 session keys or scoped signers were never designed or implemented.
2. **RPC Privacy & Client Metadata Obfuscation**: Evaluator ruled public RPC queries leak IP and balance history; self-hosted privacy RPC proxies or client-side masking earn brownie points (`gap_check/qa_transcript.txt` lines 2111–2151). Codebase uses direct JSON-RPC transport (`code/src/access_layer/core/rpc.py`) without private mempool relays (Flashbots Protect) or IP obfuscation.
3. **Live Deployed Demonstration URL**: Evaluator noted providing a live deployed demo URL (e.g. on Vercel) earns extra brownie points (`gap_check/qa_transcript.txt` lines 1693–1697). Client is designed solely for local execution (`npm run dev`), with no hosted deployment.
4. **Cryptographic Remote-Attested Enclaves (TEEs)**: Evaluator clarified remote-attested TEEs (AWS Nitro, Intel SGX) are fully eligible and not unchecked server signing (`gap_check/qa_transcript.txt` lines 2725–2747). Team dismissed all TEEs (`code/docs/submission/handoffs/00_CONTEXT.html` line 100) without evaluating hardware attestation.

---

## 5. Could Not Check

1. **Live Cloud Model Execution (Gemini / Claude / OpenAI)**: Read-only competition rules prohibit network calls. Prior cloud benchmark runs hit HTTP 429 rate limits (`code/docs/WORKLOG.md` line 754).
2. **Model Server RAM/VRAM Hardware Footprint**: Resource table in `code/README.md` lines 27–31 marks memory as "To be measured". Local llama.cpp process memory was not profiled during hand tests.
3. **Broad Document Reader Accuracy**: Extraction reader hand-testing was limited to 18 queries across two invoices (`code/docs/WORKLOG.md` line 732). Accuracy across noisy commercial document layouts remains unmeasured.
