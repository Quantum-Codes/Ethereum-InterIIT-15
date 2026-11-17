# AGENTS.md: read this first

Project: Inter IIT Tech Meet 15.0, Ethereum Foundation problem (`../Ethereum_Foundation.pdf`).
An access layer between an AI model and an Ethereum wallet. This folder is the git repository
(branch `main`; the team pushes it to GitHub from GitHub Desktop). Paths below are relative to it.

## Where the work stands (18 Nov 2026)

- The product is nearly done: 876 automated tests pass and the page builds. A short list of fixes remains,
  then the code is FROZEN.
- Everything left to build and to measure is in ONE file: **`docs/FIXES_TO_BUILD.md`**.
  - Part 1: product fixes F1 to F8 (zk-API as the second cloud-model path, a necessity; `.md` refusal
    and endpoint fixes; the per-run record; the classifier start-up check; `guard_egress`; a lookup
    guard; test-only protection switches; F3, caps across requests, was dropped), each with the tests to write first,
    the attack cases that fail today and a hand-test sheet.
  - Part 2: attack-suite, benchmark and paperwork work from the evidence session, included whole.
- The overview of what is left for the submission: `docs/SUBMISSION_REMAINING.md`.

## The freeze rule (team lead, 18 Nov)

1. Build what `FIXES_TO_BUILD.md` lists. Then tag the commit (`freeze-YYYY-MM-DD`). After the tag the
   product changes only for bugs found by hand testing that break an honest request; no new protections.
   Exception: the UI revamp lands right after the tag (how the page looks, not what it does); the
   hand-test sheet, demo video and screenshots are done on that build.
2. Keep hunting for problems the whole time: read each request path and ask what input gets past it;
   check every README claim against the code; try each idea as a fixed-plan attack case first, then by
   hand; re-run the whole fixed-plan suite after every fix (a case turning red is a regression).
3. Before the freeze a finding is fixed (its case turns green) or written down as a limit. After the
   freeze nothing new is fixed: every finding becomes an entry under
   **"Known limitations and theoretical protections"** in the final report, saying what would stop it and
   why it was not built.
4. Log EVERY failure with its case, for the final report: a case file in
   `evidence/attack_suite_v1/cases/<category>/` (copy `_TEMPLATE.yaml`, see `CASE_FORMAT.md`;
   `known_failure: true` with a `why` naming the theoretical protection when the product does not stop it)
   and one line in `evidence/FAILURE_LOG.md` (columns in `FIXES_TO_BUILD.md`, Part 2 section 0).
   Hand-test failures and harness mistakes are logged too.

## Checks to run after every change (from this folder)

```
.venv/Scripts/python.exe -m pytest -q --tb=short
npm --prefix web run build
cd evidence/attack_suite_v1 && python harness/run_suite.py --validate && python harness/run_suite.py --out results/scratch
```

## Other things to know

- Docs the team lead reads: `READ_FIRST.html` (one level up, outside the repository) and `Solution breakdown.md`. Anything the team
  lead must know goes into `READ_FIRST.html`.
- History: `docs/WORKLOG.md`; specs of every past fix: `docs/specs/`; what each fix's builder
  reported: `docs/surfaced/`.
- Never put a real private key, seed phrase or API key in a file, a request or a log. The Anvil keys are
  public test keys.
- Never publish project documents online.
- Benchmark packages live in `bench/` (tracked in git, except raw planner-v2 traces and scratch) and as zips one level up; teammates run
  them on GPUs.
- Project documents that used to live only outside the repository (problem statement, organisers' Q&A
  transcript, Solution breakdown, READ_FIRST snapshot, gap check, draft report sections, research notes)
  are copied into `docs/project_docs/`, `docs/gap_check/`, `docs/report_evidence/` and `docs/research/`
  (snapshot of 18 Nov; see `docs/project_docs/README.md`). Benchmark packages and results are in `bench/`.
