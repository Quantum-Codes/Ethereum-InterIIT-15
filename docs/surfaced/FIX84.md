# FIX84: fresh-machine reproducibility (red-team H-6)

## Summary

1. **Pinned requirements and lock file**
   - Pinned every top-level package in `requirements.txt` to the exact version installed in `.venv` (`Python 3.13.14`), preserving all existing inline comments.
   - Added `requirements.lock.txt` from `uv pip freeze --python .venv/Scripts/python.exe` with a header comment noting the tested environment (`Python 3.13.14`, `2026-12-02`) and `pip install -r requirements.lock.txt`.
   - Updated `README.md` (Install section) to document both `requirements.txt` (normal install) and `requirements.lock.txt` (exact copy of the tested environment).
   - **Packages omitted from `requirements.lock.txt`** (26 machine-only packages present in `.venv` from local experiments/benchmarks, not required by `requirements.txt` and not imported anywhere in `src/`, `tests/`, `evidence/`, or `examples/`; `torch==2.15.0+cpu` also uses a non-PyPI `+cpu` local version tag that would fail standard `pip install -r requirements.lock.txt`):
     - `torch==2.15.0+cpu`, `transformers==5.24.0`, `huggingface-hub==2.4.0`, `hf-xet==1.8.0`, `safetensors==0.8.0`, `tokenizers==0.23.3`
     - `mnemonic==0.21`, `truststore==0.10.5`
     - Transitive dependencies of the omitted packages only: `annotated-doc==0.0.7`, `anyio==4.16.0`, `click==8.5.1`, `filelock==4.2.4`, `fsspec==2026.9.0`, `h11==0.16.0`, `httpcore2==2.16.2`, `httpx2==2.16.2`, `jinja2==3.1.6`, `markdown-it-py==4.3.0`, `markupsafe==3.0.3`, `mdurl==0.1.2`, `mpmath==1.3.0`, `rich==15.0.0`, `setuptools==78.1.0`, `shellingham==1.5.4`, `sympy==1.14.0`, `typer==0.29.2`
     - No editable installs or local path entries were present in `.venv`.

2. **Consistent Python and Node versions**
   - Confirmed `README.md` and `evidence/attack_suite_v1/README.md` already specify **Python 3.13** (no `pyproject.toml`, `setup.py`, or `setup.cfg` exist).
   - Updated `examples/searxng/searxng_local.py` docstring to state `Python 3.13 tested (3.11+ minimum for SearXNG's own venv; uses the same Python as the app)`.
   - Updated standalone benchmark READMEs (`bench/planner_bench_v3/README.md`, `bench/planner_bench_v3_1_retry/README.md`, `bench/planner_bench_v3_2_dry/README.md`, `bench/remover_bench_v1/README.md`, `bench/remover_bench_v2/README.md`) to state `Python 3.13 (tested; 3.11+ minimum)`. Historical snapshot `bench/attack_suite_v1_results_16nov/suite/README.md` was left untouched.
   - `web/package.json` already declared `"engines": {"node": ">=18"}` (added in FIX78, matching `README.md` and Vite 5 / `@a16z/helios` support; verified on Node `v24.14.0`). Kept `>=18` so Node 18/20/22 LTS fresh machines are not needlessly blocked.

3. **Local model server connection-refused hint**
   - `src/access_layer/front/llm.py`: added `_is_connection_refused()` (detecting `ConnectionRefusedError`, `errno.ECONNREFUSED`, Windows `10061` / `WinError 10061`, and `"connection refused"` text) and `_local_server_hint(url)`. When a loopback model URL fails with connection refused, `make_llm` raises `ModuleError("front.llm", "request_failed", "The local model server isn't running at <url>. Start llama-server (see README, step 1), or switch the planner to a cloud model in Settings.", {"local": True, "url": trimmed, "connection_refused": True})`. Non-loopback errors and other error codes are unchanged; FIX83/FL-055's API-key rejection message is preserved.
   - `src/access_layer/app/display_names.py` (`friendly_error_message`) and `web/src/state.ts` (`explainRunError`): pass through the new URL-specific local-model-server hint instead of overwriting it with the generic `request_failed` fallback.

4. **`docs/WORKLOG.md` L845**
   - Clarified the FIX33 entry at line 845 so the unshipped `WETH`, `USDT`, and `DAI` entries are marked as historical/drafted while noting that `examples/send_eth/policy.json` ships `ETH: 0.05` and `USDC: 50`. (`examples/send_eth/policy.json` was not modified.)

## Tests & Verification

- Added `tests/pytest/test_fix84_fresh_machine.py` (8 tests: pinned `requirements.txt`, `requirements.lock.txt` parity, `web/package.json` `engines.node`, loopback connection-refused hint for `ConnectionRefusedError` / `URLError(WinError 10061)` / `URLError(ECONNREFUSED)`, remote connection-refused stays generic, FIX83 API-key message preserved).
- **pytest:** `.venv\Scripts\python.exe -m pytest -q --tb=short` → **2,009 passed** in 220.77s.
- **web build:** `npm --prefix web run build` (`tsc --noEmit && vite build`) → **passed** in 5.74s.
- **attack suite validate:** `harness/run_suite.py --validate` → **195 cases loaded, 0 invalid**.
