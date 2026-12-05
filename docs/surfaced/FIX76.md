# FIX76 — Secret scanner, run records, amount masking, atomic writes

- **Branch:** `fix76-local-privacy`
- **Red-team IDs fixed:** `G-1`, `G-2`, `C-4`, `E-3`

## What changed

- **`src/access_layer/screening/secret_scanner.py`** (`_API_KEY_RE`, `_HEX_GROUP_RE`, `_spaced_hex64_findings`, `_key_findings`) — **G-2**:
  - Detects and redacts the full token as `api_key` for `sk-or-v1-…`, `sk-proj-…`, `sk-ant-…`, generic `sk-[A-Za-z0-9_-]{20,}`, and `tvly-…` keys.
  - Detects space/tab-split 64-hex private keys (sliding window over contiguous hex-group runs whose whitespace-stripped length is 64 and entropy ≥ `HEX64_MIN_ENTROPY`), redacting the whole span as `hex_private_key`.
- **`src/access_layer/app/session.py`** (`_scrub`, `_write_env_secret`, `finalize_and_save_run_record` call sites) — **G-2, G-1, C-4**:
  - `_scrub` now also runs `secret_scanner.scan_and_redact(..., "[REDACTED:{kind}]")`.
  - `_write_env_secret` now writes `.env` atomically with `0o600` from creation via `secrets_store._atomic_write_bytes`.
  - All three `finalize_and_save_run_record` call sites pass `account=prompt.account`.
- **`src/access_layer/front/tagger.py`** (`_EXTRA_AMOUNT_RE`, `_LEFTOVER_DIGIT_RE`, `_canon_key`, `_scan_spans`, `_manifest_line`) — **E-3**:
  - Masks decimal-comma (`0,05`, `2.500,75`), suffix (`5k`, `1.2m`), and fiat-prefixed (`$9,800`) amounts; claims remaining unclaimed digit-bearing tokens in user/paste text as `<number_k>` (skipping tx hashes, `[clarification k]`, `document k`, and escaped placeholders).
  - `_canon_key("amount", raw)` strips commas only for `_GROUPED_NUM_RE` matches so `"0,05"` is never silently normalized to `"005"`.
  - `_manifest_line` passes `mask_leftover_digits=False` so attachment manifest counts stay unchanged.
- **`src/access_layer/app/run_record.py`** (`_scrub_string`, `build_and_scrub_run_record`, `save_run_record`, `finalize_and_save_run_record`) — **G-1**:
  - Replaces the user's own account address with `<your_account>` and every address-book contact's address (mentioned or not) case-insensitively.
  - `save_run_record` writes atomically with mode `0o600` via `secrets_store._atomic_write_bytes`.

## Tests and checks

- **Added:** `tests/pytest/test_fix76_local_privacy.py` (25 tests covering G-2, E-3, G-1, C-4; fake keys only).
- **Attack cases now passing:** `EXT-R01`, `EXT-R02` (`known_failure:` removed; both `pass (answered)`).
- **pytest:** `1785 passed` (0 failed).
- **Attack suite:** `194 cases loaded, 0 invalid`; `107 pass`, `21 known_failure` (down from 23), `66 skipped`, `0 fail`, `0 error`; all LEG cases pass.

## Edits outside the spec list

- **`src/access_layer/app/session.py`** (1 line in `run_once` at `detail["hash"] = _scrub(tx_hash, self._secret_values, scan_secrets=False)`): needed so a known 64-hex transaction hash in `tx_pending` error details is not redacted as `hex_private_key`.
- **`tests/pytest/test_front.py`**: updated 4 existing tagger tests (`test_tagger_splits_amount_glued_to_known_currency`, `test_tagger_unknown_name_and_outside_grammar_stay_plain`, `test_fix14_tagger_masks_emails_and_phones_without_breaking_dates_or_ens`, `test_fix3a_tagger_uppercase_glued_address_and_dot_or_comma_amounts`) where E-3 intentionally changed pre-fix assertions that left `100LINK`, standalone `1,000`, and `2026-11-15` unmasked.

## Not fixed / documented limitations

- **C-4 (Windows ACLs):** On Windows, `os.chmod(..., 0o600)` does not restrict NTFS ACLs on fallback secret files or run records (documented limitation; no `icacls` calls added; the OS keystore is the normal path).
- **G-3 (`app/egress.py`):** Not in FIX76's owned file list; only `session._scrub` was updated here.
