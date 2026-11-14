# Surfaced: FIX7A (`amount_sum` removal, extended `strip_tags`, plain-word descriptions, `approve_zero_first`)

## A3: Removed vs. kept checks and substitution paths for `description`
- Where: `src/access_layer/dag/static_checks.py`, `src/access_layer/dag/executor.py`, `src/access_layer/tools/doc_search.py`, `src/access_layer/tools/websearch.py`.
- Question: Which description checks and runtime placeholder paths were removed under A3 versus kept?
- What I did for now:
  - Removed `DESCRIPTION_PLACEHOLDERS` and `untrusted_in_description` in `dag/static_checks.py`, removed `doc_search.description` and `websearch.description` from `string_placeholder`'s allowed positions, and removed the `<output_k>` branch in Check 7 (`wallet_data_in_query`) that previously inspected `doc_search`/`websearch` description args only to forbid `<output_k>`.
  - Added `placeholder_in_description` in Check 3 of `dag/static_checks.py` (for arg index 2 of `doc_search` and `websearch`, covering both embedded `<ptype_i>` strings and bare `placeholder`/`output` args) and disabled placeholder substitution in `dag/executor.py::_resolve_arg(..., allow_placeholders=False)` with a runtime `placeholder_in_description` fail-closed check when `check=False`.
  - Kept: literal `0x` + 40 hex address rejection in `description` (`dag/static_checks.py` Check 7 `wallet_data_in_query` and `tools/doc_search.py` / `tools/websearch.py` `wallet_data_in_question`), empty/non-string `bad_description` and `> 80` char `description_too_long` checks, and `websearch.source` placeholder rules (`websearch_source_placeholders` `{name, number, url, currency}`, `untrusted_in_query`, `wallet_data_in_query`, plus placeholder substitution in `executor.py` for `websearch.source` and `ask_user.question`).
- Options: Keep as is.
- Risk if left as is: None known; `<output_k>` inside a `doc_search` or `websearch` description now raises `placeholder_in_description` instead of `wallet_data_in_query` or `output_not_parent`.

## A4: Reset condition `current != 0` vs. spec wording `"non-zero and not equal to the target"`
- Where: `src/access_layer/tools/base.py:maybe_build_reset_approve_request`, `src/access_layer/tools/approve.py`, `src/access_layer/tools/approve_permit2.py`.
- Question: Section A4 says "If the current allowance is non-zero and not equal to the target, the tool's result carries TWO signing requests", whereas real mainnet USDT (`0xdAC17F958D2ee523a2206206994597C13D831ec7`) reverts ANY non-zero-to-non-zero `approve` (including `current == target > 0`). Should `current == raw_target > 0` trigger a reset-to-zero request?
- What I did for now: Triggered the zero reset whenever `current != 0` (including when `current == raw_target > 0`) as the safe/conservative default for USDT-style ERC-20 contracts. Note that for inserted swap approvals, `policy/allowance.py:approval_needed` already returns `None` when `current >= raw_target`, so swap only invokes `approve` when `0 <= current < raw_target`.
- Options: Reset on `current != 0` (prevents on-chain revert on real USDT when `current == raw_target > 0`); or check `current != 0 and current != raw_target` to follow the literal wording (or make direct `approve` no-op, though sign tools normally always return a `SignRequest`).
- Risk if left as is: Any test or caller asserting single-request output specifically when `current == raw_target > 0` for direct `approve` / `approve_permit2` will see two requests (`reset` + `approve`) instead of one.

## A4: `RunReport` and `bridge` step naming for `.reset` steps
- Where: `src/access_layer/dag/executor.py`, `src/access_layer/app/session.py`.
- Question: What step IDs appear in `RunReport` (and therefore in `bridge` events/reports) when a zero-reset runs, and how does `app/` handle them?
- What I did for now:
  - Direct `approve` / `approve_permit2` on node `<id>` uses step ID `"<id>.reset"` in `RunReport.order`, `RunReport.status`, `RunReport.summaries`, and `RunReport.outputs`, and passes `"<id>.reset"` to `approve` and `submit`.
  - Inserted swap/`swap_and_send` approval on node `<id>` uses step ID `"<id>.approve.reset"` followed by `"<id>.approve"` and `"<id>"`.
  - `_status_sort_key` sorts `"<id>.approve"`, `"<id>.approve.reset"`, and `"<id>.reset"` under `<id>` because it partitions on the first `"."`.
  - In the FIX7A follow-up, `app/session.py` (`_build_done_detail`) was updated so `done` rows for `<id>.reset` and `<id>.approve.reset` set `tool="approve (reset allowance to zero)"` instead of `"?"`.
- Options: Keep as is, or update `bridge_protocol.md` / `web/` in FIX7B/FIX7C if a distinct rendering is desired.
- Risk if left as is: None known; `done.rows[].tool` names the step `"approve (reset allowance to zero)"` rather than `"?"`.

## A4: Generalization of inserted-approval mechanism in `dag/executor.py`
- Where: `src/access_layer/dag/executor.py`, `src/access_layer/core/contracts.py`, `src/access_layer/policy/_verify.py`, `src/access_layer/policy/summaries.py`.
- Question: How was the existing inserted-approval flow generalized to support `.reset` without adding a DAG node?
- What I did for now:
  - `ToolResult` gained `reset_sign_request: Optional[SignRequest] = None` and property `sign_requests -> list[SignRequest]`.
  - In `run_dag`, any signing node constructs an ordered list `pre_steps`: for direct `approve`/`approve_permit2` with `result.reset_sign_request`, one `("<nid>.reset", "reset_allowance", ...)` pre-step; for `swap`/`swap_and_send` when `approval_needed` triggers `approve`, zero or one `("<nid>.approve.reset", "reset_allowance", ...)` pre-step followed by `("<nid>.approve", "approve", ...)`. Every pre-step runs sequentially through `_run_signing_step` (verify, 0-cap check/commit, summarize, manual approval prompt, submit, `verify_mined`) before the next step is submitted; denial or failure cancels the run via `cancel_run(nid, ..., extra_id=step_id)` and prevents subsequent requests from submitting.
  - `policy/_verify.py` verifies `"reset_allowance"` via `_verify_revoke_allowance`, `spend_of` returns `Decimal(0)`, `AutoApprover` returns `False`, and `policy/summaries.py` renders `"Reset {SYM} allowance to zero first"` with `"This token requires the old allowance to be cleared before a new one is set"`.
- Options: Keep as is.
- Risk if left as is: Custom/fake tools that return a `reset_sign_request` for a tool without an `"spender"` arg fall back to `from_literal("permit2")` (matching `approve_permit2`); no other tool sets `reset_sign_request`.

## Not executed: Pytest suite
- Where: Whole repository (`tests/`).
- Question: Did the test suite run after the FIX7A changes?
- What I did for now: Shell commands are disabled in this execution environment (`run_command` could not be invoked), so `pytest` was not run against the updated code and tests. All prompt concatenation invariants, regex cases, imports, Pydantic field names, and edge cases were inspected statically.
- Options: Run `pytest -q` in a shell environment before launching FIX7B.
- Risk if left as is: Unverified runtime/syntax edge cases until `pytest -q` is executed.
