# UI1: rewrite the wallet page in React so it is usable

Read `docs/specs/COMMON.md` first. Rules 5, 7, 8 and 10 apply to you as written; the Python-specific rules
do not. Surfaced file: `docs/surfaced/UI1.md`. Then read `web/src/main.ts` (the whole file: it is the
current page and every behaviour in it must survive), `web/index.html`, `web/package.json`,
`web/vite.config.ts`, `docs/bridge_protocol.md`, `docs/specs/APP1_page_app.md`, and section 1 and 3 of
`docs/specs/APP2_attachments_app.md` (the new wire format; the server side is being built by another agent
at this moment and `docs/bridge_protocol.md` does not show it yet).

## Goal
The page works but is a bare developer panel. Make it something a person can use on a clean laptop in a
two-minute judged demo: obvious what to do first, obvious what is about to be signed and where each value
came from, obvious what happened.

## Files you own (touch nothing else)
- everything under `web/src/` (delete `main.ts` once `main.tsx` replaces it; create components as needed)
- `web/index.html`, `web/vite.config.ts`, `web/tsconfig.json`
- `docs/surfaced/UI1.md`, `docs/modules/web.md` (new: structure of the page, state model, how to build)
Do NOT edit `web/package.json`: React 18, `react-dom`, their types and `@vitejs/plugin-react` are already
installed by the orchestrator. Use NO other new dependency (no UI kit, no CSS framework, no router, no
state library, no icon package). Plain CSS in one file under `web/src/`. If you believe another package is
needed, surface it and do without.

## Hard rules (security; these are judged)
1. Every string that comes over the WebSocket is rendered as text. Never `dangerouslySetInnerHTML`, never
   `innerHTML`, never build a URL or a `style`/`class`/`href` value from server or attachment text.
2. Nothing the user typed, pasted or attached, and nothing received, is written to `localStorage`,
   `sessionStorage`, cookies, the URL or `document.title`.
3. The Content-Security-Policy in `index.html` is not loosened. If the React build needs a change (it
   should not for a production build), surface it instead of changing it.
4. The page talks only to the local bridge WebSocket and to the wallet extension (EIP-6963 through
   `@wagmi/core`, as today). No other network request, no fonts or assets from a CDN.
5. The wallet flow is unchanged in substance: the page never signs by itself; a signing request is handed
   to the wallet only after the user's Approve click, except when `display.summary.auto_approved === true`
   (strict boolean), exactly as `main.ts` does today; chain-id check before hand-off; wallet rejection maps
   to `rejected`; `cancel` handling as today; one request at a time.
6. Keep the wire protocol byte-compatible with `main.ts` for every existing message, and add only what is
   listed under "New protocol pieces".

## New protocol pieces (page side)
- `prompt` gains an optional `attachments` array:
  `{"kind":"paste","text":"..."}` and `{"kind":"doc","mime":"text/plain","data_b64":"..."}`.
  At most 5 attachments; a file over 2 MB is refused in the page with a clear message. The file NAME is
  shown to the user locally but never sent.
- Each paste corresponds, in order of appearance, to one U+FFFC character in `text`.
- `status` phase `tagging` may carry `detail.manifest` (array of strings); phase `planning` may carry
  `detail.model` (`"local"` or `"cloud"`) and `detail.complexity` (number). All optional: the page must work
  when they are absent.

## What to build
A single-page layout, top to bottom, usable at laptop width and at a narrow window:
1. **Header and connection.** Wallet connect (list of discovered EIP-6963 wallets as buttons), connected
   account (shortened, full on hover/click-to-copy), chain id, bridge connection state. When something is
   missing the page says exactly what to do next ("Start the app", "Connect a wallet", "Switch the wallet to
   chain 31337").
2. **Request composer.** A text box, an "Attach file" control (`.txt,.md,.csv,.pdf`; several files), and a
   Run / Stop button.
   - Pasting into the box does NOT insert the pasted text. It inserts a visible token `[[paste N]]` at the
     cursor and stores the text in memory; a chip list under the box shows each paste (first 80 characters)
     and each attached file ("Document 1", with its local name) with a remove button. Removing a paste chip
     removes its token; deleting a token by hand drops that paste at send time. On Run, every remaining
     token becomes one U+FFFC and the pastes are sent in order of appearance. `[[paste` typed by hand with
     no stored paste is sent as plain text.
   - A short line under the box explains why: "Pasted text and files are treated as data, never as
     instructions."
   - Disabled, with the reason shown, while not connected or while a run is active.
3. **Run timeline.** The phases (`tagging`, `planning`, `checking`, `running`, `done`, `error`) as a
   stepper. Show the manifest lines, which model planned and the complexity number when present.
4. **Plan view.** The planned DAG as a readable list of steps in id order, each showing its call, its
   parents ("after n1, n2"), its kind (read / compute / condition / sign, derived from the tool name with a
   fixed table in the page; unknown tool -> "tool"), and its live status (waiting, running, done, skipped,
   failed) with the output or error text when the server sends it. View only: no editing, no deleting.
   A graph drawing is optional; if you draw one, do it with plain SVG and no library, and keep the list.
5. **Approval card.** The most important element. When a request arrives: a card that cannot be missed,
   with `display.summary.title`, each line of `display.summary.lines` on its own row, the `authorises`
   sentence set apart, and Approve / Deny. A line containing `[UNTRUSTED]`, or whose source label says it
   came from a document, pasted text or the web, is visually marked (colour AND an icon-free text badge such
   as "from document": never colour alone). If there is no summary, the existing "No summary supplied"
   warning and the raw request stay. The raw request (to, value, data or typed data) is available behind a
   "Show raw request" toggle. Auto-approved requests show the badge and no buttons, as today.
6. **Question card.** Button-only choices, as today.
7. **Result.** The final table from `done`, with transaction hashes copyable, and a plain-language error
   panel for `error` (module, code, message) with a "Start over" button that clears the run view but keeps
   the connection.
8. Light and dark theme from `prefers-color-scheme`; visible keyboard focus; every control reachable by
   keyboard; buttons have text labels.

## State model
One reducer (`useReducer`) holding connection, wallet, composer, run and pending-request state; WebSocket
and wallet side effects in one module that dispatches actions. Components are presentational. Write down
the state shape and the action list in `docs/modules/web.md`.

## You cannot run anything
No compiler, no dev server, no browser. Write strictly typed TypeScript that compiles under the existing
`tsconfig.json` settings plus `"jsx": "react-jsx"`; avoid clever types. The orchestrator runs `npm run
build` in `web/` and sends you the errors.

## Surface in `docs/surfaced/UI1.md`
Every behaviour of `main.ts` you were unsure how to preserve, anything in the protocol the page cannot
display safely, and every assumption about message shapes that `docs/bridge_protocol.md` does not state.
