# FIX23: attachment and paste numbering on the page; a configurable model timeout

Two small fixes from the hand test of 16 Nov. Read this whole file first and change nothing else.

## 0. Ground rules
- Read `docs/specs/COMMON.md`. Surfaced file: `docs/surfaced/FIX23.md`.
- You may edit: `web/src/`, `src/access_layer/app/` (settings loading and where models are built),
  `src/access_layer/front/llm.py` only if needed, `tests/`, `examples/app_settings.json`,
  `examples/app_settings.cloud.json`, `README.md`, `docs/modules/`.
  Do not edit anything else. Another session works in `evidence/`, `bench/`, `docs/submission/`.
- You CAN and MUST run the checks yourself in a loop until both pass:
  `.venv/Scripts/python.exe -m pytest -q --tb=short` (796 pass before you start) and
  `npm --prefix web run build`. Run ONLY those two commands. No git, installs, deletions or network.
- Never weaken or delete a check or a test to get a pass.

## 1. The page's labels must match what the server calls each attachment
The server names attachments by their POSITION in the `attachments` array of the prompt message: the
first is `document1.<ext>` / `<doc_1>`, the second `document2` / `<doc_2>`. The page labels each file
with a counter that only ever goes up (`nextDocNum` in `web/src/state.ts`): attach a file, remove it,
attach another, and the page says "Document 2" while the server and the planner call it document1. A
user who then types "Document 2 is an invoice" refers to a document the planner does not have.
- Label documents by their current position: the first file in the list is always "Document 1", the
  second "Document 2". Removing a file renumbers the rest. Remove `nextDocNum` if nothing else needs it.
- The hint under the attachment list and any other place that shows a document number uses the same
  position-based number.
- Pastes: the paste chips say "Pasted text N" with an ever-increasing counter (`nextPasteNum`). Pastes
  are not numbered on the wire, so this is only a label, but make it positional as well ("Pasted text
  1" is always the first remaining paste) so the two lists behave the same. Keep each paste's internal
  id stable (it is used to track its position in the text); only the displayed number changes.
- Confirm in your report that a removed file is NOT sent (read how the attachments array is built in
  `web/src/state.ts` / `bridge.ts`) and that a removed paste's text is not sent.
- "Start over" and a finished run already reset these lists; keep that.

## 2. The model call timeout is a setting
`front/llm.py` `make_llm(..., timeout=60)` and `app/__main__.py` builds the models without passing a
timeout, so every model call is cut off after 60 seconds. On the user's laptop a local 4B model takes 33
to 42 seconds for an ordinary plan, and one request ended with `timeout` after exactly 60 seconds.
- Add an optional `timeout_seconds` to each of `llm` and `cloud_llm` in the settings file (a number from
  5 to 900). Default when absent: 180 for `llm`, 60 for `cloud_llm`. Pass it to `make_llm`. A bad value
  is the settings loader's existing config error.
- Add `"timeout_seconds": 180` to `llm` in `examples/app_settings.json` and to `llm` in
  `examples/app_settings.cloud.json`, and `60` to its `cloud_llm`. Document it in the README's settings
  section in one sentence.
- The page's own waits are not affected. Check that no server-side wait that covers planning (for
  example a timeout on the whole run, or the page's own expectations while the phase is "planning") is
  now shorter than 2 x 180 seconds plus the question time; report what you found and change nothing
  there unless a test proves a conflict.
- `explainRunError`: if the model timeout code reaches the page, its line should say "The model took too
  long to answer (more than the configured timeout). Try again, or raise timeout_seconds in the
  settings file."

## 3. Report
The pytest line before and after, the last line of the page build, files changed, tests added, your
findings for section 1's two confirmations and section 2's wait check, anything not done and why.
