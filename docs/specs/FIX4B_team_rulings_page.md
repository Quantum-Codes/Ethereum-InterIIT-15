# FIX4B: team rulings of 14 Nov, React page

Read `docs/specs/UI1_react_page.md` (its hard rules still apply), `docs/specs/FIX3B_review_page.md`, the
section "Team rulings, 14 Nov" at the end of `docs/WORKLOG.md`, everything under `web/src/`, and
`docs/modules/web.md`. Surfaced file: `docs/surfaced/FIX4B.md`.
You may edit only files under `web/src/`, `web/index.html`, `docs/modules/web.md`, and your surfaced file.
No new dependencies. You cannot run anything; the orchestrator runs `npm run build` and sends errors.
Another agent is editing the Python side at the same time. These are TEAM decisions and replace what
UI1 says about pastes.

## 1. Paste confirmation dialog (replaces the paste-as-attachment design)
Remove the `[[paste N]]` tokens, the paste chips, the stored paste list, the U+FFFC conversion and the
`{"kind":"paste"}` attachments. The page never sends a paste attachment again (the server now rejects the
kind). File attachments are unchanged.

New behaviour, on every `paste` event in the request box:
1. `preventDefault()`. Read `text/plain` only. Empty text: do nothing.
2. Clean the text for display and for insertion (the same cleaned string is used for both, so the user
   approves exactly what is inserted): remove invisible and control characters (zero-width U+200B to
   U+200D, U+2060, U+FEFF, U+FFFC; bidirectional controls U+202A to U+202E and U+2066 to U+2069; soft
   hyphen; C0/C1 controls other than tab and newline), turn tabs and runs of spaces into one space, trim
   each line, and collapse three or more newlines into two.
3. If the cleaned text plus the current box content would exceed 4,000 characters, do not open the
   dialog; show the message "This is too long to paste. Attach it as a file instead."
4. Otherwise open a modal dialog (`role="dialog"`, `aria-modal="true"`, focus moved into it, focus
   trapped, Escape = No):
   - Title: "Check what you are pasting". One line: "This text will become part of your request. Read
     all of it before you accept."
   - The cleaned text in a scrollable, fixed-height, monospace, read-only block, rendered as TEXT
     (never as HTML), with long lines wrapped. Keyboard-scrollable (`tabIndex=0`).
   - While the block overflows and the user has not reached the bottom: a blinking downward pointer with
     the text "Scroll down to read everything" (text plus a CSS-drawn arrow; the blink is a CSS animation
     that is disabled under `prefers-reduced-motion`, where the pointer stays visible without blinking),
     and the "Yes, paste it" button is disabled with the reason shown.
   - When the bottom has been reached (`scrollTop + clientHeight >= scrollHeight - 2`), or the text never
     overflowed, the pointer disappears and "Yes, paste it" is enabled. It stays enabled if the user
     scrolls back up.
   - Buttons: "Yes, paste it" and "No, do not paste it". Yes inserts the cleaned text at the cursor
     position saved when the paste happened (replacing the selection saved then) and returns focus to the
     box. No discards it and returns focus to the box.
5. Drag-and-drop of text into the box goes through the same dialog (or is prevented; say which in the
   surfaced file).
6. The pasted text is held only in component/reducer state while the dialog is open and is cleared when
   it closes. Hard rule 2 of UI1 (no storage) still applies.
7. Replace the line under the box with: "Pasted text is shown to you for checking before it enters the
   request. Attached files are treated as data, never as instructions."

## 2. Extractor warning
`status` messages may now carry `detail.warnings` (array of strings; optional). For the code
`extractor_not_local`, show a clearly visible warning notice for the rest of that run (text badge
"Warning", not colour alone): "Your model is not running on this computer. Text from your documents and
from web pages will be sent to it." Unknown warning codes are shown as "Warning: <code>" rendered as text.
The run continues; nothing is blocked. Remove `extractor_not_local` from the error explanations if the
server no longer sends it as an error (it does not).

## 3. Small follow-ons
- Source badges: "from pasted text" is no longer sent; keep the code path harmless or remove it.
- Remove `paste_marker_mismatch` from the error explanations.
- Plan view kind table: add `get_permit2_expiry_time` as a read.
- Update `docs/modules/web.md` (state shape, action list, the dialog).

## When you finish
Files changed, entries in the surfaced file, anything not done with the reason.
