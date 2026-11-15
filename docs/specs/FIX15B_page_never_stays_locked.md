# FIX15B: the page can never stay locked after a run has ended

Follow-up to `docs/specs/FIX15_first_hand_test.md` (read it, and `docs/surfaced/FIX15.md`, first; that
package has just been applied). Surfaced file: `docs/surfaced/FIX15B.md`. You cannot run anything.
You may edit `web/src/`, `src/access_layer/app/`, `src/access_layer/bridge/`, `src/access_layer/dag/`,
`tests/`, `docs/bridge_protocol.md`, `docs/modules/`. Not `bench/`, prompts, `screening/`, `visibility/`.
Every Python change gets a test that fails without it; the suite must still pass; the page must build.

## What happened in the hand test
A transfer was sent by the wallet but never mined (wrong nonce). The page's wait for the receipt had no
time limit, so its wallet promise never settled. The app gave up waiting for the page and ended the run
with an error. The page showed the error, but because a wallet request was still "open" the request
box and every button stayed disabled for good. Only a reload recovered it.
FIX15 gave the receipt wait a 60 second limit. That is not enough: the page must not depend on the
wallet answering in order to become usable again.

## Required behaviour
1. **A run that has ended unlocks the page.** When the page receives a `status` with phase `error` or
   `done` for the active run, or a `cancel` for the open request, it clears the pending request and the
   wallet-open lock immediately, whatever the wallet promise is doing. Keep a per-request sequence
   number (read how `activeSeq` / `activeId` are used today): when the abandoned promise settles later,
   its result is ignored: no state change, no `result` message for a run the server has already
   closed. Log one line in the activity log.
   This replaces the FIX3B rule "the composer stays disabled while a wallet promise is unresolved" for
   the case where the server has ended the run. While the run is still active the lock stays.
2. **"Start over" always works**, including while the page is waiting on the wallet. It sends the
   existing stop/cancel message for the active run if there is one, clears the run view and the lock,
   and abandons the wallet promise as in point 1.
3. **A stale wallet window.** If the user approves in the wallet AFTER the run was abandoned, the
   transaction may still go out; the page cannot prevent that. When an abandoned promise settles with a
   transaction hash, show a persistent notice (text badge "Notice"): "A transaction you approved in the
   wallet after this run had ended was still sent: <hash>. It is not part of any current run." with
   the hash copyable.
4. **The app waits longer than the page.** Find the timeout the app/bridge uses while waiting for the
   page's `result` for a transaction (the one that fired in the hand test). It must be longer than the
   page's own receipt wait (60 seconds) plus a margin, so the page's `pending` result arrives first
   and the executor's classification from FIX15 A runs. Make both numbers named constants, state them
   in `docs/bridge_protocol.md`, and add a test that the server-side wait is the longer one. If the
   server-side wait still expires first, the executor must classify the transaction over RPC exactly as
   in FIX15 A when it knows the hash, and report `wallet_no_answer` ("The wallet did not answer in
   time. Check the wallet window before trying again.") when it does not.
5. `explainRunError` gains a line for `wallet_no_answer`. Update `docs/modules/web.md` (state shape and
   actions) and `docs/bridge_protocol.md`.

## When you finish
Files changed, tests added, surfaced entries, anything not done with the reason.
