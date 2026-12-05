# WP6A: `doc_search` tool, `websearch` description, validation of `currency` and `amount_sum`

Read `docs/specs/COMMON.md` first; every rule applies, above all rule 7 (surface, do not decide).
Surfaced file: `docs/surfaced/WP6A.md`. Then read `src/access_layer/tools/websearch.py`,
`src/access_layer/webfetch/validate.py`, `src/access_layer/core/contracts.py`, `tests/pytest/test_websearch.py`.

Another agent (WP6B) is working in parallel on the other files in `tools/` and on `core/abi.py`. Do not
touch them.

## Background
The planner model never reads attached documents or pasted text. It sees only an id per attachment
(`<doc_1>`, `<paste_1>`) and plans `doc_search` nodes. At run time `doc_search` hands ONE attachment's text
to a local extractor model, then deterministic code checks the answer really occurs in that text. This is
the same pattern `websearch` already uses for web pages.

## Files you own (touch nothing else)
- `src/access_layer/core/contracts.py` (only the changes listed below)
- `src/access_layer/tools/doc_search.py` (new)
- `src/access_layer/tools/websearch.py`
- `src/access_layer/webfetch/validate.py`
- `tests/pytest/test_doc_search.py` (new), `tests/pytest/test_websearch.py`
- `docs/modules/tools.md` (add a `doc_search` section and update `websearch`; leave other sections alone)

## Decided behaviour

### 1. `core/contracts.py`
- `ToolContext` gains `attachments: dict[str, str] = field(default_factory=dict)`: attachment id, written
  exactly `<doc_1>` or `<paste_1>` with the angle brackets, mapped to the visible text of that attachment.
- Update the comment that lists the accepted-kind vocabulary: add `"doc"` and `"paste"` (an attachment id),
  `"number"`, `"url"`, and `output:<tool>:<type>` for `websearch` and `doc_search`.
- Nothing else changes in this file. `ctx.extract` keeps its signature `(text, type, question) -> str`.

### 2. `webfetch/validate.py`
`validate_answer(answer, qtype, page_text, tokens=None)` gains two types. The existing four types keep their
exact behaviour and error codes.
- `currency`: the answer, stripped, must be a symbol in `tokens` (a `TokenList`; if `tokens` is `None` use
  `default_token_list()`), compared case-insensitively, and must occur in `page_text` as a whole word in any
  case (not as part of a longer word: `USDC` does not match `USDCx`). Returns the canonical symbol as the
  token list spells it. Not in the list -> `bad_answer`; not in the text -> `not_in_page`.
- `amount_sum`: the answer is one amount per line (blank lines ignored). At least 1 and at most 50 lines
  (`bad_answer` otherwise). Each line must pass the existing `amount` validation against `page_text`. In
  addition, an amount listed N times in the answer must occur at least N times in `page_text` as a
  standalone number (not as part of a longer number: `50` does not match inside `150` or `50.5`);
  otherwise `not_in_page`. Returns `{"total": Decimal, "items": list[Decimal]}` where `total` is the exact
  `Decimal` sum computed by code. The model never supplies the total.
- If the existing `amount` check has a different idea of "appears verbatim" than the standalone-number rule
  above, do not change the `amount` check; surface the difference.

### 3. `tools/doc_search.py`
`doc_search(source, type, description)`: `exec_class="read"`, `output_trusted=False`.
- `ArgSpec`s: `source` accepted `["doc", "paste"]`; `type` accepted `["string"]`; `description` accepted
  `["string"]`. All three are required.
- `VALID_TYPES = {"address", "amount", "amount_sum", "currency", "yes_no", "text"}`. Other -> `bad_type`.
- `source` must be a key of `ctx.attachments` -> otherwise `unknown_attachment`. An attachment whose text is
  empty or whitespace -> `empty_attachment`.
- `description`: a non-empty string of at most 80 characters after stripping -> otherwise
  `bad_description` / `description_too_long`. A `0x` + 40 hex address inside the description ->
  `wallet_data_in_question` (same rule and code name as `websearch`).
- Steps: take the attachment text; strip delimiter tags to a fixed point (reuse `strip_tags`; you may move
  it to a place both tools import from, as long as `websearch.strip_tags` keeps working); call
  `ctx.extract(cleaned, type, description)` (`missing_context` if `ctx.extract` is `None`); a non-string
  reply -> `bad_backend_result`.
- A reply equal to `not_found` (any case, surrounding space ignored) -> `ModuleError("tool.doc_search",
  "not_in_source")`.
- Otherwise validate with `validate_answer(reply, type, cleaned, ctx.tokens)`. A validation failure
  (`not_in_page` or `bad_answer` from `webfetch.validate`) is re-raised as
  `ModuleError("tool.doc_search", "not_in_source", ...)` with the original code in `details["reason"]`.
  The details must NOT contain the attachment text or the extractor's raw reply (they may hold injected
  text and they end up in logs and on screen); include only the type and the reason code.
- Result: `ToolResult(tool="doc_search", value=<validated>, trusted=False, origins={"doc"}` if the id starts
  with `<doc_` else `{"paste"}`, `meta={"source": id, "type": type, "description": description}`)`.
  For `amount_sum` the value is the `Decimal` total and `meta["items"]` is the list of amounts as strings,
  so the approval window can list them.
- The tool makes no network call and reads nothing except `ctx.attachments[source]`.

### 4. `tools/websearch.py`
- New OPTIONAL trailing argument `description`, accepted `["string"]`.
- Same checks as in `doc_search` (at most 80 characters, no address inside).
- When `description` is given it is the question passed to `ctx.extract`, for both URL fetches and searches.
  When it is absent, behaviour is exactly what it is today.
- `meta` gains `description` when given.
- The `type` set of `websearch` does NOT change (still `address`, `amount`, `yes_no`, `text`).

## Tests (no network, no model; `ctx.extract` is a plain callable)
`tests/pytest/test_doc_search.py`: each of the six types passing; `not_found`; an answer that is not in the
attachment; an address that differs in one character; currency not in the token list; currency only inside
a longer word; `amount_sum` with repeated items, with an item listed more often than it occurs, with an item
that matches only inside a longer number, total is exact for `0.1 + 0.2`; unknown attachment id; empty
attachment; description empty, too long, containing an address; origins are `{"doc"}` for `<doc_1>` and
`{"paste"}` for `<paste_1>`; error details contain neither the attachment text nor the raw reply; a
`<user>` tag inside the attachment is stripped before the extractor sees it (assert on what the fake
extractor received); an attachment other than the one named is never passed to the extractor.
`tests/pytest/test_websearch.py`: description passed through as the question for a URL and for a search; absent
description keeps today's behaviour; too long; address inside. Keep every existing test passing.

## Surface in `docs/surfaced/WP6A.md`
Anything in `validate_answer` that looks unsafe for documents (for example, the minus-sign case already
noted for web pages), every assumption, and what a hostile document could still make this tool return.
