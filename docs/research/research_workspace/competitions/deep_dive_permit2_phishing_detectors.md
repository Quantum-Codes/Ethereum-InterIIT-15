# Deep dive: Permit / Permit2 / EIP-712 phishing detectors

Reviewed 2026-11-09 from shallow clones (HEAD). Both repos reachable. Files read only, nothing executed.

* A1 `DraintAi/draint-fe` -> `snap/` (MetaMask Snap, v0.1.1)
* A2 `wallet-guard/wallet-guard-extension` (Chrome MV3 extension, v1.4.0, last commit "fix: remove auto-open dashboard (#175)", dated 2025-05-05; interception is **sunset**)

## 0. Headline findings (read this first)

1. **Draint's snap contains no LLM and no heuristic scoring.** The brief mentioned a "remote LLM"; I grepped the whole repo (`llm|openai|anthropic|gemini|claude|gpt`): only PNG hits. The snap does exactly one thing: extract spender/delegate addresses, POST `{chainId, target}` to a backend (`draint-be`, a separate repo, not reviewed), and render the returned `{riskScore, severity, matchedPattern, reasons[]}`. Any heuristic/LLM lives server-side and is invisible to this review. Only the address + chainId leave the machine (no amounts, no origin, no token).
2. **Draint decodes almost none of Permit2.** It reads `message.spender` (and `message.details.spender`) only. It never reads token, amount, expiration, sigDeadline, nonce, `permitted`, `witness`, or domain.verifyingContract, and never checks that the domain really is Permit2 (0x000000000022D473030F116dDEE9F6B43aC78BA3). The "decoder" is a primaryType string match.
3. **Wallet Guard sends the whole typed-data message + domain to its API** (`api.walletguard.app`) but strips `types` and decodes nothing locally: all decode/score logic is server-side. Its repo is a thin client: provider proxy -> POST -> render. It also announces itself as **sunset** (transaction proxying disabled in `contentScripts.tsx`).
4. Both are **fail-open** on backend failure (Draint: `catch { return null }`; Wallet Guard: error branch with bypass UI, and immediate "Continue" when disabled).
5. Neither repo is an offline, deterministic, locally-explainable verifier. That is the gap our access layer can fill.

---

## A1. DraintAi/draint-fe `snap/`

### Architecture & trust boundaries
```
dApp -> MetaMask (eth_signTypedData_v3/v4, eth_sendTransaction)
          |  onSignature({signature, signatureOrigin}) / onTransaction({transaction, chainId, transactionOrigin})
          v
   Snap sandbox (SES, no `process`) --fetch POST /api/classify {chainId,target}--> draint-be (vercel.app)
          |                                                 [verdict authority is remote]
          v  returns {severity, content: JSX Banner} -> shown INSIDE MetaMask confirmation as "insight"
```
* The snap runs in MetaMask's sandbox, so the insight cannot be spoofed or suppressed by the dApp page (unlike an injected-proxy extension). It cannot **block** signing: Snap insights are advisory (user can still click Sign). `severity: critical` only changes banner styling.
* Verdict authority = remote backend over TLS (`https://draint-be.vercel.app` per README/.env.example). The URL is baked in at build time via `snap.config.ts` `environment.DRAINT_API_BASE` with **default `http://localhost:3001`** (plain HTTP). A build without the env var ships a snap that calls localhost and, since every classify error returns null, silently fails open. `src/api.ts` has a long comment about this footgun.
* `snap.manifest.json` `source.shasum` pins `dist/bundle.js`, published as npm `@draint/snap`; MetaMask verifies at install. (I did not rebuild to verify the shasum.)

### Manifest permissions (`snap/snap.manifest.json`, verbatim)
```json
"initialPermissions": {
  "endowment:signature-insight": { "allowSignatureOrigin": true },
  "endowment:transaction-insight": { "allowTransactionOrigin": true },
  "endowment:rpc": { "dapps": true, "snaps": false },
  "endowment:page-home": {},
  "endowment:network-access": {},
  "snap_dialog": {},
  "snap_manageState": {}
}, "platformVersion": "10.3.0"
```
* `allowSignatureOrigin` / `allowTransactionOrigin`: snap sees the requesting dApp origin (stored in local alert state, NOT sent to the backend).
* `endowment:rpc {dapps:true}`: **any website** can call `wallet_invokeSnap` -> `classify`, `getAlerts`, `clearAlerts`. `getAlerts` hands the persisted alert ring (origin, target, score) to any dApp; `clearAlerts` lets any dApp erase the evidence; `classify` makes the snap hit the backend on a site's behalf. `dapps:true` is not needed for insight handlers.
* `endowment:network-access`: unrestricted fetch (MetaMask does not scope by domain).

### Handlers (`snap/src/index.tsx`)
`onSignature`:
```ts
if (signature.signatureMethod !== "eth_signTypedData_v4" && !== "eth_signTypedData_v3") return null;
const targets = extractPermitTargets(signature);
if (targets.length === 0) return null;
const target = targets[0];                      // only the FIRST spender is classified
const chainId = domain?.chainId ? Number(domain.chainId) : 1;   // chain from attacker-controlled domain, default 1
try { verdict = await classifyAddress(chainId, target); } catch { return null; }   // fail-open
if (verdict.severity === "safe" || verdict.severity === "unknown") return null;      // "unknown" shows NOTHING
return { severity: critical|warning, content: renderWarning(...) };
```
`onTransaction`: collects EIP-7702 `authorizationList[].address` plus `tx.to`, classifies all with `Promise.all(... .catch(() => null))`, shows the worst. `worst.severity === "safe"` -> `renderSafePanel(n)`; `unknown` -> null. If **all** classify calls fail, `valid=[]`, `worst` undefined, and `if (!worst || ...) return renderSafePanel(targets.length)`: **a backend outage renders a SAFE panel.**

### Permit/Permit2/EIP-712 decode: `snap/src/permit.ts` (complete logic)
```ts
// ERC-2612
if (primaryType === "Permit" && isAddress(message.spender)) targets.push(spender)
// Permit2: PermitSingle | PermitBatch | PermitTransferFrom
if (primaryType in {PermitSingle, PermitBatch, PermitTransferFrom}) {
  if (isAddress(message.spender)) targets.push(message.spender)
  const details = message.details;  if (details && isAddress(details.spender)) targets.push(details.spender)
}
isAddress = /^0x[a-fA-F0-9]{40}$/
```
Field coverage:

| Field / type | Read? | Notes |
|---|---|---|
| `Permit.spender` | yes | |
| `Permit.value/nonce/deadline/owner` | no | unlimited vs 1 wei look identical |
| `PermitSingle.spender` | yes | in real Permit2 it is top-level, correct |
| `PermitSingle.details.{token,amount,expiration,nonce}` | no | `details` read only for a nonexistent nested `details.spender` |
| `PermitBatch.details[]` | no | `details` is an array; `.spender` on an array is undefined |
| `PermitTransferFrom.spender` | yes | the signed struct is `PermitTransferFrom(TokenPermissions permitted,address spender,uint256 nonce,uint256 deadline)` (confirmed in the ERC-7730 registry descriptor), so the spender check works; but `permitted{token,amount}` and `deadline` are never read |
| `PermitBatchTransferFrom`, `*WitnessTransferFrom` | no | not in list |
| `DaiPermit` (`holder, spender, nonce, expiry, allowed`) | only if primaryType is "Permit" | |
| Seaport `OrderComponents`, CoW, UniswapX orders | no | |
| `domain.verifyingContract` / `domain.name` | no | never checked as canonical Permit2/token |
| `domain.chainId` | used verbatim | `Number("0x1")`=1 ok; odd types -> NaN; missing -> 1 |
| `types` vs primaryType/message consistency | no | |

Heuristic scoring: **none client-side**. Server fields: `riskScore` (0..1, rendered %), `severity` (`safe|unknown|warning|critical`), `matchedPattern` (README: CrimeEnjoyor-class), `reasons[]` (first 5 rendered), `classifierVersion`.

### What is shown (`snap/src/ui.tsx`)
`Banner(danger|warning)` + `Section` rows: Target `<Address>`, Risk `%` + severity, Pattern, From (origin), up to 5 `reasons` bullets ("Why drain't flagged this"), static copy, hardcoded `Link` to draint.vercel.app. Reasons/pattern are server strings rendered as `<Text>`; a compromised backend can put arbitrary text in a trusted MetaMask surface. The warning never shows token/amount/expiry, so the user is not told what is granted.

### What third parties see
* `draint-be.vercel.app` (Vercel + operator): `{chainId, target}` + IP + timing for every Permit/7702 delegate and, via `onTransaction`, `tx.to` of **every** transaction (not only suspicious ones) -> a per-IP timeline of the user's contract interactions (no `from` sent).
* Nothing else leaves the snap. Local state (`snap_manageState`, up to 20 alerts `{origin,target,score}`) is encrypted by MetaMask.
* The `draint-fe` Next.js app (not the snap) calls `/api/agent/watch`, `/api/agent/incidents`, `/api/rescue/oneshot` (rescue flow); out of scope.

### Test inventory
**None.** No test files in `snap/`; package.json scripts are build/clean/serve/start/manifest. `src/app/snap-test/page.tsx` is a manual harness page. No adversarial cases exist.

### Bugs / gaps
1. Fail-open everywhere; **outage => SAFE panel** in `onTransaction`.
2. `unknown` severity (a fresh drainer address, the common case) produces **no UI**; indistinguishable from "snap not installed".
3. Only `targets[0]` classified.
4. No amount/expiry/token decode (even for `permitted{token,amount}`); no `PermitBatchTransferFrom`, `PermitWitnessTransferFrom` (UniswapX orders, whose primaryType differs), or Seaport.
5. `domain.chainId` is attacker-controlled; absent defaults to chain 1.
6. Default API base `http://localhost:3001`; correctness depends on release hygiene.
7. `endowment:rpc dapps:true` exposes `getAlerts`/`clearAlerts`/`classify` to every site.
8. `eip7702.ts` guesses object shapes ("best-effort", several field names); no check of auth `chainId`/`nonce`; `chainId==0` (valid on any chain) not flagged.
9. `pushAlert` is read-modify-write with no lock.

---

## A2. wallet-guard/wallet-guard-extension

### Architecture & trust boundaries
```
page JS (MAIN world)          content script (ISOLATED)             service worker (background.ts)              api.walletguard.app
injectWalletGuard.tsx --CustomEvent WALLET_GUARD_DISPATCH_REQUEST--> contentScripts.tsx --runtime.sendMessage RunSimulation--> fetchSimulationAndUpdate --POST--> /extension/v0|v1/{chain}/{transaction|signature}
 ^ Proxy(provider.request)  <--CustomEvent WALLET_GUARD_DISPATCH_RESPONSE (Continue|Reject)-- chrome.storage.onChanged(simulations[].state) <-- popup UI (user clicks)
```
* Interception = **JS Proxy on `window.ethereum.request/send/sendAsync`** in the page's own realm (`src/injected/injectWalletGuard.tsx`, credited to Pocket Universe / Revoke.cash). Request/response travel over **page-visible `document` CustomEvents** carrying a uuid; the page can read ids and dispatch `WALLET_GUARD_DISPATCH_RESPONSE {id,type:Continue}` itself (`RequestManager._handleResponse` has no secret or origin check), or avoid the proxy entirely (original provider via EIP-6963, iframe realm). Advisory, not an enforcement boundary.
* chainId trust: proxy calls `provider.request({method:'eth_chainId'})` and compares `provider.request.toString()` to `'function () { [native code] }'`; if different, chainId='' and the content script asks MetaMask's extension port (`chrome.runtime.connect(supportedWallets.metamask)`, 'publicConfig') after a 1 s sleep, default `0x1`. `toString` is spoofable, and a Proxy over a native function reports native code anyway.
* `bypassCheck.tsx` listens to `window.postMessage` traffic of MetaMask's inpage stream (`target===METAMASK_CONTENT_SCRIPT`, `name===METAMASK_PROVIDER`) to catch dApps that bypass the provider object; forwards `bypassed:true, bypassType:'postMessage'` via `Browser.runtime.connect({name: WG_CONTENT_SCRIPT})`. Page can forge those messages.

### Manifest (`src/manifest.json`)
`permissions: storage, tabs, alarms, management, notifications, contextMenus, webRequest`; `host_permissions: <all_urls>`; content scripts on `<all_urls>`, `all_frames`, `document_start`; web-accessible `js/injected/injectWalletGuard.js` for `<all_urls>`; `externally_connectable: https://*.walletguard.app/*` (their dashboard can `GetSettings/UpdateSettings/GetAlertHistory/GetWalletVersions` via `chrome.runtime.onMessageExternal`, validated by `isValidExtensionSettings` only; a takeover of any `*.walletguard.app` subdomain could set `simulationEnabled:false`). `management` lets it enumerate installed extensions (wallet version checks). Hard-coded Sentry DSN in `background.ts`.

### What is sent to the server
`fetchTransaction` (`src/lib/simulation/server.ts`) does `fetch(url,{method:'POST', body: JSON.stringify(args)})` with:
```ts
RequestArgs { id; chainId; signer; origin /*full page href*/; method; bypassed?; bypassType? }
SimulateRequestArgs  += transaction: {from,to,data,value}        // full calldata
SignatureRequestArgs += domain, message, primaryType            // full typed data (no `types`)
SignatureHashSignArgs += hash                                   // eth_sign
PersonalSignArgs     += signMessage                             // full personal_sign payload
UnstandardizedSignatureRequestArgs += params                    // raw params
```
The vendor sees signer address, full origin URL (with query), all calldata / typed data / messages, chain, timing, IP. Endpoints: `https://api.walletguard.app/extension/v0/{eth|arb|polygon|optimism|base|bsc|linea}/mainnet/transaction` and `/extension/v1/{eth|arb|polygon|optimism|base}/mainnet/signature`; unknown chain falls back to the **eth mainnet** endpoint (`default:` case); bsc/linea have no signature endpoint. `GET /soft-lock/locked-assets?address=` sends the wallet address. Site scan (`services/phishing/phishingService.ts`): every tab update -> `GET /extension/v1/scan?url=<scrubbed>` (up to 3 tries, 20 s sleep while `IN_PROGRESS`) = **full browsing history** except localhost/internal/whitelisted pages. `filterURLQueryParameters` (`lib/helpers/util.ts`) strips ~30 PII-ish query keys (username, email, password, token, ssn, ...). ChatWeb3 LLM chat uses `https://api.chatweb3.walletguard.app`; CDN `cdn.walletguard.app`; alarm-polled `/requests-blocklist` and `/version/<wallet>`.

### Simulation services / decoders / heuristics in the repo
* **No EIP-712 decoder, calldata decoder, drainer heuristic, address-poisoning check, or Permit2 logic client-side.** grep `poison|permit2|drainer|homoglyph` in `src/` only hits enum names (`models/simulation/Transaction.ts`), the allowlist (`lib/simulation/skip.ts`), the test fixture, `pages/phishing.tsx`, `background.ts`. Semantics live in the closed API.
* The **response schema** shows what the server computes (`models/simulation/Transaction.ts`):
```ts
SimulationSuccessResponse { recommendedAction: NONE|WARN|BLOCK; overviewMessage; stateChanges: StateChange[]|null;
  addressDetails{address,addressType EOA|CONTRACT,etherscanVerified,etherscanLink,addressName};
  decodedMessage?; scanResult: PhishingResponse; riskFactors: RiskFactor[]|null; gas?; extraInfo{UNRESOLVABLE_SIGNATURE} }
RiskFactor { severity LOW|HIGH|CRITICAL; type; message; value? }
WarningType: BYPASS SIMILARITY RECENTLY_CREATED MALWARE HOMOGLYPH BLOCKLISTED ML_INFERENCE DRAINER
             BLUR_LISTING OPENSEA_LISTING ETH_SIGN LOOKSRARE_LISTING DRAINER_REQUEST
SimulationChangeType: ... PERMIT_TRANSFER PERMIT_RECEIVE APPROVE APPROVAL_FOR_ALL REVOKE_* TRANSFER RECEIVE LISTING BIDDING
StateChange { assetType ERC20|ERC721|ERC1155|NATIVE; changeType; address; amount; symbol; decimals; contractAddress; tokenID; fiatValue; etherscanVerified; locked ... }
ErrorType: UNAUTHORIZED INSUFFICIENT_FUNDS UNSUPPORTED_SIGNATURE REVERT TOO_MANY_REQUESTS ERROR UNKNOWN_ERROR ...
```
* Only local policy: `lib/simulation/storage.ts completeSimulation` marks `stateChanges[i].locked=true` when a transfer-type change matches a user "soft-locked" asset and sets `lockedAssetsState.shouldBlockTx`.
* `lib/simulation/skip.ts KNOWN_MARKETPLACES`: Seaport 1.1/1.4/1.5, Blur x3, X2Y2, LooksRare, Uniswap Universal Router `0x3fc91a3a...`, `0x643770e2...`, `0xec8b0f7f...`, and **Permit2 `0x000000000022d473030f116ddee9f6b43ac78ba3`**. With `skipOnOfficialMarketplaces` on, on domains opensea.io/blur.io/uniswap.org/x2y2.io/looksrare.org, any `eth_sendTransaction` whose `to` is in the list skips simulation. Because Permit2 is in the list, a direct `Permit2.approve(token, attackerSpender, max, exp)` tx from a page that passes the domain check is skipped. Skip only applies to `'transaction' in request`, not to signatures. Domain check uses `getDomainNameFromURL(request.origin)` (`parseDomainHelper`, not audited).
* `convertObjectValuesToString` stringifies numbers/bigints recursively; `shouldSwapPersonalSignArgs(signer,msg)` swaps if `msg.length===42 && signer.length!==42`.

### How "what is signed" is shown
React popup (`components/simulation/*`): `StateChangesComponent` (Transfer/Receive/Approve incl. Permit variants, locked assets first), `TransactionDetails` (address name, EOA/contract, Etherscan-verified link, chain, website), `RiskFactors` (overviewMessage + per-factor), `PersonalSign.tsx` shows `simulation.decodedMessage`, `UnsupportedSignature`/`UnresolvableSignatureModal`, `BypassButton`, `ReportTransactionModal`. Opened as a separate window (`popupManager.ts`, 200 ms after MetaMask's own popup). Permit2 field coverage is server-side/unknown; the only client evidence is the test fixture (PermitBatch with details[{token, amount=2^160-1, expiration, nonce}], sigDeadline, spender).

### Test inventory (`src/tests/`, jest)
| File | Case | Asserts |
|---|---|---|
| `convertObject.test.ts` | normal transaction | numeric fields -> strings, structure unchanged |
| | handles Permit2 | PermitBatch: `expiration` and `nonce` numbers -> strings; `amount` (2^160-1 string), `spender`, `token` unchanged; fixture has non-hex `verifyingContract "0xasdf"` |
| | handles Seaport OpenComponents | nested arrays/objects stringified |
| `phishingService.test.ts` (tests `filterURLQueryParameters`) | removes username/email; no query; mixed-case `UserName`/`EMAIL`; keeps non-sensitive; multiple sensitive (password, token); keeps encoded `redirect_uri`; empty values; duplicate sensitive keys; preserves `#hash`; complex encoded; real-world URL | PII keys stripped case-insensitively, others kept |
| `riskFactorsMapper.test.ts` | RECENTLY_CREATED 24h/50h; ML_INFERENCE | "Created 1 day ago", "2 days ago", "Likely a phishing attempt on opensea.io", each <40 chars |
| `server.test.ts` | endpoint URL for eth/polygon/arb/optimism, hex+decimal ids, v0 tx vs v1 sig | exact URL strings |
| `environment.test.ts` | env constant | sanity |
**No adversarial tests**: nothing on forged responses, malicious typed data, address poisoning, Permit2 amount decode, or fail-open/closed behaviour.

### Bugs / gaps
1. **Sunset**: `contentScripts.tsx` "SUNSET NOTICE - We no longer inject to proxy transactions" (the `addScript(...)` lines commented out), `ViewedWalletGuardSunsetNotice`, `SunsetNotice.tsx`, `ViewedAcquisitionNotice`. Signing-time defence is dead code; reference only.
2. Event channel forgeable by page (uuid visible in request event; response needs no secret).
3. Provider integrity via `toString()` spoofable; unknown chain defaults to Ethereum endpoint and `0x1` (wrong-chain simulation; `bypassType: chainId` recorded but not blocked).
4. Typed data sent **without `types`**; primaryType from attacker JSON; `params[0]` on an object (always undefined) then fallback to `request.params[0]`.
5. **Fail-open**: `simulationEnabled=false` or skip -> immediate `Continue`; API errors show an error UI with bypass; no local rules to fall back on.
6. Unencoded query building: `fetch(`${SERVER_URL_PROD_V1}/scan?url=${url}`)` and `phish.html?safe=...&proceed=` + `tab.url` (param confusion if the page URL contains `&`/`#`).
7. Privacy: browsing history, signer, all payloads to vendor; unconditional Sentry; `<all_urls>` at `document_start` in all frames.
8. `onMessageExternal` trusts any `https://*.walletguard.app/*`; no per-message auth.
9. `provider.isWalletGuard = true` marker detectable by the page.
10. `setInterval(addProxy,100)` stops after 5 s; EIP-6963 providers announced later are missed.

---

## Ideas worth copying (concrete)

1. **Decide in the signing process, not a page-world proxy.** Draint's insight runs inside the wallet sandbox, so the page cannot suppress it; Wallet Guard's DOM-event channel is forgeable. In our design the decision must come from walletd over an authenticated local channel (per-request capability token), never a DOM/page event.
2. **Total local decoder keyed by `(domain.name, verifyingContract, primaryType)`** (what both lack):
   * ERC-2612 `Permit{owner,spender,value,nonce,deadline}`: flag `value == 2^256-1` or very large, `deadline - now > 24h`, spender not allowlisted; show all five fields.
   * Permit2 `PermitSingle{details{token,amount,expiration,nonce},spender,sigDeadline}`: require `verifyingContract == 0x000000000022D473030F116dDEE9F6B43aC78BA3` for the chain; flag `amount == 2^160-1`, `expiration` > 30 d or `2^48-1`, far `sigDeadline`; iterate `PermitBatch.details[]`; decode `PermitTransferFrom{permitted{token,amount},spender,nonce,deadline}`; (the ERC-7730 registry descriptor `registry/uniswap/eip712-uniswap-permit2.json` is a ready field map for these three, see deep_dive_erc7730_clear_signing.md), `PermitBatchTransferFrom{permitted[]}`, and `*WitnessTransferFrom` (`witness`, `witnessTypeString`).
   * Never trust `domain.chainId`: compare to the session chain, refuse mismatch (Draint defaults to 1).
   * Recompute `hashTypedData(domain,types,primaryType,message)` locally, display the digest, and reject payloads whose `types` don't declare every message field.
3. **Three-valued, fail-closed verdicts** `{allow, review, deny}`. Backend unreachable/undecodable -> `review`, never a green panel. Draint's `renderSafePanel` on all-errors is the anti-pattern; add `test_outage_never_returns_safe` and `test_unknown_verdict_still_shows_unverified_banner`.
4. **Minimal egress.** Draint sends only `{chainId,target}`; better: a signed, versioned drainer/spender list fetched like Wallet Guard's alarm-polled `requests-blocklist` (stored in `chrome.storage.local`), with Ed25519 signature + monotonic version check and local lookup, so no query leaves the machine. Scrub any URL leaving with an allowlist, not the denylist in `filterURLQueryParameters`.
5. **Adopt Wallet Guard's response schema** as our internal `Assessment`: `recommendedAction NONE|WARN|BLOCK`, `riskFactors[{severity,type,message,value}]`, `stateChanges[{assetType,changeType,amount,contractAddress,...}]`, plus new `decodedBy:"local"|"remote"` and `coverage:"full"|"partial"|"none"`.
6. **Explicit unresolvable state** (`ExtraInfoType.UNRESOLVABLE_SIGNATURE`, `UnsupportedSignature.tsx`): any typed data we cannot fully decode is treated as blind-sign (high risk) rather than "nothing found" (Draint returns null for any non-Permit typed data).
7. **Soft-lock** (`AssetsEqual(asset,stateChange)` + `IsTransferChangeType` -> `shouldBlockTx`): user-pinned assets the agent may never move; trivial policy hook.
8. **Allowlist hygiene**: never allowlist Permit2 itself as an unrestricted `to`; allowlist `(to, selector)` pairs and require Permit2 `spender` to be in the same allowlist.
9. **Tests to write** (absent from both): Permit2 `amount=2^160-1`; `PermitBatch` where only token #2 is unlimited; `PermitTransferFrom` with witness; look-alike `verifyingContract` named "Permit2"; `domain.chainId` mismatch; `types` missing a declared field; oversized typed data; backend outage never green; forged response event cannot flip a decision.
