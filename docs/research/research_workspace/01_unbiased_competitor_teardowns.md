# Track 1 - Unbiased competitor teardowns: AI-agent Ethereum wallets with policy guardrails

Date of research: 2026-11-09. All facts were fetched live this session unless tagged. Tags: **[UNVERIFIED]** = only secondary/unconfirmed source or inferred; **[NOT FOUND]** = searched, not located; **[FROM-MEMORY]** = prior knowledge, not re-fetched this session. Scratch copies of the fetched docs are in `C:\Users\ANKITS~1\AppData\Local\Temp\claude\5ae5255ba11c6882\3dc08be8-37e3-4ac0-923e-603fd3f8a9ce\scratchpad\track1\`.

---

## 0. Executive findings (read this first)

1. **The two sides of "where is policy enforced" are the whole design space.** (A) Off-chain, pre-signing, inside a TEE/KMS (MetaMask Agent Wallet server mode, Coinbase CDP, Turnkey, Privy, Lit, Alchemy CLI wallets): rich schema, instant revocation, but you trust the operator's enclave + API. (B) On-chain, in the smart account (Safe Guards/Modules/Zodiac Roles, ERC-7710 caveat enforcers, Alchemy Modular Account session keys): trust-minimised, auditable, but gas cost, limited expressiveness, and revocation costs a tx.
2. **ERC-7715 has been renamed.** The current draft defines `wallet_requestExecutionPermissions` (plus `wallet_revokeExecutionPermission`, `wallet_getSupportedExecutionPermissions`, `wallet_getGrantedExecutionPermissions`); `wallet_grantPermissions` does not appear in the current text ([EIP-7715](https://eips.ethereum.org/EIPS/eip-7715)). MetaMask's kit exposes `walletClient.requestExecutionPermissions(...)` ([Smart Accounts Kit llms-full](https://docs.metamask.io/llms-smart-accounts-kit-full.txt)).
3. **`@metamask/agent-wallet` exists** (npm, v7.3.0 published 2026-10-16, first publish 2026-08-06; installs the `mm` CLI; license "SEE LICENSE IN LICENSE" from 7.0.0, MIT-or-Apache-2.0 for 6.x) ([npm registry](https://registry.npmjs.org/@metamask/agent-wallet), [docs architecture](https://docs.metamask.io/agent-wallet/reference/architecture/)). There is **no MetaMask-published MCP server** found; the MCP bridge is third-party (Aave MCP, WalletChan MCP) ([search result: cryptobriefing](https://cryptobriefing.com/aave-mcp-metamask-agent-wallet-defi/)).
4. **Biggest documented gaps competitors leave open** (our opportunity): (a) signatures (Permit/Permit2/EIP-712) are mostly *not* counted against spend limits (MetaMask explicitly: "Signatures (for example, Permit2) are not included in the outflow calculation as of now" - [outflow policy](https://docs.metamask.io/llms-agent-wallet-full.txt)); (b) stateful limits are best-effort under concurrency (Privy admits values update *after* signing - [Privy stateful policies](https://docs.privy.io/controls/policies/stateful-policies.md)); (c) "explain" and "sign" are separated mostly by *prompt-level agent rules* (MetaMask `agent-rules`) rather than by a cryptographic/structural boundary; (d) AgentKit ships with **no** approval/spend-cap by default ([AgentKit README](https://github.com/coinbase/agentkit)); (e) UI-level compromise defeats multi-sig hardware signing (Bybit/Safe).
5. **Best-in-class schema ideas**: Turnkey's EIP-712/Permit2-aware conditions; Privy's aggregation (rolling window, group-by); Zodiac Roles' condition tree + Allowance (refill/period/balance) + typed-message scoping; ERC-7710 scopes+caveats with human-readable ERC-7715 UI; CDP's `evmTypedDataField` + `netUSDChange` USD criteria + `simulate-policies` dry run.

---

## 1. MetaMask Agent Wallet (`@metamask/agent-wallet`, `mm` CLI) and MetaMask AI tooling

### 1.1 Does the package exist?
Yes. Registry data: package `@metamask/agent-wallet`, latest 7.3.0 (2026-10-16), created 2026-08-06, repository `https://github.com/MetaMask/agentic.git`, homepage `https://github.com/MetaMask/agentic-cli#readme`; deps include `@oclif/core`, `@toruslabs/base-controllers`, bundled `viem`, `@sentry/node`, `@metamask/agent-sdk` ([npm registry](https://registry.npmjs.org/@metamask/agent-wallet)). The `agentic-cli` GitHub page returned 404 to an unauthenticated fetch (may be private or renamed) - **repo openness [UNVERIFIED]**; the docs do not state open-source status ([docs home](https://docs.metamask.io/agent-wallet)). The community skill repo is `metamask/agent-skills` ([skills.sh](https://www.skills.sh/metamask/agent-skills/metamask-agent-wallet/security/snyk)); plugin examples: [MetaMask/agent-wallet-plugin-examples](https://github.com/MetaMask/agent-wallet-plugin-examples).

Launch dates conflict across press (June 8 2026 early access vs Aug 6 2026 GA) - npm created date 2026-08-06 matches GA ([The Defiant](https://thedefiant.io/news/defi/metamask-launches-agent-wallet-in-early-access-giving-ai-agents-self-custody-acces), [Forklog](https://forklog.com/en/metamask-opens-agent-wallet-for-ai-agents-to-all-users/)).

### 1.2 (a) Architecture and key location
Two wallet modes ([architecture](https://docs.metamask.io/agent-wallet/reference/architecture/), [full docs dump](https://docs.metamask.io/llms-agent-wallet-full.txt)):
- **Server-wallet**: keys "managed and secured server-side in a trusted execution environment (TEE)"; TEE vendor **not named** in docs. CLI -> wallet service -> simulate + threat scan + policy evaluation -> optional `AWAITING_MFA` -> sign/submit. Local state: `~/.metamask/session.json`, `wallets.json`, `predict.json`.
- **Bring-your-own-wallet**: BIP-39 mnemonic via `MM_MNEMONIC` env var (never `--mnemonic`), optionally encrypted at rest with `MM_PASSWORD`; signed locally. "The CLI labels policy-based 2FA for bring your own wallet as coming soon" - i.e. BYO mode has **no** policy enforcement today.
- Sign-in: QR to MetaMask Mobile (2FA via Mobile notifications) or browser (2FA via emailed approval link).
- Gasless route via an **EIP-7702 relay**; ERC-7821 batch `execute()` for approve+trade atomicity; "Smart Transactions" for MEV protection.

### 1.3 (b) Policy schema
Policy is **YAML stored server-side**, managed with `mm wallet policy get | set --policy "<yaml>" [--no-wait] | template`; "Changes that tighten your policy apply immediately... Changes that loosen it, such as raising your outflow limit, need 2FA approval" ([full docs](https://docs.metamask.io/llms-agent-wallet-full.txt)). The **YAML field names are not published** in the docs (only `mm wallet policy template` reveals them) - **[NOT FOUND]** a verbatim policy example. Modes (set at `mm init --mode guard|beast`):

| Guardrail | Guard | Beast |
|---|---|---|
| Threat scanning (Blockaid) | yes | yes |
| Network allowlist | yes | no |
| Address allowlist | yes | no |
| Token recipient allowlist | yes | no |
| Rolling 24h outflow limit | yes | no |

2FA triggers: malicious tx (both), risky contracts (both), anything outside allowlists (Guard), raising outflow limit (Guard). Switching to Beast needs 2FA; to Guard is immediate ([trading modes](https://docs.metamask.io/agent-wallet/reference/trading-modes/)).

### 1.4 (c) Explain vs sign
- `mm decode --payload <calldata>` is the explain step; "Call unknown function" => "treat as higher risk" ([sign guide](https://docs.metamask.io/agent-wallet/guides/sign-messages-and-transactions/)).
- The agent is told by documentation (**a prompt-level rule, not enforced by the wallet**) to show the user transfer recipient/amount, raw payload, EIP-712 domain/primaryType/verifyingContract, swap slippage, x402 `payTo`, etc., and get explicit yes before running a command; to "flag" `permit`, `approve`, `setApprovalForAll`; never retry x402 payments automatically; never use `--accept-permissions` on unreviewed plugin manifests ([agent rules](https://docs.metamask.io/agent-wallet/agent-rules/)). The agent may not choose sign-in method, wallet mode, or trading mode - those are user choices.
- Structural gate = server-side policy + 2FA outside the agent's channel (phone/email), `pollingId`/`requests watch`. That is the genuine separation.

### 1.5 (d) EIP-712 / approvals / Permit
- `mm wallet sign-typed-data --chain-id --payload '{domain,types,primaryType,message}'`; docs do not mention Permit/Permit2 handling in the signing guide ([sign guide](https://docs.metamask.io/agent-wallet/guides/sign-messages-and-transactions/)).
- "Guard Mode permits EIP-712 signing" (x402 section) - so typed-data signing is **not gated by the allowlists** in Guard Mode; x402 helper refuses Permit2-only offers and supports only `exact` scheme ([full docs, x402 + troubleshooting](https://docs.metamask.io/llms-agent-wallet-full.txt)).
- Outflow limit explicitly excludes signatures (Permit2) - a **documented bypass class**: sign a Permit2/EIP-2612 permit, spend elsewhere.

### 1.6 (e) Limits
Rolling 24h USD outflow (simulation-estimated; counts transfers, swaps, deposits; added after submission confirmed); prompt to set on first tx. Imprecise "if transactions are not submitted through our backend"; falls back to allowlists when simulation fails. No rate limits/time windows (other than 24h) documented. Transaction Protection coverage up to $10,000/month for eligible txs (subscription "Transaction Shield") ([architecture](https://docs.metamask.io/agent-wallet/reference/architecture/)).

### 1.7 (f) Simulation / decoding
Simulation before execution (reverts, state changes); Blockaid threat scanning; `mm decode`. See above.

### 1.8 (g) Centralisation
Wallet service, TEE, EIP-7702 relay, Blockaid, MetaMask Mobile/email 2FA - all MetaMask-operated or third-party; the page "doesn't name the operators" of service/relay ([architecture](https://docs.metamask.io/agent-wallet/reference/architecture/)). Sentry in dependencies (telemetry) [UNVERIFIED what is sent].
**Plugins**: beta, off by default, run **in-process and unsandboxed**; "Install-time consent plus MetaMask backend policy signing are the real trust boundaries"; capabilities `wallet-read`, `wallet-submit` (policy-gated), `network-manage` (reserved); lifecycle scripts never run; session/CLI token/SRP host-only ([plugins overview](https://docs.metamask.io/llms-agent-wallet-full.txt)).

### 1.9 (h) Criticism / incidents
No formal third-party audit found. Automated scans of a *community* skill: ClawScan "Warn" (anyone with browser-profile access may use the wallet), Snyk MEDIUM (indirect prompt injection via third-party content), Agent Trust Hub SAFE ([ClawHub](https://clawhub.ai/andreolf/metamask-agent-wallet-skill/security/clawscan), [skills.sh Snyk](https://www.skills.sh/metamask/agent-skills/metamask-agent-wallet/security/snyk)) - these are not audits of MetaMask's product. Opinion critique that guardrails don't stop an agent from making bad-but-allowed trades and that loss protection excludes compromised seed phrases ([AInvest](https://www.ainvest.com/news/agent-wallet-asked-2608/)) [opinion].

### 1.10 (i) Open vs closed
CLI source: [UNVERIFIED]. Server wallet/TEE/policy service: closed. Plugin examples and skills: public GitHub.

### 1.11 Other MetaMask AI-adjacent surface
- **No MetaMask MCP found**; Aave MCP can connect to Agent Wallet ([CryptoBriefing](https://cryptobriefing.com/aave-mcp-metamask-agent-wallet-defi/)).
- **Smart Accounts Kit / ERC-7715 / ERC-7710**: see section 6.

---

## 2. WalletChan MCP (`@walletchan/mcp`) and `walletchan-rpc` (`@walletchan/rpc`)

Sources: [ethereum.org listing](https://ethereum.org/developers/tools/walletchan-mcp/), npm READMEs fetched from [@walletchan/mcp](https://registry.npmjs.org/@walletchan/mcp) (v0.4.0, MIT, created 2026-05-31) and [@walletchan/rpc](https://registry.npmjs.org/@walletchan/rpc) (v0.3.1, MIT, created 2026-05-30, repo `github.com/walletchan/walletchan`, dir `apps/walletchan-rpc` - note GitHub redirects `apoorvlathey/walletchan` -> `walletchan/walletchan`), repo [github.com/apoorvlathey/walletchan](https://github.com/apoorvlathey/walletchan). ethereum.org stats: 8 stars, 36 weekly downloads (July 2026) - tiny adoption.

**(a) Architecture / keys.** Three components: (1) WalletChan browser extension (keys encrypted locally; Ledger/Trezor on device; private-key/seed/view-only/Bankr/Safe account types - [repo README](https://github.com/apoorvlathey/walletchan)); (2) `walletchan-rpc`: local Hono JSON-RPC server (default `127.0.0.1:4209`) that forwards `eth_sendTransaction`, signatures, and `wallet_sendCalls` to the paired wallet over **WalletConnect** or **MetaMask Connect**; wallet pops a user approval; (3) `@walletchan/mcp`: stdio MCP that spawns the RPC bridge. Local only by design ("intentionally local because it talks to your local WalletChan extension"; ChatGPT remote connectors unsupported).
**Three execution profiles:** `walletconnect` (popup per tx), `agent:<walletId>` (local encrypted agent EOA + **ERC-7710 delegations** from main wallet, relayed by **1Shot** relayer), `agent-eoa:<walletId>` (raw local key, "bypasses WalletChan popup approval"). Local `vault-secret` file auto-created; agent keys and signed delegations encrypted locally.

**(b) Policy schema.** No standalone policy JSON; policy = the signed ERC-7710 delegation scope created via tools. Example flow from README:
```
agent_prepare_delegation({ walletId, chain: 8453, amount: "10", label: "Base agent allowance" })
agent_request_delegation_signature({ delegationId })   // WalletChan popup
agent_complete_delegation({ delegationId })
set_default_execution_profile({ profileId: "agent:<walletId>" })
```
Function-call delegations scope to targets+selectors (e.g. USDC `approve` + Morpho `deposit`); "If a future transaction targets a different contract or selector, MCP asks for a new scoped delegation instead of silently broadening authority." Deps show `@metamask/smart-accounts-kit` ^1.6.0 and `@metamask/x402` - i.e. it reuses MetaMask's caveat enforcers.

**(c) Explain vs sign.** MCP "prepares" (resolve_name, swap/bridge quotes, protocol skills) and the wallet popup signs. Name resolution is explicit: tools "do not ... silently rewrite transaction inputs". Preflight of call bundles returns `needs_function_call_delegation` rather than escalating.

**(d) EIP-712/permits.** `sign`, `sign_siwe` tools; SIWE preserves exact challenge message; x402 delegated payment only when endpoint advertises `extra.assetTransferMethod: "erc7710"`. Permit/Permit2 handling beyond that [NOT FOUND].

**(e) Limits.** Delegation amount/expiry/limits as configured; Veil private actions disabled by default (`WALLETCHAN_MCP_VEIL_PRIVATE_ACTIONS=true` to enable); minimum amounts enforced; `web_request` allowlisted hosts; `run_base_plugin_cli` pins CLIs ("does not run arbitrary shell commands, proxy arbitrary MCP servers, or call arbitrary web hosts from a skill file").

**(f) Simulation.** Extension shows plain-language intent, simulated asset changes, decoded calldata, signature domain/message ([repo README](https://github.com/apoorvlathey/walletchan)); 1Shot path always `estimate` before submit, returns `estimate_failed` instead of submitting.

**(g) Centralisation.** WalletConnect relay, MetaMask Connect, `walletchan.com/api` (first-party swap/bridge/portfolio APIs), 1Shot relayer + fee collector, default RPC `base.drpc.org`; Veil hosted relay.

**(h) Incidents.** None found. Concerns: `agent-eoa` profile bypasses approval; delegation target = third-party relayer address; tiny user base; unaudited **[NOT FOUND audit]**.

**(i) Open source.** Repo multi-license: extension GPL-3.0-only, other components MIT; npm packages MIT.

---

## 3. Coinbase AgentKit, CDP Server Wallets, Policy Engine, Agentic Wallets

**AgentKit** ([github.com/coinbase/agentkit](https://github.com/coinbase/agentkit), Apache-2.0): wallet providers (CDP, Privy, viem; EVM+Solana), action providers (50+ TS / 30+ Py), framework extensions (LangChain, Vercel AI SDK, MCP, OpenAI Agents SDK, etc.). **README "Managing Risk": AgentKit does not gate transfers behind human approval, enforce spend caps, or allowlist destinations**; prompt injection can lead to transfers; mitigation = guardrails middleware; responsibility on developer.

**(a) Keys.** CDP v2 server wallets: keys generated/used in a **TEE on AWS Nitro Enclaves** ("no persistent storage, no interactive access, no external networking"), VSOCK only path; requests authenticated with **Wallet Secret** (P-256, developer-held; API-key auth) or **Temporary Wallet Secret** (device-held; end-user auth); optional 2FA for the portal; OFAC screening on all transfers ([CDP security overview](https://docs.cdp.coinbase.com/wallets/security-and-policies/security-overview.md)). Smart accounts (ERC-4337) available. Coinbase "Agentic Wallets" launched 2026-02-11 with session caps and per-tx limits, KYT screening, x402 ([Coinbase launch](https://www.coinbase.com/developer-platform/discover/launches/agentic-wallets), [Decrypt](https://decrypt.co/345575)). **Wallet MCP** (remote, `https://wallet-mcp.coinbase.com`): every write returns an approval link/request ID reviewed in Coinbase Wallet; x402 requires a USDC `maxPayment`; Base/Base Sepolia only ([docs](https://docs.cdp.coinbase.com/ai-agents/coinbase-for-agents/wallet-mcp)).

**(b) Policy schema (real, from docs).** Fields: `scope` (`project`|`account`), `description`, `rules[]` each `{action: accept|reject, operation, criteria[]}`. Criteria types seen: `ethValue`, `evmAddress`, `evmNetwork`, `evmData` (ABI-decoded function params), `netUSDChange` (mainnet only), `evmMessage` (regex), `evmTypedDataVerifyingContract`, `evmTypedDataField` (nested path conditions), plus Solana criteria ([EVM policies](https://docs.cdp.coinbase.com/wallets/security-and-policies/policy-engine/overview.md), [policies page](https://docs.cdp.coinbase.com/wallet-api/v2/using-the-wallet-api/policies/evm-policies)). Real examples:
```json
{ "scope": "project", "description": "Limit end-user transactions to $100 USD",
  "rules": [ { "action": "accept", "operation": "signEndUserEvmTransaction",
               "criteria": [{ "type": "netUSDChange", "changeCents": 10000, "operator": "<=" }] } ] }
```
```json
{ "scope": "project", "description": "Only allow typed data signing for approved contracts",
  "rules": [ { "action": "accept", "operation": "signEndUserEvmTypedData",
     "criteria": [ { "type": "evmTypedDataVerifyingContract",
                     "addresses": ["0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913"], "operator": "in" } ] } ] }
```
```json
{ "action": "accept", "operation": "signEvmTransaction", "criteria": [
  { "type": "evmAddress", "addresses": ["0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913"], "operator": "in" },
  { "type": "evmData", "abi": "erc20", "conditions": [ { "function": "transfer",
      "params": [ { "name": "value", "operator": "<=", "value": "10000" } ] } ] } ] }
```
Hash signing: `signEndUserEvmHash` takes no criteria - accept-all or reject-all. Operations: sign/send tx, message, typed data, hash, user operations, `sendEndUserEvmAsset`, `createEndUserEvmSwap`, Solana variants.
**Evaluation:** any matching `reject` wins regardless of order; else any matching `accept`; project-scope takes precedence over account-scope for API-key wallets; if neither matches, rejected when either policy has rules for the operation and **accepted when neither does** (i.e. no policy = allow all). Dry-run `simulate-policies` and `pause/resume` endpoints exist ([overview](https://docs.cdp.coinbase.com/wallets/security-and-policies/policy-engine/overview.md)). Managing policies requires API-key scope "Non-custodial > Manage".

**(c) Explain vs sign.** AgentKit: none (agent calls tool, tool signs). CDP: policy engine between API and enclave; no human-readable explanation layer in the policy engine; Wallet MCP uses approval link UI.
**(d) 712/approvals/Permit.** `evmTypedDataField` can bind Permit/Permit2 fields (spender, amount) via typed `types` + conditions; `evmData` with a custom ABI can bound `approve` amounts. `netUSDChange` is a simulation-derived USD criterion.
**(e) Limits.** Per-tx value/USD/allowlist/network; **no documented cumulative rolling windows** in the policy engine (session caps are a product-level feature of Agentic Wallets) [UNVERIFIED mechanism].
**(f) Simulation.** `netUSDChange` implies server-side simulation; `simulate-policies` is a policy dry-run, not a tx simulation.
**(g) Centralisation.** Full: CDP API, enclave, OFAC screen, KYT. Coinbase can see requests; keys not exposed per docs.
**(h) Incidents.** 2026 researcher disclosure: AgentKit prompt injection -> token transfers/unlimited approvals; Coinbase triaged as medium, $2,000 bounty - from researcher post and aggregators, **Coinbase advisory not found; "agent-level RCE" claim [UNVERIFIED]** ([x402warden write-up](https://457e884c.x402warden-blog.pages.dev/research/coinbase-agentkit-prompt-injection), [CraftedSignal](https://feed.craftedsignal.io/briefs/2026-04-coinbase-agentkit-prompt-injection/)).
**(i) Open.** AgentKit Apache-2.0 open; CDP enclave/policy engine closed (SDKs open).

---

## 4. Safe (Guards, Modules) and Zodiac Roles

### 4.1 Safe Guards / Modules
- **Guard interface (verbatim from source):** `ITransactionGuard.checkTransaction(to, value, data, Enum.Operation operation, safeTxGas, baseGas, gasPrice, gasToken, refundReceiver, signatures, msgSender)` and `checkAfterExecution(bytes32 hash, bool success)` ([GuardManager.sol](https://github.com/safe-global/safe-smart-account/blob/main/contracts/base/GuardManager.sol)). Docs warn a broken Guard can DoS the Safe ([Safe guards doc](https://docs.safe.global/advanced/smart-account-guards)).
- **Guard vs Modules gap:** transaction Guard (<=1.4.1) runs only on `execTransaction`, **not** on `execTransactionFromModule` - modules circumvent it ([Safe issue #335 via search](https://www.github.com/safe-global/safe-smart-account/issues/335), [Newton demo notes](https://safe-totp-demo.newton.xyz/guard)); Safe v1.5.0 adds a separate **module guard** (`setModuleGuard`) ([Safe Foundation blog](https://safefoundation.org/blog/introducing-safe-v1-5-0-module-guards-enhanced-smart-account-features)).
- **Modules:** can execute arbitrary txs; "Safe Modules can be a security risk" ([modules doc](https://docs.safe.global/advanced/smart-account-modules)).
- **Allowance Module (real struct):** `struct Allowance { uint96 amount; uint96 spent; uint16 resetTimeMin; uint32 lastResetMin; uint16 nonce; }`, `setAllowance(delegate, token, allowanceAmount, resetTimeMin, resetBaseMin)`, `executeAllowanceTransfer(...)` ([safe-modules AllowanceModule.sol](https://github.com/safe-global/safe-modules/blob/main/modules/allowances/contracts/AllowanceModule.sol)).
- Keys: owners' EOAs/passkeys/hardware; agent is a delegate or module caller. Everything on-chain; Safe{Wallet} UI/Tx Service are centralised conveniences.
- **Incident:** Bybit (Feb 2025, ~$1.4-1.5B): Safe{Wallet} developer machine compromised; malicious JS served from Safe's AWS S3 bucket altered the displayed tx while signers (hardware wallets, blind signing of a delegatecall) approved - contracts not at fault ([Cointelegraph](https://cointelegraph.com/news/safe-releases-post-mortem-update-cz-criticizes-response), [The Block](https://www.theblock.co/post/343530/lazarus-appears-to-compromise-safe-developer-machine-in-lead-up-to-1-5-billion-bybit-hack-report), [Decrypt](https://decrypt.co/307866)). Lesson: independent re-decoding on a separate path, and delegatecall prohibition.
- Safe + Blockaid + Tenderly in the Safe{Wallet} UI for simulation ([Safe help](https://help.safe.global/articles/3902870017-safe-wallet-security-with-tenderly-blockaid)).

### 4.2 Zodiac Roles Modifier
Sources: [docs](https://docs.roles.gnosisguild.org/), [repo](https://github.com/gnosisguild/zodiac-modifier-roles). **v2 = production; v3 = unreleased monorepo** (audited by Come du Crest, Oct 2026; contracts BUSL-1.1 converting to LGPL-3.0 on 2030-03-01; SDK LGPL-3.0; Solidity 0.8.37, Cancun).
- **Architecture:** module attached to a Safe (avatar); roles = bytes32 keys; members assigned via `assignRoles()`; execute with `execTransactionWithRole()`. Membership has optional start/end timestamps, optional use count, self-revocation ([membership](https://docs.roles.gnosisguild.org/general/membership)). Keys stay with Safe owners; agent holds only a member EOA.
- **Condition tree (schema):** node = `{encoding, children, operator, compValue}`; encodings `Static, Dynamic, Tuple, Array, AbiEncoded, EtherValue, None`; operators `Matches, Empty, EqualTo, EqualToAvatar, GreaterThan, LessThan, SignedIntGreaterThan/LessThan, Bitmask, WithinRatio, ArrayEvery, ArrayTailMatches, Slice, Pluck, ZipSome, ZipEvery, And, Or, WithinAllowance, CallWithinAllowance, Pass, Custom` ([conditions](https://docs.roles.gnosisguild.org/general/conditions)). Example tree (Balancer swap pinned to WETH/DAI, sender/recipient = avatar):
```
AbiEncoded
├── Matches (singleSwap tuple): EqualTo poolId; Or(assetIn WETH|DAI); Or(assetOut WETH|DAI)
└── Matches (funds tuple): EqualToAvatar(sender); EqualToAvatar(recipient)
```
- **Allowance (Solidity):** `struct Allowance { uint128 refill; uint128 maxRefill; uint64 period; uint128 balance; uint64 timestamp; }`; `WithinAllowance` on uint fields/ether value; `CallWithinAllowance` decrements balance by 1 per call (rate limit); consumption only settles if condition passes **and** the call succeeds; price adapters (Chainlink/TWAP-style) normalise multiple tokens to one budget ([allowances](https://docs.roles.gnosisguild.org/general/allowances), [price adapters](https://docs.roles.gnosisguild.org/general/price-adapters)).
- **SDK examples (verbatim):** `c.withinAllowance("my-allowance")`; `c.calldataMatches([], [], { etherWithinAllowance: "my-eth-allowance" })`; `c.calldataMatches(allow.curve.stETH_ETH_gauge["claim_rewards(address)"](c.avatar))` ([SDK conditions](https://docs.roles.gnosisguild.org/sdk/conditions)).
- **Unwrapping:** MultiSend batches are unwrapped and each inner call checked individually via `ITransactionUnwrapper.unwrap(to,value,data,operation)`; MultiSendUnwrapper `0xB4Cd4bb764C089f20DA18700CE8bc5e49F369efD` ([unwrapping](https://docs.roles.gnosisguild.org/general/unwrapping)).
- **Signature scoping (v3, strong on (d)):** Safe signs by writing `signedMessages[hash]=1` (EIP-1271); Roles scopes this by routing through `SignTypedMessageLib.signTypedMessage(domain,message,types)` (EIP-712) and `personalSign(message)` (EIP-191) via delegatecall and applying conditions to the decoded domain/message; `types` argument pinned exactly; `personal_sign` only **prefix** constrainable (bitmask) - trailing nonces etc. unchecked ([signing](https://docs.roles.gnosisguild.org/general/signing)). Integration tests cover `personal_sign` and EIP-712.
- **ERC-20 approvals:** modelled as ordinary function-call conditions (e.g. `approve(spender in allowlist, amount WithinAllowance)`).
- **Simulation/decoding:** Zodiac OS app UI, annotations (`/general/annotations`) - [decoding details NOT FETCHED].
- **Centralisation:** none on-chain; Zodiac OS app/subgraph optional. Allowance management UI tied to Zodiac OS accounts.
- **Incidents:** none verified this session. Limitations: custom conditions must not hold per-tx state; EIP-712 permission must match exact type layout; ENS migrated v1->v2 after audits ([ENS forum](https://discuss.ens.domains/t/ep-5-12-roles-modifier-v2-migration-updates-to-endowment-permissions/19173/3)).
- **Gas/UX cost:** every call pays on-chain condition evaluation; revoking requires a tx (member can self-revoke).

---

## 5. Turnkey, Lit Protocol, Privy

### 5.1 Turnkey ([overview](https://docs.turnkey.com/concepts/policies/overview), [Ethereum examples](https://docs.turnkey.com/concepts/policies/examples/ethereum), [agentic wallets](https://docs.turnkey.com/solutions/company-wallets/agentic-wallets), [secure enclaves](https://docs.turnkey.com/security/secure-enclaves))
- **(a) Keys:** AWS Nitro Enclaves running QuorumOS; remote attestation; policy engine runs **inside** the enclave next to key generation/signing; agent holds a P-256 API key only; keys never leave enclave.
- **(b) Schema:** `{policyName, notes, effect: EFFECT_ALLOW|EFFECT_DENY, consensus, condition}` in a CEL-like language. Real examples:
```json
{ "policyName": "Limit WETH transfers", "notes": "", "effect": "EFFECT_ALLOW",
  "condition": "eth.tx.contract_call_args['wad'] < 1000000000000000000 && eth.tx.contract_call_args['dst'] == '0x08d2b0a37F869FF76BACB5Bab3278E26ab7067B7'" }
```
```json
{ "policyName": "Allow Permit2 batch only for USDC", "notes": "", "effect": "EFFECT_ALLOW",
  "condition": "eth.eip_712.domain.name == 'Permit2' && eth.eip_712.primary_type == 'PermitBatchTransferFrom' && eth.eip_712.message['permitted'].all(p, p['token'] == '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48') && activity.type == 'ACTIVITY_TYPE_SIGN_RAW_PAYLOAD_V2'" }
```
```json
{ "consensus": "approvers.any(user, user.id == '4b894565-fa11-42fc-b813-5bf4ea3d53f9')", "condition": "eth.tx.to == '<ALLOWED_ADDRESS>'" }
```
Also EIP-7702 authorization policies (deny chainId 0 "valid on every EVM chain"; deny Type-4 txs; allow-list delegate addresses), EIP-3009 and EIP-2612 matching, `executeBatch` call-count/target checks, "Deny NO_OP hash signing".
- **Evaluation:** root quorum bypasses everything; else explicit DENY wins; else ALLOW; else implicit deny. Agents must be non-root ("Root users bypass the policy engine entirely").
- **(c)** Personas Worker/Observer/Approver; `consensus` requires human/agent co-approval for high value; agent never sees key.
- **(e) Limits:** per-signing value caps, destination/function allowlists, nonce/chain checks. **Cumulative/rolling spend or rate limits: [NOT FOUND] in Turnkey docs** (search confirmed no stateful counters) - need external layer.
- **(f)** Policy sees decoded calldata (ABI upload needed) and EIP-712 fields; no built-in simulation of asset deltas [UNVERIFIED].
- **(g)** Turnkey API is a trust point; enclave attestation lets verification; open-source components (QuorumOS) [licensing not confirmed here].
- **(h)** None found.

### 5.2 Lit Protocol (current "Chipotle", v3) ([architecture](https://developer.litprotocol.com/architecture/index.md), [chain secured](https://developer.litprotocol.com/architecture/chain-secured.md), [groups](https://developer.litprotocol.com/architecture/groups.md), [auth model](https://developer.litprotocol.com/architecture/authModel.md))
- **Major change:** the old decentralised threshold-signing network is replaced (per current docs) by a **single attested TEE (Intel TDX on Phala/dstack)** that holds the root key; authority lives on **Base** smart contracts (Account, API-key registry, PKP registry, Groups); the Lit multisig approves release hashes in an on-chain KMS gate. I did not verify how/when older "Datil/Naga" networks were sunset **[NOT FOUND]**.
- **PKP** = key derived in the TEE from root key + path, never exported. **Lit Action** = immutable JS identified by IPFS CID (hash of code); "Action and key must be in the same group or nothing gets signed." Code is sent with the request; TEE hashes it.
- **Policy is code**, e.g. the video: "approves a payment when the amount is 1,000 or less". Minimal example from docs:
```js
async function main() {
  const res = await fetch("https://api.example.com/eth-price");
  const { price } = await res.json();
  const wallet = new ethers.Wallet(await Lit.Actions.getLitActionPrivateKey());
  const signature = await wallet.signMessage(`ETH price: ${price}`);
  return { signature, signer: wallet.address };
}
```
Group/usage-key scopes: `execute_in_groups: [0]` = wildcard (runs any code, but PKP use still needs a group).
- **(c)** The Action itself can implement "decode -> check -> sign"; immutability gives verifiable policy; a "Derived Actions" pattern stamps constants into audited templates.
- **(d,e)** Whatever the Action implements; no built-in limits schema.
- **(g)** Intel TDX trust, Phala cloud, Lit multisig for release approvals, Base RPC; "Attestation tells you what code is running. It doesn't prove that the code is free of bugs, and it relies on Intel's hardware being secure."
- **(h)** Not assessed [NOT FOUND incidents this session].
- **(i)** Source open per docs ("The source is open"); API-mode accounts are Lit-owned (convenience custody), ChainSecured mode wallet-owned.

### 5.3 Privy ([policies overview](https://docs.privy.io/controls/policies/overview.md), [stateful](https://docs.privy.io/controls/policies/stateful-policies.md), [architecture](https://docs.privy.io/security/wallet-infrastructure/architecture), [key quorums](https://docs.privy.io/controls/quorum-approvals/overview))
- **(a)** AWS Nitro TEEs; keys sharded 2-of-2 Shamir (enclave share + auth share stored by Privy, released only with valid credentials); signing reconstitutes key in memory then discards; open-source `shamir-secret-sharing`; TEE code changes need multiple reviewers + hardware keys.
- **(b) Schema:** policy `{version:'1.0', name, chain_type, rules[]}`; rule `{name, method, conditions[], action: ALLOW|DENY}`; condition `{field_source, field, operator, value, abi?}`; `field_source` values `ethereum_transaction, ethereum_calldata, ethereum_typed_data_domain, ethereum_typed_data_message, system, reference`...; operators `eq neq lt lte gt gte in in_condition_set contains starts_with ends_with`; methods incl. `eth_sendTransaction`, `eth_signTypedData_v4`, `exportPrivateKey`, `*`. Example (from docs summary): ALLOW `eth_sendTransaction` with `ethereum_calldata` `transfer.amount lte`, `eth_signTypedData_v4` with `ethereum_typed_data_message` `value lte` and a `typed_data` block whose `types` "must match ... exactly". Deny > allow; missing rule for a method => denied.
- **Stateful aggregations (rate/spend limits, real shape):**
```json
{ "method": "eth_signTransaction",
  "metric": { "field": "transfer.amount", "field_source": "ethereum_calldata", "function": "sum", "abi": [ "...transfer(address recipient,uint256 amount)..." ] },
  "window": { "type": "rolling", "seconds": 86400 } }
```
window min 3600s / max 259200s; `group_by` (chain_id, recipient); max 10 aggregations/app; referenced in a policy via `field_source: "reference"`, `field: "aggregation.<id>"`. **Warning in docs:** values update *after* signing, so concurrent requests can all pass - "designed for disaster prevention... rather than strict real-time enforcement."
- **(c)** Owners/key quorums: m-of-n authorization signatures required to change policy or execute; queued human approval in Dashboard; enforced inside TEE. Simulation runs before policy evaluation for sign-and-broadcast. Privy blog on Blockaid scanning ([Privy](https://privy.io/blog/transaction-scanning)).
- **(g)** Privy API/TEE; Stripe-owned [FROM-MEMORY, unverified]. **(h)** none found. **(i)** mostly closed; some libs open.

---

## 6. MetaMask Smart Accounts Kit (ERC-7715 / ERC-7710 / caveat enforcers), Rabby, Brian, Armor, Dawn

### 6.1 MetaMask Smart Accounts Kit (formerly Delegation Toolkit)
Sources: [kit docs dump](https://docs.metamask.io/llms-smart-accounts-kit-full.txt), [EIP-7715](https://eips.ethereum.org/EIPS/eip-7715), [delegation-framework](https://github.com/MetaMask/delegation-framework).
- **(a)** Keys in the user's MetaMask (extension) / smart account (user must be upgraded to a MetaMask smart account, EIP-7702 or 4337); agent/dapp holds a **session account** (may be an unfunded EOA) that redeems permissions via the **Delegation Manager**. Redelegation can only narrow authority.
- **(b) ERC-7715 request (verbatim from docs):**
```ts
const grantedPermissions = await walletClient.requestExecutionPermissions([{
  chainId: chain.id, expiry,
  to: sessionAccount.address,
  permission: { type: 'erc20-token-periodic',
    data: { tokenAddress, periodAmount: parseUnits('10', 6), periodDuration: 86400,
            justification: 'Permission to transfer 10 USDC every day' },
    isAdjustmentAllowed: true } }])
```
Supported types: `erc20-token-allowance`, `erc20-token-periodic`, `erc20-token-stream`, `native-token-allowance|periodic|stream`, `token approval revocation` (kit >= v1.6.0, not yet in MetaMask production). Response includes `context`, `dependencies`, `delegationManager` (spec). **Delegation scopes:** spending-limit (ERC-20/native/ERC-721; periodic/streaming/transfer), function-call, ownership-transfer; scope + extra caveats:
```ts
createDelegation({ scope: { type: ScopeType.Erc20PeriodTransfer, tokenAddress, periodAmount: parseUnits('10', 6),
  periodDuration: 86400, startDate }, to: delegateAccount, from: delegatorAccount, environment })
```
**Caveat enforcers (docs list):** `allowedCalldata, allowedMethods, allowedTargets, argsEqualityCheck, blockNumber, deployed, erc1155BalanceChange, erc20BalanceChange, erc20PeriodTransfer, erc20Streaming, erc20TransferAmount, erc721BalanceChange, erc721Transfer, exactCalldata, exactCalldataBatch, exactExecution, exactExecutionBatch, id, limitedCalls, multiTokenPeriod, nativeBalanceChange, nativeTokenPayment, nativeTokenPeriodTransfer, nativeTokenStreaming, nativeTokenTransferAmount, nonce, ownershipTransfer, redeemer, specificActionERC20TransferBatch, timestamp, valueLte, approvalRevocation` (the last has flags for `erc20Approve, erc721Approve, erc721SetApprovalForAll, permit2Approve, permit2Lockdown, permit2InvalidateNonces`). Hooks: `beforeAllHook, beforeHook, afterHook, afterAllHook` (revert = whole redemption cancelled). Execution modes `SingleDefault|SingleTry|BatchDefault|BatchTry` (ERC-7579); no Batch-compatible enforcers shipped.
  Docs warnings: "Without caveat enforcers, a delegation has infinite and unbounded authority"; "Caveat enforcers... do not guarantee a final state post-redemption."
- **(c)** ERC-7715 UI in MetaMask shows human-readable grant (start time, amount, period), user may adjust if `isAdjustmentAllowed`; raw delegations "are not human-readable" and **cannot be signed via the extension** because unconstrained delegations would expose the whole wallet - the reason for 7715.
- **(d)** Off-chain EIP-712 is the delegation signature itself; Permit2 revocation/lockdown has dedicated caveat; `erc20BalanceChange` afterHook enables outcome-based checks (balance delta) - rare pattern.
- **(e)** periodic, streaming (linear), limitedCalls, timestamp/blockNumber windows, nonce.
- **(f)** No simulation in the kit itself; wallet UI summarises.
- **(g)** On-chain enforcement (trust-minimised); bundler/paymaster, 1Shot-type relayers; MetaMask extension version gate (>= v13.23.0 for periodic/stream).
- **(h)** Consensys Diligence audits 2024-05/06 (DeleGator), 2024-08, 2024-10, 2025-04 ([audit list](https://diligence.consensys.io/audits/2025/04/metamask-delegation-framework-april-2025)); specific findings **not read** [UNVERIFIED]. Spec issues: EIP-7715 still Draft; example typos (`ruleTypes` vs `rulesTypes`, `0x0x`).
- **(i)** Framework and kit open source (MIT/Apache - license not re-checked [UNVERIFIED]); MetaMask extension permission UI is in MetaMask Flask/production.

### 6.2 Rabby Wallet (DeBank) - pre-execution + security engine
Sources: [RabbyHub/Rabby](https://github.com/RabbyHub/Rabby) (MIT, brand reserved - [LICENSE](https://raw.githubusercontent.com/RabbyHub/Rabby/develop/LICENSE)), [rabby-security-engine rules](https://raw.githubusercontent.com/RabbyHub/rabby-security-engine/main/src/rules/index.ts), [@rabby-wallet/rabby-api typings](https://unpkg.com/@rabby-wallet/rabby-api@latest/dist/index.d.ts) (npm license: UNLICENSED).
- **(a)** Browser extension (MV3), keys local; hardware/WalletConnect; no agent mode found [NOT FOUND]. Repo contains `.claude`, `AGENTS.md`, `skills/` dev tooling only.
- **(b) Rule schema (real TS):**
```ts
{ id: "1071", enable: true, valueDescription: "Spender address is an Externally Owned Account (EOA)",
  valueDefine: { type: "boolean" }, defaultThreshold: { danger: true }, customThreshold: {},
  requires: ["permit2"], async getValue(ctx) { return ctx.permit2!.isEOA; },
  descriptions: { danger: "The spender address is an Externally Owned Account (EOA), potentially a scam address" } }
```
Rule files per action type: connect, swap, send, tokenApprove, nftApprove, collectionApprove, permit, permit2, batchPermit2, sellNFT, buyNFT, swapTokenOrder, crossToken, verifyAddress, createKey, revokeToken, transferOwner, addLiquidity, assetOrder. User data lists: origin/contract/address white- and blacklists. Examples: permit2 rule 1073 "Contract deployment duration" warning if < 3 days; rule 1149/1150 "$0 trust value" warns unless `isManualSafe`. Context for send includes `receiverIsSpoofing`, `hasReceiverMnemonicInWallet`, `onTransferWhitelist`, CEX deposit detection.
- **(c)** Parses -> pre-executes -> shows the result; user signs. Typed data and text have explain endpoints (`explainTypedData`, `explainText`, `preExecTx`, `checkOrigin`).
- **(d)** First-class Permit/Permit2/batch-Permit2 rules - best-in-class on consumer side.
- **(f)** Simulation is **server-side** via Rabby API (`preExecTx`) - not local EVM fork **[inferred from API typings; contradicts blog claims of "local-first"; treat blog claims UNVERIFIED]**.
- **(g)** Everything depends on `api.rabby.io`-style backend data (risk exposure, trust value, contract deploy age) - signed data leaves the device.
- **(h)** Time-of-check/time-of-use gap (state changes post-simulation) - generic ([Spark glossary](https://www.spark.money/glossary/transaction-simulation)); manual-review overrides add centralised whitelisting (PRs referenced: [rabby-security-engine #33](https://github.com/RabbyHub/rabby-security-engine/pull/33)).
- **(i)** Extension and rules engine open; risk data/backend closed.

### 6.3 Brian (Brian Know, brianknows.org)
- Intent-to-calldata API: `/agent/transaction`, `/agent/knowledge`, `/agent/smart-contracts`; SDK `@brian-ai/sdk`; base URL `https://api.brianknows.org`; non-custodial: returns tx objects to be signed by the user's wallet ([npm](https://npmjs.com/package/@brian-ai/sdk), [search digest](https://www.coinex.com/en/academy/detail/2073-brianknowsai-unleashing-the-power-of-web3-intents-with-ai)).
- **Status unclear:** `docs.brianknows.org` DNS failed from here (ENOTFOUND); an aggregator lists it "Inactive/Support Ended" **[UNVERIFIED]**.
- No policy engine, no spend limits, relies on server-side LLM parsing => classic "prepare" service; trust problem: the calldata comes from a centralised API so it must be re-decoded client-side.

### 6.4 Armor Wallet and Dawn Wallet
- **Armor**: Solana-first, MCP gated by Armor NFT for API key; Ethereum "in beta"; claims daily trading limit in natural language, wallet compartments, 2FA - from co-founder interview only **[UNVERIFIED]** ([LobeHub MCP](https://lobehub.com/ja/mcp/armorwallet-armor-crypto-mcp), [human.tech interview](https://human.tech/blog/would-you-trust-an-ai-agent-with-your-private-key)). Docs for policy schema **[NOT FOUND]**.
- **Dawn Wallet**: iOS Ethereum wallet; "Dawn AI" chat assistant (send/swap/bridge/lend, credit per prompt); acquired by Tools for Humanity (World), app "winding down" (June 2025) ([crypto.news](https://crypto.news/world-apps-parent-company-acquires-dawn-wallet-warns-of-an-app-wind-down/), [Dawn AI post](https://dawn.mirror.xyz/FfACsjIOJThaol4bxb8ZmTO-tqqrvUF4SAQqrs7qWy0)). Not an autonomous agent; user signs each tx. No policy schema.

---

## 7. Other players (short entries)

| Player | What / architecture | Notes and links |
|---|---|---|
| **Blockaid** | Scanning API (tx simulation, malicious dApp/contract/signature detection) used by MetaMask, Privy, Ronin, Safe | self-reported 97% detection - unverified vendor claim ([Blockaid](https://blockaid.io/use-cases/wallet-security), [Privy](https://privy.io/blog/transaction-scanning)). Closed, central API sees every tx |
| **Wallet Guard** | Open-source extension intermediary showing simulation | [repo](https://www.github.com/wallet-guard/wallet-guard-extension); acquired by Consensys for MetaMask per market overview [UNVERIFIED] |
| **Pocket Universe, Fire** | Consumer pre-sign extensions | Kerberus acquired both per overview; Pocket Universe acquisition dated Aug 2025 by CB Insights [UNVERIFIED] ([CB Insights](https://www.cbinsights.com/company/pocket-universe/alternatives-competitors)) |
| **Harpie, Kerberus (other)** | Harpie = on-chain wallet-protection/ frontrunning-recovery service | **[NOT FOUND]** current docs fetched; not researched |
| **GOAT SDK** (Crossmint) | MIT; wallet packages (viem, Crossmint, Lit, Safe, Solana...) + plugin factories -> tools for LangChain/Vercel AI | [repo](https://github.com/goat-sdk/goat); maintenance appears stalled (core 0.5.0 May 2025; main untouched since Aug 2025 per [Alchemy comparison](https://www.alchemy.com/blog/solana-agent-kit-vs-goat-vs-elizaos)) [UNVERIFIED]. No policy layer of its own |
| **Olas / Pearl** | Agents' on-chain identity = Safe (often 1-of-1); agent signer is an encrypted-keystore EOA decrypted at startup; Safe Guards optional | [Safe blog](https://safe.global/blog/the-new-ai-agent-economy-will-run-on-smart-accounts), [Pearl checklist](https://stack.olas.network/pearl/agent-integration-checklist/); independent audit [NOT FOUND] |
| **ElizaOS onchain plugins** | Agent framework; wallet plugins use plain keys | Princeton "AI Agents in Cryptoland / Real AI Agents with Fake Memories": memory-injection leads to unauthorised transfers; prompt defenses fail ([arXiv 2503.16248](https://arxiv.org/html/2503.16248v1), [Decrypt](https://decrypt.co/318200)) |
| **Alchemy** | (1) CLI agent wallets: local P-256 key, dashboard-approved session with capabilities+expiry, custody via embedded partner (Privy default), two-step pre-sign check, instant revocation; (2) Wallet APIs session keys on Modular Account V2 via EIP-7702 (ERC-20 limits, gas limits, time windows) | [overview](https://www.alchemy.com/overviews/agent-wallets-session-permission-model.md), [session key permissions](https://alchemy.com/docs/wallets/smart-contracts/modular-account-v2/session-key-permissions) |
| **thirdweb** | AI wallet/engine | **[NOT FOUND]** this session |
| **Cobo Agentic Wallet** | Per-tx caps + rolling-window counters, "Pact" policies | [docs](https://www.cobo.com/products/agentic-wallet/manual/security/spend-limits) |
| **Crossmint / DFNS / Fireblocks** | Custodial/MPC with policy engines | mentioned in comparisons; not researched |
| **PolicyLayer, joi-presign, sentry (x402 pre-sign)** | Third-party pre-sign checks for agents | [joi-presign](https://github.com/joi-agent/joi-presign), [sentry](https://github.com/MELcodes99/sentry) - small projects, claims unverified |
| **Grok/X wallet drain (May 2026)** | ~$150k drain via prompt injection encoded in Morse | single secondary source [UNVERIFIED] ([BlockEden](https://blockeden.xyz/blog/2026/04/11/coinbase-agentic-wallet-ai-agent-private-key-security/) lists context) |

---

## 8. Cross-cutting: separating "explain/prepare" from "sign"

| Product | Mechanism | Strength of separation |
|---|---|---|
| MetaMask Agent Wallet | Agent rules (prompt text) + server policy + out-of-band 2FA | Medium: policy and 2FA are real; "show user then confirm" is advisory |
| WalletChan | Popup per tx via WalletConnect; or scoped delegation | Strong in `walletconnect` profile; weaker in `agent` / none in `agent-eoa` |
| Coinbase Wallet MCP | Approval link per write | Strong (human) ; AgentKit: none |
| Safe/Zodiac | Sign = multisig; agent = role member constrained on-chain | Strong, on-chain |
| Turnkey/Privy | Enclave policy + quorum/consensus | Strong, off-chain |
| ERC-7715 | Wallet-rendered grant UI, agent redeems | Strong (grant-time human review), then autonomous |
| Rabby | Wallet explains, user signs | Human-only |

## 9. Comparison matrix

| | Key custody | Policy enforcement point | Schema | Cumulative limits | Time/expiry | EIP-712 / Permit handling | Human approval | Simulation/decoding | Central dependency | Open source |
|---|---|---|---|---|---|---|---|---|---|---|
| MetaMask Agent Wallet | TEE server (or local mnemonic) | Server pre-sign | YAML (fields unpublished) | 24h rolling USD outflow (excl. signatures) | 24h | Allowed in Guard; Permit2 not counted | 2FA phone/email | Simulate + Blockaid + `mm decode` | MetaMask service, relay, Blockaid | CLI unclear; plugins examples public |
| WalletChan MCP | Local ext / local agent EOA | Wallet popup or on-chain ERC-7710 caveats | Delegation scope | via caveats | expiry | SIWE/x402 helpers | Popup | Ext. simulation | WC relay, 1Shot, walletchan API | MIT/GPL |
| Coinbase CDP / AgentKit | Nitro TEE | Server pre-sign (policy engine) | JSON rules | not in engine (session caps product-level) | no | typed-data field + verifyingContract criteria | none by default (AgentKit) | netUSDChange + policy dry-run | Coinbase | AgentKit open; CDP closed |
| Safe + Guard/Module | Owners' keys | On-chain | Solidity | Allowance module | resetTimeMin | EIP-1271 only | m-of-n sigs | UI (Blockaid/Tenderly) | none on-chain | open |
| Zodiac Roles | Safe owners | On-chain module | Condition tree + Allowance | Yes (refill/period/balance, price adapters) | membership start/end; periods | Typed/personal sign scoping (v3) | Owners configure; role executes | Zodiac OS UI | none on-chain | BUSL (contracts), LGPL SDK |
| Turnkey | Nitro enclaves | In-enclave | JSON + CEL expr | None found | nonce/chain only | Rich (Permit2, 2612, 3009, 7702) | consensus quorum | ABI decode | Turnkey | partly (QuorumOS) |
| Lit (Chipotle) | Single TDX TEE + on-chain groups | Action code in TEE | JS code | custom | custom | custom | custom | custom | Phala/Intel/Lit multisig | source open |
| Privy | Nitro, 2-of-2 shards | In-TEE | JSON rules+aggregations | Yes rolling 1-72h (best-effort) | window only | typed data fields | key quorums | sim before policy; Blockaid | Privy | mostly closed |
| Smart Accounts Kit | MetaMask smart account | On-chain caveats + wallet grant UI | ERC-7715 JSON + scopes | periodic/stream/limitedCalls | expiry/timestamp | revocation caveat for Permit2 | grant-time | UI | bundler, extension version | open framework |
| Rabby | Local | Wallet UI warnings only | TS rule objects | no | no | strong Permit rules | user | server pre-exec | Rabby API | extension open, data closed |

## 10. Patterns worth copying

1. **Default-deny, deny-overrides** evaluation, with operation-scoped rules (Privy, Turnkey, CDP all converge). Note CDP's "no rules => allow" default is a footgun; require explicit baseline policy.
2. **Typed-data first-class conditions** that bind to `domain.name`, `verifyingContract`, `primaryType`, and nested message fields incl. spender/amount/deadline (Turnkey Permit2 examples, CDP `evmTypedDataField`, Privy `typed_data.types` exact match, Zodiac pinned `types`).
3. **Aggregations as separate objects referenced by policy** (Privy `reference`, window, group_by) and **Zodiac Allowance** `{refill, maxRefill, period, balance, timestamp}` with price adapters for a common denomination. Add atomic reserve-then-commit to fix Privy's post-sign race.
4. **Tighten-immediately / loosen-with-2FA** asymmetry for policy edits (MetaMask).
5. **Out-of-band approval channel** the agent cannot reach (phone push, email link, wallet popup, key-quorum) with a `pollingId` + explicit `AWAITING_*` state; agents told not to retry (MetaMask agent rules).
6. **Grant-time human-readable permission UI** with `isAdjustmentAllowed`, expiry, justification (ERC-7715); redelegation can only narrow.
7. **Outcome-based post-conditions** (`erc20BalanceChange`/afterHook, Roles Allowance only on success) rather than only pre-call checks.
8. **Per-call decoding of batches** (Zodiac MultiSend unwrapper; Turnkey `executeBatch` count/target rules).
9. **Policy dry-run endpoint** (`simulate-policies`, CDP) and pause/resume.
10. **Content-addressed, immutable policy code** attested to the user (Lit CID + attestation) - verifiable "what rules are running".
11. **Persona separation**: Worker / Observer / Approver; never share wallets across trust levels (Turnkey).
12. **Pre-sign risk rules as data**: rule id, valueDefine, thresholds danger/warning, human description (Rabby) - good for explainability and user overrides.
13. **EIP-7702 hygiene**: deny chainId 0 authorizations, deny Type-4 by default (Turnkey).
14. **Strict tool surface**: allowlisted hosts, pinned CLIs, no arbitrary shell (WalletChan MCP); plugin capability consent with lifecycle scripts disabled (MetaMask plugins).

## 11. Anti-patterns to avoid

1. **Advisory-only gating**: telling the LLM "ask the user first" (MetaMask agent-rules) or shipping tools that sign directly (AgentKit) - injection defeats it. Enforcement must be outside the model's control.
2. **Spend limits that ignore signatures** (MetaMask outflow excludes Permit2; x402 `exact` pre-authorizations) - a permit is a spend.
3. **Allowing all EIP-712 in "safe" mode** (MetaMask Guard permits EIP-712 signing).
4. **Hash/raw-signing endpoints without criteria** (CDP `signEndUserEvmHash`, Turnkey NO_OP hash) - deny by default.
5. **Default-allow when no policy** (CDP "accepted when neither [policy] does").
6. **Stateful counters updated after signing** (Privy) - race. Use reserve/commit.
7. **Unsandboxed in-process plugins** with the signer in scope (MetaMask plugins run unsandboxed).
8. **Raw-key "agent-eoa" escape hatch** adjacent to the safe path (WalletChan) - one config flip removes protection.
9. **Prefix-only message constraints** for `personal_sign` (Zodiac) leave nonces/payload unconstrained; SIWE needs domain AND statement scoping.
10. **Single-source simulation/risk data** (Blockaid or Rabby backend) with TOCTOU gaps; no re-simulation at broadcast time.
11. **UI as the sole trust anchor** (Bybit: signers saw spoofed UI; hardware wallets blind-signed a delegatecall) - add independent decoding path and forbid delegatecall by policy.
12. **Guards that modules can bypass** (Safe <= 1.4.1); and guards that can brick the account.
13. **Root/admin identities that bypass policy** (Turnkey root quorum; Lit wildcard `execute_in_groups:[0]`) used for agents.
14. **Unbounded delegation** without caveats (explicit warning in MetaMask docs).
15. **Shared agent memory/context** across users (ElizaOS memory injection).

## 12. Open questions / gaps for follow-up
- MetaMask `mm wallet policy template` YAML field names (needs install + run) - not retrievable via docs.
- MetaMask `agentic-cli` repo accessibility and LICENSE text.
- Zodiac Roles v3 on-chain struct definitions (docs page omitted Solidity; read `packages/evm/contracts`).
- Turnkey stateful/velocity limits (not in docs fetched).
- Harpie, Kerberus (own product), thirdweb engine, Fireblocks/DFNS were not researched.
- Consensys Diligence audit findings for caveat enforcers were not read.
