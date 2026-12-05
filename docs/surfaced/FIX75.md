# FIX75 — Bridge, PIN, account binding, Helios lifetime

**Red-team IDs fixed:** C-1, C-2, C-3, D-4.

## Changes

- **C-1 (`src/access_layer/bridge/server.py`)**
  - `_handler` (`finally`), `_on_message` (`hello` with empty/null `address`, and `lock`): when `_active_run_id` is still `None` but `_last_dequeued_prompt_id` is set (the gap between `next_prompt()` and `begin_run()`), call `_cancel_active_run(...)` and drain pending prompts so `begin_run()` preserves the cancel reason (`not_connected` / `stopped`) instead of running against a locked or disconnected client.
  - `question()` and `request()`: inside `_request_lock`, after `_check_run_cancelled` and connection checks, raise `pin_required` (`"session is locked"`) when `_needs_pin_verification()` is true so no signing request or question is ever pushed to a locked page.
- **C-2 (`src/access_layer/app/secrets_store.py`, `src/access_layer/app/session.py`)**
  - `secrets_store.get_checked(name) -> (value, read_ok)`: distinguishes a definite absent secret (`(None, True)`) from an available keystore raising on read (`(None, False)`). `get()` delegates to `get_checked()`.
  - `AppSession.__init__`, `_load_pin_hash`, `apply_pin_auth`: track `_pin_store_unreadable`; on a keystore read error, skip legacy env fallback, call `set_pin_configured(True)` (showing the login screen, never first-time setup), and refuse both `setup` and `existing` modes with `"Your system keystore could not be read. Unlock it and restart the app."`.
- **C-3 (`src/access_layer/bridge/server.py`, `web/src/bridge.ts`)**
  - `BridgeServer._build_payload`: include `"account"` (the run's bound `_run_account`, falling back to `self.account`) in the `request` payload.
  - `bridge.ts:handleRequest`: right next to the chain check (before `sendTransaction` / `signTypedData`), compare `getActiveAccountInfo().address` against `msg.account` case-insensitively and reply `error: "wallet account changed"` on mismatch or missing account.
- **D-4 (`src/access_layer/app/session.py`, `src/access_layer/app/helios.py`)**
  - `AppSession.apply_page_setup`: call `self._helios.stop()` when Settings switch to Tor mode.
  - `AppSession._helios_own_ip_consent`: call `self._helios.stop()` before raising `helios_no_tor` (on `"No, skip"` or non-ask fallback).
  - `AppSession.run_once` (`finally`) and `_execute_prompt` (`HeliosWaitCancelled`): call `self._helios.stop()` when `self.network.mode == "tor"`, so own-IP consent is strictly per prompt and a later prompt asks again.
  - `HeliosManager._wait_synced`: guard `self._proc is None` after concurrent `stop()` by raising `HeliosWaitCancelled`.

## Tests added

- `tests/pytest/test_fix75_bridge_session.py` (13 tests):
  - C-1: lock, page disconnect/reload, and wallet disconnect (`hello` null) in the `next_prompt()`–`begin_run()` gap; `request()` and `question()` refusal while PIN-locked.
  - C-2: `get_checked()` return values; keystore read error keeps `pin_configured=True`, refuses setup and login with the exact message, preserves the stored hash; definite absence still permits setup.
  - C-3: `request` payload carries `account`; source-contract test asserting `bridge.ts` checks `msg.account` case-insensitively before `sendTransaction` and `signTypedData`.
  - D-4: Helios stops after a consented Tor run and re-prompts next run; stops on `"No, skip"`; stops on Settings switch to Tor; concurrent `stop()` during `_wait_synced`.

## Verification

- **pytest:** `1773 passed` (0 failed).
- **Web build:** `npm --prefix web run build` succeeded (`tsc --noEmit && vite build`).
- **Attack suite:** `--validate` 194 cases, 0 invalid; `--out results/fix75` 105 pass, 23 `known_failure`, 66 skipped, 0 fail, 0 error (no red-team suite YAML cases map to C-1..C-3/D-4). Scratch results deleted before commit.

## Scope & limitations

- **Outside listed line ranges:** `app/session.py:run_once` `finally` (2 lines at ~L5854) was edited as part of D-4 Helios lifecycle cleanup so Helios stops at the end of every consented Tor run.
- **Not fixed:** C-4 (Windows fallback ACLs) is outside FIX75 scope; a MetaMask popup already open when Stop/Lock fires remains an EIP-1193 limitation.
