# REDTEAM_G — Local leakage (read-only audit, 2 Dec 2026)

First read `D:\Code\0 InterIIT Ethereum\redteam_scratch\BRIEF_COMMON.md` (rules, paths, invariants, output format).
Your letter is **G**. Write findings to `D:\Code\0 InterIIT Ethereum\redteam_scratch\findings\G.md`.
Repro scripts go in `D:\Code\0 InterIIT Ethereum\redteam_scratch\repro\G\`. Do not edit repo files.

## Question
What does someone with read access to the user's files (another local user, a backup, malware with file read, or a
teammate who is sent a run record or log for debugging) learn? List what is written to disk, where, and whether it
is scrubbed. Then check each claim of the security invariant 6 ("secrets stay local: keys, PIN hash, ticket key in
OS keystore; logs, run records and the egress panel are scrubbed").

## Files to trace
- `src/access_layer/app/run_record.py`, `core/approval_record.py` (approvals_record.json), `app/egress.py`,
  `app/secrets_store.py` (OS keystore and any headless/file fallback; file permissions; what happens when keyring
  is missing), `app/oa_tickets.py` (AES-GCM ticket file, key location, nonce reuse, AAD), `app/session.py`
  (grep `open(`, `write`, `json.dump`, `logging`, `print`), `bridge/server.py` (request logging; does it log bodies?),
  `screening/secret_scanner.py` (what the scrubber catches and what it misses: seed phrase of 12/24 words,
  private key without 0x, xprv, API keys of OpenRouter `sk-or-`, Tavily `tvly-`, keys split by spaces).
- OCR/PDF rendering temp files: `visibility/ocr.py`, `visibility/pdf_visibility_filter.py` (tempfile? deleted on error?).
- Page side: `web/src/state.ts`, `web/src/bridge.ts`, `web/src/App.tsx` — grep `localStorage`, `sessionStorage`,
  `indexedDB`, `navigator.clipboard`, `console.log`. What persists in browser storage (addresses, chat history, PIN?).
- Example/default paths in `examples/*.json` and `src/access_layer/app/__main__.py` (where are logs/run records written by default?).

## PoCs (local only)
- Feed `secret_scanner` / the run-record scrubber strings it should catch and check which slip through (fake values
  only: the Anvil test key `0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80`, the Anvil test mnemonic
  `test test test test test test test test test test test junk`, made-up `sk-or-v1-...`, `tvly-...`).
- Build a run record in a test (look at `tests/` for how run records are produced) for a request that contains a
  pasted address, a document and a contact; list every field that holds raw user data.
- Check whether a failed/stopped run, an exception traceback, or the bridge's error responses write unscrubbed data.

Report only verified issues; list what held. Keep the findings file under 2000 words.
