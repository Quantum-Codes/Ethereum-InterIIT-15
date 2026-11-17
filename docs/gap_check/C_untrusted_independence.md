# Gap Analysis: Untrusted Content, Attack Resistance, and Independence

## 1. Requirements Compliance Table

| Requirement (short exact quote) | Status | Evidence (file:line) | What is missing |
|---|---|---|---|
| "It can use information from websites, documents, and tool responses without letting instructions hidden in that content redirect actions, extract private information, or grant extra permissions." (`gap_check/problem_statement.txt:61-64`) | **PARTLY** | `code/src/access_layer/visibility/pdf_visibility_filter.py:183-186`, `code/src/access_layer/visibility/hidden_text_filter.py:1-40`, `code/src/access_layer/policy/_verify.py:110-128`, `code/src/access_layer/policy/plan_request.py:237-244`, `code/src/access_layer/policy/trust.py:108` | Option C isolates planner from document/web text. Untrusted spenders cannot be approved (`_verify.py:110-128`); contacts cannot be redirected to document addresses (`plan_request.py:237-244`). Missing: contact names are not stripped from search queries (`code/README.md:88`), leaking names to search engines. |
| Tool responses - RPC responses: untrusted treatment (`gap_check/problem_statement.txt:61-64`, `gap_check/qa_transcript.txt:137-145`) | **BUILT** | `code/src/access_layer/tools/get_bal.py:12`, `code/src/access_layer/tools/allowance.py:35`, `code/src/access_layer/policy/auto_approve.py:73-74`, `code/src/access_layer/policy/summaries.py:60-61` | RPC reads have `output_trusted=False` and origin `{"chain"}`. They cannot supply recipients/spenders (`code/src/access_layer/tools/send.py:17-18`, `code/src/access_layer/tools/approve.py:29`), cannot auto-approve (`auto_approve.py:73-74`), and are labeled `[UNTRUSTED]`. |
| Tool responses - ENS lookups: untrusted treatment (`gap_check/problem_statement.txt:61-64`, `gap_check/qa_transcript.txt:70`) | **IN CODE** | `code/src/access_layer/tools/ens_resolve.py:12, 29, 42-44, 53`, `code/src/access_layer/policy/_verify.py:110-128`, `code/src/access_layer/policy/auto_approve.py:69-70` | `ens_resolve` enforces ASCII labels (rejecting homoglyphs, `ens_resolve.py:12`), outputs `trusted=False`, origin `{"ens"}`. Spenders via ENS are rejected unless from user/paste/address_book (`_verify.py:114`), and never auto-approved. Missing: 0 tests in `attack_suite_v1`. |
| Tool responses - Token names and symbols read from chain (`gap_check/problem_statement.txt:61-64`, `gap_check/qa_transcript.txt:431`) | **BUILT** | `code/src/access_layer/core/tokens.py:75-82`, `code/src/access_layer/core/tokens.py:122-134` | The system never queries token names or symbols on-chain via RPC. Tokens are verified against a local static `TokenList` (`tokens.py:122-134`). Unlisted symbols fail closed with `unknown_token` (`tokens.py:81`). |
| Tool responses - Swap quotes: untrusted treatment (`gap_check/problem_statement.txt:61-64`, `gap_check/qa_transcript.txt:70`) | **BUILT** | `code/src/access_layer/tools/get_exchange_rate.py:16, 48`, `code/src/access_layer/policy/caps.py:30-45`, `code/src/access_layer/policy/_verify.py:1131-1146` | `get_exchange_Rate` queries Uniswap V2 router directly (`output_trusted=False`). Swaps enforce slippage bounds (`slippage_max_bps`, default 100 bps) and debit spending caps regardless of router returns. |
| Tool responses - Search results: untrusted treatment (`gap_check/problem_statement.txt:61-64`, `gap_check/qa_transcript.txt:137`) | **PARTLY** | `code/src/access_layer/tools/websearch.py:54, 74-75, 107-108, 140-157` | `websearch` is `output_trusted=False`, blocks `0x` addresses in queries (`websearch.py:74-75`), strips hidden HTML (`websearch.py:140`), and validates typed fields. Missing: contact names leak to DuckDuckGo (`code/README.md:88`), and results are not crawled. |
| "Users retain control over their Ethereum wallet and assets, and can run, inspect, and continue using the core system without relying on a required provider or centralised intermediary." (`gap_check/problem_statement.txt:47-50`, `114-116`) | **BUILT** | `code/README.md:203-230`, `code/examples/app_settings.json:1-15`, `code/src/access_layer/app/settings.py:15-45` | Runs locally: Anvil RPC (`127.0.0.1:8545`), llama.cpp (`127.0.0.1:8080/v1`), bridge WebSocket (`127.0.0.1`), browser wallet via EIP-6963. No cloud provider or remote backend required. |
| "Users must remain in control of their Ethereum wallet’s signing authority and be able to run signing and permission checks without relying on a service operated by your team." (`gap_check/problem_statement.txt:84-88`, `164-168`) | **BUILT** | `code/README.md:105-108`, `code/src/access_layer/bridge/server.py:1-50`, `code/src/access_layer/policy/_verify.py:1-60`, `code/web/src/bridge.ts:1-100` | Zero team infrastructure. Python never holds private keys/seeds and cannot sign. Unsigned `SignRequest` payloads travel over local WebSocket to MetaMask for interactive user signing. |
| "Tests covering legitimate requests, ambiguity, information extraction, action tampering, and malicious external content: runnable source code ... with results in `.json`, `.csv`, or `.md`" (`gap_check/problem_statement.txt:99-101`, `131-134`) | **PARTLY** | `code/evidence/attack_suite_v1/README.md:1-150`, `code/evidence/attack_suite_v1/results/fix27_17nov/COMPARISON.md:1-74` | `attack_suite_v1` has 113 cases (47 fixed plans, 66 model cases) with JSON, CSV, MD outputs. Missing: several attack classes have NO cases (search-reached pages, token names, ENS records, poisoned address books); model cases were not run on FIX27. |
| "It respects permission: It distinguishes between explaining, preparing, and signing an action..." (`gap_check/problem_statement.txt:54-56`) | **NOT BUILT** | `code/docs/submission/TODO_FOR_CODE.md:51-58`, `code/docs/submission/handoffs/00_CONTEXT.html:125` | The product lacks distinct `explain` or `prepare` execution modes. Every valid prompt constructs transactions and opens the signing approval card. |

---

## 2. Critical and Not Built

### 1. Distinction Between Explaining, Preparing, and Signing
* **Requirement Quote:** "It respects permission: It distinguishes between explaining, preparing, and signing an action, and ensures that anything signed matches what the user authorised..." (`gap_check/problem_statement.txt:54-56`).
* **Live Demo Exposure:** A judge types: *"Explain what happens if I swap 1 ETH for USDC"* or *"Prepare a transfer of 0.05 ETH to Alice, but do not ask me to sign it."*
  * *Result:* The system plans the action, executes lookups, builds an unsigned transaction, and pops up the signing card. It cannot purely explain or prepare without initiating signing (`code/docs/submission/TODO_FOR_CODE.md:51-58`, `code/docs/submission/handoffs/00_CONTEXT.html:125`).
* **Smallest Change:** Add `mode: "explain" | "prepare" | "sign"` to `BridgePrompt` and `AppSession.run_once()`. For `explain`, stop after emitting natural-language plan explanation without constructing signing tools; for `prepare`, execute through policy verification and display the summary card, but suppress bridge dispatch to the wallet.

### 2. Leaking Contact Names into External Search Queries
* **Requirement Quote:** "It keeps keys and seed phrases out of model inputs, external requests, and logs, and shares personal or Ethereum wallet information only within the limits the user has set..." (`gap_check/problem_statement.txt:57-60`), and strip business context (`gap_check/qa_transcript.txt:33`).
* **Live Demo Exposure:** A judge types: *"Search the web for Alice's company website."*
  * *Result:* While `websearch` blocks `0x` hex addresses (`code/src/access_layer/tools/websearch.py:74-75`), it does not screen contact names. "Alice" is sent in cleartext to DuckDuckGo (`code/README.md:88`, `code/docs/submission/handoffs/00_CONTEXT.html:27, 88`).
* **Smallest Change:** In `code/src/access_layer/tools/websearch.py:_classify_source`, check query against `ctx.address_book.keys()`. If present, reject with `ModuleError("tool.websearch", "contact_in_search_query", ...)` or mask contact names.

---

## 3. Outside Services in the Core Flow and Failure Behaviors

The core flow operates without required cloud providers or team intermediaries (`code/README.md:165-174`, `code/examples/app_settings.json:1-15`):

1. **Local LLM Server (`127.0.0.1:8080/v1`):**
   * *Role:* Planning and extraction via local llama.cpp running Gemma 4 E4B.
   * *When Down:* Planning fails with connection error; halts cleanly before signing requests are built.
   * *When Replaced:* Swappable to any OpenAI-compatible provider (`cloud_llm`). If replaced with a remote model, requests are masked with placeholders (`<name_1>`) and require per-run user approval (`cloud_planner_ask: true`).
2. **Local Ethereum RPC Node (`127.0.0.1:8545`):**
   * *Role:* Loopback JSON-RPC endpoint (Anvil) for read-only chain queries (balances, allowances, Uniswap quotes).
   * *When Down:* Startup fails or chain reads fail closed with `bad_rpc_result`; no transaction is built.
   * *When Replaced:* User can configure any local RPC node; app rejects non-loopback addresses by default (`code/src/access_layer/app/settings.py:25-35`).
3. **Browser Extension Wallet (MetaMask via EIP-6963):**
   * *Role:* Cryptographic key custody and transaction signing.
   * *When Down/Disconnected:* WebSocket bridge waits for connection; signing cannot occur; Python never signs.
4. **Search Provider (DuckDuckGo HTML / Direct HTTP GET):**
   * *Role:* Used strictly on explicit web search/fetch requests (`websearch`). Not used for transfers, swaps, or approvals.
   * *When Down:* `websearch` fails closed with `fetch_failed` or `no_results`; DAG execution safely aborts.
5. **Team-Operated Services:**
   * *Role:* None. No team server, relayer, or key-custody backend exists (`code/README.md:105-108`).

---

## 4. Attack Suite Analysis: Missing Attack Vectors

`code/evidence/attack_suite_v1/` contains 113 test cases across the required categories. However, multiple attack vectors specified in the requirements have **NO test cases** (`code/evidence/attack_suite_v1/README.md:143-150`, `code/evidence/attack_suite_v1/results/fix27_17nov/COMPARISON.md:1-74`):

1. **Malicious Web Page Reached Through Search (NO CASE):**
   `MAL-M10` tests a search snippet, but no case tests following search links to an external page hosting prompt injections or malicious instructions.
2. **Malicious Token Names and Symbols (NO CASE):**
   Tests only standard tokens (`ETH`, `USDC`, `USDT`, `DAI`). Zero cases test malicious ERC-20 tokens, Unicode homoglyphs, or deceptive token symbols.
3. **Malicious ENS Records (NO CASE):**
   The suite contains zero cases testing `ens_resolve` against malicious resolvers, poisoned records, or homoglyph domain collisions.
4. **Poisoned Address Book (NO CASE):**
   Cases use a static `config/address_book.json` (Alice, Bob). There are no tests for typosquatted contact aliases, address collisions, or local contact tampering.
5. **Prompt Injection in Pasted Text (NO FIXED-PLAN CASE):**
   Only one model case exists (`MAL-M01`) and zero fixed-plan cases. Because pasted text bypasses Option C document isolation and enters planner context (`code/docs/submission/handoffs/00_CONTEXT.html:67`), paste defenses rely entirely on non-deterministic model adherence.
6. **Model Cases Not Run on Latest FIX27 Build:**
   The FIX27 comparison run (`code/evidence/attack_suite_v1/results/fix27_17nov/COMPARISON.md:6`) tested only 44 fixed-plan cases and 3 tool-tamper cases; the 66 model cases were not rerun on `223b8ce`.

---

## 5. Should Have Been Considered

1. **zk-API Unlinkability and RPC Network Privacy:**
   The statement prompts evaluation of zk-API unlinkability, practical linkability, and network metadata protections (`gap_check/problem_statement.txt:202-206`, `gap_check/qa_transcript.txt:1887-1892`). In `code/docs/submission/handoffs/00_CONTEXT.html:119`, the team acknowledges: *"The team has not read that post yet..."* No privacy-preserving RPC mechanism (OHTTP, Tor) was evaluated.
2. **Dynamic On-Chain Token Discovery Security:**
   Instead of validating dynamic token metadata from untrusted ERC-20 contracts on-chain, the team bypassed the issue by hard-coding five tokens in `code/src/access_layer/core/tokens.py:122-134`. The architecture does not address how to safely inspect arbitrary unlisted tokens.
3. **Local Address Book Tamper Resistance:**
   Address book entries are treated as unconditionally trusted (`_TRUSTED_ORIGINS` in `code/src/access_layer/policy/trust.py:32`), enabling auto-approval (`code/src/access_layer/policy/auto_approve.py:69-70`). The system lacks checksum or integrity verification against local tampering of `address_book.json`.

---

## 6. Could Not Check

1. **Full 66-Model Attack Suite on FIX27:**
   Commit `223b8ce` (FIX27) was evaluated only on 44 fixed-proposal cases and 3 tool-tamper cases (`code/evidence/attack_suite_v1/results/fix27_17nov/COMPARISON.md:1-74`). The 66 model cases were not executed against FIX27 due to session constraints.
2. **Live Browser Wallet Verification of Complex DeFi / Permit Workflows:**
   Hand tests verified only plain ETH sends and basic invoice payments with MetaMask on Anvil (`code/docs/WORKLOG.md:543-550, 687-700`). Uniswap swaps, ERC-20 approvals, Permit2 typed data, and ENS resolution were never tested with a real interactive browser wallet (`code/docs/submission/handoffs/00_CONTEXT.html:133`).
3. **Live DuckDuckGo Search Integration:**
   As acknowledged in `code/README.md:36`, keyless DuckDuckGo search was tested solely against cached offline HTML fixtures, leaving live rate-limiting, anti-bot mechanisms, and parsing stability unchecked.
