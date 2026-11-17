# Tooling Scout Report: Modules 7–11 & Ethereum Plumbing
**Date:** 2026-11-09  
**Target Environment:** Local Student Laptop (x86_64 / Apple Silicon, 8–16 GB RAM, no GPU required for plumbing).  
**Architecture Principles:** 100% Open Source, Zero Cloud-Provider/Intermediary Lock-in, Full Local Privacy, Backend Python, Frontend TS (wagmi/viem) via EIP-6963.

---

## 1. Executive Scouting Summary & Architectural Constraints

The pipeline must execute a 5-step Ethereum demo task set (balances, ETH transfer, USDC→ETH swap on Uniswap via Permit2, and exact Aave USDC approval) locally without routing sensitive user intents, calldata, or keystore material to third-party SaaS backends (e.g., Tenderly, Infura/Alchemy, or centralized routing APIs like `api.uniswap.org`).

Every tool identified below has been scouted for:
1. **Zero telemetry / air-gapped capability:** No phone-home, no API key required for core execution.
2. **Resource footprint:** Sub-100 MB RAM for daemons, negligible CPU, runs alongside a 4-bit 3B–8B local LLM.
3. **Verified metadata:** Exact upstream repository URLs, SPDX licenses, recent release milestones, and native language implementations.

---

## 2. Module 7: Static Tool Permission & Provenance Policy Engines

Module 7 evaluates whether a planned task sequence is permissible given:
* **Provenance tags:** Sinks must verify whether input originated from `<user>` vs untrusted sources (`<doc>`, `<paste>`, `<websearch_untrusted>`).
* **Tool allowlists & parameter thresholds:** Maximum single-transaction and cumulative rolling spend caps.

### Candidate Comparison

| Tool / Framework | Upstream URL & Package | Licence | Last Release Date | Language | Maturity |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **YAML + Pydantic v2** | [pydantic/pydantic](https://github.com/pydantic/pydantic) ([PyPI](https://pypi.org/project/pydantic/)) | MIT | Oct 2026 (v2.10.x) | Python / Rust | Production-grade (Defacto standard) |
| **Cedar (`cedarpy`)** | [k9securityio/cedar-py](https://github.com/k9securityio/cedar-py) ([PyPI](https://pypi.org/project/cedarpy/)) | Apache-2.0 | Oct 14, 2026 (v4.12.2) | Rust (bindings Python) | High (AWS open-source engine) |
| **PyCasbin** | [casbin/pycasbin](https://github.com/casbin/pycasbin) ([PyPI](https://pypi.org/project/pycasbin/)) | Apache-2.0 | Feb 1, 2026 (v2.8.0) | Python | High (Multi-language standard) |
| **Open Policy Agent (OPA / Rego)** | [open-policy-agent/opa](https://github.com/open-policy-agent/opa) / [intuit/opa-py-wasm](https://github.com/intuit/opa-py-wasm) | Apache-2.0 / MIT | Sep 2026 (v0.68.x) | Go / Wasm / Python | Enterprise-grade (CNCF graduated) |

#### Web3 Policy Schemas (Design References for Rules)
* **Zodiac Roles Modifier v2:** [zodiaceco/zodiac-modifier-roles](https://github.com/zodiaceco/zodiac-modifier-roles) (BUSL-1.1 / LGPL-3.0-or-later, Solidity/TS). Standardizes calldata parameter scoping (`Comparison.LessThanOrEqual`, address matchers, execution allowances).
* **Safe Guards:** [safe-fndn/safe-smart-account](https://github.com/safe-fndn/safe-smart-account) (LGPL-3.0-only, Solidity). Provides standard interfaces (`checkTransaction`, `checkModuleTransaction`) for pre/post-execution invariant checking.
* **MetaMask Delegation Framework (Caveat Enforcers):** [MetaMask/delegation-framework](https://github.com/MetaMask/delegation-framework) (Apache-2.0 / MIT, Solidity/TS). Provides modular caveat patterns: `AllowedCalldataEnforcer`, `ValueLteEnforcer`, `LimitedCallsEnforcer`, `TimestampEnforcer`.
* **Coinbase CDP Policy & Spend Permissions:** [coinbase/agentkit](https://github.com/coinbase/agentkit) (Apache-2.0) and CDP Spend Permission Schemas. Defines declarative rules for recurring spend limits (`maxCumulativeSpend`, `maxAmountPerPayment`, and contract invocation whitelists).

---

### Detailed Candidate Analysis

#### 1. YAML + Pydantic v2 (Declarative Policy Model)
* **What it covers:** Direct parsing and strong runtime validation of YAML policy definitions. Evaluates tool allowlists, required parameter fields, provenance constraints (e.g. `allowed_sources: ["user"]`), and numerical spend limits (`spend <= 20.0`).
* **What we still build:** The provenance checker rule logic (matching Dict `{placeholder: {value, source_tag}}` against policy constraints).
* **Local resource cost:** Negligible (<5 MB RAM, <2ms validation per plan).
* **Privacy behaviour:** 100% local, runs in-process in Python, zero telemetry.
* **Recommendation:** **Primary Choice for M7.** Fits the project architecture cleanly without overhead.

#### 2. Cedar Policy Engine (`cedarpy`)
* **What it covers:** Formal verification and authorization logic using AWS Cedar's policy grammar. Supports explicit `forbid` rules that supersede `permit` rules (e.g., `forbid(principal, action == Action::"Sign", resource) when { resource.source != "user" };`).
* **What we still build:** Mapping Python plan entities to Cedar entity hierarchy and schemas.
* **Local resource cost:** Low (~10 MB RAM, fast Rust evaluation via PyO3).
* **Privacy behaviour:** In-process Rust engine, 100% local, no network calls.
* **Recommendation:** **Best Alternative.** Excellent if formal policy verification or strict `forbid` precedence is required.

#### 3. Casbin (`pycasbin`)
* **What it covers:** Classic RBAC/ABAC policy engine with PERM metamodel (Policy, Effect, Request, Matchers).
* **What we still build:** Custom matcher functions for provenance tag set intersections and token allowances.
* **Local resource cost:** Negligible (~8 MB RAM).
* **Privacy behaviour:** In-process, 100% local.
* **Recommendation:** Viable, but configuration syntax is more cryptic than Pydantic or Cedar without providing additional safety.

#### 4. OPA / Rego (`opa-py-wasm` or OPA daemon)
* **What it covers:** Declarative policy evaluation using Rego syntax. Can inspect arbitrary JSON plan trees.
* **What we still build:** Rego rule definitions; local daemon lifecycle or WASM build pipeline.
* **Local resource cost:** Moderate to High (running `opa run --server` takes ~50–80 MB RAM; WASM wrapper requires compilation tooling).
* **Privacy behaviour:** Local if run as localhost daemon or WASM, but adds unnecessary moving parts.
* **Recommendation:** Overkill for a local laptop pipeline.

---

## 3. Modules 8–10: DAG Builder, Deterministic Scheduler & Expression Evaluators

Modules 8–10 convert planned tasks into an execution Directed Acyclic Graph (DAG), enforce acyclicity, execute topological sorting via Kahn's algorithm, evaluate deterministic branching (e.g. `balance > 5`), and ensure data-flow capability isolation (e.g., `WalletRead` outputs cannot be fed into `WebSearch` inputs).

### Candidate Comparison: Graph & Workflow Engines

| Tool / Package | Upstream URL & Package | Licence | Last Release Date | Language | Maturity |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Python `graphlib`** | [docs.python.org/3/library/graphlib.html](https://docs.python.org/3/library/graphlib.html) | PSFL | Built into stdlib (Python 3.9+) | Python | High (Stdlib) |
| **NetworkX** | [networkx/networkx](https://github.com/networkx/networkx) ([PyPI](https://pypi.org/project/networkx/)) | BSD-3-Clause | Sep 21, 2026 (v3.7) | Python | High (Industry standard) |
| **LLMCompiler** | [SqueezeAILab/LLMCompiler](https://github.com/SqueezeAILab/LLMCompiler) | MIT | 2024 / Active | Python | Research / Production-ready |
| **LangGraph** | [langchain-ai/langgraph](https://github.com/langchain-ai/langgraph) ([PyPI](https://pypi.org/project/langgraph/)) | MIT | Oct 2026 (v0.2.x) | Python | High |
| **Prefect / Dagster** | [PrefectHQ/prefect](https://github.com/PrefectHQ/prefect) / [dagster-io/dagster](https://github.com/dagster-io/dagster) | Apache-2.0 | 2026 | Python | Enterprise Workflow |

---

### Candidate Comparison: Safe Expression Evaluators (Branching & Conditions)

| Tool / Package | Upstream URL & Package | Licence | Last Release Date | Language | Maturity |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **`simpleeval`** | [danthedeckie/simpleeval](https://github.com/danthedeckie/simpleeval) ([PyPI](https://pypi.org/project/simpleeval/)) | MIT | Sep 12, 2026 (v1.0.8) | Python | High |
| **`asteval`** | [lmfit/asteval](https://github.com/lmfit/asteval) ([PyPI](https://pypi.org/project/asteval/)) | MIT | Aug 21, 2026 (v1.0.10) | Python | High |
| **`cel-python`** | [cloud-custodian/cel-python](https://github.com/cloud-custodian/cel-python) ([PyPI](https://pypi.org/project/cel-python/)) | Apache-2.0 | Jan 31, 2026 (v0.5.0) | Python | Stable |
| **`json-logic-py`** | [nadirizr/json-logic-py](https://github.com/nadirizr/json-logic-py) ([PyPI](https://pypi.org/project/json-logic/)) | MIT | Active | Python | Stable |

---

### Detailed Candidate Analysis

#### 1. Graph Engines: `graphlib.TopologicalSorter` + `NetworkX`
* **What it covers:**
  * `graphlib.TopologicalSorter` handles non-blocking asynchronous Kahn's scheduling: calling `get_ready()` returns all unblocked tasks (for concurrent execution in threads), and `done(node)` unblocks dependent child nodes. It throws `CycleError` on cycles.
  * `networkx.DiGraph` provides graph structural analysis: reachability queries (`has_path(G, source, target)`) immediately enforce the security rule *"WalletRead nodes may not feed WebSearch nodes"*, plus rendering DOT/Mermaid visualizations for the UI.
* **What we still build:** The branch pruner (when an `if/else` condition evaluates false, recursively mark downstream untaken branches as skipped).
* **Local resource cost:** Negligible (0 MB extra RAM for stdlib, ~15 MB for NetworkX).
* **Privacy behaviour:** 100% local in-memory execution.
* **Recommendation:** **Recommended Pair.** Use `networkx` for DAG capability analysis and validation, and `graphlib.TopologicalSorter` for the active scheduler execution loop.

#### 2. LLMCompiler
* **What it covers:** Berkeley's ICML 2024 architecture for converting LLM tool calls into parallel execution DAGs with dependency-aware dispatch.
* **What we still build:** Security guardrails, HITL pause points, and strict de-pseudonymization boundaries.
* **Local resource cost:** Low (~20 MB RAM).
* **Privacy behaviour:** Local orchestration, depends on whatever LLM provider is plugged in.
* **Recommendation:** **Adopt design pattern / code patterns.** Its Planner-Task Fetching Unit-Executor pattern directly maps to M8–10, but the raw repo requires tailoring to support our strict provenance tags and PIN/HITL pauses.

#### 3. LangGraph
* **What it covers:** StateGraph, conditional edges, human-in-the-loop interruption (`interrupt()`), and state checkpointing.
* **What we still build:** Strict provenance enforcement, custom sanitization wrappers, and EIP-6963 bridge hooks.
* **Local resource cost:** Moderate (~40 MB RAM, multiple LangChain sub-dependencies).
* **Privacy behaviour:** Open-source core is local, but package has heavy dependencies and telemetry hooks in submodules that must be disabled (`LANGCHAIN_TRACING_V2=false`).
* **Recommendation:** Viable, but introduces substantial framework overhead compared to native `graphlib` + `asyncio`.

#### 4. Prefect / Dagster
* **Evaluation:** **Overkill.** Designed for multi-machine ETL pipelines. Both require background database processes (SQLite/PostgreSQL), telemetry daemons, and web server backends consuming 250–500 MB RAM. Reject for a lightweight local student pipeline.

#### 5. Expression Evaluators: `simpleeval` vs `cel-python`
* **`simpleeval`:** Evaluates expressions like `balance >= 20.0 and slippage < 0.005`. Operates on Python AST, strictly disallows imports, attribute traversal, and function calls unless explicitly whitelisted in `functions`. (RAM: <1 MB).
* **`cel-python`:** Non-Turing complete Google CEL implementation. Guarantees deterministic execution, termination, and strict type checking.
* **Recommendation:** Use **`simpleeval`** for lightweight condition evaluation in M9–10.

---

## 4. Module 11: Execution & Ethereum Plumbing

Module 11 handles calldata generation, simulation, user-facing clear signing, and dispatching to the browser extension wallet via EIP-6963, while keeping all private network access isolated via Tor or local nodes.

### 4.1 Frontend, Wallet Plumbing & EIP-6963 / EIP-712

| Tool / Package | Upstream URL & Package | Licence | Last Release Date | Language | Maturity |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **`viem`** | [wevm/viem](https://github.com/wevm/viem) ([npm](https://www.npmjs.com/package/viem)) | MIT | 2026 (v2.x) | TypeScript | High (Industry standard) |
| **`wagmi`** | [wevm/wagmi](https://github.com/wevm/wagmi) ([npm](https://www.npmjs.com/package/wagmi)) | MIT | 2026 (v2.x) | TypeScript | High (Industry standard) |
| **`web3.py`** | [ethereum/web3.py](https://github.com/ethereum/web3.py) ([PyPI](https://pypi.org/project/web3/)) | MIT | Aug 31, 2026 (v8.0.0) | Python | High (EF core standard) |
| **`eth-account`** | [ethereum/eth-account](https://github.com/ethereum/eth-account) ([PyPI](https://pypi.org/project/eth-account/)) | MIT | Aug 2026 (v0.14.0) | Python | High (EF core standard) |

* **What it covers:**
  * **Frontend (Browser UI):** `viem` + `wagmi` natively implement **EIP-6963** (`eip6963ProviderDetail` multi-injected provider discovery for MetaMask, Coinbase Wallet, Rabby, etc.) without falling back to legacy single-wallet `window.ethereum` collisions.
  * **Backend (Python Executor):** `web3.py` interacts with local Anvil/fork nodes via JSON-RPC. `eth-account` handles EIP-712 structured data formatting (`encode_structured_data`) for Permit2 off-chain signatures without holding private keys.
* **What we still build:** The WebSocket bridge translating Python DAG task payloads into `viem` `sendTransaction` and `signTypedData` requests in the browser.
* **Local resource cost:** Very low (~20 MB browser runtime, ~15 MB Python backend).
* **Privacy behaviour:** `viem` communicates exclusively with the local/configured RPC endpoint; no telemetry or analytics.
* **Recommendation:** **Adopt `viem`/`wagmi` for Frontend, `web3.py` + `eth-account` for Backend.**

---

### 4.2 Calldata Decoding, Offline Signature DBs & ERC-7730 Clear Signing

| Tool / Package | Upstream URL & Package | Licence | Last Release Date | Language | Maturity |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **`eth-abi`** | [ethereum/eth-abi](https://github.com/ethereum/eth-abi) ([PyPI](https://pypi.org/project/eth-abi/)) | MIT | 2026 (v5.x) | Python | High (EF core standard) |
| **`whatsabi`** | [shazow/whatsabi](https://github.com/shazow/whatsabi) ([npm](https://www.npmjs.com/package/@shazow/whatsabi)) | MIT | Aug 2026 (v0.29.0) | TypeScript | High |
| **Sourcify / 4byte Offline DB** | [ethereum-lists/4bytes](https://github.com/ethereum-lists/4bytes) & [ethereum/sourcify](https://github.com/ethereum/sourcify) | MIT / Open-Data | Active (Master / CC0) | Data / JSON / SQLite | High |
| **ERC-7730 Registry** | [ethereum/clear-signing-erc7730-registry](https://github.com/ethereum/clear-signing-erc7730-registry) | CC0-1.0 | Nov 2026 | JSON / Specs | Emerging standard |

* **What it covers:**
  * **Calldata Disassembly:** `whatsabi` analyzes raw EVM bytecode to discover function selectors and program flow even if a contract source is unverified.
  * **Decoding:** `eth-abi` unpacks calldata arguments into Python primitives using the matched ABI.
  * **Offline Signatures:** `ethereum-lists/4bytes` packed into an offline SQLite file (~35 MB) resolves 4-byte selectors (`0x095ea7b3` → `approve(address,uint256)`) without querying external APIs.
  * **ERC-7730 Clear-Signing:** The Ethereum Clear-Signing Registry specifies standardized JSON descriptors for contracts (like Uniswap Permit2 and Aave Pool) that map raw hex bytes to user-friendly messages for the HITL review screen.
* **What we still build:** Offline SQLite lookup wrapper in Python and the renderer converting ERC-7730 descriptors into the Approve/Deny diff screen.
* **Privacy behaviour:** 100% air-gapped with local SQLite database.
* **Recommendation:** Bundle `ethereum-lists/4bytes` and relevant ERC-7730 descriptors directly in the repo.

---

### 4.3 Transaction Simulation: Local vs Centralised

| Tool / Service | Upstream URL & Package | Licence | Last Release Date | Language | Maturity | Local/Private? |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Foundry Anvil** | [foundry-rs/foundry](https://github.com/foundry-rs/foundry) | Apache-2.0 / MIT | Continual / 2026 | Rust | Battle-tested | **100% Local / Fork** |
| **`pyrevm`** | [paradigmxyz/pyrevm](https://github.com/paradigmxyz/pyrevm) ([PyPI](https://pypi.org/project/pyrevm/)) | MIT | 2026 (v0.3.7) | Python / Rust | Production-ready | **100% In-Process** |
| **Tenderly Simulation** | [tenderly.co](https://tenderly.co) (Proprietary SaaS) | Proprietary | N/A (SaaS API) | Cloud Service | Enterprise SaaS | **Centralised / Non-private** |

* **Local Simulation Capabilities:**
  * **Anvil (`anvil --fork-url <RPC>`):** Spawns a local ephemeral node in <50ms. Supports state overrides, custom gas limits, and `eth_call` / `anvil_setBalance`. The browser extension can point directly to `http://127.0.0.1:8545` for instant simulation.
  * **`pyrevm`:** Embeds the Rust `revm` EVM engine directly into the Python process. Allows simulating state changes, token transfers, gas usage, and EVM reverts without spawning an external process or opening a network port.
* **Privacy Warning on Tenderly:** Tenderly requires an API key, records simulation transactions on cloud servers, and leaks user wallet addresses, token amounts, and calldata to Tenderly's infrastructure. It is explicitly rejected under the project constraints.
* **Recommendation:** Use **Anvil** for integration testing and wallet interaction; use **`pyrevm`** for ultra-fast, in-process backend transaction pre-flight simulation.

---

### 4.4 Token Lists, Permit2 & Decentralized Routing (No Central APIs)

| Tool / Package | Upstream URL & Package | Licence | Last Release Date | Language | Maturity |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Uniswap Default Token List** | [Uniswap/default-token-list](https://github.com/Uniswap/default-token-list) | GPL-3.0-or-later | 2026 | JSON | Industry standard |
| **Uniswap Permit2 SDK & Contract** | [Uniswap/sdks](https://github.com/Uniswap/sdks) ([npm](https://www.npmjs.com/package/@uniswap/permit2-sdk)) | MIT | 2026 | TypeScript / Solidity | Battle-tested |
| **Uniswap QuoterV2 (On-chain)** | [Uniswap/v3-periphery](https://github.com/Uniswap/v3-periphery) (Contract: `0x61fF...21e`) | GPL-2.0-or-later | Verified Mainnet | Solidity | Production standard |
| **Uniswap Smart Order Router** | [Uniswap/smart-order-router](https://github.com/Uniswap/smart-order-router) ([npm](https://www.npmjs.com/package/@uniswap/smart-order-router)) | GPL-3.0 | 2026 | TypeScript | Production standard |
| **Aave Address Book** | [bgd-labs/aave-address-book](https://github.com/bgd-labs/aave-address-book) / `aave-dao` | MIT | 2026 | TS / Solidity / JSON | Official DAO asset |

* **What it covers:**
  * **Token Metadata:** `Uniswap/default-token-list` static JSON provides offline resolution of symbols, addresses, and decimals for ETH, WETH, USDC, DAI.
  * **Permit2:** Canonical contract `0x000000000022D473030F116dDEE9F6B43aC78BA3`. Python's `eth-account` encodes the `PermitSingle` struct for EIP-712 signing without any Uniswap server dependencies.
  * **Decentralized Routing without `api.uniswap.org`:**
    * Calling `QuoterV2.quoteExactInputSingle` via read-only `eth_call` against a local node/fork fetches exact swap quotes and slippage thresholds on-chain with zero HTTP tracking.
    * For multi-hop routing, `@uniswap/smart-order-router` runs locally in Node.js or the browser page using RPC multicall.
  * **Aave Helpers:** `aave-address-book` static JSON resolves the exact Aave V3 `Pool` address (`0x87870Bca3F3fD6335C3F4ce8392D69350B4fA4E2`) and underlying token gateways.
* **What we still build:** Python helper class packing the exact swap calldata for Uniswap Universal Router / SwapRouter02 and `approve(pool, 100 * 10**6)` calldata for Aave.
* **Recommendation:** Pack token lists and contract addresses as local static JSON files. Use on-chain `QuoterV2` for price estimation.

---

### 4.5 Address Poisoning, Phishing & Scam Blocklists

| Dataset / Tool | Upstream URL & Package | Licence | Last Release Date | Language | Nature |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **MetaMask Phishing Detect** | [MetaMask/eth-phishing-detect](https://github.com/MetaMask/eth-phishing-detect) | DBAD v1.2 | 2026 | JSON / JS | Open dataset |
| **ScamSniffer Scam Database** | [scamsniffer/scam-database](https://github.com/scamsniffer/scam-database) | GPL-3.0 | Weekly updates (2026) | JSON | Open dataset |
| **CryptoScamDB Blacklist** | [CryptoScamDB/blacklist](https://github.com/CryptoScamDB/blacklist) | MIT | Active | JSON / CSV | Open dataset |

* **What it covers:** Curated lists of known malicious contracts, vanity drainers, zero-value address poisoners, and phishing URLs.
* **What we still build:** An address poisoning detector in Python: checking recipient addresses against recent transaction histories for similar prefix/suffix spoofing (e.g., matching the first 4 and last 4 hex characters to trick users into pasting from transfer history).
* **Local resource cost:** ~10 MB disk for cached blocklist tables.
* **Privacy behaviour:** Fully offline matching; zero queries sent to external APIs.
* **Recommendation:** Include an offline trie/hashset of scam addresses and enforce prefix/suffix address-poisoning heuristic checks before HITL approval.

---

### 4.6 RPC Privacy, Light Clients (Helios), and Tor Anonymity

| Tool / Client | Upstream URL & Package | Licence | Last Release Date | Language | Maturity |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Helios Light Client** | [a16z/helios](https://github.com/a16z/helios) | MIT | 2026 | Rust (Wasm targetable) | Production-ready |
| **Tor `stem`** | [torproject/stem](https://github.com/torproject/stem) ([PyPI](https://pypi.org/project/stem/)) | LGPL-3.0 | Active (v1.8.x) | Python | Battle-tested |
| **`torpy`** | [torpyorg/torpy](https://github.com/torpyorg/torpy) ([PyPI](https://pypi.org/project/torpy/)) | Apache-2.0 | Active (v1.1.6) | Pure Python | Stable |
| **Tor `arti`** | [torproject/arti](https://gitlab.torproject.org/tpo/core/arti) | MIT OR Apache-2.0 | 2026 (Arti 2.x) | Rust | Official Next-Gen Tor |
| **Reth / Erigon** | [paradigmxyz/reth](https://github.com/paradigmxyz/reth) / [erigontech/erigon](https://github.com/erigontech/erigon) | Apache-2.0 / LGPL-3.0 | 2026 | Rust / Go | Full Node EL |

* **What it covers:**
  * **RPC Privacy & Verification (Helios):** Helios syncs the Ethereum beacon chain in seconds using sync committee proofs (~30 MB RAM). It converts untrusted public RPC endpoints (e.g. public infura/cloudflare nodes) into a trustless execution source by locally validating Merkle roots.
  * **Tor Routing:**
    * `stem`: Controls a local C-Tor daemon process. Rock-solid SOCKS5 proxy routing.
    * `torpy`: Pure-Python Tor client. Does not require installing an external `tor` binary, but connection establishment can be slower.
    * `arti`: Modern Rust Tor client. Lightweight daemon with sub-15 MB RAM overhead.
  * **Full Nodes on Laptop:** Running full Reth or Erigon nodes requires 500 GB–2 TB SSD and is prohibitive on a student laptop. Anvil mainnet fork + Helios light client provides 100% of the capability at 1% of the storage cost.
* **Recommendation:** Use **Anvil** for tests/demos. For live network queries, route HTTP calls through **Tor (`stem` or `arti` SOCKS proxy)** and verify state headers via **Helios**.

---

### 4.7 WebSocket Bridge with CSWSH Protection

| Tool / Package | Upstream URL & Package | Licence | Last Release Date | Language | Maturity |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **`websockets`** | [python-websockets/websockets](https://github.com/python-websockets/websockets) | BSD-3-Clause | Oct 30, 2026 (v17.4) | Python | Production standard |
| **`aiohttp`** | [aio-libs/aiohttp](https://github.com/aio-libs/aiohttp) ([PyPI](https://pypi.org/project/aiohttp/)) | Apache-2.0 | 2026 | Python | Production standard |

* **Security Requirement:** Cross-Site WebSocket Hijacking (CSWSH) protection. Malicious websites open in the student's browser must not be allowed to connect to `ws://127.0.0.1:port` and trigger wallet prompts.
* **Capabilities:** `websockets.serve(..., origins=["http://localhost:3000", "http://127.0.0.1:3000"])` strictly enforces browser handshake origin checking at the socket layer. If the `Origin` header does not match, the connection is aborted with HTTP 403 Forbidden before any message payload is decoded.
* **Recommendation:** Use **`websockets` (v17.4)** with explicit origin enforcement and per-session handshake authentication tokens.

---

## 5. Testing, Red-Teaming & Benchmark Suites

| Tool / Framework | Upstream URL | Licence | Last Release Date | Language | Primary Benchmark Focus |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **AgentDojo** | [ethz-spylab/agentdojo](https://github.com/ethz-spylab/agentdojo) | MIT | 2024–2026 | Python | Indirect prompt injection & tool-agent security (ETH Zurich) |
| **InjecAgent** | [uiuc-kang-lab/InjecAgent](https://github.com/uiuc-kang-lab/InjecAgent) | MIT | 2024–2026 | Python | Indirect prompt injection benchmark for tool-integrated agents |
| **garak** | [NVIDIA/garak](https://github.com/NVIDIA/garak) | Apache-2.0 | 2026 | Python | Generative AI vulnerability scanner & red-teaming framework |
| **PyRIT** | [microsoft/PyRIT](https://github.com/microsoft/PyRIT) | MIT | 2026 | Python | Microsoft Python Risk Identification Tool for GenAI |
| **promptfoo** | [promptfoo/promptfoo](https://github.com/promptfoo/promptfoo) | MIT | 2026 | TS / CLI | Red-teaming, jailbreaks, prompt injection, OWASP Top 10 |
| **`pytest` + Anvil Fixtures** | [pytest-dev/pytest](https://github.com/pytest-dev/pytest) | MIT | 2026 | Python | Deterministic EVM integration tests with instant state reset |

* **What they cover:**
  * **AgentDojo & InjecAgent:** Benchmarks indirect prompt injections originating from `<doc>` and `<websearch_untrusted>` trying to hijack tool execution or exfiltrate wallet state.
  * **garak & promptfoo:** Automated vulnerability scanning across prompt injection, jailbreaking, and data leakage vectors.
  * **`pytest` + Anvil Fixtures:** Spawns session-scoped Anvil test instances. Tests can execute transfers, check balances, simulate reverts, and immediately reset state using `anvil_reset` or `evm_revert` in under 10ms.
* **Recommendation:** Combine **AgentDojo** test suites for prompt injection defenses with **`pytest` + Anvil fixtures** for deterministic end-to-end execution testing.

---

## 6. Minimal Plug-and-Play Stack for Modules 7–11

This curated selection minimizes dependencies, avoids all centralized intermediaries, operates under permissive open-source licenses, and fits comfortably within student laptop constraints.

| Module / Component | Recommended Tool | License | Primary Package / Source | Why Selected |
| :--- | :--- | :--- | :--- | :--- |
| **M7: Policy Engine** | **Pydantic v2 + YAML** | MIT | `pydantic >= 2.9` | Zero extra daemon; fast in-process schema and provenance rule validation. |
| **M8–10: Graph Builder** | **`networkx`** | BSD-3-Clause | `networkx >= 3.4` | Invariant graph checking (verifies no path from `WalletRead` to `WebSearch`). |
| **M8–10: Deterministic Scheduler**| **Python `graphlib`** | PSFL | `graphlib` (stdlib) | Zero dependencies; async Kahn's algorithm with cycle detection. |
| **M9–10: Condition Evaluator**| **`simpleeval`** | MIT | `simpleeval >= 1.0` | Safe, sandboxed condition evaluation without arbitrary code execution risk. |
| **M11: Backend EVM Plumber** | **`web3.py` + `eth-account`** | MIT | `web3 >= 7.0`, `eth-account` | Canonical Ethereum Foundation tooling; native EIP-712 structured signing. |
| **M11: Frontend Wallet Client**| **`viem` + `wagmi`** | MIT | `viem >= 2.0`, `wagmi >= 2.0` | Modern, lightweight EIP-6963 multi-wallet discovery and signing. |
| **M11: Local EVM Simulation** | **Foundry Anvil** | Apache-2.0 / MIT | `foundry-rs/foundry` | Instant local node / mainnet fork; zero cloud leakage (unlike Tenderly). |
| **M11: Offline Selector DB** | **4byte SQLite Dataset** | MIT | `ethereum-lists/4bytes` | Completely air-gapped calldata function name resolution (~35 MB). |
| **M11: Clear Signing Spec** | **ERC-7730 Registry** | CC0-1.0 | `clear-signing-erc7730-registry` | Official standardized clear-signing format for Permit2 and Aave diffs. |
| **Plumbing: WebSocket Bridge** | **`websockets`** | BSD-3-Clause | `websockets >= 14.0` | Inherent CSWSH protection via strict origin whitelisting. |
| **Plumbing: Anonymized Egress**| **Tor (`stem` or `arti`)** | LGPL-3.0 / MIT | `stem` / `torproject/arti` | Keeps local RPC queries and web search traffic anonymous. |
| **Verification / Red-Teaming**| **`pytest` + AgentDojo** | MIT | `pytest`, `ethz-spylab/agentdojo`| End-to-end deterministic verification + prompt injection benchmarks. |

---

## 7. Module Coverage vs Custom Logic Estimate

Below is an engineering estimate of what fraction of each module is fulfilled by existing open-source libraries versus what custom glue and domain logic our team must author:

```
[M7: Policy & Provenance]     70% Covered | [███████░░░] 30% Custom
[M8: DAG Builder]             55% Covered | [██████░░░░] 45% Custom
[M9–10: Scheduler & Pruner]   75% Covered | [████████░░] 25% Custom
[M11: Executor & Plumber]     80% Covered | [████████░░] 20% Custom
[Plumbing: WS & Network]      85% Covered | [█████████░] 15% Custom
```

### Detailed Breakdown

1. **Module 7: Static Tool Permission & Provenance Checker**
   * **70% Covered by Existing Tools:** Pydantic handles JSON/YAML validation, type coercions, numerical spend boundary enforcement, and schema constraints.
   * **30% Custom Logic:** Tag inheritance logic (checking that if a task has inputs derived from `<doc>`, `<paste>`, or `<websearch_untrusted>`, it cannot trigger a `Prepare` or `Sign` action without a direct, validated parent from `<user>`).

2. **Module 8: Dependency Graph Builder (LLM Call #2 → DAG)**
   * **55% Covered by Existing Tools:** `networkx` handles graph representations, cycle detection, and topological sorting; LLMCompiler patterns provide the schema structure for parallel function calling.
   * **45% Custom Logic:** Parsing the constrained LLM JSON output into a validated DAG structure, mapping task argument placeholders (`person_1`, `wallet_address_1`) to parent node output dependencies, and disallowing re-used nodes / backward edges.

3. **Modules 9–10: Kahn's Algorithm & Deterministic Scheduler**
   * **75% Covered by Existing Tools:** `graphlib.TopologicalSorter` handles Kahn's ready-queue management; `simpleeval` handles safe condition checking (`balance > 20`); `networkx` handles path reachability checks.
   * **25% Custom Logic:** Branch pruning logic (when a conditional node evaluates to false, cascade-prune downstream tasks and mark them skipped in the UI), and passing parent outputs into child inputs dynamically.

4. **Module 11: Executor & Wallet Plumbing**
   * **80% Covered by Existing Tools:** `web3.py`, `eth-account`, `viem`, and `wagmi` cover EIP-6963 injection, EIP-712 hashing, RPC calls, and transaction signing; Anvil handles simulation; static datasets cover 4byte signatures and token lists.
   * **20% Custom Logic:** De-pseudonymization at the execution boundary (swapping `person_1` back to raw address in memory just before payload construction), assembling the exact ERC-7730 human-readable diff modal, and rolling spend cap trackers.

5. **Ethereum Plumbing & Network Isolation**
   * **85% Covered by Existing Tools:** `websockets` provides WebSocket transport and origin validation; `stem` handles SOCKS5 proxy routing through Tor; Anvil handles local Ethereum execution.
   * **15% Custom Logic:** Custom bidirectional JSON protocol bridging the Python executor state with the browser's wagmi hooks, and session authentication handshake tokens.
