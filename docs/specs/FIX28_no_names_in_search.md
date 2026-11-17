# FIX28: a contact name never reaches the search provider

Read this whole file first, then `docs/specs/COMMON.md`. Surfaced file: `docs/surfaced/FIX28.md`.

## Why
`websearch(source, type, description?)` sends `source` to a search engine when it is not a URL. Today only
0x addresses are kept out of it (`tools/websearch.py`, `wallet_data_in_question`). The planner sees contact
names as `<name_k>` placeholders and may embed one in a query string ("price Alice charges"), and the
executor substitutes the real name before the tool runs, so the name leaves the computer. The team
decided: a search query may carry only a URL, number, amount or currency the user typed; never a name.

## 0. Ground rules
- You may edit: `src/access_layer/dag/static_checks.py`, `src/access_layer/dag/executor.py`,
  `src/access_layer/tools/websearch.py`, `src/access_layer/app/session.py` (only the user message for the
  new code, if messages are mapped there), `README.md` (only the search-provider row in "who sees what",
  and the duplicate wallet sentence near line 72 noted in `docs/surfaced/FIX26.md`), `tests/`,
  `docs/modules/`. Not: `prompts/`, `front/`, `screening/`, `bench/`, `evidence/`, `docs/submission/`.
- Run ONLY `.venv/Scripts/python.exe -m pytest -q --tb=short` (830 pass before you start) and
  `npm --prefix web run build`, in a loop until both pass. No git, installs, deletions or network.

## 1. Rules
1.1 Plan time (`static_checks.check_dag`): a `websearch` node whose FIRST argument (the source) is a
    string containing a `<name_k>` placeholder, or is a bare `<name_k>`, is refused with code
    `name_in_search_query` (module `dag.static_checks`). Because the planner runs `check_dag` on its
    reply, this is a turn error and the planner retries with the error message; write the message so a
    small model can fix its plan: `websearch source must not contain a name placeholder (<name_k>); search
    without the name or use a URL`. Other placeholder types allowed in a source stay as today (check what
    today allows; do not widen it).
1.2 Run time, defence in depth (`executor.py` where `websearch` args are resolved, or `websearch.py`): after
    substitution, if the source (query or URL query string) contains, as a whole word and case-insensitive,
    any name from the address book (`ctx` has it, or pass it in; find how contacts reach the executor), or
    any Dict entry value of type `name`, refuse with `tool.websearch.name_in_query` before any network call.
    Message to the user: `A contact name cannot be sent to a search engine. Nothing was searched.`
1.3 Not covered, say so in the report: a capitalised name the tagger did not recognise as a name (it is
    not masked and not in the address book), so neither rule can know it is a name.
1.4 What the user sees: normally nothing (the planner re-plans the search without the name). If the
    planner cannot (retries exhausted) the run ends with the planner's existing failure message; if a
    plan reaches run time with a name, the run is refused with the 1.2 message. Make sure the 1.2 message
    is what the page shows (follow how other `tool.*` refusals reach the page).

## 2. README
Reword the search-provider row: the provider receives the search query or URL; 0x addresses and contact
names (address-book names and names the request mentions) are kept out of it; other words of the query
can reach it. Fix the duplicate wallet sentence near line 72 to match FIX26's wallet row.

## 3. Tests
- Plan with `websearch("price of <name_1> services", "number")`: `check_dag` refuses `name_in_search_query`.
- Bare `<name_1>` as source: refused.
- Plan that bypasses the static check (`check=False`) with a source whose substituted text contains an
  address-book name: refused `name_in_query`, fake backend never called.
- Same with a Dict `name` entry value not in the address book: refused.
- Controls that must still work: a URL source; a query with `<amount_1>` / `<currency_1>` / a typed token
  symbol; a query containing a word that merely contains a contact name as a substring (contact "Al",
  query "Algorand price") passes.

## 4. Report
Print and save to `docs/surfaced/FIX28.md`: pytest line before and after, page build last line, files
changed, tests added, the two codes and their messages, what the user sees, the README row as written,
and the limit in 1.3.
