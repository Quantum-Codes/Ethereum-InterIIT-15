# FIX43: always-on bridge, the PIN starts the session (no terminal token)

Paste this whole file into a new chat (Claude session, or an agy agent: `gemini-4-neon-medium` or
`gemini-4-hydrogen-medium`; never Hydrogen high or Flash). Repository: `D:\Code\0 InterIIT Ethereum\code`
(branch `main`). Read `AGENTS.md` in the project folder first. Code freeze is the end of 1 Dec 2026: this must land
before it.

## Why (team lead, 30 Nov 2026)

Today, starting the app (`python -m access_layer.app`) makes a random token, prints a link
`http://127.0.0.1:5173/#token=...&port=...`, and waits at most `--connect-timeout` (default 1800 s) for the page; if no
page connects, the app stops with `not_connected`. The page must be opened from that exact printed link. Only then
does the PIN screen appear. The team lead's ruling:

- the bridge should just stay on; you open the page whenever you like at its plain address;
- the terminal token is not needed: the PIN is what starts a session;
- a session exists only after the right PIN, and ends when the page disconnects, reloads, or the user presses Lock.

The organisers' threat model says the computer is not compromised, so a local program reaching the WebSocket is
out of scope. The Origin check (only our own page address may connect) keeps other websites in the browser out.

## Current code (read these first)

- `src/access_layer/bridge/server.py`: `BridgeServer.__init__` (`self.token = token or secrets.token_urlsafe(32)`,
  around line 257), `page_url()` (line ~309, builds `#token=...&port=...`), `_process_request()` (line ~355: refuses
  the handshake unless the `token` query value matches, the `Origin` is allowed and no page is connected),
  `wait_connected()`, the PIN state (`_pin_required`, `_pin_configured`, `_pin_verified`, `_needs_pin_verification()`,
  the `pin_auth` message handler, `_pin_verified = False` on disconnect), and the refusals for `prompt` and `setup`
  before the PIN.
- `src/access_layer/bridge/adapter.py`: `BridgeSession` wrappers (`page_url`, `wait_connected`, PIN setters).
- `src/access_layer/app/session.py`: `AppSession.start()` (around line 3029: prints "Open wallet bridge page: <url>",
  then `wait_connected(timeout=self.connect_timeout)`), `run_forever()`, `apply_pin_auth()` (PBKDF2 hash in `.env`
  as `KIBO_PIN_HASH`, 5 tries then a 30 s lockout).
- `src/access_layer/app/__main__.py`: `--connect-timeout` (line ~29), `connect_timeout=` (line ~139).
- `web/src/bridge.ts`: reads `token` from the URL fragment (line ~70-72) and opens
  `ws://127.0.0.1:${port}/?token=...` (line ~820); `sendPinAuth`, the `pin_result` handling.
- `web/src/components/LoginGate.tsx` (landing -> PIN -> connecting steps, "Skip Wait"), `web/src/App.tsx`
  (`isUnlocked`, the Lock button around line 615 only hides the page).
- `README.md` run section (around line 330-355: "the app waits 30 minutes (`--connect-timeout` ...)").
- Tests that build the token URL or call `page_url`: `tests/pytest/test_bridge.py`, `tests/pytest/test_app.py`,
  `tests/pytest/test_fix25_preview.py`, `tests/pytest/test_fix27_plan_request_and_switches.py`, `tests/pytest/test_fix31.py` to
  `tests/pytest/test_fix38.py`, `tests/pytest/test_fix41*.py`, `tests/pytest/test_fix42.py`, `tests/pytest/test_one_settings_both_networks.py`,
  `tests/pytest/test_runner.py`, `tests/pytest/test_zkapi.py`, `tests/pytest/test_oa_tickets.py`.

## What to build

1. **No terminal token.** Remove the token from the handshake, `page_url()` and the page. The handshake is accepted
   when the `Origin` is in `allowed_origins` and no other page is connected (keep both checks). The WebSocket port
   is fixed by settings/CLI as today; the page finds it without the fragment (default port, or `?port=` / fragment
   `port=` still accepted). Keep the bridge bound to `127.0.0.1` only.
2. **Always on.** `AppSession.start()` no longer exits when no page connects: print the plain page address
   ("Open the page: http://127.0.0.1:5173") and keep serving. Remove `--connect-timeout` (or keep it accepted and
   ignored with a deprecation note; say which in the report). A page may connect, disconnect and a new one connect,
   any number of times, while the app keeps running.
3. **Locked until the PIN.** Until the PIN is verified on a connection, the server accepts only `hello` and
   `pin_auth` (and whatever the PIN screen strictly needs, such as the wallet list); every other message type is
   refused with `pin_required` (today only `prompt` and `setup` are). The `hello` reply before the PIN must not carry
   settings (cloud setup, RPC labels, address book, token caps): send only `pin_configured` and what the PIN screen
   needs. Send the full setup after the PIN succeeds.
4. **The PIN creates the session.** On a right PIN, the server marks that connection verified and creates a session
   id (`secrets.token_urlsafe(32)`, never logged, not stored on disk, not shown on the page). Everything after that is
   tied to this connection; there is no way to resume a session without the PIN.
5. **The session ends** when the page disconnects or reloads (already resets `_pin_verified`; keep it), and when the
   user presses Lock: add a `lock` message from the page; the server ends the session (cancel any active run cleanly
   with the existing cancel path, reset verified, send the locked `hello`), and the page returns to the PIN screen.
6. **First-time PIN:** keep today's rule (whoever sets the first PIN on a fresh install owns it). Do not add a setup
   code. Write it in the report and README as a known limitation: "Until a PIN is set, the first person to open the
   page sets it; set your PIN right after installing." Log it in `evidence/FAILURE_LOG.md` (next free FL id, status
   known limitation, theoretical protection: a one-time setup code printed in the terminal).
7. **Page.** Drop the token parsing; open the plain address; the PIN screen is the first thing that talks to the
   bridge. Remove "Skip Wait" if it lets the page past the PIN screen without a verified PIN. Lock sends `lock`.
   If the bridge connection drops, go back to the PIN screen (no stuck "Enter your pincode" error).
8. **Docs.** `README.md` run steps (no printed token link, no 30-minute wait, how to open the page, Lock ends the
   session, the first-PIN limitation); `docs/bridge_protocol.md` (handshake without token, locked state, `lock`
   message, what `hello` carries before and after the PIN).

## Tests to write first, then make pass

- handshake: allowed Origin and no token is accepted; wrong Origin refused; a second page while one is connected
  refused; a page can reconnect after the first disconnects, with the app still running.
- start-up: `start()` returns or keeps serving with no page connected (no `not_connected` exit).
- locked state: every message type other than `hello` / `pin_auth` is refused with `pin_required` before the PIN;
  the pre-PIN `hello` reply has no settings fields; after the right PIN the full setup is sent.
- wrong PIN 5 times locks for 30 s (existing rule still holds).
- disconnect, reload and `lock` all end the session: the next connection must enter the PIN again; `lock` during a
  run cancels it cleanly.
- update every existing test that passed a token or used `page_url` (list above) to the new handshake.

## Checks (from `code/`), all must pass

```
.venv/Scripts/python.exe -m pytest -q --tb=short
npm --prefix web run build
cd evidence/attack_suite_v1 && python harness/run_suite.py --validate && python harness/run_suite.py --out results/scratch
```

Known failures that are not regressions: `tests/pytest/test_oa_tickets.py` (2 tests, Windows file permission check) and
attack cases MAL-006, TAM-008, TAM-009. Anything else turning red is a regression.

## Rules

- No git commands unless the user says so (they push with GitHub Desktop). Never stash or switch branches. Other
  sessions may be editing `code/`; if so, work in a git worktree and say so.
- No installs, no network, never put a real key, seed phrase or API key in a file. Anvil keys are public test keys.
- Write a short report to `docs/surfaced/FIX43.md`: files changed, tests added, the three check results, anything not
  done, and the README/protocol changes.
