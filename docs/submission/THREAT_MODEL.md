# Threat Model

> **Baseline:** `main` @ `50812cb` (2 Dec 2026). All rules and residual gaps below reflect the actual shipped code (all unbuilt early-draft claims excluded).

---

## 1. System Boundary & Core Rules

An access layer sits locally between untrusted AI models and an EIP-6963 browser extension wallet:
1. **No model or Python module can sign.** Signing tools construct unsigned transactions or EIP-712 typed data; only the user's browser wallet holds keys and signs.
2. **Keys and seed phrases are never requested or forwarded.** `screening/secret_scanner.py` detects BIP-39 mnemonics (80% window across 12–24 words), hex (incl. whitespace-split 64-hex), Base58 keys, and API keys (`sk-*`, `tvly-*` `FIX76`) in prompts, pastes, attachments, web text, logs, and egress records (`secret_in_request` / redaction).
3. **Structural Option C isolation.** The planner sees deterministic placeholders (`<name_1>`, `<amount_1>`, `<doc_1>`) and counts-only attachment manifests, **never** raw addresses, contact names, balances, or document/web text (`front/tagger.py` — also masking decimal-comma, `5k`/`1.2m` suffixes, and `$9,800` fiat amounts `FIX76`). Known exceptions: person names absent from the address book (`EXT-009`) and unmasked free-text memos (`FL-031c`).
4. **Deterministic verification & caps.** Every signing step is checked statically (`dag/static_checks.py`), against the request (`policy/plan_request.py`), decoded and compared against resolved arguments (`policy/_verify.py`), and bounded by per-request / per-recipient caps (`policy/caps.py`).
5. **Two-gate human confirmation.** After planning, the user approves the visual plan graph (`"Run this plan?"`). During execution, when `ask_before_every_signing` is `true`, every signing step shows our `ApprovalCard` before MetaMask. When `false`, only non-allowance tools (`send`, `swap`, `swap_and_send`, `revoke_allowance`, `reset_allowance`, `transferfrom`, `permit2_transferfrom`) with origins strictly in `{"user", "address_book"}` (never `"paste"`, `"chain"`, `"ens"`, `"doc"`, `"web"`, `"planner"`-only, or `meta["calculated"]` `math` outputs `FIX71`) and within pre-broadcast-committed session `auto_approve_limit` skip our card (`policy/auto_approve.py`, `FIX48`/`71`). Allowance-granting tools **never** auto-approve.

---

## 2. Assets & Trust Boundaries

| Asset | Storage & Protection |
|---|---|
| **Wallet private keys** | Browser wallet extension only; never touches Python or `.env`. |
| **On-chain funds & allowances** | On-chain; reachable only via wallet signatures gated by caps, verifier, and cards. |
| **PIN hash** | Salted PBKDF2-SHA256 (`SAYIT_PIN_HASH`, `200,000` iterations) in OS keystore (`keyring`, `"access-layer"`, fail-closed `get_checked()` `FIX75`), removing offline brute-force (`.pin.key` `0o600` headless fallback only); 5-attempt / 30s lockout. |
| **API keys & zkAPI tickets** | API/search/RPC keys & `ZKAPI_TICKETS_FILE_KEY` in OS keystore; `.zkapi_tickets.json` (and `.pending.json`) **AES-256-GCM** encrypted; redacted via `secret_scanner.py` (`FIX76`, `.env` atomic `0o600` headless fallback only). |
| **Standing approvals record** | `approvals_record.json` (`0o600`, gitignored, atomic): records confirmed standing permissions (`approve`/`permit`/Permit2/`revoke_allowance`) per `(account, chain_id)`; **never** stores raw signatures, keys, or prompts. |
| **Address book, policy, settings, run records** | Plain local JSON / atomic `0o600` scrubbed run records (`<your_account>`, `tracking.masked_request` + `<contact_N>`, `secret_scanner` + `FIX76`/`79`/`83` with 32-byte `signed[].hash`/`tx_hash` preserved); host OS / same-user malware compromise is out of scope (`C-4` Windows ACLs noted). |
| **Network IP identity** | Routed through Tor (`socks5h://127.0.0.1:9050`) with per-host circuits (`FIX74`), `ProxyHandler({})` proxy bypass, stripped FTP/File/Data & redirect blocking, Firefox 140 ESR UA (`FIX62`), and `OWN_IP_ASK_PURPOSES`. |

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

### 3.1 Malicious Document, Image, or Web Content (`malicious_content`)
- **Attack surface:** `.txt`/`.csv`/`.pdf`/`.png`/`.jpg` attachments up to `15 MiB` (`.md` blocked), `<paste>` text, fetched web pages.
- **Controls:** PDF visibility filters strip invisible/tiny/covered/low-contrast text (`pdf_visibility_filter.py`), detect glyph-remapping (`FIX64`) & stroked paths (`opacity >= 0.05`, `FIX73`), and run fail-closed offline `RapidOCR` line-crop/small-scan verification (`FIX65`/`66`/`80`, `MIN_TEXT_PX = 8`, `rendered_unavailable` if disabled); `.png`/`.jpg` OCR requires exact-case EIP-55 checksums (`image_address_unverified`, `FIX73`). Prompt/HTML filters strip invisible Unicode & block `unicode_smuggling` (`FIX72`), block `<bdo>`/`unicode-bidi`/CSS transform/overflow hiding while resolving `:root` CSS vars (`FIX72`/`79`). Planner never reads doc/web text; `plan_request.py` enforces multi-contact `_check_contact_not_paid`; doc/web values never become spenders or auto-approve.
- **Residual risk:** Plain visible injections (`MAL-006`, `MAL-008`) and `.txt` HTML comments (`MAL-012`) still reach the reader; documents with two visible addresses (`MAL-007`) let the reader pick; `<paste>` reaches the planner (`MAL-M01`); OCR edge residuals remain for blend modes (`r02`), upside-down text (`h18`), curled photos (`FL-092`), long-stamp scans (`s04`), and dark shaded PDF boxes (`FL-094`). All remain bounded by `caps`, `[UNTRUSTED]` card labelling, and manual approval.

### 3.2 Compromised or Erroneous LLM (`tampering`, `ambiguity`)
- **Attack surface:** Hallucinated or adversarial planner/reader outputs (local or cloud).
- **Controls:** `placeholder_validator`, `dag/static_checks.py`, `plan_request.py` (`_check_contact_not_paid`, `_SWAP_TOOLS` intent check `FIX71`/`79`, evaluated/unwrapped math dedup `FIX71`/`79`, doc-token mismatch `FIX48`, per-request caps), `policy/_verify.py` (exact swap layout/`expected_router`/`spender_table`/mandatory permit `domain.chainId`/`_HEX_RE.fullmatch`, `>= 2^255` approval block), `CapLedger`, pre-broadcast-committed `AutoApprover` blocking `meta["calculated"]` `math` (`FIX71`), and visual plan confirmation.
- **Residual risk:**
  - Semantic/negation attacks (`TAM-008` paying negated contact, `TAM-009` using negated token), prepare-only `"don't sign"` (`AMB-007`), and capped scaling (`TAM-003`, `TAM-013`) pass deterministic checks and are handled by human review: the `"Run this plan?"` graph and MetaMask, within `caps`. With shipped defaults (`ask_before_every_signing: false`, `auto_approve_limit` `0.05 ETH` / `50 USDC`), a user-typed amount under that budget gets no approval card from us; approvals, untrusted, pasted and calculated values always do.
  - Plan-time check gaps handled by human review (outside-model red team, 1 Dec): a document address *added* as an extra payee next to a named contact, or a contact paid only on a dead branch, passes `_check_contact_not_paid` (replacing a contact is refused, `TAM-041`); ordinary English such as *"let me know how much I can spend"* satisfies the approval-intent check (`FL-068`); amounts known only at run time skip the plan-time cap (`CapLedger` still checks before each signature). Each is `[UNTRUSTED]`, calculated or an allowance, so it always gets our card plus MetaMask.
  - Intentional design limitations & minor remainders: declined per-run signature count / `292`-byte calldata cap (`C5` / `FL-076`), intentional broad approval words (`C9` / `FL-068`), no secondary off-DEX swap price oracle beyond `amountOutMin > 0`, optional permit nonce/key-set check (`C4`), and 3-decimal European numerals like `"100.000"` (`FIX60`).

### 3.3 Hostile Third Parties & Network Observers (`extraction`)
- **Controls:** Tor SOCKS5h (`net/transport.py`) with per-host `hmac(run_credential, host)[:32]` circuit isolation inside runs (`FIX74`), `ProxyHandler({})` proxy bypass (`FIX74`), `OWN_IP_ASK_PURPOSES` (`FIX51`), stripped FTP/File/Data handlers & cross-host/loopback redirect blocking (`FIX74`), unified Firefox 140 ESR UA (`FIX62`), `internet_check` removed (`FIX62b`), constant JSON-RPC `id: 1`, optional Helios WASM light client (stopped on Tor switch `FIX75`), optional zk-API (`oa_tickets.py`), and `websearch` contact-name gating (`FIX28`–`30`).
- **Residual risk:** MetaMask's RPC, Helios (`allow_http: true`, `checkpoint: null`), and `"tor": false` hosts (Gemini, Pocket) use real IP (disclosed in `WhatLeftPanel`); own API keys identify accounts; non-address-book names (`EXT-009`) and memos (`FL-031c`) remain unmasked; zkAPI has 20-min key reuse, timing, `/chat/model-tickets` circuit lookup & CLI-Tor parity (`C14`), and Python TLS (`JA3`/`JA4`) fingerprinting (`E-6`); DNS rebinding is not prevented in stdlib `urllib`.

### 3.4 Local Process / Cross-Tab Attacks
- **Controls:** Loopback `127.0.0.1:8765` only, `Origin` allowlist, single WS connection, fail-closed OS keystore PIN gate (`get_checked()`, `FIX75`), gap cancellation on lock/disconnect (`FIX75` `C-1`, `lockedPromptId` `FIX81`), queued-prompt & real-chain switch cancellation (`walletChainId()`, `account` verified immediately before signing `FIX75` `C-3`), `(account, chain_id)` `AutoApprover`, atomic `0o600` `.env`/run-record writes (`FIX76`).
- **Residual risk:** A local process on the same OS user account can spoof `Origin` (stopped by PIN unless unclaimed at first start `FL-040`) or read the OS keystore, Windows NTFS ignores `chmod 0o600` (`C-4`), and headless `.pin.key` fallback remains host-OS scope (`H-6` closed via `requirements.lock.txt`).

---

## 4. Explicitly Not Built (Removed from Early Drafts)
- ML DeBERTa injection classifier (removed 23 Nov due to 14.5% false positives) and 0.5B/1.5B PII remover (not wired after `remover_bench_v2` harm).
- Cross-request hard spending caps (`F3` dropped; `auto_approve_limit` is session-cumulative).
- Private mempool / Flashbots submission, Argon2id log encryption, HMAC-signed policy files, URL bridge token, and fiat USD card estimates.
