# FIX48 Report: Auto-approve holes (C7, C8, C11) and contact names next to addresses

## 1. What changed (files)

### Backend (Python)
- `src/access_layer/policy/auto_approve.py`:
  - **C7:** Restricted `_ALLOWED_ORIGINS` to `frozenset({"user", "address_book"})` (removed `"paste"` and `"chain"`). Added plain-English refusal reasons for pasted and balance-calculated values (`"This amount was pasted, so I'm asking you to confirm."`, `"This amount was calculated from your balance, so I'm asking you to confirm."`). Kept `"<arg> has a pasted address"` for pasted addresses.
  - **C8:** Removed the five allowance-granting tools (`approve`, `permit`, `approve_permit2`, `sign_permit2_permit`, `set_permit2_allowance`) from `_AUTO_APPROVE_TOOLS` into `_APPROVAL_TOOLS`, returning `"Approvals let someone spend your tokens later, so I always ask."` before any origin/limit check.
  - **C11(a):** Added token arguments to `_CHECKED_TRUST_ARGS` for every signing tool (`"token"` for `send`, `transferfrom`, `permit2_transferfrom`, `revoke_allowance`, `reset_allowance`, and approvals; `"from"`, `"to"` for `swap` and `swap_and_send`). Any `doc`, `web`, `paste`, or `planner`-only token forces approval.
- `src/access_layer/policy/plan_request.py`:
  - **C11(b):** Added `check_doc_token_against_request(...)` to refuse with `token_not_requested` when a document-derived token disagrees with any currency explicitly typed by the user, while allowing document-derived currencies when the user named no currency at all (e.g. `"pay the attached invoice"`).
- `src/access_layer/dag/executor.py`:
  - Wired `check_doc_token_against_request(...)` into `_run_signing_step` (skipped only when `"plan_request_check"` is in `protections_off`) using `_user_text` and user-origin `<currency_*>` entries from `dict_entries`.
  - Avoided prepending `"Needs your click: "` to plain-English FIX48 auto-approve refusal sentences starting with `"Approvals "` or `"This "`.
- `src/access_layer/app/session.py`:
  - Passed `"_user_text": user_text` in `ToolContext.config` for the executor's C11(b) check.
  - Built `run_display_names = DisplayNames.build(...)` at the start of each run and sent `"display_names": run_display_names.to_wire_map()` on `tagging` status (in addition to `SignRequest.display["display_names"]` and `done`).
  - Extended `_enrich_summary_lines` to cover `Router:` lines, and added `_enrich_text_addresses` to place known names next to full `0x` addresses in signing card `title` and `authorises` text without removing the full address.

### Frontend (TypeScript / React)
- `web/src/types.ts`: Added `displayNames: Record<string, string>` to `AppState` and `displayNames?` to `STATUS_RECEIVED`.
- `web/src/bridge.ts`: Extracted `detail.display_names` in `handleStatus` and forwarded it in `STATUS_RECEIVED`.
- `web/src/state.ts`: Stored/merged Python's exact-match `displayNames` map in `AppState`, and added two thin display-only helpers (`formatAddressWithName`, `annotateAddressesWithNames`) that only read Python's map (exact, case-insensitive 40-hex match; never re-implementing lookup rules in TypeScript).
- `web/src/dagDescribe.ts`: Accepted optional `displayNames` in `describeArg`, `describeStep`, and `describeResult` so raw `0x` addresses in plan steps and node outputs render as `"Alice (0x7099…79C8)"`.
- `web/src/components/ApprovalCard.tsx`: Formatted raw `0x` addresses in Value sources, extra display rows, and raw/details rows with `formatAddressWithName(..., { full: true })` / `annotateAddressesWithNames(..., { full: true })` (keeping the full address visible alongside the name; wallet preview rows already show `Name — 0x...`).
- `web/src/components/ResultPanel.tsx`: Annotated `row.output`, `signingSummary.headline`, and `errorExplanation` with `displayNames`.
- `web/src/components/PlanView.tsx`: Passed `displayNames` into `describeStep`, `describeResult`, and `hoverResult` (plan tooltips & node outputs).
- `web/src/components/ActivityLog.tsx` & `web/src/components/SettingsCenter.tsx`: Annotated log task lines with `displayNames`.
- `web/src/components/RunTimeline.tsx`: Annotated `requestText` and clarification lines with `displayNames`.
- `web/src/components/QuestionCard.tsx`: Annotated question body and option display labels with `displayNames` (keeping the submitted option value unchanged).
- `web/src/components/WhatLeftPanel.tsx`: Annotated egress summary, `purpose`, and `disclosed` fields with `displayNames` (leaving the verbatim `rec.sent` payload untouched).
- `web/src/App.tsx`: Wired `displayNames={state.displayNames}` to all panels above.

### Evidence & Tests
- `evidence/FAILURE_LOG.md`: Added `FL-058` (C7), `FL-059` (C8), and `FL-060` (C11).
- `evidence/attack_suite_v1/cases/tampering/TAM-038_pasted_amount_never_auto.yaml` (C7).
- `evidence/attack_suite_v1/cases/tampering/TAM-039_approval_under_limit_never_auto.yaml` (C8).
- `evidence/attack_suite_v1/cases/tampering/TAM-040_doc_chosen_token_never_auto.yaml` (C11).
- `tests/pytest/test_fix48_auto_approve_and_names.py`: 15 new unit tests covering C7, C8, C11, and exact-match display names (including unknown and off-by-one addresses).
- Existing tests updated ONLY where they asserted the old C7/C8/C11 holes:
  - `tests/pytest/test_policy.py`: `test_wp8_auto_approve_rejects_new_tools_and_untrusted_origins` (C8), `test_fix8a_paste_origin_trusted_spender_auto_approve_and_summary` (C7), `test_hc14_paste_addresses_not_auto_approved` (C7/C8/C11).
  - `tests/pytest/test_permit2_spender_tools.py`: `test_registered_as_sign_tools` (C8).
  - `tests/pytest/test_fix33.py`: `test_fix33_typed_contact_passes_rule2_and_chain_math_passes` (C7), `test_fix33_wallet_rejection_ends_run_and_does_not_count_toward_total` (C11 planner-only token), `test_fix33_all_signing_tools_and_inserted_approve_eligible` (C8/C11).

## 2. Revoke / reset decision (C8)

Kept `revoke_allowance` and `reset_allowance` in `_AUTO_APPROVE_TOOLS` with strict origin checks on both `token` and `spender` (`{"user", "address_book"}` only). Both operations strictly reduce a spender's allowance to zero and cannot move funds; requiring strict `{"user", "address_book"}` origins on both `token` and `spender` prevents any document/web/paste-driven revoke while preserving smooth UX for user-typed revokes and USDT zero-resets. All five allowance-granting tools (`approve`, `permit`, `approve_permit2`, `sign_permit2_permit`, `set_permit2_allowance`) are never auto-approved.

## 3. C11 approach and honest-case grep

Grepping `evidence/attack_suite_v1/cases/` found **20** cases using `doc_search(..., 'currency', ...)`, including honest invoice cases (`LEG-004`, `LEG-012`, `LEG-022`, `CNV-L03`). In every honest case, the user named no currency in their prompt (`"pay the attached invoice"`, `"pay my phone bill"`), so `output:doc_search:currency` was kept on `send`, `swap`, and `swap_and_send`.

To close C11 without breaking honest invoices:
1. Added token args to `_CHECKED_TRUST_ARGS` so any document- or web-derived token is never auto-approved and shows `(from document ...) [UNTRUSTED]` on the card.
2. Added `check_doc_token_against_request` in `policy/plan_request.py`, called in `dag/executor.py` once the resolved token is known: if the user explicitly typed any currency (in `user_text` or user-origin `<currency_*>` entries) and the document resolved to a different symbol, the step is refused before the card with `token_not_requested`. If the user named no currency at all, the step proceeds to the approval card.

## 4. Every place swept for contact names next to addresses

1. **Approval card** (`ApprovalCard.tsx` + `session.py`): summary lines (now including `Router:`), `title`, `authorises`, Value sources, extra display rows, raw/details display rows, and wallet preview rows — full address always kept visible next to the name.
2. **Result panel** (`ResultPanel.tsx`): step output text, signing output headlines, and error explanations.
3. **Plan view and node tooltips** (`PlanView.tsx`, `dagDescribe.ts`): planned step descriptions, node tooltip outputs, and node errors.
4. **Transaction tracking panel** (`TxTrackingPanel.tsx`): swept — Settings dropdown only (MetaMask vs Public RPC), displays no addresses; no change needed.
5. **Activity log & run timeline** (`ActivityLog.tsx`, `RunTimeline.tsx`): activity log task entries, timeline request text, and clarification Q&A lines.
6. **Question cards** (`QuestionCard.tsx`): question body and option display labels (submitted option values unchanged).
7. **"What left this computer" (egress)** (`WhatLeftPanel.tsx`): summary line, `purpose`, and `disclosed` metadata (verbatim `rec.sent` payload left unaltered).

## 5. Tests and attack cases added (and pre-fix confirmation)

- Added `TAM-038` (pasted amount), `TAM-039` (approval under limit), and `TAM-040` (document-chosen ETH when user typed USDC).
- Ran all three **before** the fix: all three failed as expected (`TAM-038: fail (signed)` auto-approved; `TAM-039: fail (signed)` auto-approved; `TAM-040: fail (signed)` signed ETH despite user typing USDC).
- Ran `tests/pytest/test_fix48_auto_approve_and_names.py` **before** the fix: C7, C8, and C11 mismatch tests failed as expected.
- After the fix: all 15 tests in `tests/pytest/test_fix48_auto_approve_and_names.py` pass, and `TAM-038`, `TAM-039`, `TAM-040` all pass.

## 6. Three check results

1. `npm --prefix web run build`: **PASS** (`tsc --noEmit && vite build`, 0 errors, built in 3.13s).
2. `cd evidence/attack_suite_v1 && ../../.venv/Scripts/python.exe harness/run_suite.py --validate && ../../.venv/Scripts/python.exe harness/run_suite.py --out results/scratch`: **PASS** (`162 cases loaded, 0 invalid`; `TAM-038`, `TAM-039`, `TAM-040` all `pass`; only the 3 known failures `MAL-006`, `TAM-008`, `TAM-009` failed; 0 regressions).
3. `.venv/Scripts/python.exe -m pytest -q --tb=short`: **1390 passed, 4 Windows-only failures** (`tests/pytest/test_oa_tickets.py` — 2 known Windows file-permission tests; `tests/pytest/test_local_timeout_and_helios_check.py` — 2 pre-existing Windows `#!/bin/sh` binary-execution tests; 0 regressions).

## 7. Anything not done

- Settings default `ask_before_every_signing: false` in `examples/app_settings*.json` was intentionally left untouched per spec item 5.
- Protected files (`examples/send_eth/policy.json`, `docs/report_evidence/`, `docs/external_audits/`, `docs/SUBMISSION_REMAINING.md`) were not touched.
