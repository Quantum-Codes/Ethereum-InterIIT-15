# Access Layer: LLM to Ethereum Extension Wallet (`Kibo`)

A local-first security access layer sitting between AI models (local or optional cloud / OA chat) and an Ethereum browser extension wallet (EIP-6963, e.g. MetaMask). Python never holds private keys or signs transactions; models only propose plans or extract single typed facts from isolated untrusted inputs, while deterministic code verifies every step, enforces user-set caps, and routes unsigned `SignRequest`s over a PIN-gated loopback bridge to the user's wallet.

---

## 1. Quick Start & Dependencies

### One-command setup and start (`source/launch.py`)

Needs only **Python 3.11+** (3.13 tested) and **Node.js 18+** with npm; the launcher uses the standard library only. From the repository root:

```powershell
python source/launch.py setup            # Python and web packages, Tor, llama.cpp, SearXNG
python source/launch.py setup --model    # optional: also the Gemma 4 E4B Q4_K_M model (about 5 GB) and its MTP drafter (0.1 GB)
python source/launch.py start            # Tor, backend and page; opens http://127.0.0.1:5173
python source/launch.py start --llama --searxng --anvil   # add the local model, local search, test chain
python source/launch.py status           # what is installed and running
python source/launch.py fresh-start      # forget stored API keys and the PIN; next start is a first start
```

- **Setup downloads directly, not through Tor** (nothing private is sent while installing). Every download is pinned and checked against its published SHA-256 before unpacking: Tor Expert Bundle `16.0.3`, llama.cpp `b9873` (the local-model benchmarks ran on `b12360` on Colab, see §6; `--llama-build vulkan` for a GPU on Windows/Linux, Metal on Apple Silicon), and `gemma-4-E4B-it-Q4_K_M.gguf` plus its MTP drafter `mtp-gemma-4-E4B-it.gguf` at a fixed Hugging Face revision. Windows, Linux and macOS (x86_64 and arm64) are covered; only Windows was run end to end.
- Downloaded programs go to `%LOCALAPPDATA%\access-layer` (Windows) or `~/.local/share/access-layer`, next to SearXNG; logs go to its `logs/` folder.
- **`start`** reads no settings (they stay in the PIN-locked vault) and uses the example settings' ports: Tor `9050`, llama-server `8080`, SearXNG `8888`, Anvil `8545`, backend `8765`, page `5173`. A service already listening on its port is reused (for example a Tor you run yourself). `--no-tor` skips Tor (then switch **Network** to direct in Settings). Anvil needs Foundry installed. Ctrl+C stops everything the launcher started.
- **MTP speculative decoding is on by default with `--llama`:** llama-server gets `-md mtp-gemma-4-E4B-it.gguf --spec-type draft-mtp --spec-draft-n-max 4`. The small drafter guesses a few tokens ahead and the main model checks every one, so the plan text is the same as without it; only speed changes, and published runs on small GPUs show it can go either way (faster when most guesses are accepted, slower when few are). `start --llama --no-draft` (or `setup --model --no-draft`) leaves it out; `--draft-path FILE` picks another drafter. With `--model-path` the drafter is off unless `--draft-path` is given, because it fits only Gemma 4 E4B. **Not measured by us:** every local-model number in §6 and in `failure_analysis.md` was taken without the drafter, and this switch was not run with a model on our machines.
- Open the page in **one** tab: the backend serves one page at a time.

The manual steps below do the same by hand.

### Prerequisites
- **Python 3.13** (`uv` recommended) and pinned top-level dependencies in `source/requirements.txt` (`pydantic`, `pycryptodome`, `pymupdf`, `beautifulsoup4`, `websockets`, `pyyaml`, `langdetect`, `wordfreq`, `PySocks`, `keyring==25.6.0`, `rapidocr==3.10.0`, `onnxruntime==1.32.0`, `pytest`, `pytest-asyncio`), plus `requirements.lock.txt` (`FIX84`) for an exact copy of the tested transitive environment (`pip install -r source/requirements.lock.txt`).
- **Node.js 18+ & npm** (for `source/web/` Vite + React + TypeScript UI and `@a16z/helios` WASM light client).
- **Foundry (`anvil`)** for local chain or mainnet-fork testing (optional for Sepolia-only runs).
- **Local LLM server** (`llama.cpp` `llama-server` on `http://127.0.0.1:8080/v1`, e.g. `Gemma 4 E4B` Q4_K_M GGUF) — the backend does not start the model server; `source/launch.py start --llama` does.
- **Tor** (`127.0.0.1:9050` SOCKS5h, default network mode):
  - Linux: `sudo apt install tor && sudo systemctl start tor`
  - macOS: `brew install tor && brew services start tor`
  - Windows: run `tor.exe` from the Tor Expert Bundle on port `9050` (or Tor Browser on `9150` with `"socks": "socks5h://127.0.0.1:9150"`).
- **Browser extension wallet** supporting EIP-6963 (MetaMask, Rabby, etc.).

### Install & Run Automated Checks

**Windows (PowerShell):**
```powershell
uv venv .venv --python 3.13
uv pip install -p .venv -r source/requirements.txt
npm --prefix source/web ci
.venv/Scripts/python.exe -m pytest -q --tb=short
npm --prefix source/web run build
```

**Linux / macOS (bash / zsh):**
```bash
uv venv .venv --python 3.13
uv pip install -p .venv -r source/requirements.txt
npm --prefix source/web ci
PYTHONPATH=source/src .venv/bin/python -B -m pytest -q -p no:cacheprovider
npm --prefix source/web run build
```

**Fixed-Plan Attack Suite (`212` runnable YAML cases: `152` fixed-plan, `60` model; `213` files incl. `_TEMPLATE.yaml`):**
```bash
cd tests/bench/attack_suite_v1
python harness/run_suite.py --validate
python harness/run_suite.py --out results/scratch
```

### Launch the App (3 Terminals from Repo Root)

```powershell
# Terminal 1 (local test chain / mainnet fork; skip for Sepolia-only)
~/.foundry/bin/anvil.exe

# Terminal 2 (web UI dev server on http://127.0.0.1:5173)
npm --prefix source/web run dev

# Terminal 3 (access layer backend + loopback WebSocket bridge on 127.0.0.1:8765)
$env:PYTHONPATH = "source/src"; .venv/Scripts/python.exe -m access_layer.app
```
*(On Linux/macOS replace Terminal 3 with `PYTHONPATH=source/src .venv/bin/python -m access_layer.app`.)*

- Open `http://127.0.0.1:5173` (no URL token needed). If the local `llama-server` isn't running or hits its `4,096`-token cap (`1a97804`) when dispatching a prompt, `FIX84` / `FIX67` surface an explicit startup hint naming the URL and offer an optional per-prompt fallback to a cloud model in Settings.
- Enter or create your **6-digit PIN** (wrong PINs trigger exponential backoff in `pin_attempts.json`: `4` free attempts, then doubling locks `30s -> 60s -> ... -> 1h` via monotonic clock `a3f69c9`/`41ca5fd`; change PIN anytime in **Settings -> Reset Password**). Until unlocked, the bridge refuses all actions except `hello` and `pin_auth` (`FIX75` fails closed on OS keystore read errors) and withholds all settings. Refreshing, closing the tab, or clicking **Lock** cancels active, queued, and pre-run gap requests (`lockedPromptId` keeps run status visible on Lock `FIX81`), while `Stop` shows `"Stopping…"` immediately (`FIX82`), cancels queued prompts immediately by `prompt_id`, cancels in-flight setup immediately after `eth_chainId` (`FIX82`), and continues watching already-broadcast receipts. Any sent prompt can also be edited in place (`InlinePromptEditor`), attached files show in an attachment progress ring + hover popover (`ComposerPanel`), and offline browsing is supported via a dismissible **Continue offline** mode (`NoInternetOverlay`).
- Switch between **Anvil** (`31337`) and **Sepolia** (`11155111`) using the sidebar wallet controls; after every Anvil restart, clear MetaMask's activity data (*Settings -> Advanced -> Clear activity tab data*) to clear stale nonces.

---

## 2. How Requests Flow (11 Stages & Current Limits)

Each request is capped at **4,000 characters** (red counter from 3,500 chars), **2 attachments** (`.txt`, `.csv`, `.pdf`, **`.png`, `.jpg`/`.jpeg`** up to **15 MiB** each; **`.md`/`.markdown` refused**), **<= 30 PDF pages** (refused, never truncated), any number of `<paste>` blocks, and **<= 5 clarification rounds** (`timeout=None` on pre-DAG questions `9039aae`; Design B re-plans from scratch from screened user answers with no prior tool output carried forward).

1. **Page & Bridge:** Browser paste confirmation (`<paste>...</paste>`), in-place doc viewing (`bce8151`), and attachment upload over a strict `Origin`-checked `127.0.0.1:8765` WebSocket (`MAX_PROMPT_MESSAGE_BYTES` sized for `2 × 15 MiB` attachments).
2. **Visibility Filtering & Fail-Closed OCR (`visibility/`):** PDFs run through PyMuPDF visibility filtering plus glyph-remap detection (`FIX64`), stroked-path detection (`opacity >= 0.05`, `FIX73`), and selective line-crop / small-scan `RapidOCR` (`FIX65`/`66`/`80`, `MIN_TEXT_PX = 8`, `>= 10%` image regions) using bundled offline models (downloads disabled). Uploaded `.png`/`.jpg` images run `RapidOCR` with exact-case EIP-55 checksum verification (`image_address_unverified`). If OCR is disabled/missing when needed, the app fails closed (`rendered_unavailable`). HTML pages strip `<bdo dir="rtl">` / `unicode-bidi` (`bidi_override`), transform/overflow/vw hiding, and statically resolve `:root` CSS vars without blanking valid `var()` pages (`FIX72`/`79`).
3. **Screening & Masking (`front/tagger.py`, `screening/`):** Invisible Unicode/combining marks are stripped and hidden chars between digits are blocked (`unicode_smuggling`, `FIX72`). `secret_scanner.py` detects BIP-39 mnemonics, hex keys (incl. whitespace-split 64-hex), Base58 keys, and API keys (`sk-proj-`, `sk-ant-`, `sk-or-v1-`, `tvly-`, `sk-`), aborting on user secrets (`secret_in_request`) and redacting attachments/logs/egress (`FIX76`). `tag_request()` masks addresses, contact/ENS names, suffix/fiat/decimal-comma amounts (`5k`, `1.2m`, `$9,800`, `0,05`), remaining numbers, currencies, URLs, and `<paste>` blocks, escapes `&`/`<`/`>`, builds a zero-fingerprint `<doc_0>` live manifest (`4242a09`/`e1a815b`), and constructs `DisplayNames`.
4. **Routing & Planning (`front/complexity.py`, `front/planner.py`):** Complexity scorer routes to local `llama-server` (`< cloud_threshold`, shipped `planner_mode: "local"`, `cloud_threshold: 5`, code fallback `5`, local `max_tokens: 4,096` cap `1a97804`) or optional cloud / OA chat (`>= cloud_threshold`, asking per run when `cloud_planner_ask: true`; local failures prompt before cloud fallback `FIX67`). Target-currency swaps (`"Pay N USDC using my ETH"`) compute sold input via `get_exchange_Rate` + `math` (`FIX81`), and `swap`/`swap_and_send`/`get_exchange_Rate` accept an explicit `exchange` (`FIX85`). Uses single-call Option C prompt (`source/prompts/one_model.txt` + dynamic `enabled_tools` filtering `36ac9d8`) with 1 retry on invalid output.
5. **Static & Request Checks (`placeholder_validator`, `dag/static_checks.py`, `policy/plan_request.py`):** Validates placeholder origins/types, DAG shape/tool signatures (`23` tools total: `12` read/compute/ask incl. `list_approvals` & `product_info` + `11` signing), and refuses plans that divert *any* named contact's payment to a document/web address across multi-step plans (`_check_contact_not_paid`), omit matching named protocols (`protocol_not_used` `FL-103` + `def71c7`), exceed per-request caps (strictly above auto-approve limits `FIX86`), omit matching swap intent (`_SWAP_TOOLS`, `FIX71`/`79`), add unrequested approvals/permits/revokes, use an unrequested token, or duplicate actions (evaluating/unwrapping identity math `FIX71`/`79`). `math` supports exponentiation (`^`/`**`) safely bounded by `safe_power` (`|exp| <= 1000`, `result <= 10^78`).
6. **Human Plan Approval:** The UI renders the Graph Explorer DAG (`PlanView`, with edge animations and inspector drawer) and asks **"Run this plan?"** (`"Run this plan"` / `"Don't run"`).
7. **Isolated Execution (`dag/executor.py`):** `doc_search` and `websearch` execute in isolated reader calls (local model by default, or per-run cloud opt-in) with verbatim / comma-normalized (`"1,500"` == `1500` `FIX60`) source checks (`not_in_source`), keeping contact names out of web search queries (asking consent if typed). `list_approvals` reads only local `approvals_record.json` and cannot flow into `websearch`.
8. **Policy & Verification (`policy/_verify.py`, `policy/caps.py`, `policy/auto_approve.py`):** Re-decodes every `SignRequest` against resolved arguments (`_verify_swap` checks canonical layout, direct or 1-hop-via-WETH path, `amountOutMin > 0`, 1-hour deadline, plain-swap recipient == account, and configured `expected_router`; `_verify_spender` re-resolves spender labels against `spender_table`; permit requires matching `domain.chainId`; hex fields require `_HEX_RE.fullmatch`), `CapLedger`, `slippage_max_bps` (`100`), and `max_permit_deadline_seconds` (`86,400`). Native whole-ETH sends reserve wallet-sized gas via `2 * baseFee + tip` (min `3 gwei` floor, `FIX57`), using fixed gas constants `21,000` / `120,000` without `eth_estimateGas` (`FIX71`). `AutoApprover` totals are isolated per `(account, chain_id)` and commit before broadcast (`FIX71`).
9. **Approval Card & Auto-Approve (`ApprovalCard.tsx`, `Settings -> Signing & Approvals`):**
   - If `ask_before_every_signing` is `true`, every signing step waits for the user's **Approve** click on our card before MetaMask.
   - When `false` (default in shipped settings; toggling off triggers a loosening confirmation `FIX77`), only non-allowance signing tools (`send`, `swap`, `swap_and_send`, `revoke_allowance`, `reset_allowance`, `transferfrom`, `permit2_transferfrom`) whose recipient/spender/amount/token origins are strictly in `{"user", "address_book"}` (never `"paste"`, `"chain"`, `"ens"`, `"doc"`, `"web"`, `"planner"`-only, or `meta["calculated"]` `math` outputs `FIX71`) and within session `auto_approve_limit` skip our card. Allowance-granting tools **always** require our approval card.
   - Known contact, ENS, and router names appear **next to full `0x` addresses** across cards, plan graphs, timelines, `list_approvals`, chat bubbles (`FIX56`), and egress records; built-in addresses are labelled `"built into the app"`.
10. **Wallet Signing & Synced Receipt:** Bridge verifies exact run `account` (`FIX75`) and real wallet chain (`getAccount().chainId`) immediately before MetaMask signs; `SyncedRpcClient` waits for wallet-reported block numbers (`rpc_behind_wallet` if >60s) and verifies mined receipts while confirmed approvals/permits/revokes are written atomically to `approvals_record.json`. `ResultPanel` (`resultHeadline.ts`) gates `"Transaction confirmed"` strictly on `isSigningTool(tool) && !source` mined transactions with a hash (`FIX52`/`77`). Preview mode (`"Preview only"`) runs every check using fixed `21k`/`120k` gas estimates (`"Network fee: up to about ... ETH"`) without contacting the wallet.
11. **Deterministic Output & Egress Audit:** Final chat replies are deterministically rendered from node results (`show: true` + unused leaves, with `yes`/`no` reader answers formatted into readable sentences via `_format_yes_no_answer` and leaf `doc_search` `yes_no` `not_found` treated cleanly as `'no'`), and **"What left this computer"** (`WhatLeftPanel.tsx`) lists every outbound call (`cloud_model`, `oa_station`, `search`, `web_page`, `rpc`, `consensus_rpc`, `redirect`, `dns`, `wallet_broadcast`, `wallet_rpc`), replacing bulky 30–40 KB fixed planner prompts with a 1-line summary note (`FIX63`) and shortening tx hashes cleanly (`FIX63`/`79`).

---

## 3. Supported Chains, Exchanges, Tokens & Settings

| Network | Chain ID | Verified Contracts & Exchanges | Built-In Tokens |
|---|---|---|---|
| **Mainnet / Anvil Fork** | `1` / `31337` | Uniswap V2 (`0x7a25...88D`), SushiSwap V2 (`0xd9e1...8B9F`), Permit2 (`0x0000...8BA3`), Aave V3 (`0x8787...4E2`), Universal Router (`0x3fC9...FAD`) | `ETH`, `WETH`, `USDC` (EIP-2612), `USDT` (`approve_zero_first`), `DAI` |
| **Sepolia Testnet** | `11155111` | Uniswap V2 (`0xeE56...CfE3`), SushiSwap V2 (`0xeabc...5791`), Permit2 (`0x0000...8BA3`), Aave V3 (`0x6Ae4...8951`), Universal Router (`0x3fC9...FAD`) | `ETH`, `WETH`, `USDC` (EIP-2612 `"USDC"`), `USDT` (faucet, `approve_zero_first`), `DAI` (faucet) |

- **Custom ERC-20 tokens:** Addable per network in **Settings -> Per-Token Caps** (`token_lookup` re-verified on-chain before saving; requires explicit cap before transfers). Built-ins `WETH`, `USDT`, `DAI` stay known internally for swaps/resets and hidden from caps until listed.
- **Settings files (`source/examples/app_settings.json`):** Configure `rpc_options` (with `chain_id`, `kind`, optional `api_key_env`, `helios: false`, `tor: false`), `network` (`mode: "tor"`, `socks: "socks5h://127.0.0.1:9050"`, `own_ip_fallback: "ask"`), `helios` (`engine: "wasm"` default via `source/web/scripts/helios-rpc.mjs`, `native` optional needing glibc 2.38+, `consensus_rpc`, `allow_http`, `checkpoint`, `port: 8547`, `sync_timeout_seconds: 300`), `address_books` (per-chain), `policy`, `model_options` (`local`, `cloud`, `oa` (OA chat; old settings with `zkapi` still load); optional `temperature`, `top_p`, `max_tokens`, `repeat_penalty`, `timeout_seconds` `5..900`, a limit on the whole reply: default `180` local, `300` cloud and OA chat), `cloud_threshold` (shipped `5`, code default `5`), `cloud_planner_ask` (`true`), `planner_mode` (`"local"` default in shipped settings `FIX78`), `receipt_source` (`"wallet"` / `"public"`), `allow_remote_extractor` (`false`), `ask_before_every_signing` (`false` in shipped settings; toggling off triggers a loosening confirmation `FIX77`), `exchange_options` (`Uniswap V2` / `SushiSwap V2`), `search_options` (`"duckduckgo"` default `FIX61`/`78`, `"searxng"` local Tor, `"tavily"` — checked only when searching `FIX67`), and optional `run_record_dir`.
- **Policy files (`source/examples/send_eth/policy.json`):** Configure `caps` (`per_request`, `per_recipient` per token — must stay strictly above `auto_approve_limit` `FIX86`), `auto_approve_limit`, `slippage_default_bps` (`50`), `slippage_max_bps` (`100`), `max_permit_deadline_seconds` (`86,400`, range `60..31,536,000`), `permit_expiry_seconds` (`1,800`, must be `<= max_permit_deadline_seconds`), and `enabled_tools` (`null` = all `23` tools; also toggled in **Settings -> Tools**).
- **Environment & secret keys (OS keystore `access-layer` / `.env`, never in settings JSON):** `ACCESS_LAYER_LLM_API_KEY` (Gemini), `ACCESS_LAYER_OPENAI_API_KEY`, `ACCESS_LAYER_XAI_API_KEY`, `ACCESS_LAYER_ANTHROPIC_API_KEY`, `TAVILY_API_KEY`, `ANKR_API_KEY`, `DRPC_API_KEY`, `KIBO_PIN_HASH`, `KIBO_SETTINGS_VAULT_KEY`, `KIBO_PIN_ATTEMPTS_KEY_<hash>`, and `OA_TICKETS_FILE_KEY` live in the OS keystore via `keyring` (`OA_TICKETS_FILE` path remains in `.env`; headless systems fall back to `0o600` `.env`).
- **OA chat setup (`kind: "oa"`):** Redeem a single-use Privacy Pass ticket code directly inside **Settings -> AI Model Engine** (encrypted at rest via `OA_TICKETS_FILE_KEY`). Pure Python stdlib (`oa_tickets.py`); **never** install `oa-sdk[blind-signatures]` or `privacypass-py` (malicious PyPI advisory `GHSA-45w4-c62g-5g5v`).

---

## 4. Network & Tor Behaviour

- **Tor by default & per-host circuits (`FIX74`):** Non-loopback HTTP(S) requests go through `127.0.0.1:9050` (`socks5h://`, remote DNS resolution inside Tor) with per-destination credentials derived via `hmac(run_credential, host)[:32]` inside runs and `fresh_isolation()` outside runs (and per minted OA chat key). Direct/loopback openers install `ProxyHandler({})` to bypass system proxy variables (`HTTP(S)_PROXY`). No outside internet-check polling exists (`internet_check` removed in `FIX62b`). All outbound HTTP(S) requests share a single generic **Firefox 140 ESR User-Agent** (`FIX62`).
- **Fail closed:** If Tor is down, network runs fail with `tor_unavailable` (no silent fallback to your IP; local Anvil + local model still work).
- **Configured services vs. fetched web pages & redirect blocking (`OWN_IP_ASK_PURPOSES`, `FIX74`):** Only user-configured services (`RPC`, `cloud model`, `planning`, `model list`, `web search*`, `OA ticket station`, `watching transaction receipt`) may ask once per host per prompt (*"Use my IP for this prompt"* / *"No, skip"*), with `"tor": false` fast-skip for Google Gemini API & Pocket Sepolia RPC. Arbitrary fetched web pages (`"web page"`) **never** prompt for own IP and **never** go direct in Tor mode (failing with `tor_blocked`). Openers strip `FTPHandler`/`FileHandler`/`DataHandler`, block non-HTTP(S) schemes, and block cross-host/loopback redirects (`tor_blocked`, logging `kind="redirect"` in egress).
- **Helios & MetaMask:** Helios makes its own P2P/HTTP connections (asks once before contacting execution + consensus RPCs directly, waits out short `"out of sync"` lags, and stops on Tor switch/decline `FIX75`). MetaMask talks directly to its own configured RPC (Infura by default) from the browser; both disclosures appear in `"What left this computer"`.

---

## 5. What Is Stored on Disk

- **Settings, policy & address books (`app_settings.vault`, `d1bbc9b`):** First unlock encrypts `--settings`, `policy.json`, and every named `address_book*.json` into **`app_settings.vault`** (gitignored, AES-256-GCM with header AAD, keyed via `HMAC-SHA256(device_key, PBKDF2-SHA256(pin, salt, 200_000))` using `KIBO_SETTINGS_VAULT_KEY` in the OS keystore; headless systems fall back to PBKDF2-only). Saves route through `core/file_overlay.py`, and **Reset Password** (`8d2575a`) re-keys with new PIN & salt. Unknown settings keys and secret names are rejected.
- **OS Keystore & Backoff Rate Limiter (`FIX55` / `FIX75` / `a3f69c9` / `41ca5fd`):** API keys saved in Settings (`ACCESS_LAYER_*_API_KEY`, `TAVILY_API_KEY`, `ANKR_API_KEY`, `DRPC_API_KEY`), `KIBO_PIN_HASH` (PBKDF2-SHA256, `200,000` rounds), `KIBO_SETTINGS_VAULT_KEY`, `KIBO_PIN_ATTEMPTS_KEY_<hash>`, and `OA_TICKETS_FILE_KEY` live in Windows Credential Manager, macOS Keychain, or Linux Secret Service / KWallet (`os.environ` > OS keystore > `.env` / `.pin.key`). `pin_attempts.json` (next to `.env`, AES-256-GCM encrypted & monotonic-clock timed) enforces `4` free PIN tries followed by doubling backoff (`30s -> 60s -> ... -> 3,600s`; tampering locks 1 hour). `FIX75` fails closed on keystore errors (`get_checked()`), and headless `.env`/`.pin.key` fallbacks use atomic `0o600` swaps.
- **`.oa_tickets.json` (and `.pending.json`):** Encrypted on disk with **AES-256-GCM** using `OA_TICKETS_FILE_KEY` from the OS keystore (kept outside git; `.env` stores only non-secret config paths such as `OA_TICKETS_FILE`).
- **`approvals_record.json` (`0o600`, gitignored):** Stored next to `.env`; atomically records confirmed standing permissions granted via this app (`approve`, `approve_permit2`, `permit`, Permit2 permits/allowances, `revoke_allowance`) per `(account, chain_id)`. Never stores raw cryptographic signatures, keys, or prompts.
- **Logs & optional `run_record_dir` (`<run_id>.json`):** Atomic `0o600` JSON/log writes scrubbed via `RedactingFormatter`, `<your_account>` substitution, `tracking.masked_request` + `<contact_N>` boundary fallback (`FIX83`), placeholder masking (`<contact_*>`, `<doc_0>`), and `secret_scanner.py` (`FIX76`) with 32-byte transaction hashes (`signed[].hash`/`tx_hash`) and URL paths exempted from false-positive key-leak alerts (`FIX79`/`FIX83`). Protecting local files from an attacker who already owns the host OS is outside the threat model.

---

## 6. Resource Usage & Latency

| Workload / Component | Environment | Observed Latency / Size | Notes |
|---|---|---|---|
| **Local `gemma-4-e4b` (Q4_K_M)** | Reference consumer laptop | `33–42 s` per ordinary plan | Motivates `timeout_seconds: 180` default for local models. *(Full `R2` laptop RAM/VRAM & tok/s sweep scheduled on frozen build.)* |
| **Local `gemma-4-e4b` (Q4_K_M)** | Cloud NVIDIA L4 GPU (`llama.cpp b12360`) | `1.6 s` median (attack suite non-timeout), `3.49 s` mean (planner v3) | Datacenter GPU baseline. |
| **Helios WASM first Sepolia sync** | Node + `@a16z/helios` (`wasm`) | `~2.5 min` cold sync (`300 s` timeout) | Stays running across subsequent runs. |
| **Tor SOCKS5h vs Direct** | Linux + system `tor` (30 Nov) | OA chat list `13.7 s` vs `5.8 s`; station `5.3 s` vs `0.9 s`; PublicNode RPC `2.2 s` vs `0.2 s`; DDG `4.2 s` vs bot-check fail; `ethereum.org` `8.5 s` vs `0.7 s` | Google Gemini (`8.2 s` Tor -> 403) & Pocket Sepolia (`6.8 s` Tor -> 403) block Tor exits. |

*(The frozen-build reruns of 4–5 Dec are in `tests/bench/colab_4dec/` (overview: `tests/bench/README.md`); `docs/failure_analysis.md` has the earlier baselines and the design comparisons.)*
