# WP6A Surfaced Design Questions, Risks, and Assumptions

## 1. `validate_answer` `amount` and `amount_sum` standalone-number rules vs hostile documents
- Where: `src/access_layer/webfetch/validate.py:_amount_pattern`, `_validate_amount`, `_validate_amount_sum`; `docs/specs/WP6A_doc_search.md` §2
- Question: The existing `amount` regex `(?<![\w.,-]){cand}(?![\w-])(?!\.\w)(?!,\w)` was preserved per spec, rather than replaced. Relative to a strict standalone-number rule, it still accepts `"50"` inside:
  1. Unicode minus / dash prefixes (`−50` U+2212, `–50` U+2013, `—50` U+2014) because `-` only excludes ASCII U+002D;
  2. `+50`, `10/50`, `50..`, and `50.,5`;
  3. Space- or apostrophe-grouped numbers (`"500"` inside `"1 500"` or `"1'500"`).
  Additionally, in `amount_sum`:
  4. Count matching is done per exact raw string (`"50"` vs `"50.00"`), so `"50\n50"` fails against `"50 and 50.00"`, while a hostile document repeating `"50"` in unrelated prose (`"Page 50 ... 50 USDC"`) lets a prompt-injected extractor double-count `"50\n50"` -> `Decimal("100")`;
  5. Neither `amount` nor `amount_sum` verifies context (e.g. invoice line item vs date/percent/page number), and there is no cap on the summed `Decimal` magnitude.
- What I did for now: Preserved the exact existing `amount` regex in `_amount_pattern` and reused it in `_validate_amount_sum` for both line validation and per-string occurrence counting.
- Options:
  1. Extend `_amount_pattern` to reject Unicode minus/dash characters (`−`, `–`, `—`), `+`, and adjacent space/apostrophe-grouped digit sequences (`(?<!\d[ '])`), if ranges like `10/50` or grouped numbers need tighter bounds.
  2. Keep current regex for `websearch` compatibility and add stricter document rules if needed.
- Risk if left as is: A hostile document containing `−50` (Unicode minus) or `1 500` can cause `doc_search(..., "amount")` or `amount_sum` to return positive `50` or `500`, and a prompt-injected extractor can sum decoy numbers that appear anywhere in the document.

## 2. `validate_answer` `currency` word boundaries and hostile-document risks
- Where: `src/access_layer/webfetch/validate.py:_validate_currency`
- Question: `currency` checks `(?<!\w){canonical}(?!\w)` case-insensitively. While this blocks `USDCx`, `xUSDC`, `100USDC`, and `USDC2`, it still matches `"USDC.e"` (bridged USDC, because `.` is not `\w`), `"USDC-v2"` (`-` is not `\w`), and negated prose (`"Never send USDC, send DAI"`). Also, case-insensitive matching against custom token lists with common English-word symbols (e.g. `"ONE"`, `"FOR"`, `"CAT"`) would match ordinary prose.
- What I did for now: Used `(?<!\w){re.escape(canonical)}(?!\w)` with `re.IGNORECASE` and returned the canonical spelling from the `TokenList`.
- Options:
  1. Keep `(?<!\w)...(?!\w)` so sentence punctuation (`"USDC."`, `"USDC,"`, `"$USDC"`) is accepted.
  2. Reject symbols followed by `\.[A-Za-z]` or `-[A-Za-z0-9]` (e.g. `USDC.e`) if bridged-token variants must be distinguished.
- Risk if left as is: A document mentioning `"USDC.e"` or `"not USDC"` allows a prompt-injected extractor to return `"USDC"`.

## 3. `validate_answer` `yes_no`, `text`, and `address` allow hostile-document manipulation
- Where: `src/access_layer/webfetch/validate.py:validate_answer`; `src/access_layer/tools/doc_search.py`
- Question:
  1. `yes_no` only checks `answer.strip().lower() in ("yes", "no")`; it is not anchored to the attachment text, so prompt injection in a document can flip a `"yes"`/`"no"` extractor answer and steer conditional DAG branches.
  2. `text` returns `answer[:2000]` with no verbatim-in-source check and no `strip_tags` on the returned string; an injected extractor can fabricate text or emit `<user>`/`<doc>` tags in the output.
  3. `address` matches case-insensitively without verifying EIP-55 checksums, and cannot verify *whose* address was extracted (an attacker address planted inside an invoice/document next to a trusted name passes `validate_answer`).
- What I did for now: Kept the existing `validate_answer` semantics for `address`, `yes_no`, and `text` as specified, returning `trusted=False` and `origins={"doc"}` or `{"paste"}`.
- Options:
  1. Strip delimiter tags on `text` output too (`strip_tags(answer)[:2000]`) and enforce static display-only isolation for `doc_search(..., "text")` in `dag/static_checks.py`.
  2. Require user confirmation (never auto-approve) whenever a downstream sign tool consumes `output:doc_search:*` (already untrusted via `output_trusted=False`).
- Risk if left as is: A hostile document can steer `yes_no` branches, plant an attacker's `0x` address as the extracted recipient, or emit delimiter tags in `text` output.

## 4. `TokenList` lacks chain-agnostic symbol lookup and `validate_answer` lacks `chain_id`
- Where: `src/access_layer/webfetch/validate.py:_validate_currency` vs `src/access_layer/core/tokens.py:TokenList`
- Question: `validate_answer(answer, qtype, page_text, tokens=None)` accepts a `TokenList` without a `chain_id` parameter, while `TokenList` only exposes `get(symbol, chain_id)` publicly (`_by_key` is private under `COMMON.md` Rule 4, and `core/tokens.py` is outside WP6A ownership under Rule 5).
- What I did for now: Queried `tlist.get(cand, cid)` for `cid in (1, 31337)` (matching `default_token_list()` and `ToolContext.chain_id` default) and failed closed with `bad_answer` if neither chain contains the symbol.
- Options:
  1. Add a public `has_symbol(symbol)` / `find_symbol(symbol)` method to `TokenList` in `core/tokens.py`.
  2. Add an optional `chain_id: int | None = None` parameter to `validate_answer` and pass `ctx.chain_id` from `doc_search`.
- Risk if left as is: Custom `TokenList` instances whose tokens are registered only on non-mainnet/non-Anvil chain IDs (e.g., `10`, `42161`) fail `currency` validation with `not_in_source` (`reason="bad_answer"`).

## 5. `doc_search` attachment key format vs `origins` derivation
- Where: `docs/specs/WP6A_doc_search.md` §1, §3 & `src/access_layer/tools/doc_search.py:DocSearchTool.run`
- Question: §1 defines attachment ids as `<doc_1>` or `<paste_1>`, whereas §3 states `source` must be a key of `ctx.attachments` and `origins={"doc"}` if `source` starts with `<doc_` else `{"paste"}`. If `ctx.attachments` holds any key not matching `^<(?:doc|paste)_[1-9]\d*>$` (e.g., `"invoice.txt"`), it is accepted and tagged `origins={"paste"}`.
- What I did for now: Followed §3 literally (`source in ctx.attachments`, and `{"doc"} if source.startswith("<doc_") else {"paste"}`).
- Options: Enforce `^<(?:doc|paste)_[1-9]\d*>$` on `source` (rejecting malformed keys with `unknown_attachment` or `bad_source`), or store explicit attachment metadata in `ToolContext`.
- Risk if left as is: Non-standard attachment keys in `ctx.attachments` are silently labeled with origin `"paste"`.

## 6. `doc_search` `amount_sum` `meta["items"]` formatting (`str(Decimal)` vs `format_amount`)
- Where: `src/access_layer/tools/doc_search.py:DocSearchTool.run` & `docs/specs/WP6A_doc_search.md` §3
- Question: `meta["items"]` requires "the list of amounts as strings, so the approval window can list them". Python's `str(Decimal("0.0000001"))` emits scientific notation (`"1E-7"`), whereas `core.tokens.format_amount` outputs `"0.0000001"` but strips trailing zeros (`"12.50"` -> `"12.5"`).
- What I did for now: Used `[str(x) for x in validated["items"]]` so exact extracted precision (e.g. `"12.50"`) is preserved.
- Options: Switch to `[format_amount(x) for x in validated["items"]]` if approval windows require no scientific notation for amounts `< 1e-6`.
- Risk if left as is: Amounts smaller than `1e-6` appear in scientific notation inside `meta["items"]`.

## 7. `strip_tags` placement and pre-existing delimiter-tag edge cases
- Where: `src/access_layer/webfetch/validate.py:strip_tags`, `src/access_layer/tools/websearch.py`, `src/access_layer/tools/doc_search.py`
- Question: `tests/pytest/test_read_tools.py:test_helpers_in_base_and_no_disallowed_tool_imports` prohibits `doc_search.py` from importing `websearch.py`, and WP6A does not own `tools/base.py` or `webfetch/__init__.py`. Also note `strip_tags` itself (reused as-is) still does not strip delimiter tags with attributes (`<doc id=1>`), `< /doc>`, or `<doc/>`.
- What I did for now: Moved `strip_tags` (and `_TAG`) into `src/access_layer/webfetch/validate.py` and imported it into both `tools/websearch.py` (keeping `websearch.strip_tags` working) and `tools/doc_search.py`.
- Options: Re-export `strip_tags` in `webfetch/__init__.py` or `tools/base.py`, and harden `_TAG` if malformed/attributed tags should also be stripped.
- Risk if left as is: Attributed or malformed delimiter tags (`<doc x=1>`) in attachments or pages survive `strip_tags` before reaching `ctx.extract`.

## 8. `websearch` `description` trimming and explicit `None` handling
- Where: `src/access_layer/tools/websearch.py:WebSearchTool._check_description`, `run`
- Question: When `description` is passed to `websearch` (or `doc_search`) with surrounding whitespace, should `ctx.extract` and `meta["description"]` receive the stripped string or raw string? Also, if a caller passes `{"source": ..., "type": ..., "description": None}` explicitly instead of omitting `description`, should it fail closed with `bad_description`?
- What I did for now: Stripped `description` (`desc = raw_desc.strip()`), checked `1 <= len(desc) <= 80` and no `0x`+40-hex address, passed `desc` to `ctx.extract`, stored `meta["description"] = desc`, and failed closed with `bad_description` if `"description"` is present with `None`/empty/non-str.
- Options: Store the unstripped input in `meta["description"]` if exact argument echoing is preferred, or treat explicit `None` as omitted (note `docs/modules/tools.md` §4 specifies optional args are left out, not `None`).
- Risk if left as is: Callers passing `description=None` fail closed with `bad_description` instead of silently ignoring it.

## 9. `dag/static_checks.py` and `docs/modules/tools.md` gaps outside WP6A owned files
- Where: `src/access_layer/dag/static_checks.py` (lines 30-33, 191, 209-251, 270-272, 374-398) and `docs/modules/tools.md` §1, §5 (outside WP6A's permitted edits)
- Question:
  1. `dag/static_checks.py` does not yet know about `doc_search` (`kind_of` does not emit `output:doc_search:<type>`, `doc_search(..., "text")` is not isolated by `text_output_used`, `STRING_TOOLS` does not allow placeholders if any were intended, and `doc_search` outputs are not wired into downstream tool specs until WP6B lands).
  2. For `websearch(source, type, description?)`, `static_checks.py` checks `wallet_data_in_query` only on `args[0]` (`source`), not `args[2]` (`description`), and `STRING_TOOLS = {"websearch"}` permits `<crypto_address_1>` placeholders inside `description` at static-check time (caught only at runtime by `wallet_data_in_question`).
  3. `docs/modules/tools.md` §1 and §5 item 1 still say "twelve tools" (kept untouched per WP6A instruction "leave other sections alone").
- What I did for now: Left `dag/static_checks.py` and the other sections of `docs/modules/tools.md` untouched per Rule 5 and WP6A instructions.
- Options: Update `dag/static_checks.py` (for `doc_search` typed outputs, `text` isolation, and `websearch` `description` hygiene) and update `docs/modules/tools.md` §1/§5 once WP6A+WP6B are integrated.
- Risk if left as is: `doc_search` DAG nodes cannot yet pass `output:doc_search:<type>` static checks, `doc_search(..., "text")` is not statically blocked from downstream nodes, and a `<crypto_address_i>` placeholder in `websearch`'s `description` is rejected only at runtime.

## 10. Tests not executed (Rule 8)
- Where: `tests/pytest/test_doc_search.py`, `tests/pytest/test_websearch.py`
- Question: Shell execution is disallowed for this agent (`COMMON.md` Rule 8 and task prompt), so `pytest` could not be run after making edits.
- What I did for now: Verified all imports, types, `ToolSpec` definitions, error codes, and `test_helpers_in_base_and_no_disallowed_tool_imports` AST rules by inspection, and wrote unit tests using `TokenList` and plain callables (no network, no model).
- Options: Orchestrator runs `.venv/Scripts/python.exe -m pytest -q tests/pytest/test_doc_search.py tests/pytest/test_websearch.py tests/pytest/test_read_tools.py`.
- Risk if left as is: Runtime behaviour remains unverified by test execution until the orchestrator runs `pytest`.
