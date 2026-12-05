# FIX40: optional `show` flag on plan nodes

Team lead, 29 Nov 2026. Builds on FIX39 (commit `8b2b458`; read `docs/specs/FIX39_chat_messages_and_answers.md`
and `src/access_layer/app/messages.py` first). FIX39 shows a message for every signing step and for every
non-signing step whose result nothing else uses (the "end of branch" rule). That rule is a guess: it
cannot show a value that also feeds a later step ("tell me my balance, then send half to Alice": the
balance feeds the math, so it is hidden). The flag lets the planner add exactly those values; the
end-of-branch rule keeps working as before.

## 1. The field

- `Node` (`src/access_layer/dag/models.py`) gets an optional `show`: `true`, `false` or absent. It must be a
  real boolean: reject strings like "yes" or "true" and numbers with the existing `bad_node` error (use
  pydantic `StrictBool`, `Optional[...] = None`). Absent means "not set".
- The parser and the planner turn validation accept it on any node type (tool, math, cond). No other new
  keys are allowed (if the planner currently ignores unknown node keys, keep that behaviour unchanged
  for other keys; just make `show` a real field).
- The executor, static checks, policy and every signing path IGNORE the flag. It must never change what
  runs, what is checked or what is signed.

## 2. Which steps get a message (`messages.py`) -- the lead's four rules

Each step gives AT MOST ONE message (no duplicates whatever combination of rules applies).
1. A signing step always gets its action sentence (as in FIX39). `show` on a signing step changes
   nothing; `show: false` does NOT hide it.
2. The FIX39 end-of-branch rule ALWAYS applies, flag or no flag: a non-signing step that ran successfully
   and whose result nothing else uses gets an answer message. (The lead tested: unwired "safety" reads do
   not occur in practice, so no flag-only mode and no fallback switching.)
3. `show: true` ADDS an answer message for a non-signing step that feeds later steps (e.g. the balance in
   "tell me my balance, then send half to Alice"). If the step is already shown by rule 1 or 2, nothing
   extra is added. `show: false` is accepted and behaves exactly like an absent flag (it hides nothing).
4. The FIX39 display-only `check_registry(<name_k>)` leaf for contact questions stays as built (shown by
   rule 2).
`cond` and `ask_user` steps never get a message, even with `show: true`. Order stays the run order.

## 3. Prompt (`prompts/one_model.txt` and the matching parts files FIX39 edited)

- Document `show` in the node format: optional; "add `show: true` to a node whose value the user asked
  to see when that value is also used by a later step; omit it otherwise" (do not teach `show: false`).
- Add one example: "tell me my balance, then send half of it to <name_1>" ->
  `get_bal` with `show: true`, then `math`, then `send` (no flag needed on the send).
- Do not add `show` to the FIX39 contact examples (rule 2 already shows the leaf).
- Keep the prompt change small; do not reword unrelated rules.

## 4. Tests to write FIRST (new file `tests/pytest/test_fix40_show_flag.py`)

1. Parser: `show: true` / `show: false` / absent parse; `show: "yes"`, `show: 1`, `show: null`-as-string
   are rejected with `bad_node` (decide `show: null` = absent, and test it).
2. "Balance then send half": `get_bal(show: true) -> math -> send` gives exactly two messages, the
   balance answer then the send action.
3. A plan with no flags behaves exactly as FIX39 (re-run the FIX39 message tests unchanged).
4. `show: false` on an unused leaf -> the leaf is STILL shown (behaves like no flag).
5. No duplicates: `show: true` on a signing step and on an unused leaf -> one message each (never two for the same step).
6. `show: false` on a send -> the send action is still shown.
7. `show: true` on a `cond` node -> no message.
8. The flag never changes execution: run the same plan with and without flags and assert
   `report.order`, `report.status` and the submitted signing requests are identical.
9. Planner turn validation accepts a dag containing `show` (fake LLM, as in `tests/pytest/test_fix39_messages.py`).
10. Prompt file contains the balance-then-send example with `show: true`.
All FIX39 tests must keep passing unchanged.

## 5. Checks

```
.venv/Scripts/python.exe -m pytest -q --tb=short     # 982 pass before FIX40
npm --prefix web run build
cd evidence/attack_suite_v1 && ../../.venv/Scripts/python.exe harness/run_suite.py --validate && ../../.venv/Scripts/python.exe harness/run_suite.py --out results/after_fix40
```
Compare every attack case with `results/before_fix39` (identical on 29 Nov after FIX39): every case
must keep its status and outcome.

## 6. Rules

- Edit only `src/access_layer/**`, `prompts/**`, `tests/pytest/test_fix40_show_flag.py`, `README.md` (one sentence
  in the FIX39 paragraph about `show`), and your report `docs/surfaced/FIX40.md`.
- Do NOT edit `bench/` (the planner benchmark grammar `dag.gbnf` / `dag.schema.json` and references will be
  updated by the benchmark owner; list in your report exactly what they need to change), `web/`,
  `evidence/`, other tests, git, installs, network, or delete files you did not create.
- Report: files changed, test count before/after, attack suite case by case, what the bench owner must
  change, anything not done.
