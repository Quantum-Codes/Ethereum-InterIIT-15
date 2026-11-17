# Technical Deep Dive: Information-Flow & Privacy Boundary of Ethereum Wallets and AI Agents
## "What Information Leaves Your Wallet / AI Agent vs. What Stays Local"
### An Exhaustive Hop-by-Hop Byte-Level Egress Analysis, Attack Surface Survey, and Architectural Defense Blueprint

---

## Executive Summary

The convergence of Large Language Models (LLMs) and non-custodial Web3 wallets introduces an unprecedented privacy and security attack surface. In a naive "AI Wallet Assistant," user intent flows from an unstructured natural-language prompt through cloud LLM inference endpoints, centralized JSON-RPC infrastructure (Infura, Alchemy, dRPC), off-chain DEX routing APIs (Uniswap Routing API, 1inch, 0x), browser wallet extension background daemons (MetaMask, Rabby), and ultimately into the public Ethereum mempool.

Every step along this execution pipeline leaks critical pieces of identity and transaction metadata. Crucially, privacy leakage does **not** begin when a transaction is broadcast to the peer-to-peer mempool via `eth_sendRawTransaction`. Rather, **deanonymization and intent frontrunning occur hops earlier**:
1. **At the LLM prompt layer**, raw entity names, account labels, and portfolio conditions are exfiltrated to centralized model providers. Even under zero-knowledge payment schemes ("zk-API"), statistical side channels—including token count distributions, Time-to-First-Token (TTFT), speculative decoding acceptance rates, and TLS client fingerprints (JA3/JA4)—deanonymize users across sessions.
2. **At the pre-flight simulation layer**, unapproved draft transactions executed via `eth_estimateGas` and `eth_call` leak a user's unapproved intent, counterparties, slippage bounds, and token amounts to RPC node operators and co-located MEV searchers—linking the user's physical IP address to both sender and recipient addresses **before the user even clicks "Approve" in their wallet**.
3. **At the verification layer**, light clients like a16z's Helios verify *consensus and execution state root integrity* via sync committees, but **fail to provide query privacy**: `eth_getProof` explicitly exposes the exact account addresses and storage slots being queried to the untrusted execution node over cleartext IP.
4. **At the browser wallet extension layer**, background scripts in MetaMask and Rabby fire telemetry, token price requests, ENS reverse-resolution queries, and threat intelligence scans (Blockaid, DeBank backend, OpenSea APIs), associating the active `window.ethereum` dApp origin and connected accounts with commercial tracking databases.
5. **At the DeFi routing layer**, off-chain quote APIs log taker addresses, IP addresses, trade sizes, and timestamps, creating a direct vector for RFQ solver frontrunning and sandwiching.

This report establishes the first rigorous, byte-level taxonomy of information leakage across the entire AI-to-Ethereum pipeline. It analyzes the five operational hops of execution, decomposes the calldata of standard Web3 interactions (ETH transfers, ERC-20 operations, Uniswap V3 multicalls, and EIP-712 Permit2 signatures), evaluates light-client privacy limits, and delivers a publication-ready **"What Stays Local vs. What Leaves the System"** master matrix mapped directly to our 12-module AI Access Layer architecture.

---

## 1. Hop-by-Hop Byte-Level Egress Analysis

```
+--------------------------------------------------------------------------------------------------------------------+
|                                     THE 5-HOP DATA EGRESS PIPELINE                                                  |
+--------------------------------------------------------------------------------------------------------------------+
|                                                                                                                    |
|   +-------------------+                                                                                            |
|   |   USER PROMPT     | "Swap 100 USDC for ETH with 0.5% slippage and send to Alice"                               |
|   +---------+---------+                                                                                            |
|             |                                                                                                      |
|   [ HOP 1 ] v  LOCAL HARNESS -> HOSTED LLM API / zk-API                                                            |
|             |  Leaks: Prompts, System Prompts, Tool Schemas, Tokens, Amounts, IP, JA3/JA4, TTFT, Cache Timing        |
|             +-----------------------------------------------------------------------------------------+            |
|                                                                                                       |            |
|   [ HOP 2 ] v  LOCAL HARNESS / WALLET -> JSON-RPC PROVIDERS (Infura / Alchemy / dRPC / Helios)       |            |
|             |  Leaks: eth_estimateGas (Draft TX!), eth_call, eth_getProof (Helios), IP-to-Address Triangulation   |
|             +-----------------------------------------------------------------------------------------+            |
|                                                                                                       |            |
|   [ HOP 3 ] v  LOCAL HARNESS -> DEX QUOTING & ROUTING APIs (Uniswap Routing API, 0x, 1inch)           |            |
|             |  Leaks: Taker Address, Swap Volume, Pair, Max Slippage, IP Address, Solver MEV Leakage               |
|             +-----------------------------------------------------------------------------------------+            |
|                                                                                                       |            |
|   [ HOP 4 ] v  BROWSER WALLET EXTENSION BACKGROUND SCANNERS (MetaMask / Rabby / Blockaid / DeBank)     |            |
|             |  Leaks: Token Balance Polls, Blockaid Sim API, CoinGecko Prices, ENS Avatars, Sentry/Segment Logs    |
|             +-----------------------------------------------------------------------------------------+            |
|                                                                                                       |            |
|   [ HOP 5 ] v  P2P PUBLIC MEMPOOL & ON-CHAIN CALLDATA (Validators, MEV Searchers, Block Explorers)         |            |
|             |  Leaks: Public Calldata, Signatures (v, r, s), Gas Bidding, Nonce, Balance Diffs, Permanent Storage  |
|             +------------------------------------------------------------------------------------------------------+
```

---

### Hop 1: Local Harness $\rightarrow$ Hosted LLM API / zk-API

When an AI wallet interface delegates natural language parsing or tool selection to an external LLM (e.g., Anthropic Claude, OpenAI GPT-4o, or a hosted open-weights endpoint like Together/Groq), the transmission constitutes the first boundary crossing.

```
+---------------------------------------------------------------------------------------+
| HTTP/2 POST /v1/chat/completions (TLS 1.3 / TCP)                                      |
| Host: api.openai.com | anthropic.ai | hosted-zk-api.net                               |
+---------------------------------------------------------------------------------------+
| HEADERS:                                                                              |
|   Authorization: Bearer sk-... [or ZK-Proof Nullifier Header: X-ZK-Credit: 0x7f...]   |
|   User-Agent: python-requests/2.31.0 [Fingerprinted via JA3/JA4 TLS handshake]        |
|   Content-Type: application/json                                                      |
+---------------------------------------------------------------------------------------+
| BODY (JSON Payload):                                                                  |
| {                                                                                     |
|   "model": "gpt-4o",                                                                  |
|   "messages": [                                                                       |
|     {"role": "system", "content": "You are a Web3 wallet assistant... [FULL SCHEMA]"},|
|     {"role": "user", "content": "Send 2.5 ETH to vitalik.eth if my USDC balance > 500"}|
|   ],                                                                                  |
|   "tools": [                                                                          |
|     {"name": "transfer_eth", "parameters": {"to": "string", "amount": "number"}},     |
|     {"name": "get_balance", "parameters": {"token": "string", "address": "string"}}   |
|   ],                                                                                  |
|   "temperature": 0.0                                                                  |
| }                                                                                     |
+---------------------------------------------------------------------------------------+
```

#### Exact Byte-Level Fields Sent
* **Application Layer:**
  * **System Prompt:** Full execution harness context, internal instructions, role definitions, and security policies (often revealing developer guardrails and proprietary heuristics).
  * **Tool Schemas:** Strict JSON-Schema descriptions of all available tools (`transfer_eth`, `approve_erc20`, `swap_uniswap_v3`, `permit2_sign`), exposing exact internal capabilities.
  * **Raw User Prompt:** Unsanitized natural language strings containing entity names ("Alice", "Bob"), token tickers ("ETH", "USDC", "PEPE"), exact numerical amounts ("2.5", "100.00"), conditions ("if my balance is over 10k"), and relationship context.
  * **Conversation History:** Multi-turn session logs that incrementally build a behavioral and financial profile of the user.
* **Network & Transport Layer:**
  * **Source IP Address:** Physical geographical location, ISP, and organizational network ownership.
  * **TLS Handshake Fingerprint (JA3 / JA4):** The client runtime's exact combination of cipher suites, TLS extensions, elliptic curves (`secp256r1`, `x25519`), and signature algorithms. A Python `httpx` client produces an instantly distinguishable fingerprint compared to a Node.js `undici` or Chrome browser handshake.
  * **Packet Sizing & Framing:** Frame headers in HTTP/2 multiplexing revealing message boundaries.

#### The Fallacy of "zk-API" Anonymity: How Metadata Re-Links Anonymous Requests
Several Web3 AI proposals advocate using "zk-APIs"—anonymous inference gateways where users pay using zero-knowledge proofs (e.g., Semaphore nullifiers, ZK-credits, or blind signatures via Chaumian e-cash / Cashu tokens) without API keys or credit cards. 

While cryptographic unlinkability prevents the billing database from binding queries to a credit card identity, **the server-side inference runtime and transport layer completely destroy anonymity through side channels**:

```
+---------------------------------------------------------------------------------------+
|                     SIDE-CHANNEL DEANONYMIZATION UNDER A zk-API                       |
+---------------------------------------------------------------------------------------+
|  1. Time-to-First-Token (TTFT):                                                       |
|     TTFT = f(Prefill Token Length, Prompt Architecture, KV Cache Residency)          |
|     -> Discloses prompt size and shared prompt templates across sessions.             |
|                                                                                       |
|  2. Prefix Caching Side-Channel (vLLM / RadixAttention):                              |
|     - Request A (Anonymous): Contains 1,200 token System Prompt X                     |
|     - Server caches KV tensors for System Prompt X                                    |
|     - Request B (Different IP / Tor): Hits server within 30 seconds                   |
|     - TTFT drops from 280ms to 18ms!                                                  |
|     -> Proves conclusively that Request B belongs to the exact same client harness.   |
|                                                                                       |
|  3. Speculative Decoding Acceptance Fingerprinting:                                   |
|     - Target LLM paired with small draft model (e.g., Llama-3-70B + Llama-3-8B).      |
|     - Draft acceptance rate alpha varies heavily by vocabulary, domain, and syntax.   |
|     -> User-specific prompt syntax creates an unmistakable acceptance-rate signature. |
|                                                                                       |
|  4. Token Count Profiling & Timing Clustering:                                        |
|     - Input/output token distributions (e.g., prompt=347 tokens, output=82 tokens).   |
|     - Statistical clustering over N requests binds multiple pseudo-anonymous sessions|
|       into a single persistent threat profile.                                        |
|                                                                                       |
|  5. Deposit-to-Usage Timing Correlation:                                              |
|     - On-chain ZK-credit minting transaction recorded on Ethereum block B.            |
|     - Inference request arrives at zk-API gate B + 14 seconds.                        |
|     -> Temporal correlation shatters the anonymity set of newly minted nullifiers.    |
+---------------------------------------------------------------------------------------+
```

---

### Hop 2: Local Harness / Wallet $\rightarrow$ JSON-RPC Providers (Infura / Alchemy / dRPC / Helios)

Before any transaction is signed, an Ethereum client must interact with the blockchain state. This interaction is mediated by JSON-RPC over HTTP POST or WebSockets.

#### Exact Payloads Sent BEFORE Signing (Draft Intent Leakage)
A wallet or automated harness typically executes a cascade of pre-flight read queries:

```json
// 1. Chain & Block Verification
{"jsonrpc":"2.0","id":1,"method":"eth_chainId","params":[]}
{"jsonrpc":"2.0","id":2,"method":"eth_blockNumber","params":[]}

// 2. State & Balance Queries (Leaks sender address and queried token contracts)
{"jsonrpc":"2.0","id":3,"method":"eth_getBalance","params":["0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045", "latest"]}
{"jsonrpc":"2.0","id":4,"method":"eth_call","params":[{"to":"0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48","data":"0x70a08231000000000000000000000000d8da6bf26964af9d7eed9e03e53415d37aa96045"}, "latest"]}

// 3. ENS Reverse & Forward Resolution (Leaks personal identity & human handles)
// eth_call to ENS Universal Resolver for reverse lookup of IP-linked address
{"jsonrpc":"2.0","id":5,"method":"eth_call","params":[{"to":"0x8cab227b3be613c6823224734772b8c529997ab","data":"0x55ea6c47..."}, "latest"]}

// 4. Gas Fee History Estimation
{"jsonrpc":"2.0","id":6,"method":"eth_feeHistory","params":["0x5", "latest", [25.0, 50.0, 75.0]]}

// 5. CRITICAL INTENT LEAK: eth_estimateGas (Draft Execution Simulation)
{"jsonrpc":"2.0","id":7,"method":"eth_estimateGas","params":[{
  "from": "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045",
  "to": "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48",
  "value": "0x0",
  "data": "0xa9059cbb00000000000000000000000028c6c06298d514db089934071355e5743bf21d600000000000000000000000000000000000000000000000000000000005f5e100"
}]}
```

#### Payload Sent AT Signing (Final Broadcast)
```json
// Broadcast of signed raw RLP transaction payload
{"jsonrpc":"2.0","id":8,"method":"eth_sendRawTransaction","params":["0x02f874018203ca8459682f008504a817c80082520894a0b86991c6218b36c1d19d4a2e9eb0ce3606eb488084a9059cbb...c080a0..."]}
```

#### The `eth_estimateGas` and `eth_call` Trap: Pre-Approval Draft Transaction Surveillance
The most pernicious privacy vulnerability in standard Web3 wallets is that **`eth_estimateGas` occurs BEFORE the user clicks "Approve" or signs anything**.

```
+-----------------------------------------------------------------------------------------------+
|                        THE "DRAFT TRANSACTION" RPC SURVEILLANCE TRAP                           |
+-----------------------------------------------------------------------------------------------+
|                                                                                               |
|   User types prompt: "Send 100 USDC to Binance (0x28c6...)"                                   |
|   Local Harness builds transaction payload.                                                   |
|                                                                                               |
|   WALLET CLIENT AUTOMATICALLY FIRES:                                                          |
|   POST https://mainnet.infura.io/v3/<API_KEY>                                                 |
|   Method: eth_estimateGas                                                                     |
|   Payload: { from: "0xd8dA...", to: "USDC_CONTRACT", data: transfer("0x28c6...", 100e6) }    |
|                                                                                               |
|   WHAT THE RPC OPERATOR & CO-LOCATED SNIFFERS LEARN INSTANTLY:                                |
|   1. IP Address: 198.51.100.42 (Linked directly to residential ISP / physical geolocation).  |
|   2. Sender Account: 0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045.                              |
|   3. Intended Counterparty: 0x28C6c06298d514Db089934071355E5743bf21d60 (Binance Hot Wallet).   |
|   4. Exact Financial Asset & Quantum: 100.00 USDC ($100.00).                                 |
|   5. Exact Wall-Clock Timestamp: 2026-11-11T12:54:23.104Z.                                   |
|                                                                                               |
|   CRITICAL TAKEAWAYS:                                                                         |
|   - Even if the user CANCELS the wallet popup, this data is ALREADY permanently logged!       |
|   - If the user is preparing an arbitrage or liquidation trade, MEV searchers co-located      |
|     with the RPC provider can front-run the trade before the signature is even generated!    |
|   - Triangulation: The node provider associates 0xd8dA... with 0x28C6... and the user's IP,   |
|     destroying pseudo-anonymity across all three dimensions.                                  |
+-----------------------------------------------------------------------------------------------+
```

#### Light Client Privacy Analysis: Helios (Consensus Verification vs. RPC Storage Slot Leakage)
A common misconception in the Web3 developer community is that deploying a light client—specifically **Helios** (developed by a16z crypto in Rust)—eliminates reliance on centralized providers and provides client privacy.

**What Helios Solves (State Root Integrity):**
* Helios tracks the Ethereum Consensus Layer (Beacon Chain) by verifying BLS signatures from the 512-validator **Sync Committee**.
* It validates header transitions and cryptographically verifies the current Ethereum **Execution State Root** ($R_{\text{state}}$).
* When fetching state, it issues `eth_getProof` to an execution node and verifies the returned Merkle-Patricia Trie (MPT) inclusion proofs against $R_{\text{state}}$. The execution node cannot return forged balances or altered contract storage; if it tampers with a single byte, the cryptographic verification fails.

**What Helios Still Leaks to the Untrusted Execution RPC:**
While Helios guarantees *integrity* (trustless verification), it offers **zero read privacy**. To verify an account balance or contract slot, Helios must transmit an explicit `eth_getProof` JSON-RPC call over the network:

```json
{
  "jsonrpc": "2.0",
  "id": 1,
  "method": "eth_getProof",
  "params": [
    "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48", // Target Contract: USDC
    [
      // Specific Storage Slot: keccak256(abi.encode(userAddress, 9)) -> USDC Balance Slot
      "0x685e1b0c9f1b95f87b8f95c1c87e8e50b7b6e921d72cfbe85e94b79148d88e0f"
    ],
    "latest"
  ]
}
```

```
+---------------------------------------------------------------------------------------+
|                    HELIOS LIGHT CLIENT: INTEGRITY VS PRIVACY LEAK                     |
+---------------------------------------------------------------------------------------+
|  CRYPTOGRAPHIC INTEGRITY (GUARANTEED)  |       PRIVACY LEAKAGE (EXPOSED TO RPC)       |
|----------------------------------------+----------------------------------------------|
|  - Validates Sync Committee BLS sigs.  |  - Execution RPC learns Client IP Address.   |
|  - Trustlessly confirms State Root.    |  - Exposes exact Target Contract Address.    |
|  - Cryptographically verifies MPT      |  - Exposes exact Storage Slot Indices.       |
|    Merkle proofs for account & slots.  |  - Reveals query timing and asset interest.  |
|  - Untrusted RPC CANNOT LIE.           |  - Untrusted RPC OBSERVES EVERYTHING.        |
+---------------------------------------------------------------------------------------+
```

Because storage slots in Solidity contracts follow deterministic layouts (e.g., mapping keys derived via `keccak256(abi.encode(owner, slot_index))`), the execution RPC immediately identifies the exact account address being inspected by reversing the lookup or matching rainbow tables.

---

### Hop 3: DEX Quote / Routing APIs vs. On-Chain `QuoterV2`

When executing a swap (e.g., USDC $\rightarrow$ ETH), the system must compute optimal routing, intermediate pool hops, gas consumption, and minimum output amounts (`amountOutMinimum`).

```
+---------------------------------------------------------------------------------------+
|               OFF-CHAIN ROUTING API (Uniswap Labs / 1inch / 0x API)                   |
+---------------------------------------------------------------------------------------+
|  HTTP GET /v1/quote?protocols=v2,v3,v4&tokenIn=0xA0b8...&tokenOut=0xC02a...           |
|            &amount=100000000&recipient=0xd8dA6BF26...&slippageTolerance=0.5          |
|  Host: api.uniswap.org                                                                |
|                                                                                       |
|  EXACT FIELDS EXPOSED TO API OPERATOR:                                                |
|  1. Taker Address (recipient / signer): 0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045   |
|  2. Token In Address (Selling): 0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48 (USDC)    |
|  3. Token Out Address (Buying): 0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2 (WETH)    |
|  4. Exact Trade Volume: 100,000,000 units (100 USDC)                                 |
|  5. User Slippage Tolerance: 0.5% (Max acceptable price impact)                       |
|  6. Network Metadata: IP address, Browser User-Agent, Referer, Geographic Locale      |
|                                                                                       |
|  RISKS: Centralized profiling, IP-wallet clustering, commercial order-flow harvesting,|
|         and potential frontrunning / quote shading by private market makers (PMMs).   |
+---------------------------------------------------------------------------------------+
                                          VS.
+---------------------------------------------------------------------------------------+
|                 ON-CHAIN QUOTING VIA QuoterV2 (Local eth_call)                        |
+---------------------------------------------------------------------------------------+
|  JSON-RPC POST / Method: eth_call                                                     |
|  Target: QuoterV2 (0x61fFE014bA17989E743c5F6cB21bF96975f7B21e)                       |
|  Calldata: quoteExactInputSingle((tokenIn, tokenOut, amountIn, fee, sqrtPriceLimitX96))|
|                                                                                       |
|  MECHANICS:                                                                           |
|  - QuoterV2 is NOT a view function under the hood! It executes the swap pool logic,    |
|    modifies transient state, computes output amounts, and DELIBERATELY REVERTS with   |
|    the calculated values packed in the revert data: abi.encode(amountOut, sqrtPrice...) |
|  - Wrapped in eth_call, the EVM node executes the simulation in scratch memory and   |
|    returns the decoded revert payload without committing anything to state or mempool.|
|                                                                                       |
|  PRIVACY ADVANTAGE:                                                                   |
|  - NO Taker Address is passed (QuoterV2 does not take a recipient parameter).         |
|  - NO Slippage Tolerance is revealed (computed strictly inside the client harness).   |
|  - If routed to a local Anvil node or private RPC, ZERO metadata leaves the machine.  |
+---------------------------------------------------------------------------------------+
```

---

### Hop 4: Browser Wallet Extension Built-in Telemetry & Security Scanners

When an AI agent triggers `window.ethereum.request({ method: 'eth_sendTransaction', params: [...] })`, browser extensions like **MetaMask** and **Rabby** do not merely open a modal dialog. They orchestrate an extensive background network sequence:

```
+---------------------------------------------------------------------------------------+
|                 BROWSER WALLET EXTENSION BACKGROUND EGRESS MAP                        |
+---------------------------------------------------------------------------------------+
|                                                                                       |
|                           [ window.ethereum.request ]                                 |
|                                        |                                              |
|            +---------------------------+---------------------------+                  |
|            |                           |                           |                  |
|            v                           v                           v                  |
|   [ Infura / Node Sync ]      [ Security Scanners ]       [ Asset & Telemetry Feeds ] |
|   - eth_getBalance            - Blockaid Simulation API   - Token Price APIs          |
|   - eth_call (token balances)   (PPOM local vs Cloud)       (CoinGecko / CryptoComp)  |
|   - eth_feeHistory            - DeBank Security API       - ENS Avatar & IPFS Feeds   |
|   - eth_estimateGas             (Rabby backend checks)    - Segment / Mixpanel        |
|                               - Phishing Blocklist Pull     (MetaMask Metrics)        |
|                               - OpenSea Malicious Flag    - Sentry Crash Telemetry    |
|                                                                                       |
+---------------------------------------------------------------------------------------+
```

#### Detailed Breakdown of Extension Background Calls

1. **MetaMask & Blockaid (PPOM vs. Cloud Scanners):**
   * *Traditional Cloud Scanning:* Early security plugins send the full proposed transaction payload, contract addresses, and client IP to third-party APIs (e.g., WalletGuard, Blowfish) to simulate balance changes and detect drainers.
   * *MetaMask Privacy-Preserving Offline Module (PPOM):* MetaMask integrated Blockaid using an offline module that downloads compressed threat-intelligence rule sets and executes simulations locally against the user's configured RPC. However, if "Basic Functionality" cloud telemetry remains enabled, transaction hashes and error codes may still be dispatched to Consensys endpoints.
2. **Rabby Wallet & DeBank Backend Synchronization:**
   * Rabby is tightly integrated with the **DeBank Web3 API**. Upon connection or account switching, Rabby's background service worker polls DeBank's centralized indexer (`https://api.debank.com/v1/user/total_balance`, `/token/list`, `/history/list`) to populate balances across 40+ chains simultaneously.
   * *Privacy Cost:* DeBank logs the user's complete portfolio composition, full address list, IP address, and active browser tab origin.
3. **Asset Pricing & Avatar Metadata Calls:**
   * When displaying a transaction confirmation, the wallet resolves the fiat value of tokens by querying CoinGecko or CryptoCompare (`GET /api/v3/simple/price?ids=ethereum,usd-coin`).
   * If the counterparty has an ENS domain, the extension queries the ENS metadata service, often triggering an external HTTP `GET` request to an IPFS gateway or centralized web server to load the counterparty's avatar image, leaking the user's IP to the counterparty's custom image host.
4. **Product Analytics and Telemetry:**
   * Extensions often bundle telemetry SDKs (e.g., Segment, Mixpanel, Sentry) that capture lifecycle events (`tx_opened`, `gas_adjusted`, `tx_approved`, `tx_cancelled`). While Consensys and Rabby maintain policies against selling data, these analytics payloads contain persistent installation UUIDs, OS versions, and screen resolutions.

---

### Hop 5: Public Mempool & On-Chain Calldata

Once signed with the user's private key ($secp256k1$), the transaction is broadcast to the public mempool (`eth_sendRawTransaction`). At this juncture, **all data becomes immutable, public, and permanently indexed**.

#### Exact Public Fields Across Core Web3 Operations

##### 1. Native ETH Transfer (EIP-1559 Type-2 Transaction)
```
RLP Envelope: 0x02 || rlp([chain_id, nonce, max_priority_fee_per_gas, max_fee_per_gas, gas_limit, destination, amount, data, access_list, v, r, s])
```
* `chainId`: `0x01` (Ethereum Mainnet)
* `nonce`: `0x42` (66th transaction from this EOA; correlates wallet age and transaction volume)
* `maxPriorityFeePerGas`: `0x3b9aca00` (1.0 Gwei validator tip)
* `maxFeePerGas`: `0x04a817c800` (20.0 Gwei maximum base + tip fee)
* `gasLimit`: `0x5208` (Exactly 21,000 gas units for standard transfer)
* `to`: `0x28C6c06298d514Db089934071355E5743bf21d60` (Recipient EOA)
* `value`: `0x22b1c8c1227a0000` (Exactly 2.5 ETH in wei)
* `data`: `0x` (Empty calldata)
* `v, r, s`: ECDSA signature components from which the sender address (`0xd8dA...`) is publicly recovered via `ecrecover`.

##### 2. ERC-20 `transfer(address to, uint256 amount)`
* `to`: `0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48` (USDC Contract Address)
* `value`: `0x0` (0 ETH)
* `data`: Exactly 68 bytes of ABI-encoded calldata:
  ```
  0xa9059cbb                                                         // 4-byte Selector: bytes4(keccak256("transfer(address,uint256)"))
  00000000000000000000000028c6c06298d514db089934071355e5743bf21d60 // Arg 1: Recipient address (32-byte zero-padded)
  0000000000000000000000000000000000000000000000000000000005f5e100 // Arg 2: Amount: 100,000,000 (100 USDC, 6 decimals)
  ```

##### 3. ERC-20 `approve(address spender, uint256 amount)`
* `to`: `0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48` (USDC Contract Address)
* `data`: Exactly 68 bytes of ABI-encoded calldata:
  ```
  0x095ea7b3                                                         // 4-byte Selector: bytes4(keccak256("approve(address,uint256)"))
  00000000000000000000000087870bca3f3fd6335c3f4ce8392d69350b4fa4e2 // Arg 1: Spender: Aave v3 Pool (32-byte zero-padded)
  0000000000000000000000000000000000000000000000000000000005f5e100 // Arg 2: Amount: 100 USDC (Capped approval)
  ```

##### 4. Uniswap V3 `multicall(bytes[] data)` with `exactInputSingle` & `unwrapWETH9`
When swapping an ERC-20 token for native ETH on Uniswap V3, the router executes two atomic calls bundled inside a `multicall`:
* `to`: `0x68b3465833fb72A70ecDF485E0e4C7bD8665Fc45` (Uniswap SwapRouter02)
* `data`:
  ```
  0x5ae401dc                                                         // Selector: multicall(uint256,bytes[])
  0000000000000000000000000000000000000000000000000000000067320f90 // Param: deadline timestamp
  0000000000000000000000000000000000000000000000000000000000000040 // Offset to bytes[] array
  0000000000000000000000000000000000000000000000000000000000000002 // Array length: 2 sub-calls
  // Sub-call 1: exactInputSingle(...)
  0000000000000000000000000000000000000000000000000000000000000040 // Offset to sub-call 1
  // Sub-call 2: unwrapWETH9(...)
  0000000000000000000000000000000000000000000000000000000000000180 // Offset to sub-call 2
  
  // Encoded exactInputSingle Struct:
  // tokenIn:  0xA0b8... (USDC)
  // tokenOut: 0xC02a... (WETH)
  // fee:      500 (0.05% pool tier)
  // recipient: 0x0000000000000000000000000000000000000002 (Flag: Address(this) / Router holds WETH)
  // amountIn: 100,000,000 (100 USDC)
  // amountOutMinimum: 0x002f... (Slippage floor, e.g. 0.038 WETH)
  // sqrtPriceLimitX96: 0
  
  // Encoded unwrapWETH9 Parameters:
  // amountMinimum: 0x002f... (Minimum ETH to unwrap)
  // recipient: 0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045 (User EOA receives native ETH)
  ```

#### The Lifecycle of EIP-712 Permit2 Signatures: Off-Chain Privacy vs. On-Chain Calldata Publication
One of the most nuanced aspects of modern DeFi is the distinction between off-chain EIP-712 typed signatures and on-chain state:

```
+-----------------------------------------------------------------------------------------------+
|                       LIFECYCLE OF AN EIP-712 PERMIT2 SIGNATURE                               |
+-----------------------------------------------------------------------------------------------+
|                                                                                               |
|   PHASE 1: OFF-CHAIN CREATION (100% PRIVATE)                                                  |
|   - Wallet calls eth_signTypedData_v4.                                                        |
|   - User signs structured data: { token: USDC, spender: UniversalRouter, amount: 20e6, ... }  |
|   - Zero gas consumed.                                                                        |
|   - ZERO network packets hit Ethereum nodes or the mempool.                                   |
|   - Stored purely in local browser memory or forwarded to private relayer.                    |
|   - MEV Searchers have NO VISIBILITY into this permit.                                        |
|                                                                                               |
|   PHASE 2: ON-CHAIN SUBMISSION (100% PUBLIC CALLDATA)                                         |
|   - Router executes execute(commands, inputs).                                                |
|   - Universal Router Command 0x0a (PERMIT2_PERMIT) bundles the signature into calldata:       |
|     inputs[0] = abi.encode(PermitSingle{details, spender, nonce, deadline}, signature_bytes)  |
|   - The instant this transaction enters the mempool:                                          |
|     1. The signature (v, r, s) becomes permanently visible.                                   |
|     2. Spender, amount cap, and deadline are broadcast to all mempool listeners.              |
|     3. Anyone can observe that the user authorized the router to pull up to 20 USDC.          |
+-----------------------------------------------------------------------------------------------+
```

---

## 2. "What Stays Local vs. What Leaves the System" Master Matrix

The following publication-grade matrix details the data boundary across all 12 modules of our AI Access Layer pipeline, identifying exact data fields, destinations, cryptographic guarantees, leakage vectors, and concrete mitigations.

| Module | What Data Remains Strictly Local | What Leaves the System (Egress) | Destination Endpoint | Cryptographic / Architectural Guarantee | Residual Leakage Vector | Concrete Production Mitigation |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **M1: Prompt & Doc Ingestion** | Raw clipboard buffer, unpasted document text, OS environment variables. | Selected user input text & attached document payload. | Internal Process Boundary (M1 $\rightarrow$ M2 via local memory pipe). | Strict XML tagging (`<user_prompt>`, `<context_doc>`) isolates input context. | Prompt injection embedded in documents attempting jailbreak. | Random 128-bit boundary delimiters (`<doc_a8f92b>`); escape all tag-like syntax. |
| **M2: Seed & Key Stripping** | Private keys (64-hex), 12/24-word BIP-39 mnemonic seeds, RPC API keys. | Redacted text stream with scrubbed placeholders (`[REDACTED_SEED]`). | Internal Process Boundary (M2 $\rightarrow$ M3). | Deterministic entropy analysis + BIP-39 English wordlist matching regex. | Obfuscated seeds (e.g., base64-encoded, spaced, or leetspeak keys). | Multi-pass decoding (base64, hex, rot13) before entropy calculation. |
| **M3: Deterministic Pseudonymizer** | **Symbol Table / Dict**: Mapping of `name_1` $\rightarrow$ "Alice", `wallet_1` $\rightarrow$ `0xd8dA...`, `amount_1` $\rightarrow$ "100". | Pseudonymized prompt: `"Send amount_1 token_1 to name_1"`. | LLM Inference API (Remote or Local). | High-entropy token substitution. Zero raw Ethereum addresses leave the machine. | Syntactic context leaking asset identity (e.g., "decimals: 18"). | Replace token symbols with `token_1`, `token_2` and mask decimal precision in prompts. |
| **M4: Constrained LLM Inference** | Tool execution logic, Python harness source code, OS process credentials. | Structured JSON schema query + pseudonymized prompt. | Hosted LLM API (Anthropic/OpenAI) or Local LLM. | Outlines / Guidance JSON grammar enforcement guarantees strict schema compliance. | Side channels: TTFT, token counts, TLS fingerprint (JA3/JA4), packet timing. | Quantized token padding (bucket prompts to 256/512/1024 tokens); route via Tor/SOCKS5. |
| **M5: Placeholder Validator** | Internal entity registry, user contact book, historical lookup tables. | None (100% Local Validation Gate). | Local Execution Boundary. | Deterministic membership proof: $\forall p \in \text{Plan}, p \in \text{Symbol Table}$. | Stale placeholder lookup if user updates address book mid-session. | Atomic session-locked Symbol Table with cryptographic checksum. |
| **M6: Tool & Action Policy Enforcer** | Master YAML policy rules, admin authorization PIN, policy hashes. | None (100% Local Authorization Gate). | Local Execution Boundary. | Deterministic function selector allowlist & spending cap ceiling verification. | Model attempting unauthorized tool calling (blocked deterministically). | Read-only filesystem permissions on `policy.yaml`; changes require OS PIN re-auth. |
| **M7: Task Graph Generator & DAG Validator** | Graph adjacency list, Kahn's algorithm cycle detection state. | None (100% Local Execution Planning). | Local Execution Boundary. | Formal DAG acyclicity guarantee via Kahn's algorithm; sequential sign queue enforcement. | Race conditions in concurrent async signing popups (mitigated). | Strict serialization: only one sign-class node allowed in flight at any time. |
| **M8: Calldata Decoder & Intent Comparator** | Pre-sign intent parameters, user authorization constraints. | Encoded calldata sent to local Anvil node for fork simulation. | Local Anvil Sandbox (`http://127.0.0.1:8545`). | Pure offline ABI decoding (`abi-decoder` / `ethers.Interface`). No external RPC calls. | Discrepancy between Anvil state and live chain if fork block is stale. | Pin fork block to latest validated header; verify state root via Helios. |
| **M9: HITL Authorization Boundary** | User Master PIN, cleartext verification dialogue, rejection states. | None (100% Local User Interface). | Local Desktop Webview (IPC Loopback). | Cryptographic hash binding: `H(Payload)` displayed in HITL must match signed calldata. | Blind approval fatigue or UI spoofing via malicious local processes. | Isolated Native OS Window; display full decoded calldata with provenance tags. |
| **M10: Local WebSocket Bridge** | Bridge authentication secret, local port configurations. | Frame payloads between Python harness and browser extension. | Local Loopback (`ws://127.0.0.1:port`). | Origin header enforcement (`chrome-extension://...`), HMAC session authentication. | Cross-Site WebSocket Hijacking (CSWSH) from malicious browser tabs. | Reject all origins except extension ID; bind strictly to `127.0.0.1` (no `0.0.0.0`). |
| **M11: Browser Wallet Connector** | User's Private Key (held strictly inside the browser extension / hardware wallet). | Signed raw transaction payload (`eth_sendRawTransaction`). | Public Ethereum Node / Private MEV RPC Relay. | Keys NEVER leave the extension/hardware enclave. Cryptographic ECDSA signing. | Extension background telemetry (DeBank, CoinGecko, Blockaid cloud scans). | Route RPC traffic through Flashbots Protect / MEV-Share via local proxy. |
| **M12: Audit Logger & Redacted Egress Ledger** | Master audit log encryption key, unredacted internal debug traces. | Encrypted, redacted audit log bundle (if exported by user). | Local Storage (`~/.ai-wallet/audit.log`). | SHA-256 tamper-evident hash chain linking all execution states and approvals. | Disk forensics if host OS is compromised. | Encrypt log entries with user PIN-derived key (AES-256-GCM + Argon2id). |

---

## 3. Deep Dives into Security Blog & Twitter/X Explainer Case Studies

### Case 1: The Consensys / Infura IP Logging Debacle & Community Response
In November 2022, Consensys updated its privacy policy, publicly disclosing that when MetaMask users connect to Infura (the default RPC), Infura collects both the **IP address** and the **wallet address** whenever a transaction is submitted.

```
+-----------------------------------------------------------------------------------------------+
|                      THE CONSENSYS / INFURA IP LOGGING CONTROVERSY                            |
+-----------------------------------------------------------------------------------------------+
|  "When you use Infura as your default RPC provider in MetaMask, Infura will collect the IP    |
|   address and your Ethereum wallet address when you send a transaction."                      |
|                                         — Consensys Privacy Policy Update (Nov 2022)          |
|                                                                                               |
|  TECHNICAL TEARDOWN:                                                                          |
|  - Read Requests (eth_getBalance, eth_blockNumber): Consensys clarified these are not stored  |
|    together with IP addresses in persistent databases.                                        |
|  - Write Requests (eth_sendRawTransaction): Both IP address and wallet address are logged     |
|    at the ingress load balancers for rate-limiting, DDoS prevention, and routing.             |
|  - Retention: Initially unspecified; later updated to a 7-day automated deletion policy.      |
|                                                                                               |
|  COMMUNITY REACTION & TWITTER THREAD CONSENSUS:                                               |
|  - Prominent developers (e.g., @LefterisJP, @0xFoobar) highlighted that users who rely on     |
|    standard RPCs surrender their pseudonymous anonymity set.                                  |
|  - Prompted mass migration toward alternative RPC managers, VPNs, and light client tooling.   |
|  - Consensys responded by introducing advanced RPC settings in MetaMask allowing custom       |
|    endpoints and basic functionality toggles.                                                 |
+-----------------------------------------------------------------------------------------------+
```

### Case 2: The Blockaid / PPOM Shift: Privacy-Preserving Simulation vs. Cloud Inspection
Web3 security firms initially offered transaction protection via centralized cloud APIs: whenever a user initiated a dApp interaction, the wallet extension dispatched the pending transaction parameters to a cloud simulator (e.g., Blowfish, WalletGuard, Blockaid cloud).

**The Architectural Vulnerability:**
* The cloud provider received real-time feeds of user dApp browsing habits, connected contract addresses, and draft transaction parameters.
* A compromised security vendor could weaponize this intelligence to front-run high-value transactions or build comprehensive behavioral graphs of users.

**The MetaMask + Blockaid Solution (PPOM):**
* Consensys and Blockaid engineered the **Privacy Preserving Offline Module (PPOM)**.
* Instead of sending user data to the cloud, Blockaid periodically distributes compressed, pre-compiled security heuristics, blacklists, and validation rules to the client.
* MetaMask runs transaction simulations locally using the user's selected RPC provider and compares state diffs against the local Blockaid dataset.
* *Residual Limitation:* While malicious contracts are identified locally, if the user leaves "Token Detection" or "Price Feeds" active, third-party requests continue in parallel.

### Case 3: The "Draft Transaction" Exploit Vector: How `eth_estimateGas` Leaks Alpha
On Twitter/X, MEV researchers and security engineers (e.g., Flashbots, Paradigm research fellows) have repeatedly demonstrated how centralized RPC nodes can intercept profitable trades *before* they are broadcast to the mempool:

```
+-----------------------------------------------------------------------------------------------+
|                       DRAFT TRANSACTION EXPLOIT (RPC-LEVEL MEV)                               |
+-----------------------------------------------------------------------------------------------+
|                                                                                               |
|  1. A trader opens a decentralized options platform or DEX aggregator.                        |
|  2. The UI automatically prepares a transaction to liquidate an underwater debt position.     |
|  3. The wallet executes eth_estimateGas with the liquidation calldata to calculate gas fees.  |
|  4. The request hits a shared or untrusted RPC endpoint.                                      |
|  5. A searcher monitoring the node's inbound JSON-RPC ingress logs parses the draft calldata.  |
|  6. The searcher immediately constructs their own liquidation transaction and submits it      |
|     directly to a private block builder with a high priority fee.                             |
|  7. By the time the legitimate user clicks "Confirm" in their wallet, the liquidation has      |
|     ALREADY BEEN EXECUTED by the searcher! The user's transaction reverts, wasting gas.       |
|                                                                                               |
|  LESSON: Simulating draft transactions on remote nodes is equivalent to leaking your strategy!|
+-----------------------------------------------------------------------------------------------+
```

### Case 4: Helios & The Fallacy of "Light Client = Private"
In technical writeups from the Ethereum Foundation and a16z crypto, **Helios** is celebrated as a major step toward trustless client execution. Helios solves the problem of *trusting* a node: an RPC node cannot lie about account balances, contract storage, or execution receipts because every claim is cryptographically tied to the Beacon Chain state root via Merkle-Patricia Trie proofs.

**The Fallacy:**
Developers frequently confuse **trustlessness (data integrity)** with **confidentiality (privacy)**.
* As documented by researchers analyzing Helios's network egress, Helios executes `eth_getProof(address, [storage_slots], block)` against centralized execution nodes (e.g., Alchemy).
* Because Ethereum smart contract storage layouts are standardized:
  * An ERC-20 token balance mapping for account $A$ is stored at slot $\text{keccak256}(A \parallel p)$.
  * An ERC-721 owner mapping is stored at slot $\text{keccak256}(\text{tokenId} \parallel p)$.
* When Helios queries these slots, the execution node logs the exact storage key. Running a simple reverse lookup reveals both the token contract and the specific account being queried. Consequently, **Helios provides 100% cryptographic integrity, but 0% query privacy**.

### Case 5: Uniswap Routing API vs. `QuoterV2`: The Hidden MEV & Taker Profiling Leak
Uniswap Labs provides an optimized **Routing API** (Auto Router Service) that computes split routes across V2, V3, and V4 pools.

**The Privacy Trade-off:**
* The Routing API requires passing the `recipient` (taker address), the exact input amount, and the user's slippage tolerance.
* This allows centralized aggregators to compile comprehensive analytics on trading strategies, wallet balances, and slippage thresholds.
* In intent-based systems (like UniswapX or CowSwap), off-chain orders are distributed to specialized "solvers." If an order leaks before final auction settlement, malicious searchers can manipulate pool prices on underlying AMMs to maximize slippage against the taker.
* **The Counter-Architecture:** Calling Uniswap's **`QuoterV2`** contract directly via `eth_call` executes the exact pool math without requiring a taker address, keeping the entire routing calculation private to the local client.

### Case 6: The EIP-712 Permit2 Lifecycle: Off-Chain Ephemerality vs. On-Chain Calldata Immutability
Security blogs by Zellic and Trail of Bits have explored the attack surface of Uniswap's **Permit2** protocol (`0x000000000022D473030F116dDEE9F6B43aC78BA3`).

```
+-----------------------------------------------------------------------------------------------+
|                      PERMIT2 SECURITY & PRIVACY LIFECYCLE DYNAMICS                            |
+-----------------------------------------------------------------------------------------------+
|                                                                                               |
|  TRADITIONAL ERC-20 APPROVE:                                                                  |
|  - Requires an on-chain transaction: approve(spender, amount).                                |
|  - Sits in public mempool; costs gas; permanently updates contract storage.                  |
|                                                                                               |
|  EIP-712 PERMIT2 ARCHITECTURE:                                                                |
|  - User signs an off-chain structured payload (PermitSingle).                                 |
|  - Zero gas; completely invisible to mempool sniffers while stored locally.                   |
|                                                                                               |
|  THE PRIVACY INVERSION AT EXECUTION:                                                          |
|  - When the swap executes, the permit signature is packed into the calldata of                |
|    Universal Router command 0x0a (PERMIT2_PERMIT).                                            |
|  - Calldata structure: [4-byte execute] + [commands: 0x0a...] + [inputs: PermitSingle, sig]   |
|  - The moment this transaction is broadcast, the signature (v, r, s), nonce, deadline,        |
|    and approved amount become permanently etched into public blockchain history.              |
|                                                                                               |
|  THE PERMIT PHISHING VECTOR:                                                                  |
|  - Because Permit2 is an immutable singleton holding approvals for thousands of tokens,      |
|    a malicious dApp that tricks a user into signing an unconstrained PermitSingle can pull    |
|    ANY approved token instantly via permitTransferFrom without further interaction!           |
+-----------------------------------------------------------------------------------------------+
```

---

## 4. Production Recommendations & Implementation Blueprints

To ensure that an AI Access Layer for Ethereum wallets complies with the highest standards of data minimization and zero-trust security, the system must enforce strict technical controls across each egress boundary.

### Blueprint 1: Zero-Leakage Pre-Flight Simulation Sandbox
* **Never call `eth_estimateGas` or `eth_call` on remote RPCs for unapproved draft transactions.**
* **Local Anvil Fork Execution:** Spin up a local, headless Foundry Anvil node (`anvil --fork-url <RPC> --fork-block-number <LATEST>`).
* Execute all simulation, gas estimation, and QuoterV2 price impact calculations locally against `127.0.0.1:8545`.
* If a remote node must be queried to fetch block headers or state proofs, route the request through a local **Tor / SOCKS5 proxy** to decouple the user's physical IP address from their wallet address.

### Blueprint 2: Two-Tier Entity & Amount Pseudonymization
* The local harness must maintain a strictly isolated **Symbol Table**:
  $$\text{User Input} \xrightarrow{\text{Regex \& NER}} \text{Symbol Table} \xrightarrow{\text{Substitution}} \text{Pseudonymized Prompt}$$
* **Addresses:** `0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045` $\rightarrow$ `wallet_address_1`
* **Tokens:** `USDC` $\rightarrow$ `token_1`, `ETH` $\rightarrow$ `token_2`
* **Amounts:** `100.5` $\rightarrow$ `amount_1`
* The external LLM generates structured execution plans using placeholders exclusively. The local scheduler re-binds real values *only inside the local execution sandbox* immediately prior to rendering the HITL confirmation screen.

### Blueprint 3: Egress Redaction Sink & Hash-Chained Audit Ledger
* Implement an automated **Egress Redaction Sink** that intercepts every outbound network packet across all processes.
* The sink evaluates regular expressions for:
  * 64-character hex strings (private keys)
  * 12/24-word BIP-39 mnemonic phrases
  * Unpadded 20-byte Ethereum hex addresses
* Maintain an append-only, tamper-evident audit ledger:
  $$\text{Entry}_i = \text{SHA-256}\left(\text{Entry}_{i-1} \parallel \text{Timestamp} \parallel \text{ModuleID} \parallel \text{RedactedPayloadHash}\right)$$
* Provide the user with an explicit **"What Leaves the Machine"** preview screen before any external network connection is established.

---

## 5. Conclusion & Verification Summary

By systematically mapping the information-flow boundary across all five execution hops, this research establishes that **true Web3 privacy cannot be achieved by relying solely on private mempools or light client integrity**. 

A secure AI Access Layer must treat the entire user journey—from natural language prompt ingestion down to local extension RPC dispatch—as a unified privacy perimeter. By enforcing strict local pseudonymization, running pre-flight simulations inside ephemeral local forks, eliminating off-chain routing API leaks, and strictly controlling browser extension telemetry, the system provides mathematical and architectural guarantees that protect users from identity correlation, MEV exploitation, and surveillance.
