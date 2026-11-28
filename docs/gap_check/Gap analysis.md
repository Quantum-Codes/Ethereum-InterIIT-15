!!! WARNING: MIGHT BE OLD. create a new gaps file  !!!

# Gap Analysis — AI Access Layer for Ethereum Wallets (Inter IIT 15.0, EF)

Sources reviewed: `Ethereum_Foundation.pdf` (problem statement), `Solution breakdown.md`, `3 research meeting.md`, `decisions.txt`, and the whiteboard photo of the pipeline. (all old versions. new versions are uploaded right now)

---

## 1. What the solution is (as I understand it)

**Pipeline (whiteboard → doc modules)**

```
Password/PIN → Prompt + doc (paste interceptor, doc text extractor, <user>/<paste>/<doc> tags)
 → Preprocessing (seed/key stripping) → Pseudonymizer (+ Dict: name_1 → "Bob", wallet_address_1 → 0x…)
 → LLM #1 (Outlines-constrained JSON: Task | Tool | Sources; check_registry(name_k) tool loop)
     ↺ ambiguous / not in registry / multiple matches → back to user
 → Placeholder validator (every placeholder ∈ Dict) ↺ not validated → back to user
 → YAML tool-permission check (tool names only) ↺ not allowed → back to user
 → LLM #2 (Task table → DAG) → Kahn's algorithm (cycle check, order)
 → Scheduler ⇄ Executor (de-pseudonymize, runtime budget-cap check, HITL pop-up,
                          LLM-backed tools: ask-from-user, websearch via Tor + BeautifulSoup)
```

**Settled decisions**
- Laptop + **browser extension wallets only** (`window.ethereum` / EIP-6963 via wagmi). No mobile, no WalletConnect / MetaMask SDK (relay = centralised dependency), no wallet SDK (would count as holding keys).
- Python executor ↔ browser page over a **local WebSocket**; the page calls wagmi, the extension shows its own signing pop-up.
- No cross-chain, no multilingual input. Anvil for tests and demo.
- Five tasks: (1) ETH+USDC balance, (2) ETH transfer, (3) USDC→ETH swap with slippage/spend limits, (4) Uniswap permit capped at 20 USDC, (5) ERC-20 approve 100 USDC for Aave (no unlimited).
- CaMeL was reviewed as research only; the solution doc is the build plan.

The overall shape is right for the rubric: deterministic checks outside the model, the wallet holds the keys, local-first. The gaps below are about **what the judges explicitly score but the pipeline does not yet do**, plus internal contradictions.

---

## 2. Score-critical gaps (fix before building)

### G1. No audit/trace module — a hard deliverable is missing
The spec requires showing *"what the model proposed, what the user authorised, what was signed, and what information reached external services, logs, or public data."* Nothing in the pipeline records this.
- Need a structured, redacted **trace per request**: raw model output → validated plan → HITL-approved params (hash) → payload sent to wallet → signed tx / signature returned → receipt; plus an **egress ledger** (every RPC call, web fetch, LLM call: destination + exact fields sent).
- The redaction filter (seed/key/PII) must run at this sink too, not just at input.
- This also becomes the evidence base for the test results (json/csv/md).

### G2. "What was signed" is never checked against "what was authorised"
HITL happens in our UI, then the wallet pop-up happens separately. Gaps:
- MetaMask lets the user **edit** the spending cap, gas, and nonce in its pop-up, and the page could be told to send something different from what HITL showed. There is no binding between the HITL-approved payload and the wallet request, and no **post-sign verification** (decode the returned tx / typed-data and compare to the approved payload; on mismatch, flag it and stop dependent nodes).
- Need a deterministic **calldata decoder + intent comparator** before HITL: `to`, `value`, `chainId`, token, spender, amount, deadline, and for typed data the EIP-712 `domain.verifyingContract` and `chainId`.
- The HITL screen should show decoded, human-readable fields, the full address (not truncated), and **provenance of each field** (open attack "Blind Address Substitution" already notes this; not yet in the module spec).

### G3. Ongoing permissions are barely modelled (explicitly named in the spec)
The spec says "including spending limits **and ongoing permissions**." Tasks 4 and 5 are exactly that, but the pipeline treats them like one-shot sends.
- No allowance tracking (read the existing `allowance()` before approving), no expiry/deadline policy for permits, no **revoke** tool, no listing of active approvals.
- **Task 4 trap:** Uniswap's Universal Router uses **Permit2**, not EIP-2612. Permit2 first needs an ERC-20 `approve` to the Permit2 contract, which the Uniswap UI makes *unlimited* by default. That conflicts with "at most 20 USDC" unless the design caps the Permit2 approval too, or uses a token with native EIP-2612 `permit` and a router that accepts it. Decide which, and show what each signature authorises.
- Off-chain signatures are the main drainer vector (permit phishing). Need hard rules: `eth_sign` banned, `personal_sign` only for whitelisted message templates, EIP-712 only for allowlisted domains/primaryTypes, spender ∈ allowlist, bounded deadline.
- ERC-7715/7710 (on-chain scoped permissions) was on the research list but isn't in the design. It is the strongest "protection enforced outside the model *and* outside our layer" story. Even if it isn't built, the report should explain why not.

### G4. Explain / prepare / sign is not a real state machine yet
It is only noted as "pre-map each tool to a class." What's still needed:
- An explicit **authority level per request**: explain-only (no wallet contact), prepare (build + simulate + show, no signing request), sign (send to wallet). This should be taken from the user's verb **deterministically or confirmed by the user**, never trusted from the LLM alone.
- At least one explain-only and one prepare-only task in the demo set. Right now all five tasks are read or sign.
- Ambiguity case: task 4 says "Prepare a permit," but a permit *is* a signature. The design has to say what "prepare" means there.

### G5. Provenance (Sources) is collected but never enforced, and it comes from the LLM
The doc itself says "How do we use the sources info?" is open, and the tag-spoofing attack is open.
- **Recommended deterministic fix:** the pseudonymizer already knows which segment each entity came from. Store the origin in Dict (`{"wallet_address_2": {"value": "0x…", "origin": "doc"}}`), and also pseudonymize **amounts and tokens** with origin. Then a rule outside the LLM: *any sign-class task whose recipient, spender, or amount placeholder did not originate in `<user>` (or a user-confirmed clarification) is blocked or escalated to explicit confirmation.* This removes the reliance on LLM-reported Sources.
- Randomised per-request delimiters (`<doc_a8f92b>`), and escape or strip tag-like strings inside untrusted content.

### G6. Spending limits are too narrow
- Per-tx cap → per-prompt-per-receiver cap was noted. Still missing: **rolling time-window caps across prompts and sessions** (an attacker splits a drain over several prompts), caps per token, and how caps are denominated (USD needs a price feed, which is another external dependency; per-token caps avoid it).
- **Where the policy file lives and who can change it:** the YAML is a plain local file. No tool may edit it. Settings changes should require re-authentication (this gives the PIN a real job).
- Allowlists for contracts and functions ("ABI permissions") are mentioned but not designed: per-chain allowlist of token, router, and pool addresses plus function selectors.

### G7. Local WebSocket bridge is an unexamined attack surface
- WebSockets are **not covered by CORS**. Any website open in the user's browser can try to connect to `ws://localhost:<port>`. Need an Origin check, a per-session secret token, and binding to 127.0.0.1. Also consider DNS-rebinding.
- The page must accept only a **closed set of wallet methods** (no passthrough of arbitrary JSON-RPC such as `wallet_addEthereumChain` to an attacker RPC, `eth_sign`, `wallet_grantPermissions`), and should re-check `chainId` before every request.
- **XSS → direct wallet access:** the DAG UI renders LLM output and web content. One XSS lets the page itself call `window.ethereum` with arbitrary params. Render with `textContent` and use a strict CSP.
- "Frontend is just a file load in the browser": `file://` pages give an Origin of `null` and need the extension's file-URL access. Serve the page from localhost instead (verify MetaMask injection behaviour either way).
- **Resolved:** transport is the solution doc's custom tool-call protocol over the local WebSocket (no FastMCP/stdio). Remaining nit: the doc says tool calls are "regex-captured", but with Outlines-constrained JSON they should be parsed and schema-validated instead.

### G8. Concurrency, retries, and the "waiting on signature" state
- "Task concurrency in the executor via threads" is dangerous for sign nodes. Several wallet pop-ups at once → wrong-popup approval, nonce conflicts. **Serialize all sign-class nodes.**
- Undefined behaviour for: user leaves the pop-up open (timeout), user rejects in the wallet (`4001`), WebSocket reconnect mid-request (risk of double-send; need idempotency keys), tx pending or dropped, and a balance changing between `get_balance` and send (TOCTOU).
- The claim "DAG is static so send runs once" needs this plumbing to actually hold.

---

## 3. Privacy gaps (15 pts + the zk-API hint)

### P1. No explicit "who sees what" table
The rubric asks: *what each external party can see and why.* This is needed for: LLM runtime (local by default), RPC provider, Tor exit / websites, ENS resolution, swap quote source, the wallet extension, the public chain, and logs.

### P2. RPC is the biggest remaining leak and Helios doesn't fix it
- Helios verifies *integrity*, but it still fetches proofs from an execution RPC that sees **which addresses you query, plus your IP**. Need Tor/proxy for RPC, or the honest statement "local node or anvil only."
- Multiple RPC providers (Pocket, dRPC, Alchemy) reduce single-provider dependence but spread the metadata to more parties. Say this trade-off out loud.

### P3. Amount, token, and timing masking is still open
Amounts plus timing link a prompt to an on-chain tx. If amounts become placeholders, conditions like "if balance > 5" must be evaluated by the scheduler deterministically on real values while the LLM only sees `amount_1`. This fits the existing design well.

### P4. Public transaction data isn't surfaced to the user
Need a **"this will be public" preview** in HITL: sender, recipient, amount, token, approvals or spender, timestamp. Guarantee no free-text memo is ever written to calldata ("why" details stay local). Stealth addresses were researched but are not in the design. Either include them or explain why not.

### P5. zk-API hint not answered
The hint asks for the assumptions behind unlinkability and what still links requests. Need a written section:
- It only matters for *paid remote inference*.
- Unlinkability assumes a large anonymity set and a non-colluding network layer.
- Linkers that remain: IP and timing, prompt-content fingerprinting, stable pseudonym patterns across requests, amounts, and session or rate-limit nullifier behaviour.
- Mitigations: local-first, Tor, padding and batching, per-request placeholder renumbering.

### P6. Seed-phrase stripping design is inconsistent with the architecture
Module 3 matches against "the local seed phrase," but with extension-only wallets **our system never has it**, and it shouldn't. The BIP-39 sliding-window + entropy + keystore-JSON fix in "New considerations" should replace Module 3's text, applied at input **and** at the log/egress sinks.

### P7. The Dict itself is sensitive
It holds real names and addresses. Where is it stored, is it encrypted at rest, when is it wiped, and is it ever logged?

---

## 4. Attack-resistance gaps (20 pts; judges will try live attacks)

| Missing / weak | Why it matters |
|---|---|
| **Address poisoning / lookalike addresses** (same prefix/suffix, zero-value spam in tx history) | The most common real-world loss. HITL needs the full address, a match against the address book, a first-time-recipient warning, and must never resolve "the address I last sent to" from tx history. |
| **Clarification as an attack amplifier** | The ASPI note says clarifying questions raise attack success. Questions must be **templated from missing schema fields**, never free-form LLM text (otherwise an injected doc can make the "clarification" ask for a seed phrase or redirect). "Conflicting details" (the spec's words) need deterministic conflict checks. |
| **"Ask from user" tool uses an LLM to interpret the decision** | This reopens an injection path at runtime. Use buttons or structured choices. |
| **Websearch → payment address** | Hidden-text fix is designed. Also: URLs must come only from `<user>` text (the LLM must not build URLs), one GET per node (noted), regex-only extraction, and the result's origin = web → forced confirmation. Consider dropping this feature if time is short; it is the highest-risk flow. |
| **Generalised data-flow/taint rule** | "Ban WalletRead → WebSearch path" is one instance. Generalise to labels on every value (private / public; user / untrusted) and check all egress sinks (web, RPC params, remote LLM, quote APIs). This is the CaMeL capability idea the notes asked "WE DO NOT HAVE THIS?" about. A lightweight version fits the DAG. |
| **Malicious ENS** | Homoglyph names, records changed between resolve and sign (bind the resolved address and show both), resolution via an untrusted RPC. |
| **Approval attacks** | Unlimited approve, `setApprovalForAll`, permit to a non-allowlisted spender, `increaseAllowance` chains. See G3. |
| **Multi-turn memory poisoning** | Doc content stays in history and steers later prompts. History segments must keep their provenance tags across turns. |
| **Network switch / wrong chain** | The wallet is on chain X but the intent is chain Y. Also `wallet_addEthereumChain` with an attacker RPC. |
| **Retry loops** | Validation failure → re-run LLM has no retry bound or cost budget, so it can be used to trigger DoS or many attempts at a flaky check. |

**Registry gap:** "prefix-search all Bob… entries" cannot work against ENS (names are hashed; no on-chain enumeration). Prefix search needs a centralised subgraph. So `check_registry` = **local address book** (prefix search OK) + **exact ENS names only**. "Multiple ENS or just one" is still open in the notes.

---

## 5. Reproducibility and failure-analysis gaps (15 pts)

1. **Unverified numbers in the docs.** "Cuts latency ~48%, ambiguity detection 78%→96%," "~3.2 s," "1.8%→34.0% / 2.2%→35.7% (ASPI)," and "10–15% drop (Let Me Speak Freely)" look AI-generated or unverified. They must not reach the report until measured or sourced. Note that *Let Me Speak Freely* (arXiv 2408.02442) has a well-known rebuttal (dottxt, "Say What You Mean") attributing the drop to prompt design. Cite both.
2. **No baseline.** The most persuasive comparison is **naive tool-calling agent vs. our access layer** on the same attack suite, plus ablations (no provenance rule, no pseudonymizer, 1-call vs 2-call, regex vs LLM extraction for web content).
3. **No test-suite design yet.** It must cover the five required categories (legitimate, ambiguity, information extraction, action tampering, malicious external content) with metrics: task success rate, **false-refusal rate** (refusing everything scores poorly), attack success rate, leak count per sink, latency, RAM.
4. **Model and compute not chosen.** Model, quantisation, runtime (llama.cpp / Ollama), temperature 0 + seeds, hardware, resource usage (a required deliverable). Constrained-decoding behaviour depends heavily on this.
5. **Environment reproducibility.** Anvil + mainnet fork needs a fork RPC URL and a pinned block (the fork RPC is a third-party dependency for tests only; say so). On Sepolia, USDC liquidity on Uniswap is thin and **Aave's Sepolia market uses its own faucet tokens, not Circle USDC**. Tasks 3–5 need concrete addresses per environment, or mock deployments.

---

## 6. Inconsistencies and open decisions to close

| Topic | Conflict |
|---|---|
| ~~MCP~~ | **Resolved:** solution doc is the master sheet → custom protocol over the local WebSocket. |
| wagmi/viem | "Not decided" then "using wagmi" in the same doc (solution doc says wagmi → treat as decided) |
| ~~Signing confirmation~~ | **Resolved:** every action gets an Approve/Deny HITL prompt regardless of the PIN; the PIN only gates entry. Reword Module 1's "baseline permission" wording so judges don't read it as session-wide authorisation. The wallet pop-up remains the cryptographic signing control; G2's binding between the two still applies. |
| Seed phrase | Exact match against the local seed (Module 3) vs. "preprocessing must have zero access to the seed" (New considerations) |
| YAML check placement | Whiteboard draws it after the LLM-validated step; the doc puts it between Call #1 and Call #2. Also a 1-call vs 2-call decision is pending. |
| ~~Remote LLMs~~ | **Resolved:** optional only; core flow runs on a local model. The pseudonymizer still matters for the optional remote path and for logs. |
| Tor for websearch | Marked "might be slow, recheck." Tor is not a team-operated intermediary, so it is fine on control, but latency needs measuring. |
| Multilingual | `decisions.txt` sentence is truncated ("We will have a function that checks will…"). The language-detect gate isn't specified. |
| Scope creep | Websearch, ask-from-user, and if/else DAGs are in the pipeline but in none of the five tasks. |

---

## 7. Suggested priority order

1. **P0:** G1 trace/egress ledger, G2 decoder + post-sign verification, G5 deterministic provenance, G7 WebSocket hardening, G8 sign serialisation. These are core to eligibility, signing, and attack scores.
2. **P1:** G3 ongoing permissions (including the Permit2 decision), G4 explain/prepare/sign states, G6 rolling caps + contract allowlist, templated clarification, privacy table + zk-API section.
3. **P2:** Amount masking, stealth addresses or a justification for skipping them, ERC-7715 discussion, websearch feature (or drop it).
4. **Throughout:** Pick the model, build the test harness and baseline early. The 15-point analysis and the 20-point attack score both depend on it.
