# Citation verification, batch 2 (checked 2026-11-09)

Method: WebFetch on arxiv.org/abs/<ID> and github.com/<owner>/<repo> pages. The GitHub API returned HTTP 403 via WebFetch, and direct curl returned nothing, so exact "last push" dates are NOT available. Repo pages showed commit counts only. Repo rows give "last push: not retrievable".

## arXiv

| # | Item | Exists | Real title / description | Date | Claim supported? | Note |
|---|------|--------|--------------------------|------|------------------|------|
| 1 | 2611.06039 Baya | Yes | "Securing Web Agents with the Compile-Then-Execute Paradigm" (Chow, ..., Wagner, Piet). Baya compiles the request into a Python program over a Trusted Website API. The planner never sees live content. | 4 Nov 2026 | Mostly yes | 0% attack success rate is on the WASP benchmark only (vs 16.2% API-ReAct, 25.5% browser-ReAct). Abstract does not say "indirect prompt injection" verbatim. Not a general guarantee. |
| 2 | 2604.11378 | Yes | "From Agent Loops to Structured Graphs: A Scheduler-Theoretic Framework for LLM Agent Execution" (Hu Wei). Proposes SGH, an explicit static DAG harness. | 13 Apr 2026 | Yes (title matches) | Position/design paper with no implementation or empirical results. Do not cite as evidence of measured gains. |
| 3 | 2603.18433 PCFI | Yes | "Prompt Control-Flow Integrity: A Priority-Aware Runtime Defense Against Prompt Injection in LLM Systems". FastAPI gateway, 3-stage middleware. | 19 Mar 2026 | Yes | Evaluated only on the authors' own synthetic benchmark (0% FPR, 0.04 ms overhead). Heuristic filter, not a formal guarantee. |
| 4 | 2607.03821 DualView | Yes | "DualView: Preventing Indirect Prompt Injection in Personal AI Agents" (Kim et al.). AgentView/HumanView dual views of untrusted data, OpenClaw plugin. | 4 Jul 2026 (v2 14 Sep 2026) | NO | It is NOT about pseudonymization or re-identification. It is IPI defense via symbolic untrusted-data tracking. Fix the description. |
| 5 | 2512.06933 TxSum | Yes | "TxSum: User-Centered Ethereum Transaction Understanding with Micro-Level Semantic Grounding". Task and dataset of 187 transactions, plus the MATEX multi-agent framework. | 7 Dec 2025 | Yes | Malicious-tx rejection 36.0% to 88.0%. |
| 6 | 2603.10749 AttriGuard | Yes | "AttriGuard: Defeating Indirect Prompt Injection in LLM Agents via Causal Attribution of Tool Invocations". Shadow replay with control attenuation. | 11 Mar 2026 (v2 10 Jun 2026) | Yes | USENIX Security 2026. Reports 0% ASR under static attacks. |
| 7 | 2312.04511 LLMCompiler | Yes | "An LLM Compiler for Parallel Function Calling" (Kim et al.). | 7 Dec 2023 (v3 5 Jun 2024) | Yes | Listed as ICML 2024. Up to 3.7x latency and 6.7x cost improvement vs ReAct. |
| 8 | 2307.09702 | Yes | "Efficient Guided Generation for Large Language Models" (Willard, Louf). FSM-based guided generation, the Outlines library. | 19 Jul 2023 (v4 19 Aug 2023) | Yes | |
| 9 | 2512.12174 | Yes | "EIP-7702 Phishing Attack" (Qi, Wang, et al.). Delegation-based phishing, 150k+ authorization events. | 13 Dec 2025 | Yes | |
| 10 | 2608.17220 PACE | Yes | "PACE: Policy-Attested Contract Execution for Safe AI Agents in Decentralized Finance" (Karanjai et al.). Typed intents, signed Policy Decision Records, Solidity smart account. | 18 Aug 2026 | Yes | 40-task sandbox, 0.00 unsafe rate. Authors frame claims as logic-level only. Gas about 29.8k-31.8k. |

## Repositories

| # | Item | Exists | Real description | Last push | Claim supported? | Note |
|---|------|--------|------------------|-----------|------------------|------|
| 11 | google-research/camel-prompt-injection | Yes | "Code for the paper 'Defeating Prompt Injections by Design'" (CaMeL). 418 stars, Apache-2.0, 3 commits. | not retrievable | Yes | Not archived. Research code, tiny history. |
| 12 | lambdaclass/eth-agent | Yes | "The simplest, safest way for AI agents to use Ethereum or any EVM chain." Spending limits and human approval. 10 stars, 82 commits, MIT/Apache-2.0. | not retrievable | Yes | Not archived. Low adoption. |
| 13 | cedar-policy/cedar-for-agents | Yes | No description. 58 stars, 205 commits, Apache-2.0. | not retrievable | Exists. Purpose is not stated on the page. | Not archived. Verify purpose from the README before citing. |
| 14 | NicPWNs/GlyphGuard | Yes | "Detect, decode and remove hidden Unicode" (invisible text, ASCII smuggling, homoglyphs, Trojan Source, prompt injection). Python lib, CLI, GitHub Action. 1 star, 42 commits. | not retrievable | Yes | Not archived. Very low adoption. |
| 15 | data-privacy-stack/presidio vs microsoft/presidio | Both resolve | Both pages show identical content: PII detection/anonymization, 11.8k stars, 1,660 commits, MIT. Banner on both: "Presidio has moved to a new home!", with site presidio.dataprivacystack.org. | not retrievable | Yes | Canonical is data-privacy-stack/presidio (the banner indicates the move). microsoft/presidio looks like the old location, but the fetch could not confirm a redirect or archive state. Cite data-privacy-stack. |
| 16 | protectai/llm-guard | Yes | "The Security Toolkit for LLM Interactions". 3.2k stars, MIT. | not retrievable (archived, so last activity is at or before the archive date) | Yes, it is archived | ARCHIVED by owner on 9 Jul 2026, read-only. States it and its Hugging Face models are no longer maintained. Avoid depending on it. |
| 17 | blocksecteam/web3-companion | Yes | "Web3 Companion: Secure Agentic Wallet". 12 stars, 5 commits, MIT. | not retrievable | Exists | Not archived. Very small, early-stage. |
| 18 | shivanshxyz/circuitbreaker | Yes | No description. Website circuitbreaker-eta.vercel.app. 0 stars, 7 commits, no license. | not retrievable | Exists. Purpose is not stated. | Not archived. Personal hobby-scale repo, weak citation. No license file. |

## Corrections needed
- #4 DualView: the description is wrong (IPI defense, not pseudonymization or re-identification).
- #16 llm-guard: archived 9 Jul 2026.
- #1 Baya: the 0% figure is WASP-only.
- #2: no empirical results.
- #15: use data-privacy-stack/presidio as canonical.
