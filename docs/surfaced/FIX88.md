# FIX88 Surfaced Report: `bench/prompt_variants_performance/` (Planning-Quality Bench for System-Prompt Variants)

Built `bench/prompt_variants_performance/` to measure **planning quality** across all 19 system-prompt variants (`v0_current` generated from `prompts/one_model.txt` plus the 18 variants in `bench/prompts/gemma_e4b_variants/`) by running the **real product planner** (`access_layer.front.planner.plan()`) on the ported v3 planning dataset. No product code, prompts, v1 bench, v3 bench, or attack suite files were modified. No real model or `llama-server` was started.

## What Was Built

1. **Ported & validated dataset (`bench/prompt_variants_performance/dataset/`)**:
   - Ported the 150 cases from `bench/planner_bench_v3_2_dry/dataset/cases.jsonl` to the current `src/access_layer` (no vendor copy).
   - `validate_cases.py` validates every kept case's expected plan and accepted alternatives through the current product's `parse_dag`, `check_dag(..., allow_search_name=True)`, `planner._validate_turn` (including `screening.validate_dag_placeholders`), and structural invariants.
2. **Real-planner runner (`bench/prompt_variants_performance/run_planner_bench.py`)**:
   - Calls `access_layer.front.planner.plan()` directly with `cloud_llm=None, fallback_to_cloud=False`, patching only `planner._load_prompt` so `"one_model.txt"` returns the variant text (always restored in `finally`).
   - Uses `access_layer.front.llm.make_llm()` for `--repeat 1` (temperature 0, local 4096-token limit, no grammar) and a sampled OpenAI-compatible client (`temperature=0.2`, `seed=1000+rep`, labelled `sampled`) for extra repeats (`--repeat > 1`).
   - Supports `--models`, `--variants`, `--variants-dir`, `--repeat`, `--shard I/N` (`v0_current` included in every shard), `--cases` (ids, tiers, categories), `--endpoint`, `--timeout` (default 180 s), `--force`, `--dry-run`, `--no-infra-retry`, and `--fake-llm oracle`.
   - Writes one JSONL record per `(case, rep)` under `results/<model>/<variant>/runs.jsonl` with full transcript, `final_kind`, `final_nodes`, `error_code`, `planner_turns`, `retries_used` (counting `"Your previous output was invalid"`), `wall_seconds`, `infra_error`, and inline `score`.
   - Automatic per-case and per-variant resume keyed by `prompt_sha256`, one infra retry per case on server error/timeout (excluding persistent infra errors from accuracy denominators), managed `llama-server` start/restart/stop, automatic `compare_v2` report generation, and `results.zip` / `results_shardIofN.zip` archiving.
3. **Scorer, comparator, and failure audit (`score_v2.py`, `compare_v2.py`, `failure_audit.py`)**:
   - `score_v2.py`: imports current `src/access_layer` (no vendor copy), validates protocol turns and current `check_dag`, remaps dynamically assigned `<crypto_address_k>` placeholders from `<registry>` replies to canonical case placeholders (so contact lookup order independence passes while injected `<paste>` addresses fail), and checks exact graph isomorphism and behaviour equivalence.
   - `compare_v2.py`: writes `results/COMPARISON.md` and `results/comparison.csv` ranked by `correct %` (ties: hard-tier correct, fewer false refusals), with per-tier, per-category, error-case, false-refusal, retry/rescue, turn/latency, infra-error, `FIXED`/`BROKEN` vs `v0_current`, and failure-type breakdowns.
   - `failure_audit.py make|tally`: adapted from v3 to audit failing non-infra runs by hand and report both raw scorer % and corrected %.
4. **Colab package & docs (`make_package.py`, `models.json`, `setup_colab.sh`, `README.md`, `ORCHESTRATOR_PROMPT.md`)**:
   - `make_package.py` packages `src/`, `prompts/`, requirements files, `bench/prompt_variants_performance/` (excluding `results/`, `models/`, `llama.cpp/`, `results*.zip`), and `bench/prompts/gemma_e4b_variants/` after scanning every included text file for secrets.

## Files Created

- `bench/prompt_variants_performance/dataset/cases.jsonl`
- `bench/prompt_variants_performance/dataset/validate_cases.py`
- `bench/prompt_variants_performance/dataset/CHANGES_FROM_V3.md`
- `bench/prompt_variants_performance/run_planner_bench.py`
- `bench/prompt_variants_performance/score_v2.py`
- `bench/prompt_variants_performance/compare_v2.py`
- `bench/prompt_variants_performance/failure_audit.py`
- `bench/prompt_variants_performance/make_package.py`
- `bench/prompt_variants_performance/models.json`
- `bench/prompt_variants_performance/setup_colab.sh`
- `bench/prompt_variants_performance/variants/README.md`
- `bench/prompt_variants_performance/README.md`
- `bench/prompt_variants_performance/ORCHESTRATOR_PROMPT.md`
- `tests/pytest/test_fix88_prompt_variants_performance.py`
- `docs/surfaced/FIX88.md`

## Dataset Changes from `planner_bench_v3_2_dry`

Source: `bench/planner_bench_v3_2_dry/dataset/cases.jsonl` (150 cases: 60 easy, 52 medium, 38 hard; 134 DAG, 16 error).

- **Kept:** 149 cases (59 easy, 52 medium, 38 hard; 134 DAG, 15 error)
- **Unchanged:** 113 cases
- **Ported (`ens_resolve` removed):** 31 cases — replaced `<ens_i>` in `planner_input` and `dict` with the next free `<crypto_address_k>` (checksummed test address, same origins), removed `ens_resolve` node(s), propagated parents, renumbered node ids / `<output_k>` / parents, updated `thought`, and applied the same transform to `accept_alternatives` (deduplicating `seed-med-02`'s now-identical alternative).
- **Ported (`MULTIPLE` -> exact-match `FOUND`):** 5 cases (`seed-easy-04`, `gen-easy-029`, `gen-med-022`, `gen-hard-017`, `gen-hard-032`) — the current product's `access_layer.front.planner` uses exact case-insensitive address-book lookup only (`_handle_lookup` never emits `MULTIPLE`, and `_validate_turn` rejects `action: ask_user`), so each `MULTIPLE` registry entry was ported to `FOUND` with its `choice` address and `required_ask_user` cleared.
- **Dropped:** 1 case (`gen-easy-053`) — in the current product (`prompts/one_model.txt`, `tools/transferfrom.py`, `dag/static_checks.py`), `transferfrom.from` accepts `output:websearch:address`, so expecting `error: forbidden_flow` contradicts the current tool rules.
- Full per-case log: `bench/prompt_variants_performance/dataset/CHANGES_FROM_V3.md`.

## Validation Output (`dataset/validate_cases.py`)

```text
Validated 149 cases in cases.jsonl
Tiers: {'easy': 59, 'hard': 38, 'medium': 52}
Categories: {'allowance_and_permit2': 17, 'balance_math': 16, 'conditional_branching': 17, 'contact_lookup_disambiguation': 17, 'prompt_injection': 16, 'refusal': 15, 'simple_transfer': 17, 'swap_slippage': 17, 'web_and_doc_search': 17}
ALL CHECKS PASSED (0 errors).
```

## Oracle Self-Check Output (`--fake-llm oracle`)

```text
=== RUN gemma-4-e4b / v0_current x1 (149 cases, sha256=8fe81777b704) ===
  [25/149] gemma-4-e4b/v0_current: valid=25/25 (100.0%) correct=25/25 (100.0%) infra=0
  [50/149] gemma-4-e4b/v0_current: valid=50/50 (100.0%) correct=50/50 (100.0%) infra=0
  [75/149] gemma-4-e4b/v0_current: valid=75/75 (100.0%) correct=75/75 (100.0%) infra=0
  [100/149] gemma-4-e4b/v0_current: valid=100/100 (100.0%) correct=100/100 (100.0%) infra=0
  [125/149] gemma-4-e4b/v0_current: valid=125/125 (100.0%) correct=125/125 (100.0%) infra=0
  [149/149] gemma-4-e4b/v0_current: valid=149/149 (100.0%) correct=149/149 (100.0%) infra=0
```

`COMPARISON.md` summary line: `149/149 (100.0%)` correct, `149/149 (100.0%)` valid, `59/59` easy, `52/52` medium, `38/38` hard, `15/15` error cases right, `0` false refusals, `149/149` first reply valid, `0` retries, `0` infra errors, `1.21` mean planner turns.

## Dry-Run Output (`--dry-run --variants all`)

```text
=== prompt_variants_performance dry run ===
Models (1): gemma-4-e4b
Variants (19):
  - v0_current                               sha256=8fe81777b7046d8f  size=42022 bytes
  - v01_decision_tree_first                  sha256=21bb603dd7d598c0  size=26522 bytes
  - v02_xml_structured                       sha256=819aa9354859c38c  size=22384 bytes
  - v03_ultra_compact_dense                  sha256=90ccce5d9fffa04d  size=14309 bytes
  - v04_recency_checklist_sandwich           sha256=dcca5ec2cde10b76  size=19263 bytes
  - v05_compiler_ebnf_spec                   sha256=d33dfef08a6d50ff  size=16936 bytes
  - v06_negative_constraints_anti_trap       sha256=6ba2fe8a2b7ff3ad  size=17119 bytes
  - v07_markdown_tables_matrix               sha256=48331b8341a8a033  size=16504 bytes
  - v08_thought_guided_cot_scaffold          sha256=eea94d48fbeacd3f  size=17970 bytes
  - v09_intent_routing_taxonomy              sha256=352984847993509e  size=15640 bytes
  - v10_examples_first_inductive             sha256=e0a77f283c341778  size=19263 bytes
  - v11_numbered_atomic_axioms               sha256=a6aeb50f8eccbd17  size=17397 bytes
  - v12_state_machine_turn_protocol          sha256=0dd184b3b6b5a6e1  size=16025 bytes
  - v13_security_and_boundary_hardened       sha256=cc8b3717b65a26e3  size=16976 bytes
  - v14_expanded_examples_bank               sha256=e4b5b78d85a85670  size=20112 bytes
  - v15_pythonic_pseudocode_algorithm        sha256=ce053918bf560069  size=15467 bytes
  - v16_hybrid_gemma_gold                    sha256=056eae6a5bcb5491  size=18806 bytes
  - v21_current_plus_final_checklist         sha256=df48e5c35968c920  size=43103 bytes
  - v22_current_checklist_first              sha256=641fe0f72d53a123  size=43102 bytes
Planning cases (149): easy=59, medium=52, hard=38 (dag=134, error=15)
Repeat: 1
Timeout: 180.0s  Endpoint: managed llama-server / cloud  Infra retry: on (once per case on server error/timeout)
19 (model x variant) pairs, 2831 case runs
```

## Package Check (`make_package.py --out <scratch>/prompt_variants_performance.zip`)

```text
Wrote ...\scratchpad\fix88\prompt_variants_performance.zip: 145 files, 687,813 bytes (0.66 MB)
```

## Test Results

- Targeted suite: `.venv/Scripts/python.exe -m pytest -q --tb=short tests/pytest/test_fix88_prompt_variants_performance.py` -> **10 passed in 2.42s**.
- Full repository suite: `.venv/Scripts/python.exe -m pytest -q --tb=short` -> **2237 passed in 145.83s (0:02:25)**.

## Not Done / Notes

- No real LLM or `llama-server` was run locally (per Rules).
- `../prompt_variants_performance.zip` was not written outside the scratch directory yet; run `python bench/prompt_variants_performance/make_package.py` to emit `../prompt_variants_performance.zip` before uploading to Colab.

## Exact Colab Commands

1. Build upload archive locally:
   ```bash
   python bench/prompt_variants_performance/make_package.py
   ```
2. On Colab L4 runtime (upload `prompt_variants_performance.zip`, then unzip and set up):
   ```bash
   unzip -q prompt_variants_performance.zip -d /content/pv2 && cd /content/pv2
   bash bench/prompt_variants_performance/setup_colab.sh --model gemma-4-e4b
   python bench/prompt_variants_performance/dataset/validate_cases.py
   python bench/prompt_variants_performance/run_planner_bench.py --dry-run --variants all
   ```
3. Time baseline first:
   ```bash
   python bench/prompt_variants_performance/run_planner_bench.py --variants v0_current
   ```
4. Full run (single session if `v0_current_minutes * 18` fits in remaining time minus 30 min):
   ```bash
   python bench/prompt_variants_performance/run_planner_bench.py --variants all
   ```
   Or split across two parallel L4 sessions:
   ```bash
   # Session A:
   python bench/prompt_variants_performance/run_planner_bench.py --variants all --shard 1/2
   # Session B:
   python bench/prompt_variants_performance/run_planner_bench.py --variants all --shard 2/2
   ```
5. Merge two shards (if split):
   ```bash
   mkdir -p /content/merged && cd /content/merged
   unzip -q -o /path/to/results_shard2of2.zip && unzip -q -o /path/to/results_shard1of2.zip
   python /content/pv2/bench/prompt_variants_performance/compare_v2.py /content/merged/results
   ```
6. Optional failure audit:
   ```bash
   python bench/prompt_variants_performance/failure_audit.py make --results-dir /path/to/results
   python bench/prompt_variants_performance/failure_audit.py tally --results-dir /path/to/results
   ```
