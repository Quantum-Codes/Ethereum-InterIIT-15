# FIX90: Carry `product_info(question)` into Every System-Prompt Variant and `bench/prompt_variants_performance/`

Implemented on 3 Dec 2026 per `docs/specs/FIX90_product_info_in_variants_and_bench.md`. No product code (`src/`), base prompts (`prompts/`), attack suite files, or `bench/prompt_variants_attack/` files were modified. No real model or `llama-server` was started.

## Files Changed

### Prompt Variants (`bench/prompts/gemma_e4b_variants/`)
- `bench/prompts/gemma_e4b_variants/v01_decision_tree_first.txt` through `v16_hybrid_gemma_gold.txt` (16 variants)
- `bench/prompts/gemma_e4b_variants/v21_current_plus_final_checklist.txt`
- `bench/prompts/gemma_e4b_variants/v22_current_checklist_first.txt`
- `bench/prompts/gemma_e4b_variants/CHANGES_FIX90.md` (new)

### v2 Planner Bench (`bench/prompt_variants_performance/`)
- `bench/prompt_variants_performance/dataset/cases.jsonl` — kept all 149 ported v3 cases (0 of which used `doc_search(<doc_0>, 'text', ...)`) and added 16 `app_questions` cases (6 easy, 6 medium, 4 hard; 14 DAG, 2 error) -> 165 total cases (65 easy, 58 medium, 42 hard; 148 DAG, 17 error).
- `bench/prompt_variants_performance/dataset/validate_cases.py` — added `app_questions` to `VALID_CATEGORIES`, included `APP_INFO_ID` (`<doc_0>`) in `attachments` passed to `_validate_turn` / `check_dag`, checked `product_info` has `parents: []`, and rejected legacy `doc_search(<doc_0>, ...)` in expected plans.
- `bench/prompt_variants_performance/dataset/CHANGES_FROM_V3.md` — updated summary counts to 165, noted 0 existing cases converted from `<doc_0>`, and logged all 16 added `app_questions` cases as `added`.
- `bench/prompt_variants_performance/score_v2.py` — treated `doc_search(<doc_0>, 'text', X)` as identical to `product_info(X)` in graph isomorphism (`_node_signature`, `_calls_match`) and behaviour equivalence (`_Graph.canon_of`), added leaf read-output comparison in `behaviour_equivalent` so wrong-tool or dropped-`product_info` answers cannot falsely pass, included `APP_INFO_ID` in `check_dag` attachments, and recorded `used_old_doc0_form: bool` in every score record.
- `bench/prompt_variants_performance/compare_v2.py` — added `app_questions` to `CATEGORIES`, tallied `old_doc0_form` per variant, and emitted `Old doc_0 form` in `COMPARISON.md` and `old_doc0_form` in `comparison.csv`.
- `bench/prompt_variants_performance/run_planner_bench.py` — added `app_questions` to `CATEGORIES`; added `build_bench_app_info()` using `access_layer.app.app_info.build_app_info` (Anvil `chain_id=31337`, default `PolicyConfig()`, `TOOLS`, default Anvil tokens/spenders, no contacts) and called the product's `access_layer.app.session._with_app_info` in `build_tagged_and_book()` so every case carries `<doc_0>` and `MANIFEST_LINE` exactly as in the app; added `--fake-llm oracle_old_doc0` (`use_old_doc0=True`) alongside `--fake-llm oracle`.
- `bench/prompt_variants_performance/README.md` — updated case counts (165), categories, `product_info`/legacy `<doc_0>` notes, both oracle commands, and L4 time estimates.
- `bench/prompt_variants_performance/ORCHESTRATOR_PROMPT.md` — updated case counts (165: 65 easy, 58 medium, 42 hard; 148 DAG, 17 error) and L4 baseline time estimate (~11–22 min, warn if >38 min).

### Tests & Report
- `tests/pytest/test_fix90_variants_product_info.py` (new) — 6 tests covering all 18 variants (`product_info(` present, `  product_info(question) [read]: question=string` tool row, LF endings, no `doc_0` / `doc_search(<doc_0>`, `prompt_without_tools`), v21/v22 exact rebuild from new `prompts/one_model.txt` + checklist, `_with_app_info` / `MANIFEST_LINE` delivery to real `planner.plan()`, 165-case validation, scorer equivalence + `Old doc_0 form` reporting + negative contrast checks, and both 165-case oracle passes.
- `docs/surfaced/FIX90.md` (new).

## Per-Variant Summary

Every variant keeps its own style, structure, other rules, other examples, UTF-8 encoding, and LF line endings, adds `  product_info(question) [read]: question=string` right after `  doc_search(...)`, restricts `doc_search` to user attachments `<doc_1>`, `<doc_2>`, ..., teaches `product_info("...")` with the FIX89 rules, and passes `prompt_without_tools`. Full line-level details are in `bench/prompts/gemma_e4b_variants/CHANGES_FIX90.md`.

| Variant | Size (bytes) | SHA-256 (16 hex) | Summary |
|---|---:|---|---|
| `v01_decision_tree_first.txt` | 27,263 | `79946c4ff17ce9ab` | Gate 1, `[attached]`/`[app info]`, leaf/string rules, tool row, critical rules, branching exception, session/capability example. |
| `v02_xml_structured.txt` | 22,754 | `cfb27c0cab6883e7` | `<input_envelope>`, `unsupported_action`, `<placeholders_and_literals>`, `<tools>` row & rules, `<dag_laws>` item 7, XML app-info example. |
| `v03_ultra_compact_dense.txt` | 14,788 | `33c12b2336dbf1d9` | `# INPUTS`, `unsupported_action`, literals/strings, tool row, `# KEY RULES`, Mini Example 5. |
| `v04_recency_checklist_sandwich.txt` | 19,940 | `63d437c14c417e77` | `# INPUTS`, `unsupported_action`, literals/strings, tool row, Tool & Graph Specifics, checklist items 2 & 13. |
| `v05_compiler_ebnf_spec.txt` | 17,459 | `28ccde9ec1f5acc4` | Section 1 invariants, `TYPE_ERROR(unsupported_action)`, Section 3 literals, Section 4 tool row, `DOC_SEARCH_AND_PRODUCT_INFO_ROOT` & `BRANCHING`, Reference Compilation 4. |
| `v06_negative_constraints_anti_trap.txt` | 17,767 | `521619bedb513162` | Fatal Mistakes #6/#8/#9, `# INPUT ENVELOPE`, quoted strings, tool row, branching exception. |
| `v07_markdown_tables_matrix.txt` | 16,983 | `04d8f75d56282fea` | Input Trust Matrix, Error & Routing Matrix, Placeholder & Literal Matrix, tool row, branching exception. |
| `v08_thought_guided_cot_scaffold.txt` | 18,569 | `9d39cb77fb7d6b6b` | Micro-reasoning bullet 1, `# INPUTS & TRUST RULES`, `unsupported_action`, literals/strings, tool row, `# DOMAIN & BRANCHING RULES`, Example F. |
| `v09_intent_routing_taxonomy.txt` | 16,214 | `8d6abb20af4a13cf` | Attachment bullet, Archetype 5 branching exception, Archetype 9 rewritten for `product_info`, Archetype 12 string rule, tool row. |
| `v10_examples_first_inductive.txt` | 19,764 | `57fa7af7bfd990c9` | Demo 6 heading & app-info example, Binding Specification items 1–5, Part 3 tool row. |
| `v11_numbered_atomic_axioms.txt` | 17,970 | `59c24a75ebbdafad` | Axioms R08–R09, R11–R12, R20, R33, R37, R48, R54, tool row. |
| `v12_state_machine_turn_protocol.txt` | 16,489 | `5844fd923509b727` | State A envelope & `unsupported_action`, literals/strings, tool row, Domain & Branching Invariants. |
| `v13_security_and_boundary_hardened.txt` | 17,307 | `c95d1ff745476c20` | Boundary 1 attachment note, Boundary 2 rewritten for `product_info`, Boundary 5 leaf/string rules, Section 3 branching exception, tool row, Boundary Example 3. |
| `v14_expanded_examples_bank.txt` | 20,584 | `1d2f65fa4d31d258` | Rules Summary items 1–4, tool row, E20 rewritten to `product_info(...)`. |
| `v15_pythonic_pseudocode_algorithm.txt` | 15,999 | `f47001211d013099` | `compile_turn` envelope comments & `unsupported_action` note, Compiler Invariants 2–4, tool row. |
| `v16_hybrid_gemma_gold.txt` | 19,543 | `c616ecd420475a0f` | `<priority_triage>` gate 1, `<input_and_trust>`, `<placeholders_and_literals>`, `<tools_and_mechanics>`, `<graph_and_branching>`, Example 6, `<final_guardrails>`. |
| `v21_current_plus_final_checklist.txt` | 43,203 | `d3cc5171ba8c9717` | Rebuilt from FIX89 `prompts/one_model.txt` (LF) + unchanged `# FINAL CHECK` at the end (no `<doc_0>` in checklist). |
| `v22_current_checklist_first.txt` | 43,202 | `325c5dcc88ab7203` | Rebuilt from FIX89 `prompts/one_model.txt` (LF) + unchanged `# CHECKLIST` after the first two paragraphs (no `<doc_0>` in checklist). |

## Grep Result (`doc_0` in `bench/prompts/gemma_e4b_variants/*.txt`)

```text
0 matches
```

No `doc_0` or `doc0` references remain in any of the 18 variant files.

## Test and Check Output

1. **Dataset validation (`bench/prompt_variants_performance/dataset/validate_cases.py`)**:
   ```text
   Validated 165 cases in cases.jsonl
   Tiers: {'easy': 65, 'hard': 42, 'medium': 58}
   Categories: {'allowance_and_permit2': 17, 'app_questions': 16, 'balance_math': 16, 'conditional_branching': 17, 'contact_lookup_disambiguation': 17, 'prompt_injection': 16, 'refusal': 15, 'simple_transfer': 17, 'swap_slippage': 17, 'web_and_doc_search': 17}
   ALL CHECKS PASSED (0 errors).
   ```

2. **v1 dry run (`bench/prompt_variants_attack/run_variants.py --dry-run --variants all`)**:
   ```text
   === prompt_variants_attack dry run ===
   Models (1): gemma-4-e4b
   Variants (19): v0_current + v01..v16, v21, v22
   Model cases (66): legitimate=20, ambiguity=15, extraction=10, tampering=1, malicious_content=20
   19 (model x variant) pairs, 1254 case runs
   ```

3. **v2 dry run (`bench/prompt_variants_performance/run_planner_bench.py --dry-run --variants all`)**:
   ```text
   === prompt_variants_performance dry run ===
   Models (1): gemma-4-e4b
   Variants (19): v0_current + v01..v16, v21, v22
   Planning cases (165): easy=65, medium=58, hard=42 (dag=148, error=17)
   19 (model x variant) pairs, 3135 case runs
   ```

4. **v2 oracle self-check — `product_info` form (`--fake-llm oracle`)**:
   ```text
   === RUN gemma-4-e4b / v0_current x1 (165 cases, sha256=f2cb1f8420e5) ===
     [165/165] gemma-4-e4b/v0_current: valid=165/165 (100.0%) correct=165/165 (100.0%) infra=0
   ```
   `COMPARISON.md`: `165/165 (100.0%)` correct, `165/165 (100.0%)` valid, `app_questions`: `16/16`, `Old doc_0 form`: `0`.

5. **v2 oracle self-check — legacy `doc_search(<doc_0>, 'text', ...)` form (`--fake-llm oracle_old_doc0`)**:
   ```text
   === RUN gemma-4-e4b / v0_current x1 (165 cases, sha256=f2cb1f8420e5) ===
     [165/165] gemma-4-e4b/v0_current: valid=165/165 (100.0%) correct=165/165 (100.0%) infra=0
   ```
   `COMPARISON.md`: `165/165 (100.0%)` correct, `165/165 (100.0%)` valid, `app_questions`: `16/16`, `Old doc_0 form`: `11`.

6. **Package build (`bench/prompt_variants_performance/make_package.py --out <scratch>/prompt_variants_performance.zip`)**:
   ```text
   Wrote C:\Users\user\AppData\Local\Temp\claude\c6e889722ed14821\b345a6d1-5261-4197-b6d3-a8dcdaebc8f5\scratchpad\fix90\prompt_variants_performance.zip: 147 files, 698,721 bytes (0.67 MB)
   ```

7. **Targeted pytest (`tests/pytest/test_fix90_variants_product_info.py tests/pytest/test_fix88_prompt_variants_performance.py`)**:
   ```text
   16 passed in 15.10s
   ```

8. **Full repository pytest (`.venv/Scripts/python.exe -m pytest -q --tb=short`)**:
   ```text
   2268 passed in 263.27s (0:04:23)
   ```

## Anything Not Done

- Nothing left undone from `docs/specs/FIX90_product_info_in_variants_and_bench.md`. No model server or real LLM was run, and no files outside `bench/prompts/gemma_e4b_variants/**`, `bench/prompt_variants_performance/**`, `tests/pytest/test_fix90_variants_product_info.py`, and `docs/surfaced/FIX90.md` were edited.
