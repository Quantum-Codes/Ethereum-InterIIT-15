# FIX49: Signing & Approvals Settings Tab

## Files changed

- `web/src/components/SettingsCenter.tsx`
  - Added `"signing"` to `SettingsCategory`.
  - Added `{ id: "signing", label: "Signing & Approvals", shortLabel: "Signing" }` to `SETTINGS_CATEGORIES` (right after `Per-Token Caps`).
  - Added optional `signingSlot?: ReactNode` prop to `SettingsCenterProps` and rendered `<section className="kibo-module-card" aria-label="Signing and Approvals" hidden={!showModule("signing")}>` wrapping `signingSlot`.
- `web/src/components/SetupPanel.tsx`
  - Removed the `Signing` controls (`askEvery` / `askBeforeEverySigning` checkbox and `expiryMinutes` / `permitExpirySeconds` input), their state, validation, and payload fields from `SetupPanel` (so they no longer appear under the AI Model Engine tab).
  - Exported a new `SigningPanel` (`forwardRef<SettingsSectionHandle, SigningPanelProps>`) in the same file using existing classes (`card setup-card`, `settings-subhead`, `settings-subhead-divided`, `check`, `setup-field`, `setup-note`, `btn btn-ghost btn-sm`).
  - Preserved the exact field IDs/names (`setup-ask-every-checkbox`, `setup-permit-expiry-input`), validation (`permitExpirySeconds` against `maxPermitDeadlineSeconds`), payload keys (`askBeforeEverySigning`, `permitExpirySeconds`), and change labels (`Ask before every signing action: on/off`, `Permit expiry: <N> min`).
  - Added the plain help line under the checkbox and a short note with a button navigating to the **Per-Token Caps** tab.
- `web/src/App.tsx` (minimal wiring only — see exact edits below)

No changes were made to `web/src/styles.css`, `examples/app_settings*.json`, `examples/send_eth/policy.json`, or any file reserved for FIX48.

## Exact edits in `web/src/App.tsx`

1. Line 28: imported `SigningPanel` alongside `SetupPanel` from `./components/SetupPanel`.
2. Line 538: added `const signingSectionRef = useRef<SettingsSectionHandle>(null);` right next to `setupSectionRef`.
3. Lines 595, 922, 1029: added `signingSectionRef` to the section-ref loop in `gatherSettings`, `discardSettingsDrafts`, and `finishSettingsSave`.
4. Lines 1199–1207: created `signingElement` (`<SigningPanel ref={signingSectionRef} bridgeReady={bridgeReady} runActive={state.run.active} setup={settingsView} onOpenTokenCaps={() => setActiveCategory("tokens")} />`).
5. Line 2149: passed `signingSlot={signingElement}` to `<SettingsCenter />`.

## What the user sees

1. Opening **Settings** shows **Signing & Approvals** in the Settings navigation list (right after **Per-Token Caps**).
2. Clicking **Signing & Approvals** displays:
   - Heading **Signing & Approvals** with the **Signing** subheading and the **"Ask before every signing action"** checkbox immediately visible (not collapsed inside a `<details>` element).
   - Plain help line beneath the checkbox: *"On: every transaction waits for your Approve click on our card before MetaMask. Off: small transactions under your auto-approve limit are approved automatically (the card still shows them, and MetaMask still asks you to sign)."*
   - A note linking directly to the **Per-Token Caps** tab where per-token auto-approve limits are configured.
   - Under **Permits**, the **Permit expiry (minutes)** input and its existing help text.
3. Toggling the checkbox or editing permit expiry and clicking **Save** (or attempting to close Settings) shows the change line (`Ask before every signing action: on` / `off`, `Permit expiry: <N> min`) and saves through the existing `sendSetup` path with the save banner.
4. Opening **AI Model Engine** → **Cloud model setup** no longer shows the Signing section.

## Build and test results

- `npm --prefix web run build`: **PASS** (`tsc --noEmit && vite build`, built in 3.20s, 0 errors).
- `.venv/Scripts/python.exe -m pytest -q --tb=short tests/pytest -k "settings or setup or page or web"`: **PASS** (`306 passed, 1078 deselected in 5.61s`).
