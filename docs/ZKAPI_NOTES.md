# zkAPI & Open Anonymity Research Notes (Fix F1, Step 1)

These notes document the protocol, client libraries, credentials, API compatibility, threat model, and integration plan for adding zk-API access (`kind: "zkapi"`) as the second cloud model path in the access layer.

---

## 1. Primary Sources Consulted

1. **Ethereum Foundation Announcement**:
   - URL: `https://blog.ethereum.org/2026/10/01/introducing-zkapi`
   - Title: *"Introducing zkAPI: private usage credits for any API"* (Vittorio Rivabella, dAI Team, 1 Oct 2026).
2. **Cryptographic Design (Ethereum Research)**:
   - URL: `https://ethresear.ch/t/zk-api-usage-credits-llms-and-beyond/24104`
   - Title: *"ZK-API Usage Credits: LLMs and Beyond"* (Davide Crapis & Vitalik Buterin).
3. **Open Anonymity Project & Documentation**:
   - Web Portal: `https://openanonymity.ai/`
   - Web Chat & Ticket Store: `https://chat.openanonymity.ai/`
   - Protocol & API Docs: `https://zkapi.openanonymity.ai/docs`
   - Serverd API Reference: `https://zkapi.openanonymity.ai/docs/api-reference/serverd`
   - Protocol Specification: `https://zkapi.openanonymity.ai/docs/protocol`
4. **GitHub Repositories**:
   - `ethereum/zkapi` (mirrored from `OpenAnonymity/zkapi`): native ETH vault, Groth16 circuit, Rust prover, browser SDK, and `zkapi-clientd`.
   - `OpenAnonymity/oa-sdk`: Python SDK for unlinkable inference and ticket redemption.
   - `OpenAnonymity/oa-chat`: Web application and `oa-clientd` ticket daemon.
   - `OpenAnonymity/oa-station-reference`: station proxy reference implementation.

---

## 2. The Protocol in Plain Words

zkAPI separates payments from personal identity for metered API access (such as LLM inference).

In standard cloud APIs, every prompt is tied to an API key. That key points to an account, which points to a credit card and real identity. Over time, the provider accumulates a continuous transcript of your thoughts and wallet activities.

zkAPI breaks this link using zero-knowledge proofs and ephemeral keys:

1. **Deposit into an On-Chain Vault**:
   The user makes a standard Ethereum transaction depositing native ETH (in gwei units) or USDC into a smart contract vault (`ZkApiVault.sol`). The deposit balance is recorded as a private note commitment leaf inside a 32-level on-chain Merkle tree.
2. **Zero-Knowledge Spend Proof**:
   To authorize an inference session, software on the user's machine generates an off-chain zero-knowledge proof (Groth16 over the BN254 elliptic curve, circuit `zkapi-v2-note-bound-v1`).
   The proof proves three things without revealing user identity or deposit index:
   - The note belongs to the Merkle tree of valid deposits.
   - The note has enough balance to cover a requested session dollar cap (reservation).
   - The spend publishes a deterministic state nullifier derived from the note's secret ($x = \text{Poseidon}("zkapi.v2.null", s, \tau)$) to prevent double-spending.
3. **Ephemeral Key Issuance**:
   The zkAPI server (`serverd`) verifies the Groth16 proof off-chain. If valid, it records the nullifier and mints a short-lived, spending-limited runtime key (specifically an OpenRouter API key) valid for up to 20 minutes or the reserved dollar cap.
4. **Direct Inference**:
   The user's application sends standard inference prompts directly to the model provider (OpenRouter) using the ephemeral key. The zkAPI payment server never sees prompts, and the model provider never learns who funded the key.
5. **Usage Settlement & Signed Refunds**:
   When the lease expires or is retired, OpenRouter signs a usage receipt for actual tokens consumed. The zkAPI server deducts only the actual charge (in gwei) from the private note, leaving the unused balance intact. The server returns a fresh Baby-JubJub Schnorr-signed balance state and anchor to the user's wallet.
6. **On-Chain Withdrawal**:
   Unspent funds can be withdrawn back to any Ethereum address on-chain at any time via mutual close or unilateral concession escape.

---

## 3. Client Requirements (Deposits, Proofs, Tokens, and Tickets)

The Open Anonymity system supports two operational mechanisms:

### Mode A: Full On-Chain zkAPI (Native ETH Vault & Note-Bound Proofs)
- **What the client holds**:
  - An Ethereum wallet key.
  - A private note secret seed $s$, deposit leaf metadata, current balance $B$, blinding factor $r$, state anchor $\tau$, and the server's Schnorr state signature $\sigma_{state}$.
- **What the client does**:
  - Deposits ETH into `ZkApiVault.sol` on Sepolia or Mainnet.
  - Generates Groth16 BN254 proofs locally for `POST /v2/openrouter/leases`.
  - Manages nullifiers and signed state transitions.
  - Generates withdrawal proofs when closing the note.

### Mode B: Open Anonymity Inference Tickets ("Blind Tickets / Credits")
- **What the client holds**:
  - A local ticket store file (e.g. `tickets.json` or `oa-chat-tickets.json`) containing blind-signed tokens, or an alphanumeric ticket redemption code (e.g. `WTWz9cPXJmA2LMN7qNBt012C`).
- **What the client does**:
  - Sends blind tickets to an Open Anonymity station via `POST /api/request_key`.
  - The station verifies RSA-PSS blind signatures (Privacy Pass standard) without learning who owns the ticket.
  - The station burns the ticket and issues a short-lived ephemeral OpenRouter API key (valid up to 20 minutes).
  - The client makes standard LLM calls using that key until it expires.

*Note for our team*: The team lead states that the team has "bought zk-API tickets (credits) to use". This corresponds to Mode B (OA inference tickets bought through `chat.openanonymity.ai`).

---

## 4. Servers, Operators, and Relays

1. **zkAPI Verification Server (`serverd`)**:
   - Operated by The Open Anonymity Project (OA) in partnership with the Ethereum Foundation.
   - Mainnet: `https://zkapi-mainnet.openanonymity.ai`
   - Sepolia: `https://zkapi-sepolia.openanonymity.ai`
   - Verifies spend proofs, reserves nullifiers, and signs balance state updates.
2. **OA Issuer and TEE Verifier**:
   - Ticket Issuer: `https://org-live.openanonymity.ai`
   - Hardware TEE Verifier: `https://verifier-production-20260917.openanonymity.ai` (runs in a hardware enclave to verify that OpenRouter accounts have prompt logging, response logging, and data sharing disabled).
3. **Inference Provider / Relay**:
   - OpenRouter (`https://openrouter.ai/api/v1`).
   - Receives chat completions requests with the ephemeral key and routes them to upstream AI model hosts.
4. **Local Daemons (Loopback)**:
   - `zkapi-clientd`: Local daemon for on-chain ETH notes, listening on `http://127.0.0.1:8787/v1`.
   - `oa-clientd`: Local daemon for OA account tickets, listening on `http://127.0.0.1:8797/v1`.

---

## 5. API Compatibility, Base URL, and Auth Header

- **API Compatibility**:
  - The API is **OpenAI-compatible**.
  - It is **NOT** Gemini native RPC format (`generativelanguage.googleapis.com`).
  - It accepts standard JSON payloads: `{"model": "...", "messages": [{"role": "...", "content": "..."}], "temperature": 0}`.
- **Base URLs**:
  - Direct via OpenRouter: `https://openrouter.ai/api/v1`
  - Via local `zkapi-clientd`: `http://127.0.0.1:8787/v1`
  - Via local `oa-clientd`: `http://127.0.0.1:8797/v1`
- **Request Endpoint**:
  - Direct or daemon: `{base_url}/chat/completions`
- **Auth Header**:
  - Direct: `Authorization: Bearer <ephemeral_key>`
  - Local daemon: None required by default for requests over loopback (`127.0.0.1`).
- **Product Fit**:
  - Our codebase (`src/access_layer/front/llm.py`) already implements a pure-Python HTTP client calling `{base_url}/chat/completions` with `Authorization: Bearer <api_key>`.
  - It works with any OpenAI-compatible endpoint without modification.

---

## 6. Offered Models and Gemini Availability

- **Is a Gemini model available?**:
  - **YES**. Google Gemini models are explicitly supported and offered through OpenRouter and Open Anonymity.
  - OA Chat documentation explicitly quotes: *"For example, Gemini Flash requires 1 ticket, while GPT Sol requires 5."*
  - OpenRouter model identifiers for Gemini:
    - `google/gemini-2.0-flash`
    - `google/gemini-flash-1.5`
    - `google/gemini-pro-1.5`
- **Other Models Available**:
  - OpenAI: `openai/gpt-4o`, `openai/gpt-5.2-chat`
  - Anthropic: `anthropic/claude-3.5-sonnet`
  - Open-weight: Meta Llama 3, DeepSeek Chat

---

## 7. Client Libraries, Languages, and Licences

### Available Libraries
1. **`zkapi-clientd`** (Local Daemon):
   - Written in Rust and Go.
   - Pre-built native binaries for Linux (x86_64, arm64) and macOS.
   - Handles ETH note persistence, Groth16 BN254 proof generation, and lease renewal.
   - Serves an OpenAI-compatible HTTP endpoint at `http://127.0.0.1:8787/v1`.
2. **`oa-sdk` (Python SDK)**:
   - Repository: `https://github.com/OpenAnonymity/oa-sdk`.
   - Pure Python package for ticket redemption (`oa.request_unlinkable_key`, `oa.chat_completion`, `TicketStore`).
   - Supports Privacy Pass blind signatures via `pip install 'oa-sdk[blind-signatures]'`.
3. **`@openanonymity/zkapi-browser-sdk`**:
   - TypeScript/JavaScript and Rust compiled to WebAssembly.
   - Generates proofs in browser Web Workers.

### Can Proofs be Generated in Pure Python?
- **NO**. The Groth16 circuit over BN254 (`zkapi-v2-note-bound-v1`) uses Poseidon hashing and Baby-JubJub curve operations implemented in Rust (`protocol/rust/zkapi-proof` via Arkworks). There is no pure-Python prover library.
- Therefore:
  - For full on-chain zkAPI notes, Python must talk to `zkapi-clientd` over loopback HTTP.
  - For inference tickets, Python can use `oa-sdk` directly or talk to `oa-clientd` over loopback HTTP.

### Licences (checked against GitHub on 18 Nov 2026)
- `OpenAnonymity/oa-sdk`: **GNU AGPL-3.0** (GitHub licence field and the README's "License" section).
  Importing it into the product, or copying its code, would put the product under AGPL terms.
  Talking to a separately installed tool (the `oa-sdk` CLI or a local daemon) over a process or HTTP
  boundary avoids that, but the team lead should decide.
- `ethereum/zkapi`: GitHub reports no licence for the repository. The vault contract file is said to
  carry `SPDX-License-Identifier: MIT`; not checked.
- `oa-sdk` README marks itself "work in progress" before `0.1.0`; `ethereum/zkapi` README says
  "Not a production release" and "production proving keys are missing" on its privacy client branch.

### Not verified
- The Gemini model identifiers in section 6 and the prices in section 9 were not checked against a
  live model list or price page. The `oa-sdk` README examples use `openai/gpt-5.2-chat` with
  `destination="openrouter"`.
- The `oa-clientd` port (8797) was not checked.

---

## 8. Threat Model: What the Provider Still Sees vs Standard Gemini Key

| Property | Standard Gemini API Key | zkAPI / Open Anonymity |
|---|---|---|
| **Billing Identity** | Google Account, billing name, email, credit card linked to every request. | Completely hidden. Provider sees only a short-lived random key. |
| **Request Correlation** | All requests across months/years link to one user profile. | Unlinkable across sessions. Each session uses a fresh key. |
| **Payment Server Knowledge** | Google knows both payment details and prompt content. | zkAPI server sees only proof validity and dollar spend. Never sees prompt text. |
| **Prompt and Response Content** | Visible to Google. | Visible to OpenRouter and model host (mitigated by OA's TEE verifier confirming zero-log policy). |
| **Network IP Address** | Visible to Google. | Visible to OpenRouter unless client routes through Tor or SOCKS5 proxy. |
| **Timing & Fingerprinting** | Correlated across sessions. | Consecutive requests in the same lease share a key; cross-session correlation possible only via prompt style or timing. |

*Access Layer Advantage*:
Because our access layer masks sensitive data before planning or reading (replacing recipient names, addresses, and balances with `<name_1>`, `<amount_1>` placeholders), prompt-content fingerprinting is strongly suppressed.

---

## 9. Pricing and Cost Structure

### Inference Tickets (Open Anonymity)
- **Pay as you go**: $3.00 for 30 tickets ($0.10 per ticket).
- **Monthly membership**: $20.00 / month for 250 tickets (~$0.08 per ticket).
- **Model ticket consumption**:
  - `google/gemini-2.0-flash`: 1 ticket per lease (covers up to 20 minutes of inference).
  - High-tier models (e.g. GPT Sol): 5 tickets per lease.

### On-Chain zkAPI (Native ETH)
- **Deposit / Exit Gas**: Incur standard Ethereum L1 gas fees to submit deposit or escape transactions to `ZkApiVault.sol`.
- **Metered Usage**: Charged strictly in whole gwei based on exact OpenRouter token rates. Model lease allowances are capped at $1.00 to $6.00; unused funds are credited back to the private note.

---

## 10. Concrete Integration Plan for `kind: "zkapi"` in this Codebase

### Settings Shape
Add a new model option in `examples/app_settings.json` and `examples/app_settings.cloud.json`:

```json
{
  "id": "zkapi-gemini",
  "label": "Gemini 2.0 Flash via zkAPI (Open Anonymity)",
  "kind": "zkapi",
  "base_url": "http://127.0.0.1:8787/v1",
  "model": "google/gemini-2.0-flash",
  "timeout_seconds": 180
}
```

Or for direct ticket redemption:

```json
{
  "id": "zkapi-gemini",
  "label": "Gemini 2.0 Flash via zkAPI (Open Anonymity)",
  "kind": "zkapi",
  "base_url": "https://openrouter.ai/api/v1",
  "model": "google/gemini-2.0-flash",
  "ticket_env": "ZKAPI_TICKET",
  "timeout_seconds": 180
}
```

### Secret Handling Rules
- Tickets, keys, or note secrets **MUST NEVER** be placed in `app_settings.json` (enforce existing `key_in_settings_file` check).
- Secrets must be supplied via an environment variable (e.g. `ZKAPI_TICKET` or `ZKAPI_TICKETS_FILE`) or a local file outside git.
- Any loaded secret strings must be registered in `AppSettings.all_secrets` so they are automatically scrubbed from logs, exceptions, `hello` messages, and egress records.

### Code Files to Modify (Step 2)
1. `src/access_layer/app/session.py`:
   - Extend `_MODEL_OPTION_KEYS` to permit `ticket_env` / `ticket_file` if direct ticket mode is used.
   - Update `_parse_model_options` to accept `kind in ("local", "cloud", "zkapi")`.
   - Treat `kind == "zkapi"` as an eligible cloud model option for `cloud_opts` (for `cloud_model_default`, fallback planning, and cloud reader).
   - In `_get_llm_client`, instantiate `make_llm` pointing to the loopback daemon URL, or wrap it with an ephemeral key lease provider.
   - Append zkAPI ticket values into `all_secrets`.
2. `src/access_layer/bridge/server.py`:
   - In `_sanitize_model_options`, allow `kind == "zkapi"`.
   - In prompt validation, accept `kind == "zkapi"` for the `cloud_model` field.
3. `src/access_layer/app/egress.py`:
   - In `record_model`, detect if the model kind is `zkapi`.
   - Mark egress host as `Open Anonymity zkAPI` and record that prompts were transmitted unlinkably without user identity.
4. `web/src/types.ts`, `web/src/bridge.ts`, `web/src/state.ts`, `web/src/ComposerPanel.tsx`:
   - Update `ModelOption.kind` type union to include `"zkapi"`.
   - Include `"zkapi"` in the Cloud Model dropdown options.
5. `README.md`:
   - Add a row in the provider comparison table comparing the standard Gemini API key against zk-API / Open Anonymity.
6. `tests/test_zkapi.py` (New test file):
   - Test settings parsing with `kind: "zkapi"`.
   - Test that tickets never leak into `hello`, logs, or egress records.
   - Test consent prompt (`cloud_planner_ask`) still displays for zkAPI calls.
   - Test failure behavior: if zkAPI server is down or credits are exhausted, the request fails with a clear refusal; it **never** silently falls back to the standard Gemini key.

---

## 11. Open Questions for the Team Lead

1. **Ticket Credential Format**:
   In what format are the purchased zk-API credits held?
   - Option A: An alphanumeric ticket redemption code (e.g. `WTWz...`).
   - Option B: A JSON file exported from OA Chat (e.g. `tickets.json` containing Privacy Pass tokens).
   - Option C: An on-chain native ETH deposit into `ZkApiVault.sol`.
2. **Execution Method**:
   Should the access layer:
   - Rely on a local daemon (`zkapi-clientd` on port 8787 or `oa-clientd` on port 8797), which keeps the product codebase 100% Python standard library with zero external dependencies?
   - OR use an in-process Python ticket redemption helper calling OA station endpoints?
   *(Recommendation: Daemon mode is cleanest and mirrors how local RPC nodes and Helios are handled).*
3. **Refusal on Exhaustion**:
   Confirmed: When zkAPI credits are exhausted or the endpoint is unreachable, the system must issue an immediate refusal (`zkapi_exhausted` or `zkapi_unreachable`) and must not fall back to Gemini without explicit user action.

---

## 12. Redeeming a ticket code without `privacypass-py` (29 Nov 2026)

`oa-sdk`'s code-redemption path (`oa.add_tickets`) imports `privacypass_py`. Open Anonymity never
published that module to PyPI, and the `privacypass-py` name on PyPI is a malicious package
(GHSA-45w4-c62g-5g5v). **Never install `privacypass-py` or `oa-sdk[blind-signatures]`.**

`src/access_layer/app/oa_tickets.py` replaces that path using only the standard library. It follows the
OA web app (`OpenAnonymity/oa-chat`, MIT licence: `chat/application/ticketCodeRedeemer.js`,
`chat/services/privacyPass.js`):

- `GET https://org.openanonymity.ai/api/ticket/issue/public-key`: RSASSA-PSS SPKI; `key_id` = SHA-256 of it.
- One blinded request per ticket. **The ticket count is the last 4 hex digits of the code.**
  Each request is a 259-byte RFC 9578 `TokenRequest` (`0x0002 || key_id[-1] || blinded_msg`), base64url
  with `=` padding (348 characters). Blind RSA is RSABSSA-SHA384-PSS-Deterministic (salt 48).
- `POST https://org.openanonymity.ai/api/alpha-register` with
  `{"credential": code, "blinded_requests": [[i, b64], ...], "expected_key_id": key_id}`.
- The TokenChallenge copies the web app's exact bytes, so our tickets look like browser tickets.
- The blinding secrets are saved to `<out>.pending.json` (mode 0600) before the single-use code is sent.
  Re-running the same command finishes a redemption that was cut off.
- Every signature is checked against the issuer key before a ticket is saved.

```
PYTHONPATH=src .venv/bin/python -m access_layer.app.oa_tickets <code-or-?tickets=-link> --out .zkapi_tickets.json
```

Then set `ZKAPI_TICKETS_FILE` to that file. Spending tickets (`/api/request_key`) is done by the same
module (`request_unlinkable_key`), so `oa-sdk` is no longer used at all and `requirements-zkapi.txt` is gone.
The model must be on `https://org.openanonymity.ai/chat/model-tickets`: `google/gemini-2.0-flash` is not
(use `google/gemini-2.5-flash`, 1 ticket). A ticket signed by a retired issuer key is refused with
`TICKET_KEY_INVALIDATED`; those tickets are archived as `invalidated` and the next ones are tried.

Checked live on 29 Nov 2026: a made-up code gets `400 Invalid code: Code not found or expired`, not the
earlier 422 schema error. The code `...0002` we were given returned `409 CODE_REDEEM_REQUEST_MISMATCH`
("already committed for a different blinded batch"): it had already been redeemed, most likely by opening
the link in a browser. Those tickets are in that browser's OA wallet. To move them here, use
"Split tickets into a ticket code" in the OA web app's right panel, copy the new code (do not open its
link), and redeem it with the command above.

**End-to-end run, 29 Nov 2026 (passed):** a fresh 1-ticket code split from the web app was redeemed with
`oa_tickets.py` (signature verified, file mode 0600). `ZkApiLlm` then spent the ticket for an OpenRouter
key (`sk-or-...`, 20-minute lease) and `google/gemini-2.5-flash` answered a test prompt in 6.5 s. The ticket
moved to `archived` with status `consumed`. No `oa-sdk` and no `privacypass-py` were installed.
