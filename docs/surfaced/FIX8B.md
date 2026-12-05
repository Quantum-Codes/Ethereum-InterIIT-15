# Surfaced Notes: FIX8B (`web/`)

## 1. Server 10-block limit vs. client Run validation
- Where: `docs/specs/FIX8_paste_tags.md` Part A §2 vs Part B §4; `web/src/state.ts:parsePasteBlocks`; `web/src/components/ComposerPanel.tsx:handleRunClick`
- Question: Part A §2 specifies at most 10 `<paste>...</paste>` blocks on the server (`ModuleError("front.tagger", "bad_paste_block")`), whereas Part B §4 specifies `(same rule as the server: pairs match, no nesting, not empty)` with the fixed refusal message `"A <paste> mark is broken. Delete the leftover mark or paste again."` and does not mention a client-side block-count limit or message.
- What I did for now: Enforced pairs-match, no-nesting, and non-empty-after-trim checks in `parsePasteBlocks` and `handleRunClick` with the exact Part B §4 message, and added a `bad_paste_block` entry to `explainRunError` in `web/src/state.ts` so a server-side `bad_paste_block` rejection (including >10 blocks) displays a clear explanation.
- Options: Keep the 10-block cap enforced on the server only (current), or add a client-side 10-block cap check at paste/Run time with a dedicated message.
- Risk if left as is: If a user pastes 11 or more separate blocks, the page allows clicking Run and the server rejects the prompt with `bad_paste_block` instead of refusing earlier in the composer.

## 2. Selection overlapping an existing paste block or broken marks on paste/drop
- Where: `docs/specs/FIX8_paste_tags.md` Part B §5; `web/src/state.ts:getPastePositionError`; `web/src/components/ComposerPanel.tsx:openPasteDialog`
- Question: Part B §5 refuses a paste while the cursor is inside an existing paste block, but is silent on (a) a non-collapsed selection partially overlapping a block, (b) a selection enclosing an entire `<paste>...</paste>` block (such as Select All + paste), and (c) pasting when existing `<paste>`/`</paste>` marks in the box are already broken.
- What I did for now: Refused any paste or drop whose selection starts or ends strictly inside `[block.start, block.end)` (including inside the `<paste>` or `</paste>` tag text itself) with `"Cannot paste inside existing pasted text. Move the cursor outside the pasted text and try again."`. Allowed pasting when the selection is completely outside all blocks or cleanly encloses entire block(s) to replace them. When existing paste marks outside the replaced selection are already broken, refused the paste with `"A <paste> mark is broken. Delete the leftover mark or paste again."`.
- Options: Allow full-block replacement and refuse partial overlaps (current), or refuse any selection touching `[block.start, block.end]` even when replacing the entire box.
- Risk if left as is: Low; full-box replacement (e.g. `Ctrl+A` + paste) works while partial-overlap corruption and nested blocks are prevented.

## 3. Stripping `<paste>` and `</paste>` forms in `cleanPastedText`
- Where: `docs/specs/FIX8_paste_tags.md` Part B §1; `web/src/state.ts:cleanPastedText`
- Question: Whether constructed/nested paste tags (such as `<<paste>paste>`) or self-closing forms (`<paste/>`) should be stripped, and how an attribute containing `>` (such as `<paste title="a>b">`) behaves.
- What I did for now: Normalized `\r\n` and stripped invisible/control characters first (so `<\u200Bpaste>` is exposed), then repeatedly stripped `/<\s*\/?\s*paste(?:(?=\s|\/|>)[^>]*)?>/gi` until unchanged (so `<<paste>paste>` cannot re-form `<paste>`), before collapsing spaces, trimming lines, and collapsing 3+ newlines into 2.
- Options: Loop-strip until stable (current), or single-pass regex replacement (which would allow `<<paste>paste>` to survive into the inserted block and break pairing).
- Risk if left as is: An attribute containing `>` (e.g. `<paste a=">">`) stops the match at the first `>`, leaving trailing characters (`">`); the server tagger still rejects stray `<` or `>` characters in requests.

## 4. Drag-and-drop caret position in browsers
- Where: `web/src/components/ComposerPanel.tsx:handleDrop`
- Question: When `onDrop` calls `e.preventDefault()`, `textarea.selectionStart` / `selectionEnd` reflects the textarea's selection prior to the drop rather than the pointer's drop offset.
- What I did for now: Kept the existing `FIX4B` selection-reading path so drag-and-drop runs through the exact same `openPasteDialog` validation (cleaning, cursor-inside-block check, 4,000-char check with tags, and `PasteConfirmDialog`) as `onPaste`.
- Options: Use `selectionStart`/`selectionEnd` (current), or prevent text drops altogether.
- Risk if left as is: Dropping text while the caret sits inside an existing `<paste>...</paste>` block is refused even if the user dropped onto text outside the block, until the caret is moved outside.

## 5. Build and test verification
- Where: `web/`, `tests/pytest/test_bridge.py::test_web_page_csp_and_contract`
- Question: Shell commands cannot be run in this work package.
- What I did for now: Checked TypeScript types, JSX syntax, and `tests/pytest/test_bridge.py` CSP/DOM-sink/contract assertions by inspection only.
- Options: Orchestrator must run `npm run build` in `web/` and `pytest` in `code/`.
- Risk if left as is: Any TypeScript compilation error or subtle UI regression will not be detected until the orchestrator runs the build and tests.
