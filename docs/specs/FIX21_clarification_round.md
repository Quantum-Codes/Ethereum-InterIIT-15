# FIX21: an unclear request gets a clarification question instead of a refusal

Team decision, 16 Nov. You are implementing one change to a working system. Read this whole file
before touching anything. It is long on purpose: the hard part is not the feature, it is leaving every
other flow exactly as it is.

## 0. Ground rules
- Read `docs/specs/COMMON.md` first. Surfaced file (your notes for the humans): `docs/surfaced/FIX21.md`.
- You may edit: `src/access_layer/front/`, `src/access_layer/app/`, `src/access_layer/bridge/`,
  `web/src/`, `tests/`, `prompts/parts/one_head.txt` and `prompts/parts/one_dag_rules.txt` (then
  regenerate `prompts/one_model.txt` as the exact byte concatenation of those two; a test checks this),
  `prompts/TEST_CASES.md`, `docs/bridge_protocol.md`, `docs/modules/`, `README.md`.
- You may NOT edit: `src/access_layer/dag/`, `policy/`, `tools/`, `screening/`, `visibility/`,
  `webfetch/`, `core/` (unless a new error code must be registered there; say so), `bench/`,
  `evidence/`, `docs/submission/`, `reference_experiments/`, `prompts/two_model_*`,
  `prompts/parts/builder_*`, `prompts/parts/dag_rules.txt`. Another session works in `evidence/`,
  `bench/` and `docs/submission/`; do not touch or commit those.
- You CAN and MUST run the checks yourself, in a loop, until both pass:
  `.venv/Scripts/python.exe -m pytest -q --tb=short` (774+ tests pass before you start; note the exact
  count first) and `npm --prefix web run build`.
  Run ONLY those two commands (pytest may take paths and `-k`). No git, no installs, no deleting
  files, no network.
- Never weaken or delete a check or a test to get a pass. A test that asserts the OLD behaviour
  described in section 1 is rewritten to assert the new behaviour and you list it in your report.
- Do not finish until: the suite passes, the page builds, and you have re-read your own diff once
  looking specifically for behaviour changes outside this feature.

## 1. What happens today (read the code to confirm every line of this before changing it)
- `src/access_layer/front/planner.py`: the planner model answers in one of a few YAML shapes. One of
  them is an error: `action: error`, `error: <code>`, `missing: "<text>"`. The codes are
  `ambiguous_prompt`, `unknown_contact`, `forbidden_flow`, `needs_explicit_steps`. `plan()` turns that
  into a `ModuleError("front.planner", <code>, ...)`.
- `src/access_layer/app/session.py`, `_execute_prompt`: the error ends the run; the page gets a
  `status` with phase `error`.
- The page (`web/src/`) shows the error panel. The user must type the whole request again.
- Separately there is a QUESTION mechanism: `BridgeSession.ask_question(run_id, text, options)` sends
  `{"type":"question","id":"<run>:qN","text":...,"options":[...]}` and the page answers with one of
  the offered options (buttons only). It is used for contact disambiguation, for the plan's own
  `ask_user` yes/no, and for the cloud-planner approval.
- The problem statement the team is judged on requires that the system "asks for clarification when
  important details are missing or conflicting" and that the demo shows a clarification step. A
  refusal is not that.

## 2. What to build
When the planner returns the error `ambiguous_prompt`, the run does not end. The app asks the user the
planner's `missing` text as a question with a FREE-TEXT answer, then plans again from the original
request with the question and the answer appended. At most two clarification rounds per run.

### 2.1 Which errors become questions
- `ambiguous_prompt`: yes.
- `unknown_contact`: NO. It stays a refusal with its existing message (`No contact named "bob" in your
  address book.`). The user cannot fix it by answering; they must use a known contact or an address.
- `forbidden_flow`, `needs_explicit_steps`: NO. They stay refusals.
- A request with an attached document that does not say what the document is (the planner answers
  `ambiguous_prompt` with `missing` about the document, see `docs/specs/FIX12_document_naming.md`):
  yes, it becomes a question like any other `ambiguous_prompt`.
- `plan_failed` (the model produced nothing usable) and every other error: unchanged.

### 2.2 The question shown to the user
- The text is built by CODE from the planner's `missing` string: `I need one more detail: <missing>`
  where `<missing>` has its placeholders rendered back to the user's own values the same way the
  existing `_render_question_for_user` does for contact questions (the user typed those values; showing
  them back is fine). Read that helper and reuse it.
- Before use, the `missing` string must pass these checks, otherwise the run ends with the ordinary
  `ambiguous_prompt` refusal exactly as today (fail closed, no question): it is a single line of at
  most 200 characters after trimming; it contains no `<` or `>` other than known placeholders of the
  current request (the planner already validates placeholders in `missing`; keep that) and no
  `<paste>`, `</paste>`, `<user>`, `</user>`, `<registry>`, `<choice>` or attached-line text; it
  contains no URL and no `0x` followed by 40 hex characters.
- An empty `missing` becomes the fixed question `I need one more detail. What exactly should I do?`.

### 2.3 The answer
- Free text typed by the user, 1 to 500 characters after trimming. The page has a text box for it and
  two buttons, "Answer" and "Cancel request". Cancel ends the run with the existing
  `ambiguous_prompt` refusal and its message.
- No answer within the question timeout: the run ends with the new code `clarification_timeout`,
  message "You did not answer the question in time. Nothing was done."
- The answer is USER-TYPED TEXT and is treated exactly like the request box content: it goes through
  the same secret scanning, injection screening, invisible-character stripping and length rules, and a
  refusal from any of them ends the run with that module's existing error. It may not contain
  `<paste>` marks or the text of the wrapper tags below (refuse with `bad_clarification`).
  A paste into the answer box goes through the SAME paste confirmation dialog as the request box, and
  for this version the pasted text is inserted as plain typed text of the answer (no paste marks in an
  answer; say so in the dialog's line for this box: "Pasted text becomes part of your answer.").
  No attachments on an answer.

### 2.4 Planning again
- The app builds ONE new request text and runs the normal path on it from the start (screening,
  tagging, planning, checks). The text is the original typed request, unchanged, followed by a
  clarification block for each round, in order:

  ```
  <original request text exactly as the user sent it, paste marks included>
  [clarification 1] The assistant asked: "<question as shown to the user>" The user answered: "<answer>"
  ```
  One block per line. Double quotes inside the question or answer are replaced by single quotes before
  insertion. The block is ordinary request text: the tagger masks any address, amount, token or name
  in it like anywhere else, and values that appear only in the answer get the origin `user`.
  The attachments of the original request are passed again unchanged.
- The combined text must still fit the 4,000-character request limit; if it does not, end with
  `request_too_long` and its existing message.
- The planner prompt gets ONE short rule (in `prompts/parts/one_head.txt`, near the description of the
  input): a line starting with `[clarification N]` records a question the assistant asked and the
  user's answer to it; treat the answer as part of the user's request that fills the missing detail;
  do not ask for the same detail again; if the request is still incomplete ask for what is still
  missing. Add one worked example (request "send some ETH to <name_1>", then the clarification line
  with the answer "<amount_1>", then the plan) and add the case to `prompts/TEST_CASES.md`.
  Keep the prompt test that parses the tool table passing; do not touch the tool table.
- Round limit: after the second answered clarification, a third `ambiguous_prompt` ends the run with
  the ordinary refusal, message prefixed "Still unclear after two questions: ".
- The planner model used for the re-plan follows the existing selection rule from scratch (complexity
  score, local first, the cloud approval question if it would escalate). If the user already approved
  the cloud for this run, do not ask that again within the same run.
- NOTHING else is carried between rounds: no model output other than the question text above, no
  transcript of the previous planning turn, no document or web text, no tool result. Write a test that
  inspects the messages given to the planner on the re-plan and asserts they contain only the system
  prompt, the tagged combined request, and the manifest lines.

### 2.5 Wire protocol (smallest possible addition; document it in `docs/bridge_protocol.md`)
- Reuse the `question` message with one new optional field: `"input": "text"`. When present the page
  shows a text box instead of option buttons; `options` is then exactly `["Cancel request"]`.
- The page answers with the existing `answer` message plus a new optional field `"text"`:
  `{"type":"answer","id":"<run>:qN","value":"__text__","text":"<the typed answer>"}`. The server
  accepts `"__text__"` as a value ONLY for a pending question that was sent with `"input":"text"`, and
  requires `text` to be a string of 1 to 500 characters; anything else is rejected exactly as an
  invalid answer is rejected today. `"Cancel request"` is answered as an ordinary option.
- A question WITHOUT `"input"` behaves byte-for-byte as today, on both sides. Add a test for that.
- `BridgeSession` gains `ask_text(run_id, text) -> Optional[str]` returning the typed text, `""` for
  cancel (or a distinct sentinel; your choice, documented), `None` on timeout. `ask_question` is
  unchanged.

### 2.6 Page
- The question card shows the question, a labelled text box ("Your answer", 500-character limit with
  a counter), "Answer" (disabled while the box is empty) and "Cancel request". Enter submits; Shift+Enter
  is not needed (single line is enough; a short multi-line box is fine).
- While a clarification question is open, the run timeline shows the planning phase as waiting on the
  user, with the text "Waiting for your answer", and Stop still works.
- After the answer is sent the timeline goes back through tagging and planning; show the clarification
  in the run view so the user can see what the request now is: under the request, a line
  "You were asked: ... You answered: ..." for each round, as text.
- The "What will be sent" preview and the paste chips of the main box are not affected.
- `explainRunError` gains lines for `clarification_timeout` and `bad_clarification`.
- All existing rules of the page still hold (text only, no storage, keyboard reachable, never colour
  alone, CSP untouched). Read `docs/specs/UI1_react_page.md` hard rules.

### 2.7 What left this computer, logs, and status
- The egress panel (`docs/specs/FIX19_what_left_panel.md`) must list the re-plan's model call like any
  other when it goes to a cloud model, with the combined masked text.
- The local log records that a clarification was asked and answered (round number only, no text).
- `status` messages: phase `planning` may carry `detail.clarification_round: 1|2`.

## 3. Flows that must be provably unchanged (write or keep a test for each)
1. A complete request plans and runs with no question, and the planner receives exactly the same
   messages as before this change (compare against a recorded expectation in the test).
2. Contact disambiguation (`action: ask_user` with options) works as before.
3. The plan's own `ask_user` yes/no question works as before.
4. The cloud-planner approval question works as before, including "no answer is a deny".
5. `unknown_contact`, `forbidden_flow`, `needs_explicit_steps`, `plan_failed` end the run as before
   with the same codes and messages.
6. Stop during a clarification question ends the run cleanly and the page is usable afterwards.
7. A socket disconnect during a clarification question releases the run.
8. Attachments: a request with a document that is clarified once still reaches the document reader
   with the same attachment ids and manifest lines.

## 4. Tests for the feature itself
- `ambiguous_prompt` with a usable `missing` asks a text question; the answer leads to a plan; the run
  completes (app-level test with a fake planner that answers `ambiguous_prompt` first and a plan on
  the second call, asserting the exact combined request text the tagger received).
- Two rounds then success; two rounds then a third `ambiguous_prompt` gives the "Still unclear" refusal.
- Each rejection of a bad `missing` string in 2.2 (too long, multi-line, stray angle bracket, wrapper
  tag text, URL, address) falls back to the ordinary refusal with no question asked.
- An answer containing a seed phrase or private key is refused and appears nowhere (reuse the
  existing no-leak scan helpers in the tests).
- An answer containing an injection-style instruction is screened the way request text is.
- An answer containing an address and an amount: both become placeholders with origin `user`.
- Cancel, timeout, over-length answer, empty answer.
- Protocol: `"input":"text"` round trip; `"__text__"` rejected for a question without `"input"`;
  a `text` field on an answer to a buttons question is ignored or rejected (choose rejected).
- The prompt test: the new example parses and passes the plan check.

## 5. Things you must decide and write down (in `docs/surfaced/FIX21.md`)
- How the question timeout relates to the existing one.
- Anything in the current code that made a clean implementation hard, with file and function.
- Every existing test you rewrote, and why.
- Any place where you believe this change could alter behaviour outside the feature and what you did
  to rule it out.

## 6. When you finish
Print a report: the pytest summary line before you started and at the end; the last line of the page
build; files changed; tests added and rewritten; the list in section 5; anything not done with the
reason. Then stop.
