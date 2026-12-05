# Access layer: LLM to Ethereum extension wallet

> **Centralized docs:** See [`docs/INDEX.md`](docs/INDEX.md) and [`docs/README.md`](docs/README.md) for the full submission documentation (`README.md`, `components.md`, `failure_analysis.md`, `THREAT_MODEL.md`).

## Current limits and data flow

Each request is limited to 4,000 characters, two attachments up to **15 MiB** each (`text/plain`, `text/csv`, `application/pdf`, `image/png`, `image/jpeg`; `.md` refused), PDFs of at most 30 pages, any number of `<paste>` blocks, and at most five clarification rounds. Clarification answers are typed, screened, appended to the original request, and planned from scratch; no earlier plan or tool result is carried forward.

The request path is: page paste confirmation and attachment selection; PIN-gated authenticated local bridge (`127.0.0.1:8765`, PBKDF2-SHA256 hash kept in the OS keystore; owner-only `.pin.key` only where no keystore is usable); PDF visibility filtering to visible text (running PyMuPDF visibility filtering + glyph-remap/stroked-path checks + fail-closed `RapidOCR` line-crop/scan OCR with `MIN_TEXT_PX = 8`, and PNG/JPEG images processed via RapidOCR with exact-case EIP-55 checksum verification); secret scan; deterministic injection screening; provenance tagging and placeholder masking; optional clarification; local planner (or cloud / OA chat planner after per-run approval); placeholder validation; DAG/static plan checks; plan-against-request check (after planning, before any card); visual graph approval (`"Run this plan?"`); DAG execution, with document and web nodes reading through visibility filters and the selected reader (keeping contact names out of web searches); policy and request verification for each signing node; approval card (or, on a preview run, using fixed gas constants `21,000`/`120,000`, each signing card without an Approve button, a running assumed-state table, a first-step network-fee estimate, and a closing totals card without contacting the wallet); browser wallet signing; `SyncedRpcClient` receipt verification; then the per-run `"What left this computer"` record (`WhatLeftPanel` providing a 1-line summary replacing bulky fixed prompts).

- **Plan-against-request check:** After planning and before any card, refuses a plan that pays a document or web address when a named contact is never paid, exceeds the spending cap in total, uses a token the user never typed (and refuses doc-chosen tokens disagreeing with user-typed currency), adds an unrequested approval/permit/revoke, or repeats the same action on one path.
- **Preview runs:** Turning on *"Preview only"* on the page (or `preview: true` from the planner) runs the whole plan and every check, shows each signing card with no Approve button, never contacts the wallet, carries assumed balances and allowances across steps, estimates network fees on the first transaction step, and ends with a totals card.
- **Chat messages and answers:** Every completed run builds deterministic plain-text chat messages from the run report (never from a model): one action sentence per signing step (folding any `.reset`/`.approve` sub-steps into the parent message) and one answer sentence per unused leaf read or calculation, plus any intermediate read or calculation marked `show: true` on the node. Contact questions resolve through `check_registry(<name_i>)` as a single leaf, and general explanations go through `websearch` rather than being answered by the planner model itself.

Signing tools (11) produce unsigned requests for the browser wallet: `send`, `swap` (on selected exchange: **Uniswap V2** or **SushiSwap V2**), `swap_and_send`, `approve`, `permit`, `approve_permit2`, `sign_permit2_permit`, `transferfrom`, `set_permit2_allowance` (expiry from `permit_expiry_seconds`, 30 minutes by default), `permit2_transferfrom`, and `revoke_allowance`. Allowance-granting tools (`approve`, `permit`, `approve_permit2`, `sign_permit2_permit`, `set_permit2_allowance`) **never** auto-approve. The wallet still presents and signs each request.

## Resource usage

| Model | Memory | Seconds per plan |
|---|---|---|
| Local Gemma 4 E4B on the reference laptop | Full `R2` sweep scheduled on frozen build | 33–42 seconds for an ordinary plan (`1.6–3.49 s` on cloud L4 GPU) |
| Other supported models | Full `R2` sweep scheduled on frozen build | Scheduled on frozen build |

Local inference command example:
```powershell
llama-server -m gemma-4-E4B-it-Q4_K_M.gguf -ngl 99 -c 32768 -np 1 --jinja
```

## Known limits

- DNS rebinding is not prevented because the fetcher checks DNS and the connection resolves the host again.
- The standard-library fetch timeout cannot interrupt DNS lookup or an in-progress body read.
- DuckDuckGo may answer automated searches with a bot check instead of results when not routed over Tor; the app stops with `search_blocked` and asks for a page URL instead without bypassing bot checks.
- PDF image text and documents undergo PyMuPDF visibility filtering + glyph-remap/stroked-path checks + fail-closed `RapidOCR` scan/line-crop OCR (`MIN_TEXT_PX = 8`), and PNG/JPEG images use RapidOCR with exact-case EIP-55 checksum verification (`rendered_unavailable` if OCR is off); multi-column reading order is approximate.
- Deterministic injection screening misses plain-prose instructions (`MAL-006`, `MAL-008`); the DeBERTa classifier was removed on 23 Nov due to 14.5% false alarms on honest invoices, while Option C reader isolation still prevents untrusted text from creating new signing steps.
- Small PII-remover SLMs were **not wired** after `remover_bench_v2` showed 25.4%–86.2% harmful deletions on 0.5B and 45.0% on 1.5B vs `0/240` for deterministic placeholder rules.
- When `ask_before_every_signing` is `false` (default in example settings, toggleable in **Settings -> Signing & Approvals** or per run), only `send`, `swap`, `swap_and_send`, `revoke_allowance`, `reset_allowance`, `transferfrom`, and `permit2_transferfrom` with origins strictly in `{"user", "address_book"}` (never `"paste"`, `"chain"`, `"ens"`, `"doc"`, `"web"`, or `"planner"`-only) and within session `auto_approve_limit` go straight to the wallet without our Approve click; allowance-granting tools always require our card, and known contact/router names appear next to full `0x` addresses.
- Past transaction recipients are intentionally **not** tracked or cross-checked.
- Free-text payment memos and person names absent from the address book (`EXT-009`) remain unmasked when cloud planning is used.
- The whole-balance gas reserve applies to native ETH `send` (`LEG-023` for whole-ETH swaps remains a known limit; Sepolia EIP-1559 fee-reserve tuning is tracked under `FL-047`).
- OA ticket station calls (`oa_station`), `dns`, and `wallet_rpc` appear explicitly in `"What left this computer"` with their `route` (`"via Tor"` or `"from your own IP"`).
- Token, router, Permit2, and Aave addresses stay in per-chain allowlists in code (`core/tokens.py`, `tools/base.py`), supplemented by custom ERC-20 tokens explicitly added and re-verified on chain in Settings.
- Covers `212` evaluation test cases (`152` fixed-plan, `60` model; incorporating Red-Team Round 2 fixes `7a03c4c`, `FL-107`–`FL-150`: relative-path/generation-pinned `app_settings.vault`, opt-in OA chat cloud fallback defaulting Deny, SSRF/IP range check, CSS `lab`/`oklch` + PDF matrix/row guards, paste breakout & secret-check ordering), enforcing exact swap verification (`C1, C2, C6`) and `OWN_IP_ASK_PURPOSES` (`C13`).

## What is stored on disk

- The settings file passed with `--settings`, address book JSON(s), and `policy.json`.
- **OS Keystore (`FIX55`):** API keys, `KIBO_PIN_HASH`, and `OA_TICKETS_FILE_KEY` live in the OS keystore (`access-layer` service via `keyring` in Windows Credential Manager / macOS Keychain / Secret Service) with automatic startup migration from `.env`/`.pin.key`/plain ticket files. `.oa_tickets.json` is encrypted on disk with AES-256-GCM. Headless systems without a usable keystore fall back to owner-only `0o600` `.env`/`.pin.key`/plain tickets with a warning. (OS keystore protects against copied folders/backups/accidental git leaks, not same-user malware).
- Optional `run_record_dir`: scrubbed `<run_id>.json` (`run_record/1`), downloadable via **Save run record**.
- Plaintext scrubbed stdout logs (`RedactingFormatter`). Protecting files from host OS compromise is out of scope.
- **Hidden network leaks shown in `"What left this computer"`:** Direct/non-Tor DNS lookups and browser wallet RPC traffic (MetaMask's Infura connection for signing, broadcast, and receipts, plus **Know Your Wallet** EIP-1193 balance reads) bypass Tor and are explicitly disclosed.

## Settings defaults and dependencies

- `rpc_options` (`id`, `label`, `url`, `kind`, `chain_id`, optional `api_key_env`, optional `helios: false`, optional `tor: false`).
- `network`: `{"mode": "tor", "socks": "socks5h://127.0.0.1:9050", "own_ip_fallback": "ask"}`.
- `helios`: `engine` (`"wasm"` default via `@a16z/helios` and `source/web/scripts/helios-rpc.mjs`, `"native"` optional), `consensus_rpc`, `allow_http`, `checkpoint`, `port` (`8547`), `sync_timeout_seconds` (`300` wasm / `120` native). Start-up checks Helios availability and greys out **Verify with Helios** if unavailable.
- `model_options`: `kind` (`"local"`, `"cloud"`, or `"oa"` via pure-stdlib `source/src/access_layer/app/oa_tickets.py` — `oa-sdk` is **not** used; never install `privacypass-py` GHSA-45w4-c62g-5g5v), `timeout_seconds` (`5 to 900`, a limit on the whole reply; default `180` local / `300` cloud and OA chat), optional sampling (`temperature`, `top_p`, `max_tokens`, `repeat_penalty`).
- `cloud_threshold`: `5` in shipped settings (`5` code default); `cloud_planner_ask: true`; `planner_mode`: `"local"` (shipped default) or `"cloud"`; `search_default`: `"duckduckgo"`; `receipt_source`: `"wallet"` or `"public"`; `allow_remote_extractor: false`; `ask_before_every_signing: false` (edited in **Settings -> Signing & Approvals** alongside `permit_expiry_seconds`, default `1,800` s <= `max_permit_deadline_seconds` `86,400` s); single Firefox 140 ESR `User-Agent`, per-host Tor circuit isolation, cross-host/FTP/File/Data redirects blocked (`FIX74`), `internet_check` removed.
- `search_options` (`duckduckgo`, `searxng`, `tavily`).

## Components

Existing components include Python (`pydantic`, `pycryptodome`, `pymupdf`, `rapidocr==3.10.0`, `onnxruntime==1.32.0`, `beautifulsoup4`, `websockets`, `pyyaml`, `langdetect`, `wordfreq`, `PySocks`, `pytest`, `pytest-asyncio`, `keyring`), Node 18+ (`FIX78`), `llama.cpp`, Foundry `anvil`, `@a16z/helios`, Tor, React, Vite, TypeScript, `@wagmi/core`, `viem`, and an EIP-6963 browser wallet (e.g. MetaMask). Team-built packages live under `source/src/access_layer/` (`app`, `bridge`, `core`, `dag`, `front`, `net`, `policy`, `runner`, `screening`, `tools`, `visibility`, `webfetch`) and `source/web/`.

23 registered tools (12 read/compute/ask: `get_bal`, `get_exchange_Rate`, `product_info`, `check_registry`, `allowance`, `get_permit2_allowance`, `get_permit2_expiry_time`, `list_approvals`, `math`, `ask_user`, `websearch`, `doc_search` [plus `<doc_0>` live app-info manifest]; 11 signing: `send`, `swap`, `swap_and_send`, `approve`, `permit`, `approve_permit2`, `sign_permit2_permit`, `transferfrom`, `set_permit2_allowance`, `permit2_transferfrom`, `revoke_allowance`). (`ens_resolve` was removed in `FIX42`; ENS resolves via Address Book.) Standing permissions per chain/account are stored in `approvals_record.json` (`0o600`, gitignored, without raw signatures).

## If a provider goes away or turns bad

| Outside service | What it sees | If it goes away | If it turns bad / what limits damage | What user switches to |
|---|---|---|---|---|
| **RPC node** | Read-only JSON-RPC calls via Tor (or real IP if `"tor": false`) | Refuses `rpc_unreachable` / `helios_not_synced` before signing | **Verify with Helios** checks beacon proofs; `caps`, slippage limits, and wallet simulation bound risk | Another `rpc_options` entry or local Anvil / own node |
| **Local model server** | Masked prompt + manifests (or visible screened doc/web text when reader) | Fails closed or escalates to cloud if configured | `placeholder_validator`, `check_dag`, `plan_request`, `_verify`, `caps`, cards stop bad plans | Another local model option |
| **Cloud model** | Masked prompt + manifests (plus screened reader text only on explicit Cloud reader run) | Fails closed (`cloud_declined` / `http_error`) | Same deterministic checks & cards stop bad plans; raw contacts/keys never sent | Another cloud model or Local mode |
| **OA chat cloud model (Open Anonymity)** | Station: Tor exit + blind tickets; OpenRouter: Tor exit + 20-min ephemeral key + masked prompt | Fails closed (`oa_exhausted` / `oa_tickets_missing` / `oa_unreachable`) | Same deterministic checks; payment identity decoupled from prompts | Standard cloud key or Local mode |
| **Search provider** (`DuckDuckGo` / `SearXNG` / `Tavily`) | Masked query (`0x` & contact names excluded) + Tor exit (Tavily key links account) | Fails closed (`search_blocked` / `search_unavailable` / `missing_api_key`) | `webfetch` SSRF/visibility/screening + verbatim checks + `[UNTRUSTED]` cards | Another `search_options` entry |
| **Fetched web sites** | HTTP(S) GET over Tor only in Tor mode (never asks to use own IP and never goes direct in Tor mode; raises `tor_blocked`), generic browser User-Agent, cross-host own-IP redirects blocked (`FIX54`), no cookies | Fails closed (`fetch_failed`) | Visibility filter, screening, `not_in_source`, `plan_request` | Avoid websearch / verify manually |
| **Browser wallet** | Unsigned `{to, value, data}` or EIP-712 typed data only (MetaMask talks to its own RPC directly) | Refuses (`not_connected` / `rejected` / `wallet_no_answer`) | `wallet_changed` check + `SyncedRpcClient` receipt verification | Another EIP-6963 wallet |
| **Exchanges (Uniswap V2, SushiSwap V2)** | Quotes via RPC; swaps + exact approvals to selected router | Refuses (`no_liquidity` / `exchange_not_on_chain`) | `slippage_max_bps` (100), `caps`, router verification | Switch between **Uniswap V2** and **SushiSwap V2** in Exchange dropdown |

### Supported chains, exchanges, and tokens

Contract addresses added for **Uniswap V2**, **SushiSwap V2**, and **Sepolia** were **checked on chain** (17 Nov and 30 Nov 2026):
- **Mainnet (`1`) / Anvil (`31337`):** Uniswap V2 (`0x7a250d5630B4cF539739dF2C5dAcb4c659F2488D`), SushiSwap V2 (`0xd9e1cE17f2641f24aE83637ab66a2cca9C378B9F`), Permit2 (`0x000000000022D473030F116dDEE9F6B43aC78BA3`), Aave V3 (`0x87870Bca3F3fD6335C3F4ce8392D69350B4fA4E2`), Universal Router (`0x3fC91A3afd70395Cd496C647d5a6CC9D4B2b7FAD`); `ETH`, `WETH`, `USDC`, `USDT`, `DAI`.
- **Sepolia (`11155111`):** Uniswap V2 (`0xeE567Fe1712Faf6149d80dA1E6934E354124CfE3`), SushiSwap V2 (`0xeabce3e74ef41fb40024a21cc2ee2f5ddc615791`), Permit2 (`0x000000000022D473030F116dDEE9F6B43aC78BA3`), Aave V3 (`0x6Ae43d3271ff6888e7Fc43Fd7321a503ff738951`), Universal Router (`0x3fC91A3afd70395Cd496C647d5a6CC9D4B2b7FAD`); `ETH`, `WETH` (`0xfFf9976782d46CC05630D1f6eBAb18b2324d6B14`), `USDC` (`0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238`), `USDT` (`0xaA8E23Fb1079EA71e0a56F48a2aA51851D8433D0`), `DAI` (`0xFF34B3d4Aee8ddCd6F9AFFFB6Fe49bD371b8a357`).

## Run

See [`docs/README.md`](docs/README.md) for complete setup, Tor, Helios, OA chat, and test commands.

**Quick start** (Python 3.11+ and Node.js 18+; downloads Tor, llama.cpp and SearXNG, pinned and hash-checked):

```powershell
python source/launch.py setup
python source/launch.py start
```

Add `setup --model` and `start --llama` for the local Gemma model (with its MTP drafter for speculative decoding, on by default; `--no-draft` turns it off), `--searxng` for local search, `--anvil` for the test chain.
To start again from scratch on this computer (forget stored API keys and the PIN), stop Kibo and run `python source/launch.py fresh-start`.

### Prerequisites & Quick Checks
- **Python 3.13** (`source/requirements.txt` pins top-level dependencies; `source/requirements.lock.txt` via `pip install -r source/requirements.lock.txt` provides the exact tested environment including transitive packages [`FIX84`]; see also `tests/pytest/test_fix83_open_rows.py` and `tests/pytest/test_fix84_fresh_machine.py`)
- **Node.js 18+**
- **Attack suite:** `tests/bench/attack_suite_v1`, 212 cases: 152 fixed-plan, 60 model (fixed-plan cases need no model or chain)

```powershell
pytest
npm --prefix source/web run build
cd tests/bench/attack_suite_v1 && python harness/run_suite.py --validate && python harness/run_suite.py --out results/mine
```
