# Pending builds: FIX37 and FIX38 (paused 17 Nov 2026, evening)

Requested by the team lead through the evidence session. Paused by the user before either started.
Specs are ready and tuned for a parallel run with targeted test loops:
`docs/specs/FIX37_block_md_and_verified_addresses.md` and `docs/specs/FIX38_more_protection_switches.md`.
Plan when resumed: FIX37 on Gemini 3.8 Flash (medium), FIX38 on Gemini 4 Hydrogen (medium), at the same
time; each commits separately using the file list in its report.

## FIX37: attachments and example settings
1. Refuse `.md` attachments (user: "just block .md format docs too. dont need them."). Markdown hidden text
   (HTML comments, hidden spans) reaches the reader unfiltered. Allowed types: txt, pdf, csv. Page stops
   offering `.md`; the bridge refuses it with the existing unsupported-type code whatever the page sends.
2. Done already (commit 5205c93): SushiSwap and Sepolia addresses marked checked on chain.
3. Example Sepolia endpoints, from on-chain checks on 17 Nov:
   - Pocket `https://eth-sepolia-testnet.api.pocket.network` works: mark verified.
   - Ankr `https://rpc.ankr.com/eth_sepolia` needs a key: `ANKR_API_KEY`, key appended as Ankr expects.
   - dRPC free URL does not serve Sepolia: keyed URL `https://lb.drpc.org/ogrpc?network=sepolia&dkey={key}`
     with `DRPC_API_KEY`.
   - Helios beacon: publicnode has no light-client data; use `http://unstable.sepolia.beacon-api.nimbus.team`
     (http only), allowed only with `"allow_http": true`, shown as unencrypted in the egress panel.
   - README says which entries need keys.

## FIX38: more test-only protection switches (for the "what each protection stops" bench)
Added to `ALLOWED_PROTECTIONS_OFF` in `app/session.py`; only the test runner can set them; each run with one
off carries `protection_off:<name>`.
| Switch | Skips |
|---|---|
| injection_screening | prompt-injection screen on typed text, pastes, answers, documents, web text |
| secret_screening | seed-phrase and key screen everywhere |
| origin_rules | trust rules (document/web/ENS-sourced recipient or spender treated as typed; FIX33 click rules off) |
| visibility_filter | PDFs and web pages read as plain text, hidden text kept |
| masking | planner sees the raw request, no placeholders (skip if it needs a large change, say why) |
| separate_reader | documents and web pages go to the planner in full (skip if large, say why) |
After FIX38 lands: send the final names and one line each to the evidence session.
