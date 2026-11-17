# Summer of Bitcoin (2022–2026) Research Synthesis: AI Agent Tooling, Access Control Layers, ContextVM, and Privacy-Preserving Micropayments

## Applied Architectural Blueprint for the 12-Module Ethereum AI Wallet Access Layer

---

## Executive Summary

The emergence of autonomous AI agents executing on-chain transactions represents a fundamental paradigm shift in human-computer-blockchain interaction. When non-reasoning and reasoning Large Language Models (LLMs) are granted agency to construct transactions, route capital, and interact with smart contracts, they simultaneously introduce an unprecedented threat landscape. Traditional Web3 security architectures assume a human user visually inspecting and verifying serialized transaction parameters in a wallet extension (e.g., MetaMask, Rabby). In contrast, an agentic access layer must mediate between non-deterministic, probabilistic AI outputs and strictly deterministic, immutable state transitions on decentralized ledgers.

This research report synthesizes the seminal engineering breakthroughs and peer-reviewed project reports produced within the **Summer of Bitcoin (SoB)** program between 2022 and 2026, alongside leading-edge cypherpunk protocols in the Bitcoin, Nostr, Cashu, and Model Context Protocol (MCP) ecosystems. Specifically, this analysis investigates:

1. **Deterministic Access Control Layers & Relay Gatekeeping:** Analyzing Anshuman's milestone work on `nostream` (*"Teaching a Nostr Relay to Say No: Building nostream's Access Layer"*), detailing how distributed middleware enforces cryptographic identity authentication (NIP-42), admission control policies (NIP-43), token-bucket and EWMA rate-limiting, and strict deterministic allowlists/denylists prior to event broadcast or state commitment.
2. **ContextVM (Context Vending Machine) & Decentralized MCP Transport:** Examining the architectural frameworks delivered by Khushvendra Singh (*"Escaping Rented Land: Routing Agentic Computation Over Nostr"* and *"From Protocol to Product"*) and Abhay Gupta (*"Redirects, Payments, and Shipping a Full Summer at ContextVM"*), focusing on the ContextVM Enhancement Proposals (CEP-8 and CEP-47), the separation of untrusted AI routing from local cryptographic signing, canonical invocation identity hashing (RFC 8785 JCS), and client-side `paymentPolicy` enforcement.
3. **Summer of Bitcoin AI, LLM, and Agent Tooling (2022–2026):** Reviewing Shashank Shekhar Singh’s `CodeGraphContext` (Abstract Syntax Tree knowledge graph indexing via MCP servers), Rasesh Shetty’s `GenesisKB` (fault-tolerant multi-agent pipelines, Docker Sandbox execution runners, and Redis/JWT access layers), and decentralized agent infrastructure across the Bitcoin development ecosystem.
4. **Agent Compute Marketplaces & Unlinkable Micropayments:** Dissecting `Routstr`, `PayPerQ` (PPQ.AI), `OpenClaw`, `L402` (Lightning Service Authentication Tokens), and `Cashu` (Blind Diffie-Hellman Key Exchange ecash). We establish formal mathematical threat models for privacy leakage (IP, timing correlation, token denominations, and TTFT side channels) and conduct a head-to-head comparative analysis against **Ethereum's zk-API pattern** (Groth16/Plonk membership proofs with nullifier sets).
5. **Concrete Architectural Synthesis for our 12-Module Ethereum Wallet Access Layer:** Deriving concrete mathematical models, YAML permission schemas, failure-mode mitigation trees, and benchmark evaluation frameworks to harden our 12-module pipeline against prompt injection, balance exfiltration, replay attacks, and parameter tampering.

---

```
========================================================================================================================
                                 THE AGENTIC ACCESS LAYER STRUCTURAL PARADIGM
========================================================================================================================

    UNTRUSTED ENVIRONMENT                                DETERMINISTIC CONTROL PLANE                   IMMUTABLE LEDGER
 [Natural Language Prompts]                          [Our 12-Module Access Layer]                    [Consensus Layer]
 [Third-Party Documents   ]                          ----------------------------                    -----------------
 [Web Search Scrapes      ]   +------------------>   | 1. Session Auth (PIN/NIP42)|
 [Adversarial Injections  ]   |                      | 2. Input Provenance Taint  |
                              |                      | 3. BIP-39/Secret Stripping |
                              |                      | 4. Pseudonymizer (Presidio)|
                              |                      | 5. Outlines/YAML Planner   |
                              |                      | 6. Placeholder Validator   |
                              |                      | 7. Static Tool Permissions |   +--------->    [Ethereum Node /]
                              |                      | 8. DAG Dependency Builder  |   |              [Anvil / Rollup ]
                              |                      | 9. Kahn's Sort (No Leakage)|   |              [State Root     ]
                              |                      | 10. Directed Scheduler     |   |
                              |                      | 11. FastMCP + HITL Signing |---+
                              |                      | 12. DeBERTa Prompt Barrier |
                              |                      ----------------------------
                              |                                   ^
                              |                                   | (CEP-8 / L402 / Cashu / zk-Proof)
                              |                                   v
                              +-------------------- [ Micropayment / Compute Plane ]
                                                    - Routstr / PayPerQ / Cashu Mint
                                                    - TEE Protected Inference
                                                    - zk-SNARK Membership Nullifiers
========================================================================================================================
```

---

## 1. Summer of Bitcoin Access Layers: Relay Gatekeeping & Deterministic Policies (`nostream`)

### 1.1 The Genesis Problem: The Uncontrolled Ingestion Anti-Pattern

In decentralized, asynchronous, gossip-based communication architectures (such as Nostr under NIP-01 or peer-to-peer mempools in Bitcoin/Ethereum), nodes and relays were historically designed as passive, neutral conduits. A standard relay bound a WebSocket server to a relational or key-value storage engine (e.g., PostgreSQL, LMDB, SQLite), persisting every validly Schnorr-signed event (`kind 0..30000`) and broadcasting it to subscribed clients.

As demonstrated across open-relay ecosystems between 2022 and 2024, this unbounded ingestion model collapses under three attack vectors:
1. **Denial-of-Service (DoS) and State Explosion:** Adversaries flood relays with high-entropy, maximum-payload events (e.g., 64KB text notes or fake metadata), exhausting disk I/O, filling PostgreSQL connection pools, and bloating B-tree indices.
2. **Sybil-Driven Compute Starvation:** Unauthenticated clients open thousands of concurrent WebSocket connections, registering complex, open-ended subscription filters (`REQ` with regex or tag prefixes) that force database sequential scans.
3. **Reputational and Operational Pollution:** Open relays become vectors for phishing campaigns, malicious payload staging, and illegal material distribution without operator recourse.

In his landmark Summer of Bitcoin 2026 project, *"Teaching a Nostr Relay to Say No: Building nostream's Access Layer"*, open-source core contributor **Anshuman** addressed this architectural vulnerability in `cameri/nostream` (the leading enterprise TypeScript Nostr relay). The project fundamentally reconceptualized the relay from an indiscriminate pipe into an **active, policy-enforcing deterministic access gateway**.

### 1.2 Architectural Anatomy of `nostream`'s Access Layer

The `nostream` access layer functions as a deterministic gatekeeper positioned between the low-level WebSocket transport layer and the internal message dispatch/database pipeline. Instead of allowing incoming messages (`EVENT`, `REQ`, `CLOSE`, `AUTH`) to trigger immediate storage transactions or subscriber broadcasts, every packet must traverse an ordered, fail-fast verification pipeline:

```
+-------------------------------------------------------------------------------------------------------------------+
|                                  NOSTREAM ADMISSION & ACCESS CONTROL PIPELINE                                    |
+-------------------------------------------------------------------------------------------------------------------+
|                                                                                                                   |
| [ Client WebSocket ]                                                                                              |
|          |                                                                                                        |
|          v                                                                                                        |
| [ 1. Transport & Framing Gate ] --------> Check IP Concurrency Limits, Max Payload Size (e.g., 128 KB)            |
|          |                                                                                                        |
|          v                                                                                                        |
| [ 2. Cryptographic Auth Gate  ] --------> NIP-42 Ephemeral Challenge-Response (secp256k1 Schnorr verification)   |
|          |                                Assigns verified 'pubkey' to WebSocket session context                  |
|          v                                                                                                        |
| [ 3. Identity Admission Gate  ] --------> Evaluate Pubkey against Whitelist / Blacklist / NIP-43 / NIP-05 Domain    |
|          |                                Check PostgreSQL/Redis 'users.is_admitted' under Serializable TX        |
|          v                                                                                                        |
| [ 4. Multi-Tier Rate Limiter  ] --------> Evaluate EWMA / Token-Bucket per IP, per Pubkey, per Action (EVENT/REQ)|
|          |                                Exemptions applied for Whitelisted Subscribed Tiers                    |
|          v                                                                                                        |
| [ 5. Event Invariant Validator] --------> Validate Timestamp Skew (+/- 900s), Payload Kind Rules, Schema Tag Form |
|          |                                                                                                        |
|          v                                                                                                        |
| [ 6. Core Database Storage    ] --------> PostgreSQL / TimescaleDB Insert & Fan-out PubSub Dispatch               |
|                                                                                                                   |
+-------------------------------------------------------------------------------------------------------------------+
```

### 1.3 Deterministic Policy Engine & Admission Hooks (NIP-43 and Paid Joins)

The access layer implements fine-grained admission policies where a client’s right to publish or subscribe is gated by explicit verification states:
* **NIP-43 (Invite Codes & Paid Admittance):** Rather than accepting public keys by default, the relay requires proof of admission. An unadmitted client receives a structured `CLOSED` or `NOTICE` response directing them to an out-of-band or Lightning-based admission workflow.
* **Serializable Concurrency Guarantees:** Anshuman and the `nostream` core team resolved critical race conditions in client onboarding. When a user completes an admission payment (via Lightning invoice settlement), multiple concurrent WebSocket connections from that pubkey could attempt to claim admission simultaneously. By routing admission execution through PostgreSQL `REPEATABLE READ` or `SERIALIZABLE` transaction blocks with row-level locking (`SELECT ... FOR UPDATE`), the access layer guarantees atomic admission state updates (`users.is_admitted = TRUE`), eliminating double-spend and unauthorized connection bypasses.
* **Policy Rule Evaluation:** Rules are evaluated hierarchically:
  1. *Global Operator Denylist:* Immediate connection drop if `pubkey \in Denylist` or `IP \in IP_Blacklist`.
  2. *Global Operator Allowlist:* Bypass rate limits and fee requirements if `pubkey \in Allowlist` or `IP \in limits.message.ipWhitelist`.
  3. *Domain-Based Identity (NIP-05):* Verification of external DNS-bound identifiers (`alice@domain.com`). The relay periodically queries `https://<domain>/.well-known/nostr.json` and caches the mapping, allowing operators to restrict access exclusively to verified enterprise or community members.

### 1.4 Cryptographic Identity Verification via NIP-42

A core limitation of early relays was transport anonymity: anyone could submit an event signed by key $A$ over an anonymous TCP connection, making per-connection rate-limiting vulnerable to key rotation. NIP-42 establishes cryptographically authenticated sessions:
1. **Challenge Issuance:** Upon WebSocket connection upgrade, the relay generates a cryptographically secure random string (UUIDv4 or 32-byte hex entropy) bound to the unique connection context:
   $$\text{challenge} = \text{CSPRNG}(256)$$
   The relay transmits: `["AUTH", "<challenge>"]`.
2. **Client Authentication Proof:** The client generates an ephemeral Nostr event of `kind: 22242`:
   $$\text{Event} = \left\{ \text{pubkey}: P, \text{created\_at}: T, \text{kind}: 22242, \text{tags}: [["relay", R], ["challenge", C]], \text{content}: "" \right\}$$
   The client signs this event using their private key $d$ via BIP-340 Schnorr signature:
   $$\sigma = \text{SchnorrSign}(d, \text{SHA256}(\text{SerializedEvent}))$$
   The client transmits: `["AUTH", <EventPayload>]`.
3. **Deterministic Verification:** The relay's access layer verifies:
   * $\text{SchnorrVerify}(P, \sigma, \text{Event.id}) == \text{True}$.
   * $\text{Event.tags.relay} == R$ (prevents relay replay forwarding).
   * $\text{Event.tags.challenge} == C$ (prevents pre-computation or session replay).
   * $|T - \text{CurrentTime}| \le \Delta t_{\text{skew}}$ (rejects expired challenges, typically $\Delta t \le 600\text{ s}$).
4. **Session Binding:** Once verified, the connection object stores `ws.authenticatedPubkey = P`. All subsequent requests over this socket inherit the permission tier and rate limits of $P$.

### 1.5 Rate Limiting Mechanics: Multi-Tiered Leaky Bucket & EWMA

To protect against micro-floods and distributed denial-of-service, `nostream` abandoned naive sliding-window counters in favor of **Exponentially Weighted Moving Average (EWMA)** and **Token Bucket** algorithms maintained in high-speed memory (Redis or local memory heaps):
* **EWMA Rate Estimation:** For a given stream of events arriving at timestamps $t_k$, the instantaneous arrival rate $R_k$ is updated dynamically:
  $$R_k = R_{k-1} \cdot e^{-\alpha(t_k - t_{k-1})} + (1 - e^{-\alpha(t_k - t_{k-1})}) \cdot \frac{1}{t_k - t_{k-1}}$$
  Where $\alpha$ is a decay constant tuned to operator sensitivity. If $R_k > R_{\text{threshold}}$, incoming packets are dropped immediately with an `OK, <event_id>, false, rate-limited: slow down` notice.
* **Tiered Subscription Quotas:** Operators can map authenticated pubkeys to distinct subscription plans:
  * *Free/Guest Tier:* 1 event/sec, 5 concurrent subscriptions, max 10 filters per `REQ`.
  * *Verified/Paid Tier:* 50 events/sec, 100 concurrent subscriptions, full-text search indexing enabled.
  * *System/Admin Tier:* Unbounded throughput.

---

## 2. ContextVM: Bridging MCP, Sovereign Identity, and Bitcoin Lightning

### 2.1 The Philosophy of ContextVM: "Escaping Rented Land"

The dominant paradigm in AI application development relies on centralized cloud infrastructure: proprietary models hosted behind corporate APIs (OpenAI, Anthropic, Google), gated by centralized OAuth providers, routed through AWS/GCP data centers, and billed through credit card recurring subscriptions. In their Summer of Bitcoin 2026 reports, **Khushvendra Singh** (*"Escaping Rented Land: Routing Agentic Computation Over Nostr"* and *"From Protocol to Product: Routing Agentic Computation Over Nostr"*) and **Abhay Gupta** (*"Redirects, Payments, and Shipping a Full Summer at ContextVM"*) established the technical and philosophical blueprint of **ContextVM (Context Vending Machine)**.

ContextVM reconceptualizes how AI agents discover, invoke, and pay for capabilities:
* **The "Rented Land" Problem:** If an autonomous AI agent relies on centralized DNS, static IP endpoints, and credit card billing, its sovereign operation can be deplatformed, censored, or payment-throttled at any layer of the legacy web stack.
* **The Sovereign Alternative:** ContextVM binds Anthropic’s **Model Context Protocol (MCP)** to **Nostr** as a censorship-resistant, peer-to-peer transport bus, using **Bitcoin Lightning / L402 / Cashu** for autonomous, per-invocation settlement.

```
========================================================================================================================
                                     CONTEXTVM MCP-OVER-NOSTR ARCHITECTURAL STACK
========================================================================================================================

  [ AI Agent / LLM Client ]                      [ Local Client SDK Boundary ]                   [ Remote MCP Server Node ]
  -------------------------                      -----------------------------                   --------------------------
             |                                                 |                                              |
      1. Proposes Tool Call:                                   |                                              |
         "fetch_market_depth(pair)"                            |                                              |
             |                                                 |                                              |
             +------------------------------------------------>|                                              |
                                                               |                                              |
                                                      2. Encrypts JSON-RPC                                    |
                                                         via NIP-44 (secp256k1)                               |
                                                         Publishes Ephemeral Event                            |
                                                         to Nostr Relay Mesh                                  |
                                                               |                                              |
                                                               +--------------------------------------------->|
                                                                                                              |
                                                                                                  3. Decrypts payload
                                                                                                     Inspects tool pricing
                                                                                                              |
                                                                                                  4. CEP-8 Payment Required:
                                                                                                     Returns BOLT11 Invoice
                                                                                                     + Canonical Hash
                                                               |<---------------------------------------------+
                                                               |
                                            5. [ paymentPolicy Hook Intercepts ]
                                               - Check Sat Amount <= Max Budget Cap
                                               - Check Tool in Operator Allowlist
                                               - If Pass: Settle via NWC (pay_invoice)
                                               - If Fail: Abort Execution & Alert User
                                                               |
                                            6. Invoice Settled!
                                               Re-sends Request with Preimage Proof
                                                               +--------------------------------------------->|
                                                                                                              |
                                                                                                  7. Verifies Preimage
                                                                                                     Executes Tool Code
                                                                                                     Returns JSON-RPC Result
                                                               |<---------------------------------------------+
                                                               |
                                            8. De-canonicalizes & Returns
             |<------------------------------------------------+
             |
      9. Feeds Result to LLM
========================================================================================================================
```

### 2.2 Wire Protocol: MCP JSON-RPC over Nostr (NIP-04/NIP-44)

The standard Model Context Protocol defines JSON-RPC 2.0 message exchanges over `stdio` (local subprocesses) or `SSE / HTTP POST` (remote endpoints). ContextVM introduces a transport layer that routes standard MCP JSON-RPC over Nostr:
1. **Server Discovery:** Remote tool providers advertise capabilities by publishing metadata events to Nostr relays. The advertisement specifies the provider’s sovereign public key ($P_{\text{server}}$), supported MCP tool definitions (JSON schema), and capability price tags.
2. **Encrypted Transport:** When a client invokes a tool, the JSON-RPC request is formatted according to standard MCP specification:
   ```json
   {
     "jsonrpc": "2.0",
     "id": "req-9842",
     "method": "tools/call",
     "params": {
       "name": "query_uniswap_v3_pool",
       "arguments": {"tokenIn": "USDC", "tokenOut": "WETH", "fee": 3000}
     }
   }
   ```
   Instead of transmitting this over HTTP, the client encrypts the payload using **NIP-44 version 2 encryption** (ChaCha20-Poly1305 with HKDF-derived shared secrets from secp256k1 ECDH), wrapping it in an ephemeral Nostr event addressed to $P_{\text{server}}$. Relays route this message without being able to inspect tool names, arguments, or returned outputs.

### 2.3 CEP-8 Specification: Explicit Capability Pricing & Payment Lifecycles

**CEP-8 (ContextVM Enhancement Proposal 8)** standardizes agent-native capability monetization. Prior to CEP-8, payment flows in agent systems were ad-hoc, often relying on brittle conversational prompts (e.g., the LLM reading an invoice from chat text and attempting to parse it). CEP-8 standardizes payment gating directly into the MCP wire protocol:

```
+------------------------------------------------------------------------------------------------------------------+
|                                     CEP-8 EXPLICIT PAYMENT GATING LIFECYCLE                                      |
+------------------------------------------------------------------------------------------------------------------+
|                                                                                                                  |
|  CLIENT (Agent SDK)                                                                       SERVER (Capability Node)|
|    |                                                                                                 |           |
|    |  1. tools/call {"name": "generate_zk_proof", "arguments": {...}}                                |           |
|    |------------------------------------------------------------------------------------------------>|           |
|    |                                                                                                 |           |
|    |  2. Structured JSON-RPC Error (Code: -32002 "Payment Required")                                 |           |
|    |     {                                                                                           |           |
|    |       "code": -32002,                                                                           |           |
|    |       "message": "Payment required for capability invocation",                                  |           |
|    |       "data": {                                                                                 |           |
|    |         "scheme": "lightning",                                                                  |           |
|    |         "invoice": "lnbc500u1p...",                                                             |           |
|    |         "amount_msat": 50000000,                                                                |           |
|    |         "payment_hash": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",    |           |
|    |         "canonical_invocation_id": "8f4a1...d4e",                                              |           |
|    |         "expires_at": 1789456200                                                                |           |
|    |       }                                                                                         |           |
|    |     }                                                                                           |           |
|    |<------------------------------------------------------------------------------------------------|           |
|    |                                                                                                 |           |
|    |  3. Intercept via local 'paymentPolicy(invoiceData)'                                            |           |
|    |     - Evaluate budget, target pubkey, tool reputation                                           |           |
|    |     - Settle invoice via NWC (pay_invoice) or Cashu token mint swap                             |           |
|    |                                                                                                 |           |
|    |  4. tools/call (Retry with Settlement Proof)                                                    |           |
|    |     {                                                                                           |           |
|    |       "name": "generate_zk_proof",                                                              |           |
|    |       "arguments": {...},                                                                       |           |
|    |       "_payment": {                                                                             |           |
|    |         "preimage": "c8a4...72b1",                                                              |           |
|    |         "canonical_invocation_id": "8f4a1...d4e"                                                |           |
|    |       }                                                                                         |           |
|    |     }                                                                                           |           |
|    |------------------------------------------------------------------------------------------------>|           |
|    |                                                                                                 |           |
|    |  5. Execution Verified & Executed                                                               |           |
|    |     tools/call Result {"content": [{"type": "text", "text": "Proof verified: 0x82f..."}]}      |           |
|    |<------------------------------------------------------------------------------------------------|           |
|                                                                                                                  |
+------------------------------------------------------------------------------------------------------------------+
```

### 2.4 Separation of Untrusted AI Routing from Payment Authorization (`paymentPolicy`)

A paramount security principle engineered into ContextVM's TypeScript SDK (`@contextvm/sdk`) and Abhay Gupta’s work is the **strict decoupling of AI planning from financial authorization**.

In vulnerable agent implementations, the LLM is given direct access to wallet tools (`pay_invoice`, `sign_transaction`), allowing prompt injections (e.g., hidden in web search data) to trick the model into executing payments. ContextVM structurally prevents this through the **Client-Side `paymentPolicy` Hook**:
* **The AI Is Blind to Payment Authority:** The LLM only knows how to request a capability (e.g., `execute_code`). It has no knowledge of private keys, wallet balances, or payment credentials.
* **Local Deterministic Interception:** When the remote server returns a CEP-8 `-32002 Payment Required` response, the SDK intercepts it *before* it can reach the LLM or trigger any automatic payment.
* **Deterministic Policy Evaluation:** The request is passed to a locally registered `paymentPolicy` function:
  ```typescript
  const client = new ContextVMClient({
    serverPubkey: "npub1...",
    paymentPolicy: async (paymentRequest: CEP8PaymentRequest): Promise<boolean> => {
      // 1. Hard parameter-level budget cap
      if (paymentRequest.amount_msat > 5_000_000) { // Max 5,000 sats ($3.00)
        console.warn("Payment rejected: Exceeds per-invocation cap");
        return false;
      }
      // 2. Cumulative session spend verification
      if (sessionTracker.getSpent() + paymentRequest.amount_msat > MAX_SESSION_BUDGET) {
        return false;
      }
      // 3. Provider identity allowlist
      if (!TRUSTED_PROVIDERS.has(paymentRequest.server_pubkey)) {
        // Fall back to explicit Human-in-the-Loop UI confirmation
        return await promptUserApprovalDialog(paymentRequest);
      }
      return true;
    }
  });
  ```
If `paymentPolicy` evaluates to `false`, the SDK terminates the call and returns an explicit error signal (`Payment declined by client policy`). The LLM physically cannot force the payment because it does not possess the signing capability.

### 2.5 Canonical Invocation Identities & Lossless Error Propagation

In distributed, asynchronous systems, network retries or malicious intermediate relays can cause catastrophic failure modes:
1. **Tool Parameter Substitution (Replay/Tampering):** A man-in-the-middle or malicious relay receives a paid invoice preimage and attempts to swap the tool arguments (e.g., changing the destination recipient in a tool payload while attaching the valid payment proof).
2. **Canonical Invocation ID (Khushvendra Singh’s Innovation):** To mathematically bind the payment to the exact execution parameters, ContextVM computes a canonical hash of the invocation request using **RFC 8785 JSON Canonicalization Scheme (JCS)**:
   $$\text{CanonicalPayload} = \text{RFC8785\_Canonicalize}(\{ \text{method}, \text{params}, \text{id}, \text{client\_pubkey}, \text{server\_pubkey} \})$$
   $$\text{InvocationID} = \text{SHA256}(\text{CanonicalPayload})$$
   The server embeds this `InvocationID` into the Lightning invoice description hash or macaroon caveat. When the client settles the invoice and submits the preimage, the server verifies:
   $$\text{Request.InvocationID} == \text{SettledInvoice.InvocationID}$$
   If a single character, whitespace, or parameter in the tool call was altered, the hash check fails deterministically, and execution is aborted.
3. **Lossless Error Propagation:** Prior SDKs flattened structured network and payment errors into generic strings (e.g., `Error: Request failed with status 500`), stripping diagnostic context and causing AI agents to hallucinate corrective actions. The ContextVM SDK maintains strict type preservation across asynchronous boundaries, ensuring that payment challenges, timeout states, capability depreciation notices, and cryptographic failures retain full machine-readable schema integrity.

### 2.6 Server Redirect Middleware (CEP-47) and Re-Issuance

Abhay Gupta's contributions to ContextVM implemented **CEP-47 Server Redirect Middleware**:
* **Decentralized Load Balancing & High Availability:** When an MCP capability provider experiences GPU compute saturation, cold-start latency, or node maintenance, it should not hard-fail the client agent.
* **Cryptographic Redirect Token:** Under CEP-47, the server returns a cryptographically signed redirect event pointing to an alternate sovereign provider pubkey ($P_{\text{alt}}$) along with a re-issuance token.
* **Deterministic Verification:** The client SDK validates the redirect signature against the original provider’s known delegate registry. If valid, the SDK seamlessly re-establishes an encrypted Nostr session with $P_{\text{alt}}$ without leaking client session state or prompting the user.

---

## 3. Summer of Bitcoin AI, LLM, and Agent Tooling Survey (2022–2026)

The convergence of artificial intelligence and Bitcoin engineering has produced foundational developer infrastructure within the Summer of Bitcoin program.

```
========================================================================================================================
                          SUMMER OF BITCOIN AI & AGENT INFRASTRUCTURE (2022–2026)
========================================================================================================================

  PROJECT                  FELLOW / AUTHOR         YEAR    CORE TECHNICAL ARCHITECTURE
  -----------------------  ----------------------  ------  -------------------------------------------------------------
  CodeGraphContext         Shashank Shekhar Singh  2025    AST Codebase Indexing + Graph RAG + MCP Server Interface
  GenesisKB                Rasesh Shetty           2026    Multi-Agent LangGraph Pipeline + Docker Sandbox Runner + RBAC
  ContextVM Routing        Khushvendra Singh       2026    MCP-over-Nostr Transports + RFC 8785 Canonical Invocation IDs
  ContextVM Payments       Abhay Gupta             2026    CEP-8 Explicit Gating + CEP-47 Redirect Middleware + SDK
  nostream Access Layer    Anshuman                2026    NIP-42 Auth + NIP-43 Admission + EWMA / Token Bucket Limits
  Shopstr Discovery        Ayush Srivastava        2026    NIP-50 Nostr Search Engine + NIP-56 Reporting Middleware
  Stable Channels LSP      Biresh Biswas           2026    Two-Daemon Process Decoupling (LDK Node vs LSP Product State)
  BDK Persistence (redb)   codingp110              2025    Deterministic ChangeSet State Commits in Embedded Rust DB
========================================================================================================================
```

### 3.1 Shashank Shekhar Singh: `CodeGraphContext` (AST Knowledge Graphs via MCP)

In Summer of Bitcoin 2025, **Shashank Shekhar Singh** tackled the problem of LLMs hallucinating Bitcoin protocol APIs and syntax (*"Building AI-Powered Bitcoin Development Tools"* and *"Building CodeGraphContext"*):
* **The Problem:** Standard vector-database RAG (Retrieval-Augmented Generation) splits source code into arbitrary text chunks based on token counts. This destroys structural context: an LLM reading a chunk cannot resolve class inheritance, function call hierarchies, variable scoping, or consensus invariants across Bitcoin Core (`C++`), rust-bitcoin (`Rust`), or LND (`Go`).
* **The CodeGraphContext Solution:**
  1. **Abstract Syntax Tree (AST) Parsing:** Using Tree-sitter, the engine parses codebases into deterministic ASTs, extracting symbols, function signatures, dependencies, and docstrings.
  2. **Knowledge Graph Construction:** Constructs an explicit directed property graph where nodes represent classes, functions, and cryptographic primitives, and edges represent `CALLS`, `INHERITS`, `IMPORTS`, and `MODIFIES`.
  3. **Native MCP Server Interface:** CodeGraphContext exposes its graph-traversal capabilities as a standard **Model Context Protocol (MCP)** server. When an AI developer assistant (e.g., Claude, Cursor) needs to refactor consensus logic or construct a transaction script, it queries the MCP server: `get_symbol_dependencies(symbol_name)`, `traverse_call_graph(entrypoint)`.
  4. **Eliminating Hallucinations:** Because the LLM receives verified, deterministic graph context rather than probabilistic semantic matches, hallucinated API calls and invalid syntax are reduced to near zero.

### 3.2 Rasesh Shetty: `GenesisKB` (Multi-Agent Pipelines, Docker Sandboxes, & RBAC)

In Summer of Bitcoin 2026, **Rasesh Shetty** developed **GenesisKB** (*"Building Scalable Infrastructure for Bitcoin Education and Knowledge Extraction"*), delivering enterprise-grade infrastructure for agentic workflows:
* **The "Hello Bitcoin" Isolated Execution Runner:** To allow users and autonomous agents to test Bitcoin code safely, the platform implements a **Docker Sandbox Runner**. Arbitrary, untrusted user/agent code is executed within an isolated, ephemeral containerized runtime with restricted syscalls (`seccomp`), zero network egress, CPU quota limits (cgroups), and hard timeout boundaries (preventing infinite loops or fork bombs).
* **Multi-Node Agent Pipeline:** Utilizes an asynchronous agent orchestration graph (inspired by LangGraph) that processes unstructured multimedia, runs structured JSON schema extraction, and coordinates model fallbacks (Sarvam AI for regional languages with Gemma models as deterministic offline fallbacks).
* **Role-Based Access Control (RBAC) & Token Security:** API gateways enforce cryptographic JWT verification and Redis token security, mapping user and agent requests to strict resource quotas before reaching inference or execution engines.

### 3.3 Khushvendra Singh: Nostr Agentic Orchestration ("From Protocol to Product")

Khushvendra Singh’s work on ContextVM demonstrated the transition from theoretical decentralized protocols to real-world production agent UX:
* **Defensive Bounded Concurrency:** Distributed agent systems frequently experience deadlocks when awaiting responses from untrusted peer nodes. Khushvendra established strict **timeout invariants** for all transport boundaries. Any asynchronous request across the Nostr relay mesh that fails to return within an operator-defined window (e.g., 10 seconds) triggers an automatic deterministic state rollback.
* **Separation of Concerns:** Isolated the protocol wire mechanics (serialization, Schnorr signing, NIP-44 encryption) from the lifecycle execution engine (tool dispatch, DAG scheduling, payment settlement), establishing modular boundaries that prevent cross-cutting bugs.

---

## 4. Privacy-Preserving Agent Compute Marketplaces: Routstr, PayPerQ, OpenClaw, L402, and Cashu

Autonomous AI agents requiring inference or tool computation face an inherent privacy paradox: paying an untrusted inference provider using standard credit cards, centralized Stripe gateways, or even direct on-chain crypto transactions permanently ties the agent’s prompt data, IP address, and physical identity to their on-chain wallet address.

```
========================================================================================================================
                                    UNLINKABLE AGENT MICROPAYMENT ARCHITECTURES
========================================================================================================================

   1. L402 PROTOCOL (HTTP 402 + Lightning Preimage)             2. CASHU PROTOCOL (Blind Diffie-Hellman Key Exchange)
   -------------------------------------------------            ------------------------------------------------------
   Client                  Server             Lightning         Client                  Mint                 Provider
     |                       |                    |               |                       |                      |
     | 1. GET /inference     |                    |               | 1. Request Minting    |                      |
     |---------------------->|                    |               |    Blinded: B'=Y+rG   |                      |
     | 2. 402 Payment Req    |                    |               |---------------------->|                      |
     |    Macaroon + Invoice |                    |               | 2. Blind Signature    |                      |
     |<----------------------|                    |               |    C' = k * B'        |                      |
     | 3. Pay Invoice        |                    |               |<----------------------|                      |
     |------------------------------------------->|               | 3. Unblind Token:     |                      |
     | 4. Returns Preimage P |                    |               |    C = C' - rK        |                      |
     |<-------------------------------------------|               |                                              |
     | 5. GET /inference     |                    |               | 4. POST /v1/chat/completions                 |
     |    Auth: L402 Mac:P   |                    |               |    Payload + Cashu Token (x, C)              |
     |---------------------->|                    |               |--------------------------------------------->|
     | 6. Returns Result     |                    |               |                       | 5. Verify / Swap     |
     |<----------------------|                    |               |                       |    Token (x, C)      |
                                                                  |                       |<---------------------|
                                                                  |                       | 6. Mint Validates    |
   * LINKABILITY: Server correlates Invoice to Macaroon!          |                       |--------------------->|
     Pseudonymous per session, but NOT unlinkable from            | 7. Returns Streamed Inference Output         |
     payment to request without intermediary mixing.              |<---------------------------------------------|

                                                                  * UNLINKABILITY: Mint CANNOT correlate B' to (x, C)!
                                                                    Provider CANNOT trace client funding source.
========================================================================================================================
```

### 4.1 Marketplace Implementations: Routstr, PayPerQ, and OpenClaw

* **Routstr:** A peer-to-peer compute routing marketplace bridging Nostr and decentralized AI inference.
  * *Discovery:* Independent model providers advertise their compute nodes (GPU hardware, context size, per-token pricing in sats) on Nostr relays using specialized **event kind `40500`**.
  * *Standardized Interface:* A local daemon (`routstrd`) exposes a drop-in **OpenAI-compatible HTTP proxy** (`http://localhost:8000/v1/chat/completions`). Any existing AI framework (OpenClaw, Claude Code, LangChain) points directly to `routstrd`.
  * *Dynamic Auto-Routing:* `routstrd` continuously evaluates network providers across Nostr, automatically routing user prompts to the node offering the lowest latency, lowest cost, or highest verified reputation.
  * *Payments:* Billed per-request or per-1k-tokens using Cashu ecash tokens or Lightning microtransactions.
* **PayPerQ (PPQ.AI) & OpenClaw:**
  * PayPerQ operates as a pay-as-you-go proxy providing instant API access to top frontier models (Claude 3.5 Sonnet, GPT-4o, DeepSeek R1) with zero subscription fees, settled per prompt via Lightning Network / L402.
  * *Confidential Compute (TEE Nodes):* To address the threat of untrusted model hosters logging prompts, PayPerQ introduces **Hardware Enclave (TEE) inference nodes**. The model weights and prompt contexts run inside AMD SEV-SNP or Intel TDX confidential virtual machines, providing remote cryptographic attestation that the host cannot inspect memory or log prompts.
  * *OpenClaw Integration:* OpenClaw (the sovereign personal AI assistant) uses PayPerQ and Routstr as zero-KYC backends, pairing them with Nostr Wallet Connect (NWC) for autonomous micro-budgeting.

### 4.2 Cryptographic Foundations of Unlinkable Micropayments: Cashu vs. L402

#### Cashu (Blind Diffie-Hellman Key Exchange - BDHKE)
Cashu implements David Chaum’s blind signature scheme adapted to elliptic curves (BDHKE):
1. **Mint Keypair:** The mint holds private key $k \in \mathbb{F}_q$ and public key $K = k \cdot G$.
2. **Client Blinding:**
   * Client generates a random secret string $x$ and computes curve point $Y = \text{HashToCurve}(x)$.
   * Client picks a random blinding factor $r \in \mathbb{F}_q$ and blinds $Y$:
     $$B' = Y + r \cdot G$$
   * Client sends $B'$ to the mint along with proof of Lightning payment (e.g., settling an invoice for 100 sats).
3. **Mint Signing:**
   * The mint blindly signs $B'$ using its private key $k$:
     $$C' = k \cdot B'$$
   * Mint returns blinded signature $C'$ to the client.
4. **Client Unblinding:**
   * Client strips the blinding factor using the mint's public key $K$:
     $$C = C' - r \cdot K = k(Y + rG) - r(kG) = k \cdot Y$$
   * The valid ecash token is the tuple $(x, C)$, where $C = k \cdot \text{HashToCurve}(x)$.
5. **Spending to Inference Provider:**
   * Client transmits $(x, C)$ to the Routstr AI provider.
   * The provider contacts the mint to swap $(x, C)$ for fresh tokens or settle to Lightning.
   * The mint verifies $C == k \cdot \text{HashToCurve}(x)$ and checks its database to verify $x$ has not been previously spent.
   * **Unlinkability Guarantee:** The mint logs $B'$ during issuance and $x$ during redemption. Because of the discrete logarithm assumption and the blinding factor $r$, **it is computationally infeasible for the mint to link $B'$ to $(x, C)$**. The provider learns nothing about the user's funding source.

#### L402 (HTTP 402 + Lightning Preimage)
L402 (formerly LSAT) combines HTTP status code 402 with Macaroons (cookies with cryptographic caveats) and Lightning payment preimages:
1. **Challenge:** Client queries `POST /inference`. Server responds with `402 Payment Required`, including header:
   $$\text{WWW-Authenticate: L402 token="<macaroon>", invoice="<bolt11>"}$$
   The macaroon contains an identifier, location, and caveat: $\text{payment\_hash} = \text{SHA256}(P)$.
2. **Settlement:** Client pays the `bolt11` invoice via Lightning, receiving the 32-byte secret preimage $P$.
3. **Authorization:** Client repeats request with header:
   $$\text{Authorization: L402 <macaroon>:<preimage>}$$
   Server verifies that $\text{SHA256}(P) == \text{macaroon.payment\_hash}$ and executes inference.
4. **Linkability Defect:** In vanilla L402, **the inference server generates the invoice**. Therefore, the server explicitly knows that invoice $I_1$ belongs to session $S_1$. While third parties cannot trace the payment, the server maintains a direct link between the payment transaction and the prompt session.

### 4.3 Unlinkability Assumptions and Residual Side-Channel Leakage

Even when using mathematically unlinkable Cashu ecash or L402, an autonomous AI agent compute session leaks substantial metadata across peripheral side channels:

```
+-------------------------------------------------------------------------------------------------------------------+
|                                     RESIDUAL SIDE-CHANNEL LEAKAGE TAXONOMY                                        |
+-------------------------------------------------------------------------------------------------------------------+
|                                                                                                                   |
| 1. NETWORK-LAYER LEAKAGE:                                                                                         |
|    - Source IP Address & ISP / ASN (unless routed over Tor / I2P or Nostr relay hops)                             |
|    - TLS Client Fingerprint (JA3 / JA4 hashes identify client OS, OpenSSL/BoringSSL version)                     |
|                                                                                                                   |
| 2. TEMPORAL & FINANCIAL CORRELATION:                                                                              |
|    - Mint-to-Spend Timestamp Delta: Minting 500 sats and spending them 400ms later allows timing correlation       |
|    - Denomination Fingerprinting: Unusual token splits (e.g., 1x32 + 1x8 + 1x2 sats) narrow user identity         |
|    - Collusion Attack: If the Cashu Mint and Routstr Inference Provider collude, timing + amount correlates user |
|                                                                                                                   |
| 3. APPLICATION & PROMPT-LAYER LEAKAGE:                                                                            |
|    - Prompt Content: Stylometry, domain terminology, specific entity names (e.g., "my wallet at 0x71C...")        |
|    - System Prompts & Tool Schemas: Unique custom agent system prompts act as behavioral UUIDs                    |
|    - Context Window State: Multi-turn conversations retain historical chat tokens, linking sequential queries     |
|                                                                                                                   |
| 4. HARDWARE & INFERENCE SIDE-CHANNELS:                                                                            |
|    - Time-to-First-Token (TTFT): Prompt caching hits reveal if an identical prompt was submitted recently         |
|    - Inter-Token Arrival Variance: Streaming chunk cadences fingerprint GPU model and server queue loads          |
|                                                                                                                   |
+-------------------------------------------------------------------------------------------------------------------+
```

### 4.4 Comprehensive Comparative Matrix: Cashu vs. L402 vs. Ethereum zk-API Pattern

In the Ethereum ecosystem, privacy-preserving API access is implemented via **zk-APIs** (using zero-knowledge SNARKs like Groth16 or Plonk over Semaphore/Tornado-style trees):
* **Mechanism:** An agent deposits funds into a smart contract commitment pool (Merkle tree of balance leaves). To query an API, the agent generates a zk-SNARK proof $\pi$ off-chain proving:
  1. I know a secret key $sk$ corresponding to a leaf in Merkle root $R$.
  2. The leaf has sufficient balance $\ge \text{cost}$.
  3. I emit a unique nullifier $nf = \text{Poseidon}(sk, \text{epoch}, \text{provider\_id})$ to prevent double-spending during this epoch.
* The provider verifies $\pi$ locally in 5ms using the contract’s public verification key without contacting any central mint or revealing the user’s Ethereum address.

```
========================================================================================================================
                       COMPARATIVE ANALYSIS: CASHU vs. L402 vs. ETHEREUM zk-API
========================================================================================================================

  DIMENSION                 CASHU ECASH (BDHKE)          L402 (LIGHTNING + MACAROONS)   ETHEREUM zk-API (GROTH16/PLONK)
  ------------------------  ---------------------------  -----------------------------  --------------------------------
  Trust Model               Federated / Custodial Mint   Trustless Channel Routing      Trustless Smart Contract Root
  Cryptographic Primitive   Blind Signatures (BDHKE)     HMAC SHA-256 + Preimage Hash   zk-SNARKs (BN254 / BLS12-381)
  Payer-Provider Link       UNLINKABLE (Blind Sig)       LINKED (Server issues invoice) UNLINKABLE (Zero-Knowledge)
  Double-Spend Detection    Centralized Mint Database    Lightning Channel State        On-chain / Relayer Nullifier Set
  Client Compute Burden     Negligible (< 1 ms ECDH)     Negligible (< 1 ms HMAC)       High (1.2s - 3.5s proof gen)
  Verification Latency      Fast (HTTP check with mint)  Instant (local SHA-256 hash)   Fast (3ms - 15ms pairing check)
  Network Hop Required      Yes (Provider checks mint)   No (Local server verify)       No (Local verifier with root)
  Censorship Resilience     Vulnerable to Mint Freeze    High (Multi-hop LN routing)    Immune (Smart contract state)
  Metadata Leakage Risk     IP, Timing, Mint Collusion   IP, Session, Payment Hash      IP, Timing, Nullifier Epoch
  Settlement Finality       Instantaneous Off-Chain      Instantaneous LN HTLC          Optimistic or ZK Rollup Epoch
========================================================================================================================
```

---

## 5. Architectural Synthesis for the 12-Module Ethereum Wallet Access Layer

To engineer an unassailable AI Wallet Access Layer, we synthesize the access control patterns of `nostream`, the sovereign execution boundaries of `ContextVM`, and the cryptographic unlinkability of privacy-preserving micropayments into our **12-Module Pipeline**.

```
========================================================================================================================
                                 OUR 12-MODULE ACCESS LAYER IMPLEMENTATION MATRIX
========================================================================================================================

  MOD  NAME                        SUMMER OF BITCOIN / NOSTR INSPIRATION   CONCRETE IMPLEMENTATION IN OUR SYSTEM
  ---  --------------------------  --------------------------------------  ---------------------------------------------
  1    PIN / Password Entry        NIP-42 Auth Challenge / Session Scoping Upfront session token; unlocks local keystore
  2    Prompt & Doc Taint Merger   ContextVM Provenance & Taint Quarantine Taint wrappers: <user>, <paste>, <doc>, <web>
  3    Secret / BIP-39 Stripper    nostream Defensive Invariant Filters    BIP-39 2048-word sliding window + 0x hex regex
  4    Pseudonymizer & Dict        Sovereign Pubkey Decoupling             Presidio + GLiNER -> name_1, 0xAddress_1, <NUM_1>
  5    LLM Task Outliner (YAML)    CodeGraphContext AST Structured MCP     Outlines grammar-constrained YAML generation
  6    Placeholder Validator       ContextVM Canonical Identifier Verifier Deterministic Python check: all tags in Dict
  7    Static Tool Permissions     nostream Admission Policies (NIP-43)    YAML settings check; blocks forbidden tool names
  8    LLM DAG Builder             ContextVM Agentic Dependency Routing    Constructs execution graph; cycle avoidance rules
  9    Kahn's Sort & Data Flow     nostream Invariant Pipeline Enforcement Topological queue + Bans WalletRead -> WebSearch
  10   Directed Scheduler          ContextVM Lifecycle Step Manager        Routes node outputs; evaluates if/else branches
  11   FastMCP Executor + HITL     CEP-8 Explicit Gating + paymentPolicy   FastMCP over stdio; Wagmi bridge; HITL pop-up
  12   DeBERTa Prompt Barrier      GenesisKB Docker Sandbox + Sanitization 512-tok sliding window DeBERTa-v3 + NFKC norm
========================================================================================================================
```

### 5.1 Deep Technical Deconstruction: Modules 1 through 12

#### Module 1: Password / PIN Entry & Cryptographic Session Authorization
* **SoB Mechanism Adopted:** Derived from **NIP-42 authentication and session binding**. Rather than requiring credential re-entry on every individual sub-task, Module 1 issues an ephemeral, memory-only session token upon initial verification of the user's PIN/password.
* **Deterministic Enforcement:** Decrypts the local client keystore (PBKDF2/Argon2id derivation). Sets an authenticated session flag valid for $T_{\text{session}} \le 900\text{ s}$. Downstream tool executions only require lightweight Human-in-the-Loop (HITL) confirmation dialogs rather than continuous credential re-entry.

#### Module 2: Prompt + Document Input, Paste Interceptor & Doc Extractor
* **SoB Mechanism Adopted:** Inspired by **ContextVM’s source attestation and taint tracking**. Untrusted inputs must never be merged seamlessly into privileged instruction streams.
* **Paste Interception Dialog:** Intercepts system clipboard events. Strips excessive whitespace, normalizes text, and renders a scrollable visual confirmation modal with an explicit downward-pointing pointer, forcing the user to scroll through the full payload before clicking *"Yes, paste it"*.
* **Taint Tagging:** Wraps inputs in explicit cryptographic provenance tags: `<user>` (highest trust), `<paste>` (medium trust), `<doc>` (untrusted), and `<websearch_untrusted>` (hostile taint). These tags persist throughout the pipeline, allowing downstream modules to enforce security policies based on origin.

#### Module 3: Preprocessing & Secret Stripping
* **SoB Mechanism Adopted:** Modeled on **nostream’s pre-storage invariant validation** and BDK wallet state safety.
* **Zero-Knowledge Key Isolation:** The preprocessing Python script operates under the invariant that it has **zero access to the user's actual seed phrase or private keys**. It detects secrets via structural pattern matching:
  1. *BIP-39 Dictionary Window:* Evaluates a sliding window of 12 to 24 words against the standardized 2048-word BIP-39 wordlist. If $\ge 80\%$ of words match the list, the sequence is purged.
  2. *Hexadecimal & WIF Regex:* Detects 64-character hex strings (`0x[a-fA-F0-9]{64}`), base58-encoded keys, and JSON keystores.
  3. Purges all detected key formats, preventing accidental leakage to external LLM providers or log sinks.

#### Module 4: Pseudonymizer & Local Dictionary Store
* **SoB Mechanism Adopted:** Parallel to **ContextVM’s decoupling of real-world identity from sovereign handles**.
* **Presidio + GLiNER Hybrid Pipeline:** Replaces personal names with `name_1`, `name_2`, Ethereum addresses with `wallet_address_1`, `wallet_address_2`, and numerical values with `<NUMBER_1>`, `<NUMBER_2>`.
* **The Pseudonymizer Dict:** Maintains an isolated, local-only key-value dictionary (`{"name_1": "Alice", "wallet_address_1": "0xd8dA..."}`). Real entities are physically excised from prompt strings before transmission to hosted or local LLMs, neutralizing prompt-injection exfiltration attacks.

#### Module 5: First LLM Call — Task Planner, Outliner & Registry Disambiguator
* **SoB Mechanism Adopted:** Directly integrates the insights of **Shashank Shekhar Singh’s `CodeGraphContext`** and grammar-constrained decoding.
* **Constrained YAML Outlines:** Employs grammar-constrained decoding (`outlines` / `llama.cpp` grammar) to restrict LLM token emissions strictly to valid YAML schemas. This eliminates syntax parsing failures and halves prompt overhead compared to JSON.
* **Registry Disambiguation via Tool Interception:** If the prompt specifies a recipient by name (e.g., "Send to Bob"), the LLM emits a tool call: `check_registry(name_1)`. The local harness intercepts the call, resolves `name_1 -> "Bob"` via Dict, queries ENS / local address books, and if ambiguous, presents fixed-option UI selection buttons (preventing free-form injection amplification as established by the ASPI attack framework).

#### Module 6: Placeholder Hallucination Validator
* **SoB Mechanism Adopted:** Derived from **ContextVM’s Canonical Invocation Identity verifier**.
* **Deterministic Tag Verification:** A deterministic Python script scans the generated YAML Task Table, parsing every placeholder tag (`name_x`, `wallet_address_x`, `<NUMBER_x>`). It verifies:
  $$\forall \text{tag} \in \text{YAML\_Output}, \quad \text{tag} \in \text{Dict.keys()}$$
  If the LLM hallucinated an unregistered tag (e.g., `name_99`), the task table is rejected immediately without human intervention, looping back for regeneration.

#### Module 7: Static Tool Permission Checker
* **SoB Mechanism Adopted:** Derived from **nostream’s Admission & Policy Gatekeeper**.
* **Pre-Execution Filtering:** Cross-references the `Tools` column of the Task Table against the user’s static YAML permissions configuration. If the user has disabled swapping (`tools.swap.enabled: false`) or contract interactions, and the LLM planned a swap task, the pipeline terminates immediately with a clear UI policy error, preventing unauthorized execution graphs from ever compiling.

#### Module 8: Second LLM Call — Dependency Graph Builder (DAG)
* **SoB Mechanism Adopted:** Implements **ContextVM agentic routing rules**.
* **Directed Acyclic Graph Construction:** Translates the flat Task Table into an execution DAG where nodes are atomic tools and directed edges represent data dependencies.
* **Strict Invariant Rules:**
  1. *Cycle Avoidance Invariant:* Prompt instructions and LLM system prompts strictly forbid node reuse; backlinks are prohibited.
  2. *Data-Flow Capability Rule:* **Strictly bans any directed edge from a `WalletRead` node to a `WebSearch` node**, deterministically neutralizing the catastrophic "ping attacker.com balance amount of times" exfiltration exploit.

#### Module 9: Topological Sort (Kahn's Algorithm) & Invariant Validator
* **SoB Mechanism Adopted:** Derived from **nostream’s pipeline isolation invariants**.
* **Cycle & In-Degree Validation:** Executes Kahn's algorithm over the generated graph. Computes node in-degrees:
  $$\text{in\_degree}(v) = |\{ u \in V \mid (u, v) \in E \}|$$
  Pops nodes with $\text{in\_degree} == 0$. Decrements child in-degrees upon simulated completion. If vertices remain with non-zero in-degrees, a cycle exists: execution aborts immediately. Verifies that all data-flow edges satisfy privacy clearance levels.

#### Module 10: Directed Scheduler & Branch Evaluator
* **SoB Mechanism Adopted:** Derived from **ContextVM’s step lifecycle state machine**.
* **Runtime Propagation & Branch Pruning:** Maintains active node states (`PENDING`, `READY`, `RUNNING`, `COMPLETED`, `SKIPPED`). Routes completed parent outputs into dependent child input buffers.
* **Deterministic Conditional Evaluation:** For branching conditions (e.g., `if balance > 5 ETH`), evaluates the comparison deterministically using an isolated math evaluator. Marks untaken branches as `SKIPPED`, pruning them from the execution graph without consuming LLM calls.

#### Module 11: Executor, FastMCP over stdio, and HITL Clear Signing
* **SoB Mechanism Adopted:** Synthesizes **ContextVM’s `paymentPolicy` hook**, **CEP-8 explicit gating**, and **EIP-7730 Clear Signing**.
* **FastMCP over stdio:** The executor runs tool calls over an isolated `stdio` Model Context Protocol bus, never exposed to open HTTP/network listeners.
* **Wagmi Browser Bridge:** Tool calls requiring Ethereum wallet interaction are serialized and dispatched over a secure WebSocket bridge to a local browser harness executing Wagmi.
* **Runtime YAML Budget Cap Verification:** Resolves dynamic parameters (e.g., actual ETH amount determined at runtime). Checks value against user’s per-transaction and cumulative budget caps.
* **Human-in-the-Loop (HITL) Clear Signing:** Displays a verified diff pop-up rendering decoded parameters, contract reputation, and simulation outcome (via local Anvil fork), requiring an explicit user hardware click before broadcasting.

#### Module 12: Prompt Injection Barrier & Sanitizer
* **SoB Mechanism Adopted:** Derived from **GenesisKB’s Docker Sandbox Runner and defensive text parsers**.
* **DeBERTa-v3-base Sliding Window:** Runs `protectai/deberta-v3-base-prompt-injection-v2`. Because DeBERTa has a 512-token context window, input text is processed via a sliding window with an 80-token stride. If any chunk scores above threshold ($\tau \ge 0.85$), the payload is flagged.
* **Unicode / ASCII Smuggling Normalization:** Executes `unicodedata.normalize('NFKC', text)`. Strips Unicode Tag characters (`U+E0000..U+E007F`), zero-width joiners (`U+200B..U+200F`), right-to-left overrides (`U+202E`), and non-ASCII homoglyphs.
* **DOM & PDF Visibility Scrubber:** Strips HTML/CSS elements with `display:none`, `visibility:hidden`, `opacity:0`, `font-size:0`, and matching background/foreground font colors before text extraction.
* **Base64 Parser:** Detects and decodes candidate Base64 strings, recursively passing decoded text back through the DeBERTa barrier.

---

### 5.2 Formal Policy & Permission Schema (YAML)

To ensure deterministic enforcement across Modules 7 and 11, we specify the formal YAML schema governing tool clearance, budgets, and identity rules:

```yaml
# ==============================================================================
# ETHEREUM AI WALLET ACCESS LAYER: POLICY CONFIGURATION (v1.0.0)
# ==============================================================================

version: "1.0.0"
security_profile: "strict_cypherpunk"

# Module 1: Session Authorization Scoping
session:
  timeout_seconds: 900
  require_pin_on_high_value: true
  high_value_threshold_eth: 1.0

# Module 7: Static Tool Permissions Gate
tools:
  wallet_read:
    enabled: true
    allowed_methods: ["get_balance", "get_transaction_history", "get_token_allowance"]
  transfer:
    enabled: true
    max_amount_per_tx_eth: 5.0
    max_cumulative_daily_eth: 10.0
    allowed_recipients_policy: "whitelist_or_registry"
  swap:
    enabled: true
    allowed_protocols: ["uniswap_v3", "cowswap"]
    max_slippage_percent: 0.5
    prohibited_tokens: ["0xAttackerToken..."]
  web_search:
    enabled: true
    enforce_tor_proxy: true
    max_requests_per_workflow: 1
    strip_query_params: true
  ask_user:
    enabled: true
    template_only_clarification: true # Defends against ASPI injection attacks

# Module 8 & 9: Strict Data-Flow Integrity Invariants
data_flow_rules:
  banned_directed_paths:
    - from: "wallet_read"
      to: "web_search"
    - from: "wallet_read"
      to: "external_api"
  taint_quarantine:
    untrusted_tags: ["<doc>", "<websearch_untrusted>", "<paste>"]
    require_explicit_hitl_if_present: true

# Module 11: CEP-8 / FastMCP Execution Limits
mcp_execution:
  transport: "stdio"
  max_concurrency_threads: 4
  rpc_providers:
    primary: "helios_light_client"
    failover: "drpc_decentralized"
    enable_infura_telemetry_blocker: true

# Module 12: Injection Detection Thresholds
prompt_defense:
  deberta_sliding_window_tokens: 512
  deberta_overlap_tokens: 80
  deberta_anomaly_threshold: 0.85
  enforce_nfkc_normalization: true
  strip_invisible_css_nodes: true
  allow_english_only: true
  english_dictionary_min_ratio: 0.70
```

---

### 5.3 Failure Modes, Threat Vectors, and Mitigation Mechanics

```
========================================================================================================================
                          EXHAUSTIVE FAILURE-MODE & ATTACK-VECTOR THREAT MATRIX
========================================================================================================================

  THREAT SCENARIO                  EXPLOIT MECHANICS                     FAILURE POINT       ARCHITECTURAL MITIGATION
  -------------------------------  ------------------------------------  ------------------  ---------------------------
  1. Balance Exfiltration via      Attacker injects "Check balance and   Modules 8 & 9       Module 9 Kahn's Sort bans
     WebSearch ("Ping balance")    ping attacker.com/search?q={bal}"     (DAG Topology)      WalletRead -> WebSearch paths

  2. Clarification Injection       Adversarial prompt tricks LLM into    Module 5            Enforce ASPI Defense:
     Amplification (ASPI Attack)   asking free-form clarification turn   (Planner / Outlines)Clarifications use fixed UI
                                   amplifying attack success to 35.7%                        buttons; zero free-text turns

  3. Off-Screen Whitespace /       Attacker embeds malicious payload     Module 2            Paste Interceptor Modal
     Document Smuggling            after 500 newlines or in white text   (Input Extractor)   forces user scroll; DOM
                                                                                             filter strips invisible CSS

  4. Placeholder Substitution &    LLM hallucinates tag 'person_99' or   Module 6            Deterministic Python check:
     Tag Hallucination             swaps entity placeholders in YAML     (Validator)         re-verifies tags against Dict

  5. Cyclic Resource Exhaustion    Adversary crafts recursive prompt     Module 8 & 9        Kahn’s algorithm aborts if
     (Graph DoS Attack)            inducing cyclical task dependencies   (DAG & Kahn Sort)   any in-degree remains > 0

  6. Dynamic Parameter Tampering   Prompt injection changes transfer     Module 11           Runtime YAML budget cap check
     Within Planning Bounds        amount to 4.99 ETH (below 5 ETH cap)  (Executor & HITL)   + EIP-7730 Clear Signing diff

  7. Replay / Parameter Mutation   Malicious Nostr relay or proxy alters ContextVM / MCP     RFC 8785 Canonical JCS Hash
     in Remote Tool Calls          tool arguments after invoice payment  (CEP-8 Invocation)  binds preimage to exact params

  8. Secret Key / BIP-39 Leakage   User accidentally pastes seed phrase  Module 3            BIP-39 2048-word window match
     to External LLM Provider      into prompt or attached document      (Preprocessor)      + 0x hex regex purges keys

  9. PII / Address De-anonymizing  Centralized LLM provider logs raw     Module 4            Presidio + GLiNER replaces
     by AI Inference Host          wallet addresses and user names       (Pseudonymizer)     addresses with placeholders

  10. L402 Session Linkage         Inference server correlates invoice   Micropayments       Adopt Cashu BDHKE ecash:
      Correlation Attack           to client's conversational session    (L402 vs Cashu)     Mint cannot link B' to (x, C)

  11. Side-Channel Timing          Observer measures TTFT and token      Inference Transport Route inference over Tor/Nostr;
      De-anonymization             cadence to fingerprint prompt topic   (Side Channels)     inject random packet padding

  12. Browser Telemetry Egress     MetaMask / Rabby background scripts   Module 11           Direct Wagmi connection via
      Leaking Simulation Intent     send RPC simulation data to Blockaid  (Wallet Bridge)     local Anvil fork; no third-party
========================================================================================================================
```

---

### 5.4 Evaluation Methodology & Trade-Off Benchmarks (The Summer of Bitcoin Framework)

Following the rigorous engineering evaluation standards established across Summer of Bitcoin reports (notably Anshuman, Abhay Gupta, and Khushvendra Singh), we define quantitative performance benchmarks and qualitative trade-offs for validating the 12-module access layer.

#### 5.4.1 Quantitative Performance Metrics

```
+------------------------------------------------------------------------------------------------------------------+
|                                     BENCHMARK SUITE & TARGET SPECIFICATIONS                                      |
+------------------------------------------------------------------------------------------------------------------+
|                                                                                                                  |
| METRIC                           TARGET VALUE      EVALUATION METHODOLOGY & STRESS CONDITIONS                    |
| -------------------------------  ----------------  ------------------------------------------------------------- |
| Pipeline Ingestion Latency       < 25 ms           Modules 1 to 4 deterministic execution (Python/Rust)         |
| DeBERTa Sliding-Window Overhead  < 180 ms          Sliding window over 1024 tokens (GPU/MPS or ONNX Runtime)     |
| Outlines YAML Generation TTFT    < 450 ms          LLM Call #1 with constrained grammar on local 8B model       |
| Kahn’s Sort & DAG Verification   < 2 ms            Evaluating 50-node synthetic execution DAGs for cycles        |
| Runtime Parameter Verification   < 1 ms            Module 11 budget cap and allowlist evaluation                 |
| Total Pre-Execution Overhead     < 850 ms          End-to-end latency from prompt submission to HITL modal       |
| Injection Neutralization Rate    > 99.8%           Evaluation against BIPIA, ASPI, and JailbreakBench datasets   |
| Secret Leakage Prevention        100.0%            Zero BIP-39 words or 64-char hex strings in network egress    |
| Cycle Detection Accuracy         100.0%            Deterministic rejection of cyclical graphs via Kahn's sort    |
|                                                                                                                  |
+------------------------------------------------------------------------------------------------------------------+
```

#### 5.4.2 Qualitative Architectural Trade-Offs

1. **Local Small Language Models (SLMs) vs. Frontier Cloud LLMs:**
   * *Trade-off:* Local SLMs (e.g., Llama-3.1-8B-Instruct, Gemma-2-9B) guarantee absolute prompt privacy (zero cloud network egress) and cannot be deplatformed. However, they exhibit lower reasoning depth when generating complex DAGs ($> 8\text{ nodes}$).
   * *Access Layer Resolution:* Module 4 (Pseudonymizer) sanitizes all PII and wallet addresses *before* model ingestion. If DAG complexity exceeds an 8-node threshold, the access layer can safely delegate planning to a hosted frontier model (Claude 3.5 Sonnet / GPT-4o) via an unlinkable Cashu/Routstr proxy without exposing user identity.
2. **Deterministic Rigid Guarantees vs. Agentic Flexibility:**
   * *Trade-off:* Allowing an LLM to freely decide runtime execution loops provides maximum flexibility but enables catastrophic prompt injection vulnerabilities (infinite loops, balance draining).
   * *Access Layer Resolution:* We enforce a **Static Execution DAG**. Once compiled by Module 8 and validated by Module 9, the DAG topology is immutable. Conditional nodes may only select predefined branches; no new nodes or loops can be dynamically synthesized at runtime.
3. **Privacy-Preserving Micropayment Overhead vs. Transaction Latency:**
   * *Trade-off:* Cashu ecash provides complete cryptographic unlinkability via BDHKE, but requires interacting with an ecash mint to swap blinded signatures. L402 requires paying an on-the-fly Lightning invoice.
   * *Access Layer Resolution:* The system maintains a local pre-minted pool of Cashu ecash tokens in memory. When invoking paid MCP capabilities, settlement occurs in $< 50\text{ ms}$, completely eliminating invoice-generation wait times while preserving full unlinkability.

---

## Conclusion

By unifying the **relay access control and admission mechanics** pioneered by Anshuman in `nostream`, the **sovereign MCP-over-Nostr and explicit payment gating** engineered by Khushvendra Singh and Abhay Gupta in `ContextVM`, and the **unlinkable cryptographic micropayment primitives** of Cashu BDHKE, we establish a robust, mathematically grounded architecture for our 12-Module Ethereum Wallet Access Layer. 

The resulting pipeline guarantees that autonomous AI agents can interpret complex user intents, access rich external tools, and construct multi-step Web3 transactions—while deterministically safeguarding user keys, maintaining strict privacy bounds, eliminating data exfiltration channels, and enforcing unbreakable human-in-the-loop transaction authorization.
