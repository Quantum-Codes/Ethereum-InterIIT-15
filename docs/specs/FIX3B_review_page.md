# FIX3B: review findings, React page

Read `docs/specs/UI1_react_page.md` (its hard rules still apply), then
`docs/review/ROUND2_front_app_page.md` in full, then everything under `web/src/` and
`docs/bridge_protocol.md`. Surfaced file: `docs/surfaced/FIX3B.md`.
Ignore the "Spec says" lines in the review file (often not real quotes); use "What happens" to locate code.
You may edit only files under `web/src/`, `web/index.html`, `docs/modules/web.md`, and your surfaced file.
No new dependencies. You cannot run anything; the orchestrator runs `npm run build` and sends errors.
Another agent is editing the Python side at the same time.

## Fixes
1. **The summary stays on screen while the wallet is open.** After the Approve click, dispatch
   `REQUEST_HANDED_TO_WALLET`; the card stays mounted showing the same summary with the buttons replaced by
   "Waiting for your wallet". Clear it only when the wallet promise settles (success, rejection or error)
   or on a `cancel` that arrives before hand-off. Same path for auto-approved requests.
2. **Reconnect during signing.** While a wallet promise is unresolved, the composer stays disabled with the
   reason "A wallet request is still open", across disconnect and reconnect. When it settles after a
   reconnect, send the `result` if the socket is open (the server keeps late results), then unlock.
3. **`busy` and stray errors.** A `status` `error` whose run id is `""` (a rejected prompt) shows as a
   notice and does not reset an active run or a pending request. A `status` `error` for the active run
   ends that run and clears a pending question, but a request already handed to the wallet stays (fix 1).
4. **Unknown `status.phase`** is ignored (and noted in the activity log), not shown as "running".
5. **Wallet disconnect** (account removed in the extension): send a `hello` with `address: null`. The
   Python agent is making the server accept that as "no wallet". `onopen` must not show the page as ready
   to run until a `hello` with a wallet address has been sent.
6. **Composer limits match the server:** text at most 4,000 characters, at most 5 attachments, a file at
   most 2 MB, an empty paste or empty file refused, with a visible message for each.
7. **Error explanations.** `explainRunError` gains plain-language lines for: `extractor_not_local`,
   `pdf_extractor_missing`, `unsupported_attachment_type`, `bad_attachment_encoding`,
   `attachment_too_large`, `too_many_attachments`, `paste_marker_mismatch`, `not_in_source`,
   `unknown_attachment`, `needs_explicit_steps`, `insufficient_allowance`, `insufficient_balance`,
   `raw_spender_rejected`, `unknown_spender`, `untrusted_from`, `redirect_refused`, `bad_prompt`,
   `malformed_address`.
8. **Labelled text outputs.** A node status that arrives with a `source` field next to `output`
   (`"document"`, `"pasted text"` or `"web"`) is shown with a visible text badge ("from document",
   "from pasted text", "from the web") in a bordered block, so text written by a document's author can
   never look like a message from the app. Outputs without `source` render as today.

## When you finish
Files changed, entries in the surfaced file, and any finding you did not fix with the reason.
