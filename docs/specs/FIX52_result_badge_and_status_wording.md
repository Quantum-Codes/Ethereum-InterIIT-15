# FIX52: honest result badge (C16) and status wording across the page

Repository: `D:\Code\0 InterIIT Ethereum\code` (branch `main`). Read `AGENTS.md` first. Code freeze is end of
**2 Dec 2026**; this must land before it. Finding C16 comes from the outside-model audits
(`docs/external_audits/README.md`); it is also failure-log entry FL-029.

Another agent (FIX51) is editing Python files under `src/access_layer/` at the same time. **Edit only files under
`web/src/`.** Do not touch `src/`, `tests/`, `evidence/` or `examples/`.

## C16: "TRANSACTION CONFIRMED" for things that were never on chain

`web/src/components/ResultPanel.tsx`, around line 241: `hasSigningAction` is true when ANY executed row is a signing tool
(or its output looks like signing), whatever happened. Lines ~426 and ~450 then show "TRANSACTION CONFIRMED" /
"Transaction confirmed". Wrong cases:
- a **permit** (or Permit2 permit signature) is only a signature: nothing goes on chain, so nothing is "confirmed";
- a **preview / dry run** sends nothing;
- a signing step that was **rejected** (user clicked Reject, MetaMask refused, policy refused) or **failed**;
- a transaction **sent but not yet mined**, or mined but **reverted**.

Fix: derive the headline from what actually happened, using the row status, the tx hash and the receipt state the
page already has (read `state.ts`, `types.ts`, `TxTrackingPanel.tsx` and `formatSigningOutputSummary` to see what is
available; do not invent new backend fields):
- **"Transaction confirmed"** only when at least one transaction was mined successfully (has a tx hash and a success
  receipt / status the page already tracks). If several, e.g. "2 transactions confirmed".
- **"Sent, waiting for confirmation"** when sent (hash known) but not yet mined.
- **"Signed"** (e.g. "Permit signed, nothing sent on chain") for signature-only steps.
- **"Preview only, nothing sent"** for previews.
- **"Not sent"** / **"Rejected"** when the signing step was refused or rejected; **"Failed"** / **"Reverted"** where
  that is the truth.
- **"Completed"** for runs with no signing at all.
Mixed runs: pick the most important true statement and do not overclaim (e.g. one mined send plus one rejected send is
not "Transaction confirmed" alone; say both, briefly).

## Wording sweep (team lead: "wording is bad in a lot of places")

Go through the user-facing status words on the page and fix the ones that claim more than happened, are vague, or are
inconsistent. Scope: run status, step status, badges and headlines in `ResultPanel.tsx`, `RunTimeline.tsx`,
`ActivityLog.tsx`, `PlanView.tsx`, `TxTrackingPanel.tsx`, `ApprovalCard.tsx` (status lines only), and the helpers that
produce those words (`dagDescribe.ts`, `state.ts` formatters). Rules:
- Say what actually happened, in plain words, in the same tense and style everywhere ("Sent", "Confirmed", "Signed",
  "Rejected by you", "Refused by policy", "Failed", "Skipped").
- Never say "confirmed", "done" or "success" for something not mined or not finished.
- Keep sentence case, no shouting except existing badges (if badges are upper case by CSS, keep that).
- Do not change behaviour, layout or styling; text and the small logic that chooses the text only.
- Keep the FIX48 name display ("Alice (0x7099…79C8)") everywhere it appears.
List every string you changed (old → new, file) in the report. If unsure whether a change is an improvement, leave it
and list it under "considered, not changed".

## Tests

If the web side has unit tests (check `web/package.json` and `web/src/**/*.test.*`), add cases for the headline
choice (mined send, sent not mined, permit only, preview, rejected, failed, no signing, mixed). If it has none, put the
headline choice in one small pure function (e.g. in `state.ts` or a new `resultHeadline.ts`) and describe in the
report the cases you checked by reading it. Do not add test dependencies.

## Checks (from `code/`), all must pass

```
npm --prefix web run build
.venv/Scripts/python.exe -m pytest -q --tb=short tests/pytest -k "web or page or bridge"
```

## Rules

- **Allowed commands:** the checks above and reading files.
- **Forbidden:** git, installs, network, deleting files.
- **Edit only** files under `web/src/`, plus your report.
- **Report:** write `docs/surfaced/FIX52.md`: files changed, the headline rules, every string changed (old → new),
  "considered, not changed", and the check results.
