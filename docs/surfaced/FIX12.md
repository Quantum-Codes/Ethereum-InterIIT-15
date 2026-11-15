# Surfaced items — FIX12 (`document naming and user explanation`)

## Default MIME when `Attachment.mime` is omitted
- Where: `src/access_layer/front/tagger.py:Attachment` and `_generated_doc_name`
- Question: FIX12 requires the generated attachment name to be `document` + attachment index + extension from its MIME type (`.pdf`, `.txt`, `.md`, `.csv`), while `Attachment` previously only had `(kind, text)` without `mime`. Existing unit tests construct `Attachment(kind="doc", text=...)` without `mime`.
- What I did for now: Added `mime: str | None = None` to `Attachment`. When `mime` is `None` (omitted by callers/existing tests), `_generated_doc_name` defaults to `.txt`. When `mime` is explicitly provided (with optional `; charset=...` parameter), anything other than `application/pdf`, `text/plain`, `text/markdown`, or `text/csv` fails closed with `ModuleError("front.tagger", "unsupported_attachment_type", ...)`. `AppSession._execute_prompt` now forwards `att.mime` when building `Attachment`.
- Options: Require `mime: str` unconditionally on `Attachment` (breaking backward compatibility with existing tests that omit `mime`), or keep optional `mime` defaulting to `.txt`.
- Risk if left as is: Direct callers of `tag_request` that construct `Attachment(kind="doc", text=...)` without `mime` receive `document1.txt` even if the logical source was another format; bridge/app callers always pass `mime`.

## Precedence between `document_needs_explanation` and attachment validation
- Where: `src/access_layer/front/tagger.py:tag_request`
- Question: When a request has attachments and no typed text outside `<paste>` blocks AND an attachment itself has an invalid state (e.g. `> 5` attachments, empty attachment body, `> 200,000` chars, or invalid MIME), which error code takes precedence?
- What I did for now: `bad_paste_block`, `request_too_long`, `angle_bracket_in_input`, and `too_many_attachments` are checked first, then `document_needs_explanation` is checked when `attachments` is non-empty and typed text outside `<paste>` blocks is empty/whitespace, followed by per-attachment validation (`bad_attachments`, `empty_attachment`, `attachment_too_long`, `unsupported_attachment_type`). Both orderings fail closed before any model call.
- Options: Check `document_needs_explanation` before `too_many_attachments`, or check per-attachment body validity before `document_needs_explanation`.
- Risk if left as is: If a user attaches 6 files with an empty text box, `too_many_attachments` is returned instead of `document_needs_explanation`; in the browser UI, the page checks `docs.length > 0 && !typedOutsidePaste` on Run click and catches >5 attachments on Add/Run.

## `doc_search` passed a generated filename (`document1.pdf`) in a DAG
- Where: `src/access_layer/dag/static_checks.py:check_dag` and `src/access_layer/front/planner.py:_validate_turn`
- Question: A planner emitting `doc_search(document1.pdf, ...)` (bare token, modeled after `[attached: document1.pdf (<doc_1>) ...]`) previously failed `dag.parser.parse_call` with `bad_token` (`static_checks` `"grammar"`, and caused an unhandled `ModuleError` at `parse_call` in `front/planner.py` line 319 before `check_dag`), while `doc_search("document1.pdf", ...)` failed with `"arg_type"` instead of `"unknown_attachment"`.
- What I did for now:
  - Kept `dag.parser.parse_call` strict (bare identifiers still fail `parse_call` tests such as `f(a)`).
  - In `dag.static_checks.check_dag`, translated both unquoted `doc_search(documentN[.ext], ...)` parser failures and quoted `doc_search("document1.pdf", ...)` string arg-0 calls into `ModuleError("dag.static_checks", "unknown_attachment", ...)`.
  - Wrapped the pre-check `parse_call` loop in `front/planner.py:_validate_turn` with `try ... except ModuleError: continue` so syntax/attachment errors flow through `check_dag` and trigger planner retry/escalation as `_TurnError` instead of aborting early with `dag.parser`.
- Options: Extend `dag.parser` to accept bare filenames globally (risking loosening strict syntax checks), or restrict `unknown_attachment` to `ToolContext`/runtime only.
- Risk if left as is: Any non-`documentN...` bare identifier in `doc_search` arg 0 still produces `grammar` rather than `unknown_attachment`, while quoted strings and `documentN(.ext)` produce `unknown_attachment`.

## Two-model prompt files not updated (out of FIX12 editable scope)
- Where: `prompts/two_model_1_planner.txt`, `prompts/two_model_2_dag_builder.txt`, `prompts/parts/dag_rules.txt`
- Question: FIX12 explicitly limits prompt edits to the one-model prompt (`prompts/parts/one_head.txt`, `prompts/parts/one_dag_rules.txt`, `prompts/one_model.txt`) and `prompts/TEST_CASES.md`. If the two-model prompts are still used, they do not document `[attached: document1.pdf (<doc_1>) contains ...]` or the `document_needs_explanation` / unexplained-document refusal rule.
- What I did for now: Left the two-model prompts untouched per FIX12 scope.
- Options: Mirror FIX12 prompt wording into `prompts/two_model_1_planner.txt` / `prompts/parts/dag_rules.txt` if two-model prompts remain active.
- Risk if left as is: Two-model planners could remain unfamiliar with the new manifest format if invoked.

## Tests could not be executed in this agent run
- Where: Entire repository (`pytest`, `tsc` / `vitest` / Vite build)
- Question: Shell execution is disabled in this work-package environment (`run_command` forbidden per FIX12 / COMMON rule 8).
- What I did for now: Verified edits against existing assertions by static inspection across `src/access_layer/`, `web/src/`, `prompts/`, and `tests/`.
- Options: Orchestrator executes `.venv/Scripts/python.exe -m pytest -q` (full 708+ test suite) and web typecheck/tests after handoff.
- Risk if left as is: Static inspection cannot substitute for running `pytest` and web build/checks.
