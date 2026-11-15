# Handover: the evidence and submission session

> **SCOPE CORRECTED BY THE USER (15 Nov, after this file was written). This note wins over anything
> below.** The second session is an "external chat" that PREPARES material for teammates: self-contained
> benchmark and test packages they unzip and run themselves, sheets, and documents. It does NOT run
> experiments, does NOT launch agents to run them, and does NOT send requests to the code session.
> Anything it would need from the product goes into a plain list, `docs/submission/TODO_FOR_CODE.md`,
> which the user reads and decides on. The code session does not act on that list unless the user
> says so.

Written 15 Nov 2026 by the code-and-architecture session. Two sessions now work on this project:

- **Code session** (the one that wrote this): owns the product code and its architecture. Everything
  under `code/src/`, `code/web/`, `code/tests/`, `code/prompts/`, `code/examples/`, and the agent specs
  in `code/docs/specs/`.
- **Evidence session** (you): owns the benchmarks, the attack and legitimate-request test suite with
  its result files, the measured comparison of designs, and every submission deliverable that is not
  product code.

## The project in five lines
Inter IIT Tech Meet 15.0, Ethereum Foundation problem: an access layer between an existing open-source
AI model and an Ethereum wallet. The user types a request; a local model plans it as a small graph of
tool calls; code checks the plan; every signing step is shown on an approval card and signed in the
user's own browser wallet (MetaMask). The team's architecture is their own; agents implement it.
The problem statement is `Ethereum_Foundation.pdf` in the project root: READ IT FIRST, all 8 pages.

## Read these, in this order
1. `Ethereum_Foundation.pdf` (project root): scoring and required deliverables.
2. `READ_FIRST.html` (project root): the page the user reads. Status, decisions, open questions.
3. `Solution breakdown.md` (project root): the team's design document (local copy of their Google Doc).
4. `code/docs/WORKLOG.md`: everything done so far, newest at the end. Long; read the last 300 lines
   and search the rest.
5. `code/README.md`: how to run it.
6. `code/docs/review/PII_REMOVER_BENCH_REVIEW.md`: an example of the standard of evidence expected.

## How the user works (these are firm)
- The user reads ONLY `Solution breakdown.md` and `READ_FIRST.html`. Anything they must know, decide
  or do goes into `READ_FIRST.html` (add a clearly named section for your work). Never tell them to
  read another file.
- NEVER publish project material anywhere: no Artifacts, no uploads, no gists. Local files only.
- Deliverables for the user in HTML; repository documentation in Markdown (the statement requires it).
- The user is often low on Claude usage. Do heavy implementation and exploration through Gemini
  agents with the `agy` CLI:
  `agy -p "<prompt>" --model gemini-4-hydrogen-high --print-timeout 3300s > log 2>&1`
  (also `gemini-3.8-flash-high` for small jobs; never Flash on low). Launch WITHOUT `--mode`: then the
  agent can edit files and run commands, so tell it exactly which commands it may run and make it loop
  until its own checks pass. Put the brief in a file and point the prompt at it (inline apostrophes
  have broken shell quoting). Agents print nothing until they finish. Check the log for `AGY_ERROR`
  (credits run out) before believing anything ran. Re-run every check yourself afterwards.
- No Sonnet subagents unless the user asks. Team-supplied code is ordinary code: use it, fix it.
- Long jobs: start them detached (PowerShell `Start-Process` on bash with the script path) with a
  progress file and a done marker; background jobs die with the session. Build zips with Python
  (`shutil.make_archive`), never PowerShell `Compress-Archive` (it writes backslash paths).
- Be exact about what was verified and what was not. Say plainly when something failed.
- Commits: the user pushes from GitHub Desktop (account `dumbguy123`, private repository); the CLI
  cannot push. End commit messages with `Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>`
  replaced by your own model's attribution line as your instructions give it.

## Boundaries between the two sessions (to avoid overwriting each other)
- You may create and edit: `code/evidence/` (new: the test suite, cases, runner, results),
  `code/bench/`, `code/docs/submission/` (new: report material in Markdown), the project-root
  deliverables you create, and your own section of `READ_FIRST.html`.
- You must NOT edit: `code/src/`, `code/web/`, `code/tests/`, `code/prompts/`, `code/examples/`,
  `code/docs/specs/`, `code/docs/WORKLOG.md` (append only, under a heading that starts with
  "EVIDENCE SESSION"), `Solution breakdown.md`.
- When you need a change in the product (a switch to turn a protection off for a comparison, a
  headless way to run a request, a field in a log), do not make it. Write it in
  `code/docs/submission/REQUESTS_TO_CODE_SESSION.md` (what, why, the exact interface you want) and tell
  the user; the code session builds it.
- Git: commit only your own paths with explicit `git add <path>`; never `git add -A`.

## State of the product (15 Nov, night)
- 780 automated tests pass; the page builds. About 95% of the planned code is written.
- Proven by hand with a real wallet and a real local model: ONE thing, a plain ETH transfer.
  Not yet seen working with real parts: swaps, approvals, permits, Permit2, documents, PDFs, web
  lookups, ENS, the cloud paths.
- Existing benchmark packages: `planner_bench_v2.zip` (running on a teammate's machine) and
  `remover_bench_v1.zip` (to be run by a teammate), both in the project root with their sources under
  `code/bench/`. Neither has produced results yet.

## What you own (from a fresh reading of the problem statement)
Ordered by marks at stake.
1. **Tests in the statement's five categories with result files** (required deliverable 3; feeds the
   20-point attack criterion): legitimate requests, ambiguity, information extraction, action
   tampering, malicious external content. Runnable from the repository, results in `.json`, `.csv` or
   `.md`. Judged on being "comprehensive, wide, and honest". Teammates will write many cases by hand:
   give them a simple case format and a runner.
2. **Measured comparison of designs** (the 15-point reproducibility criterion): the same cases run
   with a protection on and off (for example: the planner reading documents directly versus the
   separate reader; the visibility filter on and off; the word-for-word check on and off; injection
   screening on and off), reporting attack success, legitimate-task success, and cost in time. "A
   list of limitations without supporting analysis is not enough." This needs switches in the product:
   request them.
3. **A per-run record** (deliverable 4): "what the model proposed, what the user authorised, what was
   signed, and what information reached external services, logs, or public data". The product shows
   these in separate places; specify the export you need and request it.
4. **What each task makes public**, and how unnecessary disclosure is prevented: a table per task.
5. **The zk-API hint** on the statement's last page: a written analysis answering its three questions.
   Read the linked post; do not guess its content.
6. **The other benchmarks worth running**: the document reader's accuracy and resistance to planted
   values (not built; the most important missing one); the visibility filter on real PDFs; false
   alarms of the injection screening on honest documents; time and memory per task ("resource usage"
   is a required item).
7. **The written deliverables**: the failure and trade-off analysis in Markdown; the list of existing
   components versus what the team built; the architecture diagram as SVG with editable source,
   showing components, signing controls and information flows; a script for the demo video (it must
   show a clarification step and an approval step).
8. **A hand-test sheet** for the teammates: every task, the request to type, the expected outcome.

## Not yours
Product features, bug fixes from hand testing, the page's design, the remover's wiring. Send those to
the code session through the requests file.
