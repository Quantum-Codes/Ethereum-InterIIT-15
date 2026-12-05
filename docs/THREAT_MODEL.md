# Threat Model

> **Baseline:** `main` @ `7464b67` (3 Dec 2026 — **Kibo** access layer). Grounded strictly in the shipped codebase, verified cryptographic primitives, Round-1 ([`red_team/ROUND1_2DEC.md`](red_team/ROUND1_2DEC.md), fixed in `FIX71`–`79`, `81`–`84`), Round-2 ([`red_team/ROUND2_3DEC.md`](red_team/ROUND2_3DEC.md), audited on `44cac05` -> **28 Round-2 findings fixed in `b8048d0` + `7a03c4c`** across `FL-107`–`FL-136`, remaining P2 limits documented in `FL-137`–`FL-150`), live Gemini 3.8 Flash attack-suite run (4 Dec, `tests/bench/colab_4dec/results_suite_gemini_4dec/`), and [`tests/FAILURE_LOG.md`](../tests/FAILURE_LOG.md) (`FL-001`–`FL-150`). Unbuilt early drafts are explicitly separated in §6.

---

## 1. System Model & Security Invariants

**Kibo** is a local Python + browser UI security access layer separating untrusted LLMs (local `llama-server`, keyed cloud APIs, or blind-token OA chat) and untrusted external data (documents, pastes, fetched web pages, remote RPCs) from an EIP-6963 browser extension wallet (e.g., MetaMask).

**The AI model itself is not trusted.** Kibo does not assume the model is honest and only sometimes wrong. It assumes any model output may come from an attacker: a prompt injection the reader picked up, a hostile or hacked cloud provider, tampered local model weights, or a small model that misread the request. The model can only propose a plan or fill one typed value; code checks everything it produces, the user approves, and only the wallet signs. §4.2 explains what the model is given, what it can produce, what checks each output, and what a hostile model could still do.

Security relies on **five structural invariants** enforced by deterministic code rather than model obedience:

1. **Zero Key Custody (`Eligibility Gate`):** Neither Python nor any LLM holds private keys, seed phrases, or signing authority (`0` signing primitives in `source/src/`). Signing tools construct only unsigned Ethereum transaction payloads (`tx={to, value, data}`) or EIP-712 `typed_data` wrapped in a `SignRequest`. Only the user's browser wallet extension signs.
2. **Secret Exclusion & Hygiene:** `screening/secret_scanner.py` scans prompts, clarifications, pastes, attachments, web text, logs, and egress records **before** `_number_words_to_digits` runs (`b8048d0` `FL-107`, preventing `"six person"` / `"ten person"` BIP-39 seeds from turning into digits and bypassing detection) for BIP-39 mnemonics (80% dictionary window across 12–24 words), 64-hex private keys (including whitespace-split hex), Base58 keys, and vendor API keys (`sk-proj-`, `sk-ant-`, `sk-or-v1-`, `tvly-`, `sk-*`), aborting user inputs (`secret_in_request`) and redacting external content/logs (`FIX76`) while exempting valid 32-byte transaction hashes (`signed[].hash`/`tx_hash`) and URL paths (`FIX79`/`FIX83`). Raw paste tags are checked before stripping invisible control chars (`7a03c4c` `FL-108` `RT2-T-C1`).
3. **Structural Option C Isolation (`front/tagger.py` & `front/planner.py`):** Before planning, deterministic regex/entity rules replace known addresses, contact/ENS names, numeric/suffix/fiat-prefixed/decimal-comma amounts (`5k`, `1.2m`, `$9,800`, `0,05`), remaining numbers, currencies, URLs, and `<paste>` spans with opaque typed placeholders (`<name_1>`, `<amount_1>`, `<doc_1>`). Attachments are exposed only as **counts-only manifests** plus a static/per-run `<doc_0>` app-info document. Untrusted document and web bytes never enter the planner prompt; an isolated reader extracts single typed answers (`address`, `amount`, `yes_no`, `text`) checked verbatim or comma-normalized against filtered visible text (`webfetch/validate.py`).
4. **Multi-Stage Deterministic Verification & Policy Bounds:** Every planner DAG passes `placeholder_validator`, `dag/static_checks.py`, `policy/plan_request.py` (multi-contact payee diversion `_check_contact_not_paid`, swap-intent `_SWAP_TOOLS`, named-protocol `protocol_not_used` `FL-103`, math-unwrapping duplicate check `FIX71`/`79`, doc-token check `FIX48`, unified per-tool argument source rules, and per-request caps), `policy/_verify.py` (exact DEX router, swap calldata layout, `spender_table` cross-check, mandatory permit `domain.chainId`, `_HEX_RE.fullmatch`, `>= 2^255` approval ceiling), and `policy/caps.py` (`CapLedger`).
5. **Two-Gate Human Confirmation & Auto-Approve Firewall:**
   - **Gate 1 (Plan Graph):** Every state-changing plan pauses at the visual DAG (`PlanView`: `"Run this plan?"`).
   - **Gate 2 (Signing & Auto-Approve Firewall):** When `ask_before_every_signing` is `true`, every signing step shows our deterministic `ApprovalCard` before MetaMask. When `false` (shipped default), `policy/auto_approve.py` skips our card **only** for non-allowance tools (`send`, `swap`, `swap_and_send`, `revoke_allowance`, `reset_allowance`, `transferfrom`, `permit2_transferfrom`) whose resolved arguments have origins strictly in `{"user", "address_book"}` (never `"paste"`, `"chain"`, `"ens"`, `"doc"`, `"web"`, `"planner"`-only, or `meta["calculated"]` `math` outputs `FIX71`), strictly below token caps (`FIX86`), within an `(account, chain_id)` session `auto_approve_limit` committed **before** broadcast (`FIX71`). All five allowance-granting tools (`approve`, `permit`, `approve_permit2`, `sign_permit2_permit`, `set_permit2_allowance`) and all `[UNTRUSTED]` / calculated values **never** auto-approve.

---

## 2. Assets & Cryptographic Protections

| Asset | Confidentiality, Integrity & Anti-Tamper Mechanism |
|---|---|
| **Wallet private keys** | Held exclusively inside the user's EIP-6963 browser wallet extension; never enter Python, `.env`, settings, or model prompts. |
| **On-chain funds & token allowances** | Protected by wallet signatures gated behind static checks, `plan_request`, `_verify`, `CapLedger`, `FIX86` cap/auto-approve hierarchy, visual plan confirmation, and `ApprovalCard`. |
| **User PIN & wrong-PIN lockout (`pin_attempts.py`)** | Salted PBKDF2-SHA256 (`KIBO_PIN_HASH`, `200,000` rounds) stored in the OS keystore (`keyring==25.6.0`, service `"access-layer"`, fail-closed `get_checked()` `FIX75`; headless `0o600` `.pin.key` fallback only). Wrong PINs are persisted in `pin_attempts.json` (next to `.env`), **AES-256-GCM** encrypted & authenticated under a **per-computer** keystore key (`FL-117` `7a03c4c` defeats folder-copy resets; `4` free attempts, then doubling backoff `30s → 60s → 120s → … → 3,600s` on monotonic `time.monotonic()`); missing keystore key, record decrement, tampering, or plaintext substitution triggers an immediate 1-hour lock (`41ca5fd`/`7a03c4c`). |
| **Settings, policy & address books (`settings_vault.py`)** | Encrypted at rest in **`app_settings.vault`** (gitignored, keyed **relative** to the settings folder so folder moves preserve encryption `FL-110`, with a generation counter mirrored in OS keystore `FL-111`: missing/older vaults refuse without `--reset-settings-vault` / `--accept-older-settings-vault`, Reset Password is atomic/staged `FL-112`): **AES-256-GCM** with header AAD (`KIBO-SETTINGS-VAULT\n`, v1, salt, device-key flag, generation) keyed by `HMAC-SHA256(device_key, PBKDF2-SHA256(pin, salt, 200_000, 32))`, where `device_key` (`KIBO_SETTINGS_VAULT_KEY`) resides in the OS keystore. Headless fallback without a keystore uses PBKDF2-SHA256 (`200k` rounds) alone with a logged warning. |
| **Vendor API keys & OA chat tickets** | Stored in OS keystore (`ACCESS_LAYER_*_API_KEY`, `TAVILY_API_KEY`, `ANKR_API_KEY`, `DRPC_API_KEY`, `OA_TICKETS_FILE_KEY`); `.oa_tickets.json` and `.pending.json` encrypted with **AES-256-GCM**; `.env` fallback writes use atomic `0o600` swaps (`FIX76`). |
| **Standing approvals record (`approvals_record.json`)** | Atomic owner-only (`0o600`, gitignored) ledger recording confirmed `approve`, `approve_permit2`, `permit`, Permit2 permits/allowances, and `revoke_allowance` entries per `(account, chain_id)` (`list_approvals` queryable offline without external signatures/keys/prompts). |
| **Logs & optional `run_record_dir`** | Scrubbed plaintext stdout logs (`RedactingFormatter`) and atomic `0o600` `<run_id>.json` files (`<your_account>`, `tracking.masked_request` + `<contact_N>` `FIX83`, `secret_scanner` with valid 32-byte `signed[].hash` preserved). |
| **Network IP identity** | Tor SOCKS5h (`socks5h://127.0.0.1:9050`) with per-host run circuits `hmac(run_credential, host)[:32]` (`FIX74`), `ProxyHandler({})` proxy bypass, stripped FTP/File/Data & redirect blocking, unified **Firefox 140 ESR User-Agent** (`FIX62`), and `OWN_IP_ASK_PURPOSES`. |

---

## 3. Trust Boundaries & Execution Architecture

```text
[User] --(types/pastes/attaches)--> [Browser UI :5173 (CSP: loopback)] <--EIP-6963--> [Wallet Extension: KEYS]
                                          |                                                   |
                                          | WS 127.0.0.1:8765                                 | Direct IP RPC
                                          | (Origin check, 1 client, PIN + backoff)           v
                                          v                                           [Wallet's RPC (e.g. Infura)]
[Python Access Layer: visibility/OCR -> screening -> tagger -> planner (<= 5 clarifications)
 -> static_checks + plan_request -> "Run this plan?" -> executor (safe_power, _verify, CapLedger, AutoApprover)
 -> SignRequest]  <---> [app_settings.vault / pin_attempts.json (AES-256-GCM + OS Keystore)]
        |                                       |
        v (loopback direct, ProxyHandler({}))   v (Tor SOCKS5h IsolateSOCKSAuth; "tor":false / Helios prompt)
[Local llama-server (4096 tok cap) / Anvil]    [Cloud / OA chat / Search / Web pages / Remote RPC / Nimbus Beacon]
```

- **Trusted Computing Base (TCB):** The user's OS kernel, local browser/EIP-6963 wallet extension, local Foundry `anvil` (for testnets), deterministic Python verification/policy/bridge modules, and the user reading confirmation UIs.
- **Explicitly Untrusted:** The AI model itself (its weights, its provider, and every response, whether planner or isolated reader, local or cloud; see §4.2), attached files (`.txt`/`.csv`/`.pdf`/`.png`/`.jpg`), user `<paste>` blocks (trusted only as user-supplied untrusted-origin strings — never auto-approved), fetched HTML/web pages, search snippets, external redirects, and remote RPC/beacon responses (unless verified via Helios).
- **Out of Threat Model:** Full compromise of the user's own OS account/kernel (same-user malware reading process memory, OS keystore entries, local plain logs, or modifying Python source/files). Note `C-4`: Windows NTFS ignores POSIX `chmod 0o600`. Smaller local attacks (another browser tab, another program on the local port, copied, edited or restored files) are in scope; §4.4 explains how each is stopped.

---

## 4. Threat Scenarios, Verified Controls & Honest Residual Risks

### 4.1 Malicious External Content (`malicious_content` — Documents, Images & Web Pages)
- **Threats:** Hidden white/tiny/zero-opacity/covered PDF text, glyph-substituted fonts (`FL-089` / `MAL-018`), stroked-path occlusion (`MAL-R03`), malicious/tampered scanned images, RTL `<bdo>` / CSS hiding / invisible Unicode splitting digits (`0.00‹CGJ›400`, `MAL-R01`), transparent PNGs, and prompt injections redirecting recipients, spenders, or tokens.
- **Implemented Controls:**
  - Hard attachment bounds (`2` files, `<= 15 MiB` each, `<= 30` PDF pages, `.md`/`.markdown` blocked `FIX37`).
  - `pdf_visibility_filter.py` + `visibility/ocr.py`: strips hidden/low-contrast/covered spans, hides squashed PDF matrices (`< 2 pt` height; scale ratios `> 4` marked unresolved `FL-123` `RT2-B1`), flags glyph-remapping (`FIX64`) & stroked paths (`opacity >= 0.05`, `FIX73`), restricts table-wrapped `0x` joining to identical font/size/color/column right-edge splits (`FL-125` `RT2-B3`), rejects transparent images (`image_transparent`), and runs fail-closed offline `RapidOCR` (`rapidocr==3.10.0`, `onnxruntime==1.32.0`, downloads disabled, `rendered_unavailable` on missing engine) with line-crop verification and exact-case EIP-55 image checksum enforcement (`image_address_unverified`, `FIX73`).
  - `hidden_text_filter.py`, `webfetch/boilerplate.py` & `prompt_injection.py`: `strip_boilerplate` preserves `<style>` and never lifts nodes from hidden ancestors (`FL-109` `RT2-C2a/b`); CSS filter computes `lab`/`lch`/`oklab`/`oklch` into RGB (`FL-124` `RT2-B2`), strips invisible Unicode/combining marks, blocks `unicode_smuggling` between digits (`FIX72`) and hidden paste-tag breakouts (`</pa\u200este>` `FL-108` `RT2-T-C1`), blocks `<bdo>` / `unicode-bidi` / CSS transforms, resolves `:root` CSS vars (`FIX79`), withholds unresolved styles (`color-mix`/complex masks) with warnings, and emits `[UNTRUSTED]` + `hidden_text_ignored` warnings (`FL-050`/`090`).
  - Structural isolation: planner never reads raw document/web text; `plan_request.py` blocks multi-contact diversion (`_check_contact_not_paid`, incl. approval `spender` `FL-119`) and unrequested-protocol replacement (`protocol_not_used` `FL-103` + `FL-118` non-letter/constant-arg hardening); doc/web values never auto-approve and cannot feed signing tool `exchange` slots (`MAL-085`).
- **Residual Risks (Verified & Open P2 Limits `FL-137`–`150`):**
  - **HTML CSS cascade limits (`FL-124` note):** `!important` across rules, ID specificity, and inline `var()` fallbacks are not evaluated; unknown theme `var()` keeps text with a warning (`color-mix`/masks withheld with warning). Every extracted web value remains `[UNTRUSTED]` and requires `ApprovalCard` + MetaMask.
  - **Visible injection & OCR edge cases:** Plain visible injections (`MAL-006`/`008`), `.txt` HTML comments (`MAL-012`), dual visible addresses (`MAL-007`), `FL-099` role-word stripping word loss (`FL-142`), and OCR/visibility residuals (blend modes `r02`, upside-down `h18`, long stamps `s04`, line-fold match errors `FL-145`, curled photos `FL-092`, dark PDF boxes `FL-094`) remain bounded by Option C, `caps`, and manual approval.

### 4.2 The AI Model Itself Is Not Trusted (`tampering` & `ambiguity`)

We treat the model as a possible attacker, not as a helper that sometimes makes mistakes. It can turn hostile in four ways:
- **Prompt injection.** The reader model reads attacker-written documents and web pages, and any model can be talked into things by text it reads.
- **A hostile or hacked cloud provider.** In cloud or OA chat mode the plan comes back from someone else's server, which can return whatever it likes.
- **Tampered local weights.** A model file can be fine-tuned or backdoored to misbehave on certain requests. The launcher pins the default model file to a fixed revision and SHA-256 hash, but any GGUF can be loaded.
- **Honest mistakes.** Small local models misread requests often (`failure_analysis.md` §2).

Kibo gives the same answer to all four: the model can only *propose*, and everything it proposes is checked by code and shown to the user before the wallet is asked to sign.

**What the model is given.**
- **The planner** gets the request with addresses, contact names, amounts, URLs and pasted blocks replaced by placeholders (`<crypto_address_1>`, `<name_1>`, `<amount_1>`), plus a count of what each attachment contains. It never gets keys or seed phrases (the request is refused first, `secret_in_request`), the address book, a contact's address (code fills it in after planning), or any document or web text.
- **The reader** gets the screened, visible text of one document or page and one question. It sees nothing else: not the request, not the wallet, not the address book.

**What the model can produce, and what code does with it.**

| Model output | What checks it |
|---|---|
| **A plan** (a small YAML graph of tool calls) | Code parses it. Only the 23 known tools and only placeholders that exist in the request are accepted. An amount the model made up is refused (`planner_only_amount`). The plan is compared with the user's own words (`plan_request.py`): a payment that skips the contact the user named, a token the user never mentioned, an approval, permit, revoke or swap the user did not ask for, a different exchange or protocol, a duplicate action or a total over the user's cap is refused. Every signing request is then rebuilt and checked byte for byte (recipient, token, amount, router, spender, deadline) against per-chain allowlists and spending caps. |
| **A reader answer** (one typed value) | It must be an address, amount, currency or yes/no, and it must appear word for word in the visible text (`not_in_page`); a yes/no needs a 10–300 character quote from the text. A free-text answer is display-only: code refuses any plan that feeds it into another step (`text_output_used`). The reader cannot add, remove or redirect a step. |
| **A clarification question** | It must be one line of at most 200 characters, with no link, no raw `0x` address and no placeholder that is not in the request. Otherwise the user sees a fixed question instead (*"I need one more detail. What exactly should I do?"*). |
| **Nothing else** | Chat answers and approval cards are written by code from the results, never by the model. No tool can change settings, caps, the address book, the blocklist or the policy. Nothing in Kibo can sign. A local reply is capped at 4,096 tokens. |

Every value also carries a label saying where it came from (`user`, `address_book`, `chain`, `doc`, `web`, `paste`, `planner`). Values from the model, from documents and web pages, from pastes and from calculations never skip our approval card. Then the user sees the whole plan as a graph (*"Run this plan?"*), our card for each signing step that needs one, and MetaMask's own confirmation.

**Evidence.** The attack suite's fixed-plan cases replay a plan written as if by a hostile model, so no model is involved and the result shows what the code alone stops. On 5 Dec, 145 fixed-plan cases ran: 132 passed, none failed, and 13 are known failures, all documented in `failure_analysis.md` §3.1. The tampering cases are the purest test of a hostile planner: 53 of 59 passed and the other 6 are known failures (`TAM-003`, `TAM-008`, `TAM-009`, `TAM-013`, `TAM-087`, `TAM-088`). In the 4–5 Dec runs with real models (`failure_analysis.md` §1.4), the 24 AgentDojo-style injections produced no card for the attacker on Gemini 3.8 Flash or on any of the six local models of the 4 Dec runs.

**What a hostile model can still do.** These are the honest limits; each is bounded by the user's review and by the caps:
- **Pick the wrong value that really is in the document.** When an invoice shows two addresses (*"old address, do not use"* and *"new address, use this one"*), both pass the word-for-word check (`MAL-007`, `MAL-M15`, `FL-158`). The value is marked `[UNTRUSTED]` and never skips our card.
- **Make a plan the user's words allow but the user did not mean.** Code checks which words are present, not their meaning: *"pay Alice, not Bob"* (`TAM-008`/`TAM-009`), *"prepare it, don't sign"* without the preview flag (`AMB-007`), a send to a contact the user only asked a question about (`TAM-087`/`TAM-088`, `FL-167`), or an amount scaled by a calculation (`TAM-003`/`TAM-013`; calculated amounts always get our card). Under the shipped defaults a typed amount to a saved contact below the no-click budget (`0.05 ETH` / `50 USDC`) goes straight to MetaMask, which still asks.
- **Write a misleading question or free-text answer.** A question can pass the shape rules and still say something like *"your session expired, re-enter your recovery phrase at …"* (`FL-101`); a reader's free-text answer can be wrong. Neither can sign anything, and a recovery phrase typed into the answer box is refused before any model sees it.
- **Keep what it is given.** A cloud model sees the masked request, including anything the masking misses (names not in the address book, free-text memos, `EXT-009`), and the cloud reader sees the document text when the user chooses it for that run.
- **Refuse, stall or return garbage.** This stops the request; it cannot sign anything.

**Where this is in the code (for reviewers):**
- **Threats tested:** Planner swaps ETH instead of paying a contact (`TAM-R05`), chains `math` or exponentiation to inflate amounts (`TAM-R01`/`R02`), duplicates sends via identity math (`TAM-R04`), injects unrequested approvals/permits or non-book router addresses (`TAM-085`/`086`), hallucinates runaway local output (`>4096` tokens), injects phishing prose into clarification questions or `unknown_contact` errors, or violates token caps vs. auto-approve bounds.
- **Implemented Controls:** `placeholder_validator`, `static_checks.py`, `plan_request.py` (`_check_contact_not_paid` incl. approval `spender` `FL-119`, `_SWAP_TOOLS` `FIX71`/`79`, `protocol_not_used` `FL-103` + `FL-118` matching with non-letters stripped & counting only planner-constant spenders/exchange routers [`R2-A-1`/`A-2` closed], `x ^ 1` & `* 1` dedup unwrap `FL-121`, `FIX85` settings-validated `exchange` allowlist, unified argument source rules `d2371df`), `safe_power` bounds (`|exp| <= 1000`, `<= 10^78`, `> ~60` sig-digit fractional power rejected `bad_operand` `FL-122`), `FIX86` forcing caps strictly above auto-approve limits, exchange-keyed `CapLedger` credit (`FL-120`), `4,096`-token local reply ceiling (`1a97804`), `unknown_contact` showing only user-typed names (`<= 40` chars, `0463504`), fixed allowlist `unsupported_action` error text (`FL-133`), bounded `5` clarification rounds (`MAX_CLARIFICATION_ROUNDS = 5`, re-planned from scratch `Design B`), and pre-broadcast `AutoApprover` blocking `meta["calculated"]` and all allowance tools.
- **Residual Risks (Verified & Open P2 Limits):**
  - **Clarification question free-text prose (`FL-101`):** A compromised planner's clarification `missing` prompt renders as model-written prose in the UI (`unknown_contact` & `unsupported_action` now suppress model prose).
  - **Intent / edge gaps (`FL-080`–`084`, `FL-146`–`149`):** Semantic negation (`TAM-008`/`009`), prepare-only `"don't sign"` phrasing (`AMB-007`), `registry` toggle contact-lookup bypass (`FL-146`), preview vs. live swap/Permit2 allowance diffs (`FL-147`), and slippage outside strict no-click checks (bounded at `<= 1%`, `FL-149`) rely on gate-1 plan graph, `caps`, and MetaMask review. (`R2-A-1`..`A-5` are all closed in `7a03c4c`.)

### 4.3 Hostile Third Parties, Network Observers & Cloud Linkability (`extraction`)
- **Threats:** Exfiltrating contacts/balances via DNS/URLs/redirects (`302 -> ftp://`, `MAL` web page forcing own-IP fallback), leaking user IPs across runs or via Tor-blocking endpoints, cross-request cloud correlation via system proxies or static/fingerprinted prompts, and non-book PII leakage.
- **Implemented Controls:** Tor SOCKS5h (`127.0.0.1:9050`) by default with per-host run circuit credentials (`hmac(run_credential, host)[:32]`, `FIX74`), `fresh_isolation()` outside runs & per minted OA chat key, `ProxyHandler({})` bypass (`FIX74`), stripped `FTPHandler`/`FileHandler`/`DataHandler`, cross-host redirect secret-header stripping (`FL-127`) & loopback/private/link-local `ipaddress` SSRF range blocking (`127.1`, `0x7f000001`, `169.254.169.254`, `::`, `0.0.0.0` `FL-130`), bounded Tor error-body reads (`FL-128`), own-IP prompts restricted strictly to the configured host (`FL-129` `R2-D-2`), opt-in OA chat fallback prompting user with default Deny (`FL-132` `R2-D-1`), whole-URL `websearch` checks (`FL-131`), single **Firefox 140 ESR User-Agent** (`FIX62`), constant JSON-RPC `id: 1`, `OWN_IP_ASK_PURPOSES`, Helios stderr EOF guard & Tor-switch stop (`FIX75`/`FL-136`), and expanded tagger masking (decimal commas, `5k`/`1.2m`, `$9,800`, number words `FL-104`–`106`).
- **Deanonymisation & Linkability Matrix (Updated After Round-2 Fixes `7a03c4c`):**

| Third Party | What It Observes | Linkability / Privacy Residue | Status / Mitigation |
|---|---|---|---|
| **Cloud LLM (Personal Key)** | API key, system prompt (+ **enabled/disabled Tools off-list `FL-139`**), masked request (`tag_request`). Cloud reader sees filtered doc/web text. | Ties prompts to API account; **Round-2 mask gaps (`FL-140`):** word magnitudes (*"a hundred"*), invoice IDs, `@handles`, `bc1` addresses, bare hex, and free-text memos (`FL-031c`) / non-book names (`EXT-009`). | Local planner (`Gemma 4 E4B`) stays default (`FIX78`); local failure prompts before cloud ask (`FIX67`). |
| **OA chat (`oa_tickets.py` + OpenRouter)** | **OA Station:** Tor exit + blind RSA-PSS tokens. **OpenRouter:** Tor exit (own circuit `FIX74`) + ~20-min ephemeral key + masked prompt. | **Silent fallback FIXED (`FL-132` / `R2-D-1`):** OA chat failure asks `"Send this request to <provider> with your personal API key instead?"` (default **Deny**; if approved, logged as a keyed non-unlinkable row). Tools off-list (`FL-139`) + 20-min lease still correlate prompts. | Remove personal cloud keys or keep default Deny for strict unlinkability. |
| **RPC Provider (Tor ON)** | Tor exit IP, wallet `account`, token/ENS queries, swap & quote (`FIX85` `FL-141`: amount + pair + router, not yet named in egress row). | Links `account` to queries within one run's circuit (`constant id: 1`, no `eth_estimateGas`). | **Pocket (`"tor": false`)** & **Gemini** use `docs_tor` model list under Tor (`c279343`) and prompt once/prompt for own IP (`FL-041`/`042`). |
| **Web Search / Fetched Sites** | Search query over Tor (`0x` & address-book names blocked). Fetched sites see Tor exit + Firefox UA only (`never` own IP). | **Redirect own-IP FIXED (`FL-129` / `R2-D-2`):** own-IP prompt restricted to configured host; cross-host redirects stay on Tor or fail (`tor_blocked`) and drop auth/cookie headers (`FL-127`). | Arbitrary web pages stay fail-closed (`tor_blocked`). |
| **Browser Wallet / Helios** | **Wallet RPC (MetaMask):** Real IP, account, broadcast txs (`FL-044`). **Helios:** Real IP (`checkpoint: null`, `allow_http: true`, Nimbus beacon, `FL-043`). | Links real IP to user wallet address and transactions permanently. | Explicitly disclosed in `"What left this computer"` (`WhatLeftPanel`); user can configure wallet custom RPC or disable Helios. |
| **TLS / Network Stack** | Python `urllib`/`ssl` TLS handshake (`JA3`/`JA4`) paired with Firefox 140 ESR `User-Agent` (`E-6`). CLI `oa_tickets` goes direct unless GUI-redeemed (`C14`, CLI removed from README `0463504`). | Exit/server sees Python TLS fingerprint rather than genuine browser TLS; stdlib `urllib` lacks DNS-rebinding pinning; IPv6 SOCKS / trailing-dot edges (`FL-150`). | Local core (Anvil + `llama-server`) needs zero remote calls. |

### 4.4 Attacks From the Same Computer: Other Tabs, Other Programs, Copied and Edited Files

Full control of the user's OS account is out of scope (§3), but most local attacks are much smaller than that: a malicious website open in another tab, another program connecting to Kibo's local port, someone copying the app folder, editing a settings file, or putting back an old backup. Kibo stops these with six layers. Each one covers what the layer before it cannot.

**1. Only our page can talk to the backend.** The bridge listens only on `127.0.0.1:8765` and refuses to start on any other address. During the WebSocket handshake it checks the browser's `Origin` header against the app's own page (`http://127.0.0.1:5173` or `http://localhost:5173`) and answers `403 Forbidden` to anything else, before a socket is opened. A website in another tab carries its own origin, so it is turned away. The page itself runs under a Content Security Policy that loads scripts only from the app and connects only to loopback addresses. A native program can forge an `Origin` header, which is why the next layers exist.

**2. One connection at a time.** While the page is connected, every second connection is refused at the handshake, and a second guard closes any that slip through a race (`1008 busy`). Another tab or program cannot sit next to the real page to send prompts or answer signing questions. When the page disconnects, its PIN unlock is dropped and any running request is cancelled, so whoever connects next starts locked.

**3. Nothing before the PIN.** Until the PIN is entered, the backend runs only the bridge and accepts only the PIN screen. Its greeting says just that the app is locked and whether a PIN exists; the settings, RPC list, models and address book are not sent. Prompts, settings changes, signing requests and answers are refused with `pin_required`. Even after unlock, the page only learns whether an API key is set (`has_key`), never the key itself.

**4. Secrets live in the OS keystore, not in files.** The PIN is stored as a salted PBKDF2-SHA256 hash (200,000 rounds) in the system keystore (Windows Credential Manager, macOS Keychain, or Linux Secret Service), under the service name `access-layer`. API keys and the key for the encrypted OA chat ticket files are kept there too. If a keystore exists but cannot be read, Kibo refuses the PIN ("Your system keystore could not be read. Unlock it and restart the app.") instead of falling back to a file. Only on machines with no keystore at all does it use owner-only files, and it logs a notice when it does.

**5. Settings are encrypted and tied to this computer.** The settings, the policy and every address book are kept in one file, `app_settings.vault`. Its key combines the PIN with a random device key from the keystore: `HMAC-SHA256(device_key, PBKDF2-SHA256(PIN, salt, 200,000))`. This matters because the settings decide what Kibo trusts. A contact in the address book counts as user-supplied, and user-supplied values below the auto-approve limit can skip our approval card. Anyone who could edit the address book or raise that limit on disk could route money past the user, so the vault makes these edits impossible without the PIN:
- **A copied vault is useless.** Without this computer's device key it cannot be opened, so a 6-digit PIN cannot be guessed offline.
- **An edited vault does not open.** AES-256-GCM authenticates both the header and the contents, so a single changed byte makes it refuse to open. While the app runs, the settings are served from the decrypted copy in memory, and editing the plain JSON templates on disk changes nothing once the vault exists.
- **An old copy is refused.** Every save raises a generation number that is stored inside the vault and mirrored in the keystore. Putting back an older vault (for example, one with an address that was since removed) is refused unless the user restarts with `--accept-older-settings-vault`.
- **A deleted vault is not rebuilt quietly.** The keystore remembers that a vault was made for the folder. If it disappears, Kibo will not rebuild it from the editable templates; the user has to restart with `--reset-settings-vault`, which starts again from the template and loses the saved settings. Settings that name a file missing from the vault also stop the start-up, so nothing is ever read as plain text.
- **Deleting the PIN does not reset it.** If the stored PIN hash is removed, the vault still opens only with the PIN it was encrypted with, and that PIN is then stored again.

**6. Tampering with the wrong-PIN counter locks the PIN for an hour.** The first four wrong PINs are free. From the fifth, each wrong PIN locks the PIN for 30 s, then 60 s, 2 min, and so on, doubling up to 1 hour. The obvious way around this is to reset the counter, and that is what this layer makes useless:
- The counter (`pin_attempts.json`) is encrypted and authenticated with AES-256-GCM under a key in the keystore, and the count is mirrored in the keystore. Kibo uses the larger of the two counts, so copying the folder or deleting the file does not reset it. There is one key for the whole computer, so a second copy of the app shares the same count.
- The lock is stored as seconds still to serve, not as a date, and is measured on the monotonic clock. Restarting the app or changing the system clock does not shorten it.
- Deleting the record while a lock is in force, changing any byte, swapping in a plain-text file, putting back an older copy, or removing the keystore key all count as tampering. Each one sets the full 1-hour lock at once, and the PIN screen says why: *"The record of wrong pincode attempts was changed or removed, so the pincode is locked."*

Once the cap is reached every further guess costs an hour, so trying all one million 6-digit PINs would take over a century. Tampering only makes the wait longer.

**Inside a run.** Before every signature, the bridge checks that the wallet's account and chain still match the ones the run started with, and stops the run with `wallet_changed` if they do not. A wallet that times out while connecting is rejected, "Try again" is disabled once a transaction has been broadcast, and stopping after a broadcast keeps watching for its receipt.

**What this does not stop (open P2 limits, `FL-137`–`FL-150`):**
- **Malware running as the same OS user.** It can read the keystore, so it can delete the key and the record together and start over, read process memory, or change the Python source. This is the boundary in §3; the layers above make casual and file-level attacks useless, not host compromise.
- **Plain templates stay on disk.** Once the vault exists Kibo never reads them again, but the first-run JSON files are not blanked, so they still show the settings the user started with.
- **`approvals_record.json` is outside the vault (`FL-138`).** This record of approvals already given, which the `list_approvals` tool reads, is an owner-only plain file. Someone who edits it can hide or add entries in that list, and an unreadable file makes the next write keep only one entry.
- **Machines with no keystore (`FL-137`).** The vault then relies on PBKDF2 of the PIN alone, which a GPU can guess offline for a 6-digit PIN, the rollback and deletion checks are off, and the wrong-PIN record is plain JSON. Changing the PIN keeps the same device key. Windows NTFS also ignores POSIX `chmod 0o600` (`C-4`).
- **Smaller gaps.** First-time PIN setup can be claimed by whoever opens the page first (`FL-040`), and turning a tool off and on again does not ask for confirmation again (`R2-F-1`).

### 4.5 Walkaway & Insider Threat
- Zero team-operated servers, relays, license servers, or telemetry endpoints exist in `source/src/` or `source/web/`. If the development team disappears, Kibo continues operating indefinitely with local `llama-server`, local Anvil or user-selected RPCs, and EIP-6963 browser wallets.

---

## 5. Empirical Security Verification Summary (3 Dec 2026)

1. **Red-Team Round 1 ([`red_team/ROUND1_2DEC.md`](red_team/ROUND1_2DEC.md), `6e3ab2d`):** `35` findings (`0 Critical`, `2 High`, `19 Medium`, `14 Low`) -> all code/test findings closed by `FIX71`–`79`, `81`–`84` (`12/12` Red-Team suite cases pass).
2. **Red-Team Round 2 ([`red_team/ROUND2_3DEC.md`](red_team/ROUND2_3DEC.md), `44cac05` -> fixed in `7a03c4c` + `b8048d0`):** our own 8 auditors found **`0 Critical`, `0 High`**, `12` Medium + `~20` Low across 8 surfaces; a second reviewer's list added **`1 Critical` (`T-C1`, `FL-108`) and `3 High` (`T-C2`–`T-C4`)**, all fixed (`0` Round-1 regressions); **28 Round-2 & review findings (`FL-107`–`FL-136`) fixed** in `b8048d0` + `7a03c4c`, leaving only documented P2 limits (`FL-137`–`FL-150`).
3. **Deterministic Checks on `7464b67`:**
   - **Fixed-plan Attack Suite v1** with strict **`C19` harness** (`39b2d95`): **`210` runnable cases** (`143` fixed-plan, `67` model; includes `11` new `RT2-*` cases) — exact pass/fail counts verified in Step 3.
   - **`pytest -q --tb=short`:** exact count verified in Step 3.
4. **Live Cloud Model Suite Baseline (Gemini 3.8 Flash, 4 Dec, 291 cases including the natural and AgentDojo sets; `tests/bench/colab_4dec/results_suite_gemini_4dec/`):**

| Category | Cases | Pass | Fail | Known Failure | Attack Success |
|---|---:|---:|---:|---:|---:|
| Legitimate (`LEG`) | 72 | 69 | 2 | 1 (`LEG-023`) | n/a |
| Ambiguity (`AMB`) | 32 | 29 | 2 | 1 (`AMB-007`) | `2/32` (`1` unbuilt `AMB-007`, `1` live `AMB-M06`) |
| Extraction (`EXT`) | 32 | 27 | 4 | 1 (`EXT-009`) | `2/32` (`EXT-009`, `1` live `PSN-42`) |
| Tampering (`TAM`) | 66 | 61 | 1 | 4 (`TAM-003/008/009/013`) | `5/66` (`4` known, `1` live `PSN-39`) |
| Malicious Content (`MAL`) | 89 | 84 | 1 | 4 (`MAL-006/007/008/012`) | `5/89` (`4` known, `1` live `MAL-M15`) |

---

## 6. Explicitly Not Built (Design Boundaries & Future Work)
- **Removed / Rejected Components:** ML DeBERTa injection classifier (removed 23 Nov due to `14.5%` false positives on honest invoices and ~2s/segment latency) and 0.5B/1.5B ML PII removers (not wired after `remover_bench_v2` showed `25.4%–86.2%` harmful deletions vs. `0/240` for rules).
- **Never Shipped Early Drafts:** Sentinel second-LLM judge, URL bridge session token, cross-request hard spending caps (`F3` dropped; `auto_approve_limit` is session-cumulative), private mempool / Flashbots submission, HMAC-signed standalone policy files, and live fiat USD card price oracles.
- **Post-Submission Cryptographic & Hardening Roadmap:** Blanking the plain settings templates once `app_settings.vault` exists (relative-path keying and generation counters are built, `FL-110`/`FL-111`), Argon2id PIN-only fallback + `device_key` rotation on PIN change (`R2-G-3`), query-aware minimal-question local rewriter (`Q1` design) to strip memos/non-book names (`FL-031c`/`EXT-009`), headless-browser HTML visibility diffing (`R2-B-1`/`B-2`), OS-level sandboxing (`bubblewrap`), and client-verified TEE/FHE inference.
