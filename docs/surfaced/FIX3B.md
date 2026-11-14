# Surfaced Design Questions & Observations: FIX3B (`web/`)

## 1. Wire payload shape for `hello` on wallet disconnect (`address: null`)
- Where: `web/src/bridge.ts:sendHello`, `docs/bridge_protocol.md`
- Question: Fix 5 instructs sending a `hello` with `address: null` when the wallet disconnects in the extension, and coordinating with the Python agent (`FIX3A`) so the server accepts it as "no wallet". Because `chainId` may or may not be meaningful when no account is connected, the exact minimal schema (`{"v": 1, "type": "hello", "address": null}` vs also including `chainId: null, wallet: ""`) is not yet finalized in `docs/bridge_protocol.md`.
- What I did for now: Sent `{"v": 1, "type": "hello", "address": null}` whenever `!address` (both on `sock.onopen` if no wallet is connected and on `watchAccount` disconnect), and transitioned `connection.bridgeStatus` to `"awaiting_wallet"` (never `"connected"`) until a `hello` with a non-null `address` and positive `chainId` is sent.
- Options: (a) Keep `{ v: 1, type: "hello", address: null }`; (b) Include `chainId` / `wallet` keys if `BridgeServer` requires them.
- Risk if left as is: If `FIX3A`'s `hello` handler expects a `chainId` key even when `address` is `null`, the disconnect `hello` could be dropped; verify against `FIX3A`'s `src/access_layer/bridge/server.py`.

## 2. Literal `U+FFFC` handling and `4,000`-character prompt length measurement in the composer
- Where: `web/src/state.ts:buildWirePrompt`, `web/src/state.ts:getWireTextLength`, `web/src/components/ComposerPanel.tsx`
- Question: `BridgeServer` checks `len(text) > 4000` on the wire prompt where each paste marker is a single `U+FFFC` character, whereas the textarea holds `[[paste N]]` markers (9+ characters each). Also, a user manually typing or dragging a literal `U+FFFC` into the textarea would trigger `paste_marker_mismatch` on the backend.
- What I did for now: Measured the `4,000`-character limit in `ComposerPanel` against `wireText.length` (where each active `[[paste N]]` counts as 1 character), and stripped any literal `U+FFFC` characters in `buildWirePrompt` / `getWireTextLength` before substituting `[[paste N]]` tokens.
- Options: (a) Strip literal `U+FFFC` silently on send (implemented); (b) Reject literal `U+FFFC` in `ComposerPanel` with an inline error before sending.
- Risk if left as is: Minimal; silently stripping stray literal `U+FFFC` avoids accidental `paste_marker_mismatch` errors while preserving legitimate paste tokens.

## 3. `source` field on `done` rows vs `running` node status messages
- Where: `web/src/bridge.ts:handleStatus`, `web/src/state.ts:normalizeDoneRows`, `web/src/components/PlanView.tsx`, `web/src/components/ResultPanel.tsx`
- Question: Fix 8 specifies rendering a visible text badge (`"from document"`, `"from pasted text"`, `"from the web"`) in a bordered block when a node status arrives with a `source` field next to `output`, without specifying whether `status` `"done"` `detail.rows` will also include `source`.
- What I did for now: Handled optional `source` on both `status` `"running"` (`NodeProgress` in `PlanView.tsx`) and `status` `"done"` (`DoneRow` in `ResultPanel.tsx`) using the shared `formatOutputSourceBadge` helper and `.sourced-output-block` bordered styling.
- Options: (a) Support `source` on both `running` progress and `done` rows (implemented); (b) Restrict `source` rendering to `running` node progress only.
- Risk if left as is: None; if `done` rows omit `source`, they render identically to before.

## 4. `npm run build` / TypeScript compilation and live browser flow not executed
- Where: `web/`
- Question: Shell commands were disabled for this task, so `npm run build` (`tsc --noEmit && vite build`), `pytest`, and live WebSocket + browser extension wallet testing could not be run.
- What I did for now: Checked all modified TypeScript types, JSX props, imports, reducer actions, and CSS classes by static inspection against `web/tsconfig.json` (`strict: true`, `jsx: "react-jsx"`).
- Options: Orchestrator runs `npm --prefix web run build`, checks `FIX3A` + `FIX3B` wire compatibility (`hello` with `address: null`, `status` `error` with `run: ""`, `source` on `doc_search`/`websearch` node outputs), and tests the reconnect-during-signing and approval flows in a browser.
- Risk if left as is: Any minor TypeScript diagnostic or visual/DOM quirk will only surface when the orchestrator runs `npm run build` and browser verification.
