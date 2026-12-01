# Access Layer: LLM to Ethereum Extension Wallet

A local-first security access layer sitting between AI models (local or optional cloud / zk-API) and an Ethereum browser extension wallet (EIP-6963, e.g. MetaMask). Python never holds private keys or signs transactions; models only propose plans or extract single typed facts from isolated untrusted inputs, while deterministic code verifies every step, enforces user-set caps, and routes unsigned `SignRequest`s over a PIN-gated loopback bridge to the user's wallet.

---

## 1. Quick Start & Dependencies

### Prerequisites
- **Python 3.13** (`uv` recommended) and dependencies in `requirements.txt` (`pydantic`, `pycryptodome`, `pymupdf`, `beautifulsoup4`, `websockets`, `pyyaml`, `langdetect`, `wordfreq`, `PySocks`, `keyring==25.6.0`, `pytest`, `pytest-asyncio`).
- **Node.js & npm** (for `web/` Vite + React + TypeScript UI and `@a16z/helios` WASM light client).
- **Foundry (`anvil`)** for local chain or mainnet-fork testing (optional for Sepolia-only runs).
- **Local LLM server** (`llama.cpp` `llama-server` on `http://127.0.0.1:8080/v1`, e.g. `Gemma 4 E4B` Q4_K_M GGUF) — the app does not start the model server.
- **Tor** (`127.0.0.1:9050` SOCKS5h, default network mode):
  - Linux: `sudo apt install tor && sudo systemctl start tor`
  - macOS: `brew install tor && brew services start tor`
  - Windows: run `tor.exe` from the Tor Expert Bundle on port `9050` (or Tor Browser on `9150` with `"socks": "socks5h://127.0.0.1:9150"`).
- **Browser extension wallet** supporting EIP-6963 (MetaMask, Rabby, etc.).

### Install & Run Automated Checks

**Windows (PowerShell):**
```powershell
uv venv .venv --python 3.13
uv pip install -p .venv -r requirements.txt
npm --prefix web ci
.venv/Scripts/python.exe -m pytest -q --tb=short
npm --prefix web run build
```

**Linux / macOS (bash / zsh):**
```bash
uv venv .venv --python 3.13
uv pip install -p .venv -r requirements.txt
npm --prefix web ci
PYTHONPATH=src .venv/bin/python -B -m pytest -q -p no:cacheprovider
npm --prefix web run build
```

**Fixed-Plan Attack Suite (`163` YAML cases):**
```bash
cd evidence/attack_suite_v1
python harness/run_suite.py --validate
python harness/run_suite.py --out results/scratch
```

### Launch the App (3 Terminals from Repo Root)

```powershell
# Terminal 1 (local test chain / mainnet fork; skip for Sepolia-only)
~/.foundry/bin/anvil.exe

# Terminal 2 (web UI dev server on http://127.0.0.1:5173)
npm --prefix web run dev

# Terminal 3 (access layer backend + loopback WebSocket bridge on 127.0.0.1:8765)
$env:PYTHONPATH = "src"; .venv/Scripts/python.exe -m access_layer.app
```
*(On Linux/macOS replace Terminal 3 with `PYTHONPATH=src .venv/bin/python -m access_layer.app`.)*

- Open `http://127.0.0.1:5173` (no URL token needed).
- Enter or create your **6-digit PIN**. Until unlocked, the bridge refuses all actions except `hello` and `pin_auth` and withholds all settings. Refreshing, closing the tab, or clicking **Lock** ends the session and cancels any active or queued run (`Stop` also cancels queued prompts immediately by `prompt_id` while continuing to watch already-broadcast transactions). Any sent prompt can also be edited in place (`InlinePromptEditor`).
- Switch between **Anvil** (`31337`) and **Sepolia** (`11155111`) using the sidebar wallet controls; after every Anvil restart, clear MetaMask's activity data (*Settings -> Advanced -> Clear activity tab data*) to clear stale nonces.

---

## 2. How Requests Flow (11 Stages & Current Limits)

Each request is capped at **4,000 characters**, **2 attachments** (`.txt`, `.csv`, `.pdf` <= 2 MiB; **`.md`/`.markdown` refused**), **<= 30 PDF pages** (refused, never truncated), `<= 10` `<paste>` blocks, and **<= 2 clarification rounds** (Design B: clarification answers are screened, appended, and re-planned from scratch with no prior tool output carried forward).

1. **Page & Bridge:** Browser paste confirmation (`<paste>...</paste>`) and attachment upload over a strict `Origin`-checked `127.0.0.1:8765` WebSocket.
2. **Visibility Filtering:** PDFs run through `access_layer.visibility.pdf_visible_text`, keeping only human-visible text (`HIDDEN`/`UNRESOLVED` text dropped with non-blocking warnings; no OCR). HTML pages run through `visible_text` / `hidden_text_filter`.
3. **Screening & Masking (`front/tagger.py`, `screening/`):** BIP-39 / hex / Base58 secret scanner aborts if a key/seed appears in user input (`secret_in_request`) and redacts attachments. Deterministic injection screening checks rules and English vocabulary. `tag_request()` replaces addresses, contact names, ENS names, amounts, numbers, currencies, URLs, and `<paste>` spans with placeholders (`<name_1>`, `<amount_1>`), escapes `&`/`<`/`>`, builds the reserved live app-info manifest `<doc_0>`, and constructs `DisplayNames`.
4. **Routing & Planning (`front/complexity.py`, `front/planner.py`):** Complexity scorer routes to local `llama-server` (`< cloud_threshold`, shipped settings `5`, code default `10`) or optional cloud / zk-API (`>= cloud_threshold` or in `planner_mode: "cloud"`, asking per run when `cloud_planner_ask: true`). Uses single-call Option C prompt (`prompts/one_model.txt`) with 1 retry on invalid output.
5. **Static & Request Checks (`placeholder_validator`, `dag/static_checks.py`, `policy/plan_request.py`):** Validates placeholder origins/types, DAG shape/tool signatures (22 tools total: 11 read/compute/ask incl. `list_approvals` + 11 signing), and refuses plans that divert *any* named contact's payment to a document/web address across multi-step plans (`_check_contact_not_paid`), exceed per-request caps, add unrequested approvals/permits/revokes, use an unrequested token, or repeat identical actions on one path.
6. **Human Plan Approval:** The UI renders the proposed DAG graph (`PlanView`) and asks **"Run this plan?"** (`"Run this plan"` / `"Don't run"`).
7. **Isolated Execution (`dag/executor.py`):** `doc_search` and `websearch` execute in isolated reader calls (local model by default, or per-run cloud opt-in) with verbatim source checks (`not_in_source`), keeping contact names out of web search queries (asking consent if typed). `list_approvals` reads only local `approvals_record.json` and cannot flow into `websearch`.
8. **Policy & Verification (`policy/_verify.py`, `policy/caps.py`, `policy/auto_approve.py`):** Re-decodes every `SignRequest` against resolved arguments (`_verify_swap` checks canonical layout, direct or 1-hop-via-WETH path, `amountOutMin > 0`, 1-hour deadline, plain-swap recipient == account, and configured `expected_router`; `_verify_spender` re-resolves spender labels against `spender_table`; permit requires matching `domain.chainId`; hex fields require `_HEX_RE.fullmatch`), `CapLedger`, `slippage_max_bps` (`100`), and `max_permit_deadline_seconds` (`86,400`). Native whole-ETH sends apply the F10 gas reserve. `AutoApprover` totals are isolated per `(account, chain_id)`.
9. **Approval Card & Auto-Approve (`ApprovalCard.tsx`, `Settings -> Signing & Approvals`):**
   - If `ask_before_every_signing` is `true`, every signing step waits for the user's **Approve** click on our card before MetaMask.
   - When `false` (default in example settings, toggleable per run or in **Settings -> Signing & Approvals**), only non-allowance signing tools (`send`, `swap`, `swap_and_send`, `revoke_allowance`, `reset_allowance`, `transferfrom`, `permit2_transferfrom`) whose recipient/spender/amount/token origins are strictly within `{"user", "address_book"}` (never `"paste"`, `"chain"`, `"ens"`, `"doc"`, `"web"`, or `"planner"`-only) and within session `auto_approve_limit` go straight to MetaMask. Allowance-granting tools (`approve`, `permit`, `approve_permit2`, `sign_permit2_permit`, `set_permit2_allowance`) **always** require our approval card.
   - Known contact, ENS, and router names appear **next to full `0x` addresses** on cards, plan graphs, timelines, chat output bubbles (`FIX56`), and egress records; built-in addresses are labelled `"built into the app"`.
10. **Wallet Signing & Synced Receipt:** MetaMask signs after checking both real wallet chain (`getAccount().chainId`) and requested chain; `SyncedRpcClient` waits for wallet-reported block numbers (`rpc_behind_wallet` if >60s) and verifies mined receipts while confirmed approvals/permits/revokes are written atomically to `approvals_record.json`. `ResultPanel` (`resultHeadline.ts`) states `"Transaction confirmed"` only for mined transactions with a tx hash (explicitly distinguishing permits, previews `"Would do (not sent): ..."`, pending, reverted, and rejected runs). Preview mode (`"Preview only"`) runs every check and shows signing cards + running assumed state + closing totals without contacting the wallet.
11. **Deterministic Output & Egress Audit:** Final chat replies are deterministically rendered from node results (`show: true` + unused leaves), and **"What left this computer"** (`WhatLeftPanel.tsx`) lists every outbound call (`cloud_model`, `zkapi_station`, `search`, `web_page`, `rpc`, `consensus_rpc`, `dns`, `wallet_broadcast`, `wallet_rpc`) and its `route` (`"via Tor"` / `"from your own IP"`).

---

## 3. Supported Chains, Exchanges, Tokens & Settings

| Network | Chain ID | Verified Contracts & Exchanges | Built-In Tokens |
|---|---|---|---|
| **Mainnet / Anvil Fork** | `1` / `31337` | Uniswap V2 (`0x7a25...88D`), SushiSwap V2 (`0xd9e1...8B9F`), Permit2 (`0x0000...8BA3`), Aave V3 (`0x8787...4E2`), Universal Router (`0x3fC9...FAD`) | `ETH`, `WETH`, `USDC` (EIP-2612), `USDT` (`approve_zero_first`), `DAI` |
| **Sepolia Testnet** | `11155111` | Uniswap V2 (`0xeE56...CfE3`), SushiSwap V2 (`0xeabc...5791`), Permit2 (`0x0000...8BA3`), Aave V3 (`0x6Ae4...8951`), Universal Router (`0x3fC9...FAD`) | `ETH`, `WETH`, `USDC` (EIP-2612 `"USDC"`), `USDT` (faucet, `approve_zero_first`), `DAI` (faucet) |

- **Custom ERC-20 tokens:** Addable per network in **Settings -> Per-Token Caps** (`token_lookup` re-verified on-chain before saving; requires explicit cap before transfers). Built-ins `WETH`, `USDT`, `DAI` stay known internally for swaps/resets and hidden from caps until listed.
- **Settings files (`examples/app_settings.json`):** Configure `rpc_options` (with `chain_id`, `kind`, optional `api_key_env`, `helios: false`, `tor: false`), `network` (`mode: "tor"`, `socks: "socks5h://127.0.0.1:9050"`, `own_ip_fallback: "ask"`), `helios` (`engine: "wasm"` default via `web/scripts/helios-rpc.mjs`, `native` optional needing glibc 2.38+, `consensus_rpc`, `allow_http`, `checkpoint`, `port: 8547`, `sync_timeout_seconds: 300`), `address_books` (per-chain), `policy`, `model_options` (`local`, `cloud`, `zkapi`; optional `temperature`, `top_p`, `max_tokens`, `repeat_penalty`, `timeout_seconds` `5..900`), `cloud_threshold` (shipped `5`, code default `10`), `cloud_planner_ask` (`true`), `planner_mode` (`"local"` / `"cloud"`), `receipt_source` (`"wallet"` / `"public"`), `allow_remote_extractor` (`false`), `ask_before_every_signing` (`false` in examples; toggleable in **Settings -> Signing & Approvals**), `exchange_options` (`Uniswap V2` / `SushiSwap V2`), `search_options` (`duckduckgo`, `searxng`, `tavily`), and optional `run_record_dir`.
- **Policy files (`examples/send_eth/policy.json`):** Configure `caps` (`per_request`, `per_recipient` per token), `auto_approve_limit`, `slippage_default_bps` (`50`), `slippage_max_bps` (`100`), `max_permit_deadline_seconds` (`86,400`, range `60..31,536,000`), `permit_expiry_seconds` (`1,800`, must be `<= max_permit_deadline_seconds`), and `enabled_tools` (`null` = all).
- **Environment & secret keys (OS keystore `access-layer` / `.env`, never in settings JSON):** `ACCESS_LAYER_LLM_API_KEY` (Gemini), `ACCESS_LAYER_OPENAI_API_KEY`, `ACCESS_LAYER_XAI_API_KEY`, `ACCESS_LAYER_ANTHROPIC_API_KEY`, `TAVILY_API_KEY`, `ANKR_API_KEY`, `DRPC_API_KEY`, `SAYIT_PIN_HASH`, and `ZKAPI_TICKETS_FILE_KEY` live in the OS keystore via `keyring` (`ZKAPI_TICKETS_FILE` path remains in `.env`; headless systems fall back to `0o600` `.env`).
- **zk-API setup (`kind: "zkapi"`):** Redeem a single-use Privacy Pass ticket code in Settings or via CLI (`PYTHONPATH=src python -m access_layer.app.oa_tickets '<code>' --out .zkapi_tickets.json`) and point `ZKAPI_TICKETS_FILE` in `.env` at the file. Pure Python stdlib (`oa_tickets.py`); **never** install `oa-sdk[blind-signatures]` or `privacypass-py` (malicious PyPI advisory `GHSA-45w4-c62g-5g5v`).

---

## 4. Network & Tor Behaviour

- **Tor by default:** Non-loopback HTTP(S) requests go through `127.0.0.1:9050` (`socks5h://`, remote DNS resolution inside Tor) with a fresh `IsolateSOCKSAuth` credential per run and per minted zkAPI key. Loopback services (`llama-server`, Anvil, local Helios `:8547`, local SearXNG) stay direct.
- **Fail closed:** If Tor is down, network runs fail with `tor_unavailable` (no silent fallback to your IP; local Anvil + local model still work).
- **Configured services vs. fetched web pages (`OWN_IP_ASK_PURPOSES` & redirect guard):** Only user-configured services (`RPC`, `cloud model`, `planning`, `model list`, `web search*`, `zkAPI ticket station`, `watching transaction receipt`) may ask once per host per prompt (*"Use my IP for this prompt"* / *"No, skip"*), with `"tor": false` fast-skip for Google Gemini API & Pocket Sepolia RPC. Arbitrary fetched web pages (`"web page"`) **never** prompt for own IP and **never** go direct in Tor mode (failing with `tor_blocked`). Cross-host HTTP redirects (`_TransportRedirectHandler`) report every contacted host and block unconsented own-IP redirects to a different host.
- **Helios & MetaMask:** Helios makes its own P2P/HTTP connections (asks once before contacting execution + consensus RPCs directly, and waits out short `"out of sync"` lags). MetaMask talks directly to its own configured RPC (Infura by default) from the browser; both disclosures appear in `"What left this computer"`.

---

## 5. What Is Stored on Disk

- **Settings, policy & address books:** Plain JSON files named by `--settings` (`examples/app_settings*.json`, `policy.json`, `address_book*.json`). Rewritten only when saved via the authenticated Settings UI. Unknown settings keys and secret key names are rejected.
- **OS Keystore (`FIX55`, `keyring`, service `"access-layer"`):** API keys saved in Settings (`ACCESS_LAYER_*_API_KEY`, `TAVILY_API_KEY`, `ANKR_API_KEY`, `DRPC_API_KEY`), the salted PBKDF2-SHA256 hash (`SAYIT_PIN_HASH`) of the 6-digit PIN, and the random 256-bit `ZKAPI_TICKETS_FILE_KEY` are stored in Windows Credential Manager, macOS Keychain, or Linux Secret Service / KWallet (`os.environ` > OS keystore > `.env` / `.pin.key`). On start-up (`migrate_secrets_on_start`), legacy secrets in `.env`, `.pin.key`, or plain ticket files are migrated into the keystore and verified before removing/commenting plain copies. On headless systems with no usable keystore, the app falls back to owner-only `0o600` `.env` / `.pin.key` / plain tickets with a warning. (Protects against copied folders and accidental git leaks; does not protect against malware running as the same OS user.)
- **`.zkapi_tickets.json` (and `.pending.json`):** Encrypted on disk with **AES-256-GCM** using `ZKAPI_TICKETS_FILE_KEY` from the OS keystore (kept outside git; `.env` stores only non-secret config paths such as `ZKAPI_TICKETS_FILE`).
- **`approvals_record.json` (`0o600`, gitignored):** Stored next to `.env`; atomically records confirmed standing permissions granted via this app (`approve`, `approve_permit2`, `permit`, Permit2 permits/allowances, `revoke_allowance`) per `(account, chain_id)`. Never stores raw cryptographic signatures, keys, or prompts.
- **Logs & optional `run_record_dir` (`<run_id>.json`):** Plaintext JSON/logs scrubbed via `RedactingFormatter` and placeholder masking (no keys, seed phrases, or raw contact values). Protecting local files from an attacker who already owns the host OS is outside the threat model.

---

## 6. Resource Usage & Latency

| Workload / Component | Environment | Observed Latency / Size | Notes |
|---|---|---|---|
| **Local `gemma-4-e4b` (Q4_K_M)** | Reference consumer laptop | `33–42 s` per ordinary plan | Motivates `timeout_seconds: 180` default for local models. *(Full `R2` laptop RAM/VRAM & tok/s sweep scheduled on frozen build.)* |
| **Local `gemma-4-e4b` (Q4_K_M)** | Cloud NVIDIA L4 GPU (`llama.cpp b12360`) | `1.6 s` median (attack suite non-timeout), `3.49 s` mean (planner v3) | Datacenter GPU baseline. |
| **Helios WASM first Sepolia sync** | Node + `@a16z/helios` (`wasm`) | `~2.5 min` cold sync (`300 s` timeout) | Stays running across subsequent runs. |
| **Tor SOCKS5h vs Direct** | Linux + system `tor` (30 Nov) | zkAPI list `13.7 s` vs `5.8 s`; station `5.3 s` vs `0.9 s`; PublicNode RPC `2.2 s` vs `0.2 s`; DDG `4.2 s` vs bot-check fail; `ethereum.org` `8.5 s` vs `0.7 s` | Google Gemini (`8.2 s` Tor -> 403) & Pocket Sepolia (`6.8 s` Tor -> 403) block Tor exits. |

*(All benchmark suites are being re-run on the frozen build; see `docs/submission/failure_analysis.md` for full pre-freeze baselines and planned post-freeze updates.)*
