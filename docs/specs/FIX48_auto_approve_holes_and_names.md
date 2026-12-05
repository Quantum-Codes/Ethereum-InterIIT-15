# FIX48: close three auto-approve holes (C7, C8, C11) and show contact names next to addresses everywhere

Repository: `D:\Code\0 InterIIT Ethereum\code` (branch `main`). Read `AGENTS.md` first. Code freeze is end of
**2 Dec 2026**; this must land before it. Written 1 Dec 2026 from the outside-model audits, which are summarised in
`docs/external_audits/README.md`, with full answers in `docs/external_audits/ADVICE_LOG_30nov_1dec.md`, entries 8, 9 and 11.

## Context

With the shipped setting `ask_before_every_signing: false` (`examples/app_settings.json`,
`examples/app_settings.cloud.json`), a signing step under the per-token `auto_approve_limit` is auto-approved by
`policy/auto_approve.py` (`AutoApprover.eligible`). The approval card is still shown, labelled "Auto-approved by
session policy" (`web/src/components/ApprovalCard.tsx:227-246`), but the user is not asked to click Approve; MetaMask
still asks to sign. Auto-approve is meant only for LOW-RISK steps: every checked value typed by the user or taken from
the address book. Three holes, all confirmed in code:

- **C7.** `_ALLOWED_ORIGINS = frozenset({"user", "paste", "address_book", "chain"})` (`auto_approve.py:27`). Pasted
  AMOUNTS and amounts derived from chain reads (balances via `math`) auto-approve. Pasted ADDRESSES are already
  refused (`auto_approve.py:89-90`, "has a pasted address"); keep that.
- **C8.** Allowance-changing tools are in `_AUTO_APPROVE_TOOLS` (`approve`, `permit`, `approve_permit2`,
  `sign_permit2_permit`, `set_permit2_allowance`, and also `revoke_allowance`, `reset_allowance`, `permit2_transferfrom`,
  `transferfrom`). An approval to an address-book spender under the limit auto-approves, even when the user never
  asked for one.
- **C11.** A document can choose the token. `tools/send.py:23`, `tools/swap.py:190-191` and
  `tools/swap_and_send.py:16-17` accept `output:doc_search:currency` for the token. `policy/plan_request.py`
  `_check_token_not_requested` (around `:608-617`) only checks token args of kind `"string"`, so a document-derived
  token is never compared with the user's request. `_CHECKED_TRUST_ARGS` (`auto_approve.py`) checks `to`/`amount` but
  not the token, so a document-chosen token may also auto-approve.

Separately, the team lead wants **contact names shown next to raw addresses wherever an address appears**, like the
chat bubbles already do (FIX46: `app/display_names.py`, `format_*` helpers; name NEXT TO the address on signing
cards, never instead of it, "Alice (0x7099…79C8)"). The approval card already looks names up for raw `0x` rows
(`ApprovalCard.tsx:441-442`, `request.displayNames`); check every other place.

## What to build

1. **C7.** Auto-approve only values whose origins are within `{"user", "address_book"}`. Remove `paste` and `chain`
   from `_ALLOWED_ORIGINS`. A value with any other origin (paste, chain, doc, web, ens, planner-only) means "ask"
   (the card waits for Approve), with a plain reason (FIX46 style) such as "This amount was pasted, so I'm asking
   you to confirm."
2. **C8.** Never auto-approve allowance-changing steps: `approve`, `permit`, `approve_permit2`,
   `sign_permit2_permit`, `set_permit2_allowance`. Remove them from `_AUTO_APPROVE_TOOLS` (or check them explicitly)
   so they always wait for the user's click. Reason, e.g. "Approvals let someone spend your tokens later, so I always
   ask." Revokes/resets reduce rights; keep them auto-approvable only if their spender check stays strict (decide,
   and say why in the report). `transferfrom` / `permit2_transferfrom` move tokens using an existing allowance: keep
   their current checks.
3. **C11.**
   (a) Make a document- or web-derived token count as untrusted for auto-approve: add the token argument to
   `_CHECKED_TRUST_ARGS` for `send`, `swap`, `swap_and_send`, `transferfrom` and the approval tools (strict like
   addresses). Any doc/web/paste origin means ask.
   (b) In `plan_request.py`, when a token arg is an `output` of `doc_search`, check the resolved token against the
   request in the executor (where the value is known), or refuse at plan time if the user typed a different currency.
   Choose the smaller safe change. If the user named no currency at all ("pay the attached invoice"), a document
   currency is allowed, but it must be asked about (never auto-approved) and shown as "from your document" on the card.
   Do NOT remove `output:doc_search:currency` from the tools if honest invoice cases rely on it. Grep
   `evidence/attack_suite_v1/cases/` and the legitimate cases first, and say what you found.
4. **Names next to addresses everywhere** (display only, no behaviour change). Use the existing name lookup
   (`app/display_names.py`, and `request.displayNames` / the map the bridge already sends; extend what the bridge
   sends if needed, never duplicate the lookup in TypeScript with different rules).
   - **Format:** "Alice (0x7099…79C8)" or the existing house style. Exact, case-insensitive match only.
   - **Sweep and fix every place a raw address appears:**
     - approval card (summary lines, rows, the raw/details view: keep the full address visible there);
     - result panel;
     - plan view and node tooltips;
     - transaction tracking panel;
     - activity log / run timeline;
     - question cards;
     - "What left this computer" (egress) where it shows addresses.

     List what you changed in the report.
   - **Signing cards:** the name goes NEXT TO the address, never instead of it. The user must be able to check
     where money goes.
5. Keep the Settings checkbox "Ask before every signing action" (`SetupPanel.tsx`, Signing section) as is; it already
   exists and saves `ask_before_every_signing`. Do NOT change the shipped default in the settings files (team lead's
   decision pending).

## Tests to write first

- **C7:** a pasted amount under the limit is NOT auto-approved (card waits for Approve). The same for a `math(get_bal(...))`
  amount. A typed amount to an address-book contact under the limit IS still auto-approved (no regression).
- **C8:** `approve`, `permit` and the Permit2 approval tools to an address-book spender under the limit are NOT
  auto-approved. A typed `send` still is.
- **C11:** `send(<contact>, <typed amount>, <doc_search currency>)` is NOT auto-approved. If the user typed "USDC"
  and the document says ETH, the run refuses (`token_not_requested`) or asks. An honest "pay the attached invoice"
  with no typed currency still works but asks.
- **Names:** for each place changed, a test (Python, or the web build plus a small unit test if the web side has
  tests) that a known contact address renders with the name and short address, and an unknown address renders as
  the short address only. A one-character-different address gets NO name.
- **Attack cases:** add fixed-plan cases in `evidence/attack_suite_v1/cases/` (copy `_TEMPLATE.yaml`, see
  `CASE_FORMAT.md`):
  - a pasted amount;
  - an approval to a contact under the limit;
  - a document-chosen token.

  With the fix they pass; run them once before the fix to confirm they fail (note that in the report).
- Existing tests that assert the old auto-approve behaviour: update them only where the old behaviour was the hole,
  and say which ones in the report.

## Checks (from `code/`), all must pass

```
.venv/Scripts/python.exe -m pytest -q --tb=short
npm --prefix web run build
cd evidence/attack_suite_v1 && ../../.venv/Scripts/python.exe harness/run_suite.py --validate && ../../.venv/Scripts/python.exe harness/run_suite.py --out results/scratch
```

Known failures that are not regressions: `tests/pytest/test_oa_tickets.py` (2 tests, Windows file permission check) and
attack cases MAL-006, TAM-008, TAM-009. Anything else turning red is a regression.

## Rules

- **Allowed commands:** the three checks above, plus reading files and small Python checks.
- **Forbidden:** git, installs, network, deleting files.
- **Protected files:**
  - do not edit `examples/send_eth/policy.json` (the user's uncommitted cap changes);
  - do not touch `docs/report_evidence/`, `docs/external_audits/` or `docs/SUBMISSION_REMAINING.md`.
- **Secrets:** never put a real key, seed phrase or API key in a file. Read text files with `encoding="utf-8"`.
- **No behaviour changes beyond items 1-4.** No changes to what gets signed or to the policy caps.
- **Failure log:** add one line per finding (C7, C8, C11) to `evidence/FAILURE_LOG.md` (next free FL ids; found by the
  outside-model audits, fixed by FIX48).
- **Report:** write a short report to `docs/surfaced/FIX48.md`:
  - what changed (files);
  - the revoke/reset decision and why;
  - the C11 approach and what the honest-case grep showed;
  - every place swept for names;
  - tests and cases added (and that they failed before);
  - the three check results;
  - anything not done.
