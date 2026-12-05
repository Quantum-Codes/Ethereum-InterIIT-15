# APP1: prompt box and approvals on the page; app loop

Read `docs/specs/COMMON.md` first; every rule applies, above all rule 7 (surface, do not decide). Then read
`docs/bridge_protocol.md`, `docs/modules/bridge.md`, `docs/modules/dag.md`, `docs/modules/policy.md`,
`docs/modules/runner.md`, `src/access_layer/runner/run.py`, `web/src/main.ts`, `web/index.html`, and
`docs/specs/FRONT1_planner.md` (another agent builds `access_layer.front` in parallel; code against its
"Fixed interface" section exactly and do not create or edit files under `front/`).

## Goal
The user types a request into the page. Python plans it, runs it, and every question and approval happens
on the page. The terminal is for logs only. The wallet's own confirmation stays (it cannot be removed).

## Files you own
- `src/access_layer/bridge/*`, `docs/bridge_protocol.md`, `tests/pytest/test_bridge.py`
- `web/src/main.ts`, `web/index.html`
- `src/access_layer/app/__init__.py`, `app/__main__.py`, `app/session.py` (create), `tests/pytest/test_app.py`
- `examples/app_settings.json` (create)
- `docs/modules/app.md` (create), update `docs/modules/bridge.md`, `docs/surfaced/APP1.md`
Do not edit `runner/`, `dag/`, `policy/`, `tools/`, `core/`, `front/`. `runner` keeps working unchanged.

## Protocol additions (all carry `"v":1`; same size limit, token and Origin checks as today)
page -> server
- `{"type":"prompt","id":"<client id>","text":"..."}`: accepted only when a wallet `hello` is current and no
  run is active; otherwise the server answers with `status` phase `error` (`not_connected` / `busy`).
- `{"type":"answer","id":"<question id>","value":"<one of the offered options>"}`
- `{"type":"stop","id":"<run id>"}`: user abandons the active run.
server -> page
- `{"type":"status","run":"<run id>","phase":"tagging|planning|checking|running|done|error","detail":{...}}`
  `detail` for `planning` done: the DAG as a list of `{id, type, call, parents}`; for `running`: one node's
  `{id, status, output|error}`; for `done`: final table; for `error`: `{module, code, message}`.
- `{"type":"question","id":"<run id>:q<n>","text":"...","options":["...","..."]}`: the page shows the text
  and one button per option; no free-text field. Used for `ask_user` (options `yes`,`no`), for contact
  choice in preflight and in planning.
- existing `request` / `cancel` unchanged on the wire.
Server side: an answer whose value is not one of the offered options, or whose id is unknown or already
answered, is dropped. Questions and requests are serialised with each other: one thing on screen at a time.
A question times out like a request does (same timeout, `cancel` sent, treated as no answer).

## Page
- A text box and a Run button, enabled only when the wallet is connected and no run is active. Stop button
  while a run is active.
- A run panel: the phase, the planned DAG as a plain list (id, call, parents), and each node's status as it
  arrives. View only.
- Questions: text plus option buttons.
- Signing requests: as today (summary, `[UNTRUSTED]` marking, sources, raw request, Approve / Deny). This
  Approve click IS the in-app approval. Exception: when `display.summary.auto_approved` is true the page
  shows the "Auto-approved by session policy" badge and hands the request to the wallet without a click.
  If the page today already behaves differently for auto-approved requests, keep the code's behaviour and
  surface the difference instead.
- `textContent` only, never `innerHTML`. No remote hosts added to the CSP. Nothing typed is stored in
  `localStorage` or the URL.

## App loop (`python -m access_layer.app --settings examples/app_settings.json`)
`app_settings.json`: `{"rpc": "http://127.0.0.1:8545", "address_book": "<path>", "policy": "<path>",
"llm": {"base_url": "...", "model": "...", "api_key_env": "ACCESS_LAYER_LLM_API_KEY"}}`. Reuse the runner's
loaders and checks for rpc (loopback only), address book and policy; import them from `access_layer.runner`
(its public names only). The API key is read from the environment variable named in the file, never from
the file itself; a key found inside the settings file -> `ModuleError("app", "key_in_settings_file")`.
Missing variable when `base_url` is not loopback -> `missing_api_key`. The key is never printed, logged or
sent to the page. Default example values: `base_url`
`https://generativelanguage.googleapis.com/v1beta/openai`, `model` `gemini-flash-latest`.

1. Start the bridge, print the page URL, wait for `hello`. Then loop forever over prompts, one run at a time.
2. For each `prompt`: new run id; `status tagging` -> `front.tag_request`; `status planning` ->
   `front.plan(tagged, address_book, llm, choose)` with `choose` implemented as a page `question`;
   send the DAG; `status running` -> `run_dag` with static checks and preflight on (never `check=False`),
   `submit` = the bridge, `ask_user` and preflight `choose` = page questions.
3. Approval: the executor's `approve` callback returns `True` without asking, because the page's Approve
   click on the `request` is the approval. A page Deny arrives as result status `rejected`. Verify by
   reading `dag/executor.py` and by a test that a `rejected` result cancels the WHOLE run (no later signing
   node is submitted, status `denied` or equivalent). If the executor does not do that today, do NOT work
   around it: keep the terminal-free flow, mark the test `xfail` with the reason, and put it first in the
   surfaced file.
4. Chain or account change (`hello` with different values) during a run cancels the run (`wallet_changed`).
   The account and chain id used for a run are the ones current when its prompt arrived.
5. Every failure of a run is caught, sent as `status error`, the run is forgotten in the bridge, and the
   loop continues. `stop` cancels the active question/request and ends the run the same way.
6. Per-node progress: `run_dag` returns only at the end (see `docs/surfaced/RUN1.md` #2). Send what can be
   known live (questions, requests, results from `submit`) and the full table at `done`. Do not edit the
   executor; surface it.
7. The model transcript (`PlanResult.transcript`) is written to the terminal log only. Dict values are
   never sent to the model (that is `front`'s rule) and never logged at INFO level.

## Tests
`tests/pytest/test_bridge.py`: each new message type, drop rules, serialisation of question vs request, timeout.
`tests/pytest/test_app.py` (fake bridge, fake `front` functions injected, `FakeRpc`): prompt -> statuses in order ->
done; planner error -> `status error` and the loop accepts the next prompt; busy; not connected; deny
cancels the run; stop; wallet change mid-run; key in settings file rejected; key never appears in any
message sent to the page or any log record (capture logging).
Session logic must take its parts (bridge, tagger, planner, llm, rpc) as arguments so tests inject fakes.

## Surface in `docs/surfaced/APP1.md`
Anything in the executor, runner or front interface that does not fit; every place you had to choose how
the page shows something; what you could not test without a browser.
