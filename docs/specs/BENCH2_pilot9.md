# BENCH2 change: the pilot uses 9 cases per model

You maintain the benchmark package under `bench/planner_bench_v2` (built from
`docs/specs/BENCH2_planner_package.md`). Edit only files under `bench/planner_bench_v2`, never `vendor/`
or `prompts/v0_baseline.txt`. You cannot run shell commands.

Team decision (15 Nov): the pilot phase uses 9 cases per model, not 3.
- Three easy, three medium, three hard, with fixed ids chosen from `dataset/seed_cases.jsonl` so that
  together they cover as many different categories as possible. Include at least one refusal case, one
  case with a `<paste>` block and one `doc_search` case if the seed set has them.
- Repetitions per case stay at 3. So: 9 cases x 3 repetitions = 27 plans per variant per model, and
  5 variants = 135 pilot calls per model.
- Change every place that encodes or describes the pilot: the pilot id list in the harness
  (`run_bench.py`, `select_variant.py` or wherever it lives), `README.md`, `harness/README.md`,
  `dataset/GENERATOR_INSTRUCTIONS.md` (the generator must leave all 9 pilot ids untouched),
  `dataset/SCHEMA.md` and `prompts/VARIANTS.md` if they mention the pilot, and the honest-limits
  paragraph (9 cases is steadier than 3 but still a small sample; give the arithmetic above).
- The selection rule is unchanged and must still read: highest correct-plan rate, ties broken by
  valid-plan rate, then by fewer prompt tokens.

Print the 9 ids you chose with tier and category, and every file you changed.
