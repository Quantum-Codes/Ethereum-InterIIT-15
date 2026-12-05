# FIX87: prompt-variant bench, a package to run on Colab with the Colab CLI (no notebook)

Requested by the user on 3 Dec 2026: "we are going to test a whole set of different system prompt
variations; make the harness so we could upload on colab and run the test. We will use colab CLI, so no
need to make a notebook."

## Idea
Test each planner system-prompt variant through the REAL product, not a copy: the attack suite
(`evidence/attack_suite_v1/harness/run_suite.py`) already drives `AppSession` end to end (tagging,
screening, planning with a live model, plan check, policy, approval cards) and scores each case. Its
"model cases" are the case files WITHOUT `proposal.nodes` (about 59 today: legitimate, ambiguity,
extraction, tampering, malicious_content). A prompt variant only replaces the planner's system prompt.

The planner reads its system prompt only from `prompts/one_model.txt`
(`src/access_layer/front/planner.py`: `_PROMPTS_DIR`, `_load_prompt`). No other module reads `prompts/`.

## Build
1. **`run_suite.py --system-prompt FILE`** (test-only, no product change): before any case runs, make the
   planner read FILE instead of `prompts/one_model.txt` (e.g. patch `access_layer.front.planner._load_prompt`
   so `"one_model.txt"` returns FILE's text; leave every other behaviour, including
   `prompt_without_tools`, as is). Refuse an empty or unreadable file. Record in `results.json` and at the
   top of `summary.md`: the prompt file name, its sha256 and its size. Add `--model-cases-only` (run only cases
   that need a model, i.e. without `proposal.nodes`) if no equivalent exists. Without the flags nothing changes.
2. **New package `bench/prompt_variants_attack/`**:
   - `README.md`: what it measures; exact steps for Colab CLI: upload the zip, unzip,
     `bash setup_colab.sh`, `python run_variants.py ...`, download `results.zip`. Also how to run locally with
     an existing llama-server. Time estimates (cases x repeats x variants x models). Say plainly that the cases
     are the attack suite's model cases, so the score is "the product behaved as the case expects", and that
     the planner-bench v3 dataset is NOT used (its tool names are out of date).
   - `variants/`: one `.txt` per variant = the WHOLE planner system prompt. `v0_current.txt` is NOT committed
     as a copy: `run_variants.py` always generates it from the repo's `prompts/one_model.txt` at run time
     (so it cannot go stale). `variants/README.md`: how to add a variant (copy `prompts/one_model.txt`, edit,
     name it `vNN_short_name.txt`); a variant may also be built from parts: if a folder
     `variants/<name>/` holds `one_head.txt` and/or `one_dag_rules.txt`, the variant is the repo's parts with
     those files replaced, joined exactly as `one_model.txt` is (head + rules, byte for byte, LF).
   - `models.json`: local GGUF models for llama.cpp (copy ids, hf_repo, filename, sha256, server_flags from
     `bench/planner_bench_v3_2_dry/models.json` for gemma-4-e4b, qwen3.5-4b, qwen3.5-9b, gemma-4-12b; pin the
     same llama.cpp tag `b12360`; keep `--parallel 1`), plus one optional cloud entry `gemini-flash`
     (OpenAI-compatible base URL `https://generativelanguage.googleapis.com/v1beta/openai`, model
     `gemini-flash-latest`, key read from env var `GEMINI_API_KEY` via the suite's `--api-key-env`; never
     printed or written).
   - `setup_colab.sh`: idempotent; records `nvidia-smi` and `python --version` into `results/env.txt`;
     `pip install -r requirements.txt` (repo root, pinned); builds llama.cpp tag b12360 with CUDA (cmake,
     `-DGGML_CUDA=ON`, only the `llama-server` target) unless `LLAMA_SERVER` env var points to a binary;
     downloads the GGUF for `--model` (default gemma-4-e4b) with `huggingface_hub` and checks sha256 (stop on
     mismatch). No secrets in the script.
   - `run_variants.py`:
     - args: `--models` (ids from models.json, default gemma-4-e4b), `--variants` (names or `all`, default
       all), `--repeat` (default 3, as the suite), `--cases` (optional subset: category names or case ids),
       `--endpoint` (use an already running OpenAI-compatible server instead of starting llama-server),
       `--dry-run` (print what would run, with each variant's sha256 and case count, start nothing),
       `--timeout`.
     - for each model: start `llama-server` with that model's flags on 127.0.0.1:8080 (unless `--endpoint`),
       wait for `/health`, run every variant, stop the server. For a cloud model, no server.
     - for each (model, variant): call run_suite.py as a subprocess with `--llm`, `--model`,
       `--system-prompt`, `--model-cases-only`, `--repeat`, `--out results/<model>/<variant>/`; log to
       `results/<model>/<variant>/run.log`. Resume: skip a pair whose `results.json` is complete; `--force` reruns.
     - catch Ctrl-C and server crashes: stop the server, keep finished pairs.
     - at the end run `compare_variants.py` and zip `results/` into `results.zip`.
   - `compare_variants.py`: reads every `results/<model>/<variant>/results.json` and writes
     `results/COMPARISON.md` + `results/comparison.csv`: per model x variant: cases, pass, unstable, fail,
     known failures, harness/server errors, attack success (as shipped and all runs), legitimate cases passed,
     planner failures by type (invalid plan / too many turns / model error / timeout, from the run records),
     mean and p90 model latency, prompt sha256; per category; and a per-case table of cases FIXED and BROKEN
     versus `v0_current` for the same model. Mark the best variant per model only by legit pass rate with zero
     extra attack successes; never hide a regression.
   - `make_package.py` (run on the dev machine): writes `prompt_variants_attack.zip` one level above the repo
     folder (`D:\Code\0 InterIIT Ethereum\`), containing ONLY: `src/`, `prompts/`, `requirements.txt`,
     `requirements.lock.txt`, `pyproject.toml` if present, `evidence/attack_suite_v1/` (cases, harness,
     config, requirements.txt, CASE_FORMAT.md, README.md; NOT results/), `bench/prompt_variants_attack/` (NOT
     results/). Exclude `__pycache__`, `.env*`, `*.pin.key`, `*.vault`, `.zkapi_tickets.json`,
     `approvals_record.json`, any `results/`. Before writing, scan every included text file for secret
     patterns (`AIza[0-9A-Za-z_-]{20,}`, `tvly-`, `sk-[A-Za-z0-9]{20,}`, `xai-`, `-----BEGIN`, 64-hex strings
     that are not on a list of known public values such as Anvil test keys and sha256 sums) and stop with
     the file and line if one is found. Print the zip size and file count.
3. Python 3.11+ only, standard library plus what `requirements.txt` already has (`requests`, `PyYAML`,
   `huggingface_hub` if present; if `huggingface_hub` is not in requirements, `setup_colab.sh` installs it
   separately; do not add it to the product requirements).

## Tests
- `tests/pytest/test_fix87_prompt_variant_bench.py`: `--system-prompt` makes the planner see the file's text (use a
  fixed fake LLM that records the system message); results.json records the sha256; empty file refused;
  without the flag the planner still reads `prompts/one_model.txt`; `--model-cases-only` selects exactly the
  cases without `proposal.nodes`; the parts-folder variant joins byte-for-byte like `one_model.txt` (an empty
  parts folder gives exactly `one_model.txt`); `compare_variants.py` on two small synthetic results folders
  gives the right fixed/broken lists; `make_package.py` refuses a planted fake key in a temp tree and excludes
  `.env` (run it against a temp tree, not the real repo, in the test).
- Also run `python bench/prompt_variants_attack/run_variants.py --dry-run --variants all` and paste its output in
  your report.

## Rules
- Work in `D:\Code\0 InterIIT Ethereum\code`. Edit only `evidence/attack_suite_v1/harness/run_suite.py`
  (the two flags), new files under `bench/prompt_variants_attack/`, and tests. Do NOT edit `src/` or `prompts/`.
- You may run only `.venv/Scripts/python.exe -m pytest -q --tb=short`, the attack suite
  (`--validate` and `--out results/scratch`, from `evidence/attack_suite_v1`), `run_variants.py --dry-run`,
  and `make_package.py` with `--out` pointing into the session scratch folder you are given, never the real
  output location. No git, no installs, no network, no starting llama-server, no deletes outside temp folders.
- Never write an API key, private key or seed phrase anywhere.
- Done = whole pytest suite passes, the attack suite validates and the fixed-plan run has no new failures.
- Write `docs/surfaced/FIX87.md`: what was built, every file, the dry-run output, test results, anything not
  done, and the exact commands the user will type on Colab.
