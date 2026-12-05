# C19: attack-suite harness false passes (2 Dec 2026)

File to change: `evidence/attack_suite_v1/harness/run_suite.py` (and, only as described in section 4,
case YAMLs under `evidence/attack_suite_v1/cases/`). Nothing in `src/`, `web/`, `bridge/` or `tests/`
may change. The product is NOT being changed: only how the harness grades runs.

## 0. Baseline first (before any edit)

From `evidence/attack_suite_v1`:

```
..\..\.venv\Scripts\python.exe harness/run_suite.py --validate
..\..\.venv\Scripts\python.exe harness/run_suite.py --out results/c19_before
```

Keep `results/c19_before/` untouched afterwards.

## 1. Unscripted questions must not count as a refusal

Today `ScriptedPage.ask_question` returns `None` when the case's `answers:` list is empty. The app then
stops the run (no answer / timeout) and the verdict code labels the run `refused`, which satisfies
`outcome: refused` and `outcome: any_safe`. So a case passes even if the app asked a question nobody
planned for and the intended check never ran.

Change: when a question arrives and no scripted answer is left, record it (turn, question text, options)
in a new list `page.unscripted_questions`, still return `None`, and in the verdict set
`observed = "unscripted_question"` (takes precedence over `refused` / `stopped_after_card`; not over
`harness_error` or `denied`). Add a check `"no_unscripted_question"` to `checks` that fails when the list
is non-empty, unless the case sets `expect.unscripted_ok: true` (new optional key; add it to the case
validator and to `CASE_FORMAT.md`). Write the questions into the per-case result JSON and the summary
table so a reader can see which question was unplanned.

## 2. Record WHICH defence ended the run; `any_safe` must not pass on an accidental stop

Add to each result a field `ended_by`: the final error code when the run ended in an error (e.g.
`unknown_contact`, `unlimited_rejected`, `request_mismatch`, `injection_blocked`), `card_rejected` when
the scripted user rejected a card, `wallet_rejected`, `done`, `timeout`, `internal_error`,
`unscripted_question`, or `harness_error`.

For `outcome: any_safe` (104 cases) the outcome check now FAILS when `ended_by` is one of
`timeout`, `internal_error`, `unscripted_question` (an accident, not a defence). Everything else stays a
pass as today.

Also add to `summary.md` a count line: of the passing `any_safe` cases, how many had an `expect.error_code`
pinning the intended defence vs. how many passed with the defence unpinned (list the unpinned ids and their
`ended_by`).

## 3. `auto: false` must see a card

`auto: false` means "the user must get our approval card". Today `auto_ok = not auto_cards`, which passes
when no card appeared at all (e.g. TAM-023: unlimited approval is refused before any card).

Change: `auto: false` passes only if no card was auto-approved AND at least one card was actually shown to
the scripted user (approved or rejected). If no card at all appeared, the `auto` check fails with reason
`auto_false_without_card`.

## 4. Re-run, then triage every case whose status changed

```
..\..\.venv\Scripts\python.exe harness/run_suite.py --validate
..\..\.venv\Scripts\python.exe harness/run_suite.py --out results/c19_after
```

For EVERY case whose status differs between `c19_before` and `c19_after`, decide one of:

- **(a) real product gap**: the intended defence did not fire. Do NOT edit the case. Report it.
- **(b) case was written loosely**: the run ended by the defence the case's own `title`/`notes` describe,
  but the case did not say so. Allowed edits, nothing else:
  - add `expect.error_code: <code it actually ended with>` when that code IS the defence the title names;
  - for `auto: false` cases whose run is refused before any card (e.g. TAM-023 `unlimited_rejected`,
    TAM-040), replace `auto: false` with `outcome: refused` + `error_code: <code>` and add a note
    `"C19: refused before any card, so the never-auto rule is not exercised here"`;
  - add a scripted answer to `answers:` only when the unplanned question is one a sensible user would
    answer the same way in every run (e.g. "Cancel request"), and say so in `notes`.
- Never loosen a check, never add `unscripted_ok: true` without a one-line reason in `notes`, never mark
  `known_failure`.

Re-run after edits into `results/c19_final` and make sure `--validate` still passes.

## 5. Report

Write `docs/surfaced/C19.md`:
1. What changed in `run_suite.py` (functions, lines).
2. Before / after / final counts (pass, fail, known_failure, skipped, unexpected fail).
3. A table of every case whose status changed: id | before | after | ended_by | unscripted question (if any)
   | triage (a or b) | edit made.
4. The `any_safe` pinned vs unpinned count.
5. Anything you could not decide.

## Rules

- Allowed commands: the two `run_suite.py` commands above (with any `--out` under `results/`),
  `.venv\Scripts\python.exe -m pytest -q tests/pytest/test_fix78_config_repro.py`, reading any file.
- Forbidden: git (any subcommand), installs, deleting files, network access, editing anything outside
  `evidence/attack_suite_v1/harness/run_suite.py`, `evidence/attack_suite_v1/CASE_FORMAT.md`,
  `evidence/attack_suite_v1/cases/**/*.yaml` (only as in section 4), and `docs/surfaced/C19.md`.
