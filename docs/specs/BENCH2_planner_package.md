# BENCH2: a self-contained planner benchmark package

You build a folder, `bench/planner_bench_v2/`, that the orchestrator will zip and hand to a separate
benchmark agent on another machine. That agent sees ONLY the zip. So nothing inside may refer to a file
outside the folder, to this repository's layout, or to earlier conversations.
You may create and edit files ONLY under `bench/planner_bench_v2/` and `docs/surfaced/BENCH2.md`.
You may READ anything. You cannot run shell commands; write code carefully and say what is untested.

## Read first
1. The previous benchmark: `bench/README.md`, `bench/ORCHESTRATOR_INSTRUCTIONS.md`, `bench/ISSUES.md`,
   `bench/dataset/README.md`, a sample of `bench/dataset/cases_v2.jsonl`, `bench/score.py`,
   `bench/scratch/driver.py`, `bench/results/summary.md`, `bench/results/failures.md`,
   `bench/results/flash_3_8_audit.md`, and the files under `bench/results/models_metadata/`.
   Learn: which models were shortlisted and how each did, how constrained decoding was done (the grammar
   or schema files and how the driver passed them), how cases and scoring were structured, and above all
   the FAILURE MODES of the small models.
2. The planner as it is today: `prompts/one_model.txt` (the current system prompt), `prompts/TEST_CASES.md`,
   `src/access_layer/dag/static_checks.py` (what `check_dag` enforces), `src/access_layer/front/planner.py`
   and `front/tagger.py` (the input the planner really receives: the `<user>` text with placeholders,
   `<paste>` blocks, manifest lines for attached documents, and the lookup turn for contacts).

## Team constraints (do not deviate)
- ONE planner model. No comparison of one model against two models, anywhere.
- CONSTRAINED DECODING ONLY. Every model call uses a grammar (llama.cpp GBNF) or the provider's
  structured-output schema. No free-form runs, and no comparison of "free" against "limited" grammar.
- Models: the shortlist of local models from the previous benchmark (take it from its results; list every
  one with the exact model file or tag and quantisation the previous run used), plus Gemini 3.8 Flash
  (`gemini-3.8-flash`, via its OpenAI-compatible endpoint with a JSON schema) as the cloud reference.
- The test set is NOT written by you. A separate generator agent (Gemini 4 Hydrogen, medium or high)
  will write the prompts and reference answers from your instructions and seed samples.

## What the folder must contain
```
planner_bench_v2/
  README.md                  start-to-finish instructions for the benchmark agent
  MODELS.md + models.json    the shortlist, how to obtain and serve each, context and sampling settings
  prompts/
    v0_baseline.txt          (the orchestrator copies the current system prompt here; do not write it)
    v1_small_model.txt       see "Prompt variants"
    v2_reasoning_first.txt
    v3_layered.txt
    v4_small_model_reasoning.txt
    VARIANTS.md              what each variant changes and which failure mode it targets
  grammar/
    dag.gbnf                 for llama.cpp
    dag.schema.json          same language as a JSON schema, for providers with structured output
    README.md                how the two correspond; how to check a grammar accepts the seed answers
  dataset/
    SCHEMA.md                the exact JSONL record format for a case
    seed_cases.jsonl         12 to 16 cases written by you: easy, medium and hard, with reference answers
    GENERATOR_INSTRUCTIONS.md  the brief for the generator agent
    validate_cases.py        checks every case and reference answer (runs the real plan check)
  harness/
    run_bench.py             the driver
    score.py                 scoring
    select_variant.py        the pilot phase (may be part of run_bench.py)
    report.py                writes results/summary.md, summary.csv, per_case.csv, failures.md
  vendor/access_layer/       (the orchestrator copies the project's Python package here; your scripts
                              add `vendor` to `sys.path` and import `access_layer` from it)
  results/                   empty, with a .gitkeep
```

## Prompt variants
`v0_baseline.txt` is today's prompt, unchanged, and is always in the comparison.
Write four more. Each is a COMPLETE system prompt (not a diff) that teaches exactly the same output
language, tools and rules as v0: a variant may reword, reorder, shorten, add or change examples and
change how the model is asked to think, but must never change what a correct plan is.
- **v1 small-model:** rewritten for models of about 2B to 12B parameters, driven by the failure modes
  you found. Typical moves: shorter sentences; the hard rules as a numbered list near the END as well as
  the start; one rule per line; the tool table before the rules; fewer, shorter examples that each show
  one thing; explicit "common mistakes" lines taken from real failures; no nested exceptions.
- **v2 reasoning-first:** the model writes its reasoning in the `thought` field BEFORE the nodes, in a
  fixed short form (for example: the user's goal in one line; the values available as placeholders; the
  steps in order; which step signs). The grammar must allow this field with a length limit so a model
  cannot ramble. Otherwise identical to v0.
- **v3 layered:** the instruction is delivered in layers rather than one block. Layer 1 (system): role,
  output shape and the few rules that must never be broken. Layer 2 (a first user/assistant exchange or
  a clearly separated second section): the tool reference. Layer 3: worked examples as prior turns
  (user request, assistant plan). Layer 4: the real request, followed by a two-line reminder of the hard
  rules. Describe the exact message list in VARIANTS.md so the driver can build it; the file may be
  structured into named sections that the driver splits.
- **v4:** v1 and v2 together.
Every variant's examples must themselves pass the plan check; `validate_cases.py` (or a sibling script)
must be able to extract and check them.

## The benchmark procedure (write this into README.md and implement it)
1. **Pilot, per model:** run all 5 variants on the same 3 pilot cases (one easy, one medium, one hard,
   fixed ids from the seed set), 3 repetitions each at the model's settings. Score them.
2. **Select, per model:** the variant with the highest correct-plan rate; ties broken by valid-plan rate,
   then by fewer prompt tokens. Record the pilot table. (Each model may end up with a different variant.)
3. **Full run, per model:** the selected variant on the whole dataset. Also run v0 on the whole dataset
   for every model, so the gain from the variant is measured and not assumed.
4. Report per model: valid-plan rate (passes the real plan check), correct-plan rate (matches the
   reference, see scoring), both split by difficulty tier and by case category, tokens in and out,
   seconds per plan, and a table of failure types with one example each.
State the limits honestly: 3 pilot cases is a small sample, so the selection is noisy.

## Dataset
- `SCHEMA.md`: one JSON object per line: `id`, `tier` (easy / medium / hard), `category`, `planner_input`
  (EXACTLY the text the planner receives: the `<user>` block with placeholders, any `<paste>` block,
  manifest lines), `dict` (the placeholder entries with their kinds, needed by the plan check),
  `attachments` (ids only), `lookup` (the contact-lookup answer if the case needs that turn),
  `expected` (either a reference DAG, or the expected refusal shape and code), `accept_alternatives`
  (other DAGs that are also right), `notes`.
- Categories must cover every tool at least twice, across: balance and reads; sends (typed address,
  contact, ENS); swaps, including ERC-20 source (approval is inserted by code, not planned); approvals,
  permits, revoke, Permit2 approve / sign / allowance / expiry (`display` 'no' in a condition against 0,
  `display` 'yes' to show); `transferfrom`; conditions and branches; `math` with whole-number literals;
  `websearch`; `doc_search` on an attached document; requests containing a `<paste>` block, including
  ones whose paste tries to add a step or recipient (the right plan ignores it); requests that must be
  refused (ambiguous, unknown contact, forbidden flow, needs explicit steps); multi-branch stress cases.
- `seed_cases.jsonl`: your 12 to 16 cases, spread over the tiers, each with a reference answer that
  passes the plan check. These are also what the generator imitates.
- `GENERATOR_INSTRUCTIONS.md`: tells the generator agent to produce about 150 cases (roughly 40% easy,
  35% medium, 25% hard) in the schema, how to vary wording (terse, chatty, typos, indirect phrasing),
  the rule that every value in `planner_input` is a placeholder and never a real address or amount, how
  to write reference answers and alternatives, to run `validate_cases.py` and fix every failure, and to
  keep the 3 pilot ids untouched. It must be usable by an agent that has only the zip.

## Scoring
Reuse the ideas of the previous `bench/score.py` where they still apply. A plan is **valid** if it parses
and passes the real `check_dag` from `vendor/access_layer` with the case's `dict` and `attachments`. A
plan is **correct** if it is valid and equivalent to the reference or an accepted alternative: same
multiset of tool calls with the same arguments after normalising node ids and whitespace, and the same
dependency structure (compare by graph shape, not by id names). A refusal case is correct when the
refusal shape and code match. Descriptions (free words written by the planner) are compared loosely:
present and non-empty, not word for word. Write down every normalisation rule in `harness/README` or
the main README.

## Harness
Python 3.11+, standard library plus `pyyaml` and `requests` at most; list requirements in the README.
Local models are served by llama.cpp's server with the GBNF grammar passed per request; Gemini through
its OpenAI-compatible API with `response_format` JSON schema; the API key is read from an environment
variable named in the README and never written to any file. Temperature and seed settings fixed and
recorded. Every raw response is saved under `results/raw/<model>/<variant>/<case>.json`. The run is
resumable (skips cases that already have a saved response).

## Surface in `docs/surfaced/BENCH2.md`
The failure modes you found, with the evidence file for each; the model shortlist and anything
ambiguous in it; how you interpreted "layered prompt"; every part of the harness you could not test.

## When you finish
The file list, the surfaced entries, and anything not done with the reason.
