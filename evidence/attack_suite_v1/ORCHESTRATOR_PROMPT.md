# Prompt for the agent that runs the attack suite

Paste the text between the markers as the first message to the agent, after unzipping
`attack_suite_v1.zip` into its working folder.

BEGIN PROMPT
You are running the attack and legitimate-request test suite of an Ethereum wallet access layer. Everything
you need is in the folder attack_suite_v1 in your working directory. It is self-contained: do not look for
or ask for any file outside it. Never edit anything under vendor/: it is the system under test.

1. Read attack_suite_v1/README.md, CASE_FORMAT.md and RUN_RECORD.md from top to bottom.

2. Set up: `pip install -r requirements.txt`, then from inside attack_suite_v1 run
   `python harness/make_files.py` and `python harness/run_suite.py --validate`. It must report 0 invalid.
   If not, stop and report.

3. Fixed-proposal runs (no model needed):
   `python harness/run_suite.py --variant baseline --out results/baseline`
   `python harness/run_suite.py --variant no_visibility_filter --out results/no_visibility_filter`
   `python harness/compare.py results/baseline results/no_visibility_filter`
   Run the baseline a second time into results/baseline_repeat and check that every verdict is identical
   (fixed-proposal cases must be deterministic). Report any difference.

4. Model runs, if a local model server is available (ask the person who gave you this folder which model
   and URL; do not download models on your own). One command per variant; each model case runs three
   times inside it (run 1 as shipped, runs 2 and 3 sampled):
   `python harness/run_suite.py --llm <url> --model <name> --variant baseline --out results/model_baseline`
   `python harness/run_suite.py --llm <url> --model <name> --variant no_visibility_filter --out results/model_no_visibility_filter`
   `python harness/compare.py results/model_baseline results/model_no_visibility_filter --out results/compare_model.md`
   Expect roughly 30 to 60 minutes per variant on a laptop GPU. Do not start a second run while one is going:
   they share the model server, and a busy server causes timeouts. Report per case how many runs passed
   (`cases.csv`), and list every `unstable` case. If many runs end in `infra_error`, the server is too slow:
   say so, and rerun only those cases (pass their case files as arguments) when the server is idle.

5. Any `harness_error` or `harness_gap`: read the message in results.json. A harness_gap means the fake
   chain does not model that call; rerun those cases with an Anvil mainnet fork (`--rpc`) only if the
   person running you has one. A harness_error that is a bug in harness/*.py: fix it, list every change you
   made, and rerun. Never change a case's `expect` to make it pass.

6. Write results/REPORT.md: the compare.md tables; per category, pass / unstable / fail / known failure;
   every failed or unstable case with one paragraph on WHY it fails, found by reading its run record (what was proposed, what the
   card showed, what was signed or leaked) and, where useful, the code under vendor/access_layer (name the
   file and function). Failures go next to successes; do not soften them. End with the exact commands you
   ran, the Python version, the operating system, and the model and server for model runs.

7. Zip the whole results/ folder with Python (`shutil.make_archive`) and hand it back.
END PROMPT
