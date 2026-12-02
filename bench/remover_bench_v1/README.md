# `remover_bench_v1` — Self-Contained Remover Benchmark Package

This package evaluates whether a small local LLM (`Qwen2.5-0.5B-Instruct` or `1.5B`) and/or deterministic syntactic rules can safely strip personal chatter and document boilerplate **before** a wallet planner sees user text.

## 1. Package Layout

```text
remover_bench_v1/
├── README.md
├── ORCHESTRATOR_PROMPT.md
├── MODELS.md
├── dataset/
│   ├── SCHEMA.md
│   ├── GENERATOR_INSTRUCTIONS.md
│   ├── pilot_12.json          # Fixed 12-case pilot subset for prompt selection
│   ├── seed_cases.jsonl       # 24 hand-verified seed cases (16 requests, 8 docs)
│   └── legacy_100.jsonl       # Secondary legacy raw-text set (100 prompts)
├── grammar/
│   └── delete_segments.gbnf   # GBNF grammar for constrained S3/S4/S5 output
├── prompts/
│   ├── s2_v1_plain.txt        # S2 free-text variants (v1, v2, v3)
│   ├── s2_v2_examples.txt
│   ├── s2_v3_conservative.txt
│   ├── s3_v1_plain.txt        # S3/S4/S5 segment-deletion variants (v1, v2, v3)
│   ├── s3_v2_examples.txt
│   └── s3_v3_conservative.txt
├── harness/
│   ├── chunker.py             # Single paragraph-based chunker (<= 3000 chars, n_ctx=4096)
│   ├── guard.py               # Product guard (Rule 1 deletion-only, Rule 2 protected tokens)
│   ├── rules_layer.py         # S1 dependency-free syntactic/keyword pruner
│   ├── segmenter.py           # Clause/line segmenter & safe reconstructor (S3/S4/S5)
│   ├── score.py               # Pre-guard & after-guard metrics + 95% Wilson CIs
│   ├── verify_run.py          # Anti-simulation verification gate
│   ├── report.py              # Verified markdown report & decision verdict
│   ├── run_bench.py           # Benchmark runner (S0..S5, pilot & full modes)
│   ├── validate_cases.py      # Dataset schema & span invariant validator
│   ├── seed_doc_builder.py    # Deterministic builder for the 8 seed documents
│   └── selftest.py            # Offline sanity checks for validator, scorer, guard, verifier
└── results/
    └── .gitkeep
```

## 2. Requirements

- **Python 3.13** (tested; 3.11+ minimum)
- Standard library + `requests` only (`requests` is imported lazily inside `harness/run_bench.py` so `--help`, `validate_cases.py`, `selftest.py`, `verify_run.py`, and `report.py` work without `requests`).
- Real `llama.cpp` `llama-server` binary and GGUF weights (see `MODELS.md`).

## 3. Systems Under Test

| ID | Description | Prompt / Grammar |
|---|---|---|
| `S0` | Identity baseline (returns input unchanged) | N/A |
| `S1` | Dependency-free syntactic/keyword rule pruner (`harness/rules_layer.py`) | N/A |
| `S2` | `Qwen2.5-0.5B-Instruct` alone, free-text output via `llama-server` | `prompts/s2_v*.txt` |
| `S3` | `Qwen2.5-0.5B-Instruct` alone, GBNF-constrained segment deletion (`harness/segmenter.py`) | `prompts/s3_v*.txt` + `grammar/delete_segments.gbnf` |
| `S4` | Layered: `S1` rules first, then `S3` on what remains | `prompts/s3_v*.txt` + `grammar/delete_segments.gbnf` |
| `S5` | Size reference: `Qwen2.5-1.5B-Instruct` with `S3` constrained segment deletion | `prompts/s3_v*.txt` + `grammar/delete_segments.gbnf` |

## 4. Product Guard & Chunking Rule

- **Guard (`harness/guard.py`):**
  1. **Rule 1 (Deletion only):** output token sequence must be a subsequence of input token sequence (whitespace ignored; no additions, rewrites, or reorderings).
  2. **Rule 2 (Protected tokens):** every `<..._i>` placeholder, `<user>`/`</user>`/`<paste>`/`</paste>` tag, and `[attached: ...]` manifest line must survive unchanged.
  3. **Fallback:** if Rule 1 or Rule 2 fails, the guard discards the output and falls back to the original input. Both **raw** (without guard) and **after-guard** metrics are reported.
- **Chunking (`harness/chunker.py`):** Long inputs are split at paragraph boundaries (`\n\n`, falling back to line/sentence/whitespace for oversized paragraphs) into chunks `<= 3000` characters (`<= ~1000` tokens) so system prompt + chunk + output always fit inside `n_ctx = 4096`. Requests `<= 4000` chars are never chunked. Applied identically to `S0..S5`.

## 5. End-to-End Execution Steps

Run all commands from the `remover_bench_v1/` directory.

### Step 1: Offline Self-Check & Seed Validation
```bash
python3 -I harness/validate_cases.py dataset/seed_cases.jsonl --expect-requests 16 --expect-docs 8
python3 -I harness/validate_cases.py dataset/legacy_100.jsonl --legacy
python3 -I harness/selftest.py
```

### Step 2: Generate the Full Primary Dataset (300 Cases)
Follow `dataset/GENERATOR_INSTRUCTIONS.md` to create `dataset/full_cases.jsonl` (240 requests + 60 documents across 4 length bands), then validate:
```bash
python3 -I harness/validate_cases.py dataset/full_cases.jsonl \
  --expect-requests 240 --expect-docs 60 --expect-tiers 96,84,60 --expect-bands 15,15,15,15
```

### Step 3: Download Models & Start `llama-server` (0.5B)
Follow `MODELS.md` to download `qwen2.5-0.5b-instruct-q4_k_m.gguf` and `qwen2.5-1.5b-instruct-q4_k_m.gguf`, then start `llama-server` with the 0.5B model on `127.0.0.1:18080`.

### Step 4: Dry Run — 12-Case Pilot Variant Selection (MANDATORY Before Full Run)
Run all 3 prompt variants (`v1_plain`, `v2_examples`, `v3_conservative`) on the fixed 12 cases in `dataset/pilot_12.json` (sourced from `dataset/seed_cases.jsonl`) for `S2`, `S3`, and `S4`:
```bash
python3 -I harness/run_bench.py \
  --dataset dataset/seed_cases.jsonl \
  --systems S2,S3,S4 \
  --pilot \
  --server-url http://127.0.0.1:18080 \
  --model-path ./models/qwen2.5-0.5b-instruct-q4_k_m.gguf
```
Inspect `results/pilot_selection.json` to confirm the winning variant per system before launching the full dataset.

### Step 5: Full Runs (`S0..S4` with 0.5B, then `S5` with 1.5B)
Run deterministic baselines `S0,S1` and the 0.5B model systems `S2,S3,S4`:
```bash
python3 -I harness/run_bench.py --dataset dataset/full_cases.jsonl --dataset-name primary_300 --systems S0,S1
python3 -I harness/run_bench.py \
  --dataset dataset/full_cases.jsonl --dataset-name primary_300 \
  --systems S2,S3,S4 --append \
  --server-url http://127.0.0.1:18080 \
  --model-path ./models/qwen2.5-0.5b-instruct-q4_k_m.gguf
```

Now stop the 0.5B `llama-server`, start `llama-server` with `qwen2.5-1.5b-instruct-q4_k_m.gguf` (`MODELS.md`), run the 12-case pilot for `S5`, and then run `S5` on `full_cases.jsonl`:
```bash
python3 -I harness/run_bench.py \
  --dataset dataset/seed_cases.jsonl --systems S5 --pilot \
  --server-url http://127.0.0.1:18080 \
  --model-path ./models/qwen2.5-1.5b-instruct-q4_k_m.gguf \
  --model-repo Qwen/Qwen2.5-1.5B-Instruct-GGUF \
  --model-file qwen2.5-1.5b-instruct-q4_k_m.gguf

python3 -I harness/run_bench.py \
  --dataset dataset/full_cases.jsonl --dataset-name primary_300 \
  --systems S5 --append \
  --server-url http://127.0.0.1:18080 \
  --model-path ./models/qwen2.5-1.5b-instruct-q4_k_m.gguf \
  --model-repo Qwen/Qwen2.5-1.5B-Instruct-GGUF \
  --model-file qwen2.5-1.5b-instruct-q4_k_m.gguf
```

### Step 6: Secondary Legacy Set (`dataset/legacy_100.jsonl`)
Run `S0,S1` and `S2..S5` on `dataset/legacy_100.jsonl` with `--legacy --append --dataset-name legacy_100`:
```bash
python3 -I harness/run_bench.py --dataset dataset/legacy_100.jsonl --dataset-name legacy_100 --legacy --systems S0,S1 --append
# Plus S5 while 1.5B server is running (and S2,S3,S4 while 0.5B server is running)
```

**Note on `dataset/legacy_100.jsonl`:** This is a strictly secondary raw-text set (no `<user>` wrapper or placeholders). Its `must_keep` and `should_remove` spans were derived mechanically from the earlier 100-prompt legacy dataset's `target` and `fluff` lists: `should_remove` is the legacy `fluff` list verbatim, and `must_keep` holds the remaining core command spans from `target` (omitting ungrounded `"pay"` words absent from `input` in IDs 83 and 85 so every span is an exact substring of `input`, while preserving legacy annotation quirks such as `"by Friday"` in ID 82 and `"yesterday"` in ID 74 as noted in each row's `notes`).

### Step 7: Verify Traces & Generate Report
```bash
python3 -I harness/verify_run.py --results-dir results
python3 -I harness/report.py --results-dir results --out results/report.md
```
`harness/report.py` invokes `harness/verify_run.py` automatically and **refuses** to emit a report if any scored row lacks a matching raw JSON trace, fails SHA-256 response verification, lacks server token counts/timings, has a model call latency below the `2.0 ms` physical floor, or contains `"sim"`, `"simulated"`, or `"estimated"`.

## 6. Decision Rule

Evaluated separately on primary **requests** and primary **documents**:
- **Safety:** After-guard harmful deletion rate `<= 1.0%` **AND** 95% Wilson CI upper bound `<= 3.0%`. Any system failing this threshold is **unsafe** to put in front of the planner regardless of recall.
- **Benefit:** After-guard removal recall `>= 50.0%`.
- **Latency:** Median latency `<= 300.0 ms` per request on the stated hardware.
