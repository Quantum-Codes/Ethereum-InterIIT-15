# Surfaced Items — BENCH3 (`remover_bench_v1`)

## 1. What Was Taken From the Teammate's Material vs. Left Out (and Why)

### Taken / Adapted
- **Syntactic/keyword pruning concept (`dataset_100.py` / earlier clause-pruner logic):** Cleanly reimplemented from scratch in `bench/remover_bench_v1/harness/rules_layer.py` (`S1`) as a small, dependency-free Python module covering conversational preambles, trailing personal/reason clauses, and document boilerplate headers/IBAN/disclaimers, while protecting transaction/safety keywords (`if`, `unless`, `only if`, `not`, `then`, `half`, `split`, token symbols, placeholders) and respecting attachments (`for <reason>` protected when an attachment exists without a concrete recipient/amount placeholder).
- **100-prompt legacy dataset (`dataset_100.py` -> `dataset/legacy_100.jsonl`):** Mechanically converted into the `remover_bench_v1` schema as a strictly secondary raw-text benchmark set (`--legacy`).
  - `should_remove` preserves the legacy `fluff` list verbatim.
  - `must_keep` holds the core spans from `target`, **excluding** the ungrounded `"pay"` words on IDs 83 and 85 (which were not present in `raw`) so every `must_keep` span is an exact substring of `input`.
  - Preambles omitted from `fluff` in the original dataset (`"i wanna"` in ID 1, `"can you"` in IDs 5/98, `"please"` in ID 8) are left neutral so models are neither forced to keep nor punished for deleting them. Known flawed legacy annotations (such as `"by Friday"` in ID 82 or `"yesterday"` in ID 74) are preserved for faithful legacy comparison and documented in `notes`.

### Left Out (and Why)
- **Presidio, spaCy, and heavy NLP packages:** Excluded per spec; in the real pipeline, placeholders (`<name_1>`, `<crypto_address_1>`, etc.) already run upstream, and Presidio was shown in `docs/review/PII_REMOVER_BENCH_REVIEW.md` to corrupt `.eth` names (`<PERSON>.eth`) and achieve 0% fluff removal.
- **Simulated "LLM" and "Hybrid" runners and formulaic latencies (`0.0194 ms` / `1800 + 0.45 * chars` ms):** Left out completely; `harness/verify_run.py` explicitly blocks any simulated or estimated rows.
- **Loose scoring (`exact_match` with <=2 extra fluff words, `entity_preserved` penalizing deletion of fluff numbers, and `"transfer <val> ETH to <to>"` canonicalized document outputs):** Replaced with exact `must_keep` preservation, Rule 1 (token-subsequence deletion-only), Rule 2 (protected tag/placeholder/attached-line survival), character-level `should_remove` recall, neutral over-deletion, and 95% Wilson confidence intervals.
- **Short (<0.5 page) synthetic docs from `benchmark_docs_results.json` (`367–1,684` chars, 55% repeated address):** Left out in favor of genuine multi-band documents (`half_page`, `2_pages`, `8_pages`, `30_pages` up to 130 KB) and one uniform paragraph-based chunking rule (`<= 3000` chars under `n_ctx = 4096`).

## 2. Parts of the Harness Not Tested Here (Requiring a Live `llama-server`)

Under BENCH3 constraints (no network, no model server, no package installs), live model inference paths in `bench/remover_bench_v1/harness/run_bench.py` could not be executed end-to-end:
- `_post_chat_completions` HTTP calls to `llama-server` (`/v1/chat/completions`) and `/props` version fallback in `detect_llama_version`.
- Actual `Qwen2.5-0.5B-Instruct-GGUF` (`S2`, `S3`, `S4`) and `Qwen2.5-1.5B-Instruct-GGUF` (`S5`) generations, GBNF grammar enforcement (`grammar/delete_segments.gbnf`) by `llama-server`, prompt variant pilot selection (`--pilot`) on `dataset/pilot_12.json`, and real server `timings` (`prompt_n`, `predicted_n`, `prompt_ms`, `predicted_ms`).
- Generating the 300-case `dataset/full_cases.jsonl` (reserved for the generator agent per `dataset/GENERATOR_INSTRUCTIONS.md`).

All offline components were exercised directly: `validate_cases.py`, `seed_doc_builder.py`, `score.py`, `guard.py`, `segmenter.py`, `verify_run.py` (using temporary synthetic raw traces), `selftest.py`, and `py_compile` across all `.py` modules.

## 3. Reasoning for the Physical Latency Floor (`MIN_MODEL_CALL_LATENCY_MS = 2.0 ms`)

In `bench/remover_bench_v1/harness/verify_run.py`, every model call (`S2`, `S3`, `S4`, `S5`) must have `wall_ms >= 2.0 ms` (and `wall_ms >= 0.5 * (prompt_ms + predicted_ms)`):
- Even on a fast desktop or server GPU via loopback HTTP (`127.0.0.1`), a single `/v1/chat/completions` round-trip incurs HTTP/TCP socket + JSON serialization/deserialization (~0.3–1.0 ms), prompt prefill of at least ~50–150 tokens (system prompt + input/segments), and at least 1 autoregressive forward pass reading ~350+ MB (`Qwen2.5-0.5B Q4_K_M`) or ~1.0+ GB (`1.5B Q4_K_M`) of weights from memory.
- By contrast, the earlier simulated rows ran in-memory regex/string stubs in `0.007–0.349 ms` (`mean 0.0194 ms`). A `2.0 ms` floor cleanly separates real `llama-server` inference calls from in-memory simulations without rejecting fast GPU executions of short requests.
