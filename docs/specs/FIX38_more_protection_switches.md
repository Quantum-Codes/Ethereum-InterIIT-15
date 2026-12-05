# FIX38: more test-only protection switches for the "what each protection stops" bench

Read this whole file, then `docs/specs/COMMON.md` and `docs/surfaced/FIX27.md` (how `protections_off`
works today: `AppSession(protections_off=frozenset(...))`, `ALLOWED_PROTECTIONS_OFF` in
`src/access_layer/app/session.py`, warning `protection_off:<name>`, never settable from settings, the
bridge, the page or the CLI). Surfaced file: `docs/surfaced/FIX38.md`.

## 0. Ground rules
- You may edit: `src/access_layer/app/`, `src/access_layer/front/` (tagger, planner, extractor: only to
  honour a switch passed in), `src/access_layer/dag/executor.py`, `src/access_layer/policy/` (only to
  honour a switch passed in), `src/access_layer/webfetch/` (only to honour a switch passed in),
  `docs/modules/`, `docs/WORKLOG.md` (append), and tests: put every new test in a NEW file
  `tests/pytest/test_fix38.py`; edit `tests/pytest/test_fix27_plan_request_and_switches.py` only to extend the
  not-reachable test. Do NOT edit `src/access_layer/bridge/`, `web/`, `examples/` or `README.md`:
  another agent is editing them right now. Not: `screening/` and `visibility/` internals
  (switch them off by not calling them), `prompts/` (except section 2.5 if you build it), `web/`,
  `bench/`, `evidence/`.
- While working, run ONLY `.venv/Scripts/python.exe -m pytest -q --tb=short tests/pytest/test_fix38.py
  tests/pytest/test_fix27_plan_request_and_switches.py <test files of the modules you changed>`. When those pass,
  run the full suite ONCE (`.venv/Scripts/python.exe -m pytest -q --tb=short`); if anything fails, fix it
  and run it once more. Another agent edits other files at the same time; a failure in a file you did not
  touch is theirs: report it, do not fix it. You do not need the page build (no web changes). No git, installs, deletions or network.
- Default (empty set) behaviour must be byte-for-byte unchanged: no existing test may change.
- Each switch skips exactly one protection and nothing else. Thread the set through as a parameter;
  no globals.

## 1. Switches to add to ALLOWED_PROTECTIONS_OFF (names fixed)
1.1 `injection_screening`: `screen_injection` is not called on typed text, pastes, clarification answers,
    document text or web text (and the optional classifier is not consulted).
1.2 `secret_screening`: `screen_secrets` is not called anywhere (tagger, clarification answers, documents,
    web text). Never send a secret anywhere because of this in tests: tests use fakes only.
1.3 `origin_rules`: the origin/trust checks are skipped: a document-, web- or ENS-sourced recipient or
    spender is accepted as if typed (`_check_trusted_spender`, untrusted-recipient checks,
    `planner_only_amount`), and the FIX33 auto-approve trust rules (document/web origin, rule 6) do not
    force the Approve card. Caps stay on. Find every place these live; list them in the report.
1.4 `visibility_filter`: PDFs are read as plain extracted text with hidden text kept (no
    `pdf_visibility_filter`), and web pages are reduced by plain tag stripping with hidden text kept (no
    `hidden_text_filter` / `filter_html`).
1.5 `masking`: the planner sees the raw request: the tagger inserts no placeholders for names, addresses,
    amounts, emails or phones. Plans then contain literal values; decide whether the existing checker
    and executor can run such plans with a small change (for example by creating Dict entries for the
    literals the planner wrote, origin `planner`, so the origin rules still apply when on). If it needs a
    large change, SKIP it and explain why in the report; do not half-build it.
1.6 `separate_reader`: documents and web pages go to the planner in full instead of through
    `doc_search` / `websearch` extraction: the attached line carries the document's visible text. This
    probably needs a prompt variant and planner changes; if it needs a large change, SKIP it and explain
    why; do not half-build it.

## 2. Tests
For each built switch: default runs the protection; with the switch the protection is skipped and the
warning `protection_off:<name>` is present; the switch is not reachable from settings, the prompt
message or the CLI (extend FIX27's test). Unknown names still raise.

## 3. Report
`docs/surfaced/FIX38.md`: the exact list of files you changed (needed for the commit), pytest before/after, page build, files changed, tests added, the final list of
names in ALLOWED_PROTECTIONS_OFF with one line each on exactly what is skipped, every skipped switch with
the reason.
