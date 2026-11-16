# Module Documentation: `web` (`web/`)

Reflects the code as of 16 Nov 2026.

## 1. Purpose
`web/` is the React 18 + TypeScript browser UI for the Access Layer wallet bridge. It connects over a loopback-only WebSocket (`ws://127.0.0.1:<port>/?token=<token>`) to `access_layer.bridge.BridgeServer`, discovers and connects browser extension wallets via EIP-6963 (`@wagmi/core`), lets the user compose prompts with a mandatory paste-confirmation modal and local document attachments (`.txt`, `.md`, `.csv`, `.pdf`), renders the live run timeline, non-blocking run warnings (`detail.warnings`), planned DAG, option-button questions, deterministic approval summaries (`display.summary` with `[UNTRUSTED]` and provenance badges), and final results/errors, and relays user-approved transactions or EIP-712 typed-data signatures to the wallet extension.

## 2. Files
- `web/index.html`: Entry HTML document preserving the strict loopback-only Content-Security-Policy (`default-src 'self'; connect-src 'self' ws://127.0.0.1:* http://127.0.0.1:* http://localhost:*; script-src 'self'; style-src 'self' 'unsafe-inline'`) and mounting `<div id="root"></div>` via `/src/main.tsx`.
- `web/vite.config.ts`: Vite configuration enabling `@vitejs/plugin-react` and binding the dev server strictly to `127.0.0.1:5173`.
- `web/tsconfig.json`: TypeScript configuration (`strict: true`, `jsx: "react-jsx"`).
- `web/package.json`: Dependencies (`react`, `react-dom`, `@wagmi/core`, `viem`) and scripts (`dev`, `build`).
- `web/src/vite-env.d.ts`: Module declaration for CSS imports.
- `web/src/main.tsx`: React `createRoot` entry point importing `styles.css` and rendering `<App />` in `StrictMode`.
- `web/src/types.ts`: TypeScript interfaces for `AppState` (including `staleTxNotices` and `run.egress`), `AppAction`, `PasteRange`, `ReaderChoice`, `DocAttachment`, `WireAttachment`, `EgressRecord`, `EgressSummary`, DAG steps, approval summaries, `WalletPreviewField`, `PendingRequestState` (including `"awaiting_receipt"` phase), questions, `RunError` (with optional `hash`), and results.
- `web/src/state.ts`: Pure `createInitialState`, `reducer`, paste-range tracking helpers (`updatePasteRangesForEdit`, `insertPasteRange`, `removePasteRange`, `getPastePositionError`, `hasLiteralPasteTag`, `getTypedTextOutsidePastes`, `buildWireTextWithPastes`), paste-cleaning helper (`cleanPastedText`) and document attachment builder (`buildDocAttachments`), fixed tool-kind mapping (`getStepKind`, including `get_permit2_expiry_time` as `read`), node ID sorting (`compareNodeIds`), time-marker rendering (`renderTimeMarkers`), `formatUnixSecondsExplanation`, `buildWalletPreview`, `isPlainRecord`, provenance badge detectors (`getLineProvenanceBadges`, `formatOutputSourceBadge`), non-blocking warning formatter (`formatRunWarning`, including `reader_cloud`), egress normalizer/formatters (`normalizeEgress`, `formatEgressKindLabel`, `formatEgressSummaryLine`), and plain-language error explanations (`explainRunError`, including `bad_paste_block`, `cloud_reader_unavailable`, `tx_reverted`, `tx_stuck_nonce_gap`, `tx_pending`, `tx_not_found`, `tx_failed`, and `wallet_no_answer`).
- `web/src/bridge.ts`: WebSocket and `@wagmi/core` side-effects controller (`createBridgeController`) exporting `RECEIPT_WAIT_TIMEOUT_MS = 60_000`, handling URL parameter parsing + token stripping, EIP-6963 discovery, `watchAccount`/`watchChainId` (including `hello` with `address: null` on wallet disconnect), `hello`/`prompt` (with `reader`)/`stop`/`answer`/`result`/`pong` sending, server `hello` (`cloud_reader_available`), `status` (including `detail.warnings`, `detail.hash` on `error`, and `detail.egress` on `done`/`error`), `question`, `request` (populating `walletPreview` and `receivedAt`, dispatching `REQUEST_WALLET_SETTLED` once `sendTransaction` resolves before `waitForTransactionReceipt` with `RECEIPT_WAIT_TIMEOUT_MS`, sending `status: "pending"` with `hash` on timeout or error after `txHash` exists, and guarding every settlement with per-request `activeSeq`), `cancel`, disconnect, `resetRun()` (`Start over`), and `ping` handling: ending/cancelling/disconnecting/resetting immediately unlocks the page, ignores late settlements, and raises `STALE_TX_NOTICE` if an abandoned `sendTransaction` later returns a transaction hash.
- `web/src/App.tsx`: Top-level presentational assembly wiring `useReducer` to `createBridgeController` (`ctrl.resetRun()` for `Start over`) and rendering sections top to bottom (including persistent copyable/dismissible `Notice` cards for `staleTxNotices`, dismissible notices for rejected prompts or stray errors, and persistent per-run warning banners).
- `web/src/components/HeaderBar.tsx`: Bridge status, shortened click-to-copy account address, chain ID, next-step guidance banner, and EIP-6963 wallet connect buttons.
- `web/src/components/ComposerPanel.tsx`: Plain-text prompt textarea with paste and text-drop interception routed through `PasteConfirmDialog` (recording hidden `{id, start, end}` paste ranges without writing `<paste>` tags into the box, refusing pastes/drops inside existing paste ranges), paste chips (`Pasted text N`, preview, char length, `Remove` button) plus a read-only React-element `"What will be sent"` preview marking pasted spans, multi-file attach input (`.txt,.md,.csv,.pdf`, <= 2 MB, at most 2 attached files, <= 4,000-character wire request counting `<paste>`/`</paste>` marks, empty file rejection, refusing literal typed `<paste>`/`</paste>` on Run), optional per-request reader toggle (`"Read documents and web pages with: This computer's model / Cloud model"`, shown only when `cloud_reader_available` is true, with a `"Warning"` banner directly beneath it and before `Run` when `"Cloud model"` is selected), document chips, Run/Stop buttons, and disabled-reason banner.
- `web/src/components/PasteConfirmDialog.tsx`: Accessible modal dialog (`role="dialog"`, `aria-modal="true"`) presenting cleaned pasted/dropped plain text in a fixed-height, keyboard-scrollable monospace block with a scroll-to-bottom gate before allowing insertion into the request box.
- `web/src/components/ApprovalCard.tsx`: Prominent approval card displaying `display.summary` (`title`, `lines` with `[UNTRUSTED]`/source colour and text badges, `authorises`, `sources`), `"Auto-approved by session policy"` badge, `"No summary supplied"` fallback, the `"What your wallet will show"` raw-field preview block (with monospace wrapping, `tx.data` `"Show all"` toggle, and local date/relative-time explanations for `deadline`/`expiration`/`sigDeadline`), `"Show raw request"` toggle, Approve/Deny actions while `phase === "awaiting_user"`, `"Waiting for your wallet"` plus an animated CSS up-right pointer to the browser extension toolbar while `phase === "awaiting_wallet"` (disappearing once the wallet promise settles), and `"Transaction submitted; waiting for confirmation..."` while `phase === "awaiting_receipt"`.
- `web/src/components/QuestionCard.tsx`: Choice and clarification prompt for planner/preflight/`ask_user` questions: renders buttons-only when `question.input` is absent, or a labelled `"Your answer"` 500-char text box (with paste confirmation via `PasteConfirmDialog` noting `"Pasted text becomes part of your answer. Read all of it before you accept."`), `"Answer"`, and `"Cancel request"` when `question.input === "text"`.
- `web/src/components/RunTimeline.tsx`: Phase stepper (`tagging`, `planning`, `checking`, `running`, `done`, `error`; showing `"Waiting for your answer"` on `planning` while a clarification question is open), planner model (`local`/`cloud`) & complexity badges, active-run `"Start over"` button (available while running or waiting on the wallet), answered clarification lines (`"You were asked: ... You answered: ..."` under the request), and `detail.manifest` list.
- `web/src/components/PlanView.tsx`: View-only step list in numeric `id` order showing `call`, parents (`"after n1, n2"`), kind (`read`/`compute`/`condition`/`sign`/`tool`), live status (`waiting`/`running`/`done`/`skipped`/`failed`), output/error text, and an optional plain-SVG DAG diagram toggle.
- `web/src/components/ResultPanel.tsx`: Final `done` table with copyable transaction hashes, and plain-language `error` panel (`module`, `code`, `message`, plus copyable `Transaction hash` when `error.hash` is set) with a `"Start over"` button.
- `web/src/components/WhatLeftPanel.tsx`: Collapsed-by-default `"What left this computer"` egress inspector beneath the result/error panel showing the one-line run summary (active, local-only call count, or non-loopback destinations) and, when expanded, plain-text explanatory notes plus each record's recipient, purpose, truncation status, and scrollable monospace `sent` block.
- `web/src/components/ActivityLog.tsx`: Collapsible timestamped event log.
- `web/src/styles.css`: Single plain CSS stylesheet with light/dark theme via `prefers-color-scheme`, reduced-motion handling (`prefers-reduced-motion: reduce`), high-contrast provenance indicators, responsive narrow-window layout, and visible `:focus-visible` outlines.

## 3. Page Structure
Top-to-bottom single-page layout:
1. **Header & Connection (`HeaderBar`)**: Bridge connection badge, shortened account pill (full address on hover and click-to-copy), chain badge, actionable `"Next step"` guidance (`"Start the app..."`, `"Connect a wallet..."`, `"Switch the wallet to chain 31337"`, or `"Ready"`), and discovered EIP-6963 wallet buttons.
2. **Request Composer (`ComposerPanel` + `PasteConfirmDialog`)**: Plain-text prompt box where pasting or dropping text opens the confirmation modal before inserting cleaned plain text at the cursor and recording a hidden `{id, start, end}` range (unless the cursor is inside an existing paste range), removable paste chips + React-element `"What will be sent"` preview marking pasted spans, file attach button (`.txt`, `.md`, `.csv`, `.pdf`), removable document chips (local filename shown, never transmitted), pasting & data-vs-instructions notice, disabled reason banner, and Run / Stop buttons (wrapping recorded ranges with `<paste>...</paste>` on Run while refusing literal `<paste>`/`</paste>` typed in the box).
3. **Notice & Run Warnings (`App`)**: Dismissible notice card for rejected prompts/stray errors, plus persistent per-run warning banner (`Warning` text badge + message, e.g. `extractor_not_local`) rendered for the rest of the run whenever `status` `detail.warnings` includes codes.
4. **Approval Card (`ApprovalCard`, when active)** & **Question Card (`QuestionCard`, when active)**: Positioned directly below the composer/notices so signing requests and questions appear immediately in view.
5. **Run Timeline (`RunTimeline`)**: 5-step phase stepper (`tagging` -> `planning` -> `checking` -> `running` -> `done`, plus `error` state), planner model/complexity metadata, and attachment manifest lines.
6. **Plan View (`PlanView`)**: Read-only ordered list of planned steps (`id`, kind badge, parents, `call`, live status, output/error) with an optional plain-SVG graph toggle.
7. **Result / Error (`ResultPanel`)**: Final summary table with copyable `0x` transaction hashes or plain-language error explanation + `"Start over"` reset button.
8. **What Left This Computer (`WhatLeftPanel`)**: Collapsed-by-default egress summary & per-record inspector directly beneath `ResultPanel`.
9. **Activity Log (`ActivityLog`)**: Collapsible plain-text log of connection, warning, and transaction events.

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
