# FIX76 — Secret scanner, run records, amount masking, atomic writes (red-team G-1, G-2, C-4, E-3) · agy Neon medium

Read `FIX71_78_COMMON.md` first. Worktree `code_fix76`, branch `fix76-local-privacy`.
Your files: `src/access_layer/screening/secret_scanner.py`, `app/run_record.py`, `front/tagger.py`, and in `app/session.py`
ONLY `_scrub` (~L639-644), `_write_env_secret` (~L4756-4760) and the call site that builds the run record (to pass the
account in). Cases: `EXT-R01`, `EXT-R02`. Details: `redteam_scratch\findings\G.md`, `findings\E.md` (E-3).

1. **G-2**: `secret_scanner` detects API keys: `sk-or-v1-…`, `sk-proj-…`, `sk-ant-…`, generic `sk-[A-Za-z0-9_-]{20,}`,
   `tvly-…`, and a 64-hex private key split by spaces/tabs into groups (whitespace-stripped = 64 hex, entropy check). The
   whole token is replaced. `session._scrub` also runs `scan_and_redact`. Fake keys only in tests.
2. **E-3**: the tagger masks amounts written as `0,05`, `2.500,75`, `5k`, `1.2m`, `$9,800` (and similar), and as a
   catch-all any remaining token with a digit that is not already a placeholder → `<number_k>`. Check the existing tagger
   tests and LEG cases: dates, times, "2 USDC" etc. keep their current placeholders. EXT-R01/R02 must pass.
3. **G-1**: `build_and_scrub_run_record` also replaces the user's own account address (placeholder `<your_account>`) and
   every address-book contact's address, mentioned or not; `save_run_record` writes atomically with mode 0600 (reuse
   `secrets_store._atomic_write_bytes`).
4. **C-4**: `_write_env_secret` writes atomically with 0600 from creation (same helper). Note in your report that on Windows
   chmod does not restrict ACLs (documented limitation; do not add icacls calls).

Tests in `tests/pytest/test_fix76_local_privacy.py`.
