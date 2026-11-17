# FIX30: ask before a web search that contains a contact's name

Read this whole file first, then `docs/specs/COMMON.md`, `docs/surfaced/FIX28.md`, `docs/surfaced/FIX29.md`.
Surfaced file: `docs/surfaced/FIX30.md`.

## Why
FIX28's plan-time rule refuses a `websearch` source containing `<name_k>` (`dag.static_checks.
name_in_search_query`). The tagger masks address-book names case-insensitively as whole words, so with a
contact called Max, "search the max supply of USDC" reaches the planner as `<name_1> supply` and the only
possible plan is refused. The user decided: "ask first is good". Instead of refusing, ask the user.

## 0. Ground rules
- You may edit: `src/access_layer/dag/static_checks.py`, `src/access_layer/dag/executor.py`,
  `src/access_layer/front/planner.py` (only how this one check is treated in the turn validation),
  `src/access_layer/app/session.py`, `src/access_layer/bridge/` (only if the question needs it),
  `src/access_layer/tools/websearch.py`, `web/src/` (only if the question needs page support), `tests/`,
  `docs/modules/`. Not: `prompts/`, `screening/`, `tagger.py`, `bench/`, `evidence/`.
- Run ONLY `.venv/Scripts/python.exe -m pytest -q --tb=short` (833 pass before) and
  `npm --prefix web run build`, in a loop until both pass. No git, installs, deletions or network.

## 1. Behaviour
1.1 The planner no longer gets `name_in_search_query` as a turn error: a plan whose `websearch` source
    contains `<name_k>` is accepted by the planner's validation (keep every other check). A bare `<name_k>`
    as the whole source stays refused as today (`arg_type`); only the embedded form is asked about.
1.2 After planning and before execution (`app/session.py`, next to the plan-against-request check), for
    each distinct contact name embedded in a `websearch` source, ask ONE yes/no question, reusing the
    existing yes/no question path the app already uses (the cloud-consent question, or `ask_question` with
    two options; read how they reach the page and pick the one the page already renders):
    `<Name> is one of your contacts. Search the web for the word "<word as the user typed it>" anyway?`
    Options `Search anyway` / `Don't search`. The word shown is the user's original text for that
    placeholder (from the Dict entry), never anything a model wrote.
1.3 Yes: those `websearch` nodes are marked consented (a set of node ids passed to `run_dag`, e.g.
    `search_name_consent=frozenset({...})`); the executor's `check_dag` and the run-time rule 1.1 from
    FIX29 allow the substitution for exactly those nodes and no others. The egress panel shows the query as
    usual.
1.4 No, or no answer (timeout / cancel): the run is refused before anything runs with a new code
    `app.search_name_declined` and the message `Nothing was searched or sent: the search would have
    included your contact's name.`
1.5 Preview runs ask too (the search is a read step and runs for real in preview).
1.6 With `protections_off` containing `static_checks`, behaviour is unchanged from FIX29 (the run-time rule
    still refuses an unconsented substitution).
1.7 FIX29's run-time rule 1.2 (masking miss) is unchanged.

## 2. Tests
- Contact Max; plan `websearch("<name_1> supply of USDC", "amount")`; scripted answer yes: search runs
  with "max supply of USDC" (the user's casing), question text exactly as in 1.2.
- Same with answer no: refused `search_name_declined`, backend never called, nothing signed.
- Timeout: refused the same way.
- Two searches with the same name: one question. Two different names: two questions.
- A consented node does not make a second, unconsented search with a name pass.
- Bare `<name_1>` source: still refused (`arg_type`), no question.
- Preview run asks.
- Update FIX28 tests that expected the planner turn error for the embedded form; list each change.

## 3. Report
Print and save to `docs/surfaced/FIX30.md`: pytest before and after, page build last line, files changed,
tests added or changed, exactly how the question reaches the page (method, payload, options, what a
scripted yes and no look like), the refusal code, whether `AppSession` accepts an address book per run or
per construction (and from where), anything not done and why.
