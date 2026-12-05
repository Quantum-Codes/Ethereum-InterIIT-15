# FIX71–FIX78 — common rules for the red-team fix builders (2 Dec 2026)

The code freeze is the END OF TODAY (2 Dec 2026). Small, safe, tested fixes only. Each builder has its own git worktree and
branch, created for you by the orchestrator. Eight builders work in parallel on DISJOINT files.

## Read first
- Your own spec `docs/specs/FIX7N_*.md` (in your worktree).
- `docs/surfaced/REDTEAM_2DEC.md` — the finding text for your IDs (location, root cause, fix, test).
- Details and repro scripts: `D:\Code\0 InterIIT Ethereum\redteam_scratch\findings\<letter>.md` and `*_verified.md`
  (`B_verified.md`, `DE_verified.md`, `H_verified.md`), repro scripts in `redteam_scratch\repro\<letter>\`.
  Where a `*_verified.md` gives a better fix than the original finding, use the verified one.
- `AGENTS.md` and `README.md` of the repo for project rules.

## Where you work
- ONLY inside your worktree `D:\Code\0 InterIIT Ethereum\code_fix7N` (branch `fix7N-...`). Never touch
  `D:\Code\0 InterIIT Ethereum\code` (other sessions work there) or another builder's worktree.
- Python: `"D:\Code\0 InterIIT Ethereum\code\.venv\Scripts\python.exe"` run FROM your worktree root (pytest.ini sets
  `pythonpath = src`, so your worktree's code is what gets tested).
- Edit ONLY the files your spec lists as yours. If you believe another file must change, do the smallest change, and
  say so loudly in your report. Never edit: `README.md` (FIX78 only), `evidence/FAILURE_LOG.md`, `docs/report_evidence/`,
  `docs/SUBMISSION_REMAINING.md`, `AGENTS.md`.
- New tests go in a NEW file `tests/pytest/test_fix7N_<topic>.py` (avoid merge conflicts in shared test files). Edit an existing
  test only when your fix intentionally changes the behaviour it asserts; list every such edit in your report.
- Red-team attack cases: when your fix makes a case pass, delete its `known_failure:` line (and adjust `expect` only if
  the case was wrong); list the case and its new result.

## Checks before you commit (all from your worktree root)
1. `"D:\Code\0 InterIIT Ethereum\code\.venv\Scripts\python.exe" -m pytest -q --tb=short -p no:cacheprovider` → all pass.
2. `cd evidence\attack_suite_v1 && "D:\Code\0 InterIIT Ethereum\code\.venv\Scripts\python.exe" harness/run_suite.py --validate`
   then `... harness/run_suite.py --out results/fix7N` → 0 fail, 0 error; known_failure count = 23 minus the cases you fixed.
   Every LEG (legitimate) case must still pass: an over-eager fix that refuses honest requests is worse than the bug.
3. Only if you changed anything under `web/`: `npm --prefix web run build` → success.
Delete `evidence/attack_suite_v1/results/fix7N` before committing (results are not committed).

## Commit
One commit on your branch: `git add <your files>` (never `git add -A`), message `FIX7N: <one line>` + a short body listing
the red-team IDs fixed. No push, no merge, no rebase, no branch switch, no stash, no reset.

## Report
Write `docs/surfaced/FIX7N.md` (in your worktree, included in the commit): IDs fixed, what changed (file:function), tests
added, cases now passing, pytest and suite counts, anything NOT fixed and why (becomes a documented limitation), and any
file you touched outside your list. Under 600 words.

## Never
No real keys/seeds, no network to third parties (loopback fakes only), no installs (`pip install`, `npm install`), no
deleting files you did not create, no git operations other than add/commit on your branch.
