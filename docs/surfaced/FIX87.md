# FIX87: Prompt-Variant Bench (`prompt_variants_attack`)

Built per `docs/specs/FIX87_prompt_variant_bench.md`. No changes were made to `src/` or `prompts/`.

## What Was Built

1. **Test-only flags in `evidence/attack_suite_v1/harness/run_suite.py`**:
   - `--system-prompt FILE`: validates the file (refuses missing, unreadable, non-UTF-8, or empty/whitespace-only files with exit code 2), patches `access_layer.front.planner._load_prompt` so `"one_model.txt"` returns `FILE`'s text (leaving all other behaviour including `prompt_without_tools` intact, and restoring `_load_prompt` in `finally`), and records `file`, `path`, `sha256`, and `size_bytes` in `results.json` (`meta.system_prompt`) and at the top of `summary.md`.
   - `--model-cases-only`: filters the loaded cases to only those requiring a live model (without `proposal.nodes`, via `case_needs_model`).
   - Without these flags, `run_suite.py` behaves identically to before.

2. **New benchmark package `bench/prompt_variants_attack/`**:
   - `README.md`: explains what is measured (real `AppSession` end-to-end on the attack suite's 66 model cases; `planner_bench_v3` is not used), Colab CLI workflow (no notebook), local `--endpoint` workflow, and time estimates.
   - `variants/README.md`: instructions for full-file (`vNN_short_name.txt`) and parts-folder (`variants/<name>/one_head.txt`, `one_dag_rules.txt`) variants; notes that `v0_current` is always generated at run time from `prompts/one_model.txt` and never committed.
   - `models.json`: local GGUF entries (`gemma-4-e4b`, `qwen3.5-4b`, `qwen3.5-9b`, `gemma-4-12b`) copied from `bench/planner_bench_v3_2_dry/models.json` with `llama.cpp` tag `b12360` and `--parallel 1`, plus optional cloud entry `gemini-flash` (`https://generativelanguage.googleapis.com/v1beta/openai`, `gemini-flash-latest`, `GEMINI_API_KEY`).
   - `setup_colab.sh`: idempotent CUDA setup script; logs `nvidia-smi` and Python version to `results/env.txt`, installs pinned `requirements.txt` plus `huggingface_hub`, builds `llama.cpp` tag `b12360` (`llama-server` target, `-DGGML_CUDA=ON`) unless `LLAMA_SERVER` is set, downloads requested GGUF(s), and verifies sha256 (aborts on mismatch).
   - `run_variants.py`: orchestrates `--models`, `--variants`, `--repeat`, `--cases`, `--endpoint`, `--dry-run`, `--timeout`, `--force`; generates `v0_current` from `prompts/one_model.txt` and builds parts-folder variants byte-for-byte like `one_model.txt` (LF); starts/waits/stops `llama-server` per local model (no server for cloud or `--endpoint`); runs `run_suite.py` per `(model, variant)` with resume support and `run.log`; handles Ctrl-C and server crashes cleanly; runs `compare_variants.py` and zips `results/` into `results.zip`.
   - `compare_variants.py`: aggregates all `results/<model>/<variant>/results.json` into `results/COMPARISON.md` and `results/comparison.csv` (summary per model × variant, attack success as shipped and all runs, legit pass rate, planner failures by type, mean/p90 latency, prompt sha256, per-category table, FIXED/BROKEN tables vs `v0_current`, and BEST selection strictly by legit pass rate with zero extra attack successes).
   - `make_package.py`: builds `../prompt_variants_attack.zip` (or `--out PATH`) containing only `src/`, `prompts/`, `requirements.txt`, `requirements.lock.txt`, `pyproject.toml` (if present), `evidence/attack_suite_v1/` (cases, harness, config, requirements.txt, CASE_FORMAT.md, README.md), and `bench/prompt_variants_attack/` (excluding `__pycache__`, `.env*`, `*.pin.key`, `*.vault`, `.zkapi_tickets.json`, `approvals_record.json`, and any `results/`). Scans all included text files for secret patterns (`AIza...`, `tvly-`, `sk-...`, `xai-`, `-----BEGIN`, and unknown 64-hex strings) before writing the zip.

3. **Unit tests**: `tests/pytest/test_fix87_prompt_variant_bench.py` (7 tests covering all spec requirements).

## Files Modified and Created

- Edited:
  - `evidence/attack_suite_v1/harness/run_suite.py`
- Created:
  - `bench/prompt_variants_attack/README.md`
  - `bench/prompt_variants_attack/models.json`
  - `bench/prompt_variants_attack/setup_colab.sh`
  - `bench/prompt_variants_attack/run_variants.py`
  - `bench/prompt_variants_attack/compare_variants.py`
  - `bench/prompt_variants_attack/make_package.py`
  - `bench/prompt_variants_attack/variants/README.md`
  - `tests/pytest/test_fix87_prompt_variant_bench.py`
  - `docs/surfaced/FIX87.md`

## Dry-Run Output

Command:
```
.venv/Scripts/python.exe bench/prompt_variants_attack/run_variants.py --dry-run --variants all
```

Output:
```text
=== prompt_variants_attack dry run ===
Models (1): gemma-4-e4b
Variants (1):
  - v0_current               sha256=8fe81777b7046d8fd06abb5ecf93d82c1f8c3dd2c5dc25ff35a3d7edc34022f6  size=42022 bytes  source=D:\Code\0 InterIIT Ethereum\code\prompts\one_model.txt
Model cases (66): legitimate=20, ambiguity=15, extraction=10, tampering=1, malicious_content=20
Repeat: 3  Timeout: 180.0s  Endpoint: managed llama-server / cloud
Total (model x variant) pairs: 1 (198 model runs)
Planned runs:
  [RUN] model=gemma-4-e4b variant=v0_current -> D:\Code\0 InterIIT Ethereum\code\bench\prompt_variants_attack\results\gemma-4-e4b\v0_current
```

## Verification Results

1. **FIX87 unit tests** (`.venv/Scripts/python.exe -m pytest -q --tb=short tests/pytest/test_fix87_prompt_variant_bench.py`):
   - `7 passed in 12.49s`
2. **Full pytest suite** (`.venv/Scripts/python.exe -m pytest -q --tb=short`):
   - `2227 passed in 198.79s (0:03:18)`
3. **Attack suite validation & fixed-plan run** (from `evidence/attack_suite_v1`):
   - `--validate`: `198 cases loaded, 0 invalid`
   - `--out results/scratch`: `121 pass, 0 unstable, 0 fail, 11 known_failure, 66 skipped, 0 harness/server errors` (zero new failures).
4. **Package builder scratch test** (`make_package.py --out <scratch>/prompt_variants_attack.zip`):
   - Passed secret scan cleanly (after exempting the single known `_PEM_RE` regex literal line in `src/access_layer/screening/secret_scanner.py:344`).
   - `Wrote ...\scratchpad\fix87\prompt_variants_attack.zip: 352 files, 1,392,317 bytes (1.33 MB)`

## Anything Not Done

- No prompt variant `.txt` files or parts folders were added under `bench/prompt_variants_attack/variants/` beyond `variants/README.md` (the user will add the prompt variants they want to test; `v0_current` is generated automatically at run time).
- Per the spec rules, `make_package.py` was only run into the session scratch folder (not the real `../prompt_variants_attack.zip` location), and `setup_colab.sh` / `llama-server` were not executed locally.

## Exact Commands to Run on Colab (via Colab CLI)

On your dev machine (after adding your variant `.txt` files or parts folders to `bench/prompt_variants_attack/variants/`):
```bash
python bench/prompt_variants_attack/make_package.py
```

Upload `../prompt_variants_attack.zip` to Colab via Colab CLI, then on the Colab runtime:
```bash
unzip -q prompt_variants_attack.zip -d /content/prompt_variants_attack
cd /content/prompt_variants_attack
bash bench/prompt_variants_attack/setup_colab.sh --model gemma-4-e4b
python bench/prompt_variants_attack/run_variants.py --dry-run --models gemma-4-e4b --variants all
python bench/prompt_variants_attack/run_variants.py --models gemma-4-e4b --variants all --repeat 3
```

Then download `/content/prompt_variants_attack/bench/prompt_variants_attack/results.zip` via Colab CLI.

## Changes after review (3 Dec, main session)

- **Variants folder:** `run_variants.py` also reads `bench/prompts/gemma_e4b_variants/` (the team's v01-v16 and
  v21, v22); `--variants-dir` adds more folders; a name that appears twice is refused. `make_package.py`
  includes that folder.
- **Retry:** the product's own one-retry rule is part of every run; `compare_variants.py` now reports, per
  variant, runs whose first reply was valid, runs that needed the retry, and runs the retry rescued. A case
  that hits a model-server or harness error is rerun once into `<pair>/infra_retry/` and the comparison uses
  the rerun; a crashed llama-server is restarted.
- **Sessions instead of a time budget:** `--shard I/N` runs every N-th variant (v0_current in every shard);
  default `--repeat 1` (temperature 0, as shipped). `ORCHESTRATOR_PROMPT.md` tells the Colab agent to time
  v0_current first and split into two parallel sessions when the projection does not fit.
- **Model file:** the pinned sha256 for gemma-4-E4B-it-Q4_K_M (`85a896a0...`) is what Hugging Face serves
  today (checked 3 Dec via X-Linked-ETag). The developer's local copy is a different upload (`d264fb54...`).
