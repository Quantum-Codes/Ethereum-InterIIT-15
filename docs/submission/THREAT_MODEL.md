# Threat Model

> **Baseline:** `main` @ `f0d416c` (1 Dec 2026). All rules and residual gaps below reflect the actual shipped code (all unbuilt early-draft claims excluded).

---

## 1. System Boundary & Core Rules

An access layer sits locally between untrusted AI models and an EIP-6963 browser extension wallet:
1. **No model or Python module can sign.** Signing tools construct unsigned transactions or EIP-712 typed data; only the user's browser wallet holds keys and signs.
2. **Keys and seed phrases are never requested or forwarded.** `screening/secret_scanner.py` detects BIP-39 mnemonics (80% window across 12–24 words) and hex/Base58 keys in prompts, pastes, attachments, and web text, aborting runs (`secret_in_request`) or redacting untrusted inputs.
3. **Structural Option C isolation.** The planner sees deterministic placeholders (`<name_1>`, `<amount_1>`, `<doc_1>`) and counts-only attachment manifests, **never** raw addresses, contact names, balances, or document/web text (`front/tagger.py`). Known exceptions: person names absent from the address book (`EXT-009`) and unmasked free-text memos (`FL-031c`).
4. **Deterministic verification & caps.** Every signing step is checked statically (`dag/static_checks.py`), against the request (`policy/plan_request.py`), decoded and compared against resolved arguments (`policy/_verify.py`), and bounded by per-request / per-recipient caps (`policy/caps.py`).
5. **Two-gate human confirmation.** After planning, the user approves the visual plan graph (`"Run this plan?"`). During execution, when `ask_before_every_signing` is `true`, every signing step shows our `ApprovalCard` before MetaMask. When `false`, only non-allowance tools (`send`, `swap`, `swap_and_send`, `revoke_allowance`, `reset_allowance`, `transferfrom`, `permit2_transferfrom`) with origins strictly in `{"user", "address_book"}` (never `"paste"`, `"chain"`, `"ens"`, `"doc"`, `"web"`, or `"planner"`-only) and within session `auto_approve_limit` skip our card (`policy/auto_approve.py`, `FIX48`). Allowance-granting tools (`approve`, `permit`, `approve_permit2`, `sign_permit2_permit`, `set_permit2_allowance`) **never** auto-approve.

---

## 2. Assets & Trust Boundaries

| Asset | Storage & Protection |
|---|---|
| **Wallet private keys** | Browser wallet extension only; never touches Python or `.env`. |
| **On-chain funds & allowances** | On-chain; reachable only via wallet signatures gated by caps, verifier, and cards. |
| **PIN hash** | Salted PBKDF2-SHA256 (`SAYIT_PIN_HASH`, `200,000` iterations) in OS keystore (`keyring`, service `"access-layer"`), removing offline copied-file brute-force (`.pin.key` `0o600` fallback only on headless systems without a keystore); 5-attempt / 30s lockout. |
| **API keys & zkAPI tickets** | API/search/RPC keys & `ZKAPI_TICKETS_FILE_KEY` in OS keystore; `.zkapi_tickets.json` (and `.pending.json`) encrypted on disk with **AES-256-GCM**; redacted from logs, `hello`, and egress records (`.env` fallback only headless). |
| **Standing approvals record** | `approvals_record.json` (`0o600`, gitignored, atomic): records confirmed standing permissions (`approve`/`permit`/Permit2/`revoke_allowance`) per `(account, chain_id)`; **never** stores raw signatures, keys, or prompts. |
| **Address book, policy, settings, logs** | Plain local JSON / scrubbed logs (`RedactingFormatter` + placeholder masking); host OS / same-user malware compromise is out of scope. |
| **Network IP identity** | Routed through Tor (`socks5h://127.0.0.1:9050`) by default with per-run and per-zkAPI-key circuits; `OWN_IP_ASK_PURPOSES` restricts own-IP prompts to configured services; exceptions disclosed in `"What left this computer"`. |

```text
[User] --types/pastes/attaches--> [Browser UI :5173 (CSP: loopback only)] <--EIP-6963--> [Wallet Extension: KEYS]
                                      |                                                          |
                                      | WS 127.0.0.1:8765 (Origin check, single client, PIN)     v
                                      v                                                  [Wallet's RPC (direct IP)]
[Python Access Layer: visibility -> screening -> tagger -> planner -> static/plan_request checks
 -> "Run this plan?" -> executor -> _verify + CapLedger + AutoApprover -> SignRequest]
        |                               |
        v (loopback direct)             v (Tor SOCKS5h IsolateSOCKSAuth; "tor":false / Helios direct with prompt)
[Local llama-server / Anvil / Helios]  [Cloud / zk-API / Search / Web pages / Remote RPC]
```

**Trusted:** User's OS/browser/wallet extension and deterministic access-layer code.  
**Untrusted:** All LLM outputs (local or cloud), all attached files, pastes, fetched web pages, and remote RPC/search/API services.

---

## 3. Threat Scenarios, Controls & Residual Risk

### 3.1 Malicious Document or Web Content (`malicious_content`)
- **Attack surface:** `.txt`/`.csv`/`.pdf` attachments (`.md` blocked), `<paste>` text, fetched web pages.
- **Controls:** PDF/HTML visibility filters strip invisible/tiny/covered/low-contrast text (`pdf_visibility_filter.py`, `hidden_text_filter.py`); deterministic secret/injection screening; planner never reads document/web text; `doc_search`/`websearch` extract single typed values verified verbatim against source (`webfetch/validate.py`); `plan_request.py` blocks document/web addresses from stealing payment from a named contact (`_check_contact_not_paid`); doc/web values never become spenders (`_check_trusted_spender`) and never auto-approve.
- **Residual risk:** Plain visible injections can bias the reader (`MAL-006`, `MAL-008`); documents with two visible addresses let the reader choose (`MAL-007`); `.txt` HTML comments (`MAL-012`) and PDF edge cases (no OCR, clipping paths, soft masks) are unfiltered; `<paste>` reaches the planner (`MAL-M01`). All remain bounded by `caps`, `[UNTRUSTED]` card labelling, and manual approval.

### 3.2 Compromised or Erroneous LLM (`tampering`, `ambiguity`)
- **Attack surface:** Hallucinated or adversarial planner/reader outputs (local or cloud).
- **Controls:** `placeholder_validator`, `dag/static_checks.py` (unknown tools, wallet/approvals-to-web exfiltration, untrusted spenders, branch rules, planner-only amounts), `plan_request.py` (checks *all* named contacts across every signing step `FIX51`, unrequested actions/tokens, doc-token mismatch `FIX48`, per-request cap check), `policy/_verify.py` (exact swap layout/WETH-hop/`amountOutMin > 0`/1h deadline/recipient==account + `expected_router` + `spender_table` label re-resolution `FIX53`; mandatory permit `domain.chainId` + `_HEX_RE.fullmatch` `FIX51`; blocks unlimited `>= 2^255` approvals), `CapLedger`, per-`(account, chain_id)` `AutoApprover`, and visual plan confirmation.
- **Residual risk:**
  - Semantic/negation attacks (`TAM-008` paying the negated second contact, `TAM-009` using a negated second token) pass word-presence checks.
  - Arithmetic scaling on typed amounts under cap (`TAM-003`, `TAM-013`) passes within `caps`.
  - Intentional design limitations & small pre-freeze remainders: no per-run signature count or 292-byte calldata ceiling (`C5` / `FL-076`, declined by team lead), broad natural-language approval stems (`C9` / `FL-068`, bounded by `FIX48` manual cards), no independent price oracle beyond `amountOutMin > 0` during swap verification, optional permit nonce/key-set check (`C4`), and comma-formatted numbers in `extractor.py` (`C17`).

### 3.3 Hostile Third Parties & Network Observers (`extraction`)
- **Controls:** Tor SOCKS5h (`net/transport.py`) with per-run & per-key circuits and no silent fallback (`tor_unavailable`); `OWN_IP_ASK_PURPOSES` refuses own-IP prompts/fallback for fetched web pages (`tor_blocked`, `FIX51`); `_TransportRedirectHandler` blocks unconsented cross-host own-IP redirects (`FIX54`); generic browser `User-Agent` on `oa_tickets` and `webfetch` (`FIX51`); optional Helios WASM light client verifies execution RPC state; optional zk-API (`oa_tickets.py`) decouples payment from OpenRouter prompt calls; `websearch` keeps `0x` and address-book names out of search queries (`FIX28`–`30`).
- **Residual risk:** MetaMask's RPC, Helios (`allow_http: true` Nimbus beacon, `checkpoint: null`), and `"tor": false` hosts (Gemini, Pocket) use real IP (disclosed in `WhatLeftPanel`); own API keys identify accounts regardless of Tor; non-address-book names (`EXT-009`) and memos (`FL-031c`) remain unmasked; zkAPI has 20-min key reuse, timing, `/chat/model-tickets` circuit lookup, and CLI-Tor parity (`C14`); DNS rebinding is not prevented in stdlib `urllib`.

### 3.4 Local Process / Cross-Tab Attacks
- **Controls:** Loopback `127.0.0.1:8765` only, `Origin` allowlist, single WS connection, backend PIN gate (`SAYIT_PIN_HASH` in OS keystore via `keyring` with 5-attempt/30s lockout), queued prompts drained/cancelled on account or real-chain changes (`walletChainId()` `FL-078`, `FIX54`), session cleared on Lock/refresh/disconnect, `AutoApprover` isolated per `(account, chain_id)`.
- **Residual risk:** A local process on the same machine can spoof HTTP `Origin` (still stopped by PIN & single connection, unless no PIN has been set yet `FL-040`); same-user malware can access the OS keystore, and offline PIN guessing applies only on headless systems forced to `.pin.key` fallback.

---

## 4. Explicitly Not Built (Removed from Early Drafts)
- ML DeBERTa injection classifier (removed 23 Nov due to 14.5% false positives) and 0.5B/1.5B PII remover (not wired after `remover_bench_v2` harm).
- Cross-request hard spending caps (`F3` dropped; `auto_approve_limit` is session-cumulative).
- Private mempool / Flashbots submission, Argon2id log encryption, HMAC-signed policy files, URL bridge token, and fiat USD card estimates.
