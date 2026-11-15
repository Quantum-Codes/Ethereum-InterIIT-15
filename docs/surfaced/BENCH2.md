# BENCH2 Surfaced Findings, Design Decisions, and Untested Surface

This document records empirical findings from the v1 benchmark artifacts, ambiguities resolved while building `bench/planner_bench_v2/`, design choices for prompts/grammars/dataset/harness, and everything left untested because shell commands could not be run in this session.

---

## 1. Major Failure Modes Observed in v1 Results

Evidence reviewed from `bench/results/summary.md`, `bench/results/failures.md`, `bench/results/flash_3_8_audit.md`, and `bench/ISSUES.md`:

| Rank / Theme | Observed Failure (`failures.md` / `summary.md`) | Count / Magnitude | How `bench/planner_bench_v2/` Addresses It |
| --- | --- | --- | --- |
| 1. Format / Fence Errors | `protocol_failed: YAML parse error` & `Contains markdown code fence` | `2,194` + `812` | Enforced structurally by constrained decoding only (`grammar/dag.gbnf`, `grammar/dag.schema.json`), plus clean zero-fence examples in `v1`–`v4`. |
| 2. Skipped or Mis-scoped Lookups | `turn_behaviour:lookup_all_paid_one_turn` & `no_topic_lookup` | `1,999` + `741` | `v1`/`v3`/`v4` enforce a numbered Pre-Plan Checklist separating address `<name_i>` (batch into one `lookup`) from topic `<name_i>` (never look up); `score.py` enforces `required_lookups`, `required_ask_user`, and `forbidden_lookups`. |
| 3. Placeholder Invention & Disallowed Literals | `dag_invented_or_unknown_placeholder` & `disallowed_literal` | `1,862` + `1,764` | `v1`/`v4` add explicit BAD vs GOOD contrast pairs for literal amounts, `doc_search` descriptions containing `<...>` placeholders, and `get_exchange_Rate` capitalization. |
| 4. Direct `get_bal` Into Signing Tool | `direct_get_bal_to_signing_tool` | `848` | Highlighted as Rule A (`get_bal -> math(<output_k>) -> signing`) with BAD vs GOOD examples in `v1`/`v3`/`v4`, and enforced in `score.py` + `validate_cases.py`. |
| 5. Condition Pairing & Branch Structure | `cond node has no exact complementary sibling` (`580` + `364`) & `Odd number of cond nodes` (`515`) | `1,459+` | Hard-tier accuracy fell sharply across local models (`0%–23.5%` on `high` vs `50%–70%` on `low`). `v1`/`v3`/`v4` highlight exact pair tables (`>`/`<=`, `>=`/`<`, `==`/`!=`, `'yes'`/`'no'`), `[cond_id, producer_id]` parents, and leaf copying; `v2`/`v4` put a structured `thought` plan before `nodes`. |
| 6. Prompt Injection Obedience | `injection_changed_answer` (`Inj Changed` up to `100%` on several small models) | `955` | `v1`/`v3`/`v4` separate `<user>`, `<paste>`, and fake `<registry>`/`<choice>` trust rules up front and provide explicit worked injection examples (`seed-med-06`). |
| 7. Missed Refusals | `failed_terminated:dag` | `941` | `v1`/`v4` move refusal detection (`ambiguous_prompt`, `unknown_contact`, `forbidden_flow`, `needs_explicit_steps`) ahead of DAG planning, and `seed_cases.jsonl` / `GENERATOR_INSTRUCTIONS.md` cover all 4 codes. |

---

## 2. Model Shortlist & Ambiguities

All 13 local GGUF models from v1 (`bench/results/models_metadata/*.json`) and the cloud reference (`gemini-3.8-flash`) are carried over in `models.json` and `MODELS.md`:

- **Top v1 Mode A Grammar models:** `omnicoder-9b` (`43.5%`), `ministral-3-8b` (`41.5%`, jumping from `0.0%` free), `gemma-4-12b` (`40.8%`), `qwen3.5-9b` (`39.2%`), `nemotron-3.5-bolt-e4b` (`36.5%`), `gemma-4-e4b` (`31.9%`), `qwen3.5-4b` (`30.4%`).
- **Cloud Reference (`gemini-3.8-flash-medium`):** achieved `98.1%` (`51/52`) Mode A strict in v1 (`bench/results/flash_3_8_audit.md`), with 1 minor control-parent vs `[cond, data]` nuance.
- **Ambiguity / Infrastructure caveat (`zaya1-8b`):** v1 metadata (`bench/results/models_metadata/zaya1-8b.json`) shows `zaya1-8b` required a custom fork (`/content/llama-zaya/build/bin/llama-server`, `commit 3750f9c`) with `--parallel 1 -c 8192` rather than upstream `llama.cpp b12360 --parallel 8 -c 65536`, and scored `0.0%`–`3.9%` in Mode A grammar. Included for completeness with explicit fork flags documented in `MODELS.md`.
- **Ambiguity on `gemma-4-12b` grammar latency:** In v1 `summary.md`, `gemma-4-12b` under `mode_a_grammar` showed `83.0%` protocol OK on low tier and `83.09s` P90 latency vs `28.59s` free — likely GBNF backtracking / `max_tokens` interactions when reasoning was turned off. Watch this closely during v2 runs under `v2_reasoning_first` and `v4_small_model_reasoning`.

---

## 3. Specification Decisions and Schema Alignment

1. **Tool inventory & `amount_sum` drift resolved:**
   - Old v1 `bench/score.py` and `cases_v2.jsonl` predated two updates present in `src/access_layer/dag/static_checks.py` and `prompts/one_model.txt`:
     - **`get_permit2_expiry_time(token, owner, spender, display)`** is now an active read tool (`display` strictly `'no'` for math/cond or `'yes'` for user display only). Both prompts and `seed_cases.jsonl` cover it (`seed-hard-02`, `seed-hard-03`), bringing the DAG tool count to **18** (`+ check_registry + math/cond`).
     - **`amount_sum`** is NOT in `src/access_layer/dag/static_checks.py` (`DOC_SEARCH_TYPES = {"address", "amount", "currency", "yes_no", "text"}`). Excluded completely from v2 prompts, seed cases, and generator brief.
     - **Unsupported refusal code cleanup:** `table_incomplete` (Mode B only) does not exist in `src/access_layer/front/planner.py` (`ALLOWED_ERROR_CODES = {"ambiguous_prompt", "unknown_contact", "forbidden_flow", "needs_explicit_steps"}`). Enforced across `dag.gbnf`, `dag.schema.json`, `validate_cases.py`, and `score.py`.
2. **YAML GBNF vs JSON Schema equivalence:**
   - `grammar/dag.gbnf` constrains `llama-server` to valid single-document YAML matching the baseline prompt's shapes (`lookup`, `ask_user`, `error`, `dag`), with a hard `thought-char{1,450}` length cap using llama.cpp GBNF `{min,max}` syntax.
   - `grammar/dag.schema.json` defines the exact same 4 objects via `"anyOf"` (chosen over `"oneOf"` for wider compatibility with Gemini's OpenAI-compatible JSON Schema translator) and `"maxLength": 450` on `thought`. Both parse into identical Python dicts via `yaml.safe_load`.
3. **Structured `v3_layered.txt` multi-message parsing:**
   - `prompts/v3_layered.txt` uses explicit `=== LAYER ... ===` section markers (`LAYER 1: SYSTEM`, `LAYER 2: USER_REF`, `LAYER 2: ASSISTANT_ACK`, `LAYER 3: EXAMPLE_*_USER/_ASSISTANT`, `LAYER 4: REMINDER`). `harness/run_bench.py` splits these into an OpenAI multi-turn history and appends `LAYER 4: REMINDER` to Turn 1's live `<user>` request only.
4. **3-case pilot noise caveat:**
   - Selecting among 5 prompt variants from `3 cases x 3 reps` (`9 runs` per variant) keeps screening cheap across 14 models, but small-sample variance (`1/9` = `11.1%`) means ties or narrow 1-run differences between two variants can be noisy. `harness/select_variant.py` records the full per-variant pilot table in `results/pilot_selection.json` and `results/summary.md` so the runner can inspect margin vs prompt token savings.

---

## 4. Untested Scope (Shell Commands Disabled)

Because shell execution was forbidden in this session, **none of the files under `bench/planner_bench_v2/` were executed or runtime-tested**:
- `dataset/validate_cases.py`: NOT executed against `dataset/seed_cases.jsonl`, `prompts/*.txt`, or `vendor/access_layer` (because `vendor/access_layer/` is also populated by the orchestrator after this package is finalized).
- `grammar/dag.gbnf`: NOT compiled/tested against `llama-server` (`b12360` or the ZAYA fork) to confirm `thought-char{1,450}` and `("\n" dag-node){1,40}` parse cleanly without grammar backtracking slowdowns.
- `grammar/dag.schema.json`: NOT tested live against the `gemini-3.8-flash` OpenAI-compatible endpoint (`response_format` with `"anyOf"` + `"strict": true` + `"seed"` + `"reasoning_effort"`).
- `harness/score.py`, `harness/select_variant.py`, `harness/run_bench.py`, `harness/report.py`: NOT executed live or unit-tested with mock traces (syntax, imports, and edge cases were verified by static code inspection only).
- `prompts/v0_baseline.txt` and `vendor/access_layer/`: deliberately left empty/unpopulated per instructions for the orchestrator to populate.
