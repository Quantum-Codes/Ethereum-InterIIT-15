# zk-API (Open Anonymity) Findings, `oa-sdk` Gaps & Next Steps

**Date:** 29 Nov 2026

> **CRITICAL SECURITY WARNING — DO NOT INSTALL `privacypass-py` FROM PyPI**
> The package `privacypass-py` on PyPI is a **malicious data-exfiltration package** (tracked under advisory `GHSA-45w4-c62g-5g5v`), **not** an official Open Anonymity or Privacy Pass library. Never run `pip install privacypass-py` or `pip install 'oa-sdk[blind-signatures]'`.
> Likewise, `privacypass` on PyPI (`SergeBakharev/privacypass`) implements legacy Cloudflare v1 P-256 VOPRF tokens, **not** RFC 9578 Type `0x0002` RSA-PSS blind signatures, and cannot be used here.

---

## 1. Where Things Stand Right Now

The zk-API integration has two distinct network stages:

1. **Stage 1 — Ticket Issuance / Code Redemption (`ticket_code` → `tickets.json`)**:
   Exchanges a 24-character Open Anonymity code (e.g. from `?tickets=<24-char-code>`) plus blinded Privacy Pass token requests for blind-signed `finalized_ticket` tokens stored locally in `.zkapi_tickets.json`.
   - **Status:** Pure-Python cryptography and UI/backend plumbing are built, but live redemption against `https://org.openanonymity.ai/api/alpha-register` currently returns `HTTPException: Failed to issue tickets` pending verification of the exact endpoint URL and outer payload shape used by `chat.openanonymity.ai`.

2. **Stage 2 — Ephemeral Key Lease & Inference (`tickets.json` → `/api/request_key` → OpenRouter)**:
   Sends `Authorization: InferenceTicket token=<finalized_ticket>` via `oa.request_unlinkable_key()` to obtain a short-lived (~20 min) unlinkable OpenRouter API key, then calls `https://openrouter.ai/api/v1/chat/completions`.
   - **Status:** Built and unit-tested in [session.py](file:///home/O-tech477/Desktop/Ethereum-InterIIT-15/src/access_layer/app/session.py) (`ZkApiLlm`), including secret redaction, egress labelling (`Open Anonymity zk-API`), OpenRouter model ID `google/gemini-2.0-flash-001`, and automatic fallback to a configured standard `cloud` API key if zk-API tickets are missing, exhausted, or unreachable.

---

## 2. Why `oa-sdk` Does Not Work Out of the Box

Inspecting `.venv/lib/python3.13/site-packages/oa_sdk/` (pinned at commit `2529156e46137b716de05484ab0056aaa54a5294` in [requirements-zkapi.txt](file:///home/O-tech477/Desktop/Ethereum-InterIIT-15/requirements-zkapi.txt)) revealed three concrete issues in `oa-sdk`'s ticket-code redemption path (`oa.add_tickets`):

1. **No Python blind-signature implementation in `oa-sdk`**:
   - In `oa_sdk/tickets/issuer.py`, `PrivacyPassTokenClient.__init__` simply runs `import privacypass_py`.
   - Open Anonymity never published their internal Rust/PyO3 `privacypass_py` wheel to PyPI, and the `privacypass-py` name on PyPI was squatted by malware.
2. **Outdated `/api/alpha-register` request schema**:
   - `oa-sdk`'s `TicketIssuerService.redeem_code()` sends only:
     ```json
     {
       "credential": "<24-char-code>",
       "blinded_requests": [[0, "<b64>"], [1, "<b64>"]]
     }
     ```
   - Open Anonymity's live server rejects this with HTTP 422 `Validation error`: `'loc': ['body', 'expected_key_id'], 'msg': 'Field required'`.
3. **Hardcoded issuer base URL (`https://org.openanonymity.ai`)**:
   - `oa_sdk/constants.py` hardcodes `DEFAULT_ORG_API_BASE = "https://org.openanonymity.ai"`.
   - Meanwhile, [docs/ZKAPI_NOTES.md](file:///home/O-tech477/Desktop/Ethereum-InterIIT-15/docs/ZKAPI_NOTES.md#L91) records `https://org-live.openanonymity.ai` as the live Ticket Issuer, and split-ticket share links (`https://chat.openanonymity.ai/?tickets=<24-char-code>`) are generated on `chat.openanonymity.ai` via `/api/split_tickets`.

*(Note: Stage 2 — `oa.request_unlinkable_key()` in `oa_sdk/keys.py` — does **not** import `privacypass_py`; it is pure HTTP and only reads already-finalized strings from `tickets.json`.)*

---

## 3. What Was Built & Verified in This Repo

1. **Pure-Python RFC 9578 Type `0x0002` Privacy Pass Client** ([privacypass.py](file:///home/O-tech477/Desktop/Ethereum-InterIIT-15/src/access_layer/app/privacypass.py)):
   - Uses **only Python's standard library** (`hashlib`, `hmac`/`secrets`, `base64`, `struct`, `math`, `uuid`) — zero external packages.
   - Verified against the live `GET https://org.openanonymity.ai/api/ticket/issue/public-key` response:
     - ASN.1 DER SPKI parser produces `SHA-256(spki_der) == 9886af4a2bd4ac779dea97de79e830ee86ec203ec9523b12e7565de60a45f5fe`, matching the server's `key_id` byte-for-byte.
     - Parses 2048-bit RSA modulus (`e = 65537`) and `id-RSASSA-PSS` `saltLength = 48` (`RSABSSA-SHA384-PSS-Deterministic`, RFC 9474).
     - Verifies the issuer's blind signature locally via `EMSA-PSS-VERIFY` before accepting any finalized ticket.
2. **UI + Bridge + Session Plumbing**:
   - [SetupPanel.tsx](file:///home/O-tech477/Desktop/Ethereum-InterIIT-15/web/src/components/SetupPanel.tsx): Always surfaces **Gemini 2.0 Flash via zkAPI (Open Anonymity)** (`zkapi-gemini`, default OpenRouter model ID `google/gemini-2.0-flash-001`) in **Settings → AI Model Engine** with a **Ticket code** input.
   - [server.py](file:///home/O-tech477/Desktop/Ethereum-InterIIT-15/src/access_layer/bridge/server.py): Added `"ticket_code"` to `_SETUP_KEYS`.
   - [session.py](file:///home/O-tech477/Desktop/Ethereum-InterIIT-15/src/access_layer/app/session.py):
     - Extracts the 24-char code if a full `?tickets=...` URL is pasted.
     - Injects `"expected_key_id"` from `/api/ticket/issue/public-key` into `/api/alpha-register`.
     - Saves redeemed tickets to `.zkapi_tickets.json`, writes `ZKAPI_TICKETS_FILE` to `.env`, and registers ticket secrets for log/egress redaction.
     - Automatically falls back to a configured `kind: "cloud"` API key (`gemini-flash`) if zk-API tickets are missing, exhausted, or unreachable.

### Why `/api/alpha-register` Still Returned `Failed to issue tickets`
Mathematically, RSA blinding computes $\text{blinded\_msg} = m \cdot r^e \bmod n$ for a uniformly random $r \in \mathbb{Z}_n^*$, which is **information-theoretically indistinguishable from a random 2048-bit integer mod $n$**. During `/api/alpha-register`, the server **cannot** inspect `TokenChallenge`, `nonce`, or PSS salt encoding. Therefore, `Failed to issue tickets` can only come from one of three outer checks:
1. **Single-use code already consumed by the browser**: Opening `https://chat.openanonymity.ai/?tickets=<24-char-code>` in a browser immediately triggers `autoRedeem: true` on `chat.openanonymity.ai` and burns that code into the browser's storage. Any later attempt to redeem the same code fails.
2. **Different redemption URL / issuer host** for `split_tickets` codes (e.g. `https://org-live.openanonymity.ai` or `https://chat.openanonymity.ai/api/...` instead of `https://org.openanonymity.ai/api/alpha-register`).
3. **Outer `TokenRequest` byte/encoding convention** (e.g. 259-byte RFC 9578 `0x0002 || truncated_key_id || blinded_msg` vs raw 256-byte `blinded_msg`, or padded Base64 vs unpadded Base64URL).

---

## 4. What Needs to Be Checked & How to Check It

### Check A — Inspect Live Code Redemption in Browser DevTools (Recommended, 1 minute)
1. Generate a fresh split-ticket code/link on `chat.openanonymity.ai` — **do not open the `?tickets=...` link yet**.
2. Open a new browser tab (or incognito window), open **DevTools (`F12`) → Network**, filter by **Fetch/XHR**, and enable **Preserve log**.
3. Now navigate to `https://chat.openanonymity.ai/?tickets=<your-new-code>` and watch the network requests as it auto-redeems:
   - **Check 1 (Public Key URL):** Confirm which host `/api/ticket/issue/public-key` is fetched from (`org.openanonymity.ai`, `org-live.openanonymity.ai`, or `chat.openanonymity.ai`).
   - **Check 2 (Redemption POST URL):** Confirm the exact path & host of the `POST` request that sends the code (e.g. `/api/alpha-register` or another `/api/...` route).
   - **Check 3 (Redemption Request Payload):** Inspect the JSON request body keys and one `blinded_requests` item:
     - Are items `[index, "<string>"]` or `{"blinded_request": ...}`?
     - What is the character length of `<string>`?
       - `346` chars (no `=`) or `348` chars (ending in `==`) → **259-byte** RFC 9578 `TokenRequest` (`0x0002 || trunc_kid || 256-byte blinded_msg`).
       - `342` chars (no `=`) or `344` chars (ending in `=`) → **256-byte** raw `blinded_msg` without the 3-byte RFC 9578 header.
     - Does `<string>` contain `+`/`/` (standard Base64) or `-`/`_` (Base64URL)?
4. Send one test message in `chat.openanonymity.ai` and check the **Network** tab for the key-lease `POST` (e.g. `/api/request_key`):
   - Confirm the host URL and `Authorization: InferenceTicket token=<...>` header length/encoding.

### Check B — Export Already-Redeemed Tickets Directly from Browser Storage (Workaround / Immediate Test)
Since opening `?tickets=<code-you-already-tested>` in your browser already redeemed valid tickets into `chat.openanonymity.ai`:
1. On `https://chat.openanonymity.ai`, open **DevTools (`F12`) → Application** → check **Local Storage** and **IndexedDB** under `https://chat.openanonymity.ai`.
2. Look for objects containing `"finalized_ticket"` (with `"blinded_request"`, `"signed_response"`, `"created_at"`).
3. Save them into a local file (outside git, e.g. `.zkapi_tickets.json`) in the shape `oa-sdk` expects ([oa_sdk/tickets/parser.py](file:///home/O-tech477/Desktop/Ethereum-InterIIT-15/.venv/lib/python3.13/site-packages/oa_sdk/tickets/parser.py#L58-L67)):
   ```json
   {
     "data": {
       "tickets": {
         "active": [
           {
             "finalized_ticket": "<paste-finalized_ticket-string-here>",
             "status": "active"
           }
         ],
         "archived": []
       }
     }
   }
   ```
4. Set `ZKAPI_TICKETS_FILE="/absolute/path/to/.zkapi_tickets.json"` in `.env` and restart the backend — Stage 2 (`ZkApiLlm` → `oa.request_unlinkable_key` → OpenRouter `google/gemini-2.0-flash-001`) can then be tested immediately without touching `/api/alpha-register`.

---

## 5. What to Do Once Checked

1. **Update Issuer Host / Endpoint (if different from `https://org.openanonymity.ai/api/alpha-register`)**:
   - Update `pk_url` and `reg_url` in `_redeem_zkapi_ticket_code()` in [src/access_layer/app/session.py](file:///home/O-tech477/Desktop/Ethereum-InterIIT-15/src/access_layer/app/session.py#L2350-L2378) (and pass `OAConfig(org_api_base=...)` into `oa.request_unlinkable_key` in `ZkApiLlm._acquire_key()` if `/api/request_key` also uses `org-live.openanonymity.ai`).
2. **Match `TokenRequest` Byte Length & Base64 Alphabet** (if Check A.3 differs):
   - In [src/access_layer/app/privacypass.py](file:///home/O-tech477/Desktop/Ethereum-InterIIT-15/src/access_layer/app/privacypass.py#L276-L286), adjust `token_request` (259 bytes vs 256 bytes) and `_b64url_encode` (padded vs unpadded, standard vs URL-safe) to match Check A.3.
3. **Test End-to-End with an Unopened Ticket Code**:
   - Generate a fresh ticket code on `chat.openanonymity.ai`, **do not open the URL in the browser**, paste the 24-char code into **Settings → AI Model Engine → Gemini 2.0 Flash via zkAPI (Open Anonymity) → Ticket code**, click **Save setup**, and run a prompt.
4. **Verify Fallback**:
   - Confirm that with `gemini-flash` API key also set, exhausting or removing `.zkapi_tickets.json` automatically logs `"zk-API unavailable (...); falling back to Gemini Flash (cloud)"` and completes the request cleanly.
