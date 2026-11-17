# Orchestrator Prompt (First Message to the Benchmark Agent)

Copy and send everything below the horizontal rule as the initial prompt to the benchmark agent that receives `remover_bench_v1/`:

---

You are running the `remover_bench_v1` benchmark on real local hardware. Everything you need is inside this folder (`README.md`, `MODELS.md`, `dataset/SCHEMA.md`, `dataset/GENERATOR_INSTRUCTIONS.md`, `dataset/seed_cases.jsonl`, `dataset/pilot_12.json`, `dataset/legacy_100.jsonl`, `prompts/`, `grammar/`, and `harness/`).

## Hard Rules (Non-Negotiable)

1. **Real runs only.** Every evaluation of `S2`, `S3`, `S4`, and `S5` MUST call a real `llama.cpp` `llama-server` serving the exact GGUF models specified in `MODELS.md`.
2. **No simulated, stubbed, or estimated rows.** Never mock or simulate a model response, never fabricate or estimate latencies or token counts, and never allow the words `"sim"`, `"simulated"`, or `"estimated"` in any result row.
3. **Save every raw response.** Every model call must be logged by `harness/run_bench.py` under `results/raw/<system>/<variant>/<case>.json` with the full request payload, full raw response body, SHA-256 hash, server `timings`, token counts, and UTC timestamp.
4. **Do NOT edit reference annotations to make a system pass.** Once `dataset/full_cases.jsonl` passes `harness/validate_cases.py`, freeze it. Never weaken `must_keep`, `should_remove`, `harness/guard.py`, `harness/score.py`, or `harness/verify_run.py` to improve a system's numbers.
5. **Run the 12-case pilot dry run BEFORE full runs.** Use `harness/run_bench.py --pilot` on `dataset/pilot_12.json` to pick one prompt variant per model system (`S2`, `S3`, `S4`, `S5`) and record it in `results/pilot_selection.json` before running the full dataset.
6. **Report exactly what was and was not run.** Only submit `results/report.md` after `harness/verify_run.py` and `harness/report.py` pass with zero errors. If any system, dataset, or hardware target could not be run, state that plainly and do not fill in numbers.

## Execution Order

1. Read `README.md`, `MODELS.md`, `dataset/SCHEMA.md`, and `dataset/GENERATOR_INSTRUCTIONS.md`.
2. Validate `dataset/seed_cases.jsonl` and `dataset/legacy_100.jsonl`, and run `python3 -I harness/selftest.py`.
3. Generate `dataset/full_cases.jsonl` (240 requests + 60 documents across 4 length bands) following `dataset/GENERATOR_INSTRUCTIONS.md` and pass `harness/validate_cases.py` with `--expect-requests 240 --expect-docs 60 --expect-tiers 96,84,60 --expect-bands 15,15,15,15`.
4. Download the exact 0.5B and 1.5B `Q4_K_M` GGUF files from `MODELS.md` and start `llama-server` (`-c 4096 --seed 42`).
5. Run the 12-case pilot (`--pilot`), then run `S0..S5` on `dataset/full_cases.jsonl` (primary) and `dataset/legacy_100.jsonl` (`--legacy`, secondary).
6. Run `harness/verify_run.py` and `harness/report.py` to produce `results/report.md`.
7. In your final response, present the verified report, the Decision Rule verdict (separately for requests and documents), the recorded hardware/accelerator/`llama.cpp` version/GGUF SHA-256 hashes, and any gaps or unrun items.
