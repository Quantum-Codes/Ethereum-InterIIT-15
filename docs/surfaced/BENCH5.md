# BENCH5 — Planner Bench v3.1 Single-Retry Package Report

## 1. Package Files (`bench/planner_bench_v3_1_retry/`)

- **New harness & tool scripts:**
  - `bench/planner_bench_v3_1_retry/harness/run_retry.py`
  - `bench/planner_bench_v3_1_retry/harness/report_retry.py`
  - `bench/planner_bench_v3_1_retry/harness/tools/refresh_vendor.py`
  - `bench/planner_bench_v3_1_retry/harness/tools/copy_from_src.py`
  - `bench/planner_bench_v3_1_retry/harness/tools/self_checks.py`
  - `bench/planner_bench_v3_1_retry/harness/tools/inspect_first_attempts.py`
  - `bench/planner_bench_v3_1_retry/harness/tools/check_invalid_details.py`
  - `bench/planner_bench_v3_1_retry/harness/tools/check_lookup_turns.py`
  - `bench/planner_bench_v3_1_retry/harness/tools/compute_timings.py`
- **Documents:**
  - `bench/planner_bench_v3_1_retry/README.md`
  - `bench/planner_bench_v3_1_retry/ORCHESTRATOR_PROMPT.md`
  - `bench/planner_bench_v3_1_retry/PROVENANCE.md`
- **Copied assets (from `planner_bench_v3`):**
  - `harness/` (9 original files including `run_bench.py`, `score.py`, `score_exact_original.py`, `report.py`)
  - `dataset/` (3 files: `cases.jsonl`, `seed_cases.jsonl`, metadata)
  - `grammar/` (3 files: `dag.gbnf`, `dag.schema.json`, etc.)
  - `prompts/` (`v0_baseline.txt`, `v1_small_model.txt`)
  - `models.json`, `MODELS.md`
  - `first_attempts/raw/` (450 runs each for the 5 local configurations + 450 runs for `gemini-3.8-flash/v0_baseline` for the threshold table)
  - `results/.gitkeep`, plus `results/REPORT_retry.md` and `results/summary_retry.csv` (generated from first attempts alone)
- **Vendor snapshot:**
  - `bench/planner_bench_v3_1_retry/vendor/access_layer/` (80 files copied as-is from `src/access_layer/` at commit `a086353d898febd725a12f8ebf3ede97f3a5358d`, excluding `__pycache__`, before FIX36)

## 2. Retry Counts & Checker Rescues Per Configuration

Scored against `vendor/access_layer/` (pre-FIX36 snapshot):

| Model | Variant | Total Runs | First Valid | First Correct (Behaviour) | Rescued by Checker Alone | Runs to Retry |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| `gemma-4-e4b` | `v0_baseline` | 450 | 270 | 227 | 0 | **174** |
| `qwen3.5-4b` | `v0_baseline` | 450 | 366 | 234 | 0 | **74** |
| `qwen3.5-9b` | `v0_baseline` | 450 | 332 | 256 | 0 | **112** |
| `gemma-4-12b` | `v0_baseline` | 450 | 296 | 210 | 0 | **145** |
| `gemma-4-12b` | `v1_small_model` | 450 | 378 | 328 | 0 | **63** |
| **Total** | **5 local configs** | **2250** | **1642** | **1255** | **0** | **568** |

*(Note: `rescued_by_checker` is currently `0` because `vendor/access_layer/` was copied before FIX36. Also, runs marked `protocol_skipped_lookup` / `protocol_forbidden_topic_lookup` by `score.py` whose final turn is valid in `access_layer.front.planner._validate_turn`—such as valid `action: error` refusals—are not retried, matching product behaviour.)*

## 3. Self-Check Outputs

Command run: `.venv/Scripts/python.exe -I bench/planner_bench_v3_1_retry/harness/tools/self_checks.py` (exit code `0`):

```text
[PASS] py_compile: 17 harness Python files compiled cleanly.
[PASS] dry-run 2: all 4 local models printed valid retry messages with no network.
Wrote D:\Code\0 InterIIT Ethereum\code\bench\planner_bench_v3_1_retry\results\REPORT_retry.md
Wrote D:\Code\0 InterIIT Ethereum\code\bench\planner_bench_v3_1_retry\results\summary_retry.csv
  verified gemma-4-e4b/v0_baseline: runs=450 valid=270 correct=227 rescued=0 retry_needed=174
  verified qwen3.5-4b/v0_baseline: runs=450 valid=366 correct=234 rescued=0 retry_needed=74
  verified qwen3.5-9b/v0_baseline: runs=450 valid=332 correct=256 rescued=0 retry_needed=112
  verified gemma-4-12b/v0_baseline: runs=450 valid=296 correct=210 rescued=0 retry_needed=145
  verified gemma-4-12b/v1_small_model: runs=450 valid=378 correct=328 rescued=0 retry_needed=63
[PASS] report_retry.py: first-attempt numbers match direct rescoring.
[PASS] no external paths in any package file.
[PASS] README.md contains retry call counts for all 5 configurations.
ALL BENCH5 SELF-CHECKS PASSED.
```

## 4. Not Done and Why

- **Live GPU retry runs (`results/raw_retry/`):** Not executed here because this workspace has no local `llama-server` / GPU or network calls allowed; the self-contained package is ready for the teammate's agent to run on Colab GPU.
- **Post-FIX36 `vendor/access_layer/` update:** `vendor/access_layer/` was copied as-is from `src/access_layer/` before FIX36 (`a086353d898febd725a12f8ebf3ede97f3a5358d`); the orchestrator will refresh it with `python harness/tools/refresh_vendor.py <path-to-src-access_layer>` after FIX36 lands and re-run the self-checks.
