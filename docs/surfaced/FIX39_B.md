# FIX39 Part B (Web Page) Report

## Files Changed

- `web/src/types.ts`: Added `DoneMessage` interface, `doneMessages: DoneMessage[]` on `AppState["run"]`, and optional `doneMessages?: DoneMessage[]` on `STATUS_RECEIVED`.
- `web/src/state.ts`: Added `doneMessages: []` to `emptyRunState()` (cleared on `RUN_SUBMITTED` and `RESET_RUN`), updated `STATUS_RECEIVED` to store `doneMessages`, and added `normalizeDoneMessages(messages, receivedAt)` to parse `{kind, step, text, source, untrusted}` dicts while tolerating missing `messages`.
- `web/src/bridge.ts`: Updated `phase === "done"` (used by both normal and preview runs) to parse `detail.messages` via `normalizeDoneMessages` when present and dispatch it in `STATUS_RECEIVED`.
- `web/src/App.tsx`: Rendered `.sayit-assistant-bubbles` in the chat stream after `PreviewCards` and above `ResultPanel` for `state.run.doneMessages` and `unknown_contact` errors.
- `web/src/components/ResultPanel.tsx`: Suppressed the red error card and error overlay modal when `error.code === "unknown_contact"`; all other errors and the existing result table below the bubbles remain unchanged.
- `web/src/styles.css`: Added `.sayit-assistant-bubbles`, `.sayit-assistant-bubble`, `.sayit-assistant-bubble-untrusted`, and `.sayit-assistant-bubble-text` using CSS variables (`--surface-elevated`, `--text`, `--border`, `--warn-bg`, `--warn-border`) for light/dark theme compatibility.

## How Messages and `unknown_contact` Are Shown

- **Messages (`doneMessages`)**: Each item in `detail.messages` is rendered as a `.sayit-assistant-bubble` in the chat stream above `ResultPanel`. Text is rendered as a plain React text node via `renderTimeMarkers(msg.text, msg.receivedAt)` (no `dangerouslySetInnerHTML`, no link auto-detection).
- **Untrusted messages (`untrusted: true`)**: Rendered with `.sayit-assistant-bubble-untrusted` and `.sourced-output-block` styling, displaying a red `UNTRUSTED` badge (`provenance-badge provenance-badge-danger`) alongside the source label (`From the web`, `From Document <n>` / `From document`, or `From <source>`).
- **`unknown_contact`**: `ResultPanel` hides the red error card and modal overlay for `error.code === "unknown_contact"`, and `App.tsx` renders `explainRunError(error.module, error.code, error.message)` (e.g. `"Bob is not in your address book."`) as a neutral `.sayit-assistant-bubble`.
- **Clear Chat**: `RESET_RUN` resets `run` to `emptyRunState()`, clearing `doneMessages` and `error` along with the rest of the run.

## Build Verification

- `npx tsc --noEmit` (in `web/`): exited with code 0.
- `npm --prefix web run build` last line: `✓ built in 2.72s`

## Anything Not Done

- No Python/test/attack-suite commands were run (part B is `web/` only).
- End-to-end live rendering against part A's `detail.messages` payload was not run here; verified by TypeScript compilation and Vite production build.
