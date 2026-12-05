# TESTFIX01: the 10 test failures on `main` after the 1 Dec merges

Base: `main` at 645199d (the 10 failures were first reported at 790ca7b; same set).
Before: 10 failed, 1671 passed. After: **1681 passed**, `npm --prefix web run build` passes.
No product behaviour changed; one code comment was corrected. Nothing committed.

## Group 1: four tests that fail in every run on Windows

Both causes are tests that assume Linux. The product does the right thing on Windows.

### `test_local_timeout_and_helios_check.py`: `test_helios_check_binary_that_cannot_run`, `test_helios_check_working_binary`

- **Cause:** the tests fake a Helios binary with a `#!/bin/sh` script and run it. Windows has no
  `/bin/sh` and ignores shebang lines, so `subprocess.run` raises `OSError` (WinError 193) before the
  script runs. `check_helios_binary` then correctly returns "Helios cannot start on this computer
  (OSError)". That is the right message for a file Windows cannot start, but it is not what the tests
  expected.
- **Fix (test):** a small helper `_fake_helios` writes `helios.cmd` on Windows (`echo ... 1>&2` and
  `exit /b N`) and keeps the shell script on POSIX. Both tests now exercise the real branches (the
  GLIBC message, and exit 0 meaning "installed") on both systems.

### `test_oa_tickets.py`: `test_redeem_end_to_end_writes_oa_sdk_ticket_file`, `test_crash_after_server_signs_resumes_without_reusing_the_code`

- **Cause:** `assert 438 == 384` compares file permission bits, not sizes: 438 is `0o666` and 384 is
  `0o600`. `secrets_store` calls `os.chmod(tmp, 0o600)`, but on Windows `chmod` only toggles the
  read-only flag, so `stat.S_IMODE` always reads `0o666`. The FIX55 keystore work did not change the
  ticket format or encryption. The rest of each test (decrypting the file, verifying every ticket's
  signature, the resume path) passed.
- **Fix (test):** the mode check runs only when `os.name == "posix"`, the same guard
  `tests/pytest/test_approvals_record.py` already uses for its `0o600` check.

## Group 2: six tests that fail only in the full run (an earlier test leaked state)

Affected: `test_cloud_providers_and_llama.py::test_llama_settings_reach_the_backend_and_file` and
`::test_page_sets_effort_and_it_is_saved`, `test_custom_tokens.py::test_add_persists_chain_isolated_and_remove_refuses_builtin`,
`test_egress_hidden_leaks.py::test_metamask_row_has_no_tor_note_in_direct_mode`,
`test_fix32.py::test_fix32_direct_vs_helios_card_line_status_and_egress`,
`test_fix41b_search_key.py::test_pasted_search_key_survives_restart`.

- **Leaking test:** `tests/pytest/test_app_info.py::test_session_doc_0_includes_sepolia_addresses_and_blocks_secrets`,
  added today in 4242a09 ("Add curated contract addresses and safe settings to <doc_0>").
- **Cause:** that test builds an `AppSession` with
  `network=NetworkSettings(mode="tor", ..., own_ip_fallback="block")`. The dataclass is built
  directly, so it skips `parse_network_settings`, which allows only `ask` or `never`. `"block"` was
  never a valid value. `AppSession.__init__` calls `net_transport.configure(network)`, and that sets
  process-wide state that no test restored. Later sessions built without `network=` take
  `net_transport.current_settings()` (Tor mode with `"block"`). When those sessions save settings,
  they write that network block into their settings file. Then `load_settings` rejects it at
  `session.py:2040` with `bad_settings: network.own_ip_fallback must be one of ['ask', 'never']`.
  Other victims failed only because the Tor mode leaked, for example the direct-mode egress and
  FIX32 card lines. `test_app_info.py` sorts before all six files, so they fail only in the full run.
- **Fix:**
  1. `tests/pytest/test_app_info.py`: uses the valid value `"never"` (and expects
     "When a site blocks Tor (own-IP fallback): never" in the `<doc_0>` text).
  2. `tests/pytest/conftest.py`: a new autouse fixture `_restore_network_settings` saves
     `transport.current_settings()` before each test and puts it back afterwards. A future test that
     passes `network=` to `AppSession` can no longer leak Tor mode or a fallback value into later
     tests.
  3. `src/access_layer/app/app_info.py`: the comment on `AppInfo.own_ip_fallback` said
     `"ask", "allow", or "block"`. It now says `"ask" or "never"` to match
     `net.transport.OWN_IP_FALLBACKS`. The wrong comment is the likely source of `"block"` in the
     test. Only the comment changed.

## Files changed

- `tests/pytest/test_local_timeout_and_helios_check.py`
- `tests/pytest/test_oa_tickets.py`
- `tests/pytest/test_app_info.py`
- `tests/pytest/conftest.py`
- `src/access_layer/app/app_info.py` (comment only)

## Follow-up (not done here)

`AppSession(network=...)` and `net_transport.configure` accept a `NetworkSettings` that was never
validated. Only the settings loader and `apply_page_setup` go through `parse_network_settings`. No
honest app path builds an invalid value today, so this is not a freeze-breaking bug. A
`__post_init__` check on `NetworkSettings` would catch the next bad value at construction time.
