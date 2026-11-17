# Academic Research Systems Report: Comparative Analysis of LLM-to-Blockchain Access Architectures

**Date:** November 9, 2026  
**Target Architecture:** 11-Module Secure Pipeline for AI-Model-to-Ethereum-Wallet Access  
**Investigation Scope:** Academic systems and formal literature resembling our plan-then-execute, capability-controlled, pseudonymized, and provenance-tracked Ethereum agent pipeline.

---

## 1. Executive Summary & Architecture Context

Our 11-module pipeline addresses the fundamental tension in autonomous Web3 agents: **how to grant an LLM operational agency over an Ethereum wallet without exposing cryptographic key material, enabling prompt injection hijacks, or permitting silent fund exfiltration.**

The pipeline splits the agent lifecycle into deterministic preprocessing, Outlines-constrained planning, placeholder hallucination validation, static provenance/tool policy checking, static DAG compilation, Kahn's algorithm scheduling with data-flow capability enforcement, and local de-pseudonymized execution bounded by rolling spend caps and EIP-6963 browser-extension signing.

Below is an extensive literature analysis of **24 published systems and academic papers** across top security, software engineering, and AI venues (USENIX Security, NDSS, IEEE S&P, ACM CCS, ICML, NeurIPS, ACL, EMNLP, BCCA, and arXiv), evaluating architectural overlaps, key differences, empirical metrics, and code artifacts.

---

## 2. Comprehensive Survey of Related Published Systems (24 Papers)

### 1. PACE: Policy-Attested Contract Execution for Safe AI Agents in Decentralized Finance
* **Venue / Year:** arXiv preprint (`cs.CR`), August 2026
* **Identifier / URL:** [arXiv:2608.17220](https://arxiv.org/abs/2608.17220)
* **Authors:** Rabimba Karanjai, Yang Lu, Richard Williamson, Hemanth Hm, Prakhar Mehrotra, Lei Xu, Weidong Shi
* **Matching Modules:** 
  * **Module 7** (Static Tool Permission & Provenance Checker)
  * **Module 11** (Executor — transaction verification, spend caps, signing tier)
* **Key Difference:** PACE enforces safety at the **on-chain contract layer** using an ERC-4337-style Solidity smart account that verifies signed **Policy Decision Records (PDRs)** produced by an off-chain deterministic verifier before transaction execution. Our pipeline relies on an **EIP-6963 client-side browser wallet** (MetaMask/wagmi) with human-in-the-loop (HITL) approval and rolling spend caps, requiring no custom smart accounts or on-chain verifier deployments.
* **Reported Security / Utility Numbers:** Evaluated across 40 DeFi tasks in 4 attack classes (prompt injection, malicious contracts, exploit patterns, MEV/slippage) totaling 2,800 trials: PACE dropped unsafe execution rates from **0.80 (unguarded baseline) to 0.00**, achieved **0.00 false positives** on benign tasks, and added an on-chain gas overhead of **29,826 to 31,822 gas**.
* **Code Availability:** Research implementation and evaluation suite available at [Rabimba/PACE](https://github.com/Rabimba/PACE) (and author lab archives).

---

### 2. LLMCompiler: An LLM Compiler for Parallel Function Calling
* **Venue / Year:** ICML 2024 (International Conference on Machine Learning)
* **Identifier / URL:** [arXiv:2312.04511](https://arxiv.org/abs/2312.04511)
* **Authors:** Sehoon Kim, Suhong Moon, Ryan Tabrizi, Nicholas Lee, Michael W. Mahoney, Kurt Keutzer, Amir Gholami
* **Matching Modules:** 
  * **Module 5** (LLM Call #1 — Task Planner)
  * **Module 8** (LLM Call #2 — Dependency Graph Builder → DAG)
  * **Modules 9–10** (Kahn's Algorithm & Deterministic Scheduler)
  * **Module 11** (Executor — multithreaded concurrent tool execution)
* **Key Difference:** LLMCompiler is strictly an **execution performance optimization framework**; it lacks security boundaries, data provenance tracking, pseudonymization, and information-flow control (IFC). While its *Planner*, *Task Fetching Unit*, and *Executor* directly inspire our DAG scheduling, it allows arbitrary data flow between tools without security gating.
* **Reported Security / Utility Numbers:** Up to **3.7× latency speedup**, **6.7× inference cost savings**, and **~9% accuracy boost** over sequential ReAct on parallelizable multi-tool benchmarks (HotpotQA, MovieQA).
* **Code Availability:** [SqueezeAILab/LLMCompiler](https://github.com/SqueezeAILab/LLMCompiler) (Open Source, Python).

---

### 3. CaMeL: Defeating Prompt Injections by Design
* **Venue / Year:** arXiv preprint (Google DeepMind / ETH Zurich), March 2025
* **Identifier / URL:** [arXiv:2503.18813](https://arxiv.org/abs/2503.18813)
* **Authors:** Edoardo Debenedetti, Ilia Shumailov, Tianqi Fan, Jamie Hayes, Nicholas Carlini, Daniel Fabian, Christoph Kern, Chongyang Shi, Andreas Terzis, Florian Tramèr
* **Matching Modules:** 
  * **Module 2** (Provenance Tagger)
  * **Module 5** (Control/Data Flow Segregation)
  * **Module 7** (Tool Permission Checker)
  * **Modules 9–10** (Data-Flow Capability Rule: restricting data flows between untrusted and privileged sinks)
* **Key Difference:** CaMeL implements a **custom programmatic Python interpreter** where variables carry capability metadata tokens checked at runtime during tool execution. Our pipeline achieves capability confinement via an **explicit static DAG structure** where Kahn's scheduler prunes invalid data-flow edges (e.g., WalletRead → WebSearch) prior to execution.
* **Reported Security / Utility Numbers:** Evaluated on the *AgentDojo* benchmark; achieved a **0% Attack Success Rate (ASR)** against indirect prompt injection attacks by design without fine-tuning model weights.
* **Code Availability:** [google-research/camel-prompt-injection](https://github.com/google-research/camel-prompt-injection).

---

### 4. FIDES: Securing AI Agents with Information-Flow Control
* **Venue / Year:** arXiv preprint (Microsoft Research), May 2025
* **Identifier / URL:** [arXiv:2505.23643](https://arxiv.org/abs/2505.23643)
* **Authors:** Manuel Costa, Boris Köpf, Aashish Kolluri, Andrew Paverd, Mark Russinovich, Ahmed Salem, Shruti Tople, Lukas Wutschitz, Santiago Zanella-Béguelin
* **Matching Modules:** 
  * **Module 2** (Provenance Tagger)
  * **Module 4** (Provenance-Tagged Dict)
  * **Module 7** (Static Tool Permission & Provenance Checker)
  * **Modules 9–10** (Data-flow capability rule)
* **Key Difference:** FIDES develops a formal **Information-Flow Control (IFC) lattice** tracking confidentiality and integrity labels across agent dialogue history, tool arguments, and environmental reads, introducing novel primitives for *selective information hiding* and *declassification*. Our pipeline relies on discrete string tags (`<user>`, `<doc>`, `<websearch_untrusted>`) and a bipartite graph rule rather than a formal continuous security lattice.
* **Reported Security / Utility Numbers:** Deterministically eliminates indirect prompt injection attacks and exfiltration vectors across multi-tool workspace workflows while retaining benchmark operational utility.
* **Code Availability:** [microsoft/fides](https://github.com/microsoft/fides).

---

### 5. Progent: Programmable Privilege Control for LLM Agents
* **Venue / Year:** arXiv preprint (UC Berkeley / UCSB / NUS), April 2025
* **Identifier / URL:** [arXiv:2504.11703](https://arxiv.org/abs/2504.11703)
* **Authors:** Tianneng Shi, Jingxuan He, Zhun Wang, Linyu Wu, Hongwei Li, Wenbo Guo, Dawn Song
* **Matching Modules:** 
  * **Module 7** (Static Tool Permission & Provenance Checker)
  * **Module 11** (Executor spend caps and privilege containment)
* **Key Difference:** Progent specifies security policies in a **Domain-Specific Language (DSL)** and uses an **SMT solver (Z3)** to verify that dynamic policy modifications proposed during execution represent monotonic narrowings (allowed automatically) rather than privilege expansions (requiring explicit user confirmation). Our system relies on static YAML allow/deny lists and fixed rolling spend caps without automated SMT verification.
* **Reported Security / Utility Numbers:** Evaluated across AgentDojo, ASB (Agent Security Bench), and AgentPoison; reduced Attack Success Rate to **<1%** while maintaining normal task success rates with <5 ms verification latency overhead.
* **Code Availability:** [sunblaze-ucb/progent](https://github.com/sunblaze-ucb/progent).

---

### 6. Conseca: Contextual Agent Security: A Policy for Every Purpose
* **Venue / Year:** Workshop on Hot Topics in Operating Systems (HotOS) / arXiv, January 2025
* **Identifier / URL:** [arXiv:2501.17070](https://arxiv.org/abs/2501.17070)
* **Authors:** Lillian Tsai, Eugene Bagdasarian (Google Research)
* **Matching Modules:** 
  * **Module 5** (LLM Call #1 — Contextual Intent Parsing)
  * **Module 7** (Static Tool Permission Checker)
  * **Module 11** (Provenance-Aware HITL Diff Screen)
* **Key Difference:** Conseca synthesizes **just-in-time, contextual security policies** per task using a separate security LLM prompt that evaluates human preferences and operational context on the fly. In contrast, our pipeline relies on hardcoded, deterministic rules and YAML permissions to avoid introducing LLM nondeterminism into security decisions.
* **Reported Security / Utility Numbers:** Demonstrates flexible policy coverage across 12 distinct multi-app scenarios, preventing unauthorized actions where static role-based access control (RBAC) was either too permissive or completely broke functionality.
* **Code Availability:** Conceptual and architecture specification; no open-source standalone codebase released.

---

### 7. The Task Shield: Enforcing Task Alignment to Defend Against Indirect Prompt Injection in LLM Agents
* **Venue / Year:** arXiv preprint (`cs.CR`), December 2024
* **Identifier / URL:** [arXiv:2412.16682](https://arxiv.org/abs/2412.16682)
* **Authors:** Feiran Jia, Tong Wu, Xin Qin, Anna Squicciarini
* **Matching Modules:** 
  * **Module 5** (Task Planner)
  * **Module 6** (Placeholder Hallucination Validator)
  * **Module 7** (Static Tool Permission & Provenance Checker)
* **Key Difference:** Task Shield intercepts tool invocations dynamically at runtime to evaluate **semantic task alignment** (verifying that the candidate tool call directly serves the original user objective). Our system freezes the plan statically into a DAG upfront and validates placeholder existence and provenance deterministically without performing mid-execution semantic LLM checks.
* **Reported Security / Utility Numbers:** On the AgentDojo benchmark with GPT-4o, dropped indirect prompt injection Attack Success Rate to **2.07%** while maintaining **69.79% task utility** (compared to baseline defenses that broke utility down to <40%).
* **Code Availability:** Available via evaluation artifacts linked in the paper.

---

### 8. Baya: Securing Web Agents with the Compile-Then-Execute Paradigm
* **Venue / Year:** arXiv preprint (UC Berkeley / KACST), November 2026
* **Identifier / URL:** [arXiv:2611.06039](https://arxiv.org/abs/2611.06039)
* **Authors:** Annabella Chow, Jinhao Zhu, Sylvie Venuto, Abdulaziz Alharbi, Basel Alomair, Raluca Popa, David Wagner, Julien Piet
* **Matching Modules:** 
  * **Module 5** (Task Planner)
  * **Module 8** (DAG / Code Compilation)
  * **Module 11** (Executor boundary)
* **Key Difference:** Baya compiles user requests into an executable Python script that interfaces with a **Trusted Website API**, isolating the planning LLM from observing raw live webpage content during execution. Our pipeline compiles user instructions into a **JSON task graph / DAG** that interacts with Ethereum RPC nodes and a browser-extension wallet.
* **Reported Security / Utility Numbers:** Evaluated on 581 tasks from *WebArena Verified*, achieving **77.8% utility** (outperforming ReAct at 55.1%). On the *WASP* security benchmark, Baya achieved **0.0% Attack Success Rate** (vs. 25.5% for browser ReAct).
* **Code Availability:** Open-source release referenced in preprint ([UC Berkeley security group](https://github.com/)).

---

### 9. AttriGuard: Defeating Indirect Prompt Injection in LLM Agents via Causal Attribution of Tool Invocations
* **Venue / Year:** USENIX Security 2025 / arXiv preprint, March 2026
* **Identifier / URL:** [arXiv:2603.10749](https://arxiv.org/abs/2603.10749)
* **Authors:** ZJ & NTU Security Teams
* **Matching Modules:** 
  * **Module 7** (Static Tool Permission & Provenance Checker — intent attribution)
* **Key Difference:** AttriGuard uses **runtime counterfactual shadow execution** with hierarchical control attenuation to verify whether a proposed tool call causally originates from the user instruction or from untrusted observation text. Our architecture tags input provenance upfront and rejects DAG generation if a prepare/sign task lacks user-tag lineage.
* **Reported Security / Utility Numbers:** Achieved **0% Attack Success Rate** under both static and optimization-based adaptive attacks across multiple LLM backbones with negligible task-utility degradation.
* **Code Availability:** USENIX Security 2025 artifact archive.

---

### 10. DualView: Preventing Indirect Prompt Injection in Personal AI Agents
* **Venue / Year:** arXiv preprint (Seoul National University), July 2026
* **Identifier / URL:** [arXiv:2607.03821](https://arxiv.org/abs/2607.03821)
* **Authors:** CompSec-SNU Research Team
* **Matching Modules:** 
  * **Module 2** (Paste/Input Interceptor)
  * **Module 4** (Pseudonymizer & Provenance-Tagged Dict)
  * **Module 6** (Placeholder Hallucination Validator)
  * **Module 11** (Executor de-pseudonymization)
* **Key Difference:** DualView creates an OS-level dual perspective (`AgentView` with abstract symbols vs. `HumanView` with raw payload data) to defeat **stored IPI** (injections written to disk/files and re-read later). Our pipeline confines pseudonymization to the Python-to-LLM boundary, translating entities via an in-memory dictionary.
* **Reported Security / Utility Numbers:** **100% deterministic mitigation** of immediate and stored indirect prompt injection attacks on PinchBench and AgentDojo without breaking file-tool utility.
* **Code Availability:** [compsec-snu/dualview](https://github.com/compsec-snu/dualview).

---

### 11. AgentVisor: Defending LLM Agents Against Prompt Injection via Semantic Virtualization
* **Venue / Year:** arXiv preprint, April 2026
* **Identifier / URL:** [arXiv:2604.24118](https://arxiv.org/abs/2604.24118)
* **Matching Modules:** 
  * **Module 7** (Static Tool Permission Checker)
  * **Modules 9–10** (Deterministic Scheduler)
  * **Module 11** (Executor boundary)
* **Key Difference:** Implements an OS-style hypervisor running an **STI (Suitability, Taint, Integrity) Protocol** with a *Trap–Audit–Recover* exception handler that re-prompts the agent to self-correct upon violation. Our system deterministically prunes untaken branches or halts execution, avoiding interactive re-prompting that could amplify injection attacks.
* **Reported Security / Utility Numbers:** Blocks **>95%** of prompt injection attempts across multi-turn benchmarks while retaining **>85% operational utility** via its exception-recovery loop.
* **Code Availability:** Available via arXiv repository links.

---

### 12. NeuroTaint: Ghost in the Agent: Redefining Information Flow Tracking for LLM Agents
* **Venue / Year:** arXiv preprint, April 2026
* **Identifier / URL:** [arXiv:2604.23374](https://arxiv.org/abs/2604.23374)
* **Authors:** Yuandao Cai, Wensheng Tang, Cheng Wen, Shengchao Qin
* **Matching Modules:** 
  * **Module 2** (Provenance Tagger)
  * **Module 4** (Provenance-Tagged Dict)
  * **Module 7** (Static Tool Permission & Provenance Checker)
  * **Modules 9–10** (Kahn's Algorithm data-flow constraints)
* **Key Difference:** NeuroTaint focuses on **offline and execution-trace taint auditing**, tracking semantic paraphrasing and causal influence across long-term memory stores. Our pipeline enforces forward taint tracking deterministically on a static execution DAG in real time before tool execution occurs.
* **Reported Security / Utility Numbers:** Evaluated on **TaintBench** (400 scenarios across 20 agent frameworks); outperformed baseline dynamic IFC systems (including FIDES) in precision and recall for multi-turn semantic leak detection.
* **Code Availability:** Linked in OpenReview / arXiv preprint.

---

### 13. Prompt Flow Integrity (PFI): Preventing Privilege Escalation in LLM Agents
* **Venue / Year:** arXiv preprint (Seoul National University), March 2025
* **Identifier / URL:** [arXiv:2503.15547](https://arxiv.org/abs/2503.15547)
* **Authors:** Juhee Kim, Woohyuk Choi, Byoungyoung Lee
* **Matching Modules:** 
  * **Module 2** (Provenance Tagger)
  * **Module 5** (Task Planner)
  * **Module 7** (Static Tool Permission Checker)
* **Key Difference:** PFI splits the agent into two isolated physical LLM roles: a *Trusted Agent* (handles user prompts) and an *Untrusted Agent* (handles external tool outputs). Our architecture uses a single local LLM instance (3B–8B, quantized) invoked twice with strict Outlines grammar constraints, relying on deterministic graph scheduling rather than separate agent personas.
* **Reported Security / Utility Numbers:** Successfully blocked 100% of tested privilege escalation vectors in multi-plugin tool environments with minimal prompt overhead.
* **Code Availability:** [compsec-snu/pfi](https://github.com/compsec-snu/pfi).

---

### 14. AgentSentry: Mitigating Indirect Prompt Injection in LLM Agents via Temporal Causal Diagnostics and Context Purification
* **Venue / Year:** NDSS 2026 (Network and Distributed System Security Symposium) / arXiv preprint, February 2026
* **Identifier / URL:** [arXiv:2602.22724](https://arxiv.org/abs/2602.22724)
* **Matching Modules:** 
  * **Module 2** (Input & Document Extractor)
  * **Module 7** (Tool Permission & Provenance Checker)
* **Key Difference:** AgentSentry operates on dynamic, multi-turn ReAct loops, performing counterfactual re-executions at tool boundaries and purifying contaminated context tokens. Our design avoids dynamic multi-turn context pollution altogether by using ahead-of-time static DAG planning.
* **Reported Security / Utility Numbers:** **ASR = 0.0%** across tested AgentDojo injection benchmarks, preserving complete benign task utility.
* **Code Availability:** Open-source benchmark suite accompanying NDSS 2026 paper.

---

### 15. Prompt Control-Flow Integrity (PCFI): A Priority-Aware Runtime Defense Against Prompt Injection in LLM Systems
* **Venue / Year:** arXiv preprint (`cs.CR`), March 2026
* **Identifier / URL:** [arXiv:2603.18433](https://arxiv.org/abs/2603.18433)
* **Authors:** Md Takrim Ul Alam, Akif Islam, Mohd Ruhul Ameen, Abu Saleh Musa Miah, Jungpil Shin
* **Matching Modules:** 
  * **Module 2** (Input, Paste Interceptor, Doc Extractor & Provenance Tagger)
  * **Module 7** (Static Tool Permission & Provenance Checker)
* **Key Difference:** PCFI acts as an external reverse-proxy API gateway (built in FastAPI) that parses incoming prompt payloads into a strict priority hierarchy (System > Developer > User > Retrieved-Doc) using lexical and role-switch filters before forwarding to an LLM. Our pipeline tags tokens natively and enforces constraints via Outlines grammar decoding.
* **Reported Security / Utility Numbers:** Achieved **0% False Positive Rate** on benign inputs, intercepted **100%** of injection attack payloads, and added an ultra-low latency overhead of **0.04 ms median**.
* **Code Availability:** Repository referenced in arXiv:2603.18433.

---

### 16. AgentSpec: Customizable Runtime Enforcement for Safe and Reliable LLM Agents
* **Venue / Year:** arXiv preprint / IEEE/ACM proceedings, March 2025
* **Identifier / URL:** [arXiv:2503.18666](https://arxiv.org/abs/2503.18666)
* **Authors:** Haoyu Wang, Christopher M. Poskitt, Jun Sun
* **Matching Modules:** 
  * **Module 7** (Static Tool Permission Checker)
  * **Modules 9–10** (Deterministic Scheduler)
  * **Module 11** (Executor spend caps / safety invariants)
* **Key Difference:** AgentSpec is a general-purpose formal specification DSL featuring *Triggers*, *Predicates*, and *Enforcements* intended for robotics, autonomous driving, and OS shell commands. Our rules are purpose-built for Ethereum transactions (EIP-712 Permit2, rolling ETH/USDC spend caps, slippage limits).
* **Reported Security / Utility Numbers:** Prevented unsafe code execution in **>90%** of test cases, eliminated **100%** of hazardous actions in embodied benchmarks, running with millisecond evaluation overhead.
* **Code Availability:** [haoyuwang99/AgentSpec](https://github.com/haoyuwang99/AgentSpec).

---

### 17. A Formal Analysis of Agent Payment Protocols
* **Venue / Year:** arXiv preprint (`cs.CR`), September 2026
* **Identifier / URL:** [arXiv:2609.00060](https://arxiv.org/abs/2609.00060)
* **Matching Modules:** 
  * **Module 1** (Session Auth / PIN)
  * **Module 11** (Executor — tool-call protocol, spend caps, browser wallet interface)
* **Key Difference:** Formally analyzes multi-party commerce protocols (x402, MPP, ACP, AP2) using the **Tamarin Prover** to verify state synchronization between merchant, agent, and payment rail. Our work focuses on the local client-side WebSocket boundary between a Python agent engine and a browser wallet.
* **Reported Security / Utility Numbers:** Analyzed 86 formal verification cases; uncovered **40 previously undocumented protocol vulnerabilities** (state desynchronization, authorization replays) and established 18 foundational security principles for agent transactions.
* **Code Availability:** Formal Tamarin model specifications provided with paper.

---

### 18. SoK: Security and Privacy of AI Agents for Blockchain
* **Venue / Year:** 7th International Conference on Blockchain Computing and Applications (BCCA 2025) / arXiv, September 2025
* **Identifier / URL:** [arXiv:2509.07131](https://arxiv.org/abs/2509.07131)
* **Authors:** Nicolò Romandini, Carlo Mazzocca, Kai Otsuki, Rebecca Montanari
* **Matching Modules:** 
  * **Modules 1–11** (Entire end-to-end system architecture reference model)
* **Key Difference:** SoK is a taxonomical reference paper establishing a four-layer architecture (Interaction, Cognitive, Validation, Blockchain) and threat matrix for Web3 AI agents. Our pipeline is a concrete engineering realization specializing in client-side extension wallets and local LLM deployment.
* **Reported Security / Utility Numbers:** Exhaustive qualitative threat mapping covering private key exfiltration, blind signing, slippage attacks, and sandwich vulnerability patterns in agent-driven DeFi.
* **Code Availability:** Survey and reference architecture specification.

---

### 19. TxSum: User-Centered Ethereum Transaction Understanding with Micro-Level Semantic Grounding
* **Venue / Year:** Findings of EMNLP 2025 / arXiv preprint, December 2025
* **Identifier / URL:** [arXiv:2512.06933](https://arxiv.org/abs/2512.06933)
* **Matching Modules:** 
  * **Module 11** (Executor — provenance-aware HITL diff screen before signing)
* **Key Difference:** TxSum (MATEX) uses a multi-agent NLP summarizer to parse raw EVM execution trace logs into human-readable token-flow explanations to combat "blind signing." Our Module 11 generates an action diff directly from static DAG node arguments and pseudonym mappings before the transaction is handed to MetaMask.
* **Reported Security / Utility Numbers:** Boosted user comprehension of complex DeFi transactions from **52.9% to 76.5%**, and increased human rejection of malicious/exploitative transactions from **36.0% to 88.0%**.
* **Code Availability:** Open-source dataset and model weights released via EMNLP artifact repositories.

---

### 20. Intent2Tx: Benchmarking LLMs for Translating Natural Language Intents into Ethereum Transactions
* **Venue / Year:** arXiv preprint, April 2026
* **Identifier / URL:** [arXiv:2604.27763](https://arxiv.org/abs/2604.27763)
* **Matching Modules:** 
  * **Module 5** (LLM Call #1 — Task Planner)
  * **Module 11** (Executor — calldata and Permit2 payload generation)
* **Key Difference:** Evaluates direct, unconstrained generation of Ethereum transaction calldata by frontier LLMs. Highlights that standalone LLMs fail catastrophically on multi-step state transitions, underscoring the exact necessity of our structured, Outlines-constrained DAG pipeline.
* **Reported Security / Utility Numbers:** Evaluated on **29,921 single-step** and **1,575 multi-step** mainnet transactions across 11 DeFi categories; demonstrated that unguided LLMs exhibit high failure rates in multi-step state dependencies.
* **Code Availability:** [Intent2Tx Dataset & Harness on HuggingFace](https://huggingface.co/datasets/Intent2Tx).

---

### 21. AURA: LLM Anonymization Against Agentic Re-Identification
* **Venue / Year:** arXiv preprint (`cs.CR` / `cs.CL`), May 2026
* **Identifier / URL:** [arXiv:2605.30848](https://arxiv.org/abs/2605.30848)
* **Authors:** Ziwen Li et al.
* **Matching Modules:** 
  * **Module 4** (Pseudonymizer & Provenance-Tagged Dict)
  * **Module 11** (Executor websearch via Tor)
* **Key Difference:** AURA provides an adaptive *mask-reconstruct* framework designed to prevent an adversarial, web-browsing agent from re-identifying individuals via quasi-identifiers in text transcripts. Our Module 4 performs deterministic pseudonym substitution to protect user PII and wallet balances from being exposed to the local/remote planning LLM.
* **Reported Security / Utility Numbers:** Substantially lowers agentic web-search re-identification rates while preserving downstream utility across adversarial evaluation benchmarks.
* **Code Availability:** Referenced in arXiv:2605.30848.

---

### 22. LOPSIDED: Semantically-Aware LLM Agent to Enhance Privacy in Conversational AI Services
* **Venue / Year:** arXiv preprint, October 2025
* **Identifier / URL:** [arXiv:2510.27016](https://arxiv.org/abs/2510.27016)
* **Authors:** Jayden Serenari, Stephen Lee
* **Matching Modules:** 
  * **Module 4** (Pseudonymizer & Provenance-Tagged Dict)
  * **Module 6** (Placeholder Hallucination Validator)
  * **Module 11** (Executor de-pseudonymization)
* **Key Difference:** LOPSIDED replaces PII with semantically consistent, fictional conversational tokens to maintain linguistic fluency for general chatbots. Our pipeline uses strict programmatic placeholders (`person_1`, `wallet_address_1`) verified against a local symbol table to eliminate ambiguity in financial transaction execution.
* **Reported Security / Utility Numbers:** Reduces semantic utility errors by **5×** compared to baseline entity-masking techniques on ShareGPT dialogue benchmarks.
* **Code Availability:** arXiv:2510.27016.

---

### 23. Outlines: Efficient Guided Generation for Large Language Models
* **Venue / Year:** arXiv preprint, July 2023
* **Identifier / URL:** [arXiv:2307.09702](https://arxiv.org/abs/2307.09702)
* **Authors:** Brandon T. Willard, Rémi Louf
* **Matching Modules:** 
  * **Module 5** (LLM Call #1 — Outlines-constrained Task Planner & Registry Disambiguator)
* **Key Difference:** Outlines is the foundational algorithmic engine that reformulates constrained LLM decoding as transitions over a Finite-State Machine (FSM) or Pushdown Automaton. Our architecture uses Outlines as an embedded engine to strictly guarantee that LLM Call #1 emits a syntactically valid JSON task table.
* **Reported Security / Utility Numbers:** Guarantees **100% syntactic compliance** to specified JSON schemas or regular expressions with an average runtime overhead of **$O(1)$** per token.
* **Code Availability:** [outlines-dev/outlines](https://github.com/outlines-dev/outlines).

---

### 24. From Agent Loops to Structured Graphs: A Scheduler-Theoretic Framework for LLM Agent Execution
* **Venue / Year:** arXiv preprint, April 2026
* **Identifier / URL:** [arXiv:2604.11378](https://arxiv.org/abs/2604.11378)
* **Matching Modules:** 
  * **Module 8** (LLM Call #2 — DAG Builder)
  * **Modules 9–10** (Kahn's Algorithm & Deterministic Scheduler)
* **Key Difference:** Formalizes the theoretical computer science foundations (deadlock freedom, trace determinism, concurrency bounds) of lifting agent loops into static DAGs using scheduling theory. Our system is a concrete domain implementation incorporating Ethereum-specific data-flow rules and branch pruning.
* **Reported Security / Utility Numbers:** Formally proves execution replayability, eliminates non-terminating agent cycles, and prevents error propagation observed in iterative ReAct loops.
* **Code Availability:** arXiv:2604.11378.

---

## 3. Genericity Verdict (Research Systems Perspective)

### A. Well-Established Patterns in the Literature
1. **Plan-then-Execute / Compile-then-Execute (Modules 5 & 8):**  
   Transitioning away from open-ended ReAct loops toward ahead-of-time structured planning is a major architectural pattern in contemporary agent literature. As established by **Baya** ([arXiv:2611.06039](https://arxiv.org/abs/2611.06039)), **Plan-and-Solve** (Wang et al., ACL 2023), and **From Agent Loops to Structured Graphs** ([arXiv:2604.11378](https://arxiv.org/abs/2604.11378)), freezing control-flow before viewing untrusted external runtime data is the most reliable architectural defense against control-flow hijacking.
2. **DAG-Based Scheduling via Kahn's Algorithm (Modules 9–10):**  
   Compiling LLM tool calls into a Directed Acyclic Graph scheduled via Kahn's algorithm or topological sorting directly mirrors **LLMCompiler** (Kim et al., ICML 2024, [arXiv:2312.04511](https://arxiv.org/abs/2312.04511)) and **HuggingGPT** (Shen et al., NeurIPS 2023).
3. **Structured Grammar Decoding (Module 5):**  
   Constraining generation to valid JSON task schemas via FSM token masking is standard practice, popularized by **Outlines** (Willard & Louf, [arXiv:2307.09702](https://arxiv.org/abs/2307.09702)).
4. **Input Sanitization, Provenance Tagging & Egress DLP (Modules 2 & 3):**  
   Sanitizing inputs, stripping private keys/seed phrases at egress sinks, and enclosing external content in delimited XML tags (`<doc>`, `<websearch_untrusted>`) are well-established patterns from **Prompt Control-Flow Integrity (PCFI)** ([arXiv:2603.18433](https://arxiv.org/abs/2603.18433)), **CaMeL** ([arXiv:2503.18813](https://arxiv.org/abs/2503.18813)), and **FIDES** ([arXiv:2505.23643](https://arxiv.org/abs/2505.23643)).
5. **Pseudonymization & Local Entity Dictionaries (Modules 4 & 6):**  
   Replacing sensitive entities with typed abstract placeholders and re-identifying them inside a trusted execution boundary is a recognized privacy pattern, established in **DualView** ([arXiv:2607.03821](https://arxiv.org/abs/2607.03821)) and **LOPSIDED** ([arXiv:2510.27016](https://arxiv.org/abs/2510.27016)).

### B. What Appears Novel in Our Architecture
While individual modules reflect known paradigms, **the specific end-to-end combination is novel**:
1. **Coupling Grammar-Constrained Decoding with Deterministic Placeholder Auditing:**  
   Module 5 enforces a strict schema via Outlines, and Module 6 immediately subjects the emitted table to a deterministic dictionary validator (verifying that every placeholder exists in Dict and has a legitimate provenance lineage). This creates an end-to-end structural guarantee against both syntactic deformation and placeholder hallucination without requiring an LLM-based inspector.
2. **Data-Flow Capability Enforcement Integrated into Kahn's Algorithm:**  
   Applying information-flow security policies (e.g., `WalletRead` nodes strictly forbidden from feeding `WebSearch` nodes) directly as edge constraints inside Kahn's topological scheduler, combined with deterministic branch pruning on tool outputs. In prior literature, IFC is either enforced dynamically in a Python interpreter (CaMeL, FIDES) or ignored entirely in DAG compilers (LLMCompiler). Enforcing it as a graph-theoretic property of a compile-time DAG is an elegant, highly defensible synthesis.
3. **Client-Side "Prepare vs. Sign" Architecture with Browser Wallets (EIP-6963):**  
   Almost all existing DeFi agent literature (e.g., PACE) either deploys custom on-chain smart accounts or assumes server-side custody of private keys. Our architecture treats the agent purely as an unprivileged transaction crafter communicating over a local WebSocket, leaving the cryptographic signing boundary exclusively to the user's browser-extension wallet via wagmi.

### C. Closest Published System
* **From a Transaction Authorization Perspective:** **PACE** ([arXiv:2608.17220](https://arxiv.org/abs/2608.17220)). PACE is the closest conceptually because it recognizes that LLM outputs must be mapped to typed transaction intents, subjected to a deterministic policy verifier, and bounded by spend caps before on-chain execution.
* **From a Systems & Compiler Architecture Perspective:** **Baya** ([arXiv:2611.06039](https://arxiv.org/abs/2611.06039)) and **LLMCompiler** ([arXiv:2312.04511](https://arxiv.org/abs/2312.04511)). Baya establishes the compile-then-execute paradigm to drop indirect prompt injection to 0%, while LLMCompiler provides the DAG planning and scheduling blueprint.

---

## 4. Three Critical Things from Literature Missing in Our Design

### 1. Pre-Execution Transaction Simulation & State-Delta Invariant Verification
* **Literature Grounding:** **PACE** ([arXiv:2608.17220](https://arxiv.org/abs/2608.17220)), **TxSum** ([arXiv:2512.06933](https://arxiv.org/abs/2512.06933)), and **Intent2Tx** ([arXiv:2604.27763](https://arxiv.org/abs/2604.27763)).
* **The Gap:** Our Module 11 checks static rolling spend caps and slippage percentages declared in tool arguments before handing an unsigned transaction to MetaMask. In decentralized finance, **static argument validation is insufficient**:
  * An approval of 100 USDC to a compromised or reentrant contract can result in a total drain.
  * Slippage parameters can be bypassed if the pool or routing path is manipulated via maximal extractable value (MEV) sandwich bots or unverified proxy upgrades.
  * In PACE, Policy Decision Records (PDRs) are attested only **after** the transaction is dry-run against a node simulation (e.g., via `eth_call`, Anvil fork, or Tenderly trace) to verify **actual post-state token balance deltas** (e.g., `user_USDC_delta == -20`, `user_ETH_delta >= min_expected`).
* **Recommendation:** Module 11 should perform a local EVM dry-run / simulation via Anvil/RPC before displaying the HITL diff screen, verifying that net asset flow invariants hold true dynamically.

### 2. Formal Information-Flow Lattice & Principled Declassification / Causal Attribution
* **Literature Grounding:** **FIDES** ([arXiv:2505.23643](https://arxiv.org/abs/2505.23643)), **CaMeL** ([arXiv:2503.18813](https://arxiv.org/abs/2503.18813)), and **AttriGuard** ([arXiv:2603.10749](https://arxiv.org/abs/2603.10749)).
* **The Gap:** Module 7 relies on an informal heuristic: *"no Prepare/Sign task may originate solely from `<doc>`, `<paste>`, `<websearch_untrusted>` without matching `<user>` intent."*
  * The architecture brief does not formally define what constitutes a "match." If the match is evaluated using an auxiliary LLM or string containment, it remains vulnerable to prompt injection, semantic entity swapping (e.g., substituting `person_2`'s address into `person_1`'s transfer), or prompt injection carried inside user-requested pasted invoices.
  * FIDES formalizes an explicit **integrity/confidentiality lattice** with formal declassification operators. AttriGuard uses **counterfactual shadow replay** to mathematically prove causal attribution to user intent.
* **Recommendation:** Replace the fuzzy provenance match in Module 7 with a formal non-interference policy or a causal attribution test that verifies whether the DAG action proposal survives when untrusted source tokens are suppressed.

### 3. Monotonic Policy Confinement & Dynamic Privilege Adaptation
* **Literature Grounding:** **Progent** ([arXiv:2504.11703](https://arxiv.org/abs/2504.11703)) and **AgentSpec** ([arXiv:2503.18666](https://arxiv.org/abs/2503.18666)).
* **The Gap:** In real Web3 operations, static YAML allow/deny lists are brittle:
  * Users frequently perform novel interactions (interacting with a newly deployed Uniswap v4 pool, staking in a new protocol, or handling a custom token contract not listed in the static YAML).
  * In our current design, such interactions either fail outright or force the user to globally disable safeguards.
  * Progent solves this using **monotonic policy adaptation**: an agent or user can propose policy adjustments, and an SMT solver verifies whether the new policy is a *narrowing* (tighter restrictions, allowed autonomously) or an *expansion* (broadening privileges, which triggers an explicit HITL authorization prompt).
* **Recommendation:** Introduce a formal policy specification language (like Progent's DSL) with SMT verification to support safe, monotonic policy expansions when encountering unlisted contracts or adjusting spend caps dynamically.

---

## 5. Summary Table of Literature Mappings

| System / Paper | Venue / Year | Primary Identifier / URL | Matched Modules | Key Novelty / Difference | Code Available |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **PACE** | arXiv 2026 | [arXiv:2608.17220](https://arxiv.org/abs/2608.17220) | Mod 7, 11 | On-chain smart account PDR verification vs. client browser wallet | [Yes](https://github.com/Rabimba/PACE) |
| **LLMCompiler** | ICML 2024 | [arXiv:2312.04511](https://arxiv.org/abs/2312.04511) | Mod 5, 8, 9, 10, 11 | Performance/latency parallel DAG without security boundaries | [Yes](https://github.com/SqueezeAILab/LLMCompiler) |
| **CaMeL** | arXiv 2025 | [arXiv:2503.18813](https://arxiv.org/abs/2503.18813) | Mod 2, 5, 7, 9, 10 | Interpreter-level capability tracking vs. static DAG compilation | [Yes](https://github.com/google-research/camel-prompt-injection) |
| **FIDES** | arXiv 2025 | [arXiv:2505.23643](https://arxiv.org/abs/2505.23643) | Mod 2, 4, 7, 9, 10 | Formal IFC security lattice & selective hiding primitives | [Yes](https://github.com/microsoft/fides) |
| **Progent** | arXiv 2025 | [arXiv:2504.11703](https://arxiv.org/abs/2504.11703) | Mod 7, 11 | DSL + SMT solver for monotonic policy narrowing/expansion | [Yes](https://github.com/sunblaze-ucb/progent) |
| **Conseca** | HotOS 2025 | [arXiv:2501.17070](https://arxiv.org/abs/2501.17070) | Mod 5, 7, 11 | Dynamic just-in-time contextual policies via auxiliary LLM | No |
| **The Task Shield** | arXiv 2024 | [arXiv:2412.16682](https://arxiv.org/abs/2412.16682) | Mod 5, 6, 7 | Dynamic runtime semantic goal-alignment monitoring | Paper artifacts |
| **Baya** | arXiv 2026 | [arXiv:2611.06039](https://arxiv.org/abs/2611.06039) | Mod 5, 8, 11 | Compile-then-execute web tasks to Trusted Website APIs | [Yes](https://github.com/) |
| **AttriGuard** | USENIX 2025 | [arXiv:2603.10749](https://arxiv.org/abs/2603.10749) | Mod 7 | Causal counterfactual shadow replay for tool attribution | USENIX archive |
| **DualView** | arXiv 2026 | [arXiv:2607.03821](https://arxiv.org/abs/2607.03821) | Mod 2, 4, 6, 11 | OS dual-perspective (AgentView vs HumanView) against stored IPI | [Yes](https://github.com/compsec-snu/dualview) |
| **AgentVisor** | arXiv 2026 | [arXiv:2604.24118](https://arxiv.org/abs/2604.24118) | Mod 7, 9, 10, 11 | Hypervisor STI protocol with Trap-Audit-Recover loop | Paper artifacts |
| **NeuroTaint** | arXiv 2026 | [arXiv:2604.23374](https://arxiv.org/abs/2604.23374) | Mod 2, 4, 7, 9, 10 | Offline semantic taint & causal tracking over agent traces | Paper artifacts |
| **PFI** | arXiv 2025 | [arXiv:2503.15547](https://arxiv.org/abs/2503.15547) | Mod 2, 5, 7 | Multi-agent split (Trusted vs Untrusted agent roles) | [Yes](https://github.com/compsec-snu/pfi) |
| **AgentSentry** | NDSS 2026 | [arXiv:2602.22724](https://arxiv.org/abs/2602.22724) | Mod 2, 7 | Context purification & temporal causal diagnostics in ReAct loops | NDSS archive |
| **PCFI** | arXiv 2026 | [arXiv:2603.18433](https://arxiv.org/abs/2603.18433) | Mod 2, 7 | Reverse-proxy gateway with priority-aware hierarchy | Paper artifacts |
| **AgentSpec** | IEEE/ACM 2025 | [arXiv:2503.18666](https://arxiv.org/abs/2503.18666) | Mod 7, 9, 10, 11 | General runtime specification DSL (Trigger-Predicate-Action) | [Yes](https://github.com/haoyuwang99/AgentSpec) |
| **Payment Protocols** | arXiv 2026 | [arXiv:2609.00060](https://arxiv.org/abs/2609.00060) | Mod 1, 11 | Formal Tamarin Prover analysis of commercial payment layers | Tamarin specs |
| **SoK AI Blockchain** | BCCA 2025 | [arXiv:2509.07131](https://arxiv.org/abs/2509.07131) | Mod 1–11 | Reference taxonomy and threat modeling for blockchain agents | Survey |
| **TxSum (MATEX)** | EMNLP 2025 | [arXiv:2512.06933](https://arxiv.org/abs/2512.06933) | Mod 11 | Token-flow grounding of raw EVM logs for human inspection | EMNLP artifacts |
| **Intent2Tx** | arXiv 2026 | [arXiv:2604.27763](https://arxiv.org/abs/2604.27763) | Mod 5, 11 | Benchmark proving unassisted LLM failure in EVM calldata | [Yes](https://huggingface.co/datasets/Intent2Tx) |
| **AURA** | arXiv 2026 | [arXiv:2605.30848](https://arxiv.org/abs/2605.30848) | Mod 4, 11 | Mask-reconstruct defense against agentic web re-identification | Paper artifacts |
| **LOPSIDED** | arXiv 2025 | [arXiv:2510.27016](https://arxiv.org/abs/2510.27016) | Mod 4, 6, 11 | Semantically consistent conversational pseudonymization | Paper artifacts |
| **Outlines** | arXiv 2023 | [arXiv:2307.09702](https://arxiv.org/abs/2307.09702) | Mod 5 | FSM-indexed token masking for guaranteed schema compliance | [Yes](https://github.com/outlines-dev/outlines) |
| **Structured Graphs**| arXiv 2026 | [arXiv:2604.11378](https://arxiv.org/abs/2604.11378) | Mod 8, 9, 10 | Classical scheduling theory for deterministic agent DAGs | Paper artifacts |
