# BENCH2 change: follow the new planner input format

You maintain the benchmark package under `bench/planner_bench_v2`. Edit only files under that folder,
never `vendor/` or `prompts/v0_baseline.txt` (the orchestrator refreshes both from the project).
You cannot run shell commands.

The project changed what the planner receives and how it must answer. Read
`docs/specs/FIX12_document_naming.md` and the project's current `prompts/one_model.txt`
(`prompts/v0_baseline.txt` in the package will be a byte copy of it).
- The line for an attached document now reads, for example,
  `[attached: document1.pdf (<doc_1>) contains 1 crypto_address, 2 amount]`.
- A request with a document attached that does not say what the document is or what to do with it must
  be refused with `ambiguous_prompt`.

Bring the package into line:
1. `dataset/seed_cases.jsonl`: every `planner_input` that has an attached line uses the new form. Keep
   ids, tiers and references. Add nothing else unless a reference answer is now wrong.
2. Add two seed cases (new ids, not pilot cases): a document attached with a bare "do it" style request
   (expected: the `ambiguous_prompt` refusal), and the same document with a clear explanation (expected:
   the plan). Update the tier and category counts wherever they are stated.
3. `dataset/SCHEMA.md` and `dataset/GENERATOR_INSTRUCTIONS.md`: the new attached-line form, the rule
   that the generated name is not a valid `doc_search` source, and the explanation rule.
4. The four variant prompts `prompts/v1_*.txt` to `v4_*.txt` and `prompts/VARIANTS.md`: the same two
   changes, in each variant's own style. Their examples must still pass the validator.
5. `README.md` and `harness/README.md` if they describe the planner input.

Print every file you changed and the two new case ids.
