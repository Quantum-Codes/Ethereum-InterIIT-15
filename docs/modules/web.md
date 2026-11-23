# Module Documentation: `web` (`web/`)

Reflects the code as of 23 Nov 2026 (`SAYit.` conversational UI revamp with auto-playing hero block-wipe animation, zero-glow flat dark palette, and 6-module Settings & Security Control Center).

## 1. Purpose
`web/` is the React 18 + TypeScript browser UI for the Access Layer wallet bridge. It connects over a loopback-only WebSocket (`ws://127.0.0.1:<port>/?token=<token>`) to `access_layer.bridge.BridgeServer`, discovers and connects browser extension wallets via EIP-6963 (`@wagmi/core`), gates entry behind the `SAYit.` landing hero (`SAY / CHECK / SIGN it.` auto-playing block-wipe animation) and two-stage in-memory 6-digit segmented PIN + wallet connection modal (`LoginGate.tsx`), provides a collapsible sidebar (`SAYit.`, `+ New Chat`, `Active Session`, `SETTINGS` 6-module accordion, wallet footer), sticky telemetry bar, 6-module `SettingsCenter` (`Per-Token Caps`, `AI Model Engine`, `RPC Providers`, `Web Search Tool`, `Feature Flags`, plus live `SetupPanel`, `HeaderBar`, and JSON config export), `"The Graph Explorer"` DAG view, conversational run timeline, clarification cards with optional Web Speech API readout, deterministic approval summaries (`display.summary` with `[UNTRUSTED]` and provenance badges), `"TRANSACTION FAILED"` / confirmed receipt cards, `"What left this computer"` egress inspector with `"Save run record"`, and relays user-approved transactions or EIP-712 typed-data signatures to the wallet extension.

## 2. Files
- `web/README.md`: Persistent frontend design spec, component ownership, security checklist, and verification log.
- `web/index.html`: Entry HTML document preserving the strict loopback-only Content-Security-Policy (`default-src 'self'; connect-src 'self' ws://127.0.0.1:* http://127.0.0.1:* http://localhost:*; script-src 'self'; style-src 'self' 'unsafe-inline'`) and mounting `<div id="root"></div>` via `/src/main.tsx`.
- `web/vite.config.ts`: Vite configuration enabling `@vitejs/plugin-react` and binding the dev server strictly to `127.0.0.1:5173`.
- `web/tsconfig.json`: TypeScript configuration (`strict: true`, `jsx: "react-jsx"`).
- `web/package.json`: Dependencies (`react`, `react-dom`, `@wagmi/core`, `viem`) and scripts (`dev`, `build`).
- `web/src/vite-env.d.ts`: Module declaration for CSS imports.
- `web/src/main.tsx`: React `createRoot` entry point importing `styles.css` and rendering `<App />` in `StrictMode`.
- `web/src/types.ts`: TypeScript interfaces for `AppState` (including `staleTxNotices` and `run.egress`), `AppAction`, `PasteRange`, `ReaderChoice`, `DocAttachment`, `WireAttachment`, `EgressRecord`, `EgressSummary`, DAG steps, approval summaries, `WalletPreviewField`, `PendingRequestState` (including `"awaiting_receipt"` phase), questions, `RunError` (with optional `hash`), and results.
- `web/src/state.ts`: Pure `createInitialState`, `reducer`, paste-range tracking helpers (`updatePasteRangesForEdit`, `insertPasteRange`, `removePasteRange`, `getPastePositionError`, `hasLiteralPasteTag`, `getTypedTextOutsidePastes`, `buildWireTextWithPastes`), paste-cleaning helper (`cleanPastedText`) and document attachment builder (`buildDocAttachments`), fixed tool-kind mapping (`getStepKind`, including `get_permit2_expiry_time` as `read`), node ID sorting (`compareNodeIds`), time-marker rendering (`renderTimeMarkers`), `formatUnixSecondsExplanation`, `buildWalletPreview`, `isPlainRecord`, provenance badge detectors (`getLineProvenanceBadges`, `formatOutputSourceBadge`), non-blocking warning formatter (`formatRunWarning`, including `reader_cloud`), egress normalizer/formatters (`normalizeEgress`, `formatEgressKindLabel`, `formatEgressSummaryLine`), and plain-language error explanations (`explainRunError`, including `bad_paste_block`, `cloud_reader_unavailable`, `tx_reverted`, `tx_stuck_nonce_gap`, `tx_pending`, `tx_not_found`, `tx_failed`, and `wallet_no_answer`).
- `web/src/bridge.ts`: WebSocket and `@wagmi/core` side-effects controller (`createBridgeController`) exporting `RECEIPT_WAIT_TIMEOUT_MS = 60_000`, handling URL parameter parsing + token stripping, EIP-6963 discovery, `disconnectWallet()` (via `@wagmi/core` `disconnect` + `{ type: "hello", address: null }`), `watchAccount`/`watchChainId` (including `hello` with `address: null` on wallet disconnect), `hello`/`prompt` (with `reader`)/`stop`/`answer`/`result`/`pong` sending, server `hello` (`cloud_reader_available`), `status` (including `detail.warnings`, `detail.hash` on `error`, and `detail.egress` on `done`/`error`), `question`, `request` (populating `walletPreview` and `receivedAt`, dispatching `REQUEST_WALLET_SETTLED` once `sendTransaction` resolves before `waitForTransactionReceipt` with `RECEIPT_WAIT_TIMEOUT_MS`, sending `status: "pending"` with `hash` on timeout or error after `txHash` exists, and guarding every settlement with per-request `activeSeq`), `cancel`, disconnect, `resetRun()` (`Start over`), and `ping` handling: ending/cancelling/disconnecting/resetting immediately unlocks the page, ignores late settlements, and raises `STALE_TX_NOTICE` if an abandoned `sendTransaction` later returns a transaction hash.
- `web/src/components/EthDiamond.tsx`: Inline two-polygon Ethereum diamond SVG brand mark (`SAYit.`).
- `web/src/components/LoginGate.tsx`: `SAYit.` landing hero with auto-playing & auto-looping CSS block-wipe animation (`HeroTypographyLockup`, no user control button), `"Pre-Auth Security Settings"` entry (8-tooth cogwheel SVG), 6-box segmented PIN modal accepting any 6 digits in memory only, and 4-dot wave bounce wallet connection modal with EIP-6963 buttons, `"Disconnect wallet"` when connected, auto-unlock timer, `"Skip Wait →"`, and `CANCEL`.
- `web/src/components/SettingsCenter.tsx`: Six interactive security & policy modules (`Per-Crypto Token Spending Caps`, `AI Model Selector` Cloud vs Local, `Multi-Chain RPC Provider Selectors`, `Web Search Tool Selector`, `Execution & Privacy Feature Flags`), `View JSON Config` modal, and slots for live `SetupPanel` and `HeaderBar`.
- `web/src/App.tsx`: Top-level layout wiring `useReducer` to `createBridgeController`, holding 6-module settings telemetry synced with the workspace, gating behind `LoginGate`, and rendering the solid `#00bf63` collapsible sidebar (no left gradient border, cogwheel `SETTINGS` strip, `"What left computer"` toggle, direct `"Disconnect wallet"` button), `#292929` rough-textured main workspace (`feTurbulence` SVG overlay), sticky telemetry bar with `"Disconnect wallet"`, hidden-mounted `SetupPanel`/`HeaderBar` when in chat view, `SettingsCenter`, pannable/vertically resizable `PlanView` Graph Explorer, two-column chat area placing `WhatLeftPanel` + `ActivityLog` in `.sayit-chat-left-rail` on the left of `.sayit-chat-stream`, and white `ComposerPanel` dock (`#ffffff`, `3px solid #00bf63`) with black circle buttons.
- `web/src/components/HeaderBar.tsx`: Bridge status, shortened click-to-copy account address, chain ID, next-step guidance banner, EIP-6963 wallet connect buttons, `"Disconnect wallet"` button (`onDisconnectWallet`), and optional drawer close button (`onClose`).
- `web/src/components/ComposerPanel.tsx`: Solid white (`#ffffff`, `3px solid #00bf63`) prompt box with `#prompt-input` (`eg: send 5ETH to my manager`), solid `#000000` circle / `#ffffff` icon attach, Run (`↑`, `#run-btn`), and Stop (`■`, `#stop-btn`) buttons, plus dark RAG Search / `EVM Sim` / `MEV Shield` sub-bar and collapsible `"Providers & Run Options"` drawer mounted strictly above the white box and keeping `#rpc-select`, `#rpc-verify-checkbox`, `#model-select`, `#cloud-model-select`, `#exchange-select`, reader toggle + `reader-cloud-warning`, `#ask-before-every-toggle`, and `#preview-toggle` before `#run-btn`.
- `web/src/components/PasteConfirmDialog.tsx`: Accessible modal dialog (`role="dialog"`, `aria-modal="true"`) presenting cleaned pasted/dropped plain text in a fixed-height, keyboard-scrollable monospace block with a scroll-to-bottom gate before allowing insertion into the request box.
- `web/src/components/ApprovalCard.tsx`: Prominent approval card displaying `display.summary` (`title`, `lines` with `[UNTRUSTED]`/source colour and text badges, `authorises`, `sources`), `"Auto-approved by session policy"` badge, `"No summary supplied"` fallback, the `"What your wallet will show"` raw-field preview block (with monospace wrapping, `tx.data` `"Show all"` toggle, and local date/relative-time explanations for `deadline`/`expiration`/`sigDeadline`), `"Show raw request"` toggle, Approve/Deny actions while `phase === "awaiting_user"`, `"Waiting for your wallet"` plus an animated CSS up-right pointer to the browser extension toolbar while `phase === "awaiting_wallet"` (disappearing once the wallet promise settles), and `"Transaction submitted; waiting for confirmation..."` while `phase === "awaiting_receipt"`.
- `web/src/components/QuestionCard.tsx`: Dark `#12151E` conversational clarification card (`#question`) with left status circle, checkbox-style option cards with optional Web Speech API checksum readout button, or a labelled `"Your answer"` 500-char text box (with paste confirmation via `PasteConfirmDialog`), `"Answer"`, and `"Cancel request"` when `question.input === "text"`.
- `web/src/components/RunTimeline.tsx`: Conversational dark status pills (`tagging`, `planning`, `checking`, `running`, `done`, `error`; hidden on idle when no clarifications exist) with left circular `36px` checkmark/dots/error indicators, `"Start over"`, planner model/complexity badges, answered clarification history, and `detail.manifest` list.
- `web/src/components/PlanView.tsx`: `"The Graph Explorer"` rendering circular DAG nodes with step badges (`01`, `✓`, `✕`), 2D pointer-drag panning (`"Drag canvas to pan"`, `"Reset view"`), vertical height resizing (`graphHeight` 110px–560px via `- Height`/`+ Height` and bottom `.sayit-graph-resizer` drag handle), zoom controls (`-`, `{zoomPct}%`, `+`), and toggleable `#run-dag` detailed step list (`"Show details"` / `"Hide details"`).
- `web/src/components/ResultPanel.tsx`: Crimson/amber `"TRANSACTION FAILED"` error card (warning triangle SVG, plain-language explanation, toggleable `module`/`code`/`message` details, copyable `error.hash`, `"Start over"`, optional `"Adjust Caps in Settings"`) and `#00bf63`-accented `"TRANSACTION CONFIRMED"` / `#run-table` card with copyable transaction hashes.
- `web/src/components/WhatLeftPanel.tsx`: Collapsed-by-default `"What left this computer"` egress inspector docked in `.sayit-chat-left-rail` on the left of the chat showing the idle state or one-line run summary (active, local-only call count, or non-loopback destinations), `"Save run record"` JSON download link, and per-record recipient/origin/disclosure details.
- `web/src/components/ActivityLog.tsx`: Collapsible timestamped event log docked below `WhatLeftPanel` in `.sayit-chat-left-rail`.
- `web/src/styles.css`: Single plain CSS stylesheet implementing the flat zero-glow `#00bf63` + rough-textured `#292929` `SAYit.` visual system, auto-playing pure-CSS hero keyframes, white composer dock with black circle buttons, left egress rail next to the chat, reduced-motion handling (`prefers-reduced-motion: reduce`), high-contrast provenance indicators, responsive layout, and visible `:focus-visible` outlines.

## 3. Page Structure
Two-stage `SAYit.` layout:
1. **Landing & 2-Stage Auth Gate (`LoginGate`, when locked)**: Top flat-bordered `#00bf63` header (`SAYit.` + `Pre-Auth Security Settings` + live status), 2-column split hero (`SAY / CHECK / SIGN it.` auto-playing & auto-looping block-wipe lockup on `.bg-grid-pattern` + `LOGIN` button), and 2-stage modal (`ENTER YOUR PINCODE` 6-box segmented PIN -> `CONNECTING TO YOUR WALLET` 4-dot wave bounce + EIP-6963 connectors + `"Disconnect wallet"` when connected).
2. **Collapsible `#00bf63` Left Sidebar (`App`)**: `EthDiamond` + `SAYit.`, `→ ←` / `← →` toggle, `+ New Chat` (`ctrl.resetRun()`), `Active Session`, `"What left computer"` toggle, `SETTINGS ↑↓` accordion (cogwheel SVG, `User permissions (All)`, all 6 Settings modules, `Wallet & Bridge (Live)`), and bottom wallet status + `"Disconnect wallet"` + `Lock` (no left gradient border).
3. **Persistent Telemetry Bar (`App`)**: `"← Back to Chat & Graph"` or `"Conversational Execution"` + `"Security {score}%"`, plus clickable pills for AI Model, RPC Node, ETH Cap, Wallet/Bridge, and `"Disconnect wallet"` when connected.
4. **Settings & Security Control Center (`SettingsCenter`)**: 6 interactive policy modules + live `<SetupPanel />` + live `<HeaderBar />` (kept mounted via `.sayit-hidden-mount` when in Chat view) + JSON Config export modal.
5. **Chat & Graph Workspace (`App`)**:
   - Top pannable & vertically resizable `"The Graph Explorer"` (`PlanView`).
   - Two-column `.sayit-chat-body-split`: collapsible `.sayit-chat-left-rail` on the left (`WhatLeftPanel` + `ActivityLog`), and `.sayit-chat-right-column` on the right containing the `#292929` rough-textured conversational stream (`staleTxNotices`, notices, run warnings, readiness banner, empty welcome hero with quick suggestion chips, user prompt bubble, `RunTimeline`, `QuestionCard`, `ApprovalCard`, `PreviewCards`, `ResultPanel`) and the bottom solid-white `#ffffff` (`3px solid #00bf63`) `ComposerPanel` dock with black circle / white icon buttons and dark `"Providers & Run Options"` bar above it.

## 4. State Model (`useReducer`)

### `AppState` Shape
```ts
{
  connection: {
    tokenPresent: boolean,
    port: string,
    bridgeStatus: "missing_token" | "disconnected" | "connecting" | "awaiting_wallet" | "connected",
    statusMessage: string,
    cloudReaderAvailable: boolean,
  },
  wallet: {
    connectors: Array<{ id: string, name: string }>,
    activeConnectorId: string | null,
    walletName: string,
    address: string | null,
    chainId: number | null,
    connectError: string | null,
  },
  composer: {
    text: string,
    pastes: Array<{ id: string, start: number, end: number }>,
    nextPasteNum: number,
    docs: Array<{ id: string, label: string, localName: string, mime: string, sizeBytes: number, dataB64: string }>,
    nextDocNum: number,
    reader: "local" | "cloud",
    error: string | null,
  },
  run: {
    active: boolean,
    runId: string | null,
    phase: "idle" | "submitting" | "tagging" | "planning" | "checking" | "running" | "done" | "error",
    lastActivePhase: RunPhase | null,
    manifest: string[],
    warnings: string[],
    plannerModel: string | null,
    complexity: number | null,
    plannedNodes: Array<{ id: string, type: string, call: string, parents: string[] }>,
    nodeStatuses: Record<string, { id: string, status: string, output?: string, source?: string, error?: string, receivedAt: number }>,
    doneRows: Array<{ id: string, tool: string, status: string, autoApproved: boolean, output?: string, source?: string, error?: string, txHash?: string, receivedAt: number }>,
    error: { module: string, code: string, message: string, hash?: string } | null,
    egress: { records: Array<{ kind: string, host: string, purpose: string, sent: string, truncated?: boolean, original_length?: number }>, local_model_calls: number } | null,
    stopRequested: boolean,
  },
  pending: {
    question: { id: string, text: string, options: string[], receivedAt: number } | null,
    request: PendingRequestState | null,
  },
  notice: { module: string, code: string, message: string, hash?: string } | null,
  staleTxNotices: string[],
  logs: string[],
}
```
Transient paste confirmation state (`{ text: string, start: number, end: number } | null`) is held only in `ComposerPanel` component state while `PasteConfirmDialog` is open and is cleared immediately on accept, cancel, Escape, or composer disablement.

### Actions (`AppAction`)
- `INIT_CONNECTION`: Sets initial `tokenPresent`, `port`, and `statusMessage` after reading URL params once.
- `SET_BRIDGE_STATUS`: Updates `bridgeStatus` and `statusMessage`; clears `cloudReaderAvailable` (resetting `composer.reader` to `"local"`), `run.active`, `run.runId`, and both `pending.question` and `pending.request` on disconnect while leaving `staleTxNotices` intact.
- `SET_CLOUD_READER_AVAILABLE`: Updates `connection.cloudReaderAvailable` from server `hello` and resets `composer.reader` to `"local"` when unavailable.
- `SET_CONNECTORS`: Updates discovered EIP-6963 wallet connectors.
- `SET_WALLET` / `SET_WALLET_ERROR`: Updates connected `address`, `chainId`, `walletName`, `activeConnectorId`, or connection error.
- `SET_COMPOSER_TEXT` / `ACCEPT_PASTE` / `REMOVE_PASTE` / `SET_COMPOSER_READER` / `ADD_DOC` / `REMOVE_DOC` / `SET_COMPOSER_ERROR`: Manages prompt text (updating `composer.pastes` via `updatePasteRangesForEdit`), accepted/removed paste ranges, per-request reader choice (clamped to `"local"` when `cloudReaderAvailable` is false), local document attachments (enforcing the 2-file cap atomically in the reducer), and inline validation errors.
- `RUN_SUBMITTED`: Clears previous run outputs, warnings, `pending`, and `notice` (preserving `staleTxNotices`), and sets `run.active = true`, `phase = "submitting"`.
- `STOP_REQUESTED`: Marks `stopRequested = true` after sending `stop`.
- `STATUS_RECEIVED`: Applies `status` updates (`tagging` manifest, `planning` nodes/model/complexity, `running` node progress with optional `source`, `done` rows with optional `source`, `error` module/code/message for the active run, deduplicating `detail.warnings` codes into `run.warnings`, resetting `composer.reader` back to `"local"` and clearing both `pending.question` and `pending.request` on terminal phases `"done"` or `"error"`).
- `QUESTION_RECEIVED` / `QUESTION_CLEARED`: Shows or hides the active button-only question card.
- `REQUEST_RECEIVED` / `REQUEST_HANDED_TO_WALLET` / `REQUEST_WALLET_SETTLED` / `REQUEST_CLEARED`: Shows, transitions to `"awaiting_wallet"`, transitions to `"awaiting_receipt"` (for transactions waiting on block confirmation after the wallet promise settles), or hides the active signing approval card.
- `NOTICE_RECEIVED` / `DISMISS_NOTICE`: Displays or dismisses a notice for a rejected prompt (`run === ""`, exiting `"submitting"` if no run has started) or stray run error without clobbering an active run or pending request.
- `STALE_TX_NOTICE` / `DISMISS_STALE_TX_NOTICE`: Adds (deduplicated) or dismisses a persistent late-wallet transaction hash notice; unlike `notice`, `staleTxNotices` persists across `RUN_SUBMITTED` and `RESET_RUN` until explicitly dismissed.
- `RESET_RUN`: Clears `composer`, `run` (including `warnings`), `pending` (`question` and `request`), and `notice` state while preserving wallet, bridge connections, `logs`, and `staleTxNotices`.
- `LOG`: Prepends a timestamped plain-text line to `logs` (capped at 200 entries).

## 4a. Time Markers (`renderTimeMarkers`)
- Tool outputs may contain `<:days_until:SECONDS>` or `<:date_from_now:SECONDS>` (grammar `<:(days_until|date_from_now):(-?[0-9]{1,15})>`; SECONDS counted from when the tool ran). `renderTimeMarkers(text, baseMs)` in `state.ts` is a pure function replacing each well-formed marker with plain text; anything else is left untouched.
- If `SECONDS > 36500 * 86400` (more than 36,500 days in the future), both `days_until` and `date_from_now` return `"does not expire"` with no date, computed from `SECONDS` alone before constructing a `Date` so out-of-range dates (such as `MAX_UINT48`) never occur. Otherwise, `days_until` positive: `in 3 days (18 Nov 2026, 14:05)` (largest unit >= 1, rounded down: days, hours, minutes, else `in less than a minute`). Zero or negative: `expired 2 days ago (date)`; magnitude over 3,650 days: `expired (never set)` with no date. `date_from_now`: `<date>`, or `expired on <date>` when zero or past.
- Dates are `baseMs + SECONDS * 1000` formatted in the browser time zone via `Intl.DateTimeFormat("en-GB", ...)`. `baseMs` is `receivedAt`, stamped in `bridge.ts` when the message arrived and stored on each `NodeProgress`, `DoneRow` and `QuestionState`, so figures do not drift while the user reads.
- Applied only to unbadged node output (`PlanView`), unbadged result output (`ResultPanel`) and question text (`QuestionCard`); never to sourced ("from document", "from the web") text, approval summary lines, errors or the activity log. Output is React text only.

## 4b. Wallet Handoff Preview & Extension Pointer (`ApprovalCard`)
- **Preview block (`"What your wallet will show"`)**: Built purely from the raw `request` payload by `buildWalletPreview` in `state.ts` and displayed under the verified summary for both `awaiting_user` and `awaiting_wallet` / `awaiting_receipt` phases:
  - `typed_data`: renders each field of `typed_data.message` (flattening one level of plain-object nesting, e.g. `details.token`, `details.amount`) plus `domain.name`, `domain.verifyingContract`, and `domain.chainId` in monospace plain text with wrapping.
  - `transaction`: renders `to`, `value`, and `data` (first 10 characters as function selector plus byte length, with a `"Show all"` / `"Show less"` toggle whenever `data.length > 10`).
  - **Timestamp explanation**: Fields whose leaf name is `deadline`, `expiration`, or `sigDeadline` holding a non-negative whole number of seconds are explained in plain text using `formatUnixSecondsExplanation` (reusing `formatMarkerDate` and `formatMarkerUnits` against `request.receivedAt`) as local date/time + `in N minutes/hours/days` (or `in less than a minute`, or `already past`). Nothing else (no token symbols or decimal conversions) is interpreted in the page.
- **Extension pointer**: While `request.phase === "awaiting_wallet"` (both manual approvals after clicking Approve and `auto_approved` requests while the wallet popup is open), `ApprovalCard` shows a CSS-drawn up-right arrow (with a gentle nudge animation disabled under `prefers-reduced-motion: reduce`) beside `"Approve or reject in your wallet extension. If no window opened, click the wallet's icon in the browser toolbar."`. Once the wallet promise settles (`REQUEST_WALLET_SETTLED` for transactions waiting on receipt, or `REQUEST_CLEARED`), the pointer disappears.

## 5. Paste Confirmation Dialog (`PasteConfirmDialog`)
- **Interception**: Every `paste` and text `drop` event on the request textarea calls `preventDefault()`, reads `text/plain` only, and ignores empty text (including text that cleans down to `""`).
- **Cleaning (`cleanPastedText`)**: Normalizes `\r\n` to `\n`, strips invisible and control characters (zero-width `U+200B`-`U+200D`, `U+2060`, `U+FEFF`, `U+FFFC`, bidi controls `U+202A`-`U+202E` and `U+2066`-`U+2069`, soft hyphen `U+00AD`, DEL/C0/C1 controls other than tab and newline), repeatedly strips `<paste>` and `</paste>` tag forms (any case, optional whitespace, optional attributes) so pasted content cannot open, close, or re-form a paste block, collapses tabs and runs of spaces to a single space, trims each line, and collapses three or more newlines into two. The exact cleaned string is displayed in the dialog and inserted as plain text on accept.
- **Cursor position guard (`getPastePositionError`)**: If the textarea's saved cursor or selection starts or ends inside an existing recorded paste range, pasting/dropping is refused with a message asking the user to move the cursor outside the pasted text.
- **Length check**: Simulating inserting the new range and wrapping all recorded ranges with `<paste>...</paste>`, if the resulting wire length would exceed 4,000 characters, the dialog does not open and the composer shows `"This is too long to paste. Attach it as a file instead."`.
- **Modal accessibility**: Rendered with `role="dialog"`, `aria-modal="true"`, initial focus moved into the scrollable preview (`tabIndex={0}`), `Tab`/`Shift+Tab` focus trapping, and `Escape` bound to `"No, do not paste it"`.
- **Scroll-to-bottom gate**: Displays the cleaned text in a fixed-height, monospace, line-wrapped `<pre>` rendered purely as React text. When content overflows and `scrollTop + clientHeight < scrollHeight - 2`, shows a blinking CSS-drawn downward arrow with `"Scroll down to read everything"` (animation disabled under `prefers-reduced-motion: reduce`, keeping the pointer visible) and disables `"Yes, paste it"` with the reason shown. Once the bottom is reached (or when content does not overflow), the pointer disappears and `"Yes, paste it"` stays enabled even if the user scrolls back up.
- **Completion, Preview & Run validation**: `"Yes, paste it"` inserts cleaned plain text into the textarea, records `{id, start, end}` in `composer.pastes` (`ACCEPT_PASTE`), closes the dialog, and returns focus immediately after the inserted text. Subsequent box edits update `composer.pastes` via `updatePasteRangesForEdit`. Removable `Pasted text N` chips and a read-only React-element `"What will be sent"` preview show each pasted span with a bordered inline `"pasted"` label. The notice beneath the textarea reads `"Pasted text is shown to you for checking first and is marked as pasted when your request is sent. Attached files are treated as data, never as instructions."`. On Run, any literal `<paste>` or `</paste>` typed in the box is refused with `"Remove the text <paste> from your request."`; otherwise `buildWireTextWithPastes` inserts `<paste>` / `</paste>` from last range to first before applying the 4,000-character wire check.

## 6. Security Invariants
1. **Plain text only**: All server, pasted, and attachment strings render through React text children (`{value}`), never `dangerouslySetInnerHTML`, `innerHTML`, or dynamic `style`/`className`/`href`.
2. **No persistent client storage**: Nothing typed, pasted, attached, or received is written to `localStorage`, `sessionStorage`, cookies, the URL, or `document.title`; the initial URL `token` is stripped at startup via `history.replaceState`.
3. **Loopback-only CSP**: `web/index.html` keeps `default-src 'self'; connect-src 'self' ws://127.0.0.1:* http://127.0.0.1:* http://localhost:*; script-src 'self'; style-src 'self' 'unsafe-inline'` with zero CDN requests.
4. **Wallet signing isolation**: Signing requests reach `@wagmi/core` (`sendTransaction` / `signTypedData`) only after explicit Approve click (or when `display.summary.auto_approved === true` strictly), after checking `getChainId(config) === msg.chain_id`, with one active request at a time.
5. **Local filenames stay local**: Document `file.name` is displayed locally in the chip list and never sent over WebSocket.

## 7. How to Build and Run
From `code/web/`:
- Install dependencies (already installed in this workspace): `npm install`
- Type-check and build production bundle: `npm run build` (`tsc --noEmit && vite build`)
- Run local dev server (loopback only, port 5173): `npm run dev`
- Start the Python app from `code/` and open the `#token=...&port=...` URL it prints on `http://127.0.0.1:5173/`.
