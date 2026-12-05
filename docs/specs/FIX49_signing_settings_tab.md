# FIX49: give the signing settings their own visible Settings tab

Repository: `D:\Code\0 InterIIT Ethereum\code` (branch `main`). Read `AGENTS.md` first. Code freeze is end of 2 Dec 2026.

## Problem (team lead, 1 Dec)

"There is no signing in settings." The checkbox **"Ask before every signing action"** (`ask_before_every_signing`)
exists in `web/src/components/SetupPanel.tsx` (state `askEvery`, around lines 105, 118, 323, 372, and the markup
around 716-726 under a small "Signing" sub-heading). But `SetupPanel` is only rendered inside the **AI Model Engine**
tab of `web/src/components/SettingsCenter.tsx` (the `setupSlot` at about line 485), at the bottom of the cloud-model
form. Users can't find it. The Settings tabs are defined at `SettingsCenter.tsx:30-35` (Providers & Toolchain,
Per-Token Caps, Address book, AI Model Engine, Web Search, Wallet & Bridge).

## What to build

1. Add a Settings tab **"Signing & Approvals"** (short label "Signing"), in the same style and pattern as the existing
   tabs (same tab list, `showModule(...)`, `hidden=`, headings, `settings-subhead`, `check` and `setup-field` classes,
   save banner behaviour). Use the existing UI style only; no new visual style.
2. Move the signing controls there, out of the AI Model tab:
   - **"Ask before every signing action"** checkbox. Add one plain help line under it: "On: every transaction waits for
     your Approve click on our card before MetaMask. Off: small transactions under your auto-approve limit are
     approved automatically (the card still shows them, and MetaMask still asks you to sign)."
   - **Permit expiry (minutes)**, which sits next to it today.
   - A short note linking to where the per-token auto-approve limits are set (the Per-Token Caps tab), if that is
     easy with the existing navigation.
3. Saving must work exactly as before: the same `askBeforeEverySigning` / `ask_before_every_signing` field, the same
   save path (`SetupPanel` builds the setup message today; reuse it or move the state cleanly). The change list shown
   on save ("Ask before every signing action: on/off") must still appear. Behaviour of the setting itself is
   unchanged.
4. Do not change the shipped default in `examples/app_settings*.json` (team lead's decision pending).

## Constraints: another agent is editing at the same time

FIX48 is being built right now in the same folder. Do NOT edit any of these files:
- `web/src/components/ApprovalCard.tsx`, `ResultPanel.tsx`, `PlanView.tsx`, `TxTrackingPanel.tsx`,
  `ActivityLog.tsx`, `RunTimeline.tsx`, `QuestionCard.tsx`, `NetworkPanel.tsx`;
- anything under `src/access_layer/`, `tests/` or `evidence/`.

Edit only `web/src/components/SettingsCenter.tsx`, `web/src/components/SetupPanel.tsx`, `web/src/styles.css` (only if
needed) and, only if strictly necessary, `web/src/App.tsx`. In `App.tsx`, make the smallest possible edit and say
exactly what you changed, because FIX48 may also touch it.

## Checks (from `code/`), all must pass

```
npm --prefix web run build
.venv/Scripts/python.exe -m pytest -q --tb=short tests/pytest -k "settings or setup or page or web"
```

Then open the page if a dev server is running (http://127.0.0.1:5173), or describe what a user sees: Settings →
"Signing & Approvals" tab → the checkbox and help text visible; toggling it and saving shows the change line.

## Rules

- **Allowed commands:** the checks above and reading files.
- **Forbidden:** git, installs, network, deleting files. Do not edit `examples/send_eth/policy.json`.
- **Report:** write a short report to `docs/surfaced/FIX49.md` covering files changed, what the user sees, the build
  and test results, and any `App.tsx` edit.
