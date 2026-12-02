# FIX78 — Shipped config, README, suite reproducibility (red-team H-2, H-4, H-6, H-1 requirements) · agy Neon medium

Read `FIX71_78_COMMON.md` first. Worktree `code_fix78`, branch `fix78-config-repro`.
Your files: `examples/app_settings.json`, `examples/app_settings.cloud.json`, `README.md`, `requirements.txt`,
`evidence/attack_suite_v1/README.md`, `evidence/attack_suite_v1/requirements.txt`,
`evidence/attack_suite_v1/harness/run_suite.py` (only a start-up OCR check), `web/package.json` (only `engines`).
Details: `redteam_scratch\findings\H.md`, `H_verified.md`.

1. **H-2**: `examples/app_settings.json` → `"planner_mode": "local"`; `app_settings.cloud.json` → `"planner_mode": "cloud"`
   if that file is the cloud preset (read both and the README to confirm intent; run the tests that read the settings).
2. **H-1 requirements**: declare `onnxruntime` in `requirements.txt`, pinned to the version in `.venv` (check with
   `"D:\Code\0 InterIIT Ethereum\code\.venv\Scripts\python.exe" -m pip show onnxruntime`; install nothing). The suite's
   `requirements.txt` becomes `-r ../../requirements.txt` plus anything suite-only. `run_suite.py` prints a clear warning at
   start when OCR is unavailable (`visibility.ocr.available()`), since OCR cases then behave differently.
3. **H-4**: README gets a short "Run the tests and the attack suite" section (pytest; `run_suite.py --validate`;
   `run_suite.py --out results/mine`). The suite README drops the stale `vendor/access_layer` claim, fixes the case count
   (194) and the Python version to match the main README.
4. **H-6**: `web/package.json` gets `"engines": {"node": ">=<the version README requires>"}`; make the Python version
   statement consistent across READMEs. README must not gain any personal name, institute name or local path.

No code behaviour change except the run_suite warning. Run pytest (some tests read the example settings).
