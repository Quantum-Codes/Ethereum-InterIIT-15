# Privacy and Secrets Assessment: Access Layer

This assessment evaluates the access layer project against the competition requirements on privacy, secret handling, user limits, data disclosures, storage, and request linkability.

---

## 1. Requirements Compliance Table

| Requirement | Status | Evidence (file:line) | What is Missing |
| :--- | :--- | :--- | :--- |
| **Secret Protection**: "keeps keys and seed phrases out of model inputs, external requests, and logs" (`gap_check/problem_statement.txt:57-58`) | **BUILT** | `code/src/access_layer/front/tagger.py:484`<br>`code/src/access_layer/screening/__init__.py:133-145, 274-277`<br>`code/src/access_layer/screening/secret_scanner.py:512-525`<br>`code/src/access_layer/app/session.py:760, 1261`<br>`code/tests/pytest/test_screening.py:166-180`<br>`code/tests/pytest/test_app.py:2478, 3618`<br>`code/docs/WORKLOG.md:687-688` | Upstream screening halts requests or redacts text, but `guard_egress` (`secret_scanner.py:536`) is not wired into HTTP/RPC transports as a defense-in-depth barrier. |
| **User Privacy Limits**: "shares personal or Ethereum wallet information only within the limits the user has set" (`gap_check/problem_statement.txt:58-59`) | **PARTLY** | `code/examples/app_settings.cloud.json:10-17`<br>`code/web/src/components/ComposerPanel.tsx:450-485`<br>`code/src/access_layer/app/session.py:1133-1143`<br>`code/examples/send_eth/policy.json:2-27`<br>`code/src/access_layer/front/tagger.py:260-330`<br>`code/README.md:41-42`<br>`code/docs/WORKLOG.md:582-587` | No setting or mechanism exists for the user to configure what personal or wallet info the model sees (e.g. hiding balances). Free-text personal notes ("for the logo work") are sent unscrubbed; the small PII remover model was not wired into the product. |
| **Public Calldata Privacy**: "including what goes into public transaction data" (`gap_check/problem_statement.txt:60`), "scrub this memo from public on-chain calldata" (`gap_check/qa_transcript.txt:435-436`) | **BUILT** | `code/src/access_layer/tools/send.py:35, 37`<br>`code/src/access_layer/tools/approve.py:52`<br>`code/src/access_layer/tools/swap.py:160`<br>`code/src/access_layer/tools/permit.py:82`<br>`code/src/access_layer/tools/sign_permit2_permit.py:127`<br>`code/tests/pytest/test_send.py:1-49`<br>`code/docs/WORKLOG.md:493-494, 543-546` | None. All signing tools construct strict EVM ABI calldata or EIP-712 typed data with fixed parameters. No user memo or conversational note can reach calldata or signed messages. |
| **External Disclosure Transparency**: "Show what information stays under the user’s control, what each external party can see, and why anything needs to be shared." (`gap_check/problem_statement.txt:119-121`) | **BUILT** | `code/README.md:165-175`<br>`code/docs/submission/handoffs/00_CONTEXT.html:78-88`<br>`code/src/access_layer/app/egress.py:43-201`<br>`code/web/src/components/WhatLeftPanel.tsx:1-130`<br>`code/src/access_layer/tools/websearch.py:98, 107-108` | DuckDuckGo search queries block 0x addresses but allow contact names to leak (`websearch.py:107-108`, `00_CONTEXT.html:88`), contradicting earlier claims in `code/README.md:170`. |
| **Minimal Disk Storage**: "Store little and explain why." (`gap_check/qa_transcript.txt:771`), "ZERO PERSISTENT SECRETS... EPHEMERAL STORAGE" (`gap_check/qa_transcript.txt:2489-2491`) | **BUILT** | `code/examples/send_eth/address_book.json:1-3`<br>`code/src/access_layer/app/session.py:767`<br>`code/README.md:41-42`<br>`code/docs/submission/TODO_FOR_CODE.md:41-49` | None. Storage is strictly minimal: only a static user address book is read from disk. Zero persistent history, zero browser web storage, and zero disk log files are written by the runtime. |
| **Unlinkable Payments & Linkability**: "Take zk-API’s proposed unlinkable payments as a starting point. Under what assumptions does that unlinkability hold, what could still connect requests in practice" (`gap_check/problem_statement.txt:202-206`) | **NOT BUILT** | `code/docs/submission/handoffs/D4_zk_api.html:26-36`<br>`code/docs/submission/handoffs/00_CONTEXT.html:119`<br>`code/src/access_layer/core/rpc.py:26` | No zk-API integration, stealth addresses, Tor/proxy routing, or private mempool support exist in code. All requests share the same IP, RPC node, and connected account. D4 analysis is unwritten. |

---

## 2. Critical and Not Built

### 1. User-Configured Privacy Controls Over What the Model Can See
* **Requirement Quote**: "shares personal or Ethereum wallet information only within the limits the user has set" (`gap_check/problem_statement.txt:58-60`) and "What counts as personal information, and must users be able to configure what the model can see (for example hiding balances)? ... Personal info is anything about the user that the task doesn't need to share. How the user sets those limits is your design." (`gap_check/qa_transcript.txt:755-769`).
* **Live Demo Exposure**:
  1. A judge asks: *"I want to pay an invoice, but I do not want the model to see my wallet balance or my contact list. Where do I configure those limits?"* The demoer must admit there are no privacy configuration toggles or policy settings allowing the user to restrict the model from querying `get_bal` or accessing contact aliases.
  2. A judge enters: *"Send 20 USDC to Alice for the logo work."* Looking at the local/cloud planner payload or egress log, the business rationale `"for the logo work"` is transmitted in plain text. Although recognized entities are masked (`<name_1>`, `<amount_1>`), free-text memos and unrecognized names are never stripped before prompt dispatch, violating the transcript's explicit "Logo Work Rule" (`gap_check/qa_transcript.txt:434-436, 610-611`).
* **Smallest Change to Cover It**:
  Add a `privacy` block in `policy.json` (or `app_settings.json`) with flags such as `hide_balances: true` (causing `get_bal` to return masked/clamped amounts or mock units) and integrate a deterministic regex/rule scrubber in `code/src/access_layer/front/tagger.py` that strips common memo prepositions (`for ...`, `memo: ...`, `re: ...`) from prompt text prior to planner dispatch.

### 2. Request Unlinkability and Defense Against RPC Metadata Leaks (zk-API Hint)
* **Requirement Quote**: "Take zk-API’s proposed unlinkable payments as a starting point. Under what assumptions does that unlinkability hold, what could still connect requests in practice, and what additional protections would be needed for prompt content, identity, and communication patterns?" (`gap_check/problem_statement.txt:202-206`) and "Public RPCs represent a severe off-chain metadata leak (IP-to-wallet address correlation)." (`gap_check/qa_transcript.txt:2327-2329`).
* **Live Demo Exposure**:
  A judge inspects the network traffic and asks: *"How does your access layer prevent an RPC node or chain observer from linking consecutive natural-language requests to the same user IP and wallet address?"*
  The code inspection reveals:
  - `code/src/access_layer/core/rpc.py:26` dispatches direct, unproxied HTTP JSON-RPC calls over standard TCP sockets.
  - Every transaction is signed and broadcast by the single connected account (`code/src/access_layer/app/session.py:1012`).
  - The repository contains zero zk-API integration or unlinkability mechanisms (`code/docs/submission/handoffs/D4_zk_api.html:36` admits: *"The repository does not show a zk-API integration. Do not infer one from the project name, post title, or statement hint"*).
* **Smallest Change to Cover It**:
  1. Complete deliverable `D4_zk_api.html` providing the sourced analysis of zk-API unlinkability assumptions, timing attacks, and prompt correlation.
  2. In `code/src/access_layer/core/rpc.py`, add support for routing JSON-RPC read calls through a privacy-preserving proxy / Tor socks5 transport or private mempool endpoint (e.g. Flashbots Protect), configurable in `app_settings.json`.

---

## 3. Should Have Been Considered

1. **Contact Name Leakage via Search Engine Queries**:
   - In `code/src/access_layer/tools/websearch.py:107-108`, code blocks literal Ethereum `0x` addresses from being sent to search engines (`wallet_data_in_question`). However, contact names and resolved company names from the address book are not redacted from query strings.
   - As noted in `code/docs/submission/handoffs/00_CONTEXT.html:27, 88`, this was flagged as a privacy leak pending team decision, but never patched in code.
2. **Stealth Addresses (ERC-5564) and One-Time Payees**:
   - The problem statement asks how the system protects public transaction privacy and prevents unnecessary disclosures (`gap_check/problem_statement.txt:80-82`). While on-chain calldata memos are prevented, on-chain recipient linkability is completely unaddressed: no stealth address schemes or ephemeral sub-accounts are considered in architecture documents or code.
3. **Defense-in-Depth Egress Choke-Point**:
   - `code/src/access_layer/screening/secret_scanner.py:536` defines `guard_egress(payload, sink="network")`, which raises `SecretLeakError` if any secret pattern or URL-encoded private key is detected.
   - However, `guard_egress` is never imported or called in `code/src/access_layer/core/rpc.py`, `code/src/access_layer/webfetch/fetch.py`, or `code/src/access_layer/bridge/server.py`. If upstream input sanitization were ever bypassed, the network egress layers would transmit the secret without interception.

---

## 4. Could Not Check

1. **Live Remote LLM Privacy Guarantees**:
   - When `cloud_llm` is configured (`code/examples/app_settings.cloud.json:10-15`), requests travel to Google AI / external cloud endpoints. Due to strict read-only and offline execution rules, live HTTP request/response payloads to commercial endpoints could not be captured. Analysis is based on mock tests (`code/tests/pytest/test_llm.py`) and source inspections of `code/src/access_layer/app/session.py:1120-1160`.
2. **Third-Party Browser Extension Wallet Telemetry**:
   - The access layer hands unsigned transactions to the browser extension wallet (e.g. MetaMask) via EIP-6963 and wagmi/viem (`code/web/src/bridge.ts:286-350`). What telemetry, IP metadata, or account activity MetaMask transmits to Infura or its own telemetry servers is proprietary to the extension and cannot be audited from this codebase.
3. **Full Live Model Injection Classifier Screening**:
   - The optional DeBERTa injection classifier (`code/src/access_layer/screening/prompt_injection.py:34-45`) requires local `torch` and `transformers` model weights. The test suite runs in deterministic offline mode with `injection_classifier=None`. Live classification of complex adversarial prompts could not be verified in this run.
