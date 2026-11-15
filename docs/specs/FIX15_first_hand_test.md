# FIX15: fixes from the first hand test with a real wallet (15 Nov)

Read `docs/specs/COMMON.md`, then the section "15 Nov: first hand test" at the end of `docs/WORKLOG.md`.
Surfaced file: `docs/surfaced/FIX15.md`. You cannot run anything.
You may edit `src/access_layer/` (not `screening/`, not `visibility/`), `tests/`, `web/src/`,
`docs/bridge_protocol.md`, `docs/modules/`, `README.md`, `examples/`. Not `bench/`, not the prompts,
not `reference_experiments/`.
Every Python change gets a test that fails without it; the suite (729) must still pass. The page must
still build (`tsc --noEmit` is strict: write carefully typed code).

## A. A transaction that is still pending must not be reported as failed
What happened: the user restarted the local chain, the wallet kept yesterday's nonce and sent the
transfer with nonce 1 while the chain expected 0. The chain queued it for ever. The page's wait for the
receipt gave up, sent a `result` with status `error`, and the executor reported `tx_failed:
transaction not successful`, although nothing had failed: the transaction was (and is) pending.
1. Page (`web/src/bridge.ts`): give the receipt wait an explicit timeout (60 seconds). When it times
   out, or the wait fails for any reason AFTER a hash was obtained, send
   `{"type":"result","id":...,"status":"pending","hash":...}` (a new status; document it in
   `docs/bridge_protocol.md`). `error` stays for failures before a hash exists.
2. Executor (`dag/executor.py`, and the bridge layer if it filters statuses): on a `result` that is not
   `success` and carries a hash, look the transaction up over the app's own RPC
   (`eth_getTransactionByHash`, `eth_getTransactionReceipt`, `eth_getTransactionCount(from, "latest")`)
   and classify:
   - a receipt exists with success status: treat as success (the page was just slow);
   - a receipt exists with failure status: `tx_reverted`, message "The transaction was mined but
     reverted. Nothing was transferred.";
   - no receipt, transaction known, its nonce is HIGHER than the account's current nonce:
     `tx_stuck_nonce_gap`, message "The wallet sent this transaction with nonce N but the chain expects
     M, so it will wait for ever. This usually means the local chain was restarted. In MetaMask: Settings,
     Advanced, Clear activity tab data, then try again." (N and M are numbers; they are not secrets);
   - no receipt, transaction known, nonce not higher: `tx_pending`, message "The transaction was sent
     and is still waiting to be mined. Check your wallet before sending it again.";
   - transaction unknown to the node: `tx_not_found`, message "The wallet reported a transaction that
     this chain does not know. Check that the wallet is on the same network as the app.".
   `tx_failed` remains only for a result without a hash that is not a rejection, and its message
   becomes "The wallet could not send the transaction." The wallet's own error text is kept in the
   local log details only (it is not shown as the headline).
   For every one of these the run stops as today, later steps do not run, and the cap charge for the
   step follows the existing rule for a failed step, EXCEPT `tx_pending` and `tx_stuck_nonce_gap`: say
   in the surfaced file what the cap accounting does for them today and do not change it.
3. Page: `explainRunError` gains plain lines for the five codes; the error panel shows the hash
   (copyable) when the error carries one.
4. Tests with the fake RPC and fake bridge for each of the five outcomes.

## B. Paste marks are kept by the page, not shown in the box
Team feedback: the `<paste>` and `</paste>` marks appeared as text in the request box. They should be
invisible to the user and added only when the request is sent. A request can hold several pastes, so
one "paste" field is not enough: the page must remember WHERE each paste sits in the text.
- The textarea holds the plain text only. State holds an ordered list of paste ranges
  `{id, start, end}` (character offsets into the box text, never overlapping).
- "Yes, paste it" inserts the cleaned text at the saved cursor position and records its range. A paste
  whose insertion point lies inside an existing range is refused with the existing message.
- On every edit of the box, update the ranges from the change (compute the common prefix and suffix of
  the old and new text to find the edited span and its length change): an edit entirely before a range
  shifts it; entirely after leaves it; an edit inside a range changes its length (it stays pasted
  text); an edit that crosses a range boundary shrinks the range to the part that survives; a range
  that becomes empty is dropped. Put this in one pure function in `state.ts` with the cases written
  as comments, so it can be reasoned about.
- The user must still SEE which text was pasted. Under the box show one chip per paste: "Pasted text
  N", its first 60 characters (as text), its length, and a Remove button that deletes that range's
  text from the box. Also render a read-only "What will be sent" preview line under the chips that
  shows the request with each pasted span visibly marked by a bordered, labelled inline box ("pasted")
  built from React elements (never HTML strings). No overlay tricks on the textarea itself.
- At Run, build the wire text by inserting `<paste>` before and `</paste>` after each range, last
  range first. The 4,000 character limit counts the marks. If the user TYPES the literal text
  `<paste>` or `</paste>` in the box, refuse Run with "Remove the text <paste> from your request." (the
  server would otherwise read it as a mark).
- The server side and the wire format do not change. Remove the old "A <paste> mark is broken" path if
  it can no longer happen. Update the line under the box to: "Pasted text is shown to you for checking
  first and is marked as pasted when your request is sent. Attached files are treated as data, never as
  instructions." Update `docs/modules/web.md`.

## C. "1 500" is two numbers (team veto)
`webfetch/validate.py` treats a number as part of a grouped number when digits are joined by a space,
a non-breaking space, a thin space or an apostrophe ("1 500", "1'500" read as 1500, so 500 is refused
as a candidate). The team vetoes this: those are separate numbers. Remove that rule. "500" is then a
valid candidate in "1 500". Comma grouping is unchanged ("1,500" is still 1500 and "500" does not match
inside it), and the minus and dash rules are unchanged. Rewrite the tests that asserted the old rule.

## D. The default settings are local
- `examples/app_settings.json` becomes the local-only configuration (what
  `examples/app_settings.local.json` is today). The configuration with a cloud model moves to
  `examples/app_settings.cloud.json`. Delete `examples/app_settings.local.json` by making it
  unnecessary: update every reference (README, docs, tests) to the new names; if you cannot delete a
  file, empty references to it and say so in the surfaced file.
- README: the run command uses `examples/app_settings.json`; one paragraph says how to add a cloud
  model and what that sends out.

## When you finish
Files changed, tests added and rewritten, surfaced entries, anything not done with the reason.
