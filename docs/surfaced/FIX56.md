# FIX56: every address in a chat bubble shows its name

## Cases that failed before

Reproduced in `tests/pytest/test_fix56_bubble_names.py` (63 failures before fixes; 185/185 passing after):

| Tool | Party / value kind | Before | After |
| --- | --- | --- | --- |
| `send` (preview & done) | Unknown address with `[UNTRUSTED]` provenance badge | `UNTRUSTED (0x1234…abcd)` | `0x1234…abcd` |
| `approve`, `permit`, `sign_permit2_permit`, `set_permit2_allowance`, `revoke_allowance` (preview & done) | Raw known mainnet contract (`Uniswap V2`, `SushiSwap V2`, `Aave V3`) when `chain_id=None` | `0x7a25…488D` / `0xd9e1…8B9F` / `0x8787…A4E2` (bare short address) | `Uniswap V2 (0x7a25…488D)` / `SushiSwap V2 (0xd9e1…8B9F)` / `Aave V3 (0x8787…A4E2)` |
| `approve`, `permit`, `sign_permit2_permit`, `set_permit2_allowance`, `revoke_allowance` (preview & done) | Unknown address with `[CALCULATED]` or `[UNTRUSTED]` provenance badge | `CALCULATED (0x1234…abcd)` / `UNTRUSTED (0x1234…abcd)` | `0x1234…abcd` |
| `approve_permit2` (preview & done) | Permit2 on a chain not in `DEFAULT_SPENDERS_BY_CHAIN` (e.g. Holesky 17000) | `0x0000…8BA3` | `Permit2 (0x0000…8BA3)` |
| `allowance`, `get_permit2_allowance`, `get_permit2_expiry_time` | Raw known mainnet contract (`Uniswap V2`) when `chain_id=None` | `0x7a25…488D` | `Uniswap V2` |
| `allowance`, `get_permit2_allowance`, `get_permit2_expiry_time` | ENS name resolved in the run when `DisplayNames` was pre-built before ENS resolution (the `AppSession` path) | `0xd8dA…6045` | `vitalik.eth` |
| `send`, `swap` (and other signing tools) | Built-in token contract address (`USDC`) or custom token contract address added in Settings (`MYTOK`) in summary amount/buy-token lines | `10 0xA0b86991…` / `for 0x9999…` | `10 USDC` / `for MYTOK` |
| `list_approvals` | Contact address or internal spender key (`uniswap_v2_router`) | `0x70997970…79C8` / `uniswap_v2_router (0x7a25…488D)` | `Alice (0x7099…79C8)` / `Uniswap V2 (0x7a25…488D)` (64-hex tx hashes untouched) |
| Error bubbles (signing step failure) | Numeric chain ID in error text (`chain 11155111`) | `Not available on chain 11155111.` | `Not available on Sepolia test network.` |

## Root causes

1. **`DisplayNames.build(chain_id=None)` overwrote mainnet spenders with Sepolia spenders (`src/access_layer/app/display_names.py`)**:
   When `chain_id is None`, `builtin_spenders` was built by merging `DEFAULT_SPENDERS_BY_CHAIN.values()` into a dict keyed by spender name (`"uniswap"`, `"sushiswap"`, `"aave"`), so Sepolia's dict overwrote mainnet's addresses before inserting into `contracts`. In addition, canonical `PERMIT2` was not registered when `chain_id` was not in `DEFAULT_SPENDERS_BY_CHAIN` (e.g., Holesky 17000).
2. **Pre-built `DisplayNames` dropped run ENS names (`src/access_layer/app/messages.py`, `src/access_layer/app/session.py`)**:
   `AppSession` builds `run_display_names` before tagging/ENS resolution and passes it into `_build_done_detail` -> `build_messages(..., display_names=dn)`. Because `build_messages` only called `_collect_run_ens_by_addr(entries, report)` in the `display_names is None` branch, ENS names resolved during the run were never merged into `dn`, causing `_answer_spender_display` (and any branch without an `ens_hint`) to show bare addresses.
3. **`_BRACKET_LABEL_RE` matched provenance badges (`src/access_layer/app/messages.py`)**:
   `_signing_party_display` ran `\[([^\]]+)\]` on the raw summary line before stripping `[UNTRUSTED]` / `[CALCULATED]`, turning unknown addresses with provenance badges into `UNTRUSTED (0x1234…abcd)` or `CALCULATED (0x1234…abcd)`.
4. **Summary token fields skipped `DisplayNames.format_token` (`src/access_layer/app/messages.py`)**:
   Signing branches read `Amount`, `Allowance amount`, `Permitted amount`, `Amount sold`, and `Buy token` via `_strip_provenance(...)` without passing the token portion through `dn.format_token(...)`. (Note: `default_token_list()` already includes custom tokens registered via `set_custom_tokens` in `core/tokens.py`.)
5. **`_answer_spender_display` ignored call arguments, ENS hints, and `"you"`/`"me"` labels (`src/access_layer/app/messages.py`)**:
   `_answer_spender_display` did not accept `arg` or `entry_ens_by_ph`, did not map `"you"`/`"me"` to `"your wallet"`, and `get_permit2_expiry_time` / `get_bal` did not check `meta.get("token")` / `meta.get("symbol")`.
6. **`list_approvals` and error chain IDs (`src/access_layer/app/messages.py`)**:
   `list_approvals` returned raw text containing bare 40-hex contact addresses and internal spender keys (`uniswap_v2_router`), and error messages containing `chain <id>` / `Chain ID: <id>` were not formatted with `format_chain_name`.
7. **Settings spenders check (`src/access_layer/app/session.py`)**:
   Verified that `AppSession` has no separate `spenders` attribute; user-configured exchanges live in `self._exchange_options` (already passed to `DisplayNames.build`) and custom tokens are synced into `default_token_list()` via `set_custom_tokens(self._custom_tokens)`.

## Files changed

- `src/access_layer/app/display_names.py`
  - Fixed `DisplayNames.build` when `chain_id is None` to iterate over all chain spender tables without overwriting keys across chains.
  - Always register canonical `PERMIT2` in `contracts`.
  - Added `DisplayNames.with_ens(ens_by_address)` to merge exact-match run ENS mappings without mutating the frozen instance.
- `src/access_layer/app/messages.py`
  - Merged `_collect_run_ens_by_addr(entries, report)` into `dn` via `dn.with_ens(run_ens)` even when `display_names` is passed in; added optional `spenders` and `tokens` kwargs to `build_messages`.
  - Stripped provenance before bracket-label extraction in `_signing_party_display`, excluded `UNTRUSTED`/`CALCULATED` badges, and mapped `"you"`/`"me"` to `"your wallet"`.
  - Added `_format_amt_tok_field` and applied `dn.format_token` across all signing tool amount/buy-token summary fields; formatted `Exchange` labels when an address or spender key appears.
  - Routed `approve_permit2` through `_signing_party_display`.
  - Updated `_answer_spender_display` to accept `arg`, `entry_ens_by_ph`, `entry_by_ph`, and `report`, passing `ens_hint` into `dn.lookup_name` / `dn.format_address` and mapping `"you"`/`"me"` to `"your wallet"`.
  - Added `_format_list_approvals_text` for `list_approvals` bubbles (preserving 64-hex tx hashes).
  - Added `_replace_chain_ids` for signing-step error bubbles (never applied to untrusted web/doc outputs).
- `src/access_layer/app/session.py`
  - Updated the `DisplayNames.build(...)` call in `_build_done_detail` to pass `ens_by_address` collected from `entries` and `report.output_meta`. (No other lines in `session.py` were changed.)
- `tests/pytest/test_fix56_bubble_names.py`
  - Added 185 tests covering every signing tool branch (including `.reset` / `.approve` sub-steps), every answer branch (`get_bal`, `allowance`, `get_permit2_allowance`, `get_permit2_expiry_time`, `check_registry`, `math`, `list_approvals`), all party kinds (contact, built-in spenders by name, raw known contracts on mainnet/Sepolia/chain_id=None, ENS from entry and `ens_resolve` with pre-built `DisplayNames`, own wallet, unknown with provenance badges, off-by-one exact match), tokens (symbol, built-in contract address, custom Settings token), chain IDs, secret scrubbing, and untrusted text preservation.

## Test results

- `.venv/Scripts/python.exe -m pytest -q --tb=short tests/pytest/test_fix56_bubble_names.py`: **185 passed**.
- `.venv/Scripts/python.exe -m pytest -q --tb=short`: **1635 passed, 7 failed**:
  - 4 known Windows-only failures listed in the spec:
    - `tests/pytest/test_local_timeout_and_helios_check.py::test_helios_check_binary_that_cannot_run`
    - `tests/pytest/test_local_timeout_and_helios_check.py::test_helios_check_working_binary`
    - `tests/pytest/test_oa_tickets.py::test_redeem_end_to_end_writes_oa_sdk_ticket_file`
    - `tests/pytest/test_oa_tickets.py::test_crash_after_server_signs_resumes_without_reusing_the_code`
  - 3 pre-existing unrelated failures (untouched files outside scope):
    - `tests/pytest/test_fix50_sushiswap.py::test_one_model_matches_parts_bytes` (Windows CRLF vs LF byte diff in `prompts/`)
    - `tests/pytest/test_front.py::test_fix6_prompt_literal_rule_and_zero_example` (same `prompts/` CRLF byte diff)
    - `tests/pytest/test_settings_save_and_persist.py::test_every_setting_saves_over_the_bridge_and_survives_a_restart` (local `app_settings.json` has `planner_mode: "cloud"` instead of `"local"`)
- No existing test expectations needed updating.

## Anything not done

- None for FIX56. Note that `run_display_names` in `session.py` (line 5746) is still built before `resolve_tagged_ens` because `session.py` edits were restricted to `DisplayNames.build(...)` calls only; chat bubbles still receive all run ENS names because `build_messages` merges `_collect_run_ens_by_addr(entries, report)` via `display_names.with_ens(...)`.
