# Surfaced: FIX8A (Inline `<paste>...</paste>` blocks, `"paste"` origin, and FIX7A test fixes)

## Requirement 3: Every place touched for `"paste"` origin and `<paste>` tags
- Where & what changed:
  - `src/access_layer/core/contracts.py`: added `"paste"` to `ALLOWED_ORIGINS`.
  - `src/access_layer/dag/models.py`: added `"paste"` to `_TRUSTED_ORIGINS` (`DictEntry.trusted`).
  - `src/access_layer/policy/trust.py`: added `"paste"` to `_TRUSTED_ORIGINS`, `_ORIGIN_ORDER` (right after `"user"`), and `_ORIGIN_LABELS` (`"paste": "pasted by you"`).
  - `src/access_layer/policy/_verify.py`: added `"paste"` to `_TRUSTED_ORIGINS` and updated `_check_trusted_spender` error message (`user, paste, or address_book`).
  - `src/access_layer/dag/static_checks.py`: allowed `"paste"` alongside `"user"` in `approve`/`permit`/`sign_permit2_permit` `untrusted_spender` (`{"user", "paste", "address_book"}`), updated `transferfrom.from` error message, and allowed `"paste"` alongside `"user"` in `websearch.source` `untrusted_in_query` (`entry.origins & {"user", "paste"}`).
  - `src/access_layer/dag/executor.py`: added `"paste"` to `_is_chain_marker` (`frozenset({"chain", "user", "paste", "address_book"})`).
  - `src/access_layer/front/tagger.py`: added `_split_paste_blocks` (`bad_paste_block` validation, max 10 blocks) and updated `tag_request` to tag values inside `<paste>...</paste>` with `origins={"paste"}` unless also present in typed text (`origins={"user"}`), while keeping `<paste>`/`</paste>` inside `<user>...</user>`.
  - `prompts/parts/one_head.txt`, `prompts/one_model.txt`, `prompts/TEST_CASES.md`, `docs/bridge_protocol.md`, `docs/modules/front.md`, `docs/modules/policy.md`, `docs/modules/dag.md`: documented wire format, planner rules/example, Case 9, and module interfaces.
- Verified unchanged (already compatible):
  - `src/access_layer/policy/auto_approve.py`: Rule 2 requires `to.origins == frozenset({"address_book"})` (rejects raw `"paste"` just like raw `"user"`); Rule 3 uses `val.trusted` (accepts `"paste"` amount/token).
  - `src/access_layer/webfetch/validate.py`: `_TAG` (`</?\s*(?:user|paste|doc|web|registry|choice|(?:doc|paste|option)_[0-9]+)...>`) already strips `<paste>` / `</paste>` forms from document and web text.
  - `src/access_layer/front/complexity.py`: `PLACEHOLDER_RE = r"<([a-zA-Z][a-zA-Z0-9_]*_\d+)>"` ignores `<paste>` and `</paste>`.
  - `src/access_layer/front/planner.py`: passes `<user>...</user>` (including `<paste>...</paste>`) straight through without stripping tags.

## Design choice: `_ORIGIN_ORDER` placement for `"paste"`
- Where: `src/access_layer/policy/trust.py`, `tests/pytest/test_policy.py`.
- Question: Where should `"paste"` appear when `source_label` renders a value with combined origins (e.g. `{"user", "paste", "web", "chain"}`)?
- What I did for now: Placed `"paste"` immediately after `"user"` (`("user", "paste", "address_book", "doc", "web", "ens", "chain")`), rendering `"pasted by you"` right after `"typed by you"`.
- Options: Keep `"paste"` after `"user"`, or reorder relative to `"address_book"` if preferred.
- Risk if left as is: None known unless an external test asserts a different ordering between `"paste"` and `"address_book"`.

## Design choice: Non-exact tags (`<PASTE>`, attributes) and raw `<`/`>` inside `<paste>`
- Where: `src/access_layer/front/tagger.py`.
- Question: Should non-exact variants like `<PASTE>...</PASTE>`, `<paste attr="1">...</paste>`, or stray `<` / `>` inside a `<paste>` block fail with `bad_paste_block` or `angle_bracket_in_input`?
- What I did for now: `_split_paste_blocks` matches only exact `<paste>` / `</paste>` (enforcing matching open/close, no nesting, non-empty after `.strip()`, max 10 blocks -> `bad_paste_block`) before the length, empty, and `<` / `>` checks. Afterwards, every split segment (typed and pasted) is checked with `"<" in seg or ">" in seg` -> `angle_bracket_in_input`, preventing `</user>`, `<registry>`, `<amount_1>`, `<PASTE>`, or `<paste attr=...>` injection inside pasted text.
- Options: Keep `angle_bracket_in_input` for stray `<`/`>` inside paste blocks and non-exact tag spellings, or map `<paste\b[^>]*>` / case-insensitive variants to `bad_paste_block`.
- Risk if left as is: Unambiguous `ModuleError("front.tagger", ...)` rejection either way, but callers specifically expecting `bad_paste_block` (rather than `angle_bracket_in_input`) for `<PASTE>` or `<paste attr="1">` would see `angle_bracket_in_input`.

## Design choice: Cross-boundary span scanning and `(ptype, ckey)` user attribution
- Where: `src/access_layer/front/tagger.py`.
- Question: When a value appears in both typed text and pasted text (or spans sit adjacent to `<paste>` / `</paste>` tags), how should spans and `DictEntry.origins` be computed?
- What I did for now: Each `(is_paste, seg)` segment is scanned independently with `_scan_spans(..., reject_glued_addresses=True)` so amounts and currencies do not pair across a `<paste>` boundary. Placeholders are deduplicated globally by `(ptype, ckey)` using `_canon_key`, and an entry gets `origins={"user"}` iff its `(ptype, ckey)` appears in at least one typed segment (regardless of whether typed appears before or after the paste block), otherwise `origins={"paste"}`.
- Options: Keep independent per-segment scanning and `(ptype, ckey)` origin attribution.
- Risk if left as is: If the same literal text parses as different placeholder types in different contexts (e.g. bare `10` -> `<number_1>` typed vs `10 USDC` -> `<amount_1>` pasted), they remain distinct placeholders with independent origins (`{"user"}` vs `{"paste"}`).

## Prompt example naming in `prompts/parts/one_head.txt`
- Where: `prompts/parts/one_head.txt`, `prompts/one_model.txt`, `tests/pytest/test_front.py`.
- Question: Should the new paste example use the numbered `Example 12.` heading or a separate heading in `one_head.txt`?
- What I did for now: Added the paste rule and `Paste example:` in `prompts/parts/one_head.txt` (under `# INPUT`) and synced `prompts/one_model.txt` byte-for-byte with `one_head.txt + one_dag_rules.txt`. Existing `tests/pytest/test_front.py::test_one_model_prompt_examples_parse_and_check_dag` asserts `Example (\d+)\.` matches exactly `1..11`, so keeping `Paste example:` unnumbered avoids breaking that assertion.
- Options: Keep `Paste example:` in `one_head.txt`, or move/renumber it as `Example 12.` and update `range(1, 12)` in `tests/pytest/test_front.py`.
- Risk if left as is: None; `test_one_model_prompt_examples_parse_and_check_dag` continues checking Examples 1–11 and `test_fix8a_prompt_test_cases_and_strip_tags_for_paste` checks the new rule, example, and `TEST_CASES.md` Case 9.

## FIX7A failure fixes in `tests/` (per `docs/specs/FIX7A_team_answers_python.md`)
- Where: `tests/pytest/test_allowance_tools.py`, `tests/pytest/test_dag.py`, `tests/pytest/test_policy.py`, `tests/pytest/test_sign_tools.py`.
- What I fixed (all 4 were test bugs where implementation already matched `FIX7A_team_answers_python.md`):
  1. `tests/pytest/test_allowance_tools.py`: wrapped `_erc20_allowance_rpc(5_000_000)` in `FakeRpc(...)` and passed `ctx(rpc=rpc_nz)` so `rpc_nz.calls` exists instead of inspecting a bare function object.
  2. `tests/pytest/test_dag.py`: updated part 4 (`reset_status="0x0"`, `verify_receipt=True`) expectation from `rep4.cancel_reason == "tx_failed"` to `"reverted"` (matching `policy.receipt.verify_mined`).
  3. `tests/pytest/test_policy.py`: defined `AAVE = "0x87870Bca3F3fD6335C3F4ce8392D69350B4fA4E2"` (also updated `test_trust_source_labels` and `test_trust_from_dict_entry_all_origins` for `"paste"` origin).
  4. `tests/pytest/test_sign_tools.py`: updated `approve(..., amount="0")` expectation to assert `ModuleError("tool.approve", "bad_amount")` per A4 ("`revoke_allowance` and a requested amount of zero are unaffected"; `TokenList.to_base_units` rejects `amount <= 0`), and tested `maybe_build_reset_approve_request(..., raw_target=0, ctx(rpc=None)) is None` directly.

## Not executed: Pytest suite
- Where: Whole repository (`tests/`).
- Question: Did the test suite run after the FIX7A fixes and FIX8A changes?
- What I did for now: Shell commands are disabled in this environment (`run_command` could not be used), so `pytest` was not executed against the modified code and tests. Every modified file was checked statically for imports, signatures, concatenation (`one_model.txt == one_head.txt + one_dag_rules.txt`), and edge cases.
- Options: Run `pytest -q` in a shell environment before launching FIX8B.
- Risk if left as is: Unverified runtime execution of existing and new tests until `pytest -q` runs.
