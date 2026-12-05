# FIX2 Surfaced Issues, Design Questions, and Assumptions

## 1. Trailing digit-grouping boundary (`500 1000`) and Unicode dash prose in `_amount_pattern`
- Where: `src/access_layer/webfetch/validate.py:_amount_pattern`
- Question: Fix 1 states an amount candidate does not match when the characters after it are a grouping separator (` `, U+00A0, U+2009, `'`) followed by three digits, or when directly preceded by `+` or a Unicode minus/dash (U+2212, U+2010–U+2015). Strict 3-digit lookahead `(?![ \u00a0\u2009']\d{3})` also rejects `"500"` when followed by a space and 4+ digits (e.g., `"Send 500 1000 USDC"`), and the dash prefix rule rejects amounts directly glued after an em/en dash without spaces (`"Amount—25.5 USDC"`).
- What I did for now: Implemented the literal spec pattern (`(?<![\w.,+\-\u2212\u2010-\u2015])(?<!\d[ \u00a0\u2009'])` before, `(?![\w-])(?!\.\w)(?!,\w)(?![ \u00a0\u2009']\d{3})` after), failing closed on ambiguous formatting.
- Options: (a) Keep the strict fail-closed pattern; (b) Narrow the trailing check to `(?![ \u00a0\u2009']\d{3}(?!\d))` if a number followed by space + 4+ digits should be accepted.
- Risk if left as is: Low; only affects unusual text where an amount is directly glued after a Unicode dash (`—25.5`) or immediately precedes a 4+ digit token across a single space.

## 2. `TokenList.find_symbol` edge cases and `amount_sum` leading integer zeros
- Where: `src/access_layer/core/tokens.py:TokenList.find_symbol`, `src/access_layer/tools/doc_search.py:DocSearchTool.run`
- Question: Two minor conventions were unspecified: (a) if a custom `TokenList` registers the same symbol with different casing on two chains, which spelling `find_symbol` returns and whether non-string inputs return `None` or raise `bad_symbol`; (b) whether `amount_sum` `meta["items"]` must preserve leading integer zeros (`"0012.50"`) alongside fractional trailing zeros (`"12.50"`).
- What I did for now: (a) Indexed `self._by_symbol` in `TokenList.__init__` using `setdefault` (first-listed spelling wins) and returned `None` on non-string inputs (`validate_answer` already rejects non-string answers before `_validate_currency`). (b) Formatted `validated["items"]` in `doc_search.py` via `format(x, "f")` so `validate_answer`'s `list[Decimal]` return shape is preserved, scientific notation is never emitted, and `"12.50"` stays `"12.50"`.
- Options: Raise `bad_symbol` on non-string input in `find_symbol` to match `TokenList.get`, or return raw validated strings alongside `Decimal` items from `_validate_amount_sum` if leading integer zeros also matter.
- Risk if left as is: Low; `default_token_list()` uses consistent uppercase symbols, and leading-zero integer invoice lines (`0012.50`) are uncommon.

## 3. `transferfrom` to `'me'` error code for malformed `account` and updated test callers
- Where: `src/access_layer/policy/_verify.py:_verify_transferfrom`, `src/access_layer/policy/caps.py:spend_of`, `src/access_layer/policy/summaries.py:summarize`, `tests/pytest/test_policy.py`, `tests/pytest/test_dag.py`
- Question: When `to == 'me'`, `_verify_transferfrom` raises `missing_account` if `account` is `None` or blank whitespace; if a non-blank malformed string is passed as `account`, should it raise `missing_account` or `bad_recipient`/`bad_arg`? Also, `tests/pytest/test_policy.py` (`test_wp8_transferfrom_verify_summary_and_caps`) previously called `spend_of` and `summarize` with `to='me'` without `account`, and `tests/pytest/test_dag.py` (`test_wp7_executor_new_sign_tools_with_patched_policy`) monkeypatched `spend_of`/`summarize` with 3-arg signatures.
- What I did for now: Raised `missing_account` when `account is None` or blank whitespace, checked non-blank `account` via `_check_addr(..., code=arg_recip_code)`, verified `decoded_to.lower() == acct.lower()` (`request_mismatch` otherwise), and updated those two existing test functions to pass/accept `account`. Callers of all other tools and of `transferfrom` with explicit `0x` `to` addresses do not need `account`.
- Options: Keep current behavior or raise `missing_account` for any invalid `account` value passed directly to `spend_of`/`summarize`.
- Risk if left as is: Low; `dag/executor.py` passes `ctx.account` (already validated by `transferfrom` runtime checks).

## 4. `ask_user` question substitution: `Decimal` formatting and output trust propagation
- Where: `src/access_layer/dag/executor.py:_resolve_arg`, `run_dag`
- Question: Fix 12 reuses `_resolve_arg`'s single-pass placeholder substitution (`_INNER.sub`) for `ask_user` questions and appends `({source_label(v)})` when `not v.trusted`. Two edge behaviors follow: (a) untrusted `Decimal` values (e.g., `Decimal('0.0000001')` from `get_bal` or `doc_search`) use `str(v.value)` rather than `format_amount`, so values `< 1e-6` can appear in scientific notation inside the question string; (b) `from_tool_result` marks `ask_user`'s `"yes"`/`"no"` output as `trusted=False` (with the embedded input's origins) whenever an untrusted placeholder appears in the question, which disables auto-approval for downstream signing nodes (acceptable/safe, though only yes/no booleans return from `ask_user`).
- What I did for now: Kept `str(v.value)` (matching `websearch` substitution) and standard `from_tool_result` provenance propagation, adding `tag_untrusted=(pc.tool == "ask_user")` to `_resolve_arg`.
- Options: Format `Decimal` values with `format_amount` inside `ask_user` questions; optionally keep `ask_user` outputs `trusted=True` if downstream `cond` branches should not inherit the prompt display text's untrusted flag.
- Risk if left as is: Small `< 1e-6` decimals render as `1E-7` in `ask_user` questions; downstream trust remains conservatively fail-closed.

## 5. `default_doc_text` control character range (`U+007F`), custom `doc_text`, and blank pastes in `bridge`
- Where: `src/access_layer/app/session.py:default_doc_text`, `src/access_layer/bridge/server.py:_parse_prompt_attachments`, `_on_message`
- Question: (a) Fix 14 strips C0/C1 controls except `\t`, `\n`, `\r`; `U+007F` (ASCII DEL) sits between C0 (`0x00..0x1F`) and C1 (`0x80..0x9F`). (b) Custom `AppSession(doc_text=...)` extractors (such as a PDF filter) bypass `default_doc_text` unless stripped by `AppSession` too. (c) In `bridge/server.py`, should whitespace-only paste text (`"   "`) and empty/whitespace-only top-level `prompt.text` be rejected at the bridge or only `""`?
- What I did for now: Stripped `U+007F` alongside C0 (excluding `\t`, `\n`, `\r`), C1 (`0x80..0x9F`), `U+00AD`, `U+200B..U+200D`, `U+202A..U+202E`, `U+2060`, `U+2066..U+2069`, and `U+FEFF` inside `default_doc_text` only. In `bridge/server.py`, rejected `len(text) > 4000`, empty/whitespace-only paste (`not atext.strip()`), and empty doc (`len(raw_bytes) == 0`) with `bad_prompt`, leaving top-level blank `prompt.text` handled by `front/tagger.py`.
- Options: (a) Also normalize custom `AppSession(doc_text=...)` return strings with `_STRIP_DOC_CHARS`; (b) Decide whether `"   "` paste text or empty `prompt.text` should fail in `bridge` vs `tagger`.
- Risk if left as is: Future PDF `doc_text` plug-ins must strip control/bidi characters themselves unless normalized in `AppSession`.

## 6. Module doc scope (`docs/modules/tools.md`) and unexecuted test suite (`Rule 8`)
- Where: `docs/modules/tools.md`, all modified `src/` and `tests/` files
- Question: (a) When opening `docs/modules/tools.md`, Sections 2 and 5 already listed all 19 tools from WP6A/WP6B, while the overview sections lacked an explicit tool count/breakdown and Sections 3/6 had pre-FIX2 notes; sibling module docs (`core.md`, `webfetch.md`, `dag.md`, `policy.md`, `front.md`, `app.md`, `bridge.md`) were outside Fix 17 and left untouched. (b) Per `COMMON.md` Rule 8 and prompt instructions ("Do not run shell commands"), `pytest` was not executed in this session.
- What I did for now: Added the explicit 19-tool count and breakdown (9 read, 1 compute, 9 sign) to Sections 1–2 of `docs/modules/tools.md` and updated its FIX2 tool rules/dependencies; double-checked all modified code, imports, regexes, and test assertions by direct inspection.
- Options: Orchestrator runs `.venv/Scripts/python.exe -m pytest -q` from `code/` to verify all existing and newly added FIX2 tests pass, and optionally updates sibling `docs/modules/*.md` docs (`missing_account`, `untrusted_in_query`, `delimiter_in_text`, `TokenList.find_symbol`).
- Risk if left as is: Any subtle syntax, import, or edge-case test failure will only be caught when the orchestrator runs `pytest`.
