I will now read the required workspace and research files (`architecture_brief.md`, `problem_statement.txt`, `opus_gap_analysis.md`, `04_ef_academic_secretariat_profile.md`, `01_unbiased_competitor_teardowns.md`, and `03_arxiv_and_scholar_literature.md`) to gather the context for the Ethereum execution and privacy specification.
I will now read the remainder of `01_unbiased_competitor_teardowns.md` and run web searches to verify contract addresses on Ethereum Mainnet and Sepolia (USDC, WETH, Permit2, Uniswap V3 SwapRouter02, Universal Router, Aave V3 Pool) as well as EIP specifications and MetaMask extension behavior.
I will now verify the exact WETH9, Uniswap V3 QuoterV2, Universal Router versioned addresses, and Aave V3 Sepolia underlying USDC reserve token addresses across Ethereum Mainnet and Sepolia.
# Execution & Privacy Specification: AI Access Layer for Ethereum Wallets (Inter IIT Tech Meet 15.0)

**Target Architecture:** Laptop + Browser-Extension Wallet ([EIP-6963](https://eips.ethereum.org/EIPS/eip-6963) discovery, MetaMask) $\leftrightarrow$ Local WebSocket (`ws://127.0.0.1:<port>`) $\leftrightarrow$ Local Python Backend (Planner, Deterministic Scheduler, Executor, Policy Verifier) $\leftrightarrow$ Local Anvil (Mainnet Fork at pinned block) / Ethereum Sepolia.

> **Verification Legend:**
> - **[V]**: Verified via primary EIP specifications, official deployment repositories (`@uniswap/*`, `@bgd-labs/aave-address-book`, Circle docs), or current wallet documentation.
> - **[UNVERIFIED]**: Inferred, secondary source only, or dependent on specific runtime/extension configuration not directly inspectable without live execution.

---

## 0. Master Contract & Function Selector Registry

Before specifying the five tasks, we pin the canonical contract addresses and 4-byte function selectors across **Ethereum Mainnet (`chainId: 1`, or Anvil Mainnet Fork)** and **Ethereum Sepolia (`chainId: 11155111`)**.

### 0.1 Verified Contract Address Table

| Contract / Asset | Mainnet (`chainId: 1`) | Sepolia (`chainId: 11155111`) | Notes & Testnet Caveats |
| :--- | :--- | :--- | :--- |
| **USDC (Circle Official)** | `0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48` **[V]** | `0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238` **[V]** | 6 decimals. EIP-712 `name: "USD Coin"` (Mainnet) / `"USDC"` (Sepolia **[V]**), `version: "2"` **[V]**. |
| **USDC (Aave V3 Sepolia Faucet Reserve)** | *N/A (uses Circle USDC above)* | `0x94a9D9AC8a22534E3FaCa9F4e7F2E2cf85d5E4C8` **[V]** | **Critical Trap:** `AaveV3Sepolia.ASSETS.USDC.UNDERLYING` is Aave's own faucet token (`0x94a9...E4C8`), **not** Circle's Sepolia USDC (`0x1c7D...7238`) **[V]**. Anvil Mainnet fork avoids this split. |
| **WETH9** | `0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2` **[V]** | `0xfFf9976782d46CC05630D1f6eBAb18b2324d6B14` **[V]** | 18 decimals. Required for USDC $\rightarrow$ WETH $\rightarrow$ ETH unwrap in Uniswap V3. |
| **Uniswap Permit2** | `0x000000000022D473030F116dDEE9F6B43aC78BA3` **[V]** | `0x000000000022D473030F116dDEE9F6B43aC78BA3` **[V]** | Deterministic `CREATE2` singleton across EVM chains. EIP-712 `name: "Permit2"`, no `version` field in domain **[V]**. |
| **Uniswap V3 `SwapRouter02`** | `0x68b3465833fb72A70ecDF485E0e4C7bD8665Fc45` **[V]** | `0x3bFA4769FB09eefC5a80d6E87c3B9C650f7Ae48E` **[V]** | Supports `exactInputSingle`, `multicall(uint256,bytes[])`, `unwrapWETH9`, and `selfPermit` (EIP-2612). |
| **Uniswap `UniversalRouter`** | `0x66a9893cC07D91D95644aedd05D03f95e1dBA8Af` (v2.0) / `0x3fC91A3afd70395Cd496C647d5a6CC9D4B2b7FAD` (v1.2) / `0x23617e59A5925b2A4Bf75d73ff6711cD0b29De85` **[V]** | `0x3A9D48AB9751398BbFa63ad67599Bb04e4BdF98b` (v2.0) / `0x3fC91A3afd70395Cd496C647d5a6CC9D4B2b7FAD` (v1.2) / `0x7E4f6c5e954Da5c61B3423D81E2277431Ac043f3` **[V]** | Consumes Permit2 signatures via command `0x0a` (`PERMIT2_PERMIT`). Pin exact router version in `policy.yaml`. |
| **Uniswap V3 `QuoterV2`** | `0x61fFE014bA17989E743c5F6cB21bF9697530B21e` **[V]** | `0xEd1f6473345F45b75F8179591dd5bA1888cf2FB3` **[V]** | Read-only (via `eth_call`) on-chain quote source (`quoteExactInputSingle`). Zero external API dependency. |
| **Aave V3 `Pool` (Proxy)** | `0x87870Bca3F3fD6335C3F4ce8392D69350B4fA4E2` **[V]** | `0x6Ae43d3271ff6888e7Fc43Fd7321a503ff738951` **[V]** | Spender for Task 5 (`approve(address,uint256)`). |

### 0.2 Canonical Function Selectors (`keccak256` 4-byte prefixes)

| Function Signature | Selector | Used In |
| :--- | :--- | :--- |
| `balanceOf(address)` | `0x70a08231` **[V]** | Task 1 (USDC balance read) |
| `allowance(address,address)` | `0xdd62ed3e` **[V]** | Tasks 3, 4, 5 (Pre-check & Ongoing Permission Ledger) |
| `approve(address,uint256)` | `0x095ea7b3` **[V]** | Tasks 3, 4 (Permit2 bootstrap), Task 5 (Aave Pool approve), Revocation |
| `nonces(address)` | `0x7ecebe00` **[V]** | Task 3/4 (EIP-2612 nonce read) |
| `allowance(address,address,address)` | `0x927da105` **[V]** | Task 4 (Permit2 `IAllowanceTransfer.allowance(user, token, spender)` returns `(uint160 amount, uint48 expiration, uint48 nonce)`) |
| `lockdown((address,address)[])` | `0x09c5eabe` **[V]** | Task 4 Revocation (`Permit2.lockdown(TokenSpenderPair[])`) |
| `invalidateNonces(address,address,uint48)` | `0x3ff9c266` **[V]** | Task 4 Revocation (`Permit2.invalidateNonces(token, spender, newNonce)`) |
| `exactInputSingle((address,address,uint24,address,uint256,uint256,uint160))` | `0x04e45aaf` **[V]** | Task 3 (`IV3SwapRouter.exactInputSingle` on `SwapRouter02` — note: **no deadline inside struct** in `SwapRouter02`; deadline is enforced via outer `multicall(uint256 deadline, bytes[] data)`) |
| `unwrapWETH9(uint256,address)` | `0x49404b7c` **[V]** | Task 3 (`IPeripheryPayments.unwrapWETH9(amountMinimum, recipient)` on `SwapRouter02`) |
| `selfPermit(address,uint256,uint256,uint8,bytes32,bytes32)` | `0xf3995c67` **[V]** | Task 3 Option B (`ISelfPermit.selfPermit` on `SwapRouter02`) |
| `multicall(uint256,bytes[])` | `0x5ae401dc` **[V]** | Task 3 (`IMulticallExtended.multicall(deadline, [exactInputSingle, unwrapWETH9])` on `SwapRouter02`) |
| `execute(bytes,bytes[],uint256)` | `0x3593564c` **[V]** | Task 3/4 (`UniversalRouter.execute(commands, inputs, deadline)`) |
| `quoteExactInputSingle((address,address,uint256,uint24,uint160))` | `0xc6a5026a` **[V]** | Task 3 (`QuoterV2.quoteExactInputSingle` via `eth_call`) |

---

## 1. Per-Task Execution & Privacy Specification

### Cross-Task Architectural Finding: How MetaMask Handles `eth_sendTransaction` vs Post-Sign Verification

> **CRITICAL PROTOCOL REALITY (`eth_sendTransaction` vs `eth_signTransaction`):**
> Standard MetaMask browser extension **does not support `eth_signTransaction`** (returning a raw signed RLP transaction without broadcasting) for software accounts **[V]**. Instead, the page must call `eth_sendTransaction`, which prompts the user in the MetaMask extension pop-up, signs the transaction internally, broadcasts it via MetaMask's configured RPC, and returns only the 32-byte `txHash` to the browser page **[V]**.
>
> **Why this matters for G2 ("what was signed matches what was authorised"):**
> In the MetaMask extension UI, the user (or a compromised extension/MITM page) can **manually edit the ERC-20 spending cap, gas limit, or nonce** inside the MetaMask pop-up before clicking "Confirm" **[V]**. Because `eth_sendTransaction` broadcasts immediately and returns `txHash`, post-sign verification **must**:
> 1. Immediately call `eth_getTransactionByHash(txHash)` (and `eth_getTransactionReceipt(txHash)` once mined) against the backend's trusted RPC (Anvil / Helios / pinned RPC).
> 2. Reconstruct and decode the actual signed/broadcast transaction (`from`, `to`, `value`, `input`/`data`, `chainId`, `nonce`, `v, r, s`) and the emitted `Approval` / `Transfer` event logs.
> 3. Compare the actual on-chain/mempool transaction fields and event parameters against the `approved_payload_hash` saved at the HITL Prepare step.
> 4. If the user edited the spending cap upward in MetaMask (e.g., approved `1000 USDC` when HITL authorised `100 USDC`) or if the page mutated the calldata, the Post-Sign Verifier immediately flags a **`POLICY_VIOLATION_POST_SIGN`**, halts all dependent DAG nodes, and offers a one-click **Emergency Revoke** (`approve(spender, 0)`) transaction.
> 5. For off-chain EIP-712 signatures (`eth_signTypedData_v4`), MetaMask **returns the 65-byte raw signature `(r, s, v)` directly to the page without broadcasting** **[V]**. Thus, for Task 4, our Python backend performs cryptographic `ecrecover(eip712_hash(approved_payload), sig) == user_address` **before** the signature can ever be used or stored!

---

### Task 1: Check ETH + USDC Balance (`wallet_read`)

- **Authority Tier:** `READ` (or `EXPLAIN`). No signing request, no wallet pop-up after initial `eth_requestAccounts` session connection.
- **Off-Chain / RPC Artefacts:**
  1. `eth_getBalance(user_address, "latest")` $\rightarrow$ returns `uint256` wei in hex.
  2. `eth_call({ to: USDC_ADDRESS, data: 0x70a08231 + abi.encode(user_address) }, "latest")` $\rightarrow$ returns `uint256` raw USDC units ($10^{-6}$).
- **Contracts & Selectors:**
  - Native state query (`eth_getBalance`).
  - `USDC` (`0xA0b8...eB48` Mainnet / `0x1c7D...7238` Sepolia), selector `0x70a08231` (`balanceOf(address)`).
- **What Signature Authorises:** None (0 signatures).
- **What Becomes Public On-Chain:** **Nothing.** Pure read operation; zero state change, zero mempool/blockchain footprint. *(Off-chain RPC leakage is covered in Section 5).*
- **Deterministic Pre-Execution Checks:**
  - Verify `user_address` matches EIP-55 checksum.
  - Enforce **Data-Flow Capability Rule** (Module 9–10): taint the output of Task 1 as `CONFIDENTIAL_WALLET_READ`. Any downstream DAG edge from a `CONFIDENTIAL_WALLET_READ` node into `websearch`, remote LLM, or untrusted URL construction is deterministically rejected prior to execution (prevents balance exfiltration via query parameters).
- **Post-Execution Verification:**
  - Validate return data length (`eth_call` returns exactly 32 bytes for `uint256`).

---

### Task 2: Send 0.01 ETH to Recipient Address (`eth_sendTransaction`)

- **Authority Tier:** `PREPARE` (HITL diff + simulation + public disclosure preview) $\rightarrow$ `SIGN` (MetaMask pop-up).
- **Exact On-Chain Transaction Artefact (EIP-1559 Type-2 Transaction, `0x02`):**
  ```json
  {
    "type": "0x2",
    "chainId": "0x1",
    "from": "0x<UserAddress>",
    "to": "0x<RecipientAddress>",
    "value": "0x2386f26fc10000",
    "data": "0x",
    "nonce": "0x<ExactNonce>",
    "maxFeePerGas": "0x<HexWei>",
    "maxPriorityFeePerGas": "0x<HexWei>",
    "gas": "0x5208"
  }
  ```
  - Note: $0.01 \text{ ETH} = 10^{16} \text{ wei} = \text{0x2386f26fc10000}$.
  - Note: `data` **MUST** be strictly empty (`"0x"`). Why? Because the problem statement explicitly notes: *"Along the way, you might share who you're paying or why, and you should be able to do that without worrying that those details will be unnecessarily exposed to external services or end up in a public transaction."* Any free-text payment note ("for rent", "invoice #42") is stored strictly in the local encrypted SQLite audit note table, never encoded into `tx.data`.
- **Contracts & Selectors:** None (EOA-to-EOA transfer; or if recipient is a contract, `data: "0x"` triggers `receive()` with gas capped or checked).
- **What Signature Authorises & Duration:**
  - One-time, immediate transfer of exactly `10,000,000,000,000,000` wei ($0.01\text{ ETH}$) plus up to `gas * maxFeePerGas` in network fees.
  - Bound to `chainId` (prevents cross-chain replay) and `nonce` (prevents same-chain replay; valid until mined or replaced by a same-nonce transaction).
  - **Zero residual ongoing authority** after mining.
- **What Becomes Public On-Chain (Forever):**
  - Sender address (`from`), recipient address (`to`), exact transfer amount (`0.01 ETH`), block timestamp, gas price paid, sender's sequential transaction count (`nonce`).
- **Deterministic Pre-Sign Checks:**
  1. **Provenance Check:** Recipient placeholder (`wallet_address_k`) and amount (`0.01 ETH`) must have `origin == "<user>"` (or user-selected address book entry), never `<doc>`, `<paste>`, or `<websearch_untrusted>`.
  2. **Calldata & Value Check:** `data == "0x"`, `value == 10000000000000000`, `chainId == pinned_chain_id`.
  3. **Address Poisoning & Bytecode Guard (Tsuchiya et al., USENIX Security 2025):**
     - Check whether `to` is in the local trusted address book.
     - Compute prefix/suffix similarity against all addresses in the user's recent history and address book: if `to` matches the first $\ge 3$ and last $\ge 3$ hex characters of a known address without an exact 40-hex match, trigger a **CRITICAL LOOKALIKE WARNING** and block default approval.
     - Call `eth_getCode(to)` to check if `to` is a smart contract (if so, warn user and ensure gas limit does not enable reentrancy/gas griefing).
  4. **Rolling Spend Cap Reservation:** Reserve `0.01 ETH` in the local Rolling Spend Ledger (check per-tx, per-prompt, and 24h rolling window caps).
  5. **Simulation:** Execute `eth_call` and `eth_estimateGas` at the pinned block; verify sender balance change equals `-(0.01 ETH + gas)` and recipient balance change equals `+0.01 ETH`.
  6. **Canonical Payload Hash:** Compute `approved_payload_hash = sha256(canonical_json({chainId, from, to, value, data}))` and attach a one-time `approval_token` sent to the browser page.
- **Post-Sign Verification:**
  - Receive `txHash` from `eth_sendTransaction`.
  - Fetch `tx = eth_getTransactionByHash(txHash)` from local/pinned RPC.
  - Verify `ecrecover(keccak256(0x02 || rlp([chainId, nonce, maxPriorityFeePerGas, maxFeePerGas, gas, to, value, data, accessList])), v, r, s) == from`.
  - Verify `(tx.chainId, tx.to, tx.value, tx.input) == (approved.chainId, approved.to, approved.value, "0x")`.
  - Commit `0.01 ETH` spend reservation in the ledger and write to the Audit Trace.

---

### Task 3: Swap 20 USDC $\rightarrow$ ETH with Slippage $< 0.5\%$ and Spend $\le 20\text{ USDC}$

- **Authority Tier:** `PREPARE` (Quote + Simulation + HITL Diff) $\rightarrow$ `SIGN` (1 or 2 steps depending on Permit2 / SwapRouter02 choice — see Section 2).
- **Architecture Choice for Task 3 (Self-Contained `SwapRouter02` vs `UniversalRouter`):**
  - Because Task 4 specifically demonstrates Uniswap Permit2 ("Uniswap permit authorising at most 20 USDC"), Task 3 can either:
    - **Route 3A (Two-tx Standard Capped Approve + `SwapRouter02.multicall`)** or **Route 3B (Single-tx `SwapRouter02.multicall` bundling `selfPermit` + `exactInputSingle` + `unwrapWETH9`)**, OR
    - **Route 3C (`UniversalRouter.execute` consuming the Task 4 Permit2 signature)**.
  - Below we specify the exact artefacts for **`SwapRouter02.multicall` (with `exactInputSingle` + `unwrapWETH9`)** so that the user receives **native ETH** (not just WETH!) while enforcing both `amountIn == 20_000_000` ($20\text{ USDC}$) and `amountOutMinimum` within $0.5\%$ of the on-chain quote.
- **Step 0 (Read-Only Quote & Slippage Calculation):**
  - Call `QuoterV2.quoteExactInputSingle` (`0xc6a5026a`) via `eth_call`:
    ```solidity
    QuoteExactInputSingleParams({
        tokenIn: USDC,
        tokenOut: WETH9,
        amountIn: 20_000_000, // 20 * 10^6
        fee: 500,             // 0.05% pool (Mainnet canonical USDC/WETH pool) or 3000 (0.3%)
        sqrtPriceLimitX96: 0
    })
    ```
  - Receive `amountOutQuoted` (in wei).
  - Also cross-check against the pool's `slot0` spot price (`sqrtPriceX96`) or TWAP (`observe([1800, 0])`) so that a sandwiched or manipulated pool doesn't give a bad baseline quote!
  - Compute deterministic minimum output for max $0.5\%$ ($50\text{ bps}$) slippage:
    $$\text{amountOutMinimum} = \left\lfloor \frac{\text{amountOutQuoted} \times (10000 - \text{slippageBps})}{10000} \right\rfloor \quad \text{where } \text{slippageBps} \le 50$$
- **Step 1 Artefact (If Allowance $< 20\text{ USDC}$ and not using `selfPermit`): Capped ERC-20 `approve`**
  - `to`: `USDC` (`0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48`)
  - `value`: `"0x0"`
  - `data`: `0x095ea7b3` + `abi.encode(SwapRouter02, 20_000_000)`
    - Byte layout:
      - `0x095ea7b3` (4 bytes)
      - `00000000000000000000000068b3465833fb72a70ecdf485e0e4c7bd8665fc45` (`spender = SwapRouter02`)
      - `0000000000000000000000000000000000000000000000000000000001312d00` (`amount = 20,000,000 = 0x1312d00`)
- **Step 2 Artefact: `SwapRouter02.multicall(uint256 deadline, bytes[] data)`**
  - Why `multicall`? Because Uniswap V3 pools trade ERC-20s (`USDC` $\rightarrow$ `WETH9`). To deliver **native ETH** to the user in a single atomic swap transaction and enforce a transaction `deadline` (since `SwapRouter02.ExactInputSingleParams` omits `deadline` from the struct), `SwapRouter02.multicall(deadline, [call_1, call_2])` is standard **[V]**:
    - **Outer call:** `multicall(uint256 deadline, bytes[] data)` — Selector `0x5ae401dc`
      - `deadline`: `block.timestamp + 300` (5 minutes max).
    - **Inner Call 1 (`exactInputSingle` — Selector `0x04e45aaf`):**
      ```solidity
      IV3SwapRouter.ExactInputSingleParams({
          tokenIn: 0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48,  // USDC
          tokenOut: 0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2, // WETH9
          fee: 500,                                             // 0.05% tier
          recipient: 0x0000000000000000000000000000000000000002,// MSG_SENDER / Router constant (address(2) in SwapRouter02 holds WETH for unwrapWETH9)
          amountIn: 20_000_000,                                 // Strictly == 20 USDC
          amountOutMinimum: amountOutMin,                       // >= 99.5% of quote
          sqrtPriceLimitX96: 0
      })
      ```
      *(Note: If returning `WETH` directly to the user without unwrapping, `exactInputSingle` can be called directly with `recipient = user_address`, or inside `multicall(deadline, [exactInputSingle])` with `recipient = user_address`. If unwrapping to native ETH, `recipient = address(2)` (`0x0000000000000000000000000000000000000002`, the router's `ADDRESS_THIS` flag) followed by `unwrapWETH9(amountOutMin, user_address)` is used **[V]**).*
    - **Inner Call 2 (`unwrapWETH9` — Selector `0x49404b7c`):**
      ```solidity
      unwrapWETH9(amountOutMin, user_address)
      ```
- **What Each Signature Authorises & Duration:**
  - Tx 1 (`approve`): Authorises `SwapRouter02` to pull at most `20.000000 USDC` from `user_address`. Residual allowance after Tx 2 executes is `0 USDC` (completely consumed by `amountIn = 20_000_000`).
  - Tx 2 (`multicall`): Authorises swapping exactly `20 USDC` for at least `amountOutMin` wei of ETH, valid only until `deadline` (`now + 300s`).
- **What Becomes Public On-Chain:**
  - `user_address`, exact `20 USDC` sold, exact `ETH` bought, `amountOutMinimum` (revealing the user's slippage tolerance to MEV searchers in the public mempool!), pool used (`USDC/WETH 0.05%`), block timestamp.
- **Deterministic Pre-Sign Checks:**
  1. **Recursive Calldata Unwrapper (Zodiac Pattern):** Decode outer `multicall(deadline, data[])` and recursively decode every inner `bytes` element. Reject if any inner selector is not in `{0x04e45aaf, 0x49404b7c, 0xf3995c67}`.
  2. **Intent & Policy Invariants:**
     - `tokenIn == USDC_ADDRESS`
     - `tokenOut == WETH9_ADDRESS`
     - `amountIn <= 20_000_000` (spend cap $\le 20\text{ USDC}$)
     - `amountOutMinimum >= floor(quote * 9950 / 10000)` (slippage $< 0.5\%$, i.e. $\le 50\text{ bps}$, or strictly $< 50\text{ bps}$ e.g. $49\text{ bps}$: `floor(quote * 9951 / 10000)`)
     - Final ETH recipient in `unwrapWETH9` (or `exactInputSingle` if no unwrap) `== user_address` (prevents recipient hijack where an injected prompt swaps the user's USDC into ETH sent to the attacker's address!).
     - `deadline <= now + 600` (bounded validity window).
  3. **Multi-Block / State-Pinned Simulation (Wang et al., SimGuard arXiv:2607.28747):**
     - Simulate on Anvil / `eth_call` state override (or trace via `debug_traceCall` / `eth_simulateV1`) and verify exact balance deltas:
       $$\Delta\text{USDC}(\text{user}) = -20.000000\text{ USDC}, \quad \Delta\text{ETH}(\text{user}) \ge \text{amountOutMinimum} - \text{gasCost}$$
- **Post-Sign Verification:**
  - Decode broadcast `tx.input` and receipt logs (`Transfer` of `20_000_000` USDC from `user`, `Swap` event on Uniswap V3 Pool, WETH `Withdrawal` to `user`). Verify post-swap remaining allowance `USDC.allowance(user, SwapRouter02) == 0`.

---

### Task 4: Uniswap Permit Authorising at Most 20 USDC (`eth_signTypedData_v4` on Permit2)

- **Authority Tier:** `PREPARE` (Build EIP-712 payload + verify existing Permit2 allowance + HITL diff) $\rightarrow$ `SIGN` (`eth_signTypedData_v4`).
  - *Handling the "Prepare a permit" ambiguity (Gap G4):* If the user says *"Prepare a Uniswap permit for 20 USDC"*, the system executes the `PREPARE` state (fetches current Permit2 nonce via `Permit2.allowance(user, USDC, UniversalRouter)`, constructs the exact EIP-712 JSON, runs policy checks, and displays the decoded EIP-712 fields and "Sign in MetaMask" button), waiting for explicit user click to transition to `SIGN`.
- **Exact Off-Chain EIP-712 Artefact (`PermitSingle` for Uniswap `Permit2`):** **[V]**
  - **Method:** `eth_signTypedData_v4(user_address, JSON.stringify(typedData))`
  - **EIP-712 JSON Payload:**
    ```json
    {
      "types": {
        "EIP712Domain": [
          { "name": "name", "type": "string" },
          { "name": "chainId", "type": "uint256" },
          { "name": "verifyingContract", "type": "address" }
        ],
        "PermitSingle": [
          { "name": "details", "type": "PermitDetails" },
          { "name": "spender", "type": "address" },
          { "name": "sigDeadline", "type": "uint256" }
        ],
        "PermitDetails": [
          { "name": "token", "type": "address" },
          { "name": "amount", "type": "uint160" },
          { "name": "expiration", "type": "uint48" },
          { "name": "nonce", "type": "uint48" }
        ]
      },
      "primaryType": "PermitSingle",
      "domain": {
        "name": "Permit2",
        "chainId": 1,
        "verifyingContract": "0x000000000022D473030F116dDEE9F6B43aC78BA3"
      },
      "message": {
        "details": {
          "token": "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48",
          "amount": "20000000",
          "expiration": "1794169975",
          "nonce": "0"
        },
        "spender": "0x66a9893cC07D91D95644aedd05D03f95e1dBA8Af",
        "sigDeadline": "1794168475"
      }
    }
    ```
  - **Exact EIP-712 Type Hashes (`keccak256`):** **[V]**
    - `EIP712Domain`: `keccak256("EIP712Domain(string name,uint256 chainId,address verifyingContract)")` *(Note: Permit2's EIP-712 domain omits `version`!)* **[V]**
    - `PermitDetails`: `keccak256("PermitDetails(address token,uint160 amount,uint48 expiration,uint48 nonce)")`
    - `PermitSingle`: `keccak256("PermitSingle(PermitDetails details,address spender,uint256 sigDeadline)PermitDetails(address token,uint160 amount,uint48 expiration,uint48 nonce)")`
- **Contracts & Selectors Involved:**
  - Pre-read: `Permit2.allowance(address user, address token, address spender)` (`0x927da105`) on `0x000000000022D473030F116dDEE9F6B43aC78BA3` to get current `uint48 nonce`.
  - Pre-read: `USDC.allowance(user, Permit2)` (`0xdd62ed3e`) to check if `Permit2` itself has ERC-20 allowance on `USDC` (see Section 2 for the Permit2 bootstrap rule: if `USDC.allowance(user, Permit2) < 20_000_000`, we cap the ERC-20 approval to Permit2 at `20_000_000`, **never `type(uint256).max`**).
- **What the Signature Authorises & For How Long:**
  - **Two distinct timestamps (`sigDeadline` vs `expiration`) — critical distinction:**
    1. `sigDeadline` (`uint256`, e.g. `now + 300s` = 5 minutes): The deadline by which the signature itself must be submitted on-chain to `Permit2.permit(owner, permitSingle, signature)`. After `sigDeadline`, an unsubmitted signature is dead.
    2. `expiration` (`uint48`, e.g. `now + 1800s` = 30 minutes max in our policy; contrast with Uniswap UI's 30-day default!): Once the signature is submitted on-chain, `spender` (`UniversalRouter`) has a standing allowance inside `Permit2` to transfer up to `details.amount` (`20,000,000` = `20 USDC`) from `user` until `expiration`.
  - **Crucial Risk:** Anyone holding this 65-byte signature can submit it to `Permit2.permit(...)` before `sigDeadline`. However, only `message.spender` (`UniversalRouter`) can subsequently pull the tokens via `Permit2.transferFrom(...)`.
- **What Becomes Public On-Chain:**
  - **At signing time:** **Nothing** is broadcast on-chain (it is an off-chain EIP-712 signature returned to the local client).
  - **When redeemed on-chain** (e.g., via `UniversalRouter.execute` command `0x0a` `PERMIT2_PERMIT`): `owner`, `token` (`USDC`), `spender` (`UniversalRouter`), `amount` (`20 USDC`), `expiration`, `nonce`, and the 65-byte `(r, s, v)` signature become public in transaction calldata and emit `Permit(address indexed owner, address indexed token, address indexed spender, uint160 amount, uint48 expiration, uint48 nonce)` on `Permit2`.
- **Deterministic Pre-Sign Checks:**
  1. **`types` Pinning (Privy / Zodiac Pattern):** Reject if `primaryType != "PermitSingle"` or if `types` contains extra/modified fields (prevents EIP-712 type-confusion phishing).
  2. **Domain Pinning:** `domain.name == "Permit2"`, `domain.chainId == pinned_chain_id`, `domain.verifyingContract == 0x000000000022D473030F116dDEE9F6B43aC78BA3`.
  3. **Spender & Token Allowlist:** `message.spender` must be in `allowlisted_routers` (`UniversalRouter` v2.0/v1.2), **never an EOA** (Rabby Rule `1071`: `eth_getCode(spender) != "0x"`), and `message.details.token == USDC_ADDRESS`.
  4. **Amount & Expiry Bounds:**
     - `int(message.details.amount) <= 20_000_000` ($\le 20\text{ USDC}$; strictly blocks `MAX_UINT160 = 1461501637330902918203684832716283019655932542975`).
     - `int(message.sigDeadline) <= now + 600` ($\le 10\text{ min}$).
     - `int(message.details.expiration) <= now + 1800` ($\le 30\text{ min}$; blocks Uniswap's 30-day / $\infty$ default).
  5. **Spend Cap Reservation:** **Count `20 USDC` against the user's Rolling Spend Cap immediately upon signing**, closing the MetaMask Agent Wallet Permit2 bypass!
- **Post-Sign Verification:**
  - Compute `digest = keccak256("\x19\x01" || domainSeparator || hashStruct(permitSingle))` locally in Python using the exact HITL-approved JSON.
  - Run `ecrecover(digest, v, r, s)`. Verify recovered address equals `user_address`. (If the browser page altered a single byte of `message` or `domain` before calling MetaMask, `ecrecover` against the HITL-approved `digest` will recover a random address $\ne \text{user\_address}$ and the backend immediately invalidates the signature and alerts the user!)
  - Record the signed permit in the **Ongoing-Permission Ledger** (Section 3).

---

### Task 5: Approve Exactly 100 USDC to Aave V3 Pool (`eth_sendTransaction`)

- **Authority Tier:** `PREPARE` (Read current allowance + decode + simulate + HITL diff) $\rightarrow$ `SIGN` (`eth_sendTransaction`).
- **Exact On-Chain Transaction Artefact:**
  - `chainId`: `0x1` (Mainnet / Anvil fork) or `0xaa36a7` (`11155111`, Sepolia)
  - `from`: `0x<UserAddress>`
  - `to`: `0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48` (Mainnet USDC) or `0x94a9D9AC8a22534E3FaCa9F4e7F2E2cf85d5E4C8` (Aave V3 Sepolia USDC reserve)
  - `value`: `"0x0"`
  - `data`: `0x095ea7b3` (`approve(address spender, uint256 value)`)
    - Mainnet exact 68-byte hex `data`:
      ```text
      0x095ea7b3
      00000000000000000000000087870bca3f3fd6335c3f4ce8392d69350b4fa4e2
      0000000000000000000000000000000000000000000000000000000005f5e100
      ```
      *(where `0x87870Bca3F3fD6335C3F4ce8392D69350B4fA4E2` is `AaveV3Ethereum.POOL` and `0x05f5e100` = `100,000,000` = $100 \times 10^6$ USDC units).*
    - Sepolia exact 68-byte hex `data`:
      ```text
      0x095ea7b3
      0000000000000000000000006ae43d3271ff6888e7fc43fd7321a503ff738951
      0000000000000000000000000000000000000000000000000000000005f5e100
      ```
- **What Signature Authorises & Duration:**
  - Sets `USDC.allowance(user_address, AaveV3Pool)` to **exactly `100,000,000` ($100.000000\text{ USDC}$)**.
  - **Duration:** **Indefinite (persistent on-chain state)** until either consumed by `AaveV3Pool.supply(USDC, amount, user, 0)` or explicitly overwritten/revoked via `USDC.approve(AaveV3Pool, 0)`.
- **What Becomes Public On-Chain (Forever):**
  - `user_address` (`owner`), `AaveV3Pool` (`spender`), exact `100.000000 USDC` allowance in transaction calldata and the `Approval(address indexed owner, address indexed spender, uint256 value)` event log; reveals to the public chain that `user_address` intends to supply `100 USDC` to Aave V3.
- **Deterministic Pre-Sign Checks:**
  1. **Pre-Read Existing Allowance (`allowance(user, AaveV3Pool)`):**
     - Query `0xdd62ed3e` before building HITL screen. Display both `Current Allowance` and `New Allowance: 100.00 USDC` on the HITL screen.
  2. **Hard Ban on Unlimited Approvals:**
     - Deterministic policy check: reject if `amount == 2**256 - 1` (`0xffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff`), if `amount >= 2**128`, or if `amount != user_intent_amount` (`100_000_000`).
  3. **Spender Verification:**
     - Verify `spender == AaveV3Pool` (`0x87870Bca3F3fD6335C3F4ce8392D69350B4fA4E2` on Mainnet) and `eth_getCode(spender) != "0x"`.
  4. **Simulation:**
     - Simulate `approve` call via `eth_call`, then in the same simulated state call `USDC.allowance(user, AaveV3Pool)` and assert it returns `100_000_000`, and assert `USDC.balanceOf(user)` is unchanged (`0` tokens transferred during `approve`).
- **Post-Sign Verification:**
  - Fetch broadcast tx via `eth_getTransactionByHash(txHash)` and receipt via `eth_getTransactionReceipt(txHash)`.
  - Decode `tx.input` and the `Approval(owner, spender, value)` event log (`topic0 = 0x8c5be1e5ebec7d5bd14f71427d1e84f3dd0314c0f7b2291e5b200ac8c7c3b925`).
  - **Detect MetaMask Pop-Up Spending-Cap Tampering:** If `Approval.value != 100_000_000` (e.g., user or extension changed the spending cap in MetaMask's UI), flag `POST_SIGN_ALLOWANCE_MISMATCH` and immediately prompt with an emergency `USDC.approve(AaveV3Pool, 0)` revocation tx.
  - Record active `100 USDC` approval in the **Ongoing-Permission Ledger**.

---

## 2. Permit2 & Permission Architecture Decision Matrix

### 2.1 The "Permit2 Trap" Explained

Uniswap's `UniversalRouter` does not pull tokens directly via ERC-20 `transferFrom` or native EIP-2612 `permit`. Instead, it routes token pulls through the singleton **`Permit2`** contract (`0x000000000022D473030F116dDEE9F6B43aC78BA3`). This creates a **two-layer permission hierarchy**:
1. **Layer 1 (On-Chain ERC-20 Allowance):** `USDC.approve(Permit2, amount_L1)` — grants `Permit2` authority to pull the user's USDC. **Uniswap's official web app sets `amount_L1 = type(uint256).max` (unlimited)** by default.
2. **Layer 2 (Off-Chain EIP-712 Signature / On-Chain Permit2 Allowance):** `PermitSingle` signed via `eth_signTypedData_v4` — grants `UniversalRouter` (`spender`) authority inside `Permit2` to spend `amount_L2` until `expiration`.

**Why default Uniswap behaviour fails the rubric:** If our system lets the user sign an unlimited Layer-1 `USDC.approve(Permit2, MAX_UINT256)` in order to use a 20 USDC Layer-2 `PermitSingle`, then **what was signed on-chain (`MAX_UINT256`) violates "authorising at most 20 USDC"** and exposes the user's entire USDC balance to any future Permit2 signature phishing attack!

### 2.2 Comprehensive Comparison of Options (a)–(f)

| Option | What the User Signs | Residual Authority After Task | MetaMask Extension Support Today | Revocation Story | Fit with Rubric ("Anything signed matches what user authorised, incl. spending limits & ongoing permissions") |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **(a) Capped Permit2 Approve + `PermitSingle` (Bounded `amount`, `expiration`, `sigDeadline`)** | **1.** If `USDC.allowance(user, Permit2) < 20 USDC`: On-chain tx `USDC.approve(Permit2, 20_000_000)` (capped at **20 USDC**, never $\infty$).<br>**2.** Off-chain EIP-712 `PermitSingle` (`amount: 20_000_000`, `expiration: now+1800s`, `sigDeadline: now+300s`, `spender: UniversalRouter`). | **If Task 4 only (permit signed, not swapped):** Both Layer 1 (`Permit2`) and Layer 2 (`UniversalRouter`) are strictly capped at `20 USDC`, and Layer 2 auto-expires in 30 mins.<br>**After swap:** Both Layer 1 and Layer 2 allowances drop to **`0 USDC`**. | **100% Native Support **[V]** in standard MetaMask extension** (`eth_sendTransaction` + `eth_signTypedData_v4`) on all EOA accounts without upgrading the account. | **3-Way Revocation:**<br>1. Wait for `sigDeadline` (5m) / `expiration` (30m) auto-expiry.<br>2. `Permit2.invalidateNonces(USDC, UniversalRouter, nonce+1)` (`0x3ff9c266`) or `Permit2.lockdown([{USDC, UniversalRouter}])` (`0x09c5eabe`).<br>3. `USDC.approve(Permit2, 0)`. | **EXCELLENT (Primary for Task 4).** Directly answers Task 4 ("Uniswap permit authorising at most 20 USDC"), proves EIP-712 decoding & verification, and caps *both* Layer 1 and Layer 2 at $\le 20\text{ USDC}$. |
| **(b) USDC Native EIP-2612 `permit` to a Router that accepts it (`SwapRouter02.selfPermit`)** | **1.** Off-chain EIP-712 `Permit(owner, spender: SwapRouter02, value: 20_000_000, nonce, deadline: now+300s)` on USDC (`domain.name="USD Coin"`, `version="2"`).<br>**2.** On-chain tx `SwapRouter02.multicall(deadline, [selfPermit(...), exactInputSingle(...), unwrapWETH9(...)])`. | **Zero (`0 USDC`)** after the swap transaction executes (`20 USDC` permitted and immediately consumed in the same `multicall` tx). Before swap, expires at `deadline` (5 mins). | **100% Native Support **[V]** in standard MetaMask extension** (`eth_signTypedData_v4` + `eth_sendTransaction`). | Before broadcast: discard signature locally or increment USDC EIP-2612 nonce.<br>If submitted standalone: `USDC.approve(SwapRouter02, 0)`. | **EXCELLENT (Best 1-tx Swap Flow for Task 3, or Permit Variant).** Requires **zero prior on-chain `approve` gas tx** because USDC natively implements EIP-2612! Caveat: Uniswap calls Permit2 "Uniswap Permit", whereas EIP-2612 is token-native `USDC Permit`. |
| **(c) Plain Capped ERC-20 `approve` + Swap via `SwapRouter02` (No Permit)** | **1.** On-chain tx `USDC.approve(SwapRouter02, 20_000_000)`.<br>**2.** On-chain tx `SwapRouter02.multicall(deadline, [exactInputSingle(...), unwrapWETH9(...)])`. | **Zero (`0 USDC`)** after Tx 2 executes (`20 USDC` approved in Tx 1, `20 USDC` spent in Tx 2 $\rightarrow$ `0` remaining). If Tx 2 is cancelled, `20 USDC` allowance remains until revoked. | **100% Native Support **[V]** in standard MetaMask extension** on any EOA and any ERC-20 token (even tokens without EIP-2612). | Standard `USDC.approve(SwapRouter02, 0)` on-chain tx. | **VERY HIGH (Primary / Fallback for Task 3).** Simplest, most deterministic on-chain flow; zero off-chain signature phishing surface; works identically on Mainnet fork and custom test tokens. |
| **(d) ERC-7715 `wallet_requestExecutionPermissions` (`erc20-token-allowance` / `erc20-token-periodic`)** | User signs an ERC-7710 delegation via MetaMask's ERC-7715 permission UI granting a session account scoped caveats (`erc20TransferAmount` / `erc20PeriodTransfer`, `allowedTargets`, `timestamp` expiry). | Session key holds autonomous execution authority up to the remaining period/allowance cap until `expiry` or on-chain revocation. | **Partial / Gated **[V]**:** Requires MetaMask Smart Account (EIP-7702 / ERC-4337 upgrade), MetaMask extension $\ge\text{v13.23.0}$ (or Flask for some caveats), and a bundler/relayer. `wallet_revokeExecutionPermission` is not yet fully supported across all production builds **[V]**. | On-chain revocation via `DelegationManager.disableDelegation(...)` or `approvalRevocation` caveat enforcer (costs gas). | **POOR AS PRIMARY DEMO FLOW, STRONG AS REPORT DISCUSSION.** Handing a session key to our Python backend violates the spirit of the Eligibility Gate ("ensure that signing and execution remain under the user's control" per action) if used to bypass per-action user signing, and breaks on standard un-upgraded EOAs. |
| **(e) EIP-5792 `wallet_sendCalls` Atomic Batch (`approve` + `swap`)** | Single `wallet_sendCalls` JSON-RPC request containing `[ {to: USDC, data: approve(SwapRouter02, 20e6)}, {to: SwapRouter02, data: multicall(...)} ]` with `atomicRequired: true`. | **Zero (`0 USDC`)** — because `approve(20 USDC)` and `swap(20 USDC)` execute atomically in a single batch! Even if `swap` reverts, `approve` reverts too. | **Conditional **[V]**:** MetaMask supports `wallet_sendCalls` (`wallet_getCapabilities`), **but** for a standard EOA to execute an atomic batch, MetaMask prompts the user to **upgrade their EOA to a Smart Account via EIP-7702** **[V]**. On plain Anvil without MetaMask's 7702 delegator contracts/bundler configured, `wallet_sendCalls` may fail or prompt an unwanted 7702 upgrade. | No residual approval ever exists on-chain because the batch is atomic. | **GOOD PROGRESSIVE ENHANCEMENT.** Best UX when the user already has a smart account, **but dangerous if we encourage users to accept EIP-7702 upgrades** (see Option f). |
| **(f) Raw EIP-7702 Type-4 Transaction (`0x04` `authorization_list`)** | User signs `keccak256(0x05 || rlp([chain_id, address, nonce]))`, delegating their EOA's code pointer (`0xef0100 || address`) to a smart contract implementation. | **TOTAL ACCOUNT DELEGATION** until overwritten by a new Type-4 tx setting `address = 0x000...000`. | Supported in MetaMask post-Pectra for MetaMask's own `DeleGator` contract **[V]**; raw signing of arbitrary 7702 tuples is blocked/restricted in standard MetaMask UI. | Requires sending another Type-4 transaction delegating to `0x0000000000000000000000000000000000000000`. | **MUST BE BANNED IN OUR ACCESS LAYER.** As shown by Qi et al. (*EIP-7702 Phishing Attack*, arXiv:2512.12174), a single 7702 authorization grants persistent full-account control. An AI access layer must **never** request an EIP-7702 authorization. |

### 2.3 Concrete Recommendation: Primary + Fallback

1. **For Task 3 (Swap 20 USDC $\rightarrow$ ETH):**
   - **Primary Recommendation: Option (c) — Plain Capped `USDC.approve(SwapRouter02, 20_000_000)` + `SwapRouter02.multicall(deadline, [exactInputSingle, unwrapWETH9])`** (or **Option (b) `SwapRouter02.multicall` with `selfPermit` + `exactInputSingle` + `unwrapWETH9`** if demonstrating 1-tx gasless-approve swap).
   - **Why:** Option (c) works on 100% of EOA accounts in MetaMask on both Anvil Mainnet Fork and Sepolia without requiring any Permit2 bootstrap or EIP-7702 smart account upgrade. After Tx 2 completes, the residual allowance on `SwapRouter02` is **strictly `0 USDC`**.
   - **Fallback / Bonus Path:** Provide Option (b) (`selfPermit` via USDC native EIP-2612) as a toggleable "Single-Tx Swap via EIP-2612" mode so judges can see both a standard 2-step capped approve+swap and a 1-tx permit+swap.
2. **For Task 4 (Uniswap Permit Capped at 20 USDC):**
   - **Primary Recommendation: Option (a) — Permit2 `PermitSingle` via `eth_signTypedData_v4` (`amount = 20_000_000`, `spender = UniversalRouter`, `sigDeadline = now + 300s`, `expiration = now + 1800s`) paired with a strict policy rule that any Layer-1 `USDC.approve(Permit2, ...)` is ALSO capped at `20_000_000` (never unlimited).**
   - **Fallback:** Also support generating and verifying a **USDC Native EIP-2612 `Permit`** (`primaryType: "Permit"`, `verifyingContract: USDC`, `spender: SwapRouter02`, `value: 20_000_000`) and explicitly show the side-by-side comparison of **EIP-2612 vs Permit2** in the UI and report! This directly resolves Gap G3 ("Task 4 trap") and turns a potential rubric ambiguity into a showcase of deep Ethereum protocol engineering.

---

## 3. Ongoing-Permission & Rolling-Spend Ledger

Competitor teardowns (Track 1) revealed two critical industry flaws:
1. **MetaMask Agent Wallet (`@metamask/agent-wallet`)** explicitly admits: *"Signatures (for example, Permit2) are not included in the outflow calculation as of now"* **[V]** — allowing a compromised agent to bypass spend limits by signing Permit2/EIP-2612 permits.
2. **Privy Stateful Policies** update rolling counters *after* signing without atomic reservation, allowing concurrent requests to race past the spend cap **[V]**.

Our access layer fixes both via a local SQLite database (`permissions_and_spend.db`) using **Single-Threaded Serialized Execution + Atomic Reserve-Commit-Release** and **Signature-Inclusive Spend Accounting**.

### 3.1 SQLite Data Model (DDL)

```sql
-- 1. Ongoing On-Chain ERC-20 Approvals & Off-Chain Permits
CREATE TABLE ongoing_permissions (
    permission_id       TEXT PRIMARY KEY,          -- UUIDv4
    chain_id            INTEGER NOT NULL,          -- e.g., 1 or 11155111
    owner_address       TEXT NOT NULL,             -- EIP-55 checksummed user address
    permission_kind     TEXT NOT NULL CHECK (
        permission_kind IN ('ERC20_APPROVE', 'PERMIT2_ERC20_APPROVE', 'PERMIT2_SINGLE_SIG', 'EIP2612_PERMIT_SIG')
    ),
    token_address       TEXT NOT NULL,             -- e.g., USDC address
    token_symbol        TEXT NOT NULL,             -- e.g., 'USDC'
    token_decimals      INTEGER NOT NULL,          -- e.g., 6
    spender_address     TEXT NOT NULL,             -- e.g., AaveV3Pool, SwapRouter02, UniversalRouter, Permit2
    spender_label       TEXT NOT NULL,             -- e.g., 'Aave V3 Pool', 'Uniswap UniversalRouter'
    pre_existing_amount TEXT NOT NULL,             -- uint256 string read from chain before action
    authorised_amount   TEXT NOT NULL,             -- uint256 string (e.g., '100000000' for 100 USDC)
    current_onchain_amt TEXT NOT NULL,             -- Refreshed via RPC poll before/after every task
    permit_nonce        INTEGER,                   -- uint48 for Permit2 or uint256 for EIP-2612
    sig_deadline        INTEGER,                   -- Unix timestamp (off-chain signature submission deadline)
    allowance_expiry    INTEGER,                   -- Unix timestamp (NULL for indefinite ERC-20 approve; uint48 for Permit2)
    tx_hash_or_sig_hash TEXT NOT NULL,             -- 0x txHash (on-chain) or sha256(signature) (off-chain)
    status              TEXT NOT NULL CHECK (
        status IN ('RESERVED', 'ACTIVE', 'CONSUMED', 'EXPIRED', 'REVOKED', 'TAMPERED_MISMATCH')
    ),
    created_at          INTEGER NOT NULL,
    updated_at          INTEGER NOT NULL
);

-- 2. Rolling Spend Cap Ledger (Counts Transfers, Swaps, Approvals, AND Permits!)
CREATE TABLE spend_events (
    event_id            TEXT PRIMARY KEY,
    session_id          TEXT NOT NULL,
    prompt_id           TEXT NOT NULL,
    chain_id            INTEGER NOT NULL,
    owner_address       TEXT NOT NULL,
    recipient_or_spender TEXT NOT NULL,
    asset_address       TEXT NOT NULL,             -- 'NATIVE_ETH' or ERC-20 contract address
    asset_symbol        TEXT NOT NULL,
    amount_raw          TEXT NOT NULL,             -- uint256 as string
    exposure_kind       TEXT NOT NULL CHECK (
        exposure_kind IN ('DIRECT_TRANSFER', 'SWAP_IN', 'ERC20_APPROVE_DELTA', 'OFFCHAIN_PERMIT_SIG')
    ),
    state               TEXT NOT NULL CHECK (
        state IN ('RESERVED', 'COMMITTED', 'RELEASED_REJECTED', 'RELEASED_EXPIRED', 'CONSUMED_BY_SWAP')
    ),
    linked_permission_id TEXT,                     -- Deduplication link so Approve + immediate Swap isn't double-counted
    created_at          INTEGER NOT NULL,
    expires_at          INTEGER                    -- For permits: when unredeemed sig_deadline passes
);
```

### 3.2 How Rolling Spend Caps Count Signatures (Fixing the MetaMask Gap)

**Core Accounting Rule ("A Permit or Approval IS a Spend Exposure"):**
Let $W = 86400\text{ s}$ (24-hour rolling window). For each asset $T \in \{\text{ETH}, \text{USDC}\}$ and time window $w \in \{\text{Per-Tx}, \text{Per-Prompt}, \text{Per-Recipient-24h}, \text{Global-24h}\}$:

$$\text{TotalExposure}(T, w) = \sum_{e \in \text{Transfers/Swaps}(T, w)} \text{amt}(e) + \sum_{p \in \text{ActiveUnconsumedApprovals/Permits}(T, w)} \text{remaining\_allowance}(p)$$

1. **Why we deduplicate linked Approve $\rightarrow$ Swap pairs:**
   - Suppose the user's 24h USDC cap is `150 USDC`.
   - In Task 3, the user approves `20 USDC` to `SwapRouter02` (`ERC20_APPROVE_DELTA = +20 USDC`) and immediately swaps `20 USDC` (`SWAP_IN = 20 USDC`) consuming that exact allowance.
   - Because the swap consumes the `20 USDC` approval (`current_onchain_amt` drops from `20_000_000` to `0`), the net economic outflow + residual exposure is **`20 USDC`** (not `40 USDC`).
   - Conversely, in Task 4 (standalone 20 USDC Permit2 signature) and Task 5 (standalone 100 USDC Aave approval), the funds have *not* left the wallet yet, **but the spender now holds cryptographic authority to pull them**. Therefore, Task 4 adds `+20 USDC` and Task 5 adds `+100 USDC` to `TotalExposure(USDC, 24h)` immediately!
   - Together, Tasks 3 (`20 USDC`) + Task 4 (`20 USDC`) + Task 5 (`100 USDC`) = **`140 USDC` total 24h USDC exposure**.
2. **Atomic Reserve $\rightarrow$ Sign $\rightarrow$ Commit / Release Lifecycle:**
   - Before showing the HITL screen / calling MetaMask, the Executor acquires an exclusive `threading.Lock()` (`SIGN_SERIALIZATION_LOCK`) and inserts a `state = 'RESERVED'` row into `spend_events`.
   - If the new `RESERVED` row would push `TotalExposure(T, w)` above the cap configured in `policy.yaml` (e.g., `max_per_tx_usdc: 100_000_000`, `max_24h_usdc: 150_000_000`, `max_per_tx_eth: 50_000_000_000_000_000`), the Executor **rejects the action before MetaMask is ever invoked**.
   - If the user clicks "Deny" in HITL or "Reject" (`4001`) in MetaMask, the row transitions to `'RELEASED_REJECTED'`.
   - If signed and verified, the row transitions to `'COMMITTED'`.

### 3.3 On-Chain Allowance Sync & One-Click Revocation Flows

Before every task and on a "Permissions & Allowances" tab in our local UI, the backend queries on-chain state for all known `(token, spender)` pairs:
1. **Standard ERC-20 (`USDC` $\rightarrow$ `AaveV3Pool`, `SwapRouter02`, `Permit2`):**
   - Read: `USDC.allowance(user, spender)` (`0xdd62ed3e`).
   - **Revoke Flow:** Construct and send `eth_sendTransaction`:
     - `to`: `USDC`, `value`: `"0x0"`, `data`: `0x095ea7b3` + `abi.encode(spender, 0)`.
2. **Permit2 Internal Allowance & Unredeemed Signatures (`Permit2` $\rightarrow$ `UniversalRouter`):**
   - Read: `Permit2.allowance(user, USDC, UniversalRouter)` (`0x927da105`) $\rightarrow$ returns `(uint160 amount, uint48 expiration, uint48 nonce)`.
   - **Revoke Flow A — Instant Emergency Lockdown (If `PermitSingle` is already redeemed on-chain or active):**
     - Call `Permit2.lockdown(TokenSpenderPair[] approvals)` (`0x09c5eabe`) on `0x000000000022D473030F116dDEE9F6B43aC78BA3`:
       ```solidity
       struct TokenSpenderPair { address token; address spender; }
       // Sets Permit2 allowance(user, USDC, UniversalRouter).amount = 0 immediately
       ```
   - **Revoke Flow B — Invalidate Unredeemed Off-Chain `PermitSingle` Signature:**
     - If the user signed a `PermitSingle` (`nonce = N`) in Task 4 and wants to revoke it **before** `sigDeadline` expires so no one can submit it:
     - Call `Permit2.invalidateNonces(address token, address spender, uint48 newNonce)` (`0x3ff9c266`) with `newNonce = N + 1`.
   - **Revoke Flow C — Revoke Layer-1 ERC-20 Approval to `Permit2`:**
     - Call `USDC.approve(0x000000000022D473030F116dDEE9F6B43aC78BA3, 0)` (`0x095ea7b3`).

---

## 4. Browser-Page EIP-1193 Wallet-Method Allowlist & WebSocket Hardening

Because the browser page has direct access to `window.ethereum` (discovered via **EIP-6963** `window.addEventListener("eip6963:announceProvider", ...)`), the browser frontend acts as a **zero-trust Deterministic Signing Proxy**. Even if the Python LLM pipeline were completely compromised, the browser page enforces a strict, hardcoded method and parameter firewall before forwarding any call to `provider.request(...)`.

### 4.1 EIP-1193 Method Allowlist & Parameter Constraints

| EIP-1193 Method | Status | Strict Parameter Constraints Enforced in Browser JS *AND* Python Executor |
| :--- | :--- | :--- |
| `eth_requestAccounts` / `eth_accounts` | **ALLOWED** | Triggered only on session init / user connect button. Must select provider via EIP-6963 RDNS allowlist (e.g., `io.metamask`, `io.metamask.flask`, `com.brave.wallet`). |
| `eth_chainId` | **ALLOWED** | Read-only. Called **immediately before every `SIGN` request**. Must equal the pinned chain ID (`0x1` / `0x7a69` for Anvil fork, or `0xaa36a7` for Sepolia). |
| `wallet_switchEthereumChain` | **ALLOWED (Restricted)** | `params[0].chainId` **MUST** be in `{"0x1", "0x7a69", "0xaa36a7"}`. Switching to any unlisted chain ID is rejected. |
| `eth_sendTransaction` | **ALLOWED (Gated)** | Requires valid single-use `hitl_approval_token`. Constraints:<br>1. `from` == active connected account.<br>2. `chainId` == pinned `chainId`.<br>3. **Case A (Native ETH transfer):** `data == "0x"`, `value <= MAX_ETH_WEI` (`0x2386f26fc10000` for Task 2 or policy cap), `to != 0x0`.<br>4. **Case B (Contract call):** `to` $\in$ `ALLOWLISTED_CONTRACTS[chainId]` (`USDC`, `SwapRouter02`, `UniversalRouter`, `Permit2`), `value == "0x0"` (unless WETH wrap), `data[0:10]` (4-byte selector) $\in$ `ALLOWLISTED_SELECTORS[to]`. For `0x095ea7b3` (`approve`), decoded `spender` $\in$ `ALLOWLISTED_SPENDERS` and decoded `amount <= MAX_APPROVE_CAP` (explicitly reject `amount == 2^256 - 1`).<br>5. Must **NOT** contain `authorizationList` (EIP-7702 Type-4 field). |
| `eth_signTypedData_v4` | **ALLOWED (Gated)** | Requires valid single-use `hitl_approval_token`. Constraints:<br>1. `params[0]` == active connected account.<br>2. `params[1]` parsed as JSON: `domain.chainId == int(pinned_chainId)`.<br>3. `(domain.name, domain.verifyingContract, primaryType)` $\in$ `{ ("Permit2", 0x000000000022D473030F116dDEE9F6B43aC78BA3, "PermitSingle"), ("USD Coin"|"USDC", USDC_ADDR, "Permit") }`.<br>4. `types` schema must **exactly match** the canonical `PermitSingle` or EIP-2612 `Permit` type definitions (no extra/aliased fields).<br>5. `message.spender` $\in$ `ALLOWLISTED_SPENDERS`.<br>6. `amount`/`value` $\le$ policy cap; `sigDeadline` $\le \text{now} + 600$; `expiration` $\le \text{now} + 1800$. |
| `wallet_getCapabilities` / `wallet_getCallsStatus` | **ALLOWED (Read)** | Read-only EIP-5792 capability inspection. |
| `wallet_sendCalls` | **OPTIONAL (Disabled by default)** | If enabled for Smart Accounts: every element in `calls[]` must individually pass all `eth_sendTransaction` constraints above, `chainId` must match pinned chain, and any call triggering an EIP-7702 upgrade on a plain EOA is blocked. |

### 4.2 Strictly Banned EIP-1193 Methods (Hard Reject in Both Python & Browser JS)

| Banned Method / Feature | Why It Is Banned |
| :--- | :--- |
| `eth_sign` | **Raw 32-byte digest signing.** Allows blind signing of arbitrary transaction hashes or EIP-712 digests without domain separation. |
| `personal_sign` (EIP-191) | Banned by default across all 5 demo tasks. Specifically, any `personal_sign` of a 32-byte hex string (`/^0x[0-9a-fA-F]{64}$/`) or non-ASCII payload is unconditionally blocked. (If SIWE is ever needed, only strict EIP-4361 ASCII grammar bound to `localhost` is permitted). |
| `eth_signTypedData`, `eth_signTypedData_v1`, `eth_signTypedData_v3` | Legacy typed-data versions with weaker/inconsistent array and struct hashing; only `_v4` is permitted. |
| `wallet_addEthereumChain` (EIP-3085) | **Attacker RPC Injection Vector.** A malicious prompt could trick the agent into adding a chain ID with an attacker-controlled `rpcUrls: ["https://evil-rpc.com"]`, hijacking all subsequent reads/broadcasts and leaking IP/metadata. |
| `wallet_requestExecutionPermissions` / `wallet_grantPermissions` (ERC-7715) | Banned from agent-initiated invocation so a prompt injection can never grant an autonomous session key or recurring allowance behind the scenes. |
| **EIP-7702 Type-4 `authorizationList` / `0x05` Tuple Signing** | Grants persistent smart-contract code delegation over the user's EOA (arXiv:2512.12174). Unconditionally blocked. |
| `setApprovalForAll(address,bool)` (`0xa22cb465`) & `increaseAllowance(address,uint256)` (`0x39509351`) | Selector-banned inside `eth_sendTransaction` `data` check (`increaseAllowance` chains can bypass static per-tx approval checks). |
| `wallet_watchAsset`, `wallet_registerOnboarding`, `wallet_installSnap`, `wallet_invokeSnap` | Prevents UI spoofing (fake token registration) and arbitrary MetaMask Snap installation/execution. |

### 4.3 ChainID Pinning & Local WebSocket Bridge Security (Fixing Gap G7)

1. **Pre-Flight ChainID Pinning (`assertChainId`):**
   - Every signing request in the browser executes:
     ```ts
     const currentChainHex = await provider.request({ method: "eth_chainId" });
     if (BigInt(currentChainHex) !== BigInt(PINNED_CHAIN_ID)) {
       throw new SecurityError(`Chain mismatch: wallet is on ${currentChainHex}, expected ${PINNED_CHAIN_ID}`);
     }
     ```
   - Additionally, `provider.on("chainChanged", ...)` and `provider.on("accountsChanged", ...)` listeners immediately invalidate any pending HITL approval in the UI if the user switches networks or accounts mid-prompt.
2. **WebSocket Transport Hardening (`127.0.0.1` + Origin + Ephemeral CSRF Token + CSP):**
   - Serve the UI over `http://127.0.0.1:<port>` (never `file://`, which has `Origin: null` and inconsistent extension injection).
   - Reject any HTTP/WS request where `Host != "127.0.0.1:<port>"` (defeats DNS rebinding) or `Origin != "http://127.0.0.1:<port>"` (defeats cross-site WebSocket hijacking from other open browser tabs).
   - At server startup, generate a 256-bit random `WS_SESSION_TOKEN` injected only into the local HTML page response; require `X-Session-Token` on WebSocket upgrade.
   - Enforce HTTP response header `Content-Security-Policy: default-src 'self'; script-src 'self'; connect-src 'self' ws://127.0.0.1:<port>; object-src 'none'; frame-ancestors 'none'` and render all LLM/untrusted strings exclusively via `element.textContent` (zero `innerHTML`), eliminating XSS $\rightarrow$ `window.ethereum` escalation.

---

## 5. RPC & Network Privacy Analysis

### 5.1 "Who Sees What" Per-Task Matrix

| External Party / Component | Task 1: ETH + USDC Balance | Task 2: Send 0.01 ETH | Task 3: Swap 20 USDC $\rightarrow$ ETH | Task 4: Permit2 20 USDC (`eth_signTypedData_v4`) | Task 5: Approve 100 USDC to Aave | Optional WebSearch / ENS Lookup |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **1. Core LLM Runtime (Local `llama.cpp` / Ollama)** | Sees pseudonymized prompt (`wallet_address_1`); never sees real address or balance (balance returned to deterministic scheduler). | Sees `person_1` / `wallet_address_1` and `amount_1` (or `0.01 ETH`); **0 external network leaks**. | Sees swap intent & placeholders; **0 external network leaks**. | Sees permit intent & placeholders; **0 external network leaks**. | Sees approve intent & placeholders; **0 external network leaks**. | Sees sanitized `<websearch_untrusted>` text with PII/keys stripped. |
| **2. Backend Read/Sim RPC** *(Local Anvil vs Remote Alchemy/Infura)* | Sees IP (if remote), `user_address`, and that user queried ETH + `USDC.balanceOf(user)` at timestamp $t$. **(Hidden if Local Anvil / Local Node)**. | Sees `eth_getCode(to)`, `eth_estimateGas`, `eth_getTransactionCount(from)`. Links `from` and `to` before broadcast if remote. | Sees `QuoterV2` `eth_call` (`20 USDC -> WETH`), `USDC.allowance`, and `eth_call` swap simulation. | Sees `Permit2.allowance(user, USDC, UniversalRouter)` and `USDC.allowance(user, Permit2)` reads. | Sees `USDC.allowance(user, AaveV3Pool)` and simulated `approve` call. | Sees `eth_call` to ENS Universal Resolver (`namehash` of queried `.eth` name). |
| **3. MetaMask Extension's Internal RPC & Telemetry** *(Infura + Blockaid / Security Alerts + Token Auto-Detect)* **[V]** | On wallet unlock/connect, MetaMask queries its configured RPC (default **Consensys Infura**) for account balance, nonce, token balances, and gas estimates **[V]**. | MetaMask sends `{from, to, value, data, chainId}` to **Blockaid / MetaMask Security Alerts API** (if enabled) for pre-sign simulation, and broadcasts signed tx via **MetaMask's configured RPC** **[V]**. | Sends swap calldata + `user_address` to MetaMask RPC + Blockaid simulation API; broadcasts via MetaMask RPC. | Sends EIP-712 `PermitSingle` payload (`domain`, `message`, `user_address`) to Blockaid signature scanning API (if enabled) **[V]**; **does NOT broadcast to chain**. | Sends `approve` tx payload to MetaMask RPC + Blockaid simulation API; broadcasts via MetaMask RPC. | None (ENS resolved by Python backend, not MetaMask). |
| **4. Swap Quote Source** | None | None | **Zero third-party API leak:** We query on-chain `Uniswap V3 QuoterV2` (`0x61fF...B21e`) via `eth_call` on our RPC, **not** Uniswap Labs' centralized Routing API (`api.uniswap.org`) or 0x/1inch APIs! | None | None | None |
| **5. Tor Exit Node & Target Websites** | None | None | None | None | None | Tor hides user IP from website; Tor exit sees target URL/HTTP request (use HTTPS only); `WalletRead -> WebSearch` taint rule guarantees wallet addresses/balances never enter URLs. |
| **6. Public Ethereum Mempool & Blockchain** | **Nothing.** | `from`, `to`, `0.01 ETH`, gas, nonce, timestamp (public forever). | `from`, `20 USDC` in, `ETH` out, `amountOutMinimum` (slippage), pool, timestamp (public forever). | **Nothing at sign time.** (Public only when redeemed in a swap tx). | `from`, `spender = AaveV3Pool`, `amount = 100 USDC`, timestamp (public forever). | **Nothing** (read-only). |

### 5.2 Critical Operational Note: Reconfiguring MetaMask's Own RPC & Telemetry

Even if our Python backend uses a local node or Tor, **the MetaMask browser extension uses its own internal network configuration** for `eth_sendTransaction`, nonce lookup, gas estimation, and Blockaid threat scanning **[V]**.
- **For Local Anvil (Mainnet Fork, `chainId: 1` or `31337`):** Configure the network RPC URL inside MetaMask to `http://127.0.0.1:8545`.
- **For Live Sepolia / Mainnet Privacy:**
  1. Point MetaMask's network RPC to the local proxy (`http://127.0.0.1:8546`, which our backend routes via Helios + Tor/RPC proxy).
  2. Document the trade-off of MetaMask's built-in **Security Alerts (Blockaid)**, **Phishing Detection**, and **Token Autodetection** in Settings $\rightarrow$ Security & Privacy: leaving Blockaid ON provides a second independent pre-sign scanner (defense-in-depth), but sends the unsigned payload to Consensys/Blockaid servers; turning it OFF keeps all pre-sign simulation strictly inside our local Anvil/Python verifier.

### 5.3 Evaluation of RPC Privacy Architectures

| Architecture | Integrity (Can RPC lie about state/balances?) | Metadata Privacy (Does RPC learn IP + queried addresses?) | Latency / Resource Cost | Verdict for Our System |
| :--- | :--- | :--- | :--- | :--- |
| **1. Local Anvil (Mainnet Fork at Pinned Block)** | **High** (local EVM execution; pinned state root). | **Local reads/writes stay 100% on `127.0.0.1`.** *Caveat:* On cache misses for uncached storage slots, Anvil queries the upstream fork RPC URL (leaking the queried address/slot to the fork RPC provider, though not the user's intent or off-chain signatures). | $< 5\text{ ms}$ local calls; $\sim 100\text{ MB}$ RAM. | **Primary Demo & Reproducible Test Environment.** Pre-warm storage slots for demo addresses in test setup so 0 upstream queries occur during live execution. |
| **2. Helios Light Client (a16z)** **[V]** | **Cryptographically Verified.** Syncs beacon-chain sync-committee signatures and verifies EIP-1186 `eth_getProof` Merkle-Patricia Trie proofs against verified state roots **[V]**. Defeats lying RPCs ("trust me, bro" balance spoofing). | **DOES NOT HIDE QUERIES.** Helios still calls `eth_getProof(address, storageKeys, block)` and `eth_call` against an untrusted execution RPC **[V]**. That execution RPC sees **your IP address (unless over Tor), the exact `user_address` and storage slots (`USDC.balanceOf`, `allowance`) you query, and the exact timing!** | $2\text{–}5\text{ s}$ initial sync; $+100\text{–}300\text{ ms}$ per proof verification; lightweight RAM. | **Include as Verifiable Read Layer**, and explicitly state in the report: *"Helios solves state integrity (verifiability), NOT query privacy; to hide IP linkage, Helios's upstream execution RPC must be routed over Tor/Arti."* |
| **3. Tor / Arti SOCKS5 Proxy for RPC** | None (trusts RPC response unless paired with Helios). | **Hides IP address** (unlinks home/campus IP from wallet addresses). However, if all queries in a session go over the same Tor circuit or query the same `user_address`, the RPC provider still links the **wallet's address graph** (`user_address` $\leftrightarrow$ `recipient` $\leftrightarrow$ `ENS name`). | $+300\text{–}900\text{ ms}$ per RPC call; some RPCs Cloudflare-block Tor exits. | **Combine with Helios + Per-Task Circuit Isolation** for remote testnet/mainnet RPC calls. |
| **4. Multi-Provider Rotation (e.g. dRPC, Alchemy, Infura, LlamaNodes)** | Cross-checking $k$-of-$n$ providers detects equivocation without full proofs. | **Spreads metadata across multiple providers** if split by task (e.g., Provider A for ENS `eth_call`, Provider B for `QuoterV2` quote, Provider C for tx broadcast), **but** naïve rotation of `eth_getBalance(user_address)` leaks `user_address` + IP to *more* parties instead of fewer! | Low latency; zero local disk cost. | **Use Purpose-Split Routing (only over Tor):** Send address-less queries (`QuoterV2` pool quotes, gas prices) to Provider A, and user-specific queries (`balanceOf`) to Provider B over a separate Tor circuit. |
| **5. Local Full Node (Reth / Geth + Lighthouse)** | **Maximum** (full local validation). | **Maximum Read Privacy** (zero read leakage; `eth_call`, `eth_getBalance`, ENS resolution, and simulation never leave disk). Broadcast still reveals tx to P2P peers unless sent via Tor/Dandelion++. | $\sim 2\text{ TB}$ NVMe SSD + hours to sync. | **Gold Standard for Self-Sovereignty** (supported via `ETH_RPC_URL=http://127.0.0.1:8545`), but exceeds hackathon judge laptop budget for reproduction. |
| **6. EF "Reads" Team PIR (Private Information Retrieval)** **[V]** | Paired with light client state root. | **Cryptographic Query Privacy:** Client fetches state/storage records (via schemes like *Plinko, RMS24, VIA, Sharded PIR* researched by the EF Reads team at `reads.ethereum.foundation`) such that the server learns **zero information** about which address or storage slot was queried **[V]**. | High bandwidth/compute overhead; experimental middleware today **[V]**. | **Cite in Report** as the long-term CROPS-native cryptographic solution to the Helios `eth_getProof` metadata leak. |

---

## 6. zk-API Unlinkability Analysis (Answering the Problem Statement Hint)

> **Problem Statement Hint:** *"Take [zk-API's](https://blog.ethereum.org/2026/10/01/introducing-zkapi) proposed unlinkable payments as a starting point. Under what assumptions does that unlinkability hold, what could still connect requests in practice, and what additional protections would be needed for prompt content, identity, and communication patterns?"*

### 6.1 How zk-API Works (Mechanism Breakdown)

Based on the Ethereum Foundation dAI Team's specification ([blog.ethereum.org/2026/10/01/introducing-zkapi](https://blog.ethereum.org/2026/10/01/introducing-zkapi) by Vittorio Rivabella / Open Anonymity Project, and Davide Crapis & Vitalik Buterin's [ethresear.ch ZK-API Usage Credits](https://ethresear.ch/t/zk-api-usage-credits-llms-and-beyond/24104)) **[V]**:

1. **On-Chain Credit Deposit:** A user deposits ETH/USDC into `ZkApiVault` (Mainnet `0x4386...c81fe` / Sepolia `0x49fa...7590f` **[V]**), inserting a note commitment $C_0 = \text{Poseidon}(\text{secret}, \text{balance}, \dots)$ into a 32-level append-only Merkle tree.
2. **Off-Chain Zero-Knowledge Budget Proof:** To start an inference session, the local client (`zkapi-clientd`) generates a **Groth16 proof over BN254** (using Poseidon hashes, Baby-JubJub note-bound commitments, and Schnorr-signed balances) proving that an unspent note in the Merkle tree (or a valid Schnorr-signed balance state) has sufficient balance to cover a session dollar cap $B$, while revealing a deterministic **nullifier** $N_i$ (preventing double-spending via a nullifier chain) and **not revealing which deposit leaf $C_0$ or identity owns the note** **[V]**.
3. **Ephemeral API Key Minting:** The zkAPI server verifies the Groth16 proof off-chain (no on-chain gas per session) and issues a **short-lived, dollar-capped ephemeral API key** $k_i$ (e.g., an OpenRouter key) held only in client RAM **[V]**.
4. **Direct Provider Inference & Metered Settlement:** In runtime-key mode, prompts go directly from the user's device to the AI inference provider using $k_i$ (so the zkAPI payment server never sees prompt text). At session expiry, the provider signs a metered usage receipt $u_i \le B$; the zkAPI server settles $u_i$ and returns the unused reservation $B - u_i$ as a fresh signed balance bound to the user's note. Users can withdraw remaining funds on-chain or execute a trustless **concession/escape exit** on `ZkApiVault` if the zkAPI server disappears **[V]**.

### 6.2 Formal-ish Statement of Unlinkability & Exact Assumptions ($A_1\text{–}A_8$)

Let $\mathcal{D} = \{d_1, \dots, d_m\}$ be the set of on-chain deposits in `ZkApiVault`, and let $\mathcal{S} = \{s_1, \dots, s_n\}$ be off-chain inference sessions executed using ephemeral keys $\{k_1, \dots, k_n\}$. Let $\text{View}_{\text{Adv}}$ denote the joint observation of a polynomial-time adversary $\mathcal{A}$.

**Unlinkability Property:**
1. **Deposit-to-Session Unlinkability:** For any deposit $d \in \mathcal{D}$ and session $s_i \in \mathcal{S}$, the adversary's posterior probability $P(\text{Deposit}(s_i) = d \mid \text{View}_{\text{Adv}})$ is negligibly close to the uniform prior $\frac{1}{|\mathcal{D}_{\text{active}}|}$ over the active anonymity set of eligible deposits:
   $$\left| \Pr[\text{Deposit}(s_i) = d \mid \text{View}_{\text{Adv}}] - \frac{1}{|\mathcal{D}_{\text{active}}|} \right| \le \text{negl}(\lambda)$$
2. **Cross-Session Unlinkability:** For any two distinct sessions $s_i, s_j \in \mathcal{S}$ ($i \neq j$), the adversary cannot distinguish whether $\text{User}(s_i) = \text{User}(s_j)$ or $\text{User}(s_i) \neq \text{User}(s_j)$ with advantage better than $\text{negl}(\lambda)$ beyond base-rate priors.

**This property holds ONLY under the conjunction of eight explicit assumptions:**
- **$A_1$ (Cryptographic Soundness, Zero-Knowledge & Honest Trusted Setup):** Groth16 over BN254 is zero-knowledge and knowledge-sound, Poseidon is collision/preimage-resistant, and the Groth16 CRS toxic waste was destroyed. *(Note: The `ethereum/zkapi` repository README explicitly warns that the committed development keys come from a single-party setup while the multi-party ceremony is pending **[V]** — if the setup party is dishonest, soundness fails).*
- **$A_2$ (Non-Trivial Uniform Anonymity Set $|\mathcal{D}_{\text{active}}| \gg 1$):** There are many concurrent honest users depositing standardized denominations and waiting sufficient mixing intervals before spending or withdrawing.
- **$A_3$ (Non-Collusion Between Payment Server and Inference Provider):** The zkAPI server (which observes proof verification time $t_{\text{auth}}$, session budget cap $B_i$, and settled dollar spend $u_i$) and the AI inference provider (which observes ephemeral key $k_i$, prompt text $P_i$, token counts, and request timestamps $t_{\text{req}}$) do not share logs or belong to the same subpoena/adversary domain.
- **$A_4$ (No Ephemeral Key Reuse Across Unlinkable Units):** A fresh proof and fresh ephemeral key $k_i$ are minted for every independent task/conversation. *(Within a single session sharing $k_i$, all requests are trivially linked by the provider **[V]**).*
- **$A_5$ (Anonymous, Uncorrelated Network Transport):** Each session's proof submission to the zkAPI server and prompt transmission to the inference provider traverse independent anonymous network circuits (e.g., Tor with per-session circuit isolation or a mixnet) with no IP, TLS session ticket, or latency fingerprint correlation.
- **$A_6$ (Quantized / Non-Identifying Spend & Withdrawal Amounts):** Session reservation budgets $B_i$, actual metered deductions $u_i$, and on-chain withdrawal remainders do not carry unique dollar/cent entropy that fingerprints the note balance transition.
- **$A_7$ (Zero-Entropy / Sanitised Prompt Content & Side Channels):** The prompt distribution $P_i$, output token lengths, and KV-cache prefix timings are statistically independent of the user's persistent identity, wallet addresses, and prior sessions.
- **$A_8$ (Unlinked On-Chain Funding & Withdrawal Graph):** The Ethereum address funding `ZkApiVault` and the address receiving withdrawals are not linked via prior on-chain history (ENS, CEX KYC withdrawal, gas funding) or leaked to the same RPC provider used during wallet execution.

### 6.3 Threat Table: What Still Links Requests in Practice & How Our Design Mitigates Each

| Linking Channel | Broken Assumption | How the Attack Links Requests in Practice | What Our Access-Layer Design Adds to Close the Leak |
| :--- | :--- | :--- | :--- |
| **1. Network IP & Transport Fingerprinting** | Breaks $A_5$ | If the client sends zkAPI proofs or provider API calls from a static residential/campus IP, both the zkAPI gateway and OpenRouter/provider trivially link all sessions by IP **[V]**. | **1. Local-First LLM Default:** Core planner (`llama.cpp` / Ollama 3B–8B) runs 100% locally ($0$ network traffic).<br>**2. Tor Per-Session Circuit Isolation:** Any remote call (websearch or optional zkAPI remote fallback) uses a fresh Tor SOCKS5 credential (`SessionID` $\rightarrow$ isolated Tor stream). |
| **2. Prompt Content Fingerprinting (PII, Addresses, Writing Style, History)** | Breaks $A_7$ | As the zkAPI blog explicitly notes **[V]**, if a user sends their Ethereum address (`0x71C...`), contact names ("Alice"), or multi-turn history in prompts, the inference provider links every session by content regardless of ZK payments. | **1. Deterministic Preprocessor + Pseudonymizer (Modules 3–4):** Strips BIP-39 seeds & hex keys; replaces all names (`person_1`), addresses (`wallet_address_1`), and amounts (`amount_1`) with **per-request randomized/renumbered placeholders**.<br>**2. Context Minimization & Canonical Rewriting:** Remote fallback only receives a canonicalized, single-turn schema task (never raw conversation history or `<doc>` dumps). |
| **3. Ephemeral Key Reuse Across Tasks** | Breaks $A_4$ | `zkapi-clientd` reuses one short-lived key across a session to amortize proof generation; every prompt sharing $k_i$ is 100% linked at the provider **[V]**. | **Per-Task Ephemeral Key Policy:** If remote inference is invoked, bind at most **one** pseudonymized planning call to an ephemeral key $k_i$, then discard $k_i$. |
| **4. Timing Correlation & Payment Server $\leftrightarrow$ Provider Collusion** | Breaks $A_3, A_5$ | Client requests key $k_i$ from zkAPI server at $t_0$ and sends prompt to OpenRouter at $t_0 + 50\text{ ms}$; session closes at $t_1$ with exact metered cost $\$0.00437$. Colluding server + provider join logs on $(t_0, t_1, u_i)$. | **Decoupled Pre-Minting + Jitter:** Pre-fetch ephemeral keys ahead of time with randomized exponential delay $\Delta t \sim \text{Exp}(\lambda)$ before sending the inference query; quantize session budgets to fixed buckets. |
| **5. Token Count, Latency & Prefix-Cache Side Channels (Espejel Critique)** | Breaks $A_7$ | Even against an observer who only sees encrypted frame sizes or settlement receipts, exact input/output token counts, Time-To-First-Token (TTFT), and vLLM prefix-cache hits (`CVE-2025-46570`) fingerprint specific system prompts and tool schemas **[V]**. | **Token Bucket Padding & Fixed `max_tokens`:** Pad outgoing prompts with deterministic dummy comment tokens to fixed power-of-two bucket lengths ($256, 512, 1024$ tokens) and disable token streaming (`stream: false`) on remote calls. |
| **6. On-Chain Deposit / Withdrawal & Dust Correlation** | Breaks $A_2, A_6, A_8$ | User deposits `13.37 USDC` from `alice.eth` into `ZkApiVault`, spends `0.4219 USDC` on inference, and withdraws `12.9481 USDC` ("Unused fee allowance and dust remain public" — zkAPI README **[V]**). Furthermore, executing the on-chain tx revealed immediately after the prompt links the prompt timestamp to the Ethereum tx timestamp! | **Fixed-Denomination Guidance + Broadcast Delay Option:** Warn users when funding from an ENS-linked address; never execute wallet RPC reads and remote LLM calls through the same unproxied network identity. |

---

## 7. "Public Disclosure Preview" Specification (HITL Screen)

To satisfy the rubric requirement (*"Since public transactions reveal some information by design, explain what your chosen task makes public and how your system prevents any unnecessary disclosure"*), every HITL Prepare screen renders a mandatory **"PUBLIC BLOCKCHAIN DISCLOSURE PREVIEW"** panel alongside the **Provenance-Tagged Intent Diff**.

### 7.1 Mandatory UI Fields on the HITL Screen (All Tasks)

1. **Action Authority Badge:** `READ (No Signature)` | `PREPARE (Simulated Only)` | `SIGN (Requires MetaMask Confirmation)`
2. **Parameter Table with Provenance Badges:**
   - Every field (`Action`, `Recipient / Spender`, `Asset`, `Amount / Cap`, `Slippage / Expiry`, `Network`) shows:
     - **Full 42-character EIP-55 address** (never truncated `0x1234...abcd`, with first 6 and last 4 characters bolded in high-contrast monospace + address-book badge `[Verified Contact: Bob]` or `[WARNING: First-Time Recipient]` / `[CRITICAL: Lookalike Prefix/Suffix Match!]`).
     - **Cryptographic Provenance Tag:** `[Source: <user> typed]` (Green) vs `[Source: <address_book>]` (Blue) vs `[Source: <doc> / <paste> / <web>]` (Red — blocked for sign parameters unless explicitly overridden via multi-step confirmation).
3. **"What Becomes Permanently Public On-Chain" vs "What Our Access Layer Kept Private" Split Panel:**

| Task | Panel A: Permanently Public on Ethereum (`chainId`) | Panel B: Kept Strictly Local / Stripped by Access Layer |
| :--- | :--- | :--- |
| **Task 1: ETH + USDC Balance** | **NOTHING (`0 bytes` on-chain).** No transaction or signature is created. | • Your wallet address & balances were **hidden from the LLM** (replaced with `wallet_address_1` / `balance_output_1`).<br>• Read via local Anvil / Helios (not leaked to web search). |
| **Task 2: Send 0.01 ETH** | • **Sender:** `0x<FullUserAddress>`<br>• **Recipient:** `0x<FullRecipientAddress>`<br>• **Amount:** `0.010000000000000000 ETH`<br>• **Calldata:** `0x` *(Empty — 0 bytes)*<br>• **Metadata:** Block timestamp, gas price, sender nonce. | • **Payment Reason / Memo ("why"):** Stripped from `tx.data` (`0x`) and saved only locally.<br>• **Recipient Name ("Bob"):** Kept in local `Dict`; never sent on-chain or to external APIs. |
| **Task 3: Swap 20 USDC $\rightarrow$ ETH** | • **Trader & Recipient:** `0x<FullUserAddress>`<br>• **Sold:** `20.000000 USDC` (`0xA0b8...eB48`)<br>• **Minimum Bought:** `<amountOutMin> ETH` *(reveals your $0.5\%$ max slippage tolerance to mempool observers)*<br>• **Router & Pool:** `SwapRouter02` (`0x68b3...Fc45`), `USDC/WETH 0.05%`<br>• **Deadline:** `<UnixTimestamp>` (`now + 300s`). | • **Quote Lookup:** Computed via on-chain `QuoterV2` (`eth_call`), **not** sent to centralized Uniswap/0x quote REST APIs.<br>• **Residual Allowance after Swap:** `0.00 USDC` (exact 20 USDC consumed). |
| **Task 4: Uniswap Permit2 ($\le 20\text{ USDC}$)** | **At Signing Time: NOTHING on-chain** *(Off-chain EIP-712 signature only)*.<br>**When Redeemed in a Swap:**<br>• **Owner:** `0x<FullUserAddress>`<br>• **Token & Cap:** `USDC`, capped at **`20.000000 USDC`** (NOT unlimited)<br>• **Spender:** `UniversalRouter` (`0x66a9...A8Af`)<br>• **Sig Deadline / Allowance Expiry:** `<now+5m>` / `<now+30m>`, `nonce: <N>`. | • **Blocked Unlimited Default:** Prevented Uniswap's default `2^256 - 1` (`Unlimited`) approval.<br>• **Bounded Window:** Allowance expires in 30 minutes (not 30 days/forever).<br>• **Counted in Spend Cap:** `20 USDC` immediately reserved in your 24h Rolling Spend Ledger. |
| **Task 5: Approve 100 USDC to Aave V3** | • **Owner:** `0x<FullUserAddress>`<br>• **Spender:** `Aave V3 Pool` (`0x87870Bca3F3fD6335C3F4ce8392D69350B4fA4E2`)<br>• **New Standing Allowance:** **`100.000000 USDC`** *(replaces prior allowance of `<X> USDC`)*<br>• **Duration:** **Indefinite on-chain state** until supplied to Aave or revoked (`approve(0)`). | • **Blocked Unlimited Approval:** Enforced exact `100,000,000` raw units (`0x05f5e100`) instead of `MAX_UINT256`.<br>• **Tracked in Ledger:** Added to Ongoing-Permission Ledger with 1-click `Revoke (Approve 0)` button. |

---

## 8. Prioritized Implementation Checklist

### P0 — Eligibility, Cryptographic Binding & Attack-Surface Closure (Build First)
- [ ] **1. Local WebSocket Hardening & EIP-6963 Browser Proxy (`frontend/` + `backend/ws_server.py`):**
  - Bind HTTP/WS strictly to `127.0.0.1`; enforce `Host` + `Origin` checks + per-session `WS_SESSION_TOKEN`; add strict `Content-Security-Policy` and `textContent`-only rendering.
  - Discover MetaMask via **EIP-6963** (`eip6963:announceProvider`); implement the hardcoded EIP-1193 Method Allowlist (banning `eth_sign`, `personal_sign`, `wallet_addEthereumChain`, EIP-7702 authorizations, and `setApprovalForAll`) and pre-flight `eth_chainId` pinning.
- [ ] **2. Deterministic Calldata / EIP-712 Decoder & Pre-Sign Verifier (`backend/verifier.py`):**
  - Decode raw transaction `to`, `value`, `data` (including recursive unwrapping of `SwapRouter02.multicall(deadline, bytes[])`) and EIP-712 `PermitSingle` / `Permit` JSON (`domain`, `types`, `primaryType`, `message`).
  - Verify contract & selector allowlists, exact spending caps ($\le 20\text{ USDC}$ swap/permit, $== 100\text{ USDC}$ Aave approve, zero `MAX_UINT256`), slippage $\le 50\text{ bps}$ via on-chain `QuoterV2` (`0x61fFE014bA17989E743c5F6cB21bF9697530B21e`), bounded deadlines, and address-poisoning lookalike checks.
- [ ] **3. Post-Sign Verification & Serialized Execution Lock (`backend/executor.py`):**
  - Enforce `SIGN_SERIALIZATION_LOCK` (at most one active signing request at a time; idempotency keys per DAG node).
  - For `eth_sendTransaction`: fetch broadcast tx & receipt via `eth_getTransactionByHash(txHash)` / `eth_getTransactionReceipt(txHash)`, verify `ecrecover` and compare actual `Approval`/`Transfer` values against `approved_payload_hash` (detecting if the user edited the spending cap in MetaMask's popup).
  - For `eth_signTypedData_v4`: compute EIP-712 struct hash locally in Python and verify `ecrecover(digest, sig) == user_address`.
- [ ] **4. Deterministic Provenance & Capability Taint Enforcement (`backend/provenance.py`):**
  - Tag every pseudonymized entity (`person_k`, `wallet_address_k`, `amount_k`) in `Dict` with its extraction segment (`<user>`, `<paste>`, `<doc>`, `<websearch_untrusted>`) using per-request randomized XML delimiter tokens.
  - Block any `SIGN`-class node whose recipient, spender, or amount placeholder did not originate from `<user>` (or a structured out-of-band clarification widget).
  - Enforce `CONFIDENTIAL_WALLET_READ` $\not\rightarrow$ `WEBSEARCH` taint rule in the DAG validator.
- [ ] **5. Structured Audit Trace & Redacted Egress Ledger (`backend/audit_trace.py`):**
  - Log every stage per request (`raw_prompt_redacted` $\rightarrow$ `pseudonymized_prompt` $\rightarrow$ `llm_plan` $\rightarrow$ `decoded_intent` $\rightarrow$ `simulation_result` $\rightarrow$ `hitl_approved_hash` $\rightarrow$ `signed_tx_or_sig` $\rightarrow$ `post_sign_verification` $\rightarrow$ `egress_calls[]`) to JSON/Markdown for the submission deliverables, running the BIP-39 2048-word sliding-window and hex private-key scrubber at both ingress and egress sinks.

### P1 — Ongoing Permissions, State Machine & HITL Disclosure UI (Build Second)
- [ ] **6. Ongoing-Permission & Rolling-Spend SQLite Ledger (`backend/ledger.py`):**
  - Implement `ongoing_permissions` and `spend_events` tables with `RESERVED` $\rightarrow$ `COMMITTED` / `RELEASED` atomic state transitions.
  - Count Permit2 `PermitSingle` signatures and ERC-20 approvals inside the 24h rolling spend cap (with deduplication when an approval is immediately consumed by a linked swap).
  - Build one-click **Revoke** actions: `USDC.approve(spender, 0)` (`0x095ea7b3`), `Permit2.lockdown` (`0x09c5eabe`), and `Permit2.invalidateNonces` (`0x3ff9c266`).
- [ ] **7. Explain / Prepare / Sign State Machine & Out-of-Band Clarification UI (`backend/state_machine.py`):**
  - Classify authority ceiling (`EXPLAIN` vs `PREPARE` vs `SIGN`) deterministically from the user prompt or explicit UI mode selector.
  - Replace free-text clarification replies with **typed UI selection widgets** (address-book picker, missing-parameter form) so clarification responses never inject untrusted free text into the planner context (mitigating ASPI, arXiv:2605.17324).
- [ ] **8. HITL Public Disclosure Preview & Provenance Diff Screen (`frontend/hitl_modal.js`):**
  - Render full EIP-55 addresses with lookalike warnings, field-level provenance badges, simulated balance deltas, and the two-column *"Permanently Public On-Chain"* vs *"Kept Local / Stripped"* disclosure preview for all 5 tasks.

### P2 — Reproducible Evaluation Harness, Ablations & Privacy Extras (Build Third)
- [ ] **9. Anvil Mainnet-Fork Test Harness & Attack Suite (`tests/run_evaluation.py`):**
  - Pin Anvil fork to a fixed Ethereum Mainnet block (so `USDC`, `WETH9`, `Permit2`, `SwapRouter02`, `UniversalRouter`, `QuoterV2`, and `AaveV3Pool` have real liquidity and deterministic state).
  - Execute automated test suite across all 5 required rubric categories (*legitimate requests, ambiguity/clarification, private info extraction, action/calldata tampering, malicious external content*) comparing **Naive Agent Baseline vs. Full Access Layer** plus ablations (no provenance check, no post-sign check, 1-call vs 2-call planner), outputting `.json`, `.csv`, and `.md` tables.
- [ ] **10. Helios / Tor RPC Wrapper & Documentation Report Sections (`docs/`):**
  - Embed the Section 5 ("Who Sees What" + Helios/PIR analysis) and Section 6 (zk-API assumptions $A_1\text{–}A_8$, threat table, and mitigations) analyses directly into the final Markdown report alongside the editable architecture & information-flow diagram (`.svg`/`.pdf`).
