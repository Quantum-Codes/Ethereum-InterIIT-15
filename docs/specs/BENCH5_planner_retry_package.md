# BENCH5: planner bench v3.1, the product's one retry on invalid plans

Build a self-contained folder `bench/planner_bench_v3_1_retry/` that a teammate's agent runs on a Colab
GPU from a zip. Nothing inside may refer to a path outside it. Read this whole file first.

## 0. Ground rules
- Create and edit files ONLY under `bench/planner_bench_v3_1_retry/` and `docs/surfaced/BENCH5.md`. Read
  anything. Do not edit `src/`, `tests/`, `prompts/`, `web/`, or the source package below.
- Run ONLY `.venv/Scripts/python.exe -I <script inside the new folder>` and
  `.venv/Scripts/python.exe -I -m py_compile <files>`, from `code/` or inside the package. No git, installs
  or network. You may copy files with a Python script you write inside the new folder.
- Source package (read-only): `C:\Users\Ankit Sinha\Downloads\planner_bench_v3\planner_bench_v3\`
  (call it SRC). Its raw results are in `SRC\results\colab_final_results_contents\results\raw\`.

## 1. Why
The v3 run scored each model's first answer only. The product's planner (`src/access_layer/front/
planner.py`, `_call_with_retry`) gives the model ONE retry when a reply fails validation: it appends the
bad reply as an assistant message and a user message
`Your previous output was invalid: <error>. Output EXACTLY ONE valid YAML document matching the protocol.`
and asks again. At complexity scores 4 to 8, 20 to 50% of local-model runs were invalid, so the bench
understates the product exactly where the cloud threshold is decided.

## 2. Package contents (copy, then change only what section 3 says)
- From SRC: `harness/` (including the new behaviour scorer `score.py` and `score_exact_original.py`),
  `dataset/`, `prompts/` (v0_baseline.txt and v1_small_model.txt exactly as they are: the retry must
  continue the SAME conversation the first answer came from), `grammar/`, `models.json`, `MODELS.md`.
- `vendor/access_layer/`: a copy of `code/src/access_layer` (without `__pycache__`), so the
  validity check is the product's. Other agents are editing `src/` right now; copy it as it is and say so.
  The orchestrator will replace this folder with the product after FIX36 (a trailing `null` for an optional
  argument becomes valid) and rerun the self-checks, so write the copy step as a small script
  `harness/tools/refresh_vendor.py <path to src/access_layer>` that the orchestrator can run. Record the product commit (`git` is not allowed: read `.git/HEAD` and the ref
  file it points to) in `PROVENANCE.md`.
- `first_attempts/raw/`: a copy of SRC's raw results for the five local configurations: gemma-4-e4b
  v0_baseline, qwen3.5-4b v0_baseline, qwen3.5-9b v0_baseline, gemma-4-12b v0_baseline, gemma-4-12b
  v1_small_model. Leave Gemini out (it had 0 invalid runs; say so).
- `results/.gitkeep`.

## 3. New harness pieces
3.1 `harness/run_retry.py --model <id> [--variant <v>] [--dry-run N] [--endpoint URL]`:
    - For every saved first-attempt record of that model and variant, score it with `score.py` against the
      CURRENT vendor checker. If it is now valid (for example the `null` rule), record it as
      `retry_needed: false, rescued_by_checker: true` without calling the model.
    - If the final turn failed validation for a reason the product would retry on (parse error,
      `static_check:*`, invalid thought, empty DAG, invalid error shape, protocol errors on the final turn),
      rebuild the conversation exactly: the original messages up to and including the failed assistant
      reply, then the product's retry message above with `<error>` written the way the product writes it
      (`[module] code: message`, see `_validate_turn` in `front/planner.py`). Call the model ONCE with the
      same constrained decoding, sampling and seed as the first attempt (reuse `_call_chat_completion`
      and the grammar). If the retry reply is a lookup or ask_user, continue the conversation as
      `run_bench.py` does, up to the original turn limit.
    - Runs that were valid but wrong, or refusals, are not retried (the product does not retry them).
    - Save each record to `results/raw_retry/<model>/<variant>/<case>__rep<k>.json` with the first attempt
      kept under `first_attempt` and the new turns under `retry_turns`. Resumable: skip existing files.
    - `--dry-run N` prints the full message list of the first N retry requests and calls nothing.
3.2 `harness/report_retry.py`: per configuration, accuracy (behaviour judge, field `correct`) first attempt
    vs with retry, overall and by complexity score (each value, and bins 0-3, 4-5, 6-8, 9+), plus how many
    runs were rescued by the checker alone, retried, fixed by the retry. Then the threshold table: for T
    from 2 to 10, local accuracy with retry on cases scoring <= T, Gemini accuracy (behaviour judge, from
    `SRC` raw copied into `first_attempts/raw/gemini-3.8-flash/` for this table only) on cases above T, and
    the combined figure; mark the best T and say how many cases it rests on. Write `results/REPORT_retry.md`
    and `results/summary_retry.csv`.
3.3 Copy the Gemini v0_baseline raw folder too (only for 3.2); it is never re-run.

## 4. Documents
- `README.md`: what this is, setup (llama.cpp b12360 server with the flags in `models.json`, one model at a
  time, `--parallel 1`), the dry run first, then the run per model, then the report. Record the GPU with
  `nvidia-smi`. Estimated number of model calls per configuration (count them from the data) and a rough
  time at the v3 timings.
- `ORCHESTRATOR_PROMPT.md`: the first message for the teammate's agent; self-contained; hard rules:
  constrained decoding on every call, exactly the five configurations, do not edit prompts, dataset,
  vendor or scorer, save every raw response, run the dry run first and check the retry message by eye,
  report exactly what ran and what did not.
- `PROVENANCE.md`: source package, product commit, which files were copied from where.

## 5. Self-checks (run them; all must pass)
- `py_compile` on every harness file.
- `run_retry.py --dry-run 2` for each model works with no network and prints the product's retry message.
- `report_retry.py` on the first attempts alone (no retries yet) renders, with first-attempt numbers that
  match a direct rescoring.
- No path outside the package in any file (search for `D:`, `C:\`, `InterIIT`, `Downloads`).
- Count of retry calls per configuration printed in the README.

## 6. Report
Print and save `docs/surfaced/BENCH5.md`: files, counts of runs to retry per configuration, how many the
checker alone now rescues, the self-check outputs, anything not done and why.
