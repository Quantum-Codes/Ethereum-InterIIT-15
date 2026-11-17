# Deep dive: ERC-7730 clear signing (registry + reference renderer)

Reviewed 2026-11-09 from shallow clones (HEAD). Both repos reachable. Files read only; nothing executed (the registry checkout has a handful of over-long Windows filenames under `registry/kiln/sigs/` that did not check out; irrelevant to this review).

* C1 `ethereum/clear-signing-erc7730-registry` - last commit 2026-11-04; ~1950 files; `index.calldata.json` (~2.1k entries), `index.eip712.json`; schema `specs/erc7730-v2.schema.json` (identical bytes to `erc7730-v2.1.0.schema.json`), spec text `specs/erc-7730.md`.
* C2 `sourcifyeth/clear-signing` - npm `@ethereum-sourcify/clear-signing`, TypeScript, last commit 2026-10-29; ~6.7k lines in `src/`, two runtime deps (`@noble/hashes`, `@noble/curves`).

## 0. Headline findings

1. **Coverage of our four targets is uneven.**
   * Permit2 EIP-712: yes, `registry/uniswap/eip712-uniswap-permit2.json` (PermitSingle, PermitBatch, PermitTransferFrom) + UniswapX `PermitWitnessTransferFrom` orders; indexed on ~80 chains incl. mainnet.
   * ERC-20 `approve`: **no address-indexed descriptor for the big tokens** (USDC/DAI have no calldata entry in `index.calldata.json`; WETH's `registry/weth/calldata-weth.json` has only deposit/withdraw/...; no `approve`). A generic template exists (`ercs/calldata-erc20-tokens.json`) but nothing in the registry includes it; it only works in the renderer through the wallet-supplied `trustedTokens` list (`src/bundled/erc20.ts`). Per-token files with `approve` exist (e.g. `registry/tether/calldata-usdt.json`, 42 calldata descriptors contain an `approve(address` entry).
   * Aave V3 Pool: yes, `registry/aave/calldata-lpv3.json` (mainnet `0x87870Bca3F3fD6335C3F4ce8392D69350B4fA4E2`, 14 chains) but only 13 functions: no `flashLoan`, `liquidationCall`, `setUserEMode`, `swapBorrowRateMode`...; unlisted selectors fall to a raw-calldata fallback.
   * **Uniswap Universal Router: not in the registry.** Zero hits for UR v1.2 `0x3fc91a3a...`, v4 `0x66a9893c...`, or `0xef1c6e67...` in `index.calldata.json`, and no file named *Universal*Router*. Uniswap calldata coverage is only `UniswapV2Router02`, `UniswapV3Router02`, `UniswapV3SwapRouter`, `UniswapV3NonfungiblePositionManager`. A UR swap (the most common Uniswap flow today) would render as `NO_DESCRIPTOR` + raw calldata.
2. **The renderer is offline-capable** (pure formatter, no RPC, no fetching of tokens/ENS) but its default resolver fetches `index.*.json` and descriptors from `raw.githubusercontent.com/.../master` (moving ref, no pinning). Offline = `createFilesystemResolver` over a local checkout, plus wallet-supplied token/ENS data. Attestation revocation needs an `eth_call` to mainnet EAS via a wallet `ChainClient`, so strict attestation mode is not fully offline.
3. **Verification is real but opt-in**: ERC-8176 attestations (EAS offchain attestation, secp256k1 EIP-712 signature) over the JCS-canonical hash of the includes-merged descriptor; without `attestations` option "descriptors are used without any attestation check ... testing only". Only the Cyfrin address `0x3846c3A3...31f6` has attestations in the registry (`auditors/eip155-1-0x3846.../profile.json`), and attestations are dropped when a descriptor changes (`auditors/dropped-attestations.md`).
4. **Renderer gaps vs spec (MUST items):** `eip712.domainSeparator` constraint is never checked (only parsed in the type; `isEip712DescriptorBoundTo` checks deployments + domain key/values); no proxy/implementation binding (calldata binding is an exact `(chainId,address)` match, so a proxy-fronted implementation descriptor will not apply; the spec's proxy section is unimplemented); EIP-712 typed data with no descriptor returns only a `NO_DESCRIPTOR` warning (no raw preview, unlike calldata). Typed-data message is not validated against `types` (extra/missing fields).
5. Doc/schema drift: `auditors/README.md` tells reviewers to check `context.contract.proxy` and `context.contract.stateRefs` "ERC-7730 v2 provides", but neither key exists in `erc7730-v2.schema.json` (grep: 0 hits in v2 and v3-next schemas, 0 in any descriptor).

---

## C1. Registry: layout, schema, how descriptors map fields

### Layout (README.md)
```
registry/<entity>/calldata-<Contract>.json | eip712-<Message>.json | common-*.json (includes only)
registry/<entity>/testsv2/<descriptor>.tests.json      (+ legacy tests/)
registry/<entity>/sigs/<descriptor>.eip155-1-0x<Auditor>.json   (ERC-8176 attestations)
ercs/  calldata-erc20-tokens.json  calldata-erc721-nfts.json  calldata-erc4626-vaults.json  eip712-erc2612-permit.json ...
index.calldata.json   { "eip155:<chain>:<addr lowercase>": "registry/<entity>/calldata-X.json" }
index.eip712.json     { "eip155:<chain>:<addr>": { "<PrimaryType>": [ {path, encodeTypeHashes:[keccak(encodeType)]} ] } }
specs/erc7730-v2.schema.json   tools/scripts/generate-index.js   .github/workflows/{registry-checks,descriptor-lint,descriptor-tests,...}.yml
```
`$schema` must be a relative path (`"../../specs/erc7730-v2.schema.json"`); URLs are rejected by CI. One entity per PR. Index allows one descriptor per deployment.

### Schema shape (`specs/erc7730-v2.schema.json`, 53 KB; sections from `specs/erc-7730.md`)
```jsonc
{
  "$schema": "../../specs/erc7730-v2.schema.json",
  "includes": "common-X.json",            // merged by the consumer; hash for attestation is over the MERGED document
  "context": {                            // BINDING CONSTRAINTS (wallet MUST verify)
    "$id": "...",
    "contract": { "deployments": [{"chainId":1,"address":"0x.."}], "factory": {...}, "abi": "(deprecated)" },
    "eip712":   { "domain": {"name":"Permit2"}, "deployments":[{chainId,address}], "domainSeparator":"0x.." , "schemas":"(deprecated)" }
  },
  "metadata": { "owner":"Aave DAO", "contractName":..., "info":{url,deploymentDate}, "token":{ticker,name,decimals},
                "constants":{"max":"0xff..fe"}, "enums":{"interestRateMode":{"0":"none","1":"deprecated","2":"variable"}}, "maps":{...} },
  "display": {
    "definitions": { "sendAmount": { "label":..., "format":"tokenAmount", "params":{...} } },   // referenced as $.display.definitions.X
    "formats": {
      "<function fragment with param names>" | "<EIP-712 encodeType string>": {
        "$id":..., "intent": "Approve" | {k:v}, "interpolatedIntent": "Transfer {permitted.amount}",
        "fields": [ { "path":"spender", "label":"Spender", "format":"addressName",
                      "params":{"types":["eoa","contract"],"sources":["local","ens"]}, "visible":"always|never|optional|{ifNotIn}|{mustMatch}",
                      "separator":..., "encryption":{...} },  { "path":"data.[]", "format":"calldata", "params":{"calleePath":"@.to"} } ]
      } } } }
```
* Path roots: `#` decoded structured data (default, may be omitted), `$` merged descriptor (metadata/enums/definitions), `@` container (`@.from @.to @.value @.chainId`; for EIP-712 `@.to` = `domain.verifyingContract`, `@.from` = signer). Arrays via `details.[]`, `data.[0]`, slices `.[:20]`. No wildcards beyond `[]`.
* Format ids: `raw, amount, tokenAmount, nftName, date, duration, unit, enum, chainId, addressName, tokenTicker, calldata, interoperableAddressName`. `tokenAmount` params: `tokenPath` | `token`, `threshold` + `message` (e.g. "Unlimited"), `nativeCurrencyAddress`; `addressName` params: `types` (`wallet|eoa|contract|token|collection`), `sources` (`local|ens`); `date` params: `encoding: timestamp|blockheight`; `enum` params: `$ref`.
* **Calldata keys** are ABI fragments with names; selector = keccak of the type-only form; duplicates invalid. **EIP-712 keys** are the full `encodeType` string (`PermitSingle(PermitDetails details,address spender,uint256 sigDeadline)PermitDetails(address token,uint160 amount,uint48 expiration,uint48 nonce)`), and `keccak256(encodeType)` must equal the key's hash; the index stores these hashes in `encodeTypeHashes` so several descriptors can share `(chain, verifyingContract, primaryType)` (UniswapX orders vs plain Permit2).
* `visible: "never"` hides a field but it is still bound (`mustMatch` asserts a value); reviewer rule (docs/REVIEWING.md): "Value-bearing parameters - amounts, spenders, recipients, deadlines - must never be hidden."

### Exact descriptor paths for the requested targets
| Target | Descriptor file(s) | Binding / notes |
|---|---|---|
| **Permit2 (EIP-712)** | `registry/uniswap/eip712-uniswap-permit2.json` (+ `registry/uniswap/common-eip712-uniswap.json` supplies `context.eip712.domain {name:"Permit2"}` and ~80 `deployments` all at `0x000000000022D473030F116dDEE9F6B43aC78BA3`). Tests: `registry/uniswap/testsv2/eip712-uniswap-permit2.tests.json` | formats for `PermitSingle`, `PermitBatch`, `PermitTransferFrom`; index key `eip155:1:0x000000000022d473030f116ddee9f6b43ac78ba3` -> `PermitBatch`, `PermitSingle`, `PermitTransferFrom`, `PermitWitnessTransferFrom` (4 UniswapX descriptors below) |
| UniswapX orders signed via Permit2 witness | `registry/uniswap/eip712-UniswapX-DutchOrder.json`, `eip712-UniswapX-ExclusiveDutchOrder.json`, `eip712-UniswapX-LimitOrder.json`, `eip712-uniswap-V2DutchOrder.json` | disambiguated by `encodeTypeHashes` |
| ERC-2612 Permit (generic template) | `ercs/eip712-erc2612-permit.json` (included by 48 per-token files), per-token e.g. `registry/permit/eip712-permit-ethereum-usdc.json`, `-dai.json`, `-aave.json`, `-lido-wsteth.json`, `-usds.json`; DAI-style `registry/permit/common-dai-permit.json` | index entry per token (`eip155:1:0xa0b86991...` -> `Permit`) |
| EIP-3009 (USDC) | `registry/circle/eip712-TransferWithAuthorization.json`, `eip712-ReceiveWithAuthorization.json` (+ `registry/circle/sigs/*eip155-1-0x3846c3A3...json`) | USDC on 1/10/137/8453/42161/43114, domain `{name:"USD Coin", version:"2"}`; USDT0 variants in `registry/tether/` |
| **Uniswap Universal Router** | **none** | see headline 1; related: `registry/uniswap/calldata-UniswapV3Router02.json`, `calldata-UniswapV2Router02.json`, `calldata-UniswapV3SwapRouter.json`, `calldata-UniswapV3NonfungiblePositionManager.json` |
| **Aave V3 Pool** | `registry/aave/calldata-lpv3.json` (tests: `registry/aave/testsv2/calldata-lpv3.tests.json`); also `calldata-lpv2.json`, `calldata-WrappedTokenGatewayV3.json` | mainnet `0x87870Bca3F3fD6335C3F4ce8392D69350B4fA4E2` (index.calldata.json line 772) + Base `0xA238Dd80...`, Polygon/Arbitrum/Optimism/Avalanche `0x794a6135...`, Gnosis, Scroll, Linea, Celo, Sonic and others (15 deployments listed) |
| **ERC-20 approve/transfer (generic)** | `ercs/calldata-erc20-tokens.json` (`context.contract: {}`; no deployments, not included by any registry file) | usable only via renderer `trustedTokens` |
| ERC-20 per token | `registry/tether/calldata-usdt.json` (mainnet `0xdAC17F95...`, `transfer`+`approve`, `tokenPath: "@.to"`, threshold `0x80..00`), `registry/tether/calldata-usdt-polygon.json`; WETH `registry/weth/calldata-weth.json` (deposit/withdraw only) | USDC/DAI mainnet: no calldata descriptor in the index |
| ERC-721 / ERC-4626 | `ercs/calldata-erc721-nfts.json`, `ercs/calldata-erc4626-vaults.json` (included by 134 vault descriptors) | |

### How each Permit2 field is mapped (verbatim, `registry/uniswap/eip712-uniswap-permit2.json`)
```jsonc
"PermitSingle(PermitDetails details,address spender,uint256 sigDeadline)PermitDetails(address token,uint160 amount,uint48 expiration,uint48 nonce)": {
  "$id": "Permit2 Permit Single", "intent": "Authorize spending of token",
  "fields": [
    { "path":"spender", "label":"Spender", "format":"raw", "visible":"always" },
    { "path":"details.amount", "label":"Amount allowance", "format":"tokenAmount",
      "params":{ "tokenPath":"details.token", "threshold":"0xffffffffffffffffffffffffffffffffffffffff", "message":"Unlimited" }, "visible":"always" },
    { "path":"details.expiration", "label":"Approval expires", "format":"date", "params":{"encoding":"timestamp"} },
    { "label":"Sig Deadline", "path":"sigDeadline", "visible":"never" } ] }
"PermitBatch(PermitDetails[] details,address spender,uint256 sigDeadline)PermitDetails(...)": {
  "intent":"Authorize spending of tokens",
  "fields":[ spender raw, { "path":"details.[].amount", "format":"tokenAmount", "params":{"tokenPath":"details.[].token", "threshold":"0xff..(160 bits)","message":"Unlimited"} },
             { "path":"details.[].expiration", "format":"date" }, sigDeadline hidden ] }
"PermitTransferFrom(TokenPermissions permitted,address spender,uint256 nonce,uint256 deadline)TokenPermissions(address token,uint256 amount)": {
  "intent":"Authorize token transfer", "interpolatedIntent":"Transfer {permitted.amount}",
  "fields":[ { "path":"spender", "format":"addressName", "params":{"types":["contract"],"sources":["local","ens"]} },
             { "path":"permitted.amount", "format":"tokenAmount", "params":{"tokenPath":"permitted.token","threshold":"0x8000..00","message":"Any amount"} },
             { "path":"deadline", "format":"date" } ] }
```
Coverage per field: spender (shown; `raw` hex only for Single/Batch, name-resolved for TransferFrom), token+amount (shown with "Unlimited" at >= 2^160-1 resp. "Any amount" at >= 2^255), expiration (date) shown for Single/Batch, `sigDeadline` **hidden** (visible never; so a far-future signature deadline is not displayed), `nonce` not listed (neither shown nor `mustMatch`), `details.nonce` not listed. For `PermitTransferFrom`, `nonce` omitted, `deadline` shown. The `PermitSingle` spender uses `format: raw` with no `addressName`, so no "unknown contract" label is possible there. The renderer's `fields` list is the only thing shown: any message field not named in `fields` is silently not displayed (no "unlisted field" warning).
ERC-2612 (`ercs/eip712-erc2612-permit.json`): shows `spender` (raw), `value` as `tokenAmount` (`tokenPath: "@.to"` = verifyingContract, threshold 2^255 -> "Unlimited"), `deadline` (date), `owner` (addressName eoa/wallet); `nonce` hidden.
ERC-20 `approve` (`registry/tether/calldata-usdt.json`): `_spender` as `addressName` (`types: ["eoa","contract"]`), `_value` as `tokenAmount` with `threshold 0x8000...` (rendered "Unlimited"); `transfer` shows amount and `_to` with `types:["eoa"]` (so a contract recipient yields an `ADDRESS_TYPE_MISMATCH` warning if the wallet resolves types).
Aave V3 (`calldata-lpv3.json`): `repay/repayWithPermit/repayWithATokens/supply/supplyWithPermit/deposit/withdraw/borrow/setUserUseReserveAsCollateral(+OnBehalfOf)/approvePositionManager/renouncePositionManagerRole/multicall`; amounts use `tokenAmount` with `tokenPath: "asset"` and `$.metadata.constants.max` (`0xff..fe`) -> "All"; `interestRateMode` via `enum`; permit signature parts (`deadline, permitV, permitR, permitS`) hidden (`visible:"never"`), `multicall` uses `data.[]` with `format: calldata` / `calleePath: "@.to"` (embedded calldata). Hidden permit `deadline` is a minor display gap.

### Test format (`specs/erc7730-tests-v2.schema.json`)
```jsonc
{ "descriptor":"../calldata-lpv3.json",
  "dataProvider": { "tokens": { "0xa0b8...": {"symbol":"USDC","decimals":6,"name":"USD Coin"} } },   // mocked: tests need no network
  "tests":[ { "description":"Repay loan - chain 1", "rawTx":"0x02f8ae...", "txHash":"0x54f9...",
              "expected":{ "intent":"Repay loan","owner":"Aave DAO","fields":[{"label":"Amount to repay","value":"997 USDC"}, ...] } },
            { "description":"Authorize spending of token", "data":{ "types":..., "primaryType":"PermitSingle", "domain":..., "message":... },
              "expected":{...} } ] }
```
Calldata tests use real mainnet raw transactions (RLP with chain id, `to`, data) so the test is bound to a true deployment; CI requires at least one test per `display.formats` function (it derives each selector and looks for it in the test calldata: `.github/workflows/registry-checks.yml`). Permit2 test cases (`registry/uniswap/testsv2/eip712-uniswap-permit2.tests.json`): "Authorize spending of token", "...of tokens", "...unlimited allowance", "...one unlimited, one finite", "Authorize token transfer - uncapped amount", "...USDC on Monad (chain 143)". Each asserts exact label/value strings, e.g. `{"label":"Amount allowance","value":"2500 USDC"}`, `{"label":"Approval expires","value":"2026-07-01 00:00:00Z"}`.

### Registry governance / verification (registry side)
* CI (`.github/workflows/`): `registry-checks.yml` (schema validation, test presence/coverage, index collisions "no hijacking of another project's deployments", file naming, immutability of attested descriptors), `descriptor-lint.yml` (python-erc7730 linter from `sourcifyeth/python-erc7730`, fetches the contract ABI from Sourcify: "Could not fetch ABI" => display-field validation silently skipped, called out in `docs/REVIEWING.md`), `descriptor-tests*.yml`, `ai-review.yml`, `sync-indexes.yml`, `sync-specs.yml`. Third-party actions are pinned by commit SHA.
* Human review is explicitly "short and basic"; **trust comes from attestations** (`auditors/README.md`): reviewer checks project, contract verified on Sourcify (else do not sign), descriptor accuracy, and "intent mutability" (proxy upgrades, admin-controlled storage), then signs an ERC-8176 EAS offchain attestation over the descriptor hash; stored at `registry/<entity>/sigs/<name>.eip155-1-0x<Auditor>.json` (sample: `{sig:{version:2, uid, domain:{name:"EAS Attestation",version:"0.26",chainId:"1",verifyingContract:"0xA1207F3B..."}, primaryType:"Attest", message:{version:2, schema:"0xe023eef1...", data:"<descriptorHash>", ...}, signature:{v,r,s}}, signer}`). Attestation is dropped on any descriptor change (`dropped-attestations.md` lists several, e.g. `registry/tether/calldata-usdt.json`).

---

## C2. sourcifyeth/clear-signing (reference renderer)

### Architecture & trust boundaries
```
wallet UI  <--DisplayModel--  format(tx, opts) / formatTypedData(td, opts) / formatEip5792Batch(batch, opts)     src/index.ts
                                 |  resolve descriptor (src/resolver.ts)
                                 |     1. index lookup  calldataIndex["eip155:<chain>:<to>"] | typedDataIndex[...][primaryType][encodeTypeHash]
                                 |     2. fetch descriptor file + resolve `includes` (merge, cycle detect -> CYCLIC_INCLUDES)
                                 |     3. optional attestation policy (src/attestations.ts)
                                 |     4. else wallet `trustedTokens` -> generated ERC-20/721 descriptor (src/bundled/*)
                                 |  bind check (src/descriptor.ts) -> decode (src/calldata.ts | src/eip712.ts) -> apply field formats (src/fields.ts, src/formatters.ts)
                                 v  external data only via wallet `ExternalDataProvider` callbacks
```
Trust boundaries: (a) descriptor source (GitHub raw `master` by default, or a custom/filesystem `DescriptorResolver`); (b) the wallet's `ExternalDataProvider` (`resolveToken, resolveLocalName, resolveEnsName, resolveNftCollectionName, resolveBlockTimestamp, resolveChainInfo, resolveDecryptedValue, chainClient`); (c) the library itself (pure functions, two noble deps). No RPC client, no caching, no telemetry.

### Offline?
* Rendering: yes. `createFilesystemResolver({index, descriptorDirectory})` in `@ethereum-sourcify/clear-signing/filesystem` (`src/filesystem.ts`, Node-only entry) or any `{type:"custom", resolver:{index, fetchDescriptor, fetchAttestation?}}` object (in-memory, bundled in the app). Token/ENS/address-name data come from callbacks, so a local token list works offline. Tests mock these (`test/utils.ts`).
* Not offline by default: `descriptorResolverOptions` omitted or `type:"github"` => `fetchPrebuiltRegistryIndex()` hits `raw.githubusercontent.com/ethereum/clear-signing-erc7730-registry/master/index.{calldata,eip712}.json` **on every call** unless the caller passes a prebuilt `index`; descriptors fetched from `raw.githubusercontent.com/<repo>/<ref>/<path>` (`src/github-registry-client.ts`, `DEFAULT_REF="master"`; `githubSource.ref` may be set to a tag/commit SHA to pin).
* Attestation mode needs `chainClient.call(1, {to: EAS, data: getRevokeOffchain(attester, uid)})`; with no `chainClient` the result is `ATTESTATION_OPTIONS_INCOMPLETE`, i.e. strict mode fails closed to "no descriptor" when offline.

### Fallback when no descriptor exists (`src/index.ts`, `src/calldata.ts`)
* Calldata: `{ rawCalldataFallback: {selector, args:[32-byte words]}, warnings:[NO_DESCRIPTOR] }`; same fallback for `DEPLOYMENT_MISMATCH`, `NO_FORMAT_MATCH` (selector not in descriptor), `CALLDATA_DECODE_ERROR`, and field-format errors; `INVALID_CALLDATA_HEX`/`CALLDATA_TOO_SHORT` => warnings only.
* Typed data: only `{warnings:[NO_DESCRIPTOR | DOMAIN_MISMATCH | NO_FORMAT_MATCH | UNSUPPORTED_DOMAIN]}`; domains lacking `chainId` or `verifyingContract` => `UNSUPPORTED_DOMAIN` (e.g. many off-chain login/order messages). No raw-typed-data preview is produced; the wallet must render `types/message` itself.
* All failures return a `DisplayModel` with `warnings[]` (machine-readable `WarningCode` union in `src/types.ts`: `NO_DESCRIPTOR, DESCRIPTOR_FETCH_ERROR, DEPLOYMENT_MISMATCH, NO_FORMAT_MATCH, MUSTMATCH_VIOLATION, UNKNOWN_TOKEN, UNKNOWN_ADDRESS, ADDRESS_TYPE_MISMATCH, DOMAIN_MISMATCH, INTERPOLATION_ERROR, CYCLIC_INCLUDES, NO_TRUSTED_ATTESTATION, ATTESTATION_OPTIONS_INCOMPLETE, UNEXPECTED_LIB_ERROR, ...`); the library never throws to the caller (`try/catch` returns `UNEXPECTED_LIB_ERROR`).
* Unknown token in `tokenAmount`: falls back to raw amount + `UNKNOWN_TOKEN` warning + `tokenAddress` in the field so the wallet can show it.

### Calldata decode (`src/calldata.ts`)
Parses the descriptor's fragment keys itself (`parseFunctionSignatureKey`, `canonicalParamList`), computes selectors with keccak, decodes ABI heads/tails (static and dynamic types, tuples, arrays), exposes decoded values by name for paths, handles negative array indices and `.[]` iteration; embedded calls (`format: "calldata"`) recursively call `format()` on the inner tx (`formatEmbeddedCalldata`), producing `embeddedCalldata.display`. EIP-712 (`src/eip712.ts`): `computeEncodeType(primaryType, types)` -> key lookup in `display.formats`; binding via `isEip712DescriptorBoundTo` (deployments chain+verifyingContract, `domain` key/values compared with `String()` equality, `chainId` numeric).

### Verification / pinning (`src/attestations.ts`, `src/resolver.ts applyAttestationPolicy`)
```ts
descriptorHash = keccak256(utf8(JCS(mergedDescriptor)))                      // RFC 8785, includes already resolved
attestation path = `${dir}sigs/${name}.eip155-1-${checksum(attester)}.json`    // fetched via resolver.fetchAttestation
verifyAttestation(att, hash):  schema == 0xe023eef1...(ERC-8176) ; message.data == hash ; domain pins EAS mainnet 0xA1207F3B... chainId 1 ;
                               expirationTime not passed ; EIP-712 `Attest` digest -> secp256k1 recover == trusted attester == declared signer ; recomputed uid == declared uid
isAttestationRevoked(chainClient, attester, uid): eth_call EAS.getRevokeOffchain(attester, uid) != 0 => revoked
policy: options.attestations = { trustedAttesters: [addr,...] } ; first trusted attester with a valid, unrevoked attestation wins; else NO_TRUSTED_ATTESTATION
```
Bundled/`trustedTokens`-generated descriptors are exempt from the policy. The attested hash covers the whole merged descriptor including `context.deployments`, so a hijacked index entry pointing a victim address at a different attested file fails `DEPLOYMENT_MISMATCH` (calldata) / `DOMAIN_MISMATCH` (typed data). The index files themselves are unsigned.

### Test inventory (`test/`, vitest; 183 `it(` in `formatters.spec.ts` alone)
Adversarial/security-relevant:
* `test/attestations/attestations.spec.ts`: `computeDescriptorHash` matches the real registry attestation, RFC 8785 canonicalisation, key-order independence; `attestationPathForDescriptor` (sigs path, checksum, invalid address throws); `verifyAttestation`: verifies real registry attestation, bounded expiration ok, optional uid/signer ok, numeric chainId ok, **throws on**: expired, non-canonical schema, hash mismatch, unsupported version, domain not canonical EAS-mainnet, tampered message (recovers another address), tampered uid, structurally incomplete; `isAttestationRevoked` reads `getRevokeOffchain` on mainnet EAS, non-zero => revoked, throws if result not a 32-byte word; policy via `format()`: valid attestation formats, lowercase attester accepted, attesters without file skipped, no policy => unchecked ("testing only"), no trusted attestation => raw calldata fallback, empty trusted list => fallback, invalid attester reported, **revoked descriptor rejected**, revocation read through `chainClient`, `ATTESTATION_OPTIONS_INCOMPLETE` without `chainClient` or without `fetchAttestation`, chainClient transport error => `DESCRIPTOR_FETCH_ERROR`, bundled tokens not gated; includes: attestation over the **merged** descriptor accepted, over the raw including file **rejected**; typed data: trusted attester ok, attestation signed by a different address rejected, chain not read when verification already failed, missing attestation => `NO_TRUSTED_ATTESTATION`.
* `test/bundled/trusted-tokens.spec.ts`: bundled ERC-20 `transfer`->"Send", `approve` over threshold -> "Unlimited"; ERC-721 `safeTransferFrom`, `setApprovalForAll` (bool shown as enum, "Deny all" when false); **selector collision** (same word renders as amount when tagged erc20 vs NFT id when tagged erc721, i.e. standard comes from the wallet tag, not guessed); registry descriptor takes precedence over trusted tag; bundled only when registry misses; `NO_DESCRIPTOR` when untrusted and unindexed; checksum-keyed tokens match.
* `test/github-registry-client.spec.ts`: file listing filters (only `calldata-*`/`eip712-*` under `registry/`, non-blobs excluded), custom repo/ref, non-2xx throws, optional file returns null on 404 but throws on other errors.
* `test/erc7730-test-cases/*.spec.ts` (ERC-7730 reference examples): `example-main` (12), `example-eip712` (7), `example-array-iteration` (7), `example-visibility-rules` (4; `mustMatch`/`ifNotIn`), `example-maps(-pools)`, `example-include`, `example-account-execute`, `example-userops-eip712`.
* `test/registry-cases/<entity>/*.spec.ts` replay real registry descriptors (1inch, aave-lpv2, across, ekubo, figment, kiln, lido, lifi, ocarina-trade, paraswap, rarible, yieldxyz, zama).
* `test/fields.spec.ts`, `test/formatters.spec.ts`, `test/utils.spec.ts`: per-format behaviour (tokenAmount threshold/"Unlimited", date, enum, addressName with type mismatch warnings, interpolation failures).
Permit2 is covered only by the ERC-7730 reference example `test/erc7730-test-cases/example-eip712.spec.ts` (PermitSingle and PermitBatch against a local `example-eip712.json`, e.g. "formats PermitSingle with visible fields and skips hidden ones"), not against the registry's `eip712-uniswap-permit2.json`. No test covers: `domainSeparator` binding, proxy binding, malicious descriptor content (e.g. very long strings, label injection), or message-vs-`types` mismatch.

### External dependencies / what third parties see
* GitHub (raw.githubusercontent.com and, for `fetchRegistryFilePaths`, `api.github.com/repos/.../git/trees/<ref>?recursive=1`) sees the user's IP and, per call without a cached index, a request for every contract address/descriptor path the user transacts with (descriptor path fetch reveals `(chain, contract)` of each tx being signed). Mitigate with prebuilt local index + filesystem resolver.
* Wallet-supplied providers (RPC for token metadata, ENS) are the wallet's own exposure. The attestation revocation check hits the mainnet EAS contract through the wallet's RPC.
* Descriptor authors/auditors are an off-chain trust root: only the attester allowlist the wallet configures.

### Bugs / gaps (renderer and registry)
1. **`eip712.domainSeparator` binding ignored** (spec MUST; `src/descriptor.ts isEip712DescriptorBoundTo` checks only `deployments` and `domain`). Also `eip712.deployments` is only enforced if present; a descriptor with only `domain: {name}` binds on name alone (several `ercs/eip712-erc2612-permit.json` users rely on index+deployments).
2. **No proxy support**: calldata binding is exact `chainId+address` (`isCalldataDescriptorBoundTo`); spec's proxy section and auditors' `proxy`/`stateRefs` preconditions are not in the v2 schema or implemented.
3. **Default `master` ref and per-call index fetch** (unpinned, network on every call); without `attestations` policy the library "intended for testing only" trusts the fetched file blindly; `lookupTrustedToken` bypasses attestation.
4. **Typed-data message not validated against `types`** (`computeEncodeType` trusts the supplied `types`; fields not listed in `fields` are silently omitted; only primary-type/encodeType hash is matched), and no `NO_DESCRIPTOR` raw fallback for EIP-712.
5. **Coverage holes**: no Universal Router, no Uniswap v4/PositionManager, Permit2 `PermitBatchTransferFrom` and `PermitWitnessTransferFrom` for non-UniswapX witnesses are not described (falls to `NO_DESCRIPTOR`); Aave Pool `flashLoan`/`liquidationCall`/`setUserEMode` absent; USDC/DAI `approve` has no address-indexed descriptor.
6. **Hidden risk fields**: Permit2 `sigDeadline` (`visible: never`), `nonce`; Aave `permit` deadline; PermitSingle `spender` is `format: raw` (no contract/EOA label, no unknown-address warning).
7. Aave `lpv3.json` lists chain 59144 twice in `deployments` (harmless duplicate); `interestRateMode` enum value "1" is labelled "deprecated" so a stable-rate request renders a meaningless string rather than an error.
8. Reviewer docs mention features absent in the schema (proxy/stateRefs).
9. Attestation coverage is tiny (one auditor address in `auditors/`), and attestations drop on every edit, so a production wallet that requires attestation will mostly see `NO_TRUSTED_ATTESTATION` for the long tail.

---

## Ideas worth copying (concrete)

1. **Use the registry as data, not as a dependency at signing time.** Vendor a pinned snapshot: `git submodule`/tarball at a specific commit, the two index files, and the descriptors we care about (Permit2, ERC-2612 per token, Aave `calldata-lpv3.json`, Uniswap routers, USDT/USDC), loaded with `createFilesystemResolver({ index, descriptorDirectory })` or a `type:"custom"` resolver; zero network at sign time. Re-verify on update by recomputing `computeDescriptorHash` and checking attestations offline (signature check is pure; only revocation needs the chain, which our own RPC can serve through `ChainClient.call`).
2. **Attestation policy, concretely:** `descriptorResolverOptions: { type:"custom", resolver, attestations:{ trustedAttesters:["0x3846c3A30E62075Fa916216b35EF04B8F53931f6", <our own key>] } }` plus `externalDataProvider.chainClient`. Add our own attester key: we review the handful of descriptors we ship and sign `Attest{schema:0xe023eef1..., data:descriptorHash}` with the same EIP-712 domain (`EAS Attestation` v0.26, mainnet EAS `0xA1207F3B...`), so the allowlist is ours not the registry's. Treat `NO_TRUSTED_ATTESTATION`, `DEPLOYMENT_MISMATCH`, `DOMAIN_MISMATCH` as "blind sign - require explicit human approval / deny".
3. **Match the EIP-712 key exactly:** compute `encodeType` from the incoming `types` and compare `keccak256(encodeType)` with the index's `encodeTypeHashes` (`src/eip712.ts computeEncodeType`, `resolver.ts resolveTypedDataDescriptor`). In our Permit2 policy gate this makes lookalike types (extra fields, different order, spoofed `name`) not match a known descriptor.
4. **Layer our deterministic policy on the decoded model, not on raw JSON.** The `DisplayModel.fields[]` gives `{label, value, fieldType, format, tokenAddress, rawAddress, warning}`; policy rules can read the structured values: for Permit2 `details.amount >= 2^160-1` ("Unlimited"), `details.expiration - now > 30d`, `spender not in allowlist`, `sigDeadline` far future. Because `sigDeadline` and `nonce` are `visible:"never"` in the registry descriptor, **read them from the raw message ourselves** and surface them (override the descriptor's hiding for risk fields).
5. **Add the missing binds in our wrapper:** assert `keccak(domainSeparator(domain,types)) == descriptor.context.eip712.domainSeparator` when present; require `verifyingContract == canonical Permit2` for `Permit2` names; validate `message` against `types` (every declared field present, no extras, uint ranges) before rendering; reject typed data whose `types` contain a field the descriptor did not list unless we display it as "unlisted field: name=value".
6. **Fallback ladder** (mirror `index.ts`): descriptor found+bound -> render; calldata no descriptor -> `rawCalldataFallback` (selector + words) plus our own 4byte-style known-selector table (`approve 0x095ea7b3`, `transfer 0xa9059cbb`, `setApprovalForAll 0xa22cb465`, `increaseAllowance`) with generic ERC-20/721 template via `trustedTokens`; typed data no descriptor -> show full pretty-printed `domain/primaryType/message` + "UNVERIFIED" banner and default policy `deny`/`review`. Implement the ERC-20 template through `trustedTokens: {1: {"0xA0b8...": "erc20"}}` for our own token allowlist, which is the only way to get `approve` for USDC/DAI.
7. **Interop with agent-side tests:** reuse registry `testsv2` fixtures as golden tests (`rawTx` + expected `{label,value}` pairs; Permit2 cases incl. "one unlimited, one finite" batch). Run them against our wrapper to catch regressions when we bump the pinned registry commit.
8. **Embedded calldata**: Aave `multicall(bytes[] data)` uses `format:"calldata"` with `calleePath:"@.to"`; `format()` recurses. For an agent wallet that wants to approve EIP-5792/Safe batches, call `formatEip5792Batch` and require every call to be individually described (`BATCH_INTERPOLATION_INCOMPLETE` => deny).
9. **Warnings as policy inputs:** map `WarningCode` to risk weights in one table (`UNKNOWN_TOKEN`, `UNKNOWN_ADDRESS`, `ADDRESS_TYPE_MISMATCH`, `MUSTMATCH_VIOLATION` high; `INTERPOLATION_ERROR` low) so the decision is explainable and testable.
