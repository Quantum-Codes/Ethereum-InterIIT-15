# FIX88: prompt_variants_performance, a planning-quality bench for system-prompt variants (Colab, no notebook)

Requested by the user on 3 Dec 2026: v1 (`bench/prompt_variants_attack/`) runs the attack suite, which mostly
measures safety (asking, refusing, ignoring injected text). The user wants to know which system prompt
PLANS best. Build `bench/prompt_variants_performance/` around the 150 planning cases of the old planner bench,
running the product's real planner.

## Sources to reuse
- Cases: `bench/planner_bench_v3_2_dry/dataset/cases.jsonl` (150 cases: 60 easy, 52 medium, 38 hard;
  134 expect a DAG, 16 an error). Fields: `planner_input` (tagged request), `dict` (placeholder values and
  origins), `attachments`, `lookup` (`registry` answers, `required_lookups`, `required_ask_user`,
  `forbidden_lookups`), `expected`, `accept_alternatives`, `tier`, `category`, `complexity`.
- Scorer: `bench/planner_bench_v3_2_dry/harness/score.py` (protocol checks, `check_dag`, graph
  isomorphism, `behaviour_equivalent`). It imports `access_layer` from its own `vendor/` copy (old code):
  v2 must import the CURRENT `src/access_layer` instead and contain no vendor copy.
- Infrastructure from v1 (copy and adapt, do not import across packages): `models.json`, `setup_colab.sh`,
  variant discovery (variants/ + `bench/prompts/gemma_e4b_variants/`, `v0_current` generated from
  `prompts/one_model.txt`, parts folders), `--shard I/N` (v0_current in every shard), resume, infra retry,
  server start/restart, zip of results, `make_package.py` (secret scan and exclusions).

## 1. Port the dataset to the current product (`bench/prompt_variants_performance/dataset/cases.jsonl`)
- 31 cases use `ens_resolve`, which no longer exists: the product resolves ENS names BEFORE planning, so the
  planner sees an address placeholder. In each: replace `<ens_i>` in `planner_input` and `dict` by a new
  `<crypto_address_k>` (next free index; dict value a valid checksummed test address, origins as before),
  remove the `ens_resolve` node(s), renumber node ids and `<output_k>` references and parents, and update
  `thought`. Do the same in `accept_alternatives`.
- Then validate EVERY expected plan and alternative with the current product: parse and `check_dag` with the
  case's dict entries, the current tool registry and current static checks. A case whose expected plan fails
  today: fix it only when the fix is mechanical and obviously what the request means (e.g. a renamed argument);
  otherwise drop it. List every changed or dropped case with the reason in `dataset/CHANGES_FROM_V3.md`.
- `dataset/validate_cases.py` re-runs this validation (exit non-zero on any failure).

## 2. Runner: the product's own planner, one variant at a time (`run_planner_bench.py`)
- For each case call the product's real planning entry point (`access_layer.front.planner.plan()`, read its
  signature) exactly as the app does for a LOCAL model: the case's tagged request and entries; the lookup
  protocol answered from the case's `lookup.registry` (MULTIPLE answered by choosing the option the case's
  expected plan uses, or as the old harness did; read `run_bench.py` / `run_retry.py` in v3 for how it
  simulated the registry and choices); the product's real retry after an invalid reply, real turn limit,
  real validation. No cloud fallback (`fallback_to_cloud=False`).
- The variant replaces only the system prompt: patch `planner._load_prompt` so `"one_model.txt"` returns the
  variant text (same approach as v1's `run_suite.py --system-prompt`), restored afterwards.
- LLM: the product's own OpenAI-compatible client for a local model (`front.llm` / `make_llm`), with the
  product's local temperature and settings (read them; the product sends no grammar, so v2 sends none).
  `--endpoint` (default managed llama-server on 127.0.0.1:8080), `--timeout` (default 180 s).
- `--repeat` (default 1 = the product's own settings; extra runs use temperature 0.2 and seeds 1000+rep,
  and are labelled sampled), `--shard I/N`, `--cases` (ids, tiers or categories), `--force`, `--dry-run`.
- Record per run (JSONL, one line per case and rep, under `results/<model>/<variant>/runs.jsonl`): the full
  transcript (messages sent and replies), final kind (dag / error / exception code), final nodes or error,
  number of planner turns, retries used (count messages containing "Your previous output was invalid"),
  wall time, and any server error. A server error or timeout is retried once for that case (infra retry);
  if it fails again it is recorded as an infra error and excluded from the scores.
- Resume: a pair whose runs.jsonl has every selected case and rep for the same prompt sha256 is skipped.

## 3. Scoring and report (`score_v2.py`, `compare_v2.py`)
- Per run: `valid` (final DAG passes the current product's checks, or a well-formed error),
  `correct` (DAG isomorphic or behaviour-equivalent to the expected plan or an accepted alternative, using the
  ported v3 scorer; for error cases, the right error code), failure type (parse / protocol / static check code
  / wrong structure / false refusal / wrong error code / skipped required lookup / too many turns / infra).
- `results/COMPARISON.md` + `results/comparison.csv`: per model x variant: correct %, valid %, correct by tier
  (easy, medium, hard), by category, error cases right, false refusals, first reply valid, needed the retry,
  rescued by the retry, too many turns, mean and p90 latency, mean planner turns, infra errors, prompt sha256;
  then cases FIXED and BROKEN versus v0_current; then failure types per variant. Rank by correct % (ties:
  hard-tier correct, then fewer false refusals). Never hide a regression.
- `failure_audit.py make|tally` adapted from v3 (the scorer can mark an honest equivalent plan wrong: list
  failing runs with request, expected, output and reason for a human verdict). Optional step in the
  orchestrator prompt.

## 4. Package
- `bench/prompt_variants_performance/`: `README.md`, `ORCHESTRATOR_PROMPT.md` (adapt v1's: L4, time
  `v0_current` first, project x 18, split into two parallel sessions with `--shard 1/2` and `2/2` if it does not
  fit, checks before returning, optional failure audit, what to return), `models.json`, `setup_colab.sh`,
  `run_planner_bench.py`, `score_v2.py`, `compare_v2.py`, `failure_audit.py`, `make_package.py` (writes
  `prompt_variants_performance.zip` one level above the repo; includes `src/`, `prompts/`, requirements files,
  `bench/prompt_variants_performance/` without results/models/llama.cpp, `bench/prompts/gemma_e4b_variants/`;
  same secret scan and exclusions as v1), `dataset/`.
- Time estimate in the README: about 150 cases x 19 variants x 1 run; measure nothing locally, estimate from the
  v3 L4 numbers (about 4 to 8 s per case including lookups and retries).

## Tests (`tests/pytest/test_fix88_prompt_variants_performance.py`), with fake LLMs only
- An "oracle" fake LLM that answers every case with its expected protocol turns and expected plan: the whole
  dataset scores 100% valid and 100% correct through the real `plan()` and the scorer. (This proves the
  ported dataset, the registry simulation and the scorer agree with the current product.)
- A fake that answers garbage once then the expected plan: retry counted, run correct. Garbage twice:
  plan_failed, counted as invalid, retry not a rescue.
- The prompt patch: the fake sees the variant text as the system message; v0_current is byte-identical to
  `prompts/one_model.txt`; `_load_prompt` is restored afterwards.
- Shard split, resume skip, infra retry (a fake that raises a server error once), compare FIXED/BROKEN on
  synthetic runs, make_package refuses a planted fake key (temp tree).
- `dataset/validate_cases.py` passes.

## Rules
- Work in `D:\Code\0 InterIIT Ethereum\code`. Create only `bench/prompt_variants_performance/**` and
  `tests/pytest/test_fix88_prompt_variants_performance.py`. Do NOT edit `src/`, `prompts/`, `bench/prompt_variants_attack/`,
  `bench/planner_bench_v3_2_dry/`, `bench/prompts/`, or the attack suite.
- You may run only `.venv/Scripts/python.exe -m pytest -q --tb=short` (single files or the whole suite),
  `dataset/validate_cases.py`, `run_planner_bench.py --dry-run`, the bench with a FAKE LLM (an option such as
  `--fake-llm oracle` for the self-check is welcome), and `make_package.py --out` into the scratch folder named
  in your prompt.
- NEVER start llama-server or any real model, and never send a request to a model: the developer's laptop
  overheated running one. No git, no installs, no network, no deletes outside temp folders.
- Never write an API key, private key or seed phrase anywhere (Anvil test addresses are fine).
- Done = the oracle self-check gives 100% valid and correct on every kept case, the whole pytest suite passes,
  and the package dry-runs.
- Write `docs/surfaced/FIX88.md`: what was built, every file, the dataset changes (counts: ported, fixed,
  dropped), the oracle self-check output, the dry-run output, test results, anything not done, and the exact
  Colab commands.
