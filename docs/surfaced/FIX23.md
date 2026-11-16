# FIX23 — Surfaced Notes: Attachment & Paste Numbering and Model Timeout

## 1. Server-side wait covering planning verification
- Where: `src/access_layer/app/session.py` (`AppSession._execute_prompt`), `src/access_layer/bridge/server.py`, FIX23 Section 2.
- Question: FIX23 Section 2 asks to check that no server-side wait covering planning (for example a timeout on the whole run or the page's expectations during "planning") is shorter than 2 x 180 seconds (360s) plus question time.
- What I did for now: Audited `AppSession` and `BridgeServer`/`BridgeSession`. `AppSession.run_once()` has no global run timeout wrapping `_execute_prompt`. Questions (`ask_text`, `ask_question`) wait up to `DEFAULT_REQUEST_TIMEOUT_SECONDS = 300.0` seconds each. Individual LLM requests are bounded by `timeout_seconds` (default 180s for `llm`, 60s for `cloud_llm`). On the frontend, `web/src/bridge.ts` has no timeout while `phase === "planning"`. Therefore, no server-side wait covering planning is shorter than 2 x 180s plus question time. Left existing wait architecture untouched as directed by the spec.
- Options:
  - Maintain existing modular timeouts per model call and per bridge interaction (implemented).
  - Introduce an overall planning deadline across multiple turns.
- Risk if left as is: None; individual external calls and questions have dedicated timeouts.

## 2. Confirmation of removed attachment and removed paste exclusion from wire
- Where: `web/src/state.ts` (`buildDocAttachments`, `buildWireTextWithPastes`, `removePasteRange`), `web/src/components/ComposerPanel.tsx`, FIX23 Section 1.
- Question: Confirm that a removed file is not sent in `attachments` and a removed paste's text is not sent in `wireText`.
- What I did for now: Audited the data flow. `REMOVE_DOC` filters the file out of `state.composer.docs`. When `onRun` triggers, `buildDocAttachments(docs)` maps only over the remaining `docs` in state. `REMOVE_PASTE` deletes the substring range from `state.composer.text` and drops the paste entry from `state.composer.pastes`. On `onRun`, `buildWireTextWithPastes(text, pastes)` generates wire text from the spliced text and remaining ranges; neither the `<paste>` tags nor the removed paste text are included.
- Options:
  - Pure position-based labeling on UI with stable internal IDs (implemented).
- Risk if left as is: None; verified in state transition logic.
