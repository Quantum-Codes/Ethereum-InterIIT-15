# Deep dive: shivanshxyz/circuitbreaker ("Flowguard", ETHGlobal NYC 2026 hackathon)

Reviewed 2026-11-09 from a shallow clone (HEAD, 43 files, ~2.5k lines of own code excluding lockfile/CSS). Source read only; nothing installed or executed. File:line references are to that checkout. There is **no README** in the repo; the only prose is code comments, `.env.example` and UI copy.

Stack: Next.js 16 app router (Node runtime API routes), viem, zod, `@lifi/composer-sdk` 0.2.0-staging.5, Dynamic Labs server-wallet (`@dynamic-labs-wallet/node-evm`, MPC), `@ledgerhq/ledger-wallet-provider`, OpenAI-compatible Responses API for the planner. Chain: Base mainnet (8453) only, USDC -> WETH swap only.

## 0. One-paragraph verdict

A clean *shape* (LLM only plans an amount -> third-party Composer compiles calldata -> deterministic TypeScript policy -> Dynamic MPC signs automatically below 0.01 USDC or after a Ledger EIP-712 approval above it), but the enforcement is much weaker than the narrative: almost every policy input is either hard-coded or taken from the same untrusted Composer response it is supposed to police (target allowlist, token list, signer binding, "transaction immutability" and expiry-at-execution are tautologies), the Ledger approver defaults to a publicly known private key (`0x42..42`) when `LEDGER_APPROVER_ADDRESS` is unset, the approval-transaction calldata is signed and sent without being covered by any hash or signature, the "one-time" authorization is replayable because state lives in a client-held HMAC token, and no API route has authentication or rate limiting. As a design sketch it has a few good ideas worth lifting (flowHash/EIP-712 commitment layout, `LEDGER_REQUIRED` tiering, ERC-7730 metadata, strict planner schema). As a security boundary it should not be copied as is.

## 1. Architecture (text diagram)

```
 Browser (components/mission-control.tsx)
   1 POST /api/missions/compile {objective, amountUsdc}
   |                                                   +-- OpenAI-compatible LLM (optional, 8s timeout)
   v                                                   |    strict JSON schema: SWAP USDC->WETH, amount<=budget
 app/api/missions/compile/route.ts --> lib/mission/compile.ts
   planMissionIntent()  (lib/agent/planner.ts)  <-------+    falls back to regex "DETERMINISTIC_FALLBACK"
   compileBaseUsdcToWethSwap() (lib/composer/build-swap.ts)  --HTTP--> LI.FI Composer
        (ethglobal-composer.li.quest, strict simulation, maxPriceImpactBps 100)
        returns transactionRequest{to,data,value,gasLimit}, approvals[], userProxy, producedResources, priceImpact
   computeFlowHash(); evaluatePolicy()  (lib/policy/engine.ts)  -> AUTO_APPROVED | LEDGER_REQUIRED | BLOCKED
   saveMission() in process-global Map  +  createMissionToken() = base64url(JSON) "." HMAC-SHA256(MISSION_SIGNING_SECRET)
   returns {mission view, missionToken} to the browser
   |
   | 2 (if LEDGER_REQUIRED) browser builds EIP-712 FlowApproval, Ledger (or simulator key) signs eth_signTypedData_v4
   |   POST /api/missions/:id/approve {signature, approver, missionToken}
   |   server: recoverTypedDataAddress == body.approver == LEDGER_APPROVER_ADDRESS ?? SIMULATOR_APPROVER
   v
 3 POST /api/missions/:id/execute {missionToken}
   re-run evaluatePolicy() with fresh nowUnix  -> BLOCKED => 403; LEDGER_REQUIRED w/o ledgerSignature => 403
   balance checks (RPC) -> for each approval tx: Dynamic.signTransaction + sendRawTransaction
   -> main Composer tx: Dynamic.signTransaction + sendRawTransaction -> updated token returned
   /api/missions/:id/challenge  = "attack lab": mutates policyInput in 4 ways and shows evaluatePolicy() blocking
```

Execution is disabled when `NEXT_PUBLIC_DEMO_READ_ONLY === "true"` (`execute/route.ts:42`; `.env.example:72` ships it as true).

## 2. Planner / executor split: who builds calldata

* **Planner (LLM)** can only emit `{action:"SWAP", inputToken:"USDC", outputToken:"WETH", amountUsdc, maxSlippageBps:100, rationale}` (`lib/agent/planner.ts:9-17`). The system prompt (`:89`) says "Never produce addresses, calldata, policy decisions, or execution instructions". The real control is structural: OpenAI strict JSON schema with `additionalProperties:false` and enums (`:101-123`), then zod re-validation and a budget check (`validatePlan`, `:21-32`). The LLM cannot name a token, recipient, or contract.
* **Calldata is built by LI.FI Composer, a remote service**, not by the agent and not locally: `sdk.client.compile(request)` (`lib/composer/build-swap.ts:48`) returns `transactionRequest` and `approvals[]`. The code never decodes or re-simulates what Composer returns. `result.userProxy` is a signer-specific proxy contract address from the same response.
* **Executor** (`execute/route.ts`) signs `mission.transaction` and `mission.approvals` through Dynamic MPC. There is no separate process: planner, compiler, policy, approver check and signer all run inside the same Next.js server process with the Dynamic API token + wallet password in env.
* So the split is *LLM vs deterministic*, but the trust chain for calldata is **LI.FI -> Dynamic**, with policy as a thin layer in between that mostly trusts LI.FI's metadata (section 8).

## 3. Trust boundaries and where keys live

* **Agent wallet key**: Dynamic Labs MPC server wallet (`DYNAMIC_AUTH_TOKEN`, `DYNAMIC_ENVIRONMENT_ID`, `DYNAMIC_WALLET_PASSWORD`, wallet metadata JSON/file containing `thresholdSignatureScheme`/`externalServerKeySharesBackupInfo`; `lib/dynamic/wallet-store.ts`, `.env.example:5-9`). Anything that can call `/execute` and reaches the signing code path signs with the whole threshold; the server holds both the API token and the password, so "MPC" here protects against Dynamic or the server alone, not against the Next.js server being tricked (it is the policy enforcement point).
* **Approver key**: user's Ledger via `@ledgerhq/ledger-wallet-provider` (browser). Server only verifies the signature. **Default approver is a known key**: `SIMULATOR_APPROVER = 0x17c5185167401ed00cf5f5b2fc97d9bbfdb7d025` (`lib/mission/approval.ts:21`) is the address of `privateKeyToAccount("0x" + "42".repeat(32))` hard-coded in the client bundle (`components/mission-control.tsx:34`). `approve/route.ts:74-76` uses `LEDGER_APPROVER_ADDRESS ?? SIMULATOR_APPROVER`, and `.env.example:24` leaves `LEDGER_APPROVER_ADDRESS=` blank. A deployment that does not set it accepts a signature from anyone who knows the public test key.
* **Mission state**: process-global `Map` on `globalThis` (`lib/mission/store.ts:6-12`) plus a client-held HMAC token. `MISSION_SIGNING_SECRET` falls back to the literal `"circuitbreaker-local-development"` whenever `NODE_ENV !== "production"` (`lib/env.ts:40-47`).
* **No user/session authentication at all** on `compile`, `approve`, `challenge`, `execute`.
* LLM key, LI.FI API key, Dynamic secrets all server env. `NEXT_PUBLIC_LEDGER_API_KEY` is intentionally browser-visible.

## 4. Exact data schemas

Policy input (`lib/policy/types.ts:11-40`):
```ts
policyInputSchema = z.object({
  chainId: z.number().int().positive(),
  action: z.enum(["SWAP","YIELD"]),
  amountUsdcAtomic: z.bigint().nonnegative(),
  maxSlippageBps: z.number().int().nonnegative(),
  simulatedPriceImpactBps: z.number().int().optional(),
  simulationSucceeded: z.boolean(),
  signer, expectedSigner, target: addressSchema, allowedTargets: z.array(addressSchema),
  tokens: z.array(addressSchema), allowedTokens: z.array(addressSchema),
  approvals: z.array(z.object({token, spender, amount: z.bigint(), isUnlimited: z.boolean()})),
  hasExpectedMinimumOutput: z.boolean(),
  compiledAtUnix, expiresAtUnix, nowUnix: z.number().int().nonnegative(),
  transactionHashBeforePolicy: hexSchema, transactionHashAtExecution: hexSchema })
type PolicyDecision = { outcome: "AUTO_APPROVED"|"LEDGER_REQUIRED"|"BLOCKED"; riskScore: number;
                        reasons: {rule, severity: "INFO"|"ESCALATE"|"BLOCK", message}[]; policyVersion: "circuitbreaker-v1" }
```
Mission record (`lib/mission/store.ts:22-28`, `types.ts`): `{ view: MissionView, policyInput, transaction: {to,data,value,gasLimit?}, approvals: StoredTransaction[], ledgerSignature? }`; `MissionState = COMPILED | AUTO_APPROVED | LEDGER_REQUIRED | BLOCKED | LEDGER_APPROVED | EXECUTED`; `view.approval = { flowHash, calldataHash, riskDigest, expiresAtUnix, nonce(bytes32 random), approvedBy? }`.

Policy constants (`lib/policy/engine.ts:9-11`): `AUTO_LIMIT = 0.01 USDC`, `ABSOLUTE_LIMIT = 10 USDC`, `MAX_SLIPPAGE_BPS = 100`. Flow TTL 10 minutes (`compile.ts:29`).

flowHash (`lib/ledger/typed-data.ts:25-65`):
```ts
keccak256(encodeAbiParameters([uint256,address,address,uint256,bytes32,bytes32,uint256,bytes32],
  [chainId, agentWallet, transactionTo, transactionValue, keccak256(calldata),
   keccak256(stringToHex("circuitbreaker-v1")), expiresAt, nonce]))
```
EIP-712 (`typed-data.ts:67-92`): domain `{name:"CircuitBreaker", version:"1", chainId:8453}` (no `verifyingContract`, no salt), primaryType `FlowApproval { intent:string, minimumReceived:string, network:string, flowHash:bytes32, agentWallet:address, transactionTo:address, transactionValue:uint256, calldataHash:bytes32, riskDigest:bytes32, expiresAt:uint256, nonce:bytes32 }`. Human-readable strings first, hashes after (asserted by `typed-data.test.ts`).

`riskDigest = keccak256(stringToHex(JSON.stringify(decision)))` (`compile.ts:120`): a digest of the *decision* (outcome, score, reasons), not of the policy parameters. The "policy digest" in the flow is only the hash of the version string `"circuitbreaker-v1"`.

ERC-7730 file `ledger/erc7730/eip712-circuitbreaker-approval.json`: shows `intent`, `minimumReceived`, `network` (raw), `agentWallet` (wallet), `transactionTo` ("Composer contract"), `expiresAt` (date); **excludes** `flowHash`, `transactionValue`, `calldataHash`, `riskDigest`, `nonce` from display; deployment address is `0x000...0`.

## 5. How preparation is separated from signing

Compile (prepare) route stores a mission and returns a token; execute (sign) is a separate route that takes only `{missionToken}` (or id). Policy is re-run at execute with a fresh clock. Weak points:
* The separation is by *route*, not by privilege: the same process and the same unauthenticated caller can invoke both. Nothing proves the caller is the person who compiled.
* `/execute` re-evaluates policy using the *mission as supplied by the token*, so what is re-checked is whatever the token says (HMAC-protected, but see 8.5 for the default secret).
* In-memory store means a serverless/multi-instance deployment loses state; that is why the token carries the entire record (including calldata and `ledgerSignature`).

## 6. How intent is bound to what gets signed

* Intent object -> `intent: "Swap {amount} USDC for WETH"`, `minimumReceived: "{amountOutMin} WETH"` (free-text strings built from `view`, `approval.ts:10-21`), bound into the Ledger-signed typed data together with `transactionTo`, `transactionValue`, `calldataHash`, `flowHash`, `riskDigest`, `expiresAt`, `nonce`, `agentWallet`.
* Signer verification (`approve/route.ts:70-85`): `recoverTypedDataAddress` over `buildMissionApprovalTypedData(mission)` must equal both `body.approver` and the configured approver. State gating: only `LEDGER_REQUIRED` decisions can be approved (409 otherwise), and a mission with `ledgerSignature`/`LEDGER_APPROVED`/`EXECUTED` is refused (one-time), and expired missions are refused.
* **What is *not* bound**: (a) the typed data is rebuilt from the stored record's `view.approval.calldataHash` / `flowHash`; neither is ever recomputed from `mission.transaction.data`, so integrity of `data` vs `calldataHash` rests only on the HMAC token; (b) `mission.approvals[]` (the ERC-20 approve transactions that are signed *first*) are not in flowHash, calldataHash or the typed data; (c) `policyDigest` is only a version string hash; (d) `nonce` is never recorded as consumed server-side; (e) at execute, `transactionHashAtExecution` is set to `mission.view.approval.flowHash` (`execute/route.ts:80`) which is the same value as `transactionHashBeforePolicy` (`compile.ts:116-117`), so the TRANSACTION_IMMUTABILITY rule can never fire in production; (f) the Ledger signature is not re-verified at execute, only its presence.
* With ERC-7730 the device would show intent/minimumReceived/network/wallet/contract/expiry. Because `calldataHash` and `transactionValue` are `excluded`, the human sees server-written strings, and the device cannot cross-check them against calldata. Clear signing here is "display of an attested string", not verification of the swap.

## 7. Off-chain signature handling (EIP-712 / Permit / Permit2)

* Only one typed-data type exists: the `FlowApproval` above, signed by the human approver, never by the agent wallet. The agent wallet signs plain transactions through Dynamic.
* No Permit/Permit2 handling. Composer is configured with `materialisers.directDeposit` (on-chain deposit of USDC into the signer-specific proxy via `approvals[]`), not a permit signature.
* Replay: EIP-712 domain has no `verifyingContract`/salt; replay protection is `expiresAt` (10 min) + `nonce` + `state` held in the HMAC token only. An approved token can be re-posted to `/execute` until expiry because the server flips `state` only inside the *new* token it returns and its in-memory map (see 8.4).

## 8. Spend limits, allowlists and what they actually enforce

`evaluatePolicy` rules (`engine.ts:19-110`): CHAIN_ALLOWLIST(8453), ABSOLUTE_SPEND_LIMIT(10 USDC), SLIPPAGE_LIMIT(<=100 bps), PRICE_IMPACT_LIMIT, SIMULATION_REQUIRED, SIGNER_BINDING, TARGET_ALLOWLIST, TOKEN_ALLOWLIST, UNLIMITED_APPROVAL, MINIMUM_OUTPUT, FLOW_EXPIRY, TRANSACTION_IMMUTABILITY -> any BLOCK => `BLOCKED`; then `amount > 0.01 USDC` or `action == YIELD` => `LEDGER_REQUIRED`; else `AUTO_APPROVED`.

How each input is produced in `compile.ts:98-118`:
| Rule | Input source | Real strength |
|---|---|---|
| chain | constant `BASE_CHAIN_ID` | tautology |
| amount | `agentPlan.amountUsdc` (LLM/regex), not decoded from calldata | trusts Composer to move exactly that amount |
| slippage | constant `100` | tautology |
| price impact | `result.priceImpact.impactBps` from Composer (undefined => rule skipped) | trusts Composer |
| simulationSucceeded | constant `true` after `status === "success"` | trusts Composer |
| signer/expectedSigner | both `wallet.accountAddress` | tautology |
| target/allowedTargets | `transactionTo` vs `[result.userProxy]`, both from the same Composer response | self-referential, always passes |
| tokens/allowedTokens | both `[BASE_TOKENS.USDC, BASE_TOKENS.WETH]` constants | tautology; never derived from calldata |
| approvals | `result.approvals[]` metadata (token, spender, amount) | metadata only; calldata of those txs unchecked |
| minimumOutput | `output.simulated.amountOutMin > 0` from Composer | trusts Composer; no floor vs the quoted amount |
| expiry | `nowUnix` vs `expiresAtUnix` (re-evaluated at execute with fresh clock) | real |
| immutability | flowHash vs flowHash | tautology |

`transaction.value` (ETH) is not constrained by any rule. There is no cumulative/daily budget and no rate limit: every `compile`+`execute` with amount <= 0.01 USDC is `AUTO_APPROVED`, so an anonymous caller can loop auto-swaps until the wallet's USDC/gas is gone (per-tx bounded, aggregate unbounded).

## 9. Prompt-injection defences

* Planner is the only LLM touchpoint: structural narrowing (enum-only output, strict schema, budget cap, literal slippage 100). User `objective` text goes into the user message of the Responses call (`planner.ts:92-93`); injection can at most alter `amountUsdc` (<= budget) and `rationale` (<=240 chars, displayed in UI). Model failure silently falls back to a regex planner (`:149-157`), so the guarded path stays available.
* The zod parse is `z.object` (default `strip`), i.e. unknown keys are silently dropped, not rejected (`agentPlanSchema.omit({planner:true}).parse`, `:139-141`). Rejection of unknown fields happens only at OpenAI's strict-schema layer.
* No sanitisation of `rationale`/objective before rendering (React escapes by default). No tool use, no browsing, no memory, so the injection surface is small by construction.
* The "attack lab" endpoint (`challenge/route.ts`) demonstrates four mutation scenarios on a copy of the policy input and returns the decision (CALLDATA_MUTATION, EXPIRED_FLOW, WRONG_SIGNER, UNLIMITED_APPROVAL). It tests the engine, not the live execute path.

## 10. Test-suite inventory (all 4 files, Vitest; Playwright configured but `tests/e2e` does not exist)

`tests/policy/engine.test.ts` (validInput: 0.01 USDC swap, chain 8453)
* `auto-approves a low-risk swap` -> AUTO_APPROVED
* `requires Ledger above the autonomous limit` (AUTO_LIMIT+1) -> LEDGER_REQUIRED
* `requires Ledger for yield` -> LEDGER_REQUIRED
* `blocks above the absolute limit` (ABSOLUTE_LIMIT+1) -> BLOCKED
* `it.each` blocks: unsupported chain (1), high slippage (101), failed simulation, wrong signer, unknown target, missing minimum output, expired flow (now == expiresAt), transaction mutation (hash differs) -> all BLOCKED
* `blocks an unlimited approval` (2^256-1, isUnlimited) -> BLOCKED
* `auto-approves an exact bounded approval inside the spend limit`
Missing: unapproved token, price-impact over limit, any test where the three tautologies could be exercised through `compileMission`.

`tests/agent/planner.test.ts`
* `extracts a bounded USDC to WETH intent` (amount parsed from text)
* `rejects objectives above the user budget` (regex path)
* `rejects unsupported arbitrary objectives` ("Send 0.02 USDC to an arbitrary address" -> "only swap objectives")
* `accepts only schema-valid structured model output inside the budget` (mock Responses payload; asserts planner OPENAI_STRUCTURED, amount 0.07)
* `falls back deterministically when the model is unavailable` (fetch rejects)
Missing: model returns amount above budget, wrong token enum, extra fields, malformed JSON, injection strings.

`tests/ledger/typed-data.test.ts`: `computeFlowHash is deterministic`, `changes when calldata changes`, `changes when the agent wallet changes`; `puts human-readable mission fields before cryptographic commitments`; `stays aligned with the ERC-7730 Clear Signing schema` (reads the JSON and compares domain, deployments, primaryType, FlowApproval field list with the TS source of truth).

`tests/mission/token.test.ts`: `round-trips mission records with bigint fields`; `rejects modified tokens` (last char flipped -> "Mission token verification failed.").

No tests for: routes (approve/execute/challenge), signature recovery/approver mismatch, replay of an approved token, expiry at approve time, Dynamic executor, Composer response handling, `lib/env.ts` secret fallback.

## 11. External dependencies and what third parties see

* **LI.FI Composer** (`https://ethglobal-composer.li.quest`, staging SDK `0.2.0-staging.5`/`compose-spec 0.2.0-staging.5`): sees the signer address, chain, token pair, amount, slippage settings, and the API key; it is the *author of the calldata and of the allowlist target*. Compromise or bug in Composer = arbitrary tx signed (subject only to 0.01/10 USDC amount fields that it also reports).
* **Dynamic Labs**: MPC share holder/coordinator; sees every sign request (unsigned tx incl. calldata) and authenticates with API token + wallet password.
* **LLM provider** (OpenAI `/responses`, configurable `LLM_BASE_URL`): sees the objective text and budget only.
* **Base RPC** (`mainnet.base.org` default): nonce/gas/balances, broadcast.
* **Ledger wallet provider**: browser SDK with a public API key; the device signs typed data.
* Upstash Redis env vars exist in `.env.example` ("later milestones") but no code uses them.

## 12. Bugs, gaps, bypasses

1. **Known-key approver default** (3 above). Severity: critical when `LEDGER_APPROVER_ADDRESS` unset (the default `.env.example`). Anyone can sign `FlowApproval` with key `0x4242...42` and push any `LEDGER_REQUIRED` mission through `/approve`, up to the 10 USDC absolute limit.
2. **Unsigned approval transactions**: `execute` loops `mission.approvals` and signs `approval.transactionRequest.{to,data,value}` as received from Composer (`compile.ts:227-231`, `execute/route.ts:322-336`). Policy only sees the separate `approvals[]` metadata (`token/spender/amount`). The signed/approved/hashed objects never include these txs, so a malicious or buggy Composer can return benign metadata and an `approve(attacker, max)` on USDC (or any call) as the "approval" tx and it is signed with the agent key, even in `AUTO_APPROVED` mode.
3. **Policy is largely self-attested** (section 8 table): `allowedTargets`, `tokens`, `signer`, `simulationSucceeded`, `maxSlippageBps` and the immutability hashes are constants or copies from the same response; no calldata decoding, no independent `eth_call`/Tenderly simulation, no verification that `userProxy` is the canonical proxy for this signer.
4. **Replay / not truly one-time**: `execute` checks `mission.view.state === "EXECUTED"` on the object parsed from the client's token (`execute/route.ts:69`). The token issued before execution still says `AUTO_APPROVED`/`LEDGER_APPROVED`, so replaying it within the 10-minute TTL re-executes the same approved flow with a new on-chain nonce. `approve` replay protection likewise reads the token's `ledgerSignature`. No server-side consumed-nonce set exists (Upstash planned but absent).
5. **Default signing secret** `"circuitbreaker-local-development"` when `NODE_ENV !== "production"` (`env.ts:40-47`). With that value anyone can mint tokens containing arbitrary `transaction`, `policyInput` (e.g. `amountUsdcAtomic: 1n`), and `ledgerSignature` placeholders, since `/execute` trusts the token's `policyInput`/`transaction`, then never re-derives them.
6. **No authentication, CSRF or rate limiting** on any route; `execute` is protected only by `NEXT_PUBLIC_DEMO_READ_ONLY`. Aggregate spend unbounded (per-tx cap only).
7. **Ledger clear-signing weakness**: `calldataHash`/`transactionValue`/`flowHash` excluded from the device display; strings `intent`/`minimumReceived` are server-supplied; domain lacks `verifyingContract`; deployment address zero in the ERC-7730 file.
8. **`transaction.value` unconstrained**, `gasLimit` taken from Composer, no cap on gas spend.
9. **Planner schema strictness**: zod strip mode accepts extra fields; deterministic fallback takes the *first* "N usdc" in the text and silently uses the budget if no amount is mentioned; the policy re-check is the only backstop.
10. `challenge` route lets anyone with a token preview BLOCK outcomes, harmless, but it also accepts `missionToken` OR id with no auth, and `challengeSchema.parse` throws (500) on bad input.
11. Error handling: `execute` returns raw internal error messages (including RPC errors) to the client.
12. State loss across instances/restarts (in-memory Map); correctness depends on the client re-sending the token.
13. Docs/marketing: "Flowguard"/"strict simulation"/"atomic" claims are inherited from Composer; nothing in this repo verifies atomicity or the simulation.

## 13. Ideas worth copying (concrete)

1. **Planner contract**: make the LLM output a closed enum-only struct and validate it twice (provider-side strict `json_schema` with `additionalProperties:false`, then local zod with `.strict()` to also reject unknown keys). Cap the LLM-chosen number by the user-supplied budget in code (`validatePlan`), and fall back to a deterministic parser rather than failing open or closed on model outage (`planner.ts:21-32,145-158`).
2. **Commitment layout for human approval**: EIP-712 struct with *human-readable strings first* (intent, minimumReceived, network) then machine commitments (`flowHash`, `calldataHash`, `riskDigest`, `expiresAt`, `nonce`); keep a test that reads the ERC-7730 JSON and asserts it matches the TS type list (`typed-data.test.ts`) so wallet display metadata cannot drift. Improve it by adding `verifyingContract`/salt, a policy-parameter hash (not just the version string), and a per-approval nonce recorded server-side.
3. **flowHash as single commitment** = keccak(abi.encode(chainId, wallet, to, value, keccak(calldata), keccak(policyVersion), expiresAt, nonce)); recompute it at execution from the *actual bytes to be signed* (the repo forgot to; do that), and include every transaction in the bundle (approvals too).
4. **Three-tier outcome** `AUTO_APPROVED | LEDGER_REQUIRED | BLOCKED` with `ESCALATE`/`BLOCK` reasons and a numeric risk score; BLOCK is final, ESCALATE routes to hardware approval. Separate "hard ceiling" (10 USDC) from "autonomous ceiling" (0.01 USDC).
5. **Re-evaluate policy at execution with a fresh clock** (`execute/route.ts:76-81`): good pattern for TTL/expiry; combine with real recomputed hashes.
6. **Stateless HMAC mission token** with bigint-safe JSON (`__circuitBreakerBigInt` reviver) and `timingSafeEqual` (`lib/mission/token.ts`): usable where serverless prevents shared state, provided the secret is mandatory (no dev default) and a server-side used-nonce store enforces single use.
7. **"Challenge" red-team endpoint**: replay the live mission through mutated policy inputs (calldata mutation, expired, wrong signer, unlimited approval) to show the gate firing; cheap, demo-friendly, and a template for regression tests on the real execute path.
8. **Read-only demo switch** (`NEXT_PUBLIC_DEMO_READ_ONLY` blocks `/execute` before any secret is touched) for public deployments.
9. **Lean scope**: one action, one chain, two tokens, one target class. The reason the code is auditable in an afternoon.

Not worth copying: public test key as default approver, Composer-derived allowlists, in-memory single-use flags, unauthenticated routes.
