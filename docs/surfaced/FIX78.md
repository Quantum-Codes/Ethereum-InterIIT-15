# FIX78 — Shipped config, README, suite reproducibility

**Branch:** `fix78-config-repro`  
**Red-team IDs addressed:** H-2, H-4, H-6 (`engines` and Python/Node version consistency), H-1 requirements & suite OCR check.

## What changed

- **`examples/app_settings.json`** (H-2): changed `"planner_mode"` from `"cloud"` to `"local"` so the default shipped settings match `README.md` and code defaults.
- **`examples/app_settings.cloud.json`** (H-2): added `"planner_mode": "cloud"` so the cloud preset explicitly uses the cloud planner.
- **`requirements.txt`** (H-1 requirements): declared `onnxruntime==1.32.0` (matching the `.venv` version) alongside `rapidocr==3.10.0`.
- **`evidence/attack_suite_v1/requirements.txt`** (H-1 / H-4): replaced the incomplete package list with `-r ../../requirements.txt` so a suite venv gets `rapidocr`, `onnxruntime`, `PySocks`, and `keyring`.
- **`evidence/attack_suite_v1/harness/run_suite.py:main`** (H-1 / H-4): added a start-up check calling `access_layer.visibility.ocr.available()` after `--validate` and printing a `WARNING: OCR is unavailable (...)` line when OCR is off or missing.
- **`README.md`** (H-4 / H-6): updated Prerequisites to state **Node.js 18+ and npm** (matching Helios and Vite) and added section **6. Run the tests and the attack suite** with `pytest`, `run_suite.py --validate`, and `run_suite.py --out results/mine` commands for Windows and macOS/Linux. Verified no personal name, institute name, or local path was added.
- **`evidence/attack_suite_v1/README.md`** (H-4 / H-6): dropped the stale `vendor/access_layer` claim (now states it imports `../../src/access_layer`), updated the suite size to `194 cases: 128 fixed-plan, 66 model cases`, and aligned the Python version statement to `Python 3.13`.
- **`web/package.json`** (H-6): added `"engines": { "node": ">=18" }`.

## Tests added

- **`tests/pytest/test_fix78_config_repro.py`** (5 tests):
  - `test_shipped_settings_planner_mode_matches_readme`
  - `test_requirements_declare_onnxruntime_and_suite_inherits`
  - `test_readmes_document_suite_and_versions`
  - `test_web_package_json_engines_matches_readme`
  - `test_run_suite_warns_when_ocr_unavailable` (runs `run_suite.py` with `ACCESS_LAYER_OCR=0` on `LEG-001`)

No existing tests were edited.

## Checks & counts

- **pytest:** `1765 passed` (0 failed, 0 skipped; 112.80 s).
- **Attack suite (`--validate` + fixed-plan run):** `194 cases loaded, 0 invalid`; `105 pass`, `23 known_failure`, `66 skipped` (`--llm`), `0 fail`, `0 error`. Every `LEG` case still passes (`29 pass`, `1 known_failure`, `20 skipped`). Temporary `evidence/attack_suite_v1/results/fix78` deleted.
- **Web build (`npm --prefix web run build`):** succeeded (`tsc --noEmit && vite build`).

## Cases now passing

None — FIX78 changes shipped configuration, dependency declarations, documentation, and a `run_suite.py` start-up warning, not fixed-plan attack cases (`known_failure` stays at 23).

## Not fixed (out of FIX78 scope)

- **H-1 fail-open OCR branches in `doc_search.py` and UI OCR status:** owned by another builder (outside FIX78's file list).
- **H-6 other low items** (full lockfile pinning, `docs/WORKLOG.md` note, `WinError 10061` hint, Windows `chmod`): outside FIX78's file list; documented limitations where not addressed by other builders.

## Files touched outside spec list

None (only listed files, `tests/pytest/test_fix78_config_repro.py`, and this report).
