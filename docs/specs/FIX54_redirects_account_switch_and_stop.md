# FIX54: own-IP redirects (C12), account/chain switch and lock (C15), and a stopped run really stops

Repository: `D:\Code\0 InterIIT Ethereum\code` (branch `main`). Read `AGENTS.md` first. Code freeze is end of
**2 Dec 2026**; this must land before it. C12 and C15 come from the outside-model audits (`docs/external_audits/README.md`).

**Other work in the same folder at the same time:**
- The team lead's session is editing `src/access_layer/policy/_verify.py` and, in `src/access_layer/dag/executor.py`,
  only the place where `expected_router` is passed to the verifier (FIX53). Do not edit `_verify.py`. In
  `executor.py` make only small, local edits away from that call, and re-read the file right before each edit.
- Another agent (FIX55) is moving secrets into the OS keystore: it edits the `.env` / API-key / PIN-file code in
  `app/session.py`, `app/__main__.py`, `app/oa_tickets.py` and a new `app/secrets_store.py`. Do not touch those parts.
  If you must edit `app/session.py`, make small local edits only (never rewrite large blocks), and re-read right before
  each edit.

## C12: own-IP consent follows a redirect to another host, and the new host is not shown

`src/access_layer/net/transport.py`, `_open`. When the user allowed "Use my IP" for host A (or `mode` is `"direct"`),
the direct opener follows HTTP redirects (urllib's default `HTTPRedirectHandler`). A redirect to host B is then fetched
from the user's own IP although the user only agreed for A, and B never appears in "What left this computer"
(`_notify` is called only for A). Through Tor a redirect also reaches B, and B is not reported either.

Fix:
- Install a redirect handler on every opener this module builds (Tor and direct) that, for a redirect to a DIFFERENT
  host, re-enters the same decision as a fresh request to that host: on the Tor path it goes through Tor and is
  reported with `_notify(B, "tor")`; on an own-IP path it is allowed only if B is itself already allowed for own IP
  in this prompt (or mode is `"direct"`), otherwise it is refused with a plain `tor_blocked` style error naming B, never
  silently fetched from the own IP. Same-host redirects behave as today.
- Every host actually contacted, including redirect targets, is reported through `_notify` with its real route, so it
  appears in "What left this computer".
- Keep loopback behaviour unchanged.

## C15: account or chain switch before a run starts; lock and the auto-approve totals

`src/access_layer/bridge/server.py` (`hello` handling, `_cancel_active_run`, the prompt queue) and
`src/access_layer/policy/auto_approve.py`.
- A prompt that is queued but not yet started when the wallet account or chain changes must be cancelled, the same way
  a running one is (`_cancel_active_run` with the existing "account or network changed" reason), so it never runs
  against a different account or chain than the one it was typed for. The page must show the existing message.
- The per-session auto-approve running totals (`AutoApprover`) must never carry across a change of account or chain:
  key them by (account, chain) or reset them on such a change. Principle: nothing an attacker can trigger WITHOUT the
  PIN may refresh the budget (so a plain reconnect must not reset it); a reset when the session is locked and later
  unlocked with the PIN is acceptable. Decide, implement, and say why in the report.

## A stopped or trashed run must really stop in the backend

Team lead: "when we trash a run then the existing one just keeps running in the backend". Decision (team lead's
session): stop it in the backend. For an app that signs transactions, "let it run in the background" is wrong: a run
the user threw away must never show a new approval card, ask MetaMask to sign, or auto-approve anything.

1. Find what the page sends when the user trashes or clears a run or a chat, and when they press Stop
   (`web/src/bridge.ts` `sendStop`, the "stale run" handling around lines 640-655 and 770-780, and any trash/clear
   button in the components). Make sure every one of them sends `stop` for the run that is active or starting.
2. In the backend (`bridge/server.py` `stop` handling, `_cancel_active_run`, the session and the DAG executor), make
   the stop take effect at the next safe point:
   - no new step starts after the stop;
   - no new signing request, approval card or auto-approval is issued after the stop (check right before a signing
     request is sent, not only between steps);
   - a planner / model call already in flight may finish, but its result is discarded and nothing runs from it;
   - a transaction that was already broadcast cannot be unsent: keep watching its receipt and show it in the
     activity log as "sent before you stopped the run", so the user knows.
   - the run record shows the run as stopped by the user.
3. Do not change what is signed for runs that are not stopped.

## Tests to write first (each must fail before your fix where it is a bug; say which in the report)

- C12 (no network; fake openers like `tests/pytest/test_net_transport.py`): own-IP allowed for A, A redirects to B → B is not
  fetched directly, error names B; Tor path redirect A → B → both A and B notified with route "tor"; same-host redirect
  unchanged.
- C15: account change while a prompt is queued → the prompt is cancelled and never planned; auto-approve totals do not
  carry to a new account/chain; a reconnect without the PIN does not reset them.
- Stop: a stop sent while the planner call is in flight → no step runs; a stop while a step before a signing step is
  running → no signing request is sent; a stop after broadcast → the receipt is still watched and reported.

## Checks (from `code/`), all must pass

```
.venv/Scripts/python.exe -m pytest -q --tb=short
npm --prefix web run build
cd evidence/attack_suite_v1 && ../../.venv/Scripts/python.exe harness/run_suite.py --validate && ../../.venv/Scripts/python.exe harness/run_suite.py --out results/scratch
```

Known failures that are not regressions: `tests/pytest/test_oa_tickets.py` (2 tests), 2 Helios tests in
`tests/pytest/test_local_timeout_and_helios_check.py`, and attack cases MAL-006, TAM-008, TAM-009. While the other agent and the
team lead's session are editing, a failure in a test that covers only their files (keystore/secrets/PIN file, swap or
spender verification) may be theirs: say so in the report instead of fixing it.

## Rules

- **Allowed commands:** the checks above, reading files, small Python checks with `.venv/Scripts/python.exe`.
- **Forbidden:** git, installs, network, deleting files. Do not edit `examples/send_eth/policy.json`, `docs/report_evidence/`,
  `docs/external_audits/`, `docs/SUBMISSION_REMAINING.md`, `policy/_verify.py`.
- **Secrets:** never put a real key, seed phrase or API key in a file. Read text files with `encoding="utf-8"`.
- **Failure log:** append one line each for C12, C15 and "a stopped run kept running" to `evidence/FAILURE_LOG.md`
  (next free FL ids after the highest in the file; re-read it right before appending, others append too).
- **Report:** `docs/surfaced/FIX54.md`: files changed; the redirect rule; the C15 decision and why; what the page sends
  on trash / clear / stop and what the backend now does at each point; tests (failed before, pass after); check
  results; anything not done.
