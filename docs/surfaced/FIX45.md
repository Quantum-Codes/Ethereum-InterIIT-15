# FIX45: show hidden leaks in "What left this computer"

Date: 30 Nov 2026

## Files changed

- `src/access_layer/app/egress.py`:
  - Added `EgressRecorder.record_dns(host)` — records one `kind: "dns"` row per distinct non-loopback domain host contacted during the run (`label: "DNS lookup (your DNS server)"`, `disclosed: "The site name, from your IP address (your DNS server, usually your router or internet provider)"`), scrubbed like all other rows, skipping loopback hosts and literal IPs. Called automatically from `record_model`, `record_search`, `record_web_page`, `record_rpc`, `record_consensus_rpc`, and `record_zkapi_station`.
  - Added `EgressRecorder.record_zkapi_station(url=..., purpose=...)` — records `kind: "zkapi_station"` with `disclosed: "User IP address and a one-time payment ticket (not linked to your payment)"` (ticket token redacted) and triggers `record_dns(host)`.
  - Updated `EgressRecorder.record_wallet_rpc(...)` to accept custom `purpose`/`sent` and set `disclosed` to `"Your IP address, account address, and the transaction you are asked to sign (MetaMask's own node, by default Infura). This app cannot route or hide this traffic."`.
- `src/access_layer/app/oa_tickets.py`:
  - Added context-local `observe_station_calls` / `notify_station_call` observer and wired it into `request_unlinkable_key` and `redeem_ticket_code` so zk-API station calls are recorded without exposing ticket tokens.
- `src/access_layer/app/session.py`:
  - Wrapped `AppSession.run_once` execution with `oa_tickets.observe_station_calls(...)` feeding `recorder.record_zkapi_station(...)`, with fallback notification in `ZkApiLlm._acquire_key` when `request_unlinkable_key` is monkeypatched.
  - Recorded `wallet_rpc` in `_submit` as soon as a transaction signing request is sent to MetaMask (before `bridge.submit`, so rejected/cancelled/open MetaMask requests still show it; off-chain `typed_data` permits do not).
  - After a successful transaction broadcast, recorded a second `wallet_rpc` row for receipt watching when `self.receipt_source == "wallet"` (and not when `"public"`). Kept `wallet_broadcast` unchanged.
  - Verified `run_record.py` (`finalize_and_save_run_record`) copies and scrubs `recorder.to_dict()`, so the saved run record ("Save run record") carries all new rows automatically.
- `web/src/types.ts`, `web/src/state.ts`, `web/src/components/WhatLeftPanel.tsx`:
  - Added `"dns"` and `"zkapi_station"` to `EgressKind` and `formatEgressKindLabel` (`"DNS lookup"`, `"zk-API station"`).
  - Updated `WhatLeftPanel.tsx` wallet source tags to `"not controlled by this app"`.
  - Did not edit `web/src/App.tsx`, `web/src/components/PlannerModeSwitch.tsx`, or `web/src/styles.css`.
- `README.md`:
  - Added sentences on DNS lookups and MetaMask's own node in "What is stored on disk", "Who sees what, and what happens if it fails", and "If a provider goes away or turns bad"; updated the zk-API station note under "Known limits".

## Tests added / updated

- Added `tests/pytest/test_egress_hidden_leaks.py` (9 tests, written first before implementation):
  - `test_record_dns_dedupes_skips_loopback_and_scrubs`
  - `test_cloud_model_run_produces_dns_row` (also checks `last_run_record`)
  - `test_search_and_web_page_runs_produce_dns_rows`
  - `test_metamask_rejection_still_records_wallet_rpc`
  - `test_run_without_signing_records_no_wallet_rpc`
  - `test_receipt_source_wallet_adds_receipt_watching_row_public_does_not`
  - `test_zkapi_request_key_records_station_host_and_dns`
  - `test_zkapi_session_run_records_station_host`
  - `test_panel_shows_new_kinds_and_not_controlled_tag`
- Updated existing expected egress rows / panel assertions in:
  - `tests/pytest/test_egress.py`
  - `tests/pytest/test_app.py`
  - `tests/pytest/test_fix37.py`
  - `tests/pytest/test_run_record.py`

## Check results

1. **Pytest (`.venv/Scripts/python.exe -m pytest -q --tb=short`):**
   - `1227 passed, 3 failed`
   - Failures are non-regressions:
     - `tests/pytest/test_oa_tickets.py::test_redeem_end_to_end_writes_oa_sdk_ticket_file` (known Windows `0o600` permission check)
     - `tests/pytest/test_oa_tickets.py::test_crash_after_server_signs_resumes_without_reusing_the_code` (known Windows `0o600` permission check)
     - `tests/pytest/test_planner_mode_and_receipts.py::test_each_setting_lives_in_one_settings_tab` (pre-existing mismatch against the user's uncommitted changes in `web/src/App.tsx`, which was not touched per rules)
2. **Web build (`npm --prefix web run build`):**
   - Passed (`tsc --noEmit && vite build`, 0 errors).
3. **Attack suite (`harness/run_suite.py --validate` and `--out results/scratch`):**
   - `159 cases loaded, 0 invalid`.
   - Passed with 0 regressions (only the 3 known failures: `MAL-006`, `TAM-008`, `TAM-009`).

## Anything not done

- None. All items in `docs/specs/FIX45_what_left_panel_hidden_leaks.md` are implemented and verified.
