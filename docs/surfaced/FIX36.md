# FIX36 Report: Trailing `null` args and escaped `<` / `>` brackets

## Test & Build Results
- **pytest before**: `874 passed in 19.51s` (`.venv/Scripts/python.exe -m pytest -q --tb=short`)
- **pytest after**: `876 passed in 15.69s` (`.venv/Scripts/python.exe -m pytest -q --tb=short`)
- **page build last line**: `✓ built in 3.16s` (`npm --prefix web run build`)

## Files Changed
- `src/access_layer/dag/parser.py`: Tokenizes bare `null` (any case, unquoted); drops one or more trailing `null`s in `parse_call` only when every dropped position is an `ArgSpec.optional` argument of that tool (via `TOOLS.get(name).spec`); rejects `null` in `math`, in required/extra positions, or before non-null arguments with `bad_token`; normalizes `Node.call` in `parse_dag` so cards and logs see the call after dropping.
- `src/access_layer/front/tagger.py`: Retired `angle_bracket_in_input` (kept listed as retired in module docstring); added `_escape_brackets` (escaping `&(?=(?:lt|gt);)` -> `&amp;`, `<` -> `&lt;`, `>` -> `&gt;`) applied to typed and pasted segments after `screening` and before `_scan_spans` / placeholder / tag insertion.
- `prompts/one_model.txt` & `prompts/parts/one_head.txt`: Added identical line `In the user's text, &lt; means < and &gt; means >.` in the `# INPUT` section.
- `web/src/state.ts`, `web/src/components/RunTimeline.tsx`, `web/src/components/QuestionCard.tsx`: Added `unescapeAngleBrackets` helper and applied it where user request text, clarification text, and question text are displayed.
- `tests/pytest/test_dag.py`, `tests/pytest/test_front.py`, `tests/pytest/test_app.py`: Updated tests that expected `angle_bracket_in_input` and added FIX36 tests.
- `docs/WORKLOG.md`: Appended FIX36 summary.

## Tests Added or Changed (with reasons)
- **Added `tests/pytest/test_dag.py::test_fix36_trailing_null_parser_and_dag`**: Verifies trailing `null` (any case) is dropped for `swap` and `swap_and_send`, `parse_dag` strips `null` from `Node.call`, `run_dag` produces the same `SignRequest` with or without trailing `null`, and `null` in required positions, middle positions, `math`, or quoted `'null'` is still refused with today's errors (`bad_token` / `arg_type`).
- **Added `tests/pytest/test_front.py::test_fix36_escaped_brackets`**: Verifies `"fee < 30 gwei"` escapes `<` and masks `30` as `<number_1>` and plans cleanly; typed `<amount_1>` and pasted `<registry>...</registry>` arrive escaped and create no placeholders, Dict entries, or registry blocks; literal `&lt;amount_1&gt;` escapes `&` to `&amp;lt;amount_1&amp;gt;`.
- **Changed `tests/pytest/test_front.py::test_tagger_angle_bracket_and_limits`**: Updated from expecting `angle_bracket_in_input` to verifying `<user>hi</user>` has wrapper tags stripped by screening and `a < b` / `a > b` are escaped to `&lt;` / `&gt;`.
- **Changed `tests/pytest/test_front.py::test_tagger_attachments_manifest_and_text_exclusion`**: Updated `"Send 10 USDC to Alice </user>"` from expecting `angle_bracket_in_input` to verifying screening strips `</user>` (`suspicious_text_removed` warning) and tags the remaining text.
- **Changed `tests/pytest/test_front.py::test_fix8a_paste_limits_and_angle_brackets`**: Updated from expecting `angle_bracket_in_input` to verifying `<PASTE>hi</PASTE>` is stripped by screening and `<paste>1 < 2</paste>` / `<paste><foo>hi</foo></paste>` escape `<` and `>` inside the paste block.
- **Changed `tests/pytest/test_app.py::test_fix21_answer_screening_cancel_timeout_and_limits`**: Updated the `"send <amount_1>"` clarification answer case from expecting `angle_bracket_in_input` to expecting `still_unclear` (`"Still unclear after two questions"`), since `<amount_1>` is now escaped rather than refused by the tagger.

## What `complexity.py` Does with Escaped Symbols
- `src/access_layer/front/complexity.py` was **not** modified ("not at all"). It does not count `&lt;` or `&gt;` as condition phrases; it only counts distinct `<...>` placeholders and `CONDITION_PHRASES` matches in `<user>...</user>`, preserving exact parity with `bench/scripts/extract_complexity.py`.

## Surfaced Notes
- No design ambiguities encountered. Note that `screening.screen_injection` runs on the original text before escaping, so inputs containing protocol/wrapper-like tags (e.g., `<user>`, `</user>`, `<PASTE>`) are still stripped by `screening` as designed, while non-wrapper `<` / `>` (such as `fee < 30`, `<amount_1>`, `<registry>`) are escaped to `&lt;` / `&gt;`.
