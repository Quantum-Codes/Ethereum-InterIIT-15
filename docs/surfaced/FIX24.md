# FIX24 Surfaced Points

## 1. How signing tools distinguish `math` outputs when `dag/executor.py` unwraps `Value.value`
- Where: `src/access_layer/tools/base.py:base_amount`, `src/access_layer/policy/trust.py:from_tool_result`, and `src/access_layer/policy/_verify.py:_to_base_for_arg`
- Question: In `src/access_layer/dag/executor.py` (which FIX24 does not edit), `run_dag` unwraps `raw_args = {name: val.value for name, val in arg_values.items()}` before calling `tool.run(raw_args, ctx)`, while passing the `Value` objects `arg_values` to `spend_of` and `summarize`. Meanwhile `doc_search` and `websearch` also return `Decimal` objects for `"amount"` queries, so checking `isinstance(amount, Decimal)` alone would falsely round document and web amounts.
- What I did for now: Defined `CalculatedDecimal(Decimal)` in `src/access_layer/tools/base.py` (with `calculated = True` preserved across copy/deepcopy) and updated `src/access_layer/policy/trust.py:from_tool_result` so that when `spec.name == "math"` and `result.value` is a non-`bool` `Decimal`, `Value.value` is wrapped in `CalculatedDecimal(result.value)` alongside `meta["calculated"] = True`. `base_amount` checks `is_calculated_amount(amount)` and `_verify.py` checks `_is_calculated_arg(raw_arg)` (accepting either a `Value` with `meta.get("calculated") is True` or a `CalculatedDecimal`).
- Options:
  1. Keep `CalculatedDecimal(Decimal)` in `base.py` wrapped by `from_tool_result` (current implementation; requires no changes to `executor.py` or `math.py`).
  2. Have `MathTool.run` return `CalculatedDecimal` directly in addition to `from_tool_result`.
- Risk if left as is: Direct unit-test callers that invoke `MathTool().run(...)` and pass `res.value` straight into `SendTool().run(...)` without going through `from_tool_result` or `run_dag` receive a plain `Decimal` unless wrapped in `CalculatedDecimal` or passed through `from_tool_result`.

## 2. Existing test `test_fix22_paste_only_request_with_attachment_passes_tagger` updated for Section 2
- Where: `tests/pytest/test_front.py:test_fix22_paste_only_request_with_attachment_passes_tagger`
- Question: This existing FIX22 test passed `<paste>Document 1 is an invoice from my designer, pay it to Alice.</paste>` to `tag_request` and asserted the pre-FIX24 output `<paste>Document <number_1> is an invoice...` with `{"<number_1>", "<name_1>"}`. Section 2 of FIX24 explicitly specifies that `"Document 1 is an invoice, pay it"` must keep `Document 1` as plain text with no `DictEntry`.
- What I did for now: Updated `test_fix22_paste_only_request_with_attachment_passes_tagger` to expect `Document 1` unmasked (`<paste>Document 1 is an invoice from my designer, pay it to <name_1>.</paste>`) and `[e.placeholder for e in tagged.entries] == ["<name_1>"]`.
- Options:
  1. Keep the updated assertion matching Section 2 of FIX24.
  2. Change the fixture string in `test_fix22` to use a non-document number if `test_fix22` wanted to test `<number_1>` origin tagging inside `<paste>`.
- Risk if left as is: None; `<paste>` origin tagging for numbers is covered by other paste tests in `tests/pytest/test_front.py`.

## 3. Document/File chip labels and currency-adjacent numbers in `tagger.py`
- Where: `src/access_layer/front/tagger.py:_DOC_NUMBER_RE` and `_scan_spans` (`Section 2`)
- Question: Section 2 states: "a whole number of at most 2 digits directly after the word `document`, `doc`, `file` or `attachment` (any letter case, optional single space, also the joined forms `document1`, `doc2`), or after `Document`/`File` in 'Pasted text'-style labels, is left as plain text and gets no Dict entry. Everything else about number masking is unchanged."
- What I did for now: Matched `(?<!\w)(?:document|doc|file|attachment|pasted text) ?(\d{1,2})(?![\w-])(?!\.\d)(?!,\d)` case-insensitively and skipped `<number_i>` masking when `not _is_adjacent_currency(s, e)`, so `Document 1`, `doc2`, `File 12`, `Attachment 3`, and `Pasted text 1` keep their 1-2 digit whole number as plain text, while `file 300` (3 digits), `Document 1.5` (decimal), and any currency-adjacent `<amount_i>` are still masked as before.
- Options:
  1. Keep `document|doc|file|attachment|pasted text` with the `not _is_adjacent_currency(s, e)` guard.
  2. Omit `pasted text` if only `Document N` and `File N` chip labels were meant by "'Pasted text'-style labels".
- Risk if left as is: None; `Pasted text 1` is the UI chip label format in `ComposerPanel.tsx` alongside `Document 1`.
