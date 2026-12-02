# Deep-Check Reference & Live Reconciliation

> **Verified baseline:** `main` @ `50812cb` (2 Dec 2026, incorporating `FIX83`, `FIX84`, `DOC02`). Consolidates and updates `deep_check_results_20261124/` (`00_SUMMARY.md`, `01_FEATURES.md`, `03_DOC_CONFLICTS.md`, `04_NETWORK_TIERS.md`, `05_HARDCODED.md`, `08_BUGS_CONFIRMED.md`, `10_COMPARED_WITH_MAIN.md` — originally audited at `bf84e61`, 24 Nov, and fully reconciled via FIX83 `FAILURE_LOG.md` audit where only 4 open rows remain: `FL-031(a)` and documented limitations `FL-091`, `FL-092`, `FL-094`). Every item below has been checked against current `code_docs` source.

---

## 1. Hardcoded Constants, Security Allowlists & Limits (Live Values)

### Request, Bridge & Screening Bounds
| Constant / Limit | Value | Where Enforced | Role |
|---|---|---|---|
| `MAX_REQUEST_CHARS` / `MAX_PROMPT_CHARS` | `4,000` chars | `front/tagger.py:57`, `bridge/server.py:64` | Prompt text ceiling (includes `<paste>` tags) |
| `MAX_PASTE_BLOCKS` | `10` | `front/tagger.py:58` | Max `<paste>...</paste>` blocks per prompt |
| `MAX_ATTACHMENTS` | `2` | `front/tagger.py:59`, `bridge/server.py:66` | Max attachments per prompt |
| `MAX_DOC_BYTES` | `15 MiB` (`15,728,640` B) | `bridge/server.py:67` | Decoded attachment byte limit (`FIX64`) |
| `MAX_PROMPT_MESSAGE_BYTES` | `31,457,344` B | `bridge/server.py:68` | WS frame size (`2 * ceil_b64(15 MiB) + 64 KiB`) |
| `MAX_MESSAGE_BYTES` | `64 KiB` (`65,536` B) | `bridge/server.py:63` | Cap on all non-`prompt` WS messages |
| `MAX_ANSWER_TEXT_CHARS` | `500` chars | `bridge/server.py:65` | Clarification free-text cap |
| `MAX_ATTACHMENT_CHARS` | `200,000` chars | `front/tagger.py:60` | Per-attachment text char ceiling |
| PDF Page & Filter Size Caps | `30` pages / `50 MiB` | `visibility/pdf_visibility_filter.py` | Hard refusal (`pdf_too_many_pages`) |
| OCR Stack & Limits | `rapidocr==3.10.0` + `onnxruntime==1.32.0`, `MAX_OCR_PAGES = 30`, `MIN_TEXT_PX = 8`, fail-closed `rendered_unavailable` | `visibility/pdf_visibility_filter.py` | OCR extraction for scanned PDFs/images |
| `webfetch` Max Body & Timeout | `2,000,000` B / `15` s / `5` redirects | `webfetch/fetch.py:11,165` | Remote HTML/text fetch ceiling |
| Allowed Attachment MIMEs | `text/plain`, `text/csv`, `application/pdf`, `image/png`, `image/jpeg` | `bridge/server.py:69-71` | `.md`/`.markdown` explicitly refused (`FIX37`) |
| `MAX_STORED_RUNS` | `20` | `bridge/server.py:72` | LRU cache for bridge `(run_id, node_id)` results |
| `DEFAULT_BRIDGE_PORT` & `DEFAULT_ORIGINS` | `8765`, `127.0.0.1:5173`, `localhost:5173` | `bridge/server.py:73,75` | Strict loopback WS binding & Origin allowlist |
| `DEFAULT_REQUEST_TIMEOUT_SECONDS` | `300.0` s | `bridge/server.py:74` | Server wait (> page `RECEIPT_WAIT_TIMEOUT_MS = 60_000`) |
| `PIN` Auth & Lockout | `6` digits, `200,000` PBKDF2-SHA256 iters, `5` tries -> `30.0` s lockout | `app/session.py:420-423` | Stored in OS keystore (`keyring==25.6.0`, service `"access-layer"`, `SAYIT_PIN_HASH`) with `.pin.key` fallback on headless systems only |
| `_MAX_SWAP_DEADLINE_SECONDS` | `3,600` s (1 hr) | `policy/_verify.py` | Maximum acceptable swap deadline validation bound |
| `OWN_IP_ASK_PURPOSES` | Configured purposes list | `net/transport.py` | Tracks per-prompt per-host user consent prompts |
| `MAX_CUSTOM_TOKENS_PER_CHAIN` | `50` (`symbol` 1–11 chars, `decimals` 0–36, `name` <=64) | `core/tokens.py:30-35` | Custom ERC-20 settings cap |
| `approvals_record.json` | `0o600`, gitignored | Root / storage | Standing permissions log (no raw signatures/keys) |

### Policy, Signing & Routing Defaults
| Constant / Setting | Default / Range | Where | Notes |
|---|---|---|---|
| `slippage_default_bps` / `slippage_max_bps` | `50` (0.5%) / `100` (1.0%) | `core/policy_config.py` | Hard upper bound `< 10000` |
| `PERMIT_DEADLINE_SECONDS` / `SWAP_DEADLINE_SECONDS` | `1,800` s (30m) / `600` s (10m) | `tools/base.py:47-48` | `permit_expiry_seconds` tunable in Signing tab (`FIX49`) |
| `max_permit_deadline_seconds` | `86,400` s (`60..31,536,000`) | `core/policy_config.py` | Must be `>= permit_expiry_seconds` (`bad_settings`) |
| `cloud_threshold` | `10` in Python (`5` in `examples/app_settings*.json`) | `app/session.py`, `examples/` | Shipped settings set `5` |
| `llm` / `cloud_llm` `timeout_seconds` | `180` s local / `60` s code (`120–180` s in `examples/`), range `5..900` | `app/session.py`, `examples/` | Loopback local timeout fixes applied (`7216816`) |
| Gas & Fee Constants | `PLAIN_ETH_SEND_GAS = 21,000`, `PREVIEW_CONTRACT_CALL_GAS = 120,000` (`FIX71`), `3 gwei` fee floor (`FIX57`) | `tools/base.py`, `policy/_verify.py` | Preview fee-reserve fixed gas constants |
| Per-Host Tor Circuit | `hmac(run_credential, host)[:32]` | `net/transport.py` (`FIX74`) | Per-host isolated Tor circuits |
| User Agent & App Settings | Firefox 140 ESR UA (`FIX62`), Shipped `app_settings.json` (`planner_mode: "local"`, `search_default: "duckduckgo"`, `cloud_threshold: 5`, `ask_before_every_signing: false`) | `web/`, `examples/` | Default environment configuration |
| `Egress` truncation & cap | `50` records/run, `20,000` chars/record | `app/egress.py` | Secrets redacted; loopback increments `local_model_calls` |

---

## 2. Network Tiers Matrix (Refreshed from `04_NETWORK_TIERS.md` to `50812cb`)

- **Tier 1: Plain `anvil` (`31337`, no fork):** Native `ETH` `get_bal` / `send`, preview fee, receipt verify, and `runner` work. ERC-20 & DEX tools fail cleanly with `bad_return` / `allowance_failed` / `no_liquidity` (or `eth_getCode` contract checks catch empty token/spender targets where wired).
- **Tier 2: `anvil --fork-url` (`31337`, Mainnet fork):** All 5 built-in tokens (`ETH`, `WETH`, `USDC`, `USDT` incl. zero-reset, `DAI`), Uniswap V2 & SushiSwap V2, all 6 `DEFAULT_SPENDERS`, Permit2, and EIP-2612 `USDC` `permit` work. Helios is N/A (`31337` has no beacon chain).
- **Tier 3: Sepolia Testnet (`11155111`):**
  - **Tokens (`FIX35` + 30 Nov):** `ETH`, `WETH`, `USDC` (now `supports_permit=True`, `permit_name="USDC"`), Aave faucet `USDT` (`approve_zero_first=True`), `DAI`.
  - **Exchanges & Spenders:** Uniswap V2, **SushiSwap V2** (`0xeabc...5791`, small WETH/USDC pool), Aave V3 (`0x6Ae4...8951`), Universal Router (`0x3fC9...FAD`), Permit2.
  - **Helios (`FIX32` + WASM default):** Works on Sepolia with `engine: "wasm"` + Nimbus beacon (`allow_http: true`) against `PublicNode` (`eth_getProof` works near head); **Pocket** marked `"helios": false` (`eth_getProof` fails) & `"tor": false` (blocks Tor with 403).
  - **Tor (`FIX44`/`47`):** All remote Sepolia RPCs & cloud/search calls route via `socks5h://127.0.0.1:9050` by default unless `"tor": false` / user answers `"Use my IP for this prompt"`.
- **Tier 4: Mainnet (`1`):** Full token/spender/DEX/Helios code support; requires manually adding a Mainnet RPC & Mainnet `helios.consensus_rpc["1"]` to settings and replacing Anvil's example `address_book.json`.

---

## 3. Resolution Status of 24 Nov Deep-Check Findings (`08_BUGS_CONFIRMED.md` & `00_SUMMARY.md`)

| Deep-Check ID | 24 Nov Finding (`bf84e61`) | Current Status at `50812cb` (2 Dec) |
|---|---|---|
| **L-01 / L-07** | `app/__main__.py` bypassed `ZkApiLlm`; ephemeral key leaked before redaction | **FIXED** (`c677d9e` + `oa_tickets.py` + `FIX45` egress rows) |
| **L-02 / NEW-09** | `SettingsCenter` Save Policy rejected; mock controls in Settings | **FIXED / UPDATED** (`3dda027` wired caps; `d02c111` unified Save; `FIX49` Signing tab; remaining UI revamp / unbuilt tabs tracked in `SUBMISSION_STATUS_AND_PLAN.md`) |
| **L-03** | `LoginGate.tsx` was UI-only regex timer (`Skip Wait`) | **FIXED** (`FIX43` backend 6-digit PBKDF2 PIN auth + OS keystore `FIX55`) |
| **L-04 / L-11** | `_DOC_KEYS` rejected `name`; `.md` listed in docs/tagger | **FIXED** (`c677d9e`, `FIX37` `.md` refused end-to-end) |
| **L-05** | `run_record.py` over-scrubbed `"1"`/`"ETH"` in `"schema"`/`"id"` | **FIXED** (structural fields exempted; minor edge cases logged in `FL-051`/`FL-056`) |
| **L-06** | Off-chain `permit` logged as `wallet_broadcast` | **FIXED** (`c677d9e`, `wallet_broadcast` gated on `kind == "transaction"`) |
| **L-08 (F10 gas reserve / EIP-1559 `maxFeePerGas`, `FL-047`)** | F10 gas reserve silently skipped on failed `eth_estimateGas`; no EIP-1559 `maxFeePerGas` | **FIXED (`FIX57`)** |
| **L-10** | `tests/test_zkapi.py` needed `oa-sdk` | **FIXED** (`oa-sdk` removed completely; stdlib `oa_tickets.py` used instead) |
| **NEW-01..04** | `"add Gemini"` bug, `60s` local timeout, CSV `_NUM_RE`, bare numeric clarification `<number_1>` | **FIXED** (`3dda027`, `7216816`, `FIX46`) |
| **NEW-06 / NEW-14** | CSP blocked remote receipts; `EXPECTED_CHAIN_ID=31337` warning; `"TRANSACTION CONFIRMED"` on reads/previews | **FIXED (`FIX52` + `5ac611c` `FL-069`)** (`resultHeadline.ts` + `"Would do (not sent)"`). |
| **NEW-10** | `runner/run.py` `_SIGN_TOOLS` stale 5-item set | **FIXED** (`runner/run.py:42-56` now lists all 11 signing tools) |
| **NEW-13** | `dag/static_checks.py` checked Mainnet spenders instead of per-chain | **RESOLVED FOR SEPOLIA** (Sepolia now deploys all 6 spenders in `_SEPOLIA_SPENDERS`, `tools/base.py:57-64`) |
