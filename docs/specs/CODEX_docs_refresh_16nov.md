# Documentation refresh, 16 Nov (for the Codex agent)

Two earlier agents were given this work in two briefs and were cut off when their credits ran out.
Do both briefs, with the adjustments below. Read them in full first:
- `docs/specs/DOCS_refresh_16nov_readfirst.md` (the page `../READ_FIRST.html`)
- `docs/specs/DOCS_refresh_16nov_repo.md` (README, module docs, DECISIONS_NEEDED, `../Solution breakdown.md`)
Paths in those briefs are relative to this folder (`code/`); the project root is one level up.

## Adjustments
1. **READ_FIRST, section 0 is already done.** The first agent rewrote section 0 ("Do these next") into
   seven cards before it stopped. Check those cards against the sources and correct anything wrong,
   but do not rewrite them. Then do the REST of that brief: items 3 to 7 (decisions, questions with a
   collapsed "Settled" group, the "Not verified" section, counts and dates).
   Backup of the page before any of today's edits: `docs/agent_logs/READ_FIRST_before_16nov_refresh.html`.
2. **The repository brief has not started.** Do all of it.
3. Do the READ_FIRST work first, then the repository work.
4. Never touch section "E. Evidence and submission" of the page: another session owns it.
5. The current verified state: 799 tests pass, the page builds, last code commit `fcd1031`.

## Commands you may run
Only these: `.venv/Scripts/python.exe -m pytest -q --tb=short` and
`.venv/Scripts/python.exe docs/agent_logs/check_readfirst.py`. Read files freely. No git, no installs,
no deletions, no network. Do not edit source code, tests, prompts, `docs/specs/`, `docs/WORKLOG.md`,
`evidence/`, `bench/`, `docs/submission/`.

## When you finish
Write a short report to `docs/agent_logs/CODEX_docs_refresh_report.md`: per file, what you changed;
questions moved to Settled (by number); the final pytest line and the check script's output; anything
you could not confirm. Then print the same report.
