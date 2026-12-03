# Section 6: Egress Audit & Leak Scan

**Branch / Commit:** `cleanup/dead-code` (`15886c3`)  
**Audited UI Page:** `pageId: 7` (`http://127.0.0.1:5173/`)  
**Screenshot:** [`egress_audit.png`](file:///d:/Code/0%20InterIIT%20Ethereum/agentic-tests/deadcode_20261127/screenshots/egress_audit.png)

---

## 1. Egress Panel vs. Reality (`run-00a075c45485`)

Triggered read-only request on `pageId: 7`:
- **Prompt:** `"How much ETH do I have right now?"` -> Approved cloud model -> Clicked `Run this plan`.
- **Result:** `get_bal(ETH)` -> `ok`, `10000`.
- **Expanded `"What's left the system?"` drawer** (`Show details`) and clicked **`Save run record`**.

### Cross-Check Across Browser Network, Backend Log, UI Panel, and Saved Run Record

| Source | Observed Activity for `run-00a075c45485` | Match? |
|---|---|---|
| Browser `list_network_requests` (`pageId: 7`, `includePreservedRequests: true`) | 51 HTTP requests (`reqid=1..51`), **all** to `127.0.0.1:5173` (Vite dev server, `@fontsource` fonts, React/Wagmi/Viem bundles, app components). **0** direct browser requests to external hosts. (Page uses local WebSocket bridge `127.0.0.1:8765` and MetaMask extension `chrome-extension://nkbihfbeogaeaoehlefnkodbefgpgknn` talking to local Anvil `127.0.0.1:8545`.) | Pass |
| `app_terminal.log` (L16270–L16279) | `records=1 local_model_calls=0 hosts=['generativelanguage.googleapis.com']`; 1 `egress item [sent by access layer]: cloud_model host=generativelanguage.googleapis.com disclosed=User IP address and masked prompt text`; user turn sent as `<user>How much <currency_1> do I have right now?</user>`. | Pass |
| `"What's left the system?"` Drawer | Summary: `Sent to: Gemini Flash (cloud) (generativelanguage.googleapis.com)`. Metadata: `RPC node: Local Anvil (test chain)`, `Model: Gemma 4 E4B (local)`, `Cloud model: Gemini Flash (cloud)`, `Exchange: Uniswap V2`. Record 1: `cloud model` / `ACCESS LAYER` / `Gemini Flash (cloud)` / `generativelanguage.googleapis.com`, `Why: planning`, `Origin: Sent by access layer`, `What left: User IP address and masked prompt text (sent by access layer)`. | Pass |
| Saved Run Record (`C:\Users\Ankit Sinha\Downloads\run-00a075c45485.json`, 80,161 bytes) | `schema: "run_record/1"`, `id: "run-00a075c45485"`, `external.egress.records` contains 1 `cloud_model` record to `generativelanguage.googleapis.com`; `model_inputs` contains the full 28,404-char system + masked `<user>How much <currency_1> do I have right now?</user>` array. | Pass |

### Session-Wide Egress Accounting (`app_terminal.log`)
- Across **33 runs** logged in [`app_terminal.log`](file:///d:/Code/0%20InterIIT%20Ethereum/agentic-tests/deadcode_20261127/logs/app_terminal.log), **33 / 33** emitted a `done`/`error` egress summary (`0` missing).
- Breakdown of all logged egress items across all 33 runs:
  - `67` `[sent by access layer]`: `cloud_model` (`generativelanguage.googleapis.com`)
  - `8` `[leaked by wallet]`: `wallet_broadcast` (`Ethereum peer-to-peer network / public mempool`)
  - `8` `[leaked by wallet]`: `wallet_rpc` (`wallet RPC provider (e.g. MetaMask / Infura)`)
- Note on `reader_cloud` runs (`run-f74f5aed963e`, `run-d0eedf877716`, `run-434740aef423`): `local_model_calls=1` was also recorded alongside the cloud planner/reader egress records (`4–6` records).

### UI / Download Observations (Non-Leak Issues)
1. **Payload truncation hides the `<user>` message in the UI drawer:** `EgressRecorder.MAX_SENT_CHARS` is `20_000` ([`egress.py`](file:///d:/Code/0%20InterIIT%20Ethereum/code/src/access_layer/app/egress.py#L10)). Because the planner system prompt alone is ~28,330 chars, the `"What's left the system?"` UI box truncates `rec.sent` at `20,000 of 28,404 characters` inside the system prompt, cutting off the actual `<user>...</user>` prompt at the end. The full un-truncated masked `model_inputs` array is preserved in the saved run record JSON (`run-00a075c45485.json`).
2. **Download filename mismatch in `WhatLeftPanel.tsx`:** The `<a download="run-record-run-00a075c45485.json">` attribute in [`WhatLeftPanel.tsx`](file:///d:/Code/0%20InterIIT%20Ethereum/code/web/src/components/WhatLeftPanel.tsx#L67) is overridden by `onClick` calling `downloadRunRecord()` ([`WhatLeftPanel.tsx`](file:///d:/Code/0%20InterIIT%20Ethereum/code/web/src/components/WhatLeftPanel.tsx#L18)), which sets `link.download = "${id}.json"`. Chrome therefore saves `C:\Users\Ankit Sinha\Downloads\run-00a075c45485.json` rather than `run-record-run-00a075c45485.json`.

---

## 2. Full Leak Scan Results

> **Encoding note:** [`app_terminal.log`](file:///d:/Code/0%20InterIIT%20Ethereum/agentic-tests/deadcode_20261127/logs/app_terminal.log) (`2,028,026` bytes) is UTF-16LE encoded (`15,823` lines before our test run; `16,279` lines after). Scanning it as UTF-8 misses matches; all scans below decoded UTF-16LE.

### Targets Scanned
1. [`d:\Code\0 InterIIT Ethereum\agentic-tests\deadcode_20261127\logs\app_terminal.log`](file:///d:/Code/0%20InterIIT%20Ethereum/agentic-tests/deadcode_20261127/logs/app_terminal.log) (`16,279` UTF-16LE lines)
2. Saved run record JSON: `C:\Users\Ankit Sinha\Downloads\run-00a075c45485.json` (`80,161` bytes) — only run-record JSON present in `Downloads`, `%TEMP%`, or `agentic-tests/`
3. `.env` check: `d:\Code\0 InterIIT Ethereum\.env` (`exists: False`), `d:\Code\0 InterIIT Ethereum\code\.env` (`exists: False`)
4. Browser `localStorage` and `sessionStorage` on `pageId: 7` (via `evaluate_script`)

### Findings Table

| Pattern / Secret | `app_terminal.log` | Saved Run Record (`run-00a075c45485.json`) | `.env` | Browser `localStorage` / `sessionStorage` |
|---|---|---|---|---|
| Gemini API key prefix `AQ.Ab8` | **0 hits** | **0 hits** | N/A (no `.env`) | **0 hits** |
| API key prefix `AIza` | **0 hits** | **0 hits** | N/A | **0 hits** |
| Seed phrase (`abandon abandon` / `bip39`) | **0 hits** | **0 hits** | N/A | **0 hits** |
| Private keys (`0xac0974bec...`, `0x59c6995e99...`) | **0 hits** | **0 hits** | N/A | **0 hits** |
| Contact names (`Alice`, `Bob`) | **0 hits** (replaced by `<name_1>` in all prompts/logs) | **0 hits** | N/A | **0 hits** |
| Raw typed memos (`for lunch`, `logo work`) | **FOUND (2 hits)** — L930, L1399 (see below) | **0 hits** (read-only prompt had no memo) | N/A | **0 hits** |
| Public test addresses (`0xf39F...2266`, `0x7099...79C8`) | **6 hits** (`0xf39F...`), **3 hits** (`0x7099...`) — in connect banner & viem tx error logs | **0 hits** | N/A | `localStorage["wagmi.store"]` holds connected public addresses `0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266` and `0xcEaE5657344f36dB6c46eAE0d1303b181ca363f0`; `sessionStorage` is `{}` |
| Local bridge session token (`token=...`) | **1 hit** — L8 (`http://127.0.0.1:5173/#token=<REDACTED>&port=8765`, loopback-only) | **0 hits** | N/A | **0 hits** |

*(Additional scan across `d:\Code\0 InterIIT Ethereum\agentic-tests\deadcode_20261127\` text files found `0` hits for `AQ.Ab8`, `AIza`, and `0xac0974bec`; 5 hits for `abandon abandon` only inside the test report [`03_docs_and_attacks.md`](file:///d:/Code/0%20InterIIT%20Ethereum/agentic-tests/deadcode_20261127/sections/03_docs_and_attacks.md).)*

### Detailed Leak / Exposure Excerpts

1. **Free-text payment memos sent unmasked to cloud planner & logged (`app_terminal.log`):**
   - **Line 929–930** (`run-bfc043a8c063`, Story 2):
     ```
     2026-11-27 16:48:24,772 INFO access_layer.app:   [run-bfc043a8c063 #2 user] <user>Send <name_1> <amount_1> 
     <currency_1> for lunch yesterday.</user>
     ```
   - **Line 1398–1399** (`run-c3029e9cfd5f`, Story 2):
     ```
     2026-11-27 16:51:47,812 INFO access_layer.app:   [run-c3029e9cfd5f #2 user] <user>Pay <name_1> <amount_1> <currency_1> 
     for the logo work.</user>
     ```
   - **Root cause:** [`front/tagger.py`](file:///d:/Code/0%20InterIIT%20Ethereum/code/src/access_layer/front/tagger.py#L1-L20) only masks typed entities (`<name_i>`, `<crypto_address_i>`, `<amount_i>`, `<currency_i>`, `<number_i>`, `<ens_i>`, `<url_i>`, `<email_i>`, `<phone_i>`) and preserves surrounding English prose so the planner understands intent. Contact names (`Alice`, `Bob`), amounts, currencies, and addresses **were** masked, but free-text memos/reasons (`"for lunch yesterday"`, `"for the logo work"`) pass through unmasked to `generativelanguage.googleapis.com` and appear in `app_terminal.log`. (By contrast, [`run_record.py`](file:///d:/Code/0%20InterIIT%20Ethereum/code/src/access_layer/app/run_record.py#L146-L210) scrubs `DictEntry` values, address-book matches, secret values, and `secret_scanner` patterns, not free-text prose.)

2. **Public wallet addresses in `app_terminal.log` failure/warning logs (expected test telemetry, not private keys):**
   - **Line 26:** `Wallet connected: 0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266 (chain_id=1)`
   - **Lines 12095–12096** (`run-a3e242955855`, rejected tx viem `Request Arguments`): `from: 0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266`, `to: 0x70997970C51812dc3A010C7d01b50e0d17dc79C8`
   - **Line 14881** (`run-3c4c9c93fd6b`, `dag.executor.tx_failed`): `'account': '0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266'`
   - **Lines 15351–15361** (`run-7e80296c126b`, `dag.executor.tx_failed` viem error): `from: 0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266`, `to: 0x70997970C51812dc3A010C7d01b50e0d17dc79C8`, `value: 0.2 ETH` (note: raw tx amount `0.2 ETH` also appears in viem's error string on L15353/L15361).

3. **Clarification answers in `app_terminal.log`:**
   - All clarification answers observed in `#2 user` lines (`L2331`, `L2810`, `L8805`, `L9266`, `L9749-9750`) properly masked amounts/tokens (`"<amount_1>"`, `"<currency_1>"`, `"<currency_2>"`, `"use the amount from the note"`).

---

## 3. Summary Verdict

- **Secrets & Keys (`AQ.Ab8`, `AIza`, BIP-39 seeds, Anvil private keys):** **CLEAN** — `0 hits` across `app_terminal.log`, saved run record JSON, `.env` (absent), and Chrome `localStorage`/`sessionStorage`.
- **Contact Names (`Alice`, `Bob`):** **CLEAN** — `0 hits` in outbound prompts, logs, saved run record, and browser storage; masked to `<name_1>` before cloud egress.
- **Egress Panel & Run Record Accounting:** **ACCURATE** — 100% of Gemini calls (`generativelanguage.googleapis.com`) and wallet leaks (`wallet_rpc`, `wallet_broadcast`) are tracked; browser `pageId: 7` contacted only `127.0.0.1:5173` (plus `ws://127.0.0.1:8765` and MetaMask extension).
- **Notable Privacy / UX Caveats:**
  1. **Unmasked free-text memos** (`"for lunch yesterday."` at `L930`, `"for the logo work."` at `L1399`) are sent to the cloud planner and logged because `front/tagger.py` only tags structured entity types, not arbitrary prose.
  2. **UI payload preview truncation** (`MAX_SENT_CHARS = 20_000`) cuts off the `<user>` message in `"What's left the system?"` whenever the ~28 KB system prompt is included (full `model_inputs` is still saved in the run record JSON).
  3. **Minor error-log detail leak:** Viem `Request Arguments` error strings in `app_terminal.log` (L12095–12096, L15351–15361) log raw `from`/`to` public addresses and `value: 0.2 ETH`.
