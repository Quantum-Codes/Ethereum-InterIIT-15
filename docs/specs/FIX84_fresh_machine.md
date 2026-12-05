# FIX84: fresh-machine reproducibility (red-team H-6)

Repository: `D:\Code\0 InterIIT Ethereum\code`, branch `main`. Read `AGENTS.md` and `docs/surfaced/REDTEAM_2DEC.md` (H-6). Use `.venv/Scripts/python.exe` only. No network; you may use `uv pip freeze` / `uv pip list` against `.venv`. Small, safe changes only: it is the code-freeze day.

## Do

1. **Pinned requirements.**
   - Keep `requirements.txt` as the human-readable list. Pin every top-level package to the exact version installed in `.venv` (`uv pip list --python .venv/Scripts/python.exe`), keeping the existing comments.
   - Add `requirements.lock.txt`: the full `uv pip freeze --python .venv/Scripts/python.exe` output, with a header comment saying it is the tested environment (Python version, date) and that `pip install -r requirements.lock.txt` reproduces it exactly.
   - Leave out anything clearly only on this machine and not needed by the app or tests, such as editable installs of local paths. List what you dropped in the report.
   - In the README's install section, mention both files: `requirements.txt` normally, the lock file for an exact copy.
2. **One Python version everywhere.**
   - The README says Python 3.13, and the app's venv is 3.13. Find every other place that states a Python version (grep `Python 3.` and `python_requires` across `README.md`, `docs/`, `examples/`, `evidence/attack_suite_v1/README.md`, `bench/` READMEs and `pyproject`/`setup` files if any), and make them agree: 3.13 tested, 3.11+ minimum only where it is really true. Note `examples/searxng/searxng_local.py` says 3.11+ for SearXNG's own venv; keep that if accurate, and say so.
   - In `web/package.json`, add `"engines": {"node": ">=<the major version in use>"}` (check `node --version`).
3. **A hint when the local model server is not running.**
   - When a request to a loopback model URL (llama-server, default `http://127.0.0.1:8080/v1`) fails with "connection refused" (WinError 10061, ECONNREFUSED, `ConnectionRefusedError`), show: "The local model server isn't running at <url>. Start llama-server (see README, step 1), or switch the planner to a cloud model in Settings."
   - Find where model call errors are raised and shown (`front/llm.py`; `app/display_names.py`; `web/src/state.ts`). Do not change how other errors look. `docs/surfaced/FIX83.md` describes FIX83's API-key message in the same area, so read it first and keep it.
4. **`docs/WORKLOG.md` around L845** lists limits that were not shipped: correct or mark them as history, as H-6 says.

## Tests and checks

- Add `tests/pytest/test_fix84_fresh_machine.py`:
  - every line of `requirements.txt` is pinned (`==`);
  - every package in `requirements.txt` appears in `requirements.lock.txt` at the same version;
  - `web/package.json` has `engines.node`;
  - a connection-refused error to a loopback model URL yields the new hint (simulate it with a fake opener that raises `ConnectionRefusedError`).
- Run:
  ```
  .venv/Scripts/python.exe -m pytest -q --tb=short
  npm --prefix web run build
  cd evidence/attack_suite_v1 && ../../.venv/Scripts/python.exe harness/run_suite.py --validate
  ```
  All must pass.

## Commit

Commit with an explicit file list (never `git add -A`):
- `requirements.txt`, `requirements.lock.txt`;
- the README and docs you changed;
- `web/package.json`;
- the code and test files;
- this spec, and the report `docs/surfaced/FIX84.md`.

Message: `FIX84: pinned requirements and lock file, one Python version in docs, hint when llama-server is not running (H-6)`, a blank line, then `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

Never push, stash, reset or switch branches. Do not commit `docs/report_evidence/`, `docs/SUBMISSION_REMAINING.md` or `results/`. Never edit `examples/send_eth/policy.json`.
