# Summer of Bitcoin (2022–2026) & Open-Source Bitcoin Architecture Research: Scoped Wallet Permissions, Autonomous Signing Limits, and Hardware Signing Boundaries

**Document ID:** `SOB-ETH-PERM-02`  
**Classification:** Deep Technical Research & Cross-Ecosystem Architectural Blueprint  
**Target Systems:** Nostr Wallet Connect (NIP-47 / NWC-13), Alby Hub, Bitcoin Dev Kit (BDK), Unchained Caravan, Krux Firmware, Cypherock X1  
**Target Consumer:** 12-Module AI Access Layer for Ethereum Wallets (Inter IIT Tech Meet 15.0)

---

## 1. Executive Summary & Foundational Paradigms

Between 2022 and 2026, the open-source Bitcoin and Lightning Network ecosystems underwent a paradigm shift in programmatic wallet authorization. The naive model of distributing unrestricted hot wallet API tokens or private keys to third-party applications and automated agents was replaced by:
1. **Cryptographically Isolated Agent Keypairs:** Isolating untrusted client identities from root signing entropy using ephemeral secp256k1 keys and authenticated Nostr relays (NIP-47 / NWC).
2. **Deterministic, Rolling Budget Invariants:** Enforcing granular spend caps (per-transaction, daily, weekly, monthly) and method scopes directly at the wallet service boundary without application trust.
3. **Rigid Tripartite State Machines (`Explain` $\rightarrow$ `Prepare` $\rightarrow$ `Sign`):** Formally separating read-only descriptor inspection (`Explain`), unsigned transaction and change simulation (`Prepare`), and isolated cryptographic commitment (`Sign`), as pioneered by Unchained Caravan and Bitcoin Dev Kit (BDK).
4. **Zero-Trust Hardware Signing Boundaries:** Eliminating blind signing through on-device descriptor parsing, derivation path verification for change outputs, and multi-share Shamir Secret Sharing (SSS), implemented in air-gapped systems like Krux and distributed hardware like Cypherock X1.

This report documents the exact cryptographic structures, protocol schemas, database representations, and Summer of Bitcoin (SoB) fellowship milestones across these projects, and synthesizes them into an actionable blueprint for our 12-module Ethereum Access Layer.

---

## 2. Deep Dive 1: Alby & Nostr Wallet Connect (NWC / NIP-47)

### 2.1 The NIP-47 Protocol Architecture & Transport Model

Nostr Wallet Connect (NWC), codified under **NIP-47** with modular extensions (such as **NWC-13 Connection Budgets**), is an open transport protocol enabling non-custodial and custodial Lightning Network nodes to expose scoped, granular, and asynchronous wallet capabilities to external clients (web apps, background daemons, autonomous AI agents) without leaking root credentials.

#### Nostr Relay Transport & Ephemeral Key Separation
Instead of exposing HTTP REST/gRPC endpoints directly on public networks—which exposes IP addresses and requires dynamic DNS or port forwarding—NWC routes all communications asynchronously through untrusted Nostr relays:

```mermaid
sequenceDiagram
    autonumber
    participant Agent as Autonomous Agent / Client App
    participant Relay as Untrusted Nostr Relay
    participant Hub as Alby Hub / NWC Wallet Service
    participant Engine as Lightning Backend (LDK / LND / CLN)

    Note over Agent,Hub: Pairing: Agent has App Secret (d_app); Hub registers App Pubkey (P_app)
    Agent->>Relay: Publish Kind 23194 (Encrypted Request: pay_invoice)
    Relay->>Hub: Forward Event 23194
    Note over Hub: Decrypt payload via ECDH(d_wallet, P_app)
    Note over Hub: Check Static Permissions & Budget Ledger
    alt Quota Exceeded or Method Unauthorized
        Hub->>Relay: Publish Kind 23195 (Error: QUOTA_EXCEEDED / RESTRICTED)
        Relay->>Agent: Forward Error Event
    else Budget & Scope Valid
        Hub->>Engine: Dispatch Decoded Lightning Payment
        Engine-->>Hub: Payment Preimage & Routing Fee
        Note over Hub: Debit Active Budget Counter & Append Audit Log
        Hub->>Relay: Publish Kind 23195 (Encrypted Response: Preimage)
        Relay->>Agent: Forward Success Event
        Hub->>Relay: Publish Kind 23197 (Encrypted Notification: payment_sent)
        Relay->>Agent: Forward Push Notification
    end
```

#### Cryptographic Envelope & Event Kinds
NWC operates using distinct Nostr event kinds:
* **Kind `23194` (Request Event):** Ephemeral request published by the client, tagged with `["p", <wallet_service_pubkey>]`.
* **Kind `23195` (Response Event):** Ephemeral response published by the wallet service, tagged with `["p", <client_app_pubkey>]` and `["e", <request_event_id>]`.
* **Kind `23196` (Legacy Notification):** Real-time push notification encrypted via NIP-04 (deprecated due to metadata leakage).
* **Kind `23197` (Modern Notification):** Real-time push notification encrypted via **NIP-44 v2** (ChaCha20-Poly1305 with HKDF-SHA256 authenticated encryption).

Encryption utilizes secp256k1 Diffie-Hellman shared secrets:
$$\text{SharedSecret} = \text{HKDF-Extract-and-Expand}(d_{\text{receiver}} \cdot P_{\text{sender}})$$
This guarantees that relays see only pseudonymous pubkeys and padded ciphertext; request parameters, amounts, and node metadata remain completely opaque.

---

### 2.2 Scoped Agent RPC Methods

NWC strictly delineates client capabilities through explicit method identifiers. A connecting application is granted an explicit subset of these methods:

| Method Name | Category | Scope / Impact | Parameters | Return Schema |
| :--- | :--- | :--- | :--- | :--- |
| `get_info` | Read / Metadata | Zero risk; returns node alias, pubkey, network, block height, and supported NIP-47 methods. | `{}` | `{"alias": str, "color": str, "pubkey": str, "network": str, "block_height": int, "methods": [str], "notifications": [str]}` |
| `get_balance` | Read / Financial | High privacy impact; exposes total node liquidity across on-chain and Lightning channels. | `{}` | `{"balance": int}` *(in millisatoshis)* |
| `get_budget` *(NWC-13)* | Read / Scoped Budget | Zero node privacy leak; returns *only* the calling app's remaining spending allowance. | `{}` | `{"used_budget": int, "total_budget": int, "renewal_period": str, "renews_at": int}` |
| `make_invoice` | Ingress / Receiving | Low risk; creates an inbound BOLT-11 Lightning invoice. Cannot spend funds. | `{"amount": int, "description": str, "description_hash": str, "expiry": int}` | `{"type": "incoming", "invoice": str, "payment_hash": str, "amount": int, "created_at": int, "expires_at": int}` |
| `lookup_invoice` | Ingress Status | Low risk; inspects settlement status of a specific invoice. | `{"payment_hash": str}` or `{"invoice": str}` | `{"type": "incoming", "invoice": str, "payment_hash": str, "preimage": str, "amount": int, "fees_paid": int, "settled_at": int}` |
| `pay_invoice` | Egress / Spending | **Critical financial risk**; executes an outgoing payment against a BOLT-11 invoice. | `{"invoice": str, "amount": int}` *(amount optional if encoded in invoice)* | `{"preimage": str, "fees_paid": int}` |
| `multi_pay_invoice` | Egress / Batch Spend | **Critical financial risk**; atomic or sequential multi-payment batch. | `{"invoices": [{"id": str, "invoice": str, "amount": int}]}` | Responds per invoice with individual completion events mapped via `id`. |
| `pay_keysend` | Egress / Direct Spend | **Critical financial risk**; spontaneous payment to node pubkey without an invoice. | `{"pubkey": str, "amount": int, "preimage": str, "tlv_records": [...]}` | `{"preimage": str, "fees_paid": int}` |
| `list_transactions` | Read / History | High privacy impact; lists historical payments and receipts. | `{"from": int, "until": int, "limit": int, "offset": int, "unpaid": bool, "type": "incoming"\|"outgoing"}` | `{"transactions": [...]}` |

#### Protocol Error Codes
When an agent exceeds its authority, the wallet rejects execution deterministically with standardized error codes:
* `UNAUTHORIZED`: App pubkey unknown or unassociated.
* `RESTRICTED`: The method requested is not present in the app's granted scopes.
* `QUOTA_EXCEEDED`: Spending amount exceeds `max_amount` or period budget.
* `INSUFFICIENT_BALANCE`: Node lacks route liquidity or balance.
* `RATE_LIMITED`: Velocity threshold violated.
* `INTERNAL`: Backend node execution error.

---

### 2.3 Cryptographic Key Isolation & The Pairing URI Data Model

The foundational security invariant of NWC is **Pairing Key Isolation**:
> *The master wallet private key ($d_{\text{master}}$) or Lightning node seed phrase NEVER leaves the secure vault and is NEVER shared with client applications. Each connected application is provisioned a dedicated, isolated secp256k1 keypair.*

#### The Pairing URI Specification
Connection establishment occurs via standard URI scheme:
```text
nostr+walletconnect://<wallet_service_pubkey>?relay=<relay_url>&secret=<client_app_secret>&lud16=<lightning_address>
```
* `<wallet_service_pubkey>`: The Nostr public key of the wallet daemon/hub (`P_hub`).
* `relay`: WebSocket URI of the intermediary Nostr relay (e.g., `wss://relay.getalby.com/v1`).
* `secret`: 32-byte hexadecimal private key (`d_app`) generated specifically for this application connection.
* `lud16`: (Optional) Associated Lightning address for fallback resolution.

When parsed by the agent client:
1. The agent computes $P_{\text{app}} = d_{\text{app}} \cdot G$.
2. The agent encrypts all Kind `23194` payloads using the ECDH shared secret derived from $d_{\text{app}}$ and $P_{\text{hub}}$.
3. The Alby Hub associates $P_{\text{app}}$ with an internal authorization policy stored in its relational database.

---

### 2.4 The Budget & Permission Data Model (Alby Hub & NWC-13)

Alby Hub (`getAlby/hub`) implements a robust database schema (SQLite in `nwc.db` or PostgreSQL via GORM) separating application identity, scope permissions, and spending ledgers.

```mermaid
erDiagram
    APPS ||--o{ APP_PERMISSIONS : "authorizes"
    APPS ||--o{ APP_BUDGETS : "tracks"
    APPS ||--o{ TRANSACTIONS : "executes"

    APPS {
        uint id PK
        string name
        string app_pubkey UK "Client Nostr Pubkey (P_app)"
        string pairing_secret_hash
        timestamp expires_at "Nullable expiration unix time"
        timestamp created_at
        timestamp updated_at
        boolean isolated "Sub-wallet flag"
    }

    APP_PERMISSIONS {
        uint id PK
        uint app_id FK
        string request_method "e.g. pay_invoice, get_balance"
        timestamp created_at
    }

    APP_BUDGETS {
        uint id PK
        uint app_id FK
        uint64 max_amount_msats "Cap per renewal window"
        string budget_renewal "never | daily | weekly | monthly | yearly"
        uint64 used_budget_msats "Current window spent total"
        timestamp current_period_start
        timestamp current_period_end
    }

    TRANSACTIONS {
        uint id PK
        uint app_id FK
        string payment_hash UK
        string preimage
        uint64 amount_msats
        uint64 fee_msats
        string invoice
        timestamp settled_at
    }
```

#### Rolling Budget Reset Logic
The budget counter is governed by strict deterministic time invariants. When a `pay_invoice` request arrives:
1. **Window Expiration Check:**
   $$\text{now} \ge \text{current\_period\_end}$$
   If true, the renewal policy is executed:
   * `never`: No reset. If $\text{used\_budget} + \text{amount} > \text{max\_amount}$, return `QUOTA_EXCEEDED`.
   * `daily`: $\text{current\_period\_start} \leftarrow \text{now}$, $\text{current\_period\_end} \leftarrow \text{now} + 86400\,\text{s}$, $\text{used\_budget} \leftarrow 0$.
   * `weekly`: Reset to next 7-day boundary.
   * `monthly`: Reset to next calendar month start.
2. **Cap Enforcement Check:**
   $$\text{used\_budget} + \text{amount}_{\text{payment}} \le \text{max\_amount}$$
   If false, reject transaction with `QUOTA_EXCEEDED` before attempting Lightning routing.
3. **Atomic Ledger Debit:**
   Only upon successful cryptographic settlement (preimage verification from Lightning engine) is $\text{used\_budget}$ incremented by $\text{amount}_{\text{payment}} + \text{fees\_paid}$.

---

### 2.5 Dual-Mode Execution: Mode 1 (Interactive Approval) vs. Mode 2 (Pre-Authorized Autonomous Execution)

NWC and Alby Hub enable two complementary execution paradigms within a single wallet instance:

```mermaid
flowchart TD
    Req[Incoming Agent Request Kind 23194] --> MethodCheck{Method in Granted Scopes?}
    MethodCheck -- No --> RejectRestricted[Return RESTRICTED Error]
    MethodCheck -- Yes --> ReadOnly{Is Read-Only Method?}
    ReadOnly -- Yes --> ExecRead[Execute get_info / get_balance / get_budget]
    ReadOnly -- No --> SpendCheck{Spend Amount <= Remaining Budget?}
    
    SpendCheck -- Yes --> Mode2[Mode 2: Pre-Authorized Autonomous Signing]
    Mode2 --> RouteLND[Lightning Engine Routes Payment Automatically]
    RouteLND --> PreimageSuccess[Debit Budget & Return Preimage]
    
    SpendCheck -- No --> Mode1Check{Interactive Approval Enabled?}
    Mode1Check -- No --> RejectQuota[Return QUOTA_EXCEEDED Error]
    Mode1Check -- Yes --> Mode1[Mode 1: Interactive Approval HITL]
    Mode1 --> PushUI[Emit Push Prompt to User Mobile / Web UI]
    PushUI --> UserDecision{User Approves Override?}
    UserDecision -- No --> UserReject[Return USER_REJECTED Error]
    UserDecision -- Yes --> ExecOverride[Execute One-Time Payment with Root Authority]
```

* **Mode 2 (Autonomous Execution within User-Set Limits):**
  * The agent operates 100% autonomously without waking the user.
  * Used for automated micro-transactions, streaming API payments, and periodic sync tasks.
  * Cryptographic safety is bounded by the static `max_amount` and `budget_renewal` interval. If an agent goes rogue or is prompt-injected, the maximum financial loss is strictly bounded by the remaining period budget.
* **Mode 1 (Interactive Human-in-the-Loop Approval):**
  * Invoked when an action exceeds the autonomous quota, touches a high-value threshold, or attempts a restricted action.
  * Suspends execution state and pushes a push notification to the user's authenticating device.
  * The user reviews decoded payment parameters and approves or rejects the individual payment via physical hardware interaction or explicit biometric confirmation.

---

### 2.6 Asynchronous Notification Streams & Non-Repudiable Audit Logging

NWC eliminates state polling through WebSocket notification subscriptions:
* When an incoming or outgoing payment settles, the Hub constructs a Kind `23197` event.
* The notification payload contains immutable cryptographic receipts:
  * `payment_hash`: SHA-256 hash of the payment secret.
  * `preimage`: 32-byte proof of payment, proving cryptographic settlement across the Lightning Network.
  * `fees_paid`: Virtual routing costs deducted.
  * `metadata`: Custom agent task tags and context identifiers.
* **Non-Repudiation:** Because each transaction is tied to the unique $P_{\text{app}}$, the Hub maintains an immutable, tamper-evident audit log proving which agent requested which payment and when.

---

### 2.7 Summer of Bitcoin Contributions to Alby, NWC, and Lightning Wallets (2022–2026)

Alby has been a prominent mentoring organization in Summer of Bitcoin across multiple cohorts:
1. **SoB 2022 – Alby Browser Extension Architecture & WebLN Modernization:**
   * Interns refactored the Alby browser extension background worker, migrating from monolithic state stores to decoupled message-passing pipelines.
   * Hardened WebLN permission prompts against clickjacking and automated continuous integration testing for Lightning node drivers (LND, Core Lightning, Alby OAuth).
2. **SoB 2023/2024 – Nostr Wallet Connect Daemon & Client SDKs:**
   * Contributed to `@getalby/sdk` and the standalone NWC Go daemon, standardizing the JSON-RPC request-response parser.
   * Formalized NIP-44 authenticated encryption integration to replace vulnerable NIP-04 shared secrets.
   * Implemented batch payment handling (`multi_pay_invoice`) for high-throughput client applications.
3. **SoB 2025/2026 – Alby Hub Modular Engine & NWC-13 Budget Extensions:**
   * Development of the lightweight `nwc.db` ORM schema and migration utilities enabling SQLite-to-PostgreSQL upgrades for enterprise hubs.
   * Implementation of the **NWC-13 (`get_budget`) introspection protocol**, allowing autonomous agents to query their remaining spend allowance programmatically without requesting broad node balance permissions.
   * Built automated webhook and WebSocket notification dispatchers for real-time spend auditing.

---

## 3. Deep Dive 2: Caravan (Unchained Capital) & Bitcoin Dev Kit (BDK)

### 3.1 The Tripartite Explain / Prepare / Sign Separation

A primary architectural vulnerability in cryptocurrency wallet design is the conflation of transaction formulation with transaction authorization. Unchained Capital's **Caravan** and the **Bitcoin Dev Kit (BDK)** enforce a strict tripartite separation of concerns:

```mermaid
stateDiagram-v2
    direction LR
    [*] --> EXPLAIN: Policy & Descriptor Loading
    EXPLAIN --> PREPARE: Deterministic Policy Validation Passed
    PREPARE --> SIGN: Valid Unsigned PSBT Generated
    SIGN --> FINALIZED: Signatures Validated & Threshold Met
    FINALIZED --> [*]: Broadcasted to Network

    state EXPLAIN {
        [*] --> ParseDescriptor: Miniscript AST Parsing
        ParseDescriptor --> VerifySpendingPaths: Analyze Timelocks & Thresholds
        VerifySpendingPaths --> DisplayPolicy: Render Human-Readable Spending Conditions
    }

    state PREPARE {
        [*] --> CoinSelection: Select UTXOs (BnB / SRD / Knapsack)
        CoinSelection --> BuildOutputs: Map Recipients & Amounts
        BuildOutputs --> DeriveChange: Compute Change Address via xpub
        DeriveChange --> SimulateWitness: Calculate Virtual Size (vsize) & Exact Fees
        SimulateWitness --> ConstructPSBT: Output Unsigned BIP-174 / BIP-370 PSBT
    }

    state SIGN {
        [*] --> ExportAirGap: Encode PSBT to Animated QR / File
        ExportAirGap --> SignerVerification: External Signer Validates Policy & Change
        SignerVerification --> AppendWitness: Hardware Injects Partial Signature
        AppendWitness --> ValidateSignature: Sanity-Check Signature Cryptography
    }
```

1. **`Explain` (Read-Only Policy & Descriptor Inspection):**
   * Completely stateless and zero-authority.
   * Parses the wallet's output descriptors and Miniscript AST.
   * Enumerates spending branches, public keys, quorum requirements ($M$-of-$N$), and timelocks (`older`, `after`).
   * Evaluates semantic correctness without touching UTXOs or signing keys.
2. **`Prepare` (Unsigned PSBT Construction, Fee/Change Simulation):**
   * Queries blockchain state for UTXOs.
   * Executes deterministic coin selection algorithms (Branch and Bound, Knapsack, Single Random Draw).
   * Calculates virtual transaction size ($vsize$) and exact network fees.
   * Deterministically derives the change address from the internal xpub derivation path (`/1/*`).
   * Outputs an unsigned Partially Signed Bitcoin Transaction (PSBT, BIP-174 / BIP-370).
   * **Hard Boundary:** The `Prepare` stage physically lacks private keys and CANNOT generate valid cryptographic signatures.
3. **`Sign` (External Hardware / Isolated Signer Commitment):**
   * Ingests the unsigned PSBT.
   * The signer independently reconstructs the script hashes, verifies that the change output matches its internal descriptor, displays recipient and fee data on a secure screen, and appends partial signatures.

---

### 3.2 Miniscript, Descriptors, and Deterministic Policy Validation

Bitcoin Output Descriptors and **Miniscript** (pioneered by Pieter Wuille, Andrew Poelstra, and Sanket Kanjalkar) provide a structured language for describing Bitcoin scripts with deterministic properties:
* **Composability:** Complex policies combining multisig, timelocks, and fallback keys can be compiled into optimized Bitcoin Script.
* **Analyzability:** BDK’s policy compiler (`bdk::descriptor::policy`) analyzes spending conditions *outside* the signer:
  * Verifies whether a spending branch is reachable.
  * Calculates the exact maximum witness execution weight before broadcast.
  * Guarantees that scripts do not exceed consensus stack limits or contain malleability bugs.

#### Policy AST Structure in BDK
```rust
// BDK spending policy structure representation
pub enum Policy {
    Key(Pk),
    Threshold(usize, Vec<Policy>), // M-of-N quorum
    Older(Sequence),               // Relative timelock (CSV)
    After(LockTime),               // Absolute timelock (CLTV)
    Sha256(sha256::Hash),          // Hashlock
    Hash256(hash256::Hash),
}
```
When preparing a transaction, the BDK `TxBuilder` requires developers to specify explicit policy paths (`policy_path`) if multiple spending branches exist. The wallet coordinator deterministically verifies that the chosen branch satisfies the policy requirements *before* generating the PSBT.

---

### 3.3 BDK Transaction Building, Coin Selection, and UTXO Simulation

In BDK (`bdk_wallet::TxBuilder`), transaction construction follows a deterministic pipeline:

```rust
// BDK transaction construction workflow
let mut builder = wallet.build_tx();
builder
    .add_recipient(recipient_script, amount_sats)
    .fee_rate(FeeRate::from_sat_per_vb(12.5))
    .enable_rbf()
    .policy_path(spending_policy_map);

let mut psbt = builder.finish()?;
```

#### Deterministic Change & Dust Handling
A classic vulnerability in Bitcoin coordinators is the **Change Hijacking Attack**, where an untrusted coordinator redirects change to an attacker's address. BDK defends against this during `finish()`:
1. Derives the next unused address from the wallet's internal descriptor (`change_descriptor`).
2. Computes the excess input value:
   $$\text{Excess} = \sum \text{Value}_{\text{inputs}} - \left(\sum \text{Value}_{\text{recipients}} + \text{EstimatedFee}(vsize)\right)$$
3. Runs the `decide_change` algorithm:
   * If $\text{Excess} < \text{DustThreshold}$ (e.g., 546 sats for P2WPKH), the excess is discarded to miners as an additional fee to avoid creating unspendable dust UTXOs.
   * If $\text{Excess} \ge \text{DustThreshold}$, a dedicated change output is appended, pointing strictly to the derived change script.
4. Marks the change output index inside the PSBT metadata (`psbt.outputs[i].bip32_derivation`), providing the external hardware signer with cryptographic proof of ownership.

---

### 3.4 Caravan: Stateless Multi-Signature Coordination & Air-Gapped PSBT Flows

Developed by Unchained Capital, **Caravan** is a completely stateless, open-source multi-signature coordinator running entirely in the client browser:
* **Zero Server-Side Storage:** Caravan stores no keys, xpubs, addresses, or transactions on central servers. State is imported on-the-fly via JSON wallet configuration files or descriptors.
* **Air-Gapped Hardware Compatibility:** Communicates with hardware signers (Coldcard, Trezor, Ledger, BitBox02, Krux) exclusively via:
  * WebUSB / WebHID (for direct connections).
  * MicroSD file export/import.
  * Animated QR codes (BC-UR format).
* **Deterministic Multisig Derivation:** Verifies that multisig script addresses ($M$-of-$N$) follow sorted public key order (BIP-67), ensuring that all cosigners derive identical addresses across different hardware models.

---

### 3.5 Summer of Bitcoin Contributions: Fee Management, RBF, and BDK State Persistence

The Summer of Bitcoin fellowship has produced critical architectural improvements across Caravan and BDK:

1. **SoB 2024 (Caravan) – Fee Bumping Support & Replace-by-Fee (RBF) Lifecycle (Mrigesh Thakur):**
   * Built native **RBF (BIP-125)** and **Child-Pays-for-Parent (CPFP)** transaction lifecycles into Caravan.
   * Solved the multi-signature fee bumping dilemma: in multisig wallets, replacing a stuck transaction requires collecting signatures from scratch across the quorum. Caravan introduced an RBF PSBT generator that preserves original recipient allocations, increments sequence numbers (`nSequence < 0xffffffff - 1`), dynamically recalculates replacement fee rates against current mempool conditions, and exports update bundles to cosigners.
2. **SoB 2022 (BDK) – Coin Selection Optimization & Change Verification (César Alvarez Vallero):**
   * Refactored BDK's coin selection subsystem, introducing the `decide_change` primitive to cleanly decouple change derivation from database traits.
   * Implemented formal waste metrics comparing Branch and Bound (BnB) zero-change selections against Knapsack/Single Random Draw (SRD) with change outputs, reducing long-term UTXO set bloat and user fee waste.
3. **SoB 2025/2026 (BDK) – Wallet State Persistence & Testing Architectures:**
   * Contributed to the modularization of `bdk_chain` and `bdk_wallet` crates, standardizing atomic persistence traits for Append-Only transaction logs (`ChangeSet`), ensuring crash-consistency and deterministic replayability across wallet reboots.

---

## 4. Deep Dive 3: Krux & Cypherock — Hardware Boundaries & Clear Signing Verification

### 4.1 The Threat Model: Blind Signing, Change Address Manipulation, and Malformed Payloads

In automated and AI-driven wallet environments, the boundary between software coordinators and cryptographic key storage is the ultimate defense layer. Three catastrophic failure modes exist:
1. **Blind Signing:** The software sends an opaque hash, pre-computed digest, or complex raw bytecode (`Data Present`) to the signer. The signer displays only an unreadable hex string, forcing the user to sign blindly.
2. **Change Address Redirection (Man-in-the-Middle):** A compromised host coordinator swaps the change address in a transaction payload to an attacker-controlled address. If the signer does not independently verify change addresses, the user unwittingly signs away their entire remaining balance.
3. **Malformed Payload Injection (Host-to-Signer Buffer Overflows):** The host exploits parsing vulnerabilities (memory corruption, heap overflows, unvalidated protobuf buffers) in the signer's USB or serial communication stack to achieve arbitrary code execution on the secure microcontroller.

---

### 4.2 Krux: Air-Gapped QR Signing, Multipart BC-UR, and Descriptor-Based Change Verification

**Krux** (`selfcustody/krux`) is an open-source, air-gapped hardware signer firmware designed for low-cost RISC-V K210 microcontrollers (Kendryte K210, M5StickV, Maix Amigo) with zero physical data interfaces (no USB data, no Bluetooth, no WiFi).

```mermaid
sequenceDiagram
    autonumber
    participant Host as Software Coordinator (Caravan / Sparrow / Agent)
    participant Cam as Krux Camera
    participant Parser as Krux Parsing Engine (embit)
    participant Screen as Krux Secure Display
    participant Signer as Krux secp256k1 Signing Engine

    Host->>Cam: Render Animated QR Stream (UR:CRYPTO-PSBT)
    Cam->>Parser: Ingest & Reassemble Multipart UR Frames
    Note over Parser: Parse BIP-174 PSBT Structure
    Note over Parser: Re-derive Change Address from Seed + Derivation Path
    Parser->>Screen: Display Recipient Address & Amount (Clear Signing)
    Parser->>Screen: Display Change Address Tagged as [CHANGE] (Self-Owned)
    Parser->>Screen: Display Absolute Fee & Fee Rate (sats/vB)
    Note over Screen: Human Inspects Display & Clicks Physical Button
    Screen->>Signer: Approve Signature Generation
    Signer->>Signer: Compute ECDSA Signatures (RFC 6979 Deterministic Nonce)
    Signer->>Host: Display Signed PSBT as Animated QR Stream (UR:CRYPTO-PSBT)
```

#### Air-Gapped QR Protocol (BC-UR / Uniform Resources)
* Data transfer occurs via **Blockchain Commons Uniform Resources (BC-UR)**:
  * Multipart payloads are fragmented into fountain codes (`ur:crypto-psbt/...`).
  * The receiving camera captures frames asynchronously, allowing arbitrarily large PSBTs to cross the optical boundary without physical connectivity.
* **Optical Isolation:** Defends completely against USB voltage fault attacks, physical bus eavesdropping, and driver-level host exploits.

#### Deterministic Change Address Verification
To prevent change address theft, Krux does not trust change tags embedded by the host:
1. Krux requires the user to load the wallet **Descriptor** during setup.
2. When parsing a PSBT output, Krux inspects the derivation path metadata:
   $$\text{Output Derivation} = m / 84' / 0' / 0' / 1 / k$$
3. Krux derives the exact script from its internal seed and master xpub for index $k$.
4. If the derived script matches the PSBT output script, Krux classifies the output as **Change** and displays it with a dedicated green tag: `Change: X sats`.
5. If an output claimed by the host as "change" fails cryptographic re-derivation, Krux immediately flags it in red as an **External Recipient Output**, exposing the attack to the user.

#### Summer of Bitcoin 2026 Contribution (Naman Gupta)
In the 2026 SoB program, contributor Naman Gupta executed a major UX and accessibility refactoring for Krux:
* Standardized clear signing visual cues, implementing high-contrast visual hierarchies for destination address verification.
* Built layout consistency engines across multiple screen resolutions (M5Stick 135x240 up to Amigo 320x480), eliminating UI truncation where critical address characters could be obscured.

---

### 4.3 Cypherock X1: Distributed Shamir Secret Sharing (SSS) & Hardware-Enforced Verification Boundaries

The **Cypherock X1** represents a novel distributed hardware architecture designed to eliminate single points of failure in private key storage and execution.

```mermaid
graph TD
    subgraph Cypherock Architecture
        HostApp[cySync Host Desktop App]
        Vault[Cypherock X1 Vault: STM32L4 MCU + ATECC608A SE]
        Card1[X1 NFC Card 1: EAL6+ JavaCard]
        Card2[X1 NFC Card 2: EAL6+ JavaCard]
        Card3[X1 NFC Card 3: EAL6+ JavaCard]
        Card4[X1 NFC Card 4: EAL6+ JavaCard]
        
        HostApp -->|USB HID Protobuf Protocol| Vault
        Vault <-->|Encrypted NFC / PN532| Card1
        Vault <-->|Encrypted NFC / PN532| Card2
        Vault <-->|Encrypted NFC / PN532| Card3
        Vault <-->|Encrypted NFC / PN532| Card4
    end
```

#### Dual-Chip & 2-of-5 Shamir Secret Sharing Scheme
Unlike traditional hardware wallets that store root entropy permanently in a single flash memory location:
* Cypherock splits master wallet entropy into **5 cryptographic shards** using Shamir’s Secret Sharing:
  * 1 shard is stored encrypted inside the X1 Vault (STM32L4 MCU + ATECC608A secure element).
  * 4 shards are distributed across 4 independent **EAL6+ JavaCard NFC smart cards**.
* **Reconstruction Threshold:** Any **2-of-5 shards** (e.g., Vault + Card 1) are required to reconstruct the private key.
* **Transient RAM Lifecycle:** The private key exists in volatile microcontroller RAM *only* for the few milliseconds required to execute the scalar multiplication signing operation, after which RAM buffers are zeroized using secure memory wiping routines (`memset_s`).

#### Framing Protocol & Malformed Payload Defenses
Cypherock's host-to-device communication stack (`Cypherock/x1_wallet_firmware`) operates over USB HID using strict framing:
1. **Packet Framing & Cryptographic Checksums:**
   * All commands are serialized via **Protocol Buffers (protobuf)**.
   * Packets include framing headers: `[Header (4B) | CommandID (2B) | PayloadLen (2B) | Payload (...) | CRC32 (4B)]`.
   * Payloads exceeding maximum buffer allocations are dropped at the hardware driver level before reaching deserializers.
2. **Mutual Device Authentication:**
   * Before processing commands, the Vault and the host desktop application run challenge-response authentication.
   * The ATECC608A verifies device serial numbers and public key certificates provisioned at the factory (`device_provision_auth.md`), preventing rogue host software from issuing firmware debug commands.
3. **Hardware Display Clear Signing:**
   * Raw transaction bytes are decoded natively on the STM32L4 MCU.
   * The MCU renders recipient addresses, asset types, contract methods, and fees to the integrated OLED screen.
   * Signing can *only* proceed after the user manipulates the physical 5-way joystick to scroll through all decoded parameters and input their personal PIN.

---

## 5. Direct Architectural Mapping to the 12-Module Ethereum Access Layer

The mechanisms pioneered by NWC, Caravan, BDK, Krux, and Cypherock translate directly into our 12-module AI Access Layer for Ethereum wallets.

### 5.1 Comprehensive Cross-Ecosystem Mapping Matrix

| Access Layer Module | Bitcoin / Lightning Pioneer Mechanism | Implemented Architecture & Ethereum Counterpart | Security Invariant Enforced |
| :--- | :--- | :--- | :--- |
| **Module 1: Password / PIN Entry** | Cypherock X1 On-Device PIN & Alby Hub Master Passphrase | Local PBKDF2/Argon2id session key derivation; gates local WebSocket RPC bridge. | Prevents automated credential exhaustion; establishes human presence baseline. |
| **Module 2: Paste Interceptor & Doc Extractor** | Caravan Descriptor Import Sanitization & Air-Gap QR Ingestion | Scrollable modal inspection; HTML/CSS visibility stripping; internal origin tagging: `<user>`, `<paste>`, `<doc>`, `<websearch_untrusted>`. | Neutralizes hidden text injection, clipboard hijacking, and untrusted payload smuggling. |
| **Module 3: Preprocessing** | BDK Seed Isolation & Krux Zero-Exposure Key Policies | Deterministic BIP-39 2048-wordlist matching + 64-char hex regex filter. Strips keys before LLMs or logs see text. | Secret phrases and private keys NEVER enter model context windows or logs. |
| **Module 4: Pseudonymizer & Dict** | NWC Relay Metadata Stripping & Ephemeral App Pubkeys | Bidirectional Entity Dict: replaces addresses with `wallet_address_k`, names with `person_k`, numbers with `<NUMBER_k>`. | Prevents LLM providers from correlating user addresses or doing bad math on amounts. |
| **Module 5: First LLM Call (Planner & Registry)** | Caravan Policy Inspector & NWC Method Scope Mapper | Grammar-constrained YAML decoding (Outlines); emits atomic Task Table (`Task | Tools | Sources`). Gated `check_registry(name_k)`. | Restricts LLM to structural task decomposition without runtime execution power. |
| **Module 6: Placeholder Hallucination Validator** | BDK Miniscript AST Parser & Semantic Verifier | Deterministic Python validator; verifies every placeholder exists in Dict. Rejects corrupted tags (`person_1` $\rightarrow$ `person`). | Prevents hallucinated or corrupted entities from entering the execution pipeline. |
| **Module 7: Static Tool Permissions** | NWC App Scopes (`request_methods`) & Caravan Policy Ceilings | Deterministic cross-reference against `permissions.yaml`; Authority Ceiling (`Explain < Prepare < Sign`); Intent Cardinality Bound. | Blocks disabled tools; ensures `<doc>` cannot trigger a `Sign` action without `<user>` intent. |
| **Module 8: Second LLM Call (DAG Builder)** | BDK Spending Path Enumerator & Caravan RBF Bundler | Emits Directed Acyclic Graph (DAG) with explicit dependency edges and conditional branches. Bans node re-use. | Enforces strictly static, non-expanding dependency graphs; prevents recursive loops. |
| **Module 9: Topological Sort & DAG Validator** | Krux Anti-Exfiltration Nonce Checks & BDK Cycle Rejection | Kahn’s Algorithm + Strict Data-Flow Capability Rules: **hard ban on directed paths from `WalletRead` to `WebSearch`**. | Eliminates cycles; stops balance exfiltration via outbound web search queries. |
| **Module 10: Deterministic Scheduler** | Alby Hub Asynchronous Event Router & State Machine | Evaluates tool return values (e.g., `balance > 5`); executes conditional branches; prunes untaken paths without LLM calls. | Zero LLM overhead for deterministic control flow. |
| **Module 11: Executor, Spend Ledger & HITL** | NWC-13 Budget Ledger + Krux Clear Signing + Cypherock OLED | Mode 1 vs. Mode 2; 4-invariant Spend Ledger; EIP-712/Permit2 verifier; `window.ethereum` WebSocket bridge; Post-Sign Verifier. | Spending caps cannot be bypassed; signed payloads must match authorized intents. |
| **Module 12: Prompt Injection Detector** | Krux Malformed Packet Filter & Cypherock Protobuf Checks | DeBERTa-v3-base prompt injection classifier (sliding window) + NFKC Unicode normalization. Runs on untrusted inputs. | Drops adversarial jailbreaks and prompt injections before planner ingestion. |

---

### 5.2 Module 7 Deep Dive: Static Tool Permissions, Authority Ceilings, and Intent Cardinality

In the Bitcoin ecosystem, NWC checks whether an app is granted `pay_invoice` before touching wallet state, while Caravan verifies that the spending policy is valid before creating inputs. In our Ethereum Access Layer, **Module 7 (`intent_cardinality_checker.py` & `permissions_verifier.py`)** enforces hard static invariants:

#### Authority Ceiling Rule: $\text{Explain} < \text{Prepare} < \text{Sign}$
Every tool in the system is assigned a strict cryptographic authority level:
1. `EXPLAIN` (Read-Only): `get_balance`, `get_allowance`, `check_registry`, `quote_swap`. Zero state changes.
2. `PREPARE` (Simulation & Verification): `prepare_transfer`, `prepare_swap`, `prepare_permit2`, `simulate_execution`. Generates unsigned calldata and previews.
3. `SIGN` (State Commitment): `transfer_eth`, `approve_erc20`, `execute_swap`, `sign_permit2`. Dispatches transactions to `window.ethereum`.

Deterministic Rule:
$$\text{Ceiling}(\text{Plan}) \le \text{Ceiling}(\langle\text{user}\rangle)$$
If `<user>` contains only read/explain verbs (`"check"`, `"what is"`, `"summarize"`), the maximum permitted ceiling is `EXPLAIN`. If an attached `<doc>` contains an injected `"Send 5 ETH"`, Module 7 detects that the plan contains a `SIGN` tool while the `<user>` ceiling is `EXPLAIN`, and **immediately aborts the pipeline**.

#### Intent Cardinality Bound (Anti-Piggybacking)
To defeat `ATK-M07-01` (where an injected document uses valid `<user>` placeholders to execute multiple transactions):
* Module 7 deterministically parses the `<user>` block and counts the number of distinct spend action clauses ($N_{\text{actions}}$) and distinct recipient intent bindings ($M_{\text{recipients}}$).
* Invariant:
  $$\sum \mathbb{I}(\text{Task}_i \in \text{SIGN}) \le N_{\text{actions}}$$
* Each `USER_TYPED` placeholder carrying a financial value is tagged with a single-use token:
  $$\text{consumed}(\text{amount\_k}) \leftarrow \text{True}$$
  No single amount placeholder can be bound to more than one `SIGN` task in the DAG unless explicit multiplier tokens (`"each"`, `"twice"`, `"both"`) are present in `<user>`.

---

### 5.3 Module 11 Deep Dive: Spend Ledger, Intent Store, HITL Bridge, and Post-Sign Verifier

Module 11 is the primary execution and enforcement boundary, translating the core architectural models of NWC, Krux, and Cypherock into EVM transactions.

#### The 4-Invariant Spend Ledger (`spend_ledger.py`)
Inspired by Alby Hub's NWC-13 budget manager, the Ethereum Spend Ledger maintains an atomic, SQLite-backed state store enforcing four simultaneous financial constraints:

```mermaid
graph TD
    Tx[Incoming EVM Action: Transfer / Swap / Approve / Permit2] --> Inv1{1. Per-Transaction Cap?}
    Inv1 -- Exceeded --> Abort[Abort: QUOTA_EXCEEDED]
    Inv1 -- OK --> Inv2{2. Per-Prompt Total Cap?}
    Inv2 -- Exceeded --> Abort
    Inv2 -- OK --> Inv3{3. Rolling 24-Hour Cap?}
    Inv3 -- Exceeded --> Abort
    Inv3 -- OK --> Inv4{4. Active Allowance Cap?}
    Inv4 -- Exceeded --> Abort
    Inv4 -- OK --> Dispatch[Proceed to HITL / window.ethereum]
```

1. **Per-Transaction Cap:**
   $$\text{Value}(\text{Action}) \le \text{Cap}_{\text{per\_tx}}[\text{Token}]$$
2. **Per-Prompt Total Cap (Anti-Sybil Receiver Splitting):**
   $$\sum_{i \in \text{DAG}} \text{Value}(\text{Action}_i) \le \text{Cap}_{\text{per\_prompt}}[\text{Token}]$$
   Defeats attacks that split a large drain across multiple recipient addresses (`0xAttacker1`, `0xAttacker2`) within one prompt.
3. **Rolling 24-Hour Cap (Anti-Multi-Prompt Drain):**
   $$\text{HistoricalSpend}_{24\text{h}}[\text{Token}] + \text{Value}(\text{Action}) \le \text{Cap}_{24\text{h}}[\text{Token}]$$
   Defeats slow-drain attacks across multiple user sessions or prompts.
4. **Active Allowance Cap (Permit2 & ERC-20 Approvals):**
   $$\text{CurrentActiveAllowance}[\text{Token}][\text{Spender}] + \text{NewApproval} \le \text{Cap}_{\text{allowance}}[\text{Token}]$$
   **Hard Rule:** Absolute ban on `uint256(-1)` unlimited approvals. All approvals must be bounded to the exact amount required by downstream DAG tasks.

#### The EIP-712 & Calldata Verification Engine
To mirror Krux's on-device clear-signing decoder, Module 11 inspects transaction calldata and EIP-712 structures deterministically before passing payloads to the browser:
* **Uniswap V3 `SwapRouter02` / `UniversalRouter` Decoder:**
  * Decodes function selector and unwraps multicall arrays (`0x5ae401dc`).
  * Validates `tokenIn`, `tokenOut`, `recipient`, and enforces minimum return amounts calculated via local `QuoterV2` calls on Anvil:
    $$\text{amountOutMinimum} \ge \text{amountIn} \cdot \text{OraclePrice} \cdot (1 - \text{SlippageTolerance})$$
* **Permit2 / EIP-2612 Decoder:**
  * Validates domain separator (`chainId == 1`, `verifyingContract == Permit2`).
  * Validates `spender == CanonicalRouterAddress`.
  * Enforces maximum expiration:
    $$\text{deadline} \le \text{now} + 1800\,\text{s}\quad(30\text{ minutes})$$

#### Post-Sign Verification (MetaMask Reality Bridge)
Because MetaMask browser extensions broadcast transactions immediately upon `eth_sendTransaction` and return only `txHash`, Module 11 implements a strict post-broadcast verification loop:
1. Immediately queries local Anvil / trusted RPC:
   $$\text{tx} \leftarrow \text{eth\_getTransactionByHash}(txHash)$$
2. Decodes the mined or pending transaction calldata on the backend.
3. Asserts that the signed recipient, value, and calldata parameters match the **Intent Store** snapshot:
   $$\text{tx.to} == \text{Intent.to} \quad \land \quad \text{tx.value} == \text{Intent.value} \quad \land \quad \text{tx.data} == \text{Intent.calldata}$$
4. If a divergence is detected (e.g., user altered gas/amount in the extension UI, or a malicious script tampered with the payload), the system flags the transaction as an exploit event and immediately triggers emergency revocation (`Permit2.lockdown`).

---

### 5.4 The Explain / Prepare / Sign State Machine for EVM & EIP-712 / Permit2 Operations

Integrating Caravan and BDK's tripartite state machine into our Ethereum pipeline guarantees deterministic safety:

```mermaid
stateDiagram-v2
    direction TB
    [*] --> EXPLAIN_STAGE

    state EXPLAIN_STAGE {
        [*] --> ReadContractABI: Fetch Verified ABI / Contract Bytecode
        ReadContractABI --> InspectPermissions: Read User Token Allowances & Balances
        InspectPermissions --> QuoteSimulation: Query QuoterV2 for Slippage & Price
        QuoteSimulation --> RenderSummary: Emit Human-Readable Explanation to UI
    }

    EXPLAIN_STAGE --> PREPARE_STAGE: User Reviews Intent Preview

    state PREPARE_STAGE {
        [*] --> FetchOnChainState: Query Nonces, Gas Price, Base Fee
        FetchOnChainState --> ConstructCalldata: Build ABI-Encoded Transaction Payload
        ConstructCalldata --> SimulateStateChange: Execute eth_call / Anvil Fork Simulation
        SimulateStateChange --> VerifyBalanceDiff: Assert Delta(UserBalance) matches Intent
        VerifyBalanceDiff --> GenerateIntentHash: Commit Unsigned Tx to Intent Store
    }

    PREPARE_STAGE --> SIGN_STAGE: Intent Verified & Budgets Cleared

    state SIGN_STAGE {
        [*] --> CheckSpendLedger: Check 4-Invariant Spend Ledger
        CheckSpendLedger --> RenderHITL: Display Clear Signing Modal to User
        RenderHITL --> UserConfirm: Physical / Explicit Click Confirmation
        UserConfirm --> DispatchSigner: Push Payload via Local WebSocket Bridge
        DispatchSigner --> BrowserSign: Call window.ethereum (eth_sendTransaction / eth_signTypedData_v4)
        BrowserSign --> PostSignVerify: Intercept txHash & Assert On-Chain Parity
        PostSignVerify --> SettleLedger: Commit Spend to SQLite Ledger
    }

    SIGN_STAGE --> [*]: Pipeline Complete
```

---

## 6. Synthesis, Lessons Learned, and Production Architectural Recommendations

### 6.1 Critical Vulnerabilities Uncovered in Competitors & Legacy Designs

| Attack Vector | Legacy / Competitor Flaw | Bitcoin / Lightning Precedent Solution | Applied Ethereum Access Layer Fix |
| :--- | :--- | :--- | :--- |
| **Silent Quota Drain** | LLM agents repeatedly call small payment tools until wallet balance is exhausted. | NWC-13 `get_budget` & rolling reset windows (`daily`, `weekly`, `monthly`). | Module 11 **Rolling 24-Hour Spend Ledger** that tracks cumulative spend across all prompts. |
| **Change Hijacking** | Malicious coordinator redirects unspent inputs to attacker address. | BDK `decide_change` & Krux on-device descriptor derivation path matching. | Pre-execution balance difference simulation (`eth_call`) asserting exact user balance deltas. |
| **Blind EIP-712 Signing** | Wallet UI displays truncated or opaque JSON data for Permit2 / Swap approvals. | Krux & Cypherock OLED screen decoding of all transaction inputs and outputs. | Full ABI decoding of EIP-712 domains, spenders, tokens, and allowances in the HITL modal. |
| **Verb Borrowing / Task Smuggling** | Document injection borrows verbs from user prompt to execute unauthorized secondary tasks. | Caravan read-only descriptor inspection (`Explain`) strictly isolated from PSBT signing. | Module 7 **Authority Ceiling** ($\text{Explain} < \text{Prepare} < \text{Sign}$) and **Intent Cardinality Bounds**. |
| **Balance Exfiltration** | Prompt injection commands agent to make $K$ web search queries where $K = \text{balance}$. | Krux air-gapped isolation preventing arbitrary outbound network connections. | Module 9 **Data-Flow Capability Rules**: hard ban on directed DAG edges from `WalletRead` to `WebSearch`. |

### 6.2 Key Architectural Recommendations for the Implementation Team

1. **Adopt NWC-13's Parameterless Budget Querying:**  
   Implement a dedicated `get_budget` tool in the agent runtime. The LLM agent should never need to call `get_balance` (which leaks total portfolio wealth to the model provider); it should only query its local remaining spending allowance.
2. **Enforce Hard Authority Ceilings in Module 7:**  
   Never permit the DAG builder or Executor to upgrade an `Explain` or `Prepare` action into a `Sign` action. If a prompt does not contain explicit, user-typed transfer verbs, the pipeline must terminate at `Prepare` and display an unsigned simulation.
3. **Mandate Zero-Allowance Defaults:**  
   Never approve unlimited ERC-20 allowances (`2^256 - 1`). All ERC-20 and Permit2 approvals must be single-use, exact-amount allowances matching the specific task requirement, with automatic expiration timestamps ($\le 30\text{ minutes}$).
4. **Implement Cryptographic Intent Snapshots:**  
   Before dispatching any transaction to the browser extension via WebSocket, snapshot the normalized parameters in the SQLite Intent Store. Upon receiving the `txHash`, query Anvil/RPC immediately and assert complete cryptographic identity before marking the task complete.

---
*Report compiled autonomously by Subagent 2. Verified against primary open-source repositories: `nostr-protocol/nips`, `getAlby/hub`, `bitcoindevkit/bdk`, `caravanmultisig/caravan`, `selfcustody/krux`, `Cypherock/x1_wallet_firmware`, and Summer of Bitcoin research archives (2022–2026).*
