# BENCH4, continued: finish planner benchmark v3 (for the Codex agent)

A Gemini agent started `docs/specs/BENCH4_planner_v3_package.md` and was cut off when its credits ran
out. Read that spec in full: it is the task. Then finish it. Paths are relative to this folder (`code/`).

## Already done (check, do not redo)
- `bench/planner_bench_v3/vendor/access_layer/` (copy of today's `src/access_layer`),
  `prompts/v0_baseline.txt` (byte copy of today's prompt), `grammar/` (copied from v2),
  `dataset/cases.jsonl` and `dataset/seed_cases.jsonl` with a `complexity` field on every case, and
  `CHANGES_FROM_V2.md`. It reports that 0 cases needed changes and 0 fail the current checker; spot-check
  that claim on 10 cases with the validator once it exists in the package.
- Two helper scripts `_build_dataset.py` and `_inspect_and_copy.py` at the package root: move them to
  `harness/tools/` (or delete them if they reference paths outside the package; the package must be
  self-contained).

## Still to do (everything else in the spec)
- Section 3: regenerate `prompts/v1_small_model.txt` from the new v0; `VARIANTS.md` for v0 and v1 only;
  `models.json` and `MODELS.md` with exactly the five models and their variants, `--parallel 1`.
- Section 2: `dataset/validate_cases.py` (start from v2's) that accepts the `complexity` field.
- Section 4: the driver (`harness/run_bench.py`, start from v2's) with the Gemini request rate,
  backoff and `rate_limited` status, the dry-run flag, and the fix for the system prompt possibly not
  being sent to Gemini (v2 recorded 433 prompt tokens for Gemini against about 9,000 locally). Say in
  your report whether it was a real bug.
- Section 5: `harness/score.py` and `harness/report.py` with the complexity tables, the threshold
  table and the "acceptable" lens.
- Section 6: `README.md`, `ORCHESTRATOR_PROMPT.md`, `results/.gitkeep`.
- Section 7: run all the self-checks.

## Commands you may run
Only `.venv/Scripts/python.exe -I <script inside bench/planner_bench_v3>` and
`.venv/Scripts/python.exe -I -m py_compile <files>`. Read anything. Write only under
`bench/planner_bench_v3/` and `docs/surfaced/BENCH4.md`. No git, installs, network.

## Report
Print, and save to `bench/planner_bench_v3/BUILD_REPORT.md`: the spec's section 8 items.
