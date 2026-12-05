# FIX75 — Bridge, PIN, account binding, Helios lifetime (red-team C-1, C-2, C-3, D-4) · agy Neon medium

Read `FIX71_78_COMMON.md` first. Worktree `code_fix75`, branch `fix75-bridge-session`.
Your files: `src/access_layer/bridge/server.py`, `web/src/bridge.ts`, `app/secrets_store.py`, `app/helios.py`, and in
`app/session.py` ONLY the PIN load/auth code (`_load_pin_hash`, `apply_pin_auth`, the `set_pin_configured` call in
`__init__`) and the Helios lifecycle code (~L4132-4143, ~L5167-5240, ~L5916-5952).
Details: `redteam_scratch\findings\C.md`, `DE_verified.md` (D-4).

1. **C-1**: a Lock, page reload or wallet disconnect between `next_prompt()` and `begin_run()` cancels that run, the same
   way FIX54 handles Stop and account switch in that gap (server.py ~L1152-1166, 425-432, 1016-1027); `request()` and
   `question()` refuse when the client is not PIN-unlocked. Test: lock in the gap → run ends cancelled, no `request` sent.
2. **C-2**: `secrets_store` gets `get_checked(name) -> (value, read_ok)`. A keystore READ ERROR is not "no PIN": show the
   login screen (`pin_configured` true), refuse `setup` and login with "Your system keystore could not be read. Unlock it and
   restart the app." Only a definite "absent" allows first-time setup.
3. **C-3**: the `request` payload carries `account` (the run's account); `bridge.ts` checks the active wallet account equals
   it (case-insensitive) right before `sendTransaction` / `signTypedData`, next to the existing chain check, else replies
   error "wallet account changed".
4. **D-4**: Helios own-IP consent is per prompt: stop the Helios process when the consented run ends, when the user answers
   "No, skip", and when Settings switch to Tor; a later prompt asks again.

Run `npm --prefix web run build` (you change bridge.ts). Tests in `tests/pytest/test_fix75_bridge_session.py`.
