# Track 2 (Wave 1): MetaMask and Web3 hackathon challenges, winning repos, standalone OSS

Date of research: 2026-11-09. Method: WebSearch and WebFetch for events and READMEs. The GitHub search API supplied stars and `pushed_at` (a stand-in for last commit date). The unauthenticated core API rate limit was exhausted, so a few repos were checked through the search API or HTTP redirects instead.

Key: "Verified" means the URL resolved (GitHub API or HTTP 200). "Tests" says how I knew: "seen" means I saw a test directory or framework in the repo page or README; "not seen" means I saw no test files in what was fetched, not that none exist; "assumed" means I did not inspect it.

## 1. Competitions and bounties found (context)

- **ETHBogota 2022, MetaMask prize.** $10,000 total. Tracks: Transaction Insights, Notifications, Custom Confirmation. Prizes: 1st $3,500, 2nd $2,500, 3rd $1,500, 5 runner-ups at $500. The prize page names no winners. Source: https://ethglobal.com/events/ethbogota/prizes/metamask
- **MetaMask Snaps hackathon showcases (Consensys).** Nov 2022 and May 2023 showcase pages exist, but only a few teams are listed. ETHDenver 2022 Snaps winner: Aleo Wallet, which is not security-relevant.
- **"Best MetaMask Snap" runner-ups on the ETHGlobal showcase.** BLS Snap (ETHBogota), MEV NFT (malicious transaction injection protection), and an ERC-4337 Snap (Istanbul). I could not fetch the MEV NFT page because of a certificate error, and I found no GitHub URLs for these.
- **MetaMask Delegation Toolkit (DTK) Dev Cook-Off 2025 (HackQuest).** "Best Use of ERC-7715" track, 4,800 USDC. Later cook-offs: Smart Accounts Kit x 1Shot x Venice AI, and Advanced Permissions Dev Cook-Off (prize pool 9-10k USD, sources disagree). I found no official winners list for those events. Sources: https://hackquest.io/hackathons/MetaMask-Delegation-Toolkit-DTK-Dev-Cook-Off and https://hackquest.io/hackathons/MetaMask-Advanced-Permissions-Dev-Cook-Off
- **MetaMask Smart Accounts x Monad x Envio hackathon winners (Envio blog).** ShieldAI won "Best AI Agent" ($1,000). Others: Last Monad, TradeClub, Smart Account Explorer. Source: https://docs.envio.dev/blog/metamask-smart-accounts-hackathon-winners
- **LavaMoat/SES challenges.** I found no hackathon or bounty dedicated to LavaMoat or SES. MetaMask's security bounty runs on HackerOne, and a $120k payout was reported in 2022. LavaMoat's security policy sends reports to security@metamask.io. Source: https://lavamoat.github.io/reference/security/
- **Not covered.** I did not reach DoraHacks, Devpost, Devfolio, Gitcoin or Encode Club archives with usable results. I saw only a Devfolio "Rugproof" project and a Devfolio "riff safety analytics and transactions explainer" project, neither fetched or verified. Treat coverage of those platforms as [UNVERIFIED].
- **MetaMask AI-agent bounty.** No dedicated one found. The nearest are the Dev Cook-Offs above (agent tracks).

## 2. Repository index

All stars and push dates are as of 2026-11-09 (GitHub search API). "Rel" is the 1-5 relevance score for a local-first AI-to-wallet access layer with signing controls and prompt-injection resistance.

### A. Hackathon winners and entrants (agent wallets, policy, firewalls)

**1. Flowguard / CircuitBreaker**
- Event: ETHGlobal New York 2026. Prize: Ledger "AI Agents x Ledger", 5th place.
- URL: https://github.com/shivanshxyz/circuitbreaker (verified)
- Stars 0; last push 2026-06-14; TypeScript (Next.js).
- Solves: turns an agent objective into a plan, simulates it, and classifies it as approved, Ledger-signed, or blocked.
- Security: the LLM can't produce calldata, set policy or execute. LI.FI Composer builds and simulates the workflow, then a deterministic policy engine decides. Elevated actions need an EIP-712 Ledger signature bound to wallet, target, calldata hash, policy digest, expiry and nonce. Policy checks cover signer, target, tokens, approval amount, min output, simulation and calldata integrity. ERC-7730 descriptors are in `ledger/erc7730`.
- Tests: seen (`tests/`, Vitest and Playwright configs). The showcase text claims adversarial tests for calldata tampering, expiry, wrong signer and unlimited approvals; I did not read the test code.
- Rel: **5**

**2. allowance.eth**
- Event: ETHGlobal New York 2026. Prize: ENS "Integrate ENS".
- URL: https://github.com/dankot12/allowance.eth (verified)
- Stars 0; last push 2026-06-15; TypeScript and Solidity (Foundry).
- Solves: portable agent spending policy.
- Security: `PolicyGuard.sol` with a daily cap per token, a contract allowlist, a time window and an approval threshold. A keccak256 policy hash is on-chain and the policy JSON is an ENS text record. `simulate()` returns ALLOW, BLOCK or APPROVE. Over-threshold transactions need a Ledger signature, with ERC-7730 descriptors for readable display.
- Tests: seen (`test/PolicyGuard.t.sol`, `forge test`).
- Rel: **4**

**3. Sentinel MCP Wallet**
- Event: HackMoney 2026. Prize: ENS "Integrate ENS".
- URL: https://github.com/nikillxh/sentinel (verified)
- Stars 0; last push 2026-02-08; TypeScript and Solidity; AGPL-3.0.
- Solves: an MCP wallet where the agent never holds a key.
- Security: 4 MCP tools with Zod-validated input. A deterministic policy engine enforces max trade size (2%), a DEX allowlist, an asset allowlist and a slippage cap. `simulate_swap` previews policy outcomes. The policy hash is anchored on ENS, and `PolicyGuard` on-chain checks the policy version at settlement. Swaps run as state-channel updates (Yellow/Nitrolite). The operator key, not the agent, controls settlement.
- Tests: seen (115 Vitest tests in 8 files and 27 Foundry tests, per README).
- Rel: **4**

**4. ClawGuard**
- Event: HackMoney 2026. Prize: ENS "Integrate ENS".
- URL claimed by the ETHGlobal page: https://github.com/koshikraj/clawguard. **It returns 404** (API and web), so it is [UNVERIFIED] and possibly deleted or private. Do not use it as a source. Live demo: https://clawguard.app (not checked).
- Mechanism (from the showcase page): an OpenClaw agent screens each proposed transaction against learned behaviour and hard guardrails. Safe ones are partially signed, risky ones go to the user over Telegram or WhatsApp, and malicious ones are blocked.
- Tests: unknown. Rel: **3** (concept only; an LLM screens the transaction, which is itself injectable).

**5. Companeon AI**
- Event: MetaMask Advanced Permissions Hackathon 2025, 1st place, New Project Track (per repo description and README).
- URL: https://github.com/richardjaee/companeon-ai (verified)
- Stars 1; last push 2026-02-25; TypeScript.
- Solves: a wallet-native AI agent with a ReAct loop and Gemini function calling.
- Security: ERC-7715 scoped, time-bound permissions with per-period spend limits and instant revocation, executed through `DelegationManager.redeemDelegations()`. `ask` or `auto` confirmation modes, GoPlus recipient checks, duplicate prevention and an iteration cap. The README says nothing on prompt injection. The agent backend is a hosted Cloud Run service with Firestore, so it is not local-first.
- Tests: not seen (README mentions none).
- Rel: **3**

**6. Draint (Drain't)**
- Event: a MetaMask-related cook-off with Venice and 1Shot (HackQuest page does not name the hackathon). Prize: none stated.
- URL: https://github.com/DraintAi/draint-fe (verified; org page https://github.com/DraintAi). Stars 0; last push 2026-06-15; TypeScript.
- Solves: transaction and signature screening in a MetaMask Snap.
- Security: the Snap intercepts Permit/Permit2 spender phishing, EIP-7702 delegation targets and malicious call targets. A bytecode-heuristic classifier hands borderline cases to Venice AI. Its enforcer `DraintCuratedTargetsEnforcer` is built on delegation-framework v1.3.0. This is the closest repo found to "Permit2/EIP-712 phishing detection". The Snap source lives in the `snap/` folder; I did not read it.
- Tests: not seen. Remote LLM calls for borderline cases conflict with privacy.
- Rel: **4**

**7. Guardian Agent (policy-bound ZeroDev Kernel agent)**
- Event: none stated.
- URL: https://github.com/mrmushii/guardian-agent (verified). Stars 0; last push 2026-10-20; TypeScript.
- Security: the model may only choose a bounded percentage or WAIT, and unknown fields are rejected. Code sets amounts and addresses. A ZeroDev session key limits the agent to two swap functions, a token cap, a recipient lock, 6 operations per day, 7-day expiry and paymaster-only gas. The session key is AES-GCM encrypted. UserOps are simulated before submission. The README says injected chat instructions "can only produce suggestions", and it discloses a gap: sell-side `amountOutMinimum` is not constrained on-chain.
- Tests: seen (Vitest unit tests, DB invariants, Playwright E2E, replayed-signature SIWE smoke test, on-chain Base Sepolia harness, AI eval with 15 scenarios).
- Rel: **5**

**8. Koushik00356/ERC (on-chain policy layer and adversarial harness)**
- Event: none.
- URL: https://github.com/Koushik00356/ERC (verified). Stars 0; last push 2026-10-30; Solidity and JavaScript (Hardhat).
- Security: assumes the agent is compromised by prompt injection. Six owner-controlled rules (PerTxCap, Allowlist, ApprovalCap, VelocityBreaker, RollingCap, Timelock). Experiments E1-E5 measure realised loss against an adaptive adversary, and the README reports the velocity breaker cuts loss from 100 ETH to 4.62 ETH.
- Tests: seen (19 tests in `test/policies.test.js`, plus experiments).
- Rel: **4** (useful for evaluation methodology; on-chain rather than local-first)

**9. EngrIbadUllah/agent-wallet**
- Event: README says submitted to a 2026 Shenzhen FinTech competition (not independently confirmed).
- URL: https://github.com/EngrIbadUllah/agent-wallet (verified). Stars 0; last push 2026-10-18; Python (Flask), HTML UI.
- Solves: natural-language payments on Ethereum Sepolia, native coin only.
- Security: an AI parser (Claude or regex fallback) emits a structured request. A deterministic `policy.py` returns BLOCK, CONFIRM or AUTO using per-tx limit, daily budget, trusted-contact allowlist, gas reserve and a kill switch. Keys stay in a local `.env`. The ledger is hash-chained. A built-in red-team simulator runs 6 attacks: prompt injection, wallet drain, malformed address, negative amount, zero-value trick and address poisoning.
- Tests: seen (`tests/pytest/test_policy.py`, pytest). No CI seen.
- Rel: **4** (small, but closest to the NL-to-tx plus red-team shape and local-first)

**10. BlackHelio/agent-wallet**
- Event: none.
- URL: https://github.com/BlackHelio/agent-wallet (verified). Stars 0; last push 2026-11-08; Python.
- Security: a separate `walletd` signer holds keys (scrypt plus XChaCha20-Poly1305). Policy is enforced in the signer (per-tx and daily caps, payee and chain allowlists) and survives a compromised plugin, gateway or prompt. Approval needs a human passphrase, which an operator token can't supply. It fails closed when locked. Settings are HMAC-signed and receipts form an Ed25519 hash chain. Chains: mainly Monero and Bitcoin, with optional Base and Polygon EVM. Not Ethereum-first.
- Tests: seen (`tests/`, `.github/workflows`; includes a test that agent-visible responses contain no key-shaped data).
- Rel: **4** (best reference for process-isolated signer plus passphrase approval)

**11. Web3 Companion (BlockSec)**
- Event: none (research preview, June 2026).
- URL: https://github.com/blocksecteam/web3-companion (verified). Stars 12; last push 2026-06-21; Go; MIT.
- Security: a standalone Go Secure Signature Module is the only component that touches keys, and the agent sees only an intent ID. Seven-step signing path: delegation check, simulation, security check, agent review, policy evaluation, passkey (WebAuthn) approval, then signing. A verdict binds to the exact intent, and a rebuilt transaction is rechecked. Auto-sign is off by default. The blog admits the LLM review layer can be bypassed by prompt injection, so hard policy is the backstop. Has `SECURITY.md`, `docs/SECURITY_DESIGN.md` and `.gitleaks.toml`.
- Tests: seen (`tests/` with Go unit, integration and Playwright E2E; `TESTING.md`).
- Rel: **5**

**12. HumanSign**
- Event: ETHGlobal New York 2026. Prize: none listed.
- URL: https://github.com/ATalhaTimur/HumanSign (verified). Stars 0; last push 2026-06-15; TypeScript.
- Security: on-chain spending vault with per-tx and daily limits, and a biometric World App approval above the limit. Approvals are read from the chain. ENS name and ERC-8004 identity for audit.
- Tests: not checked. Rel: **3**

**13. Agent Command Center**
- Event: ETHGlobal Buenos Aires. Prize: none listed.
- URL: https://github.com/leeederek/agent-command-center (verified). Stars 0; last push 2025-11-23; TypeScript (Next.js).
- Security: ephemeral per-agent wallets, budget limits, an API-route "firewall" validating every agent intent, x402-based access control and audit logs.
- Tests: not checked. Rel: **2**

**14. Aye**
- Event: Open Agents (ETHGlobal). Prize: none listed.
- URL: https://github.com/ShadowSong-dev/Aye (verified). Stars 1; last push 2026-09-15; TypeScript.
- Security: a DeepSeek agent produces Sepolia transaction proposals, and a human says "Aye" or "Nay" before signing. "The wallet owner, not the model, is the safety layer."
- Tests: not checked. Rel: **3**

**15. Delegata**
- Event: found through ERC-7715 search. No prize known.
- URL: https://github.com/Ayomisco/Delegata (verified). Stars 0; last push 2026-03-23; TypeScript.
- Solves: scoped, revocable, sub-delegatable spending permissions for AI agents, built on the MetaMask Delegation Framework.
- Tests: not checked. Rel: **3**

**16. ShieldAI (Monad)**
- Event: MetaMask Smart Accounts x Monad x Envio hackathon. Prize: Best AI Agent ($1,000), per the Envio blog.
- URL: https://github.com/officialcmg/shieldai-monad (verified; the Envio blog gave only a caption, and I inferred the URL and it resolved). Stars 0; last push 2025-10-23. The README was not read, so its mechanism is [UNVERIFIED] beyond "AI-powered autonomous wallet guardian". Monad, not Ethereum mainnet.
- Rel: **2**

**17. AFBAP (agentic-ethereum)**
- Event: Agentic Ethereum 2025. Prize: Coinbase AgentKit Pool Prize.
- URL: https://github.com/hooperben/agentic-ethereum (verified). Stars 0; last push 2025-02-09; TypeScript.
- Security: voice input, an AgentKit backend builds the transaction, and the user accepts before signing with a Coinbase embedded wallet. The team says the demo was not finished.
- Rel: **2**

**18. EAM (Ethereum Agent Manager)**
- Event: Agentic Ethereum 2025. Prize: Coinbase AgentKit Pool Prize.
- URL claimed by the showcase: https://github.com/HappyFox001/EAM. **Returns 404**, so it is [UNVERIFIED].
- Mechanism (showcase): RAG-based intent-to-transaction JSON plus a "security check model" using static analysis and scam detection.
- Rel: **2**

**19. La Wallet**
- Event: Agentic Ethereum 2025. Prize: Coinbase AgentKit Pool Prize.
- URL: https://github.com/BrunoEleodoro/ethglobal-agentic-2025 (verified; the showcase page lists this repo, but I did not confirm it is the La Wallet code). Stars 0; last push 2025-02-09; TypeScript.
- Security: the AI shows a summary and the user approves before signing.
- Rel: **2**

**20. WTF: AI+Wallet (wallet-transfer-framework)**
- Event: ETHGlobal Bangkok 2024. Prize: none listed.
- URL: https://github.com/kryptogo/wallet-transfer-framework (verified). Stars 0; last push 2024-11-17; Dart.
- Solves: natural-language input parsed by GPT into a structured transaction object. No policy layer described. Rel: **2**

### B. MetaMask Snaps and transaction insights

**21. Wallet Guard Snap**
- Event: none (commercial product, Consensys Diligence audited the `snap` package).
- URL: https://github.com/wallet-guard/wallet-guard-snap (verified). Stars 18; last push 2026-11-04; TypeScript; Apache-2.0/MIT0.
- Solves: transaction insights and approval-revoke alerts inside MetaMask. It states that signatures are not supported by Snaps.
- Security: a threat engine shared with their extension. Whether analysis runs locally or remotely is unclear (the dashboard is clearly remote), so transaction data may leave the machine. Read `packages/snap/snap.manifest.json`.
- Tests: not seen at the top level (a Sonar config exists). Rel: **3**

**22. Blackbelt Snap**
- Event: ETHBogota 2022. Prize: not stated by MetaMask's article.
- URL: https://github.com/s-a-malik/blackbelt (verified). Stars 1; last push 2022-11-13; TypeScript with a Flask backend.
- Solves: contract risk score (0-100) in the transaction insights panel. It sends the recipient address to a remote server and combines Etherscan, Coinbase Cloud and a community report list.
- Security: privacy cost (every address leaks to the server). Tests: not checked. Rel: **2**

**23. spam-protector-snap**
- Event: ETHIndia 2023. Prize: 2nd place, Airstack "Best overall use of Airstack APIs".
- URL: https://github.com/gulshanvas/spam-protector-snap (verified). Stars 1; last push 2024-03-06; TypeScript.
- Mechanism: scores counterparties through Lens and Farcaster social data via Airstack. Tests: not checked. Rel: **1**

**24. Snap Saver**
- Event: ETHGlobal Buenos Aires. Prizes: Ledger "Clear Signing (ERC-7730)" 1st place and Anchorage Digital "VisualSign".
- URL: none on the showcase page, so no GitHub URL is available [UNVERIFIED].
- Mechanism: a Snap that previews transactions using ERC-7730 and VisualSign, through an Express bridge to a gRPC service. Rel: **3**

**25. ziad-saab/metamask-snaps-transaction-insights-workshop**
- Event: workshop material (2023).
- URL: https://github.com/ziad-saab/metamask-snaps-transaction-insights-workshop (verified). Stars 6; last push 2023-07-11; TypeScript.
- Use: minimal `onTransaction` example. Rel: **2**

**26. MetaMask/snaps**
- URL: https://github.com/MetaMask/snaps (verified). Stars 859; last push 2026-11-06; TypeScript.
- Security: the Snaps platform, with `onTransaction` insights, SES/LavaMoat isolation and permission manifests. Large test suite (assumed). Rel: **3**

**27. MetaMask/template-snap-monorepo**
- URL: https://github.com/MetaMask/template-snap-monorepo (verified). Stars 125; last push 2026-09-24; TypeScript. Starting template. Tests assumed. Rel: **2**

### C. Delegation, permissions and sandbox infrastructure

**28. MetaMask/delegation-framework**
- URL: https://github.com/MetaMask/delegation-framework (verified). Stars 230; last push 2026-11-04; Solidity.
- Security: ERC-7710 contracts with caveat enforcers for scoped on-chain spending limits. Foundry tests (assumed). Rel: **4**

**29. MetaMask/smart-accounts-kit**
- URL: https://github.com/MetaMask/smart-accounts-kit (verified; `MetaMask/delegation-toolkit` redirects here). Stars 64; last push 2026-11-06; TypeScript.
- Mechanism: viem-based toolkit including ERC-7715 Advanced Permissions requests. Tests assumed. Rel: **4**

**30. LavaMoat/LavaMoat**
- URL: https://github.com/LavaMoat/LavaMoat (verified). Stars 1245; last push 2026-11-07; JavaScript.
- Security: dependency sandboxing with per-package policies. Tests assumed. Rel: **3**

**31. endojs/endo (SES)**
- URL: https://github.com/endojs/endo (verified). Stars 1072; last push 2026-10-29; JavaScript.
- Security: SES hardened JavaScript and Compartments, for sandboxing untrusted tool code. Tests assumed. Rel: **3**

**32. zodiaceco/zodiac-modifier-roles**
- URL: https://github.com/zodiaceco/zodiac-modifier-roles (verified; `gnosisguild/...` redirects here). Stars 144; last push 2026-11-05; TypeScript and Solidity.
- Security: fine-grained calldata-level permissions (targets, selectors, parameter conditions) for Safe. Large parameter-condition engine; tests assumed. Rel: **4**

**33. safe-fndn/safe-smart-account**
- URL: https://github.com/safe-fndn/safe-smart-account (verified; `safe-global/...` redirects here). Stars 2189; last push 2026-10-30. Multisig and module architecture. Tests assumed. Rel: **2**

### D. Standalone libraries (decoders, clear signing, MCP, agent SDKs)

**34. ethereum/clear-signing-erc7730-registry**
- URL: https://github.com/ethereum/clear-signing-erc7730-registry (verified; the LedgerHQ URL redirects here). Stars 131; last push 2026-11-06; JavaScript.
- Solves: the ERC-7730 descriptor registry for readable calldata and EIP-712. Security: schema validation in CI (assumed). Rel: **5** (offline decoding data for readable previews)

**35. sourcifyeth/clear-signing**
- URL: https://github.com/sourcifyeth/clear-signing (verified). Stars 6; last push 2026-10-29; TypeScript.
- Solves: an ERC-7730 implementation in TypeScript, so descriptors can be rendered locally. Tests: not checked. Rel: **4**

**36. LedgerHQ/python-erc7730**
- URL: https://github.com/LedgerHQ/python-erc7730 (verified). Stars 2; last push 2026-11-07; Python. Descriptor validation and utilities. Tests assumed. Rel: **3**

**37. lambdaclass/eth-agent**
- URL: https://github.com/lambdaclass/eth-agent (verified). Stars 10; last push 2026-02-02; TypeScript (with Foundry contracts).
- Security: per-tx, hourly and daily caps, swap and bridge limits, an `onApprovalRequired` callback, safety presets, preview and blockers, and session keys with `maxValue` and `validUntil`. Only two runtime dependencies. No prompt-injection defence described.
- Tests: seen (Vitest unit, E2E against Anvil, fuzz and property tests; 95% coverage badge, unaudited by me).
- Rel: **4**

**38. coinbase/agentkit**
- URL: https://github.com/coinbase/agentkit (verified). Stars 1354; last push 2026-10-14; TypeScript.
- A broad agent wallet SDK. Its README says it does not gate transfers behind human approval, enforce spend caps or allowlist destinations. Rel: **2**

**39. wallet-agent/wallet-agent**
- URL: https://github.com/wallet-agent/wallet-agent (verified). Stars 6; last push 2026-02-02; TypeScript. An MCP server for EVM wallet interactions. Mechanisms not read. Rel: **3** (candidate to inspect)

**40. agenticvault/agentic-vault**
- URL: https://github.com/agenticvault/agentic-vault (verified). Stars 4; last push 2026-02-20; TypeScript. Server-side EVM signing with AWS KMS and DeFi protocol awareness, exposed to agents. Not read. Rel: **3**

**41. Akixama/intent-firewall**
- URL: https://github.com/Akixama/intent-firewall (verified). Stars 0; last push 2026-09-08; TypeScript. "Policy-enforced transaction guardrails for agentic wallets." Not read. Rel: **3**

**42. altananetwork/altana-sdk**
- URL: https://github.com/altananetwork/altana-sdk (verified). Stars 4; last push 2026-11-05; TypeScript. Non-custodial agentic wallet with onchain session-key delegation, SDK and MCP server. Not read. Rel: **3**

**43. ChainGPT-org/chaingpt-claude-skill**
- URL: https://github.com/ChainGPT-org/chaingpt-claude-skill (verified). Stars 7; last push 2026-11-02; TypeScript. Custody-free MCP tools for Claude Code, with a stated "agent wallet prompt injection can't drain". Not read in depth. Rel: **3**

**44. RabbyHub/Rabby**
- URL: https://github.com/RabbyHub/Rabby (verified). Stars 1931; last push 2026-11-07; TypeScript. A full wallet with pre-sign transaction simulation and a rule-based security engine, so a source for the decode and risk UX. Tests assumed. Rel: **3**

**45. MetaMask/eth-phishing-detect**
- URL: https://github.com/MetaMask/eth-phishing-detect (verified). Stars 1349; last push 2026-11-08; TypeScript. A domain blocklist and fuzzy-matching detector that works locally. Tests assumed. Rel: **3** (offline phishing domain checks for any web content the agent reads)

**46. Uniswap/permit2**
- URL: https://github.com/Uniswap/permit2 (verified). Stars 953; last push 2024-08-19; Solidity. The Permit2 contract and EIP-712 structs the phishing detector must parse. Foundry tests assumed. Rel: **2** (reference, not a defence)

**47. wevm/viem**
- URL: https://github.com/wevm/viem (verified). Stars 3636; last push 2026-11-08; TypeScript. ABI and typed-data decode and EIP-712 hashing used by most of the repos above. Rel: **3**

**48. foundry-rs/foundry**
- URL: https://github.com/foundry-rs/foundry (verified). Stars 10769; last push 2026-11-08; Rust. Anvil forks and `cast` give local transaction simulation. Rel: **3**

Not indexed because they are not Ethereum, or I could not verify them:
- `0xAxiom/agentguard` (Solana firewall with 19 prompt-injection patterns): GitHub returns 404, [UNVERIFIED].
- `GitLoopDesign/agent-wallet` (capped, human-approved MCP payment rail): 404, [UNVERIFIED].
- `Theoddalex/agentpay` and `zkwasm/ai-agent-wallet`: both 404, [UNVERIFIED].
- `tetherto/wdk-mcp-toolkit` is verified (stars 4, last push 2026-10-28, archived), but it is not an Ethereum-first wallet and is archived, so I left it out.

## 3. Top 6 repos to deep-dive, and what to look for

1. **blocksecteam/web3-companion** (Go). The most complete reference architecture.
   - Read the SSM boundary, which is the only component that touches keys.
   - Read how an "intent ID" binds simulation, the security verdict and the signature, and how a rebuilt transaction is forced to be rechecked.
   - Read the seven-step path in `internal/` and check that no code path skips a step.
   - Read `docs/SECURITY_DESIGN.md`, `TESTING.md` and what the Go tests assert.
   - Check how the policy is kept from agent-writable storage, the passkey approval flow, and how the agent-review prompt is hardened.

2. **shivanshxyz/circuitbreaker** (Flowguard, ETHGlobal NYC 2026). The best fit for "LLM cannot create calldata".
   - Look at the planner/executor split and where calldata is built.
   - Look at how the EIP-712 approval binds wallet, target, calldata hash, policy digest, expiry and nonce, and at the signer verification.
   - Read `tests/` for the adversarial cases (tampered calldata, expired flows, wrong signer, unlimited approvals) and `ledger/erc7730`.
   - Check what the LI.FI dependency does to local-first operation.

3. **mrmushii/guardian-agent**. A good model for strictly typed LLM output and tests.
   - Look at the schema that rejects unknown fields and the address scrubbing.
   - Look at the fail-closed paths, the "agent can only narrow authority" rule, and the `eval:ai` scenarios (15 scenarios on 2 models), which seed an injection test set.
   - Look at the session-key permission set and the disclosed `amountOutMinimum` gap.

4. **Draint (DraintAi/draint-fe), `snap/` folder**. The nearest Permit/Permit2 and EIP-7702 phishing code.
   - Check the handlers (`onSignature`, `onTransaction`) and the Snap manifest permissions (network access, endowments).
   - Check which Permit2 and EIP-712 fields are decoded and how the heuristic classifier scores them.
   - Check what leaves the machine when the Venice LLM is called, since that conflicts with data privacy.
   - Note that tests are absent, so plan to add them.

5. **EngrIbadUllah/agent-wallet** and **BlackHelio/agent-wallet** (read together).
   - From the first: `policy.py` tiers, the red-team simulator's six attacks (including address poisoning), and the hash-chained ledger.
   - From the second: the separate `walletd` process, passphrase approval that an operator token can't give, fail-closed lock behaviour, the test that responses contain no key-shaped data, and HMAC-signed settings.
   - Together they cover the local, process-isolated NL-to-tx loop with a testable attack suite.

6. **ethereum/clear-signing-erc7730-registry** with **sourcifyeth/clear-signing**. The data and renderer for readable previews.
   - Check the JSON schema, how descriptors map calldata and EIP-712 fields to display formats, and the registry's coverage of Permit2, Uniswap, Aave and token approvals.
   - Check the Sourcify TypeScript renderer for offline use: does it need network access, and what happens when no descriptor exists (fall back to a "blind" warning)?
   - Look for how descriptors are verified and pinned so a poisoned registry can't mislead the user.

Runners-up: `MetaMask/delegation-framework` caveat enforcers (on-chain limits), `zodiaceco/zodiac-modifier-roles` (calldata-level conditions), `Koushik00356/ERC` (the loss-based adversarial evaluation method), and `lambdaclass/eth-agent` (tested SDK with preview and approval callbacks).

## 4. Gaps and caveats

- No winners list was found for the ETHBogota 2022 MetaMask Transaction Insights track or for the 2025-26 Dev Cook-Offs. Prize claims above come only from each project's own page.
- Stars are all low for hackathon repos (0-18), so quality varies widely. Treat each as a pattern, not a dependency.
- "Last push" is `pushed_at` from the search API, not an inspected commit history.
- Prompt-injection resistance was claimed by many READMEs, but I verified test evidence only for the repos marked "seen".
- The ETHGlobal 2026 events are recent; I did not check whether more prize results have been published since.
