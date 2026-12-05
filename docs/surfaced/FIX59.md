# FIX59: names in the "list approvals" answer, and relative times on the page

## 1. Where raw addresses came from in `list_approvals`

1. **Tool output (`src/access_layer/tools/list_approvals.py` -> `src/access_layer/core/approval_record.py` `describe_entries`)**:
   - `describe_entries` emitted raw `spender_label (0x...)` (e.g. `uniswap_v2_router (0x7a250d5630B4cF539739dF2C5dAcb4c659F2488D)`) or a bare 42-char address (for every address-book contact and raw address, since `resolve_spender` returns `(addr, addr)`).
   - `tools/list_approvals.py` returned that raw string as `ToolResult.value`, which `AppSession` sent unformatted into `doneRows` (`row.output`) and live/final node updates (`detail.output`).
2. **Result window (`web/src/components/ResultPanel.tsx`) and Graph hover card (`web/src/components/PlanView.tsx` -> `web/src/dagDescribe.ts`)**:
   - Both rendered raw `row.output` / `detail.output` through `annotateAddressesWithNames(text, displayNames)` (without `shortenUnknown: true`).
   - Internal labels like `uniswap_v2_router (0x7a25...)` were not recognized as matching `"Uniswap V2 ("`, producing `uniswap_v2_router (Uniswap V2 (0x7a25…488D))`.
   - Already-labeled entries (`Uniswap V2 (0x7a25...)`) returned the unshortened 42-char address, and unknown addresses remained unshortened 42-char addresses.
3. **Chat bubble (`src/access_layer/app/messages.py` `_format_list_approvals_text`)**:
   - `_APPROVAL_LABELED_ADDR_RE` (`\b([A-Za-z][A-Za-z0-9_]*)\s+\((0x[0-9a-fA-F]{40})\)`) only matched a single word before `(0x...)`, so multi-word labels (e.g. `Uniswap V2 (0x7a25...)`) only matched the last word (`V2`) and produced `Uniswap Uniswap V2 (0x7a25…488D)`.
   - Unknown addresses with a stored label kept the unverified label instead of showing the short address only.
4. **`DisplayNames.build` (`src/access_layer/app/display_names.py`)**:
   - Exchange options configured with `chain_id=1` (mainnet) were skipped when `chain_id=31337` (Anvil mainnet fork).

## 2. Approvals-names fix

- **`src/access_layer/core/approval_record.py`**: added an optional `format_spender: Callable[[str], str]` parameter to `describe_entries` (keeping direct callers without `format_spender` backwards-compatible).
- **`src/access_layer/tools/list_approvals.py`**: builds `DisplayNames` from `ctx` (`address_book`, `account`, `chain_id`, `exchange_router`/`exchange_label`, `spenders`, `tokens`, or `ctx.config["display_names"]` if supplied) and passes `format_spender=lambda addr: dn.format_address(addr, with_address=True)` into `describe_entries`. Now **every** view (chat bubble, Result window, Graph hover card) receives exact, case-insensitive formatted spenders:
  - Known contract: `"Uniswap V2 (0x7a25…488D)"`, `"SushiSwap V2 (…)"`, `"Aave V3 (…)"`, `"Permit2 (0x0000…8BA3)"` (mainnet, Anvil, and Sepolia).
  - Address-book contact: `"Alice (0x7099…79C8)"`.
  - Unknown or one-character-different address: short address only (`"0x1234…5678"`).
  - 64-hex transaction hashes are preserved untouched.
- **`src/access_layer/app/messages.py`**: hardened `_format_list_approvals_text` with `_APPROVAL_TO_LABELED_ADDR_RE` to handle multi-word labels cleanly and route all labeled and bare 40-hex addresses through `dn.format_address(addr, with_address=True)` (so unknown addresses never keep unverified labels).
- **`src/access_layer/app/display_names.py`**: allowed `opt_chain == 1` exchange options on `chain_id == 31337` (Anvil fork).

## 3. Time marker format and relative times on the page

- **Marker format (`src/access_layer/core/markers.py`)**:
  - Added `"ago"` to `MARKER_KINDS` and `MARKER_RE`: `^<:(days_until|date_from_now|ago):(-?[0-9]{1,15})>$` (strict digits-only parsing, same as existing markers).
  - `describe_entries` now emits `build_marker("ago", int(t_now - ts))` instead of `"%Y-%m-%d %H:%M UTC"`.
- **Frontend pure formatter (`web/src/state.ts`)**:
  - Added `formatRelativeTime(elapsedSeconds: number): string` and extended `TIME_MARKER_RE` / `renderTimeMarkers(text, baseMs, nowMs?)` to handle `<:ago:SECONDS>` as `"<relative> (<local date and time>)"` (e.g. `"3 hours ago (1 Dec 2026, 12:00)"`).
  - Checked cases for `formatRelativeTime`:
    - `0` s -> `"just now"`
    - `59` s -> `"just now"`
    - `120` s (2 min) -> `"2 minutes ago"`
    - `10800` s (3 h) -> `"3 hours ago"`
    - `93600` s (26 h) -> `"1 day ago"`
    - `432000` s (5 days) -> `"5 days ago"`
    - Future values: `-30` s -> `"in less than a minute"`, `-300` s -> `"in 5 minutes"`, `-7200` s -> `"in 2 hours"`, `-172800` s -> `"in 2 days"`.
- **Every place on the page now showing relative time (with live refresh)**:
  1. **Chat bubbles (`web/src/App.tsx`)**: passes `nowMs` (refreshed every 30 s while `doneMessages` are shown) to `renderTimeMarkers(msg.text, msg.receivedAt, nowMs)`, so `<:ago:SECONDS>` in `list_approvals` answers renders as `"3 hours ago (1 Dec 2026, 12:00)"` and advances while open.
  2. **Result window (`web/src/components/ResultPanel.tsx`)**: refreshes `nowMs` every 30 s while the Result overlay is open and passes it to `renderTimeMarkers(row.output, row.receivedAt, nowMs)`.
  3. **Graph hover card (`web/src/components/PlanView.tsx`)**: passes `Date.now()` to `renderTimeMarkers` in `hoverResult` so hovering always computes fresh relative time.
  4. **Activity log (`web/src/components/ActivityLog.tsx`)**: "Date & Time" column renders `formatRelativeTime(Math.floor((nowMs - timeMs) / 1000))` with exact local date/time in `title={exactTime}`, refreshing every 30 s while mounted.
  5. Raw/technical views (transaction raw JSON, run records) were left untouched.

## 4. Tests and check results

- **New / updated tests**:
  - `tests/pytest/test_fix59_approvals_names_and_time_markers.py` (6 tests): `describe_entries` `<:ago:SECONDS>` emission; `list_approvals` tool + `build_messages` across chains `1`, `31337`, `11155111` for Uniswap V2, Alice (contact, different case), and unknown address; `_format_list_approvals_text` multi-word labels, SushiSwap V2, Permit2, Sepolia contracts, off-by-one rejection, and tx-hash preservation.
  - `tests/pytest/test_markers.py`: updated for `"ago"` marker kind, regex, round-trip, and bad-input rejection.
- **`.venv/Scripts/python.exe -m pytest -q --tb=short`**: **1655 passed, 5 failed**:
  - 2 known Windows-only failures: `tests/pytest/test_oa_tickets.py::test_redeem_end_to_end_writes_oa_sdk_ticket_file`, `tests/pytest/test_oa_tickets.py::test_crash_after_server_signs_resumes_without_reusing_the_code`.
  - 2 known Windows-only Helios failures: `tests/pytest/test_local_timeout_and_helios_check.py::test_helios_check_binary_that_cannot_run`, `tests/pytest/test_local_timeout_and_helios_check.py::test_helios_check_working_binary`.
  - 1 concurrent FIX58 test (not touched by FIX59): `tests/pytest/test_fix58_page_bugs.py::test_reader_cloud_warning_only_when_cloud_reader_actually_runs`.
- **`npm --prefix web run build`**: passed (`tsc --noEmit && vite build`, 0 errors).
- **Failure log**: appended `FL-079` to `evidence/FAILURE_LOG.md`.

## 5. Anything not done

- None.
