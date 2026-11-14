# Module Documentation: `web` (`web/`)

## 1. Purpose
`web/` is the React 18 + TypeScript browser UI for the Access Layer wallet bridge. It connects over a loopback-only WebSocket (`ws://127.0.0.1:<port>/?token=<token>`) to `access_layer.bridge.BridgeServer`, discovers and connects browser extension wallets via EIP-6963 (`@wagmi/core`), lets the user compose prompts with safely isolated paste tokens (`[[paste N]]` -> `U+FFFC`) and local document attachments (`.txt`, `.md`, `.csv`, `.pdf`), renders the live run timeline, planned DAG, option-button questions, deterministic approval summaries (`display.summary` with `[UNTRUSTED]` and provenance badges), and final results/errors, and relays user-approved transactions or EIP-712 typed-data signatures to the wallet extension.

## 2. Files
- `web/index.html`: Entry HTML document preserving the strict loopback-only Content-Security-Policy (`default-src 'self'; connect-src 'self' ws://127.0.0.1:* http://127.0.0.1:* http://localhost:*; script-src 'self'; style-src 'self' 'unsafe-inline'`) and mounting `<div id="root"></div>` via `/src/main.tsx`.
- `web/vite.config.ts`: Vite configuration enabling `@vitejs/plugin-react` and binding the dev server strictly to `127.0.0.1:5173`.
- `web/tsconfig.json`: TypeScript configuration (`strict: true`, `jsx: "react-jsx"`).
- `web/package.json`: Dependencies (`react`, `react-dom`, `@wagmi/core`, `viem`) and scripts (`dev`, `build`).
- `web/src/vite-env.d.ts`: Module declaration for CSS imports.
- `web/src/main.tsx`: React `createRoot` entry point importing `styles.css` and rendering `<App />` in `StrictMode`.
- `web/src/types.ts`: TypeScript interfaces for `AppState`, `AppAction`, attachments, DAG steps, approval summaries, questions, and results.
- `web/src/state.ts`: Pure `createInitialState`, `reducer`, readiness/next-step selectors, paste/attachment helpers (`buildWirePrompt`, `getActivePasteTokens`, `getWireTextLength`), fixed tool-kind mapping (`getStepKind`), node ID sorting (`compareNodeIds`), provenance badge detectors (`getLineProvenanceBadges`, `formatOutputSourceBadge`), and plain-language error explanations (`explainRunError`).
- `web/src/bridge.ts`: WebSocket and `@wagmi/core` side-effects controller (`createBridgeController`), handling URL parameter parsing + token stripping, EIP-6963 discovery, `watchAccount`/`watchChainId` (including `hello` with `address: null` on wallet disconnect), `hello`/`prompt`/`stop`/`answer`/`result`/`pong` sending, `status`/`question`/`request`/`cancel`/`ping` handling, chain ID verification, and wallet hand-off.
- `web/src/App.tsx`: Top-level presentational assembly wiring `useReducer` to `createBridgeController` and rendering sections top to bottom (including dismissible notices for rejected prompts or stray errors).
- `web/src/components/HeaderBar.tsx`: Bridge status, shortened click-to-copy account address, chain ID, next-step guidance banner, and EIP-6963 wallet connect buttons.
- `web/src/components/ComposerPanel.tsx`: Prompt textarea with paste interception (`[[paste N]]`), multi-file attach input (`.txt,.md,.csv,.pdf`, <= 2 MB, <= 5 total attachments, <= 4,000-character wire prompt, empty/whitespace-only paste and empty file rejection), attachment chips, Run/Stop buttons, and disabled-reason banner.
- `web/src/components/ApprovalCard.tsx`: Prominent approval card displaying `display.summary` (`title`, `lines` with `[UNTRUSTED]`/source colour and text badges, `authorises`, `sources`), `"Auto-approved by session policy"` badge, `"No summary supplied"` fallback, `"Show raw request"` toggle, Approve/Deny actions while `phase === "awaiting_user"`, and `"Waiting for your wallet"` while `phase === "awaiting_wallet"` until the wallet promise settles.
- `web/src/components/QuestionCard.tsx`: Button-only choice prompt for planner/preflight/`ask_user` questions.
- `web/src/components/RunTimeline.tsx`: Phase stepper (`tagging`, `planning`, `checking`, `running`, `done`, `error`), planner model (`local`/`cloud`) & complexity badges, and `detail.manifest` list.
- `web/src/components/PlanView.tsx`: View-only step list in numeric `id` order showing `call`, parents (`"after n1, n2"`), kind (`read`/`compute`/`condition`/`sign`/`tool`), live status (`waiting`/`running`/`done`/`skipped`/`failed`), output/error text, and an optional plain-SVG DAG diagram toggle.
- `web/src/components/ResultPanel.tsx`: Final `done` table with copyable transaction hashes, and plain-language `error` panel (`module`, `code`, `message`) with a `"Start over"` button.
- `web/src/components/ActivityLog.tsx`: Collapsible timestamped event log.
- `web/src/styles.css`: Single plain CSS stylesheet with light/dark theme via `prefers-color-scheme`, high-contrast provenance indicators, responsive narrow-window layout, and visible `:focus-visible` outlines.

## 3. Page Structure
Top-to-bottom single-page layout:
1. **Header & Connection (`HeaderBar`)**: Bridge connection badge, shortened account pill (full address on hover and click-to-copy), chain badge, actionable `"Next step"` guidance (`"Start the app..."`, `"Connect a wallet..."`, `"Switch the wallet to chain 31337"`, or `"Ready"`), and discovered EIP-6963 wallet buttons.
2. **Request Composer (`ComposerPanel`)**: Prompt box where pasting inserts `[[paste N]]` instead of inline text, file attach button (`.txt`, `.md`, `.csv`, `.pdf`), removable paste/document chips (local filename shown, never transmitted), data-vs-instructions notice, disabled reason banner, and Run / Stop buttons.
3. **Approval Card (`ApprovalCard`, when active)** & **Question Card (`QuestionCard`, when active)**: Positioned directly below the composer so signing requests and questions appear immediately in view.
4. **Run Timeline (`RunTimeline`)**: 5-step phase stepper (`tagging` -> `planning` -> `checking` -> `running` -> `done`, plus `error` state), planner model/complexity metadata, and attachment manifest lines.
5. **Plan View (`PlanView`)**: Read-only ordered list of planned steps (`id`, kind badge, parents, `call`, live status, output/error) with an optional plain-SVG graph toggle.
6. **Result / Error (`ResultPanel`)**: Final summary table with copyable `0x` transaction hashes or plain-language error explanation + `"Start over"` reset button.
7. **Activity Log (`ActivityLog`)**: Collapsible plain-text log of connection and transaction events.

## 4. State Model (`useReducer`)

### `AppState` Shape
```ts
{
  connection: {
    tokenPresent: boolean,
    port: string,
    bridgeStatus: "missing_token" | "disconnected" | "connecting" | "awaiting_wallet" | "connected",
    statusMessage: string,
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
    pastes: Array<{ num: number, text: string }>,
    docs: Array<{ id: string, label: string, localName: string, mime: string, sizeBytes: number, dataB64: string }>,
    nextPasteNum: number,
    nextDocNum: number,
    error: string | null,
  },
  run: {
    active: boolean,
    runId: string | null,
    phase: "idle" | "submitting" | "tagging" | "planning" | "checking" | "running" | "done" | "error",
    lastActivePhase: RunPhase | null,
    manifest: string[],
    plannerModel: string | null,
    complexity: number | null,
    plannedNodes: Array<{ id: string, type: string, call: string, parents: string[] }>,
    nodeStatuses: Record<string, { id: string, status: string, output?: string, source?: string, error?: string }>,
    doneRows: Array<{ id: string, tool: string, status: string, autoApproved: boolean, output?: string, source?: string, error?: string, txHash?: string }>,
    error: { module: string, code: string, message: string } | null,
    stopRequested: boolean,
  },
  pending: {
    question: { id: string, text: string, options: string[] } | null,
    request: PendingRequestState | null,
  },
  notice: { module: string, code: string, message: string } | null,
  logs: string[],
}
```

### Actions (`AppAction`)
- `INIT_CONNECTION`: Sets initial `tokenPresent`, `port`, and `statusMessage` after reading URL params once.
- `SET_BRIDGE_STATUS`: Updates `bridgeStatus` and `statusMessage`; clears `run.active`, `run.runId`, `pending.question`, and unhanded `pending.request` on disconnect while preserving a `request` already in `"awaiting_wallet"` phase.
- `SET_CONNECTORS`: Updates discovered EIP-6963 wallet connectors.
- `SET_WALLET` / `SET_WALLET_ERROR`: Updates connected `address`, `chainId`, `walletName`, `activeConnectorId`, or connection error.
- `SET_COMPOSER_TEXT` / `INSERT_PASTE` / `REMOVE_PASTE` / `ADD_DOC` / `REMOVE_DOC` / `SET_COMPOSER_ERROR`: Manages prompt text, in-memory paste tokens (`[[paste N]]`), local document attachments (enforcing the 5-attachment cap atomically in the reducer), and inline validation errors.
- `RUN_SUBMITTED`: Clears previous run outputs and notices and sets `run.active = true`, `phase = "submitting"`.
- `STOP_REQUESTED`: Marks `stopRequested = true` after sending `stop`.
- `STATUS_RECEIVED`: Applies `status` updates (`tagging` manifest, `planning` nodes/model/complexity, `running` node progress with optional `source`, `done` rows with optional `source`, `error` module/code/message for the active run while preserving any `"awaiting_wallet"` request).
- `QUESTION_RECEIVED` / `QUESTION_CLEARED`: Shows or hides the active button-only question card.
- `REQUEST_RECEIVED` / `REQUEST_HANDED_TO_WALLET` / `REQUEST_CLEARED`: Shows, transitions to `"awaiting_wallet"`, or hides the active signing approval card.
- `NOTICE_RECEIVED` / `DISMISS_NOTICE`: Displays or dismisses a notice for a rejected prompt (`run === ""`, exiting `"submitting"` if no run has started) or stray run error without clobbering an active run or pending request.
- `RESET_RUN`: Clears `composer`, `run`, and `notice` state while preserving wallet, bridge connections, and any in-flight `"awaiting_wallet"` request.
- `LOG`: Prepends a timestamped plain-text line to `logs` (capped at 200 entries).

## 5. Security Invariants
1. **Plain text only**: All server and attachment strings render through React text children (`{value}`), never `dangerouslySetInnerHTML`, `innerHTML`, or dynamic `style`/`className`/`href`.
2. **No persistent client storage**: Nothing typed, pasted, attached, or received is written to `localStorage`, `sessionStorage`, cookies, the URL, or `document.title`; the initial URL `token` is stripped at startup via `history.replaceState`.
3. **Loopback-only CSP**: `web/index.html` keeps `default-src 'self'; connect-src 'self' ws://127.0.0.1:* http://127.0.0.1:* http://localhost:*; script-src 'self'; style-src 'self' 'unsafe-inline'` with zero CDN requests.
4. **Wallet signing isolation**: Signing requests reach `@wagmi/core` (`sendTransaction` / `signTypedData`) only after explicit Approve click (or when `display.summary.auto_approved === true` strictly), after checking `getChainId(config) === msg.chain_id`, with one active request at a time.
5. **Local filenames stay local**: Document `file.name` is displayed locally in the chip list and never sent over WebSocket.

## 6. How to Build and Run
From `code/web/`:
- Install dependencies (already installed in this workspace): `npm install`
- Type-check and build production bundle: `npm run build` (`tsc --noEmit && vite build`)
- Run local dev server (loopback only, port 5173): `npm run dev`
- Start the Python app from `code/` and open the `#token=...&port=...` URL it prints on `http://127.0.0.1:5173/`.
