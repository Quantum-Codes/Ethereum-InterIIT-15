# Surfaced Notes: FIX4B (`web/`)

1. **Drag-and-drop handling (`ComposerPanel.tsx`)**: Text dragged and dropped onto the request textarea (`onDrop`) calls `preventDefault()`, reads `text/plain` only, and goes through the exact same cleaning, 4,000-character limit check, and `PasteConfirmDialog` confirmation flow as `onPaste` (replacing the textarea's current selection range on accept). Non-text drops (such as files or images without `text/plain`) are prevented and ignored.

2. **Paste cleaning edge cases (`state.ts:cleanPastedText`)**:
   - `\r\n` is normalized to `\n` before C0/C1 control stripping so Windows clipboard line endings stay intact while lone `\r` and other non-tab/non-newline C0/C1 controls (including `\u007F` DEL) are removed.
   - If the raw pasted text is non-empty (e.g. only spaces or invisible characters) and cleans down to `""`, the paste is treated as empty and ignored without opening the dialog.
   - For the 4,000-character check, the composer checks the resulting length after replacing the saved selection (`text.length - (selectionEnd - selectionStart) + cleaned.length > 4000`).

3. **Python bridge contract test (`tests/pytest/test_bridge.py::test_web_page_csp_and_contract`)**: Not edited by FIX4B (outside owned files). Note that line 752 currently checks for `"paste"` in `web/src/` and will need updating by FIX4A alongside the Python-side removal of `"paste"` attachments.

4. **Build verification**: `npm run build` (`tsc --noEmit && vite build`) could not be run in this package (no shell execution permitted); orchestrator verification is needed.
