# FIX55: keep secrets in the operating system's keystore instead of plain files

Repository: `D:\Code\0 InterIIT Ethereum\code` (branch `main`). Read `AGENTS.md` first. Code freeze is end of
**2 Dec 2026**; this must land before it.

Team lead (1 Dec): "API keys should be in keystores usually. And the PIN too since it was brute-forcible. The whole
env? Use a cross-platform keystore. See what else should be in the keystore."

**Library:** `keyring==25.6.0` is already installed in `.venv` (Windows Credential Manager, macOS Keychain, Linux Secret
Service / KWallet). Add `keyring==25.6.0` to `requirements.txt` with a short comment. `pycryptodome` is already a
dependency (AES-GCM is available as `Crypto.Cipher.AES`). Do not install anything else.

**Other work in the same folder at the same time:**
- Another agent (FIX54) is editing `net/transport.py`, `bridge/server.py`, `policy/auto_approve.py`, the stop/cancel
  path in `app/session.py` and `dag/executor.py`, and maybe `web/src/bridge.ts`. Do not touch those parts. In
  `app/session.py` edit only the `.env` / API-key / PIN-file code, with small local edits (never rewrite large blocks),
  and re-read the file right before each edit.
- The team lead's session is editing `policy/_verify.py` and `dag/executor.py`. Do not edit them.

## 1. Inventory first (put it in the report)

List every secret or sensitive value the app stores on disk or reads from the environment, where, and your decision
(keystore / encrypted file with a keystore-held key / stays as is, and why). Known so far:
- API keys, read from the environment and saved by the Settings page into the gitignored `.env` next to `examples/`
  (`app/session.py` around lines 342, 1083, 3319, 3815-3870, 4261, 4524, 5276; `app/__main__.py:74`):
  `ACCESS_LAYER_LLM_API_KEY`, `ACCESS_LAYER_OPENAI_API_KEY`, `ACCESS_LAYER_XAI_API_KEY`,
  `ACCESS_LAYER_ANTHROPIC_API_KEY`, `TAVILY_API_KEY`, `ANKR_API_KEY`, `DRPC_API_KEY`, and any other `api_key_env` in
  `examples/app_settings*.json`.
- The PIN hash (PBKDF2), `.pin.key` (`app/session.py` around 430-500 and 4200-4210, from teammate commit 5805d1d).
- zkAPI tickets (bearer secrets worth money): `.zkapi_tickets.json` and its `.pending.json` (`app/oa_tickets.py`,
  `_write_secret_file` around 432). Can be several KB.
- `approvals_record.json` (`core/approval_record.py`): a privacy record, not a secret.
- Grep for anything else (`0o600`, "secret", "token", "key", "ticket", files next to `.env`), e.g. a cached leased
  zkAPI/OpenRouter key, a bridge session token.

## 2. What to build

1. A small module `src/access_layer/app/secrets_store.py`:
   - `get(name)`, `set(name, value)`, `delete(name)`, `available()`, backed by `keyring` with one service name
     (e.g. `"access-layer"`), and per-name entries.
   - Values larger than the backend allows (Windows Credential Manager limits one secret to about 2.5 KB) are not put
     in the keystore directly: for files such as the ticket file, keep a random 256-bit file key in the keystore and
     store the file encrypted with AES-GCM (pycryptodome), atomically written as today.
   - **Fallback:** if no usable keystore exists (e.g. headless Linux, `keyring.backends.fail.Keyring`, or any keyring
     error), keep today's behaviour (`.env` and owner-only files) and tell the user once in plain words (log line plus a
     note the page already shows for setup warnings, if there is one): "No system keystore found; your keys are kept in
     files on this computer."
2. **API keys:** the Settings page saves a pasted key to the keystore instead of `.env`. Reading order: an environment
   variable set in the shell wins (CI, judges, `.env`-style setups keep working), then the keystore, then `.env`.
   Clearing a key removes it from the keystore and `.env`.
3. **PIN hash:** stored in the keystore instead of `.pin.key` (keep the same PBKDF2 format and verification).
4. **zkAPI tickets:** encrypted file with the keystore-held file key (keep the pending-file crash-safety logic working).
5. **Migration on start** (when the keystore is available): values found in `.env` (only the names in the inventory) and
   in `.pin.key` / the plain ticket file are copied into the keystore (or the encrypted file), read back to confirm,
   and only then removed from the old place: in `.env` replace the value line with a comment
   `# <NAME> moved to the system keystore`; delete `.pin.key`; replace the plain ticket file with the encrypted one.
   Never lose a secret: if anything fails, leave the old copy and log it.
6. Every user-facing message that says "add it to .env" should also mention the Settings page / keystore where that is
   now the normal path (keep `.env` working for headless setups).
7. Update the README section that explains where keys live (one short paragraph, honest): the keystore protects against
   copied files, backups, git leaks and other users of the computer; it does NOT protect against malware running as
   the same user, which can ask the keystore for the secret too. For the PIN, it removes the copied-file offline
   brute-force path; the PIN attempt limit still guards the running app.

## Tests

- Never touch the real user keystore in tests: install an in-memory keyring backend in a fixture
  (`keyring.set_keyring(...)` with a small class subclassing `keyring.backend.KeyringBackend`), and a "fail" backend
  for the fallback tests.
- Cover: save/read/clear an API key through the same path the Settings page uses; env var wins over keystore; PIN set
  and verify through the keystore; ticket file round trip encrypted (the bytes on disk are not the JSON); migration
  from `.env` / `.pin.key` / plain ticket file (old copies removed only after read-back); fallback with no keystore
  behaves exactly as before.
- Existing tests that assert `.env` or `.pin.key` contents: update them to the new behaviour only where the old
  behaviour was the point of this fix, and list them in the report.

## Checks (from `code/`), all must pass

```
.venv/Scripts/python.exe -m pytest -q --tb=short
npm --prefix web run build
```

Known failures that are not regressions: `tests/pytest/test_oa_tickets.py` (2 Windows file-permission tests; if your change
makes them pass or obsolete, say so), 2 Helios tests in `tests/pytest/test_local_timeout_and_helios_check.py`. While FIX54 and the
team lead's session are editing, a failure in a test that covers only their areas (transport, redirects, stop/cancel,
auto-approve totals, swap/spender verification) may be theirs: say so in the report instead of fixing it.

## Rules

- **Allowed commands:** the checks above, reading files, small Python checks with `.venv/Scripts/python.exe`
  (never reading or printing the user's real keystore entries or real `.env` values).
- **Forbidden:** git, installs, network, deleting files other than through the migration code you write (tests use
  temporary folders). Do not run the app's migration against the real `D:\Code\0 InterIIT Ethereum\code\.env` or the
  real keystore. Do not edit `examples/send_eth/policy.json`, `docs/report_evidence/`, `docs/external_audits/`,
  `docs/SUBMISSION_REMAINING.md`.
- **Secrets:** never put a real key, seed phrase or API key in a file, a test or a log. Read text files with
  `encoding="utf-8"`.
- **Report:** `docs/surfaced/FIX55.md`: the inventory with decisions; files changed; the fallback and migration
  behaviour; what the user sees; tests; check results; anything not done.
