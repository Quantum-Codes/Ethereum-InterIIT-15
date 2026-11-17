# FIX29: the run-time search-name rule must not refuse coincidences

Read this whole file first, then `docs/specs/COMMON.md`, `docs/specs/FIX28_no_names_in_search.md` and
`docs/surfaced/FIX28.md`. Surfaced file: `docs/surfaced/FIX29.md`.

## Why (the user's words)
"You can check names against the pseudonymized prompt. Thats all the agent ever sees. And we should not
have false refusals else the product becomes useless." And: "if someone from address book but not in
prompt was queried for, it was probably a common name than a leak."

FIX28's run-time rule (`tool.websearch.name_in_query`) refuses a search whose text contains ANY
address-book name or Dict name value as a whole word. With a contact called "Max", the planner's own word
in "max supply of USDC" is refused. That is a false refusal.

## 0. Ground rules
- You may edit: `src/access_layer/dag/executor.py`, `src/access_layer/tools/websearch.py`,
  `src/access_layer/app/session.py` (only to pass the masked prompt text to where the check runs),
  `tests/`, `docs/modules/`. Not: `static_checks.py` (the plan-time rule stays exactly as is), `front/`,
  `prompts/`, `screening/`, `bench/`, `evidence/`.
- Run ONLY `.venv/Scripts/python.exe -m pytest -q --tb=short` (832 pass before) and
  `npm --prefix web run build`, in a loop until both pass. No git, installs, deletions or network.

## 1. New run-time rule (replaces FIX28 rule 1.2)
Refuse the search with `tool.websearch.name_in_query` (same message as today) only when one of these holds:
1.1 Origin: the source string had a `<name_k>` placeholder substituted into it (the value carries a
    `name` placeholder origin through `_resolve_arg`; reuse how embedded values are tracked there). This is
    the FIX28 plan-time case again, enforced by origin rather than by text, for runs where the static
    check is switched off.
1.2 Masking miss: a word or phrase in the source that is an address-book name or a Dict name value ALSO
    appears literally (whole word, case-insensitive) in the masked request text the planner saw (the
    `<user>` block after tagging, including clarification text). A literal name in the masked prompt means
    the tagger missed it, and the planner copied it.
Anything else passes, in particular an address-book name the planner wrote itself that appears nowhere in
the masked prompt ("max supply of USDC" with contact Max: the prompt says `<name_1> supply`, so "max" is
not literally there).
Remove the old "any address-book name anywhere" text match.

## 2. Tests
- Contact Max; plan `websearch("max supply of USDC", "number")`; masked prompt `<user>what is the
  <name_1> supply of <currency_1></user>`: passes, backend called.
- Plan with `websearch("<name_1> news", "text")` run with `check=False`: refused by 1.1, backend never
  called.
- Masked prompt that literally contains "Priya" (simulate a missed mask by giving a Dict name entry
  "Priya" and a prompt text containing "Priya"), query "Priya payment address": refused by 1.2.
- Update FIX28's run-time tests to the new rule; do not delete the leak tests, change only the ones that
  asserted a coincidental refusal, and list each change in the report.

## 3. Report
Print and save to `docs/surfaced/FIX29.md`: pytest before and after, page build last line, files changed,
tests added or changed (with reason), and how the masked prompt reaches the check.
