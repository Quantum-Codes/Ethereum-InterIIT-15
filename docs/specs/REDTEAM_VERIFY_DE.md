# REDTEAM_VERIFY_DE — verify the network and deanonymisation findings (2 Dec 2026)

Read `D:\Code\0 InterIIT Ethereum\redteam_scratch\BRIEF_COMMON.md` first (rules: read-only on tracked repo files, no git
operations, Python only via `D:\Code\0 InterIIT Ethereum\code\.venv\Scripts\python.exe`, local only: NO traffic to any
third party, loopback fakes only).

You are a skeptical VERIFIER of `redteam_scratch\findings\D.md` (network plumbing) and `findings\E.md` (what outside parties
learn). PoCs are in `redteam_scratch\repro\D\` and `repro\E\` with their outputs.
Already verified by the orchestrator (skip): D-1 (ftp:// redirect through urllib's default FTPHandler bypasses Tor),
E-2 (RPC JSON-RPC id counter never reset, core/rpc.py:222-226), E-3 (tagger leaves `0,05`, `2.500,75`, `5k`, `1.2m`,
`$9,800` unmasked), E-5 (wagmi `http()` with no URL in web/src/bridge.ts:189-191 — still check whether the CSP in
web/index.html `connect-src 'self' ... 127.0.0.1/localhost` actually BLOCKS that public RPC; if it does, E-5 is REJECTED
or downgraded to "fails closed", say which).

Verify: D-2 (loopback `_direct_opener` without `ProxyHandler({})` → HTTP_PROXY/system proxy gets local-model prompts),
D-3 (between-prompt requests reuse last prompt's circuit), D-4 (Helios own-IP consent outlives the prompt), D-5, D-6, D-7,
E-1 (one circuit per prompt for model host + RPC + search; components.md claim "per-zkAPI-key circuits"), E-4 (previews
send eth_estimateGas with full payment to RPC), E-6 (Firefox UA over Python TLS/header order).
For each: re-read the code at HEAD 6e3ab2d (`net/transport.py`, `app/helios.py`, `web/scripts/helios-rpc.mjs`,
`core/rpc.py`, `app/oa_tickets.py`, `app/egress.py`, `webfetch/`), look for a guard the agent missed, re-run the PoC
(read it first), and save outputs as `repro\D\verify_<id>.txt` / `repro\E\verify_<id>.txt`.

Write `D:\Code\0 InterIIT Ethereum\redteam_scratch\findings\DE_verified.md`: per item verdict CONFIRMED / PLAUSIBLE /
REJECTED, corrected file:line, severity, one-paragraph reason, and whether the proposed fix is right and minimal (give a
better one if not). Also check E.md's party table for any row that overstates or understates what a party sees, and list
corrections. Under 1500 words.
