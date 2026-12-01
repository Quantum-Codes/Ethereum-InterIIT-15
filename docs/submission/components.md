# System Components, Custody & Information Boundaries

This document distinguishes existing third-party components from team-built access-layer modules, defines the signing authority boundary, and documents what every internal and external party can observe and what happens if any party fails or turns malicious.

---

## 1. Reused External Components vs. Team-Built Access Layer

### Reused External Components
- **Wallet & Chain Interaction:** EIP-6963 browser extension wallets (e.g., MetaMask), `@wagmi/core` + `viem` (frontend ABI/typed-data handoff and EIP-1193 balance reads), Foundry `anvil` (local testnet / mainnet fork), and `@a16z/helios` (WASM/native Ethereum light client).
- **AI Inference & Privacy Credits:** `llama.cpp` (`llama-server`) for local GGUF inference (e.g., `Gemma 4 E4B`, `Qwen 3.5`), optional OpenAI-compatible cloud endpoints (Gemini, OpenAI, xAI, Anthropic), and Open Anonymity Privacy Pass ticket infrastructure (`org.openanonymity.ai` + OpenRouter) for unlinkable cloud leases.
- **Network & Search:** Tor (`socks5h://127.0.0.1:9050` via `PySocks`), DuckDuckGo HTML, local SearXNG, or Tavily Search API.
- **Python & Web Libraries:** `pydantic`, `pycryptodome` (Keccak-256 / EIP-55 / AES-256-GCM ticket encryption), `keyring` (`25.6.0` OS Credential Manager / Keychain / Secret Service), `pymupdf` (PDF text/geometry inspection), `beautifulsoup4` (HTML visibility filtering), `websockets`, `pyyaml`, `langdetect`, `wordfreq`, `React`, `Vite`, `TypeScript`.

### Team-Built Access Layer (`src/access_layer/` & `web/src/`)
| Package | Responsibility |
|---|---|
| `app/` | Session orchestration (`session.py`), settings/policy/address-book validation & persistence, `secrets_store.py` (`keyring` OS keystore + startup migration + headless fallback), `oa_tickets.py` pure-stdlib RFC 9578/9474 Privacy Pass client (AES-256-GCM tickets) + `ZkApiLlm`, `HeliosManager`, `EgressRecorder`, `RunRecord`, `display_names.py`, `<doc_0>` (`app_info.py`). |
| `bridge/` | Loopback-only (`127.0.0.1:8765`) `Origin`-checked WebSocket server (`server.py`), single-client enforcement, PIN gate, `(run_id, node_id, SignRequest)` idempotency cache, queued-prompt account/chain switch cancellation, `wallet_pending` / `stop` (`prompt_id` & `run_id`) / `cancel` lifecycle, and synchronous `BridgeSession`/`BridgeSubmitter`. |
| `core/` | Shared Pydantic contracts, `TOOLS` registry, `TokenList`, ABI codecs, `SyncedRpcClient`, ENS helpers, `ModuleError`, and `approval_record.py` (`approvals_record.json` atomic `0o600` standing-permissions ledger). |
| `front/` | Deterministic entity/paste masking (`tagger.py`), complexity scorer (`complexity.py`), single-call Option C planner (`planner.py`) with 1 retry, isolated reader (`extractor.py`), and deterministic chat-message renderer (`messages.py`, `FIX56` address names & network names). |
| `visibility/` | Static PDF geometry/contrast/layer filter (`pdf_visibility_filter.py`) and HTML hidden-CSS/comment filter (`hidden_text_filter.py`). |
| `screening/` | Deterministic BIP-39 / hex / Base58 secret scanner (`secret_scanner.py`), rule-based injection & language checks (`prompt_injection.py`), and `placeholder_validator.py`. |
| `webfetch/` | SSRF-guarded fetcher (`fetch.py`, common browser UA), search provider adapters (`search.py`), HTML visible-text extraction (`visible_text.py`), and verbatim answer validator (`validate.py`). |
| `net/` | Unified outbound network transport (`transport.py`) enforcing Tor SOCKS5h (`IsolateSOCKSAuth` per run & per zkAPI key), `"tor": false` fast-skip, `OWN_IP_ASK_PURPOSES` configured-service allow-list, and `_TransportRedirectHandler` cross-host redirect guard. |
| `dag/` | YAML DAG parser (`parser.py`), static rule checks (`static_checks.py`), Kahn scheduler (`scheduler.py`), execution engine with F10 gas reserve & pre-sign `check_cancelled()` (`executor.py`), and `preview_state.py`. |
| `policy/` | Origin/trust lattice (`trust.py`, `"built into the app"` labels), `plan_request.py` multi-contact intent & doc-token checks, per-request `CapLedger` (`caps.py`), `(account, chain_id)`-scoped `AutoApprover` (`auto_approve.py`), exact `SignRequest` / swap / spender / `domain.chainId` / `fullmatch` hex verifier (`_verify.py`), receipt verification (`receipt.py`), and deterministic card summaries (`summaries.py`). |
| `tools/` | 22 self-registering tools (`TOOLS` registry: 11 read/compute/ask incl. `list_approvals` + 11 signing) + per-chain spenders/routers (`base.py`). |
| `web/src/` | React UI: `LoginGate` (PIN), `InlinePromptEditor` (in-place prompt editing), `PlanView` (DAG graph + `"Run this plan?"`), `ApprovalCard`, `ResultPanel` + `resultHeadline.ts` (honest headlines), `WalletOverlay` (EIP-1193 balances), `WhatLeftPanel` (egress log), `SettingsCenter` (7 tabs + inline cap edit). |

---

## 2. Signing Authority & Custody Boundary

- **Eligibility invariant:** Python and all LLMs are structurally incapable of holding private keys or signing transactions (`0` signing primitives in `src/`). Signing tools emit only unsigned `SignRequest` payloads (`tx={to, value, data}` or EIP-712 `typed_data`).
- **Walkaway property:** The team operates zero servers, relays, or accounts. With the team unavailable, the repository + local `llama-server` + local Anvil/custom RPC + browser wallet continue planning, checking, and signing indefinitely.
- **Insider property:** No telemetry or remote update checks exist in code. After installation, team members have zero access to user keys, settings, or requests.

---

## 3. Tool Authority & Capabilities (22 Tools + `<doc_0>`)

| Tool | Kind | Signature & Authority |
|---|---|---|
| `get_bal`, `get_exchange_Rate` | Read | `get_bal(token)`, `get_exchange_Rate(base, quote)` — read balances & selected DEX `getAmountsOut` quotes |
| `list_approvals` | Read (Local Record Only) | `list_approvals(period='all', kind='all', count?)` — reads local `approvals_record.json` for standing permissions & unsubmitted off-chain permits given through this app (no network calls; forbidden from `websearch`). *Limits:* records only this app's confirmed permissions, not external wallet approvals or live post-spend remaining allowances. |
| `check_registry`, `allowance` | Read | `check_registry(name)`, `allowance(token, owner, spender)` — exact per-chain address book & live ERC-20 `allowance[owner][spender]` |
| `get_permit2_allowance`, `get_permit2_expiry_time` | Read | `get_permit2_allowance(token, owner, spender)`, `get_permit2_expiry_time(token, owner, spender, display)` |
| `math`, `ask_user` | Compute / Ask | `math(expression)` (propagates input trust origins), `ask_user(question)` (bounded UI button question) |
| `websearch`, `doc_search` | Read (Isolated) | `websearch(source, type, description?)`, `doc_search(source, type, description)` (reads `<doc_0>` live session manifest strictly as `type='text'`) |
| `send`, `transferfrom`, `permit2_transferfrom` | Sign | `send(to, amount, token)`, `transferfrom(token, from, to, amount)`, `permit2_transferfrom(token, from, to, amount)` |
| `swap`, `swap_and_send` | Sign | `swap(from, to, amount, slippage?)`, `swap_and_send(from, to, amount, to_address, slippage?)` (uses selected page DEX: Uniswap V2 or SushiSwap V2; auto-inserts exact `.approve` / `.reset`) |
| `approve`, `permit`, `approve_permit2`, `sign_permit2_permit`, `set_permit2_allowance` | Sign (**Never Auto-Approve**) | ERC-20 `approve(token, spender, amount)`, EIP-2612 `permit(token, spender, amount)`, `approve_permit2(token, amount)`, `sign_permit2_permit(token, spender, amount)`, `set_permit2_allowance(token, spender, amount)` |
| `revoke_allowance` | Sign | `revoke_allowance(token, spender)` — sets ERC-20 allowance to `0` |

- *Policy invariants (`FIX48`, `9eba37b`):* All 5 allowance-granting tools **never** auto-approve (`ask_before_every_signing` effectively always on for approvals/permits). Every confirmed `approve`, `approve_permit2`, `permit`, `sign_permit2_permit`, `set_permit2_allowance`, and `revoke_allowance` writes an entry to `approvals_record.json` (`0o600`, no raw signatures/keys; chain `allowance[owner][spender]` alone cannot list spenders or unused off-chain permits). `<doc_0>` (`app_info.py`) is rebuilt per run with live session/address-book names and cannot feed any action node.
- *Inspectability (`EgressRecorder` & `RunRecord`):* Every run emits a scrubbed `"What left this computer"` egress table (`WhatLeftPanel.tsx`) and optional `"run_record/1"` JSON (`run_record_dir` or `"Save run record"` download).

---

## 4. Information Visibility & Resilience ("Who Sees What" & "If It Fails or Turns Bad")

| Party | What It Can See | If It Fails / Goes Down | If It Turns Malicious / What Limits Damage | How User Swaps or Removes It |
|---|---|---|---|---|
| **Local LLM (`llama-server`, default)** | Masked user prompt (`<name_1>`, `<amount_1>`) + attachment manifests; when acting as reader, visible screened doc/web text. Never raw keys/addresses/balances unless read via tool output. | Fails run before signing (`request_failed` / `timeout`), or offers cloud escalation if configured. | Can propose a malicious DAG or extract a wrong value. Bounded by `placeholder_validator`, `static_checks`, `plan_request`, verbatim `not_in_source`, `caps`, `_verify`, `"Run this plan?"`, and approval cards. | Pick another local model in **Model** dropdown. |
| **Cloud LLM (Standard key: Gemini/OpenAI/xAI/Anthropic)** | Masked prompt & manifest counts (asks per run if `cloud_planner_ask: true`); visible screened doc/web text **only** when user selects Cloud reader for that run. API key ties calls to user account. Gemini (`tor: false`) sees real IP. | Refuses cleanly (`cloud_declined`, `cloud_reader_unavailable`, `http_error`) with no signing. | Can log masked prompt, return bad plan/extraction. Never sees address book, private keys, or unmasked amounts/addresses (except unmasked non-book names `EXT-009` & free-text memos `FL-031c`). | Switch **Planner mode** to Local, pick another cloud model, or use zk-API. |
| **zk-API (`oa_tickets.py` + OpenRouter)** | **OA Station:** Tor exit IP + blind Privacy Pass tokens + key-mint time (never prompt text). **OpenRouter:** Tor exit IP + ~20-min ephemeral key + masked prompt. | Fails closed (`zkapi_exhausted`, `zkapi_tickets_missing`, `zkapi_unreachable`); no silent fallback to keyed Gemini. | OA+OpenRouter collusion on timing/cost could group prompts in one 20-min lease, and prompt schema fingerprints the app; neither learns payment identity or raw wallet/contact values. | Switch to local model or standard key. |
| **Tor Network (`127.0.0.1:9050`)** | Guard sees user IP; exit sees TLS-encrypted destination hostnames (remote DNS via `socks5h://`). | Network runs refuse with `tor_unavailable` (no silent direct fallback); local Anvil + local LLM still work. | Malicious exit can block/delay traffic (TLS protects content). Per-run & per-zkAPI-key circuits limit cross-run correlation. | Switch **Network** setting to `"Use my own IP"` or use another SOCKS port. |
| **Configured Execution RPC & Helios** | Tor exit IP (except Pocket `"tor": false` -> real IP), account address in read calls, quotes, ENS lookups, tx hashes. | Startup/run refuses (`rpc_unreachable`, `rpc_chain_mismatch`, `helios_not_synced`); nothing signed. | Lying RPC can return wrong balances, quotes, or receipts. **Verify with Helios** (WASM light client) verifies state proofs against beacon chain; Nimbus HTTP beacon (`allow_http: true`, direct IP) is trusted for bootstrap (`checkpoint: null`). | Pick another RPC in dropdown, run local Anvil/own node, or disable Helios (card warns unverified). |
| **Web Search (`DuckDuckGo` / `SearXNG` / `Tavily`) & Fetched Sites** | **Search:** Masked query (`0x` & address-book names blocked; non-book names `EXT-009` can appear) + Tor exit IP (configured search endpoints may ask own IP; Tavily key links account). **Fetched web pages:** Tor exit IP **only** in Tor mode (never asks to use own IP and never goes direct; fails with `tor_blocked`; cross-host own-IP redirects blocked); generic browser UA. | Fails closed (`search_blocked`, `search_unavailable`, `tor_blocked`, `fetch_failed`) before signing. | Can serve prompt-injection, wrong numbers, or 403/redirect traps. Mitigated by `OWN_IP_ASK_PURPOSES`, `_TransportRedirectHandler`, SSRF loopback block, visibility filter, screening, verbatim check, `[UNTRUSTED]` badge, and multi-contact `plan_request`. | Switch search provider in **Web search** dropdown or avoid `websearch`. |
| **Browser Extension Wallet & Wallet's RPC** | Unsigned `{to, value, data}` or EIP-712 typed data only (never attachment text or app summaries). Wallet's own RPC (e.g., Infura) receives **real IP**, account, and tx broadcast/receipt polls outside Tor. | Signing stops (`not_connected`, `rejected`, `wallet_no_answer`). | Out-of-scope trusted signer; wallet's RPC can log IP-to-address or censor. App validates `chain_id`/account changes (`wallet_changed`) and re-verifies receipts via `SyncedRpcClient`. | Switch EIP-6963 wallet or configure Tor/custom RPC inside wallet extension. |
| **DNS Server & Public Chain** | DNS sees hostnames only in direct mode or for `"tor": false` / Helios hosts (`dns` egress rows). Public Ethereum chain records every signed tx permanently (`addresses, amounts, calldata`). | Refuses before signing. | Public mempool allows MEV on swaps, bounded by `slippage_max_bps` (`100` bps = 1%). | Keep Tor enabled; avoid pasting personal memos into calldata. |
