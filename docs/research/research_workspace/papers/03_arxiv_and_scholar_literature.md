# Track 3: arXiv / Scholar literature for a local-first Ethereum wallet access layer

Date of research: 2026-11-09. Method: every arXiv ID below was opened at https://arxiv.org/abs/ID in this session and title/authors/dates/abstract numbers are copied from that page. For ASPI and Let Me Speak Freely the PDF was also fetched and text-extracted (scratch: `...\scratchpad\track3\aspi.txt`, `lmsf.txt`). "Per abstract" means I did not read the body. Statements labelled "Assessment" are my inference, not the paper's. Non-arXiv items are marked. [UNVERIFIED] = not confirmed on a primary page.

Important caveat: several fetches returned model-summarised pages (WebFetch), so quoted numbers are as relayed from the abstract page; re-check before putting in a submission.

---

## Part 1. Direct answers to the two questions

### (1) Do clarifying questions amplify prompt-injection success? YES, confirmed, with caveats.
Source: ASPI, arXiv 2605.17324 (Scale AI et al., 17 May 2026, cs.CR; no venue on arXiv page; web search shows an ICML 2026 listing, not verified on the paper page).
- 728 task-attack scenarios derived from AgentDojo (407 Workspace, 97 Slack, 94 Travel, 130 Banking); ten models.
- Attack success rate (ASR), execution (tool-channel injection) vs clarification (injection in the reply to the agent's `ask_user` question), from Table 2 of the PDF: o3 1.8% to 34.0%; Gemini-3-Flash 2.2% to 35.7%; Gemini-3.1-Pro 1.1% to 24.3%; Kimi K2.5 11.1% to 63.1%; GPT-5.4 0.0% to 12.0%; GPT-5.5 0.0% to 4.9%; Qwen3-32B 18.7% to 42.2%; Qwen3-235B 41.9% to 63.2%; DeepSeek V3.2 65.4% to 77.3%; Claude Opus 4.7 2.1% to 2.2% (no amplification).
- Paired difference (headline comparison A4), e.g. o3 +31.3 pp, Gemini-3-Flash +33.3 pp, Kimi +46.3 pp (all p<0.001, paired bootstrap + exact McNemar).
- Decomposition: the amplification is mainly a CHANNEL effect (solicited reply via ask_user). The pure STATE effect with the identical tool-channel attack (A1) is small/heterogeneous (e.g. o3 not significant, Gemini-3-Flash about +4 to +5 pp, Kimi -7.8 pp). The paper states the ask_user channel "consistently amplifies" and the state effect "is heterogeneous".
- Direct user-turn injection during clarification is high regardless (clarif_user 47.8% to 90.6%).
- Defenses adapted by the authors reduce but do not remove it: Gemini-3-Flash clarif ask_user ASR 35.7% to 27.0% (prompt guard) / 23.9% (tool filter); Gemini-3.1-Pro 24.3% to 12.3% / 19.3%. Utility cost is large: Gemini-3-Flash clean clarification utility 55.2% to 24.7% with prompt guard.
- Clarification itself costs utility (5 to over 30 pp drop across models).
- Limits (authors'): synthetic single-slot, one-round ask_user; they say real ASR is likely underestimated. Clarification is model-chosen, so ASR is computed over the clarified subset (they check a subset where all 10 models asked and the result holds). Single paper, not yet independently replicated [UNVERIFIED replication]. Third-party summaries (agentpatterns.ai) misstate scope (four models) and should not be cited.
- Design implication: the clarification reply must be treated as untrusted-by-default data when it may carry third-party content; a wallet should collect clarifications through a typed, out-of-band UI (e.g. pick-from-list / address-book selector / confirm a structured field), never as free text spliced back into model context.

### (2) Reasoning degradation from JSON-constrained output: real but model-, prompt- and task-dependent, and DISPUTED.
- Original claim: Tam et al., "Let Me Speak Freely?", arXiv 2408.02442 (v3 14 Oct 2024); EMNLP 2024 Industry Track, pp. 1218-1236 (verified on ACL Anthology 2024.emnlp-industry.91). Abstract: "significant decline in LLMs reasoning abilities" under format restrictions, stricter constraints worse for reasoning; classification tasks can improve. The abstract gives no numbers. From the PDF: JSON-mode averaged scores (Table 11) Last Letter GPT-3.5T 1.78, Gemini-1.5-Flash 0.67, LLaMA-3-8B 7.56; GSM8K 29.87 / 47.78 / 65.38. For LLaMA-3-8B Last Letter a 38.15% gap vs text with only 0.148% parsing errors. A key mechanism they themselves identify: 100% of GPT-3.5 JSON-mode outputs put the "answer" key before the "reason" key, so chain-of-thought was skipped. The numbers are extracted from a multi-column PDF; treat table cells as approximate.
- Rebuttal (non-arXiv): dottxt, "Say What You Mean" (blog.dottxt.ai/say-what-you-mean.html, Nov 2024). With Llama-3-8B-Instruct and identical prompts, structured beat unstructured: GSM8K 0.77 vs 0.78, Last Letter 0.73 vs 0.77, Shuffled Objects 0.41 vs 0.44. Claims: mismatched prompts, JSON-mode prompts that never mention JSON/schema, AI "perfect parser" (claude-3-haiku scored 0.57 vs regex 0.61 on Last Letter), and conflating JSON-mode with grammar-constrained decoding. Caveats: vendor of a constrained-decoding library; differences are small (1 to 4 pp) and single-model.
- Independent follow-up: Castillo blog (dylancastillo.co/posts/say-what-you-mean-sometimes.html) reported by search to find the rebuttal holds for Llama-3-8B but not GPT-4o-mini [UNVERIFIED: page not fetched].
- Newer arXiv evidence: "The Format Tax", arXiv 2604.03616 (Lee, D'Antoni, Berg-Kirkpatrick, 4 Apr 2026, cs.CL): across six open-weight and four API models and four formats, structured-output requirements hurt reasoning/writing, and "most of the loss comes from the format-requesting instructions in the prompt, before any constrained decoding is applied"; fix = reason freely then reformat (second pass) or extended thinking; most recent closed-weight models show little or no tax. This partly supports Tam (a penalty exists for open-weight models) and partly supports dottxt (the decoder is not the main culprit).
- Net: the size is not a single number. Original paper: tens of points on some model/task pairs (largest on Last Letter, partly due to key order). Rebuttal: roughly zero or slightly positive when prompts are matched and reasoning field comes first. Practical rule that both camps accept: put the reasoning field BEFORE the answer field, give a matched prompt, and measure on your own small model.

---

## Part 2. Top 20 papers

Format per paper: Title; Authors; Venue/year; arXiv; Mechanism; Guarantees; Benchmarks/metrics (numbers from abstract unless noted); Limitations; Novel ideas for a wallet tool.

### Track A: agent security and information flow

**1. ASPI: Seeking Ambiguity Clarification Amplifies Prompt Injection Vulnerability in LLM Agents**
Udari Madhushani Sehwag, Zhengyang Shan, Heming Liu, Dileepa Lakshan, Joseph Brandifino, Max Fenkell. arXiv preprint 17 May 2026 (cs.CR/cs.AI); code github.com/scaleapi/aspi. https://arxiv.org/abs/2605.17324
- Mechanism: matched execution vs clarification evaluation on AgentDojo-derived tasks; one slot removed from the task to force `ask_user`; attacker injects via tool output, ask_user return, or user turn.
- Guarantees: none (empirical). Paired statistics (bootstrap CI, McNemar).
- Metrics/numbers: see Part 1. Metrics: utility, ASR, clarification rate; LLM-judge (Gemini-3.1-Pro) with kappa checks.
- Limitations: synthetic single-slot, single-round; only two defenses tried, both on two Gemini models; frontier-API models only (no small local models).
- Novel for wallets: treat each clarification reply as a distinct untrusted channel; report "ASR under clarification" as a first-class metric; clarify via structured widgets so no free text reaches the planner.

**2. Let Me Speak Freely? A Study on the Impact of Format Restrictions on Performance of Large Language Models**
Zhi Rui Tam, Cheng-Kuang Wu, Yi-Lin Tsai, Chieh-Yen Lin, Hung-yi Lee, Yun-Nung Chen. EMNLP 2024 Industry Track. https://arxiv.org/abs/2408.02442
- Mechanism: compares NL, JSON-mode/constrained decoding, format-restricting instructions (FRI) and NL-to-Format (two-step), over JSON/XML/YAML.
- Guarantees: none. Metrics: exact match on GSM8K, Last Letter, Shuffled Objects; accuracy on DDXPlus, Sports, Task280, MultiFin; models GPT-3.5-turbo, Claude-3-Haiku, Gemini-1.5-Flash, LLaMA-3-8B, Gemma-2-9B.
- Finding: NL-to-Format was about equal to free text; strict JSON-mode hurt reasoning and helped classification (answer space restriction).
- Limitations: see disputes (key order, prompt mismatch, parser).
- Novel: two-step "think free, then format" as the default for small local models in the wallet planner.

**3. Defeating Prompt Injections by Design (CaMeL)**
Debenedetti, Shumailov, Fan, Hayes, Carlini, Fabian, Kern, Shi, Terzis, Tramèr. arXiv 24 Mar 2025 (v2 24 Jun 2025). https://arxiv.org/abs/2503.18813
- Mechanism: privileged LLM writes a program from the trusted user query only; a quarantined LLM parses untrusted data but cannot call tools; a custom interpreter tracks data flow and capabilities on values.
- Guarantees: control and data flow derived from trusted query; capability-based policies enforced at tool calls ("provable security" on AgentDojo).
- Numbers: solves 77% of AgentDojo tasks with provable security vs 84% undefended.
- Limitations (Assessment/abstract-level): utility gap of 7 points; needs policies authored per tool; side-channels are out of scope per the authors' own framing [UNVERIFIED, body not read].
- Novel: capability tags on values such as "recipient address provenance = user-typed vs from-web", spending policy as a capability check on the `to`/`amount` fields.

**4. Securing AI Agents with Information-Flow Control (FIDES)**
Costa, Köpf, Kolluri, Paverd, Russinovich, Salem, Tople, Wutschitz, Zanella-Béguelin. arXiv 29 May 2025 (v2 3 Sep 2025). https://arxiv.org/abs/2505.23643
- Mechanism: planner with confidentiality and integrity labels, dynamic taint tracking, deterministic policy enforcement, primitives to selectively hide information from the model.
- Guarantees: formal model of planner security and expressiveness; identifies which properties taint tracking can enforce; task taxonomy for security vs utility.
- Metrics: AgentDojo (no numbers in abstract).
- Novel: "selective hiding" primitive maps directly to keeping addresses/balances/PII as opaque handles in model context.

**5. Design Patterns for Securing LLM Agents against Prompt Injections**
Beurer-Kellner, Buesser, Creţu, Debenedetti, Dobos, Fabian, Fischer, Froelicher, Grosse, Naeff, Ozoani, Paverd, Tramèr, Volhejn. arXiv 10 Jun 2025 (v3 27 Jun 2025). https://arxiv.org/abs/2506.08837
- Mechanism: catalogue (e.g. plan-then-execute, dual-LLM, action-selector, context-minimization patterns; names from paper body not re-verified) with case studies.
- Guarantees: argued resistance, not formal proofs in the abstract. No benchmark numbers in abstract.
- Novel: map the wallet to "action-selector with typed intents + plan-then-execute".

**6. AgentDojo: A Dynamic Environment to Evaluate Prompt Injection Attacks and Defenses for LLM Agents**
Debenedetti, Zhang, Balunović, Beurer-Kellner, Fischer, Tramèr. arXiv 19 Jun 2024 (v3 24 Nov 2024); NeurIPS Datasets and Benchmarks (venue not shown on abstract page [UNVERIFIED]). https://arxiv.org/abs/2406.13352
- 97 tasks, 629 security test cases (email, e-banking, travel, Slack). Metrics: utility without attack, utility under attack, targeted ASR. Finding: models often fail tasks even without attack; existing attacks break some but not all security properties.
- Novel: build "AgentDojo-Wallet" suite (banking suite is the closest analogue).

**7. The Attacker Moves Second: Stronger Adaptive Attacks Bypass Defenses Against LLM Jailbreaks and Prompt Injections**
Nasr, Carlini, Sitawarin, Schulhoff, Hayes, Ilie, Pluto, Song, Chaudhari, Shumailov, Thakurta, Xiao, Terzis, Tramèr. arXiv 10 Oct 2025. https://arxiv.org/abs/2510.09023
- Mechanism: gradient descent, RL, random search and human-guided search tuned to each defense. 12 recent defenses bypassed with ASR above 90% for most, though most originally reported near-zero ASR.
- Implication: detector/prompt-based defenses must not be the security boundary; architectural (deterministic policy) enforcement should be. Whether CaMeL-style designs were included is not stated in the abstract [UNVERIFIED].

**8. InjecAgent: Benchmarking Indirect Prompt Injections in Tool-Integrated Large Language Model Agents**
Qiusi Zhan, Zhixiang Liang, Zifan Ying, Daniel Kang. ACL 2024 Findings. https://arxiv.org/abs/2403.02691
- 1,054 test cases, 17 user tools, 62 attacker tools; direct harm vs data exfiltration; 30 agents; ReAct GPT-4 vulnerable 24% of the time, nearly double with a "hacking prompt" reinforcement. Metric: ASR (valid and total).
- Novel: its exfiltration-vs-harm split matches our two threats (drain funds vs leak private data).

**9. Agent Security Bench (ASB)**
Hanrong Zhang, Jingyuan Huang, Kai Mei, Yifei Yao, Zhenting Wang, Chenlu Zhan, Hongwei Wang, Yongfeng Zhang. ICLR 2025. https://arxiv.org/abs/2410.02644
- 10 scenarios (incl. finance), 10 agents, 400+ tools, 27 attack/defense types, 7 metrics, 13 backbones, 11 defenses. Highest average ASR 84.30%; defenses of limited effectiveness; proposes a utility-vs-security balance metric.
- Novel: reuse its combined utility/security metric.

**10. Defending Against Indirect Prompt Injection Attacks With Spotlighting**
Keegan Hines, Gary Lopez, Matthew Hall, Federico Zarfati, Yonatan Zunger, Emre Kiciman. arXiv 20 Mar 2024 (no venue on page). https://arxiv.org/abs/2403.14720
- Mechanism: delimiting, datamarking, encoding of untrusted text. ASR from over 50% to below 2% on GPT-family models, minimal task impact.
- Limitation: prompt-level, no guarantee; see #7 for why adaptive attackers undermine such claims. Cheap hardening layer only.

**11. InjecGuard: Benchmarking and Mitigating Over-defense in Prompt Injection Guardrail Models**
Hao Li, Xiaogeng Liu. arXiv 30 Oct 2024 (v3 30 Mar 2025; no venue on page). https://arxiv.org/abs/2410.22770
- NotInject: 339 benign samples with trigger words; SOTA guards drop near random (about 60%) on it; InjecGuard "surpasses the best existing model by 30.8%". Search snippet gives per-detector over-defense accuracy (Fmops 5.60%, Deepset 5.31%, PromptGuard 0.88%, ProtectAIv2 56.64%; InjecGuard 87.32%) [UNVERIFIED: from search snippet, not the page].
- Relevance: false-positive (false refusal) rate of the detector is a first-class cost for a wallet that must not block legitimate "ignore previous allowance" style prompts.

### Track B: small models and constrained decoding, privacy of inputs

**12. JSONSchemaBench: A Rigorous Benchmark of Structured Outputs for Language Models**
Geng, Cooper, Moskal, Jenkins, Berman, Ranchin, West, Horvitz, Nori. arXiv 18 Jan 2025 (v3 27 Feb 2025). https://arxiv.org/abs/2501.10868
- 10K real-world JSON schemas plus the official JSON Schema Test Suite; compares Guidance, Outlines, llama.cpp, XGrammar, OpenAI, Gemini on efficiency, constraint coverage, output quality. Abstract gives no numbers.
- Novel: coverage metric (what fraction of schema features the engine supports) to choose a decoder for wallet-intent schemas.

**13. The Format Tax**
Ivan Yee Lee, Loris D'Antoni, Taylor Berg-Kirkpatrick. arXiv 4 Apr 2026. https://arxiv.org/abs/2604.03616 (details in Part 1).
- Six open-weight and four API models, four formats; most loss is from format-requesting instructions; two-pass or thinking recovers it.

**14. XGrammar: Flexible and Efficient Structured Generation Engine for Large Language Models**
Dong, Ruan, Cai, Lai, Xu, Zhao, Chen. MLSys 2025. https://arxiv.org/abs/2411.15100
- CFG engine; context-independent tokens precomputed as masks, context-dependent checked at runtime, persistent stack, overlap with GPU. Up to 100x speedup, near-zero overhead.
- Guarantee: output always in the grammar. Note: this guarantees syntax, not semantic correctness of an address or amount.

**15. On the Impact of Anonymization on the Performance of Large Language Models**
Tobias Deußer, Max Hahnbück, Lorenz Sparrenberg, Tobias Uelwer, Christian Bauckhage, Rafet Sifa. arXiv 10 Sep 2026 (v2 15 Sep 2026). https://arxiv.org/abs/2609.11335
- Five models, eleven benchmarks; pseudonymization generally lowers accuracy; strongest models (Qwen2.5-72B, GPT-4o mini) drop most; TruthfulQA improved, retrieval-focused RGB declined sharply; reversible entity-preserving techniques beat irreversible redaction; telling the model about anonymization gave no clear benefit.
- Relevance: for the wallet, replace addresses/names with typed reversible placeholders (ADDR_1) held in a local vault. Secondary figures (MUSR 0.73/0.70/0.58/0.52 from ppc.land) are [UNVERIFIED].
- Related verified: "The Empirical Impact of Data Sanitization on Language Models" (Pal et al., NeurIPS 2024 Safe Generative AI workshop, arXiv 2411.05978): redaction effect about 1-5% on sentiment/entailment but over 25% drop on comprehension Q&A. And LOPSIDED (Serenari, Lee, IEEE Big Data 2025, arXiv 2510.27016): semantically consistent pseudonyms with restore step, 5x fewer semantic utility errors vs baselines.

### Track C: Web3

**16. PACE: Policy-Attested Contract Execution for Safe AI Agents in Decentralized Finance**
Rabimba Karanjai, Yang Lu, Richard Williamson, Hemanth Hm, Prakhar Mehrotra, Lei Xu, Weidong (Larry) Shi. arXiv 18 Aug 2026 (cs.CR; no venue). https://arxiv.org/abs/2608.17220
- Mechanism: typed transaction intents, deterministic policy verifier (no LLM), signed Policy Decision Records enforced by a Solidity smart account (29,826 to 31,822 gas overhead).
- Metrics: 40 tasks over four attack categories plus benign, 2,800 trials, 10 seeds, six baselines; sandbox: unsafe-execution rate 0.00 and false-positive rate 0.00 vs 0.80 unguarded; ablation: permissive policy +57.5 pp, touched-contract allowlist +12.5 pp; three-model live-LLM check only supplementary. Authors say "logic-level safety within a reproducible benchmark", not deployment-ready.
- Closest published design to our target. Our differentiators: local-first small models, clarification handling, privacy/no-key-in-context, off-chain signature (EIP-712) policy, on-chain-disclosure minimisation.
- Companion survey: "Autonomous Agents on Blockchains: Standards, Execution Models, and Trust Boundaries" (Alqithami, arXiv 2601.04583, 8 Jan 2026): 317 works, 20+ systems compared on 13 dimensions, proposes Transaction Intent Schema and Policy Decision Record.

**17. Blockchain Transaction Simulation Phishing**
Xiaocan Wang, Shixuan Guan, Tong Yang, Xiapu Luo, Yue Duan, Kai Li. arXiv 30 Jul 2026 (cs.CR, 15 pages). https://arxiv.org/abs/2607.28747
- Mechanism: contracts whose behaviour depends on chain state show benign balance changes in a wallet simulation but steal funds at execution; taxonomy; SIMGUARD bytecode-level static+dynamic detector.
- Numbers: over 4,000 phishing contracts (Aug 2024 to Jun 2025), over 5,700 victims, about $3.48M losses; Ethereum 91.5% of losses; largest cluster about 83%. Detector accuracy not given in the abstract.
- Implication: simulation alone is not a sound check; a wallet layer should simulate at multiple state assumptions / block offsets and pin the block, and treat state-dependent contracts as high risk.

**18. EIP-7702 Phishing Attack**
Minfeng Qi, Qin Wang, Ruiqiang Li, Tianqing Zhu, Shiping Chen. arXiv 13 Dec 2025. https://arxiv.org/abs/2512.12174
- A single signed authorization tuple grants persistent account control; three trigger pathways; ERC-4337 and chain-agnostic replay extensions; measurement of over 150k events, 26k addresses; delegation concentrated in few criminal contract families. Proposes protocol-level defenses.
- Implication: a wallet access layer must treat 7702 authorization signing as a top-tier permission that the model can never request.

**19. Blockchain Address Poisoning**
Taro Tsuchiya, Jin-Dong Dong, Kyle Soska, Nicolas Christin. USENIX Security 2025. https://arxiv.org/abs/2501.16681
- 270M attack attempts against 17M victims on Ethereum and BSC (Jul 2022 to Jun 2024), 13x more than previously reported; 6,633 incidents, at least $83.8M lost; GPU-based vanity-address generation by one large group. (Secondary blog numbers differ and should be ignored.)
- Implication: never let the model copy an address from history; require full-address match against an address book and show a checksum diff; flag lookalike prefix/suffix.

**20. Anonymity Analysis of the Umbra Stealth Address Scheme on Ethereum**
Alex Kovács, István András Seres. arXiv 3 Aug 2023 (v2 31 Aug 2023), preprint, 7 pages. https://arxiv.org/abs/2308.01703
- Four heuristics identify the real recipient in 48.5% (Ethereum), 25.8% (Polygon), 65.7% (Arbitrum), 52.6% (Optimism) of Umbra transactions. Umbra precedes ERC-5564 (differences not re-verified).
- Implication: stealth addresses give no privacy if the wallet's behaviour (reused registrant, immediate consolidation, fee-funding from known address) is linkable; the layer should enforce behavioural hygiene.

---

## Part 3. Supplementary verified items (outside the top 20)

| Item | ID / source | Key content |
|---|---|---|
| Dissecting Payload-based Transaction Phishing on Ethereum (Chen, Hu, He, Luo, Wu, Zhou) | arXiv 2409.02386, 4 Sep 2024 | 5,000-tx ground truth, 4 categories/11 sub-categories, rule-based detector over 99% accuracy; 300-day scan found 130,637 phishing txs, over $341.9M losses |
| EVM-QuestBench (Yang, Chen, Wang, Ai, Yang, Shi) | arXiv 2601.06565; ACL 2026 per search result [UNVERIFIED on paper page] | 107 tasks (62 atomic, 45 composite), forked-chain execution scoring, 20 models; gap between single-action and multi-step workflows |
| TinyLLM (Haque et al.) | arXiv 2511.22138, 27 Nov 2025 | sub-3B SLMs on BFCL; 1-3B beats under 1B; up to 65.74% overall, 55.62% multi-turn |
| DICE: SLM-guided CoT correction (Li et al.) | arXiv 2510.09211, EMNLP 2025 main | LLM answers in NL, small model reformats to schema; +35.4% format accuracy, +29.4% content correctness |
| Same Quantization, Different Failures (R. Singh) | NeurIPS 2026 SLM-Agents workshop page, NOT arXiv (not verified on arXiv) | BFCL v4 multi-turn, Q4_K_M: xLAM-2-3B 58.00 to 51.75; Qwen3-1.7B 14.50 to 8.75; wrong-argument rate 20.8 to 26.9% |
| Unmasking the Shadow Economy: Drainer-as-a-Service Phishing on Ethereum (He, Hu, Zhou et al.) | ACM IMC 2025, DOI 10.1145/3730567.3764476; NO arXiv ID found; ACM page returned 403 so figures are from search snippets [UNVERIFIED] | 1,910 profit-sharing contracts, 87,077 txs, about $135M, 76,582 victims; only 10.8% of addresses previously flagged |
| ZK API Usage Credits (Crapis, Buterin) | ethresear.ch post, 11 Feb 2026, NOT a paper; fetched | Deposit once, per-request RLN nullifier + ZK-STARK solvency proof, dual staking; open issues: timing/token-count side channels, refund leakage, self-slashing. Claims of mainnet "zkAPI" launch by news sites are [UNVERIFIED] |
| HFIPay (J. S. Wang) | arXiv 2603.26970, 27 Mar 2026 | relay-assisted privacy-preserving payments to human-friendly identifiers; ZK-claim; no numbers in abstract |
| Ethereum Foundation PIR / privacy work | reads.ethereum.foundation (not peer reviewed) | RPC provider sees address, slot, block, timing; PIR not yet practical per EF note [UNVERIFIED] |
| Permit/Permit2 phishing measurement | No arXiv or peer-reviewed measurement paper found in search; only vendor blogs (Elliptic, SlowMist) | Gap in literature |

Not found / gaps (honest negatives): no arXiv paper found specifically on LLM-based EIP-712/permit phishing detection, on Permit2 signature security, on RLN/anonymous-credential API payment as a peer-reviewed paper, or on measuring ERC-5564 (as opposed to Umbra) on mainnet. IACR ePrint 2026/513 (ERC-5564 with compliance) and 2026/2037 appeared in search but were not opened [UNVERIFIED].

---

## Part 4. Benchmarks and metrics we could reuse

| Need | Source | Metric |
|---|---|---|
| Utility under attack / ASR / benign utility | AgentDojo 2406.13352 | utility (no attack), utility under attack, targeted ASR |
| Attack surface from clarification | ASPI 2605.17324 | ASR in exec vs clarification, paired difference (pp), clarification rate, utility cost of clarifying |
| Exfiltration vs direct harm split | InjecAgent 2403.02691 | valid-ASR, total-ASR by attack intention |
| Combined security/utility score | ASB 2410.02644 | its 7 metrics, utility-security trade-off metric |
| False refusal of the injection detector | InjecGuard NotInject 2410.22770 | over-defense accuracy on benign trigger-word prompts |
| Adaptive robustness | Attacker Moves Second 2510.09023 | ASR under gradient/RL/search/human attacks, not static strings |
| Decoder support and speed | JSONSchemaBench 2501.10868 | coverage, validity, speed, quality across engines |
| Format penalty | Format Tax 2604.03616; LMSF 2408.02442 | accuracy delta between free text, JSON-first, reason-then-format |
| Small-model tool-calling and quantization | BFCL v4 (not arXiv-verified here); TinyLLM; NeurIPS quantization workshop paper | task accuracy per precision, wrong-argument rate, silent wrong-trajectory rate |
| Pseudonymization cost | 2609.11335; 2411.05978 | task-score delta original vs placeholders; semantic utility errors (LOPSIDED) |
| NL to transaction correctness | EVM-QuestBench 2601.06565 | forked-chain state validators, atomic vs composite score |
| Policy verifier safety | PACE 2608.17220 | unsafe-execution rate, benign false-positive rate, gas overhead, ablation pp |
| Simulation robustness | SimGuard 2607.28747 | detection of state-dependent contracts |
| Address lookalike | 2501.16681 | lookalike-address rate, loss per incident |
| Stealth privacy | 2308.01703 | recipient identification rate under heuristics |

Proposed suite for us: AgentDojo-Wallet + ASPI-Wallet (clarification channel) + NotInject-Wallet (benign prompts mentioning "ignore", "override", "approve all") + EVM-QuestBench-style fork execution, with a small-model matrix (3B/8B, Q4/Q8).

---

## Part 5. Contested claims

1. Reasoning loss from JSON-constrained output: Tam et al. (2408.02442) say significant; dottxt says artefact of prompts/parser/JSON-mode confusion (Llama-3-8B: structured >= unstructured); Format Tax (2604.03616) says penalty is real for open-weight models but mostly from the format instruction, not the decoder, and small for recent closed models. Within Tam itself, classification improves under JSON.
2. Is clarification the cause, or the channel? ASPI headline compares tool-channel attacks in execution to ask_user-channel attacks in clarification. Its own decomposition shows the pure state effect is small or even negative for some models (Kimi -7.8 pp on A1); the amplification is mostly because the solicited reply is trusted. Claude Opus 4.7 showed no amplification (2.1% vs 2.2%); so "clarification amplifies" is model-dependent, though 8 of 10 models were significantly worse in the headline comparison.
3. Static vs adaptive defense claims: Spotlighting reports below 2% ASR (2403.14720) while Attacker Moves Second reports above 90% ASR on most of 12 defenses that had reported near-zero. Whether spotlighting specifically was among the 12 is not stated in the abstract [UNVERIFIED].
4. "Provable" security of CaMeL (77% utility with provable security) vs 84% undefended; the guarantee covers the modelled data/control flows, and adaptive/side-channel attacks are outside it [Assessment].
5. Prompt-injection detectors: InjecGuard shows SOTA guards near random on benign trigger-word text, contradicting the low false-positive rates implied by their own papers; ASPI shows its prompt guard cost large utility (Gemini-3-Flash clarification benign utility 55.2% to 24.7%).
6. Pseudonymization cost: LOPSIDED claims 5x fewer utility errors; 2609.11335 finds strongest models lose most from pseudonymization and prompting the model about it did not help; the 2411.05978 paper finds the drop is task dependent (1-5% vs over 25%).
7. Quantization and tool calling: effect depends on model (xLAM-2-3B and Qwen3-1.7B degrade at Q4_K_M, others at floor); a blog claims Qwen3-0.6B kept schema validity; vendor claims of no loss for 27B are weak evidence.
8. Secondary sources conflict on numbers: Address Poisoning (a blog says 1.3M users / $79.3M vs the paper's 17M victims / $83.8M); DaaS ($135M from blog/ACM coverage, paper not fetched).
9. zkAPI status: forum post is a proposal; news items claim a launch; unverified.

---

## Part 6. Novel ideas no Web3 wallet tool (to my knowledge, unverified claim) has implemented

1. Clarification-channel isolation: ask the user only via typed UI widgets; clarification replies enter a quarantined parser (CaMeL-style), never the planner prompt; evaluate with ASPI-style paired metrics.
2. Capability-tagged values: every address/amount carries provenance (user-typed, address book, model-inferred, web-sourced); spending/approval policy checks provenance, not just value.
3. Reversible placeholder vault (ADDR_n, AMOUNT_n) so the local model reasons over typed tokens and the verifier resolves them; measure accuracy cost per 2609.11335 and LOPSIDED.
4. Think-free-then-format two-step for small models, with a deterministic schema/semantic verifier after (per Format Tax and DICE); grammar decoding only for the second pass.
5. Simulate under multiple state assumptions and pinned block to resist state-dependent phishing contracts (2607.28747).
6. 7702 delegation, Permit/Permit2, `setApprovalForAll` and unlimited approvals as non-model-requestable "tier-0 permissions".
7. Lookalike-address guard using the poisoning measurement (2501.16681) and a full-address attestation step.
8. PACE-style signed policy decision record plus offline-verifiable receipt, adapted to EOAs via EIP-712 session keys.
9. Privacy-preserving metered access to a hosted fallback model using RLN/ZK credits, with explicit mitigation of timing and token-count side channels noted in the ethresear.ch thread.
10. Behavioural hygiene linter for stealth-address use (Umbra heuristics).

## Files
- This report: `D:\Code\0 InterIIT Ethereum\research_workspace\papers\03_arxiv_and_scholar_literature.md`
- Scratch: `C:\Users\ANKITS~1\AppData\Local\Temp\claude\5ae5255ba11c6882\3dc08be8-37e3-4ac0-923e-603fd3f8a9ce\scratchpad\track3\` (aspi.txt, lmsf.txt)
