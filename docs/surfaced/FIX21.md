# FIX21 — Surfaced Notes: Clarification Round on `ambiguous_prompt`

## 1. Where the combined request is formed and how a second round stacks on the first

- **Location**: `AppSession._execute_prompt` in `src/access_layer/app/session.py` (`clarification_lines: list[str]`, `round_num`).
- **Mechanism**:
  - Round 0 tags `prompt.text` (preserving any `<paste>...</paste>` blocks and `front_attachments`) and calls `plan()`.
  - When `plan()` raises `ModuleError("front.planner", "planner_error", ...)` with `details["error"] == "ambiguous_prompt"`, `AppSession` validates `details["missing"]` via `build_clarification_question(missing, tagged.entries)` (`src/access_layer/front/planner.py`) and asks the user over the bridge via `bridge.ask_text(run_id, question_text)`.
  - Once the user's answer passes length, wrapper-tag, secret, and injection checks, double quotes (`"`) in both the question and answer are replaced with single quotes (`'`) and newlines are collapsed to single spaces so each round is strictly one line:
    ```text
    <original request text exactly as the user sent it, paste marks included>
    [clarification 1] The assistant asked: "<question 1>" The user answered: "<answer 1>"
    ```
  - If Round 1's re-plan still raises `ambiguous_prompt`, Round 2 appends a second line after `[clarification 1]`:
    ```text
    <original request text exactly as the user sent it, paste marks included>
    [clarification 1] The assistant asked: "<question 1>" The user answered: "<answer 1>"
    [clarification 2] The assistant asked: "<question 2>" The user answered: "<answer 2>"
    ```
  - Each re-plan runs `tag_request` and `plan` from scratch on `combined_text` with the original `front_attachments`; no partial lookup state or planner transcript is carried over between rounds. If Round 2 still raises `ambiguous_prompt`, no third question is asked and the run ends with `planner_error` prefixed `"Still unclear after two questions: "`.

## 2. How placeholders inside `missing` are rendered and what happens when `missing` fails validation

- **Rendering**: `build_clarification_question(missing, entries)` in `src/access_layer/front/planner.py` reuses `render_question_for_user` (`_render_question_for_user`) to substitute known `<type_i>` placeholders from the current `TaggedRequest.entries` back to their original user-facing strings, producing `"I need one more detail: <rendered missing>"` (or `"I need one more detail. What exactly should I do?"` when `missing` is empty after trimming).
- **Validation & fail-closed behaviour**: Before rendering, `build_clarification_question` checks that `missing` is a single line (`\n` and `\r` absent), at most 200 characters after trimming, contains no `<paste>`, `</paste>`, `<user>`, `</user>`, `<registry>`, `</registry>`, `<choice>`, `</choice>`, `[attached:`, or `[clarification` substrings, contains no `http://`/`https://` URL and no `0x` + 40 hex character address, and contains no `<` or `>` other than known placeholders in `entries`. If any check fails, `build_clarification_question` returns `None`, no question is sent to the page, and `AppSession` re-raises the ordinary `ambiguous_prompt` `ModuleError` immediately.

## 3. How the answer is screened and why its values get `user` origin

- **Screening**: In `AppSession._execute_prompt` (`src/access_layer/app/session.py`), the answer returned by `bridge.ask_text` is stripped of invisible/control characters via `strip_request_chars`, trimmed, checked to be 1..500 characters (`bad_clarification`), checked to contain no `<paste>` marks or wrapper tags (`<user>`, `<registry>`, `<choice>`, `[clarification`, `[attached:`, etc. -> `bad_clarification`), and screened with `screening.screen_secrets(..., source="user")` (`secret_in_request`) and `screening.screen_injection(..., source="user", classifier=...)` (`injection_blocked`).
- **Why values get `user` origin**: The `[clarification N] ...` line is appended outside any `<paste>...</paste>` block in `combined_text` and passed to `tag_request`. Because `tag_request` treats all segments outside `<paste>...</paste>` as user-typed segments (`is_paste == False`), every address, amount, currency, ENS name, URL, or contact name in the answer is scanned in a non-paste segment, added to `typed_keys`, and assigned `origins={"user"}` in sequence after the placeholders of the original request. On the browser page (`QuestionCard.tsx`), pasting into the answer input opens `PasteConfirmDialog` with `"Pasted text becomes part of your answer. Read all of it before you accept."` and inserts the confirmed text as plain typed text of the answer.

## 4. What happens to a cloud-approval decision from round 1 during round 2

- In `AppSession._execute_prompt`, `cloud_approved_for_run` starts as `False` for each run. When `_confirm_cloud` asks `"Use the cloud model for this request?"` and the user clicks `"Approve"`, `cloud_approved_for_run` is set to `True`. If a subsequent clarification round in the same run also routes or escalates to the cloud planner, `_confirm_cloud` sees `cloud_approved_for_run is True` and returns `True` immediately without prompting the user a second time. When a new run begins, `cloud_approved_for_run` is fresh again.

## 5. Additional Section 5 Notes

- **How the question timeout relates to the existing one**:
  - `BridgeSession.ask_text` (`src/access_layer/bridge/adapter.py`) reuses the same `self.timeout` (`DEFAULT_REQUEST_TIMEOUT_SECONDS = 300` seconds) and `BridgeServer.question(..., timeout=self.timeout, input="text")` mechanism as `BridgeSession.ask_question`. When `BridgeServer.question` times out, it sends `{"v": 1, "type": "cancel", "id": wire_id}` to the browser page so the open question card closes immediately, and `BridgeSession.ask_text` returns `None`. `AppSession._execute_prompt` maps `None` from `ask_text` to `ModuleError("app", "clarification_timeout", "You did not answer the question in time. Nothing was done.")`, whereas button-question timeouts on `ask_question` continue to map to `"no"` (for `ask_user`), `None` (for contact disambiguation -> `no_choice`), or `False` (for cloud approval -> `cloud_declined`).
- **Anything in the current code that made a clean implementation hard (with file and function)**:
  - `src/access_layer/front/planner.py` (`_validate_turn`): Previously, `_validate_turn` ran `_check_known_placeholders(missing, entries_by_ph, attachment_ids=attachment_ids)` on `action: error` turns and raised `_TurnError` when `missing` had an unknown placeholder, causing `_call_with_retry` to retry and then fail with `plan_failed` (and escalate to cloud if configured) instead of surfacing the `ambiguous_prompt` error to `AppSession` where `build_clarification_question` rejects the invalid `missing` and falls back to the ordinary `ambiguous_prompt` refusal. Fixed by catching `_TurnError` from `_check_known_placeholders` when `code == "ambiguous_prompt"` and raising `ModuleError("front.planner", "planner_error", ...)` directly.
  - `src/access_layer/front/tagger.py` (`_scan_spans`): The generic `_NUM_RE` number scanner would have matched `1` or `2` inside the `[clarification 1]` / `[clarification 2]` prefix and replaced it with `[clarification <number_1>]` while adding a spurious `<number_1>` `DictEntry`. Fixed by skipping `_NUM_RE` spans that fall inside `[clarification 1]` or `[clarification 2]` (`_CLARIFICATION_MARKER_RE`).
  - `tests/pytest/test_front.py` (`_assert_no_entry_values_in_transcript`) and `tests/pytest/test_egress.py` (`test_app_cloud_planner_done_carries_masked_messages_and_safe_log`): Those tests assert that no `DictEntry.value` (such as `"Alice"` or `"ETH"`) appears in any transcript message, including the `system` prompt (`prompts/one_model.txt`). Using placeholders (`<currency_1>`, `<name_1>`, `<amount_1>`, `<crypto_address_1>`) in the `Clarification example:` block in `prompts/parts/one_head.txt` (matching the existing `Paste example:` right above it) kept the system prompt completely free of literal contact/token values.
- **Every existing test rewritten, and why**:
  - None. Zero existing tests were rewritten or modified; all 780 pre-existing tests pass unchanged.
- **Any place where this change could alter behaviour outside the feature and how it was ruled out**:
  - `src/access_layer/front/tagger.py` (`_scan_spans`): Skipping `_NUM_RE` matches inside `[clarification 1]` / `[clarification 2]` could only affect inputs containing literal `[clarification 1]` or `[clarification 2]`, which are forbidden in user-typed clarification answers and only generated by `AppSession` for clarification rounds.
  - `src/access_layer/bridge/server.py` (`question` and `_on_message`): The `"input": "text"` field is omitted when `input is None`, and `"__text__"` or any `"text"` field on an `"answer"` message is strictly rejected when the pending question was not opened with `input="text"`. Verified by `test_fix21_bridge_input_text_roundtrip_and_validation` and all existing bridge tests.
  - `src/access_layer/app/session.py` (`_execute_prompt`): The clarification loop only activates when `exc.code == "planner_error"` and `exc.details.get("error") == "ambiguous_prompt"`. All other error codes (`unknown_contact`, `forbidden_flow`, `needs_explicit_steps`, `plan_failed`, `too_many_turns`) re-raise immediately on the first check.
