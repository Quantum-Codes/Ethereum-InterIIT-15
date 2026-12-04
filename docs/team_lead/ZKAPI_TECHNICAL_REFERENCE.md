# OA chat & zkAPI: Technical Reference

> **Naming (4 Dec 2026):** what the app calls **OA chat** is Open Anonymity's blind-ticket key lease (Mode B below), which is built. **zkAPI** means the on-chain deposit + zero-knowledge proof system (Mode A). Since 4 Dec 2026 Kibo connects to it through the zkAPI client on the user's computer (`zkapi-clientd serve`, OpenAI-compatible, default `http://127.0.0.1:8787/v1`): `kind: "zkapi"`, `ZkApiLlm`, `list_zkapi_models`, optional local key `ACCESS_LAYER_ZKAPI_API_KEY`, `zkapi_*` error codes, and a "What left this computer" row for the forwarded prompt. Kibo never holds the deposit, proofs or provider keys; the client funds itself from its own address. Upstream zkAPI is experimental (Sepolia test ETH only, no production proving keys). Code names moved from `zkapi` to `oa` (`kind: "oa"`, `oa_*` error codes, `OA_TICKETS_FILE`, `.oa_tickets.json`, `OA_TICKETS_FILE_KEY`); the old names are still read so saved settings and paid tickets keep working, and `"zkapi"` now means the real zkAPI (an old OA chat entry saved as `"zkapi"` is recognised by its tickets file or OpenRouter address).

> **Verified baseline:** `main` @ `7464b67` (3 Dec 2026). Consolidates `ZKAPI_FINDINGS.md` (incl. `7a03c4c` opt-in cloud fallback defaulting Deny), `ZKAPI_NOTES.md`, live `src/access_layer/app/oa_tickets.py`, `src/access_layer/app/secrets_store.py`, `src/access_layer/app/session.py` (`OaChatLlm`), Red-Team Round 1 (`REDTEAM_2DEC.md`) & Round 2 (`REDTEAM_3DEC.md` + `7a03c4c` `FL-132`), and `ADVICE_LOG_30nov_1dec.md` §5. All personal paths, usernames, and institutional identifiers have been scrubbed.

---

## 1. Critical Security Warning (PyPI Supply-Chain Trap)

> **NEVER install `privacypass-py` or `oa-sdk[blind-signatures]`.**
> - `privacypass-py` on PyPI is a **malicious data-exfiltration package** (`GHSA-45w4-c62g-5g5v`), **not** an official Open Anonymity or Privacy Pass library.
> - Our product **does not import `oa-sdk` at all** (which is also GNU AGPL-3.0). Both Stage 1 ticket redemption and Stage 2 key leasing run purely on Python's standard library in `src/access_layer/app/oa_tickets.py`.

---

## 2. How OA chat (Mode B: `oa_tickets.py` + `OaChatLlm`) Works in the Product

Open Anonymity offers two mechanisms:
- **zkAPI, connected through `zkapi-clientd` (Mode A: on-chain `ZkApiVault.sol` + Groth16 BN254 `zkapi-v2-note-bound-v1` via `zkapi-clientd` at `http://127.0.0.1:8787/v1`):** Deposits ETH/USDC into a 32-level Merkle tree vault, proves balance + Poseidon nullifier off-chain, settles actual gwei cost with Baby-JubJub Schnorr refunds (`$1.00–$6.00` session allowances). Kibo does not run the prover itself: the user runs `zkapi-clientd` (Go client + Rust companion), and Kibo talks to its local API.
- **OA chat, built (Mode B: blind Privacy Pass inference tickets — BUILT & VERIFIED LIVE 30 Nov – 1 Dec):**
  - *Pricing reference:* `$3.00` for 30 tickets (`$0.10/ticket`) or `$20.00/mo` for 250 tickets (`~$0.08/ticket`); `google/gemini-2.5-flash` costs `1` ticket per ~20-minute lease, higher-tier models up to `5` tickets.
  - *Endpoints:* Issuer `https://org.openanonymity.ai` (`org-live.openanonymity.ai`), TEE prompt-log verifier `https://verifier-production-20260917.openanonymity.ai`, inference relay `https://openrouter.ai/api/v1`.
  1. **Stage 1 — Ticket Code Redemption (`ticket_code` -> AES-256-GCM `.oa_tickets.json`):**
     - `oa_tickets.py` fetches `GET https://org.openanonymity.ai/api/ticket/issue/public-key` (ASN.1 DER SPKI 2048-bit RSA-PSS key, SHA-256 `key_id`), generates `N` blinded RFC 9578 (`TOKEN_TYPE = 0x0002`, RFC 9474 `RSABSSA-SHA384-PSS-Deterministic`, `SALT_LEN = 48`) token requests using `OA_CHALLENGE_ISSUER_NAME` (matching `oa-chat`'s browser anonymity set), posts to `/api/alpha-register` with `expected_key_id`, verifies `EMSA-PSS-VERIFY`, and saves unblinded `finalized_ticket` tokens to `.oa_tickets.json` (path in `.env` `OA_TICKETS_FILE`).
     - Since `FIX55` + `FIX75`, `.oa_tickets.json` and `.pending.json` are encrypted on disk with **AES-256-GCM** using a random 256-bit `OA_TICKETS_FILE_KEY` stored in the OS keystore (`keyring`, service `"access-layer"`, using fail-closed `get_checked()`), migrating legacy plaintext ticket files automatically on startup (headless systems without a keystore fall back to `0o600` plaintext with a warning).
     - Blinding secrets are checkpointed to `<out>.pending.json` before redemption so a crash after server signing recovers tickets without losing the single-use code.
     - Redeemed in **Settings → AI Model Engine** (Ticket code box), through the app's network setting (Tor by default). The `oa_tickets` command-line entry point still exists but was removed from the README and Help on 2 Dec because it runs without Tor (`C14`). *(Note: never open a `?tickets=<code>` share link in a browser first — `oa-chat` auto-redeems and burns the single-use code into browser storage.)*
  2. **Stage 2 — Ephemeral Key Lease & Inference (`OaChatLlm`):**
     - Queries `/chat/model-tickets` for the selected OpenRouter model's ticket cost (e.g., `1` ticket for `google/gemini-2.5-flash`; unsupported models refuse with `oa_model_unavailable`).
     - Spends ticket(s) at `/api/request_key` using `fresh_isolation()` (dedicated Tor circuit) and receives an ephemeral OpenRouter API key (`~20-minute` lease).
     - Calls `https://openrouter.ai/api/v1/chat/completions` through `net/transport.py` (Tor SOCKS5h per-run circuit).
     - **Fail-closed guarantees:** Ticket values and leased keys are registered for secret scrubbing in logs/egress/`hello` (UI shows counts & lease expiry only via `cloud_setup.models[].tickets`). Exhausted/missing/unreachable tickets fail closed (`oa_exhausted`, `oa_tickets_missing`, `oa_unreachable`) with **no silent fallback** to standard API keys.
     - **Verified egress disclosure (`FIX45`):** Station calls record `kind: "oa_station"` in `"What left this computer"`.

---

## 3. Trust Assumptions & What Still Links Requests

### Trust Assumptions
1. **Non-collusion between Open Anonymity (OA) and OpenRouter:** Blind RSA makes issuance (`/api/alpha-register`) mathematically unlinkable to spend (`/api/request_key`) within a `key_id` epoch. However, OA mints the `sk-or-...` key and knows its issue timestamp; unlinkability assumes OA does not join key-issuance logs with OpenRouter's inference logs.
2. **OpenRouter & upstream model vendors see masked prompt plaintext:** OA chat hides *who paid*, not *what is asked*. Prompt privacy relies on `tag_request()` placeholder masking (`<name_1>`, `<amount_1>`) and OA's hardware enclave verifier (`verifier-production-20260917.openanonymity.ai`) attesting zero-logging at OpenRouter (not cryptographically re-verified by our client).
3. **Tor threat model:** Protects IP unlinkability against OpenRouter and OA (except where disabled/direct).

### Residual Correlation Vectors (Current State & Known Weaknesses)

| Channel | Who Can Link & How | Current Mitigation | Residual / Next Fix |
|---|---|---|---|
| **User-Agent & Circuit Isolation (`FIX51`, `FIX62`, `FIX74` FIXED)** | Previously sent `User-Agent: access-layer-oa-tickets/1`; Tor circuit sharing could group hosts in one run. | **`FIX62` / `FIX74`:** All outbound calls (OA chat tickets, RPC, cloud, search, Helios) now send one uniform **Firefox 140 ESR User-Agent**, and inside `run_scope` destinations derive per-host Tor circuits (`hmac(run_credential, host)[:32]`). | TLS (`JA3`/`JA4`) client parity (`curl_cffi`, `E-6`) remains a theoretical refinement. |
| **Price lookup on prompt circuit (C14)** | `fetch_model_ticket_cost` (`oa_tickets.py:744`) uses prompt circuit (`isolation=None`) seconds before OpenRouter sees the same Tor exit IP. | `fresh_isolation()` on `/api/request_key`. | Pass `isolation=transport.fresh_isolation()` to `fetch_model_ticket_cost` and `redeem_ticket_code`. |
| **CLI redemption IP (C14)** | `oa_tickets.main()` (`:845`) leaves `transport` in `"direct"` default, leaking home IP when redeeming via CLI. | In-app UI redemption uses app's Tor mode. | Configure Tor in `oa_tickets.main()` (unless `--direct`). |
| **20-minute key reuse across prompts** | OpenRouter sees the same ephemeral `Bearer` key across prompts within 20 min, while `new_run_isolation()` rotates Tor exits per prompt. | Key expires after ~20 min; rotated on 401/402/403. | Per-prompt key burn ($1–5\times$ cost) or per-key Tor circuit / Mode A metered refunds. |
| **Multi-ticket & `key_id` epoch** | `key_id` is cleartext per RFC 9578; multi-ticket models link spent tickets together (`active[:n]`). | Single-ticket models (`cost=1`); wait between buy & spend. | Random ticket sampling from pool; pre-redeem & age tickets. |
| **Timing, token counts & prompt structure** | OA+OpenRouter collusion can match key-mint time + model cost to completion timestamp; prompt schema identifies the app. | Deterministic placeholder masking (`<name_1>`). | Pad/jitter timing; local minimal-question rewriter; Python TLS (`JA3`/`JA4`) parity (`curl_cffi`). |
| **Wallet / `tor: false` RPC correlation** | MetaMask's RPC & `"tor": false` endpoints leak real IP + on-chain tx timestamp right after OA chat planning. | Explicit `WhatLeftPanel` warnings (`FIX45`). | Use Tor-capable RPC + Helios + Tor-routed browser profile. |
