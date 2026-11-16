# BENCH4: planner benchmark v3, a targeted rerun package built from today's product

You build a self-contained folder, `bench/planner_bench_v3/`, that the orchestrator will zip and a
teammate will run on Colab GPUs. The teammate's agent sees ONLY the zip, so nothing inside may refer to
a file outside it. Read this whole file before you start.

## 0. Ground rules
- You may create and edit files ONLY under `bench/planner_bench_v3/`, plus `docs/surfaced/BENCH4.md`.
  You may READ anything. Do not edit `bench/planner_bench_v2/`, `src/`, `tests/`, `prompts/`, `web/`.
- You CAN and MUST run checks yourself, in a loop, until they pass. Allowed commands only:
  `.venv/Scripts/python.exe -I <script inside bench/planner_bench_v3>` and
  `.venv/Scripts/python.exe -I -m py_compile <files>`, run from the project folder `code/` or from
  inside the package. No git, no installs, no network, no deletions outside the new folder.
- Never change a case's reference to make the checker pass unless section 2 says the product itself
  changed; every reference you change is listed with its reason (section 2).

## 1. Why this exists (from the run of 16 Nov; read `bench/planner_v2_results_16nov/REPORT.md`,
`summary.md`, `per_case.csv`, `failures.md`, `pilot_selection.json`, `cases.jsonl`)
A teammate ran planner benchmark v2 (12 local models, 150 cases, five prompt variants with a pilot).
Four problems make a targeted rerun necessary:
1. The package was built before several product changes. Its baseline prompt differs from today's
   `prompts/one_model.txt` by 29 lines (clarification rule, ENS names as spenders, the unknown-contact
   rule) and its `vendor/access_layer/` differs from `src/access_layer/` in about 40 files (for example
   it rejects an approval to an ENS-resolved spender that the product now accepts).
2. The cloud reference (gemini-3.8-flash) produced almost nothing: 17 of its first 18 calls got HTTP
   429 and the run was abandoned. Its recorded mean prompt size was 433 tokens against about 9,000 for
   local models, which suggests the system prompt may not have been sent to Gemini at all. CHECK THIS in
   `harness/run_bench.py` and fix it if so.
3. The product routes a request to the cloud planner when its complexity score (distinct placeholders
   in the `<user>` block plus condition-phrase matches; `src/access_layer/front/complexity.py`) reaches a
   threshold, today 10. Recomputed from the v2 results, every local model drops sharply between score 3
   (about 62 to 78% correct) and score 4 (35 to 50%). Choosing the threshold needs the cloud model's
   accuracy per score, which v2 does not have.
4. `--parallel 8` in `models.json` broke multi-turn prompts on llama.cpp b12360 (the teammate switched
   to `--parallel 1`); and the pilot phase is no longer needed.

## 2. Dataset
- Copy `bench/planner_v2_results_16nov/cases.jsonl` (the 150 cases the teammate's generator wrote and
  validated) to `dataset/cases.jsonl`, and the 18 seed cases from `bench/planner_bench_v2/dataset/`.
- Re-validate EVERY case against the CURRENT plan checker (copy `src/access_layer` into
  `vendor/access_layer` first, without `__pycache__`). For each case that now fails, or whose reference
  the current product would answer differently, decide from the product changes listed in 1.1 only:
  - a reference that refuses an approval/permit to an ENS-resolved spender the user typed: now a plan
    (`ens_resolve` feeding the spender);
  - a `planner_input` that contains `Document <number_k>` (or doc/file/attachment followed by a masked
    number): the tagger now leaves that number as plain text ("Document 1"); rewrite the input and the
    `dict` accordingly;
  - anything else that fails: do NOT change it; list it in `CHANGES_FROM_V2.md` as "fails, not changed"
    with the checker's message.
  Write `CHANGES_FROM_V2.md`: one line per changed case (id, what changed, why). Keep case ids.
- Add to every case a field `complexity`: the product's own score, computed with
  `vendor/access_layer/front/complexity.py` on the case's `planner_input` (build the TaggedRequest the
  same way the product does, or reproduce the exact rule the module implements; say which).
- Update `dataset/validate_cases.py` if it needs to know the new field; it must report 0 errors.

## 3. Prompts and models
- `prompts/v0_baseline.txt` = byte copy of today's `prompts/one_model.txt`.
- Regenerate `prompts/v1_small_model.txt` from the NEW v0 the same way v2's v1 was made from the old v0
  (read `bench/planner_bench_v2/prompts/VARIANTS.md` and diff v2's v0 and v1): carry over every rule and
  example that the new v0 has and the old one lacked (clarification, ENS spender, unknown contact),
  keeping v1's shorter style. Its examples must pass the validator.
- Drop v2, v3, v4 and the pilot phase. Each model runs exactly the variants in this table, all 150
  cases, 3 repetitions (seeds 1000, 1001, 1002) so that per-score rates have some stability:

  | model id (keep v2's `models.json` entries: repo, file, SHA256) | variants |
  | --- | --- |
  | `qwen3.5-9b` | v0 |
  | `gemma-4-12b` | v1 and v0 |
  | `qwen3.5-4b` | v0 |
  | `gemma-4-e4b` | v0 (the model the team hand-tests with) |
  | `gemini-3.8-flash` | v0 (cloud reference) |

- `models.json`: `--parallel 1 -c 65536` for every local model; record why.

## 4. Gemini must actually run
- In the driver: a configurable request rate for the cloud provider (default 8 requests per minute),
  and on HTTP 429 or 503 an exponential backoff with jitter (start 10 s, double, cap 300 s, give up a
  case after 8 tries and record it as `rate_limited`, not as a model failure). Read the `Retry-After`
  header when present. Rate-limited cases are excluded from accuracy and reported as a count.
- Verify the full system prompt and the multi-turn messages are sent to Gemini exactly as to local
  models (fix item 1.2). Add a dry-run flag that prints the first request body for one case without
  sending it, so the teammate can confirm by eye before spending quota.
- The API key is read from the environment variable named in the README and is never written to a file.
- Resumable as before (skip cases with a saved raw response).

## 5. Report additions (in `harness/report.py`)
- Everything v2 reported, per model and variant, plus:
- **Accuracy by complexity score**: per model, correct% and valid% at each score value, with case
  counts, and pooled bins 0-3, 4-5, 6-8, 9+.
- **Threshold table**: for T from 2 to 10, for each local model: share of cases with score <= T, its
  correct% on those, and the correct% Gemini gets on the cases with score > T, and the combined
  correct% of "local below or at T, Gemini above". Mark the T that maximises the combined figure and
  say how many cases that decision rests on.
- **A second correctness lens**, "acceptable": the plan is valid AND every signing step in it equals a
  signing step of the reference (same tool, same arguments after the existing normalisation) AND it has
  no signing step the reference lacks. This separates "did something unintended" from "planned an
  extra read". Report it next to "correct", clearly defined.
- Rate-limited counts per model.

## 6. Package
`README.md` (start to finish for the teammate's agent: setup, dry run first on 3 cases per model,
then the full run; GPU used must be recorded with `nvidia-smi`), `ORCHESTRATOR_PROMPT.md` (the first
message to give that agent, self-contained, with the hard rules: constrained decoding on every call,
exactly the models and variants in section 3, do not edit references or `prompts/v0_baseline.txt`,
save every raw response, report exactly what was and was not run), `MODELS.md`, `models.json`,
`grammar/` (copy from v2; check `dag.gbnf` and `dag.schema.json` still accept every reference answer in
the new dataset, using v2's grammar check if it has one), `dataset/`, `harness/`, `vendor/`,
`results/.gitkeep`, `CHANGES_FROM_V2.md`.

## 7. Check your own work before finishing
- `dataset/validate_cases.py` on `dataset/cases.jsonl`: 0 errors.
- Every example in v0 and v1 passes the validator.
- `harness/score.py` and `harness/report.py` on a synthetic results folder you build from the 16 Nov
  per-case results for 2 models (no model calls): the report renders, the complexity tables and the
  threshold table appear, "acceptable" is computed.
- `harness/run_bench.py --help` and the Gemini dry-run flag work without network.
- No path outside the package is referenced (grep for `D:`, `/d/`, `InterIIT`, `docs/specs`).

## 8. Report
Files in the package; the validator output; the list from `CHANGES_FROM_V2.md` (count and ids);
whether item 1.2 (Gemini prompt) was a real bug and what you changed; the self-check outputs; anything
not done and why. Surface open points in `docs/surfaced/BENCH4.md`.
