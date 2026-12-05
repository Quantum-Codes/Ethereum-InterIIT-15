# Surfaced Design Questions & Observations: UI1 (`web/`)

## 1. `tests/pytest/test_bridge.py::test_web_page_csp_and_contract` checks deleted `main.ts` and static IDs in `web/index.html`
- Where: `tests/pytest/test_bridge.py:test_web_page_csp_and_contract` vs `web/index.html` and `web/src/`
- Question: `test_web_page_csp_and_contract` currently reads `web/src/main.ts` and asserts that `id="prompt-input"`, `id="run-btn"`, `id="stop-btn"`, `id="run-panel"`, `id="run-dag"`, `id="run-nodes"`, and `id="question"` appear directly inside `web/index.html`. In the React SPA, `web/index.html` mounts `<div id="root"></div>` and loads `/src/main.tsx`, while those element IDs live inside JSX components (`ComposerPanel.tsx`, `RunTimeline.tsx`, `PlanView.tsx`, `QuestionCard.tsx`) and `web/src/main.ts` is replaced by `web/src/main.tsx` + `web/src/bridge.ts` + `web/src/state.ts`. Additionally, `web/src/main.ts` could not be deleted in this session because shell commands are prohibited and no file-deletion tool is available.
- What I did for now: Preserved the matching semantic IDs in the React JSX components (`prompt-input`, `run-btn`, `stop-btn`, `run-panel`, `run-dag`, `question`, `request`, `approve`, `deny`, etc.), kept the CSP in `web/index.html` untouched, and did not edit `tests/pytest/test_bridge.py` (owned by APP2). Left `web/src/main.ts` on disk for the orchestrator to delete.
- Options: (a) Orchestrator deletes `web/src/main.ts` and APP2/orchestrator updates `test_web_page_csp_and_contract` to scan `web/src/**/*.{ts,tsx}` and verify CSP + React entry in `web/index.html`; (b) Keep static fallback IDs in `index.html` (undesirable for React).
- Risk if left as is: `tests/pytest/test_bridge.py::test_web_page_csp_and_contract` will fail until updated to inspect the React `web/src/` files instead of `web/src/main.ts` and static `index.html` elements.

## 2. Bridge protocol does not send the expected RPC `chain_id` on WebSocket connect
- Where: `docs/bridge_protocol.md`, `src/access_layer/bridge/server.py`, `web/src/components/HeaderBar.tsx`
- Question: `UI1_react_page.md` specifies showing `"Switch the wallet to chain 31337"` when the wallet is on the wrong chain, yet `BridgeServer` does not inform the page which chain ID the backend RPC uses when the WebSocket connects (mismatches are only surfaced later via `AppSession` `chain_mismatch` error or `request.chain_id` check).
- What I did for now: Defined `EXPECTED_CHAIN_ID = 31337` in `web/src/state.ts` and displayed `"Switch the wallet to chain 31337 (currently on chain ...)"` in the header guidance banner whenever `wallet.chainId !== 31337`, while keeping `isWalletReady` permissive for any `chainId > 0` (matching `main.ts`) so non-31337 test chains remain usable.
- Options: (a) Keep `31337` as a soft UI hint for the Anvil demo; (b) Have `BridgeServer` send an initial `server_hello` / `config` message carrying the RPC `chain_id`.
- Risk if left as is: If a demo or user intentionally runs against Sepolia or Mainnet, the header banner suggests switching to chain 31337 even though runs can still be submitted.

## 3. WebSocket `onclose` during an unhanded `request` in `main.ts` vs clean recovery
- Where: `web/src/main.ts:openSocket` (`sock.onclose`) vs `web/src/bridge.ts`
- Question: In `main.ts`, `sock.onclose` cleared `runActive` and hid `#question`, but did not cancel an unhanded `waitForPromptDecision()` or reset `busy` / `activeId`. If the bridge closed while an approval card was open before wallet hand-off and later reconnected, `busy` remained `true` and would reject subsequent requests with `"page busy"`.
- What I did for now: On `sock.onclose`, if `!handedToWallet` and an in-app approval prompt is pending, `bridge.ts` invokes `cancelPrompt()`, resets `busy`/`activeId`, and clears `pending.request` via `SET_BRIDGE_STATUS`. If `handedToWallet` is already `true`, the in-flight wallet promise still settles normally.
- Options: (a) Keep clean cancel on disconnect before wallet hand-off; (b) Keep `main.ts`'s `busy` state across disconnects (causes stuck UI on reconnect).
- Risk if left as is: Minimal; only improves recovery on bridge restart while preserving the `handedToWallet` guarantee.

## 4. Assumed `status.detail` shapes for `APP2` fields and incremental `status` updates
- Where: `docs/specs/UI1_react_page.md`, `docs/specs/APP2_attachments_app.md`, `src/access_layer/app/session.py`, `web/src/bridge.ts`
- Question: `docs/bridge_protocol.md` does not yet document `APP2`'s new `status` `detail` fields (`manifest`, `model`, `complexity`), and `AppSession` emits multiple `status` messages for the same phase (e.g. `planning` `{}` at start, then `planning` `{"nodes": [...]}` once planned). It is not specified whether `model`/`complexity` arrive on the first `planning` message, the `nodes` message, or a separate `planning` message.
- What I did for now: Assumed `tagging` `detail.manifest` is `string[]`, `planning` `detail.model` is `"local" | "cloud"` (any string accepted), and `detail.complexity` is a finite `number`. In `reducer` (`STATUS_RECEIVED`), optional fields (`manifest`, `plannerModel`, `complexity`, `plannedNodes`, `doneRows`, `error`) are updated only when present in that message so subsequent `{}` or partial updates in the same phase do not erase earlier metadata.
- Options: (a) Keep incremental merging in the reducer; (b) Require `APP2` to emit all `planning` fields in a single message.
- Risk if left as is: None unless `APP2` uses different property names than `manifest`, `model`, and `complexity` specified in `UI1_react_page.md` and `APP2_attachments_app.md`.

## 5. Paste token edge cases (`[[paste N]]`), hand-typed tokens, and empty/non-text clipboard pastes
- Where: `web/src/components/ComposerPanel.tsx` and `web/src/state.ts:buildWirePrompt`
- Question: How should the composer handle (a) a user deleting part of `[[paste N]]` or copy-pasting the `[[paste N]]` marker within the textarea, (b) pasting non-text data (e.g. an image or empty clipboard), and (c) pasting more than 200,000 characters?
- What I did for now: (a) Stored pastes by numeric ID (`nextPasteNum`) and scanned `text` left-to-right for `/\[\[paste (\d+)\]\]/g` on send; each match with a stored paste becomes one `\uFFFC` and appends `{ kind: "paste", text }` in order of appearance, while unmatched `[[paste ...]]` text stays plain text. Deleted/edited tokens are automatically dropped from the active chip list and at send time, while Ctrl+Z restores the token as long as the composer is not reset. Duplicate tokens count toward the 5-attachment limit. (b) Non-text/empty clipboard pastes are rejected with `"Only plain text pastes can be attached."` instead of creating empty attachments (which `front.tagger` rejects with `empty_attachment`). (c) Pastes over 200,000 characters are refused locally with an inline error.
- Options: (a) Current regex-based active token tracking; (b) Prevent editing inside `[[paste N]]` or deduplicate repeated tokens into a single attachment.
- Risk if left as is: If a user manually duplicates `[[paste 1]]` text inside the box, it counts as two paste entries in `attachments` and sends two `\uFFFC` markers; if a user manually types the literal U+FFFC character, `front.tagger` will reject with `paste_marker_mismatch`.

## 6. Browser MIME inference for `.md`, `.csv`, `.txt`, and `.pdf` attachments
- Where: `web/src/components/ComposerPanel.tsx:inferDocMime`
- Question: On Windows and some browsers, `File.type` is frequently empty (`""`) for `.md` files and `"application/vnd.ms-excel"` for `.csv` files, whereas `APP2` only accepts `text/plain`, `text/markdown`, `text/csv`, and `application/pdf` (`unsupported_attachment_type` otherwise).
- What I did for now: Mapped file extensions `.txt`, `.md`, `.csv`, `.pdf` (case-insensitive) to `text/plain`, `text/markdown`, `text/csv`, and `application/pdf` first, falling back to `file.type` only if needed, and refused empty files (`0` bytes) and files over `2 * 1024 * 1024` bytes (2 MiB) locally without ever sending `file.name`.
- Options: (a) Extension-first mapping for the four allowed extensions; (b) Rely strictly on `file.type` (fails on Windows for `.md` and often `.csv`).
- Risk if left as is: A file renamed with a `.txt`/`.md`/`.csv`/`.pdf` extension is tagged with that extension's MIME type; the backend `doc_text` still validates UTF-8 strictly for text types and rejects malformed content.

## 7. Fixed tool-kind table, `cond` vs `math` distinction, and auto-inserted `.approve` steps
- Where: `web/src/state.ts:getStepKind`, `mergePlanSteps`, `normalizeNodeStatus`
- Question: Both `math` and `cond` DAG nodes have `call = "math(...)"` and are distinguished only by `node.type` (`"math"` vs `"cond"`). Also, `dag.executor` auto-inserts `<nid>.approve` steps at runtime during `running` that were not in `planning`'s `detail.nodes`, and `AppSession` sends `"ok"`, `"true"`, `"false"`, `"submitted"`, `"denied"`, `"stray"` statuses rather than literal `"waiting"`, `"running"`, `"done"`, `"skipped"`, `"failed"`.
- What I did for now: `getStepKind` checks `node.type === "cond"` (`"condition"`) and `node.type === "math"` (`"compute"`) before consulting the fixed tool-name sets (`read`: `ask_user`, `allowance`, `get_permit2_allowance`, `get_bal`, `get_exchange_Rate`, `get_exchange_rate`, `check_registry`, `ens_resolve`, `doc_search`, `websearch`; `compute`: `math`; `sign`: `send`, `swap`, `swap_and_send`, `approve`, `permit`, `transferfrom`, `revoke_allowance`, `approve_permit2`, `sign_permit2_permit`; unknown: `"tool"`). Auto-inserted `<nid>.approve` steps arriving in `running` are merged in numeric order right after `<nid>` with kind `"sign"`. Server node statuses are normalized to `waiting`, `running`, `done`, `skipped`, and `failed` while retaining qualifiers such as `(submitted)`, `(true)`, `(false)`, `(stray)`, `(denied)`, and `(reverted)`.
- Options: Keep this mapping in `web/src/state.ts`; extend the fixed table whenever new tools are registered.
- Risk if left as is: Any future tool added to `access_layer.tools` without updating `web/src/state.ts` will render with kind `"tool"` (safe fallback per spec).

## 8. Untrusted source label phrasing (`"from document"` vs `"from a document"`) and untrusted text rendering
- Where: `src/access_layer/policy/trust.py` vs `docs/modules/policy.md` and `web/src/state.ts:getLineProvenanceBadges`
- Question: `policy/trust.py` formats `"doc"` origins as `"from document"`, whereas `docs/modules/policy.md` describes it as `"from a document"`. Also, `doc_search` / `websearch` extracted text (for `text` output or parsed fields) can appear in `display.summary.lines`, `PlanView` node outputs, and `ResultPanel` outputs; while all server strings are rendered strictly as plain text (never HTML/URL/attribute), an attacker-controlled document string could still attempt visual confusion via text content.
- What I did for now: `getLineProvenanceBadges` matches both `"from document"` and `"from a document"`, as well as `"from pasted text"`, `"from a web page"`, `"from an ENS lookup"`, `"read from the chain"`, and `"[UNTRUSTED]"`, applying both warning background/border colours and icon-free text badges on both summary lines and `sources` rows. Every server and attachment string is rendered strictly via React text nodes.
- Options: (a) Keep matching both `"from document"` and `"from a document"`; (b) Standardize `policy/trust.py` and `docs/modules/policy.md`.
- Risk if left as is: None; matching both variants is defensive and ensures document-sourced lines are always visibly badged.

## 9. TypeScript compilation, Vite bundle, and live wallet/browser flow not executed
- Where: `web/`
- Question: Per `COMMON.md` rule 8 and `UI1_react_page.md`, no shell commands (`npm run build`, `tsc --noEmit`, `vite build`, `pytest`) and no browser/wallet interactions were run.
- What I did for now: Verified types, imports, CSP rules, state transitions, and `@wagmi/core` calls by careful inspection against `web/src/main.ts`, `web/package.json`, `web/tsconfig.json`, `docs/bridge_protocol.md`, `src/access_layer/app/session.py`, and `src/access_layer/policy/summaries.py`.
- Options: Orchestrator deletes `web/src/main.ts`, runs `npm --prefix web run build`, updates/runs `tests/pytest/test_bridge.py`, and tests end-to-end against `python -m access_layer.app --settings examples/app_settings.json` with a browser wallet.
- Risk if left as is: Any minor TypeScript compiler diagnostic or live UI layout/browser quirk will only be caught when the orchestrator runs `npm run build` and tests in a browser.
