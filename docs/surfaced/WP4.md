# WP4 Surfaced Questions, Assumptions, and Cross-Module Findings

## 1. Plain (non-`DictEntry`) values in `dict_entries` treated as `origins={"doc"}` in `run_dag` and `preflight` (quoting WP0)
- Where: `src/access_layer/dag/static_checks.py:dict_map`, `src/access_layer/dag/preflight.py:preflight`, `src/access_layer/dag/executor.py:run_dag`
- Earlier entry (`docs/surfaced/WP0.md`):
  > ## `dag/static_checks.py:dict_map` assigns trusted `{"user"}` origin to plain dict entries
  > - Where: `src/access_layer/dag/static_checks.py:dict_map` (line 32)
  > - Question: `dict_map` converts plain `(placeholder, value)` pairs into `DictEntry(placeholder=k, value=v)` when `v` is not already a `DictEntry`. With `DictEntry`'s default `origins={"user"}`, any plain-dict entry is implicitly marked `trusted=True`.
  > - Options: Reject non-`DictEntry` values in `dict_map` (fail closed) or require explicit `DictEntry` construction at every caller so untrusted values cannot accidentally receive `origins={"user"}`.
- Question: Should plain (non-`DictEntry`) values in a `dict` passed to `check_dag`/`preflight`/`run_dag` be rejected outright or treated as untrusted at runtime?
- What I did for now: Kept `dict_map(dict_entries)` accepting plain values in `check_dag` so static-check tests continue to work, and passed `default_origins={"doc"}` to `dict_map` in both `preflight` and `run_dag` so any value lacking an explicit `DictEntry` is treated as `origins={"doc"}` (`trusted=False`).
- Options:
  - Keep current split (`check_dag` accepts plain dicts; `preflight`/`run_dag` default non-`DictEntry` entries to `{"doc"}`).
  - Reject plain non-`DictEntry` values in `run_dag`/`preflight` (or in `dict_map` everywhere) with a `ModuleError`.
- Risk if left as is: Callers passing raw dicts expecting `"user"` trust (e.g. legacy tests) will see `trusted=False`, `[UNTRUSTED]` in summaries, and auto-approval denied; conversely, callers must explicitly construct `DictEntry(..., origins={"user"})` for user-typed values.

## 2. Auto-inserted `approve` + `swap` double-counting in `CapLedger` (quoting WP5)
- Where: `docs/specs/WP4_dag.md` (Executor step 4b-4c), `src/access_layer/dag/executor.py:run_dag`, `src/access_layer/policy/caps.py:CapLedger`
- Earlier entry (`docs/surfaced/WP5.md`):
  > ## Auto-inserted `approve` + `swap` double-counting in `CapLedger`
  > - Where: `docs/specs/WP5_policy.md` (`caps.py`, `allowance.py`) / `src/access_layer/policy/caps.py:spend_of`
  > - Question: When an ERC-20 `swap` triggers an auto-inserted `approve(token, router, amount)` before `swap(from, to, amount)`, `spend_of` charges `amount` against `per_request` and `router`'s `per_recipient` for `approve`, AND charges `amount` again for `swap` — totaling `2 * amount` for a single swap.
  > - What I did for now: Implemented `spend_of` and `CapLedger` literally per the spec table so both `approve` and `swap` count full `amount`.
  > - Options: (1) Keep double-counting and document that caps must be >= 2x intended ERC-20 swap size when allowance is insufficient; (2) Have the executor exempt auto-inserted `approve` steps from `CapLedger` (or only track `max(approve, swap)` for `(token, router)` within a run).
  > - Risk if left as is: Users whose `per_request` or `per_recipient` cap equals their intended swap size will hit `over_request_cap` or `over_recipient_cap` whenever an approval is needed.
- Question: `WP4_dag.md` states to put `<node_id>.approve` through steps c to g as its own signing step before the swap, without exempting it from `CapLedger`. Should `<node_id>.approve` continue to count against `CapLedger` alongside the swap? (Note: for `swap`, both `per_request` and `per_recipient[router]` count `2 * amount`; for `swap_and_send`, `per_request` counts `2 * amount` while `per_recipient` charges `router` and `to_address`.)
- What I did for now: Implemented the conservative fail-closed behaviour per `WP4_dag.md` — both `<node_id>.approve` and `<node_id>` run `spend_of`, `CapLedger.check`, and `CapLedger.commit`.
- Options:
  - Keep current double-counting and require users to size `per_request` (and `per_recipient` for swaps) at >= `2 * swap_amount` when allowance is insufficient.
  - Have `run_dag` (or `CapLedger`) skip `CapLedger.check`/`commit` for auto-inserted `<node_id>.approve` when its `(token, spender, amount)` matches the immediately following swap's exact allowance requirement.
- Risk if left as is: ERC-20 swaps requiring an approval fail with `over_request_cap` or `over_recipient_cap` unless caps are >= `2 * amount`.

## 3. Cross-module conflict: `AutoApprover` rule 2 (`origins == {"address_book"}`) vs `from_tool_result` on `check_registry(<name_i>)`
- Where: `src/access_layer/dag/preflight.py:preflight`, `src/access_layer/policy/trust.py:from_tool_result`, `src/access_layer/policy/auto_approve.py:AutoApprover.eligible`, `docs/specs/reference_dag.yaml`
- Question: In `WP5_policy.md` and `policy/auto_approve.py`, Rule 2 requires the recipient `Value` to have `origins == frozenset({"address_book"})`. However, in real DAGs (`check_registry(<name_1>)` -> `send(<output_2>, ...)`), `<name_1>` is a `DictEntry` with `origins={"user"}`. By `policy/trust.py:from_tool_result`, the output of `check_registry` gets `origins = {"address_book"} | {"user"} = {"address_book", "user"}` (verified in `tests/pytest/test_policy.py`), which causes `AutoApprover.eligible` to reject Rule 2 (`"rule 2 failed: recipient must originate strictly from address_book"`).
- What I did for now: Followed `WP4_dag.md` literally — `preflight` produces the `check_registry` output via `from_tool_result`, and left `policy/auto_approve.py` and `policy/trust.py` untouched per Rule 5. This fails closed: auto-approval skips the callback only when the recipient `Value` reaches `send` with `origins == {"address_book"}` directly, while `check_registry(<name_1>)` falls back to interactive `approve(...)`.
- Options:
  - Update `AutoApprover.eligible` Rule 2 (with matching update in `tests/pytest/test_policy.py`) to accept `origins <= {"address_book", "user"}` with `"address_book" in origins` (requiring `"address_book"` and permitting `"user"` from the contact-name prompt lookup, while still rejecting `"doc"`/`"web"`/`"paste"`/`"ens"`/`"chain"`).
  - Or have `check_registry` / `preflight` return `origins={"address_book"}` when all inputs are strictly `{"user"}` (preserving any untrusted origin such as `"doc"`).
- Risk if left as is: Auto-approval is effectively disabled in production for every DAG that resolves contacts via `check_registry(<name_1>)`.

## 4. Signing-step order (4b before 4c/4d) submits `approve` on-chain before swap cap/balance checks
- Where: `docs/specs/WP4_dag.md` (Executor steps 4a-4g) and `src/access_layer/dag/executor.py:run_dag`
- Question: Step 4b executes `<node_id>.approve` through steps c to g (including user confirmation, `submit`, and on-chain `verify_mined`) BEFORE steps 4c (`CapLedger.check`) and 4d (`insufficient_balance`) run for the `swap` / `swap_and_send` node itself. Thus an approval transaction can be mined on-chain immediately before the swap itself is cancelled by `over_request_cap`, `over_recipient_cap`, or `insufficient_balance`.
- What I did for now: Implemented the exact step order `4a -> 4b -> 4c -> 4d -> 4e -> 4f -> 4g` mandated by `WP4_dag.md`.
- Options:
  - Keep `4a -> 4b -> 4c -> 4d -> 4e -> 4f -> 4g` as specified.
  - Pre-run the swap's `CapLedger.check` and `_balance_check` before executing `<node_id>.approve` (still checking caps cumulatively if double-counted).
- Risk if left as is: A user may confirm and spend gas on an on-chain `approve` transaction only for the immediately following swap to be cancelled for `over_request_cap` or `insufficient_balance`.

## 5. Scope of `policy.enabled_tools` on `math`/`cond` nodes and auto-inserted `approve`
- Where: `docs/specs/WP4_dag.md` (Static checks #7, Executor steps 1 & 4b), `src/access_layer/dag/static_checks.py:check_dag`, `src/access_layer/dag/executor.py:run_dag`
- Question: When `enabled_tools` is not `None`: (a) should `check_dag` check `pc.tool in enabled_tools` only for `type: tool` nodes, or also for `type: math` and `type: cond` nodes (`pc.tool == "math"`)? (b) should `run_dag` block an auto-inserted `<node_id>.approve` (step 4b) when `"approve"` is absent from `ctx.policy.enabled_tools`? (c) what about the internal `get_bal` balance pre-check in step 4d when `"get_bal"` is absent from `enabled_tools`?
- What I did for now: Failed closed on (a) and (b): `check_dag` requires `pc.tool in enabled_tools` for all nodes (`tool`, `math`, `cond`), and `run_dag` raises `tool_disabled` (cancelling the run) before running auto-inserted `approve` if `"approve"` is not in `ctx.policy.enabled_tools`. For (c), left step 4d's internal `get_bal` balance pre-check exempt from `enabled_tools` because `WP4_dag.md` mandates balance pre-checks on `send`/`swap`/`swap_and_send` regardless of whether the DAG itself calls `get_bal`.
- Options:
  - Restrict `enabled_tools` in `check_dag` to `n.type == "tool"` (or exempt `cond` control-flow nodes) so policies like `{"get_bal", "check_registry", "send"}` do not accidentally break conditional branches.
  - Decide whether `enabled_tools={"swap", ...}` implicitly authorizes auto-inserted `approve` or requires `"approve"` explicitly.
- Risk if left as is: A policy setting `enabled_tools={"get_bal", "check_registry", "send"}` without `"math"` will fail conditional DAGs with `tool_disabled`; `enabled_tools={"swap", "get_bal"}` without `"approve"` will fail ERC-20 swaps needing allowance with `tool_disabled`.

## 6. `preflight` exact-vs-prefix matching and `choose` validation when `candidates` is empty
- Where: `docs/specs/WP4_dag.md` (Pre-flight #1) and `src/access_layer/dag/preflight.py:preflight`
- Question: Two edge cases in `preflight`:
  1. If `address_book` contains both an exact match (`"alice"`) and a longer prefix match (`"alice smith"`), should the exact match resolve immediately or should `choose` be called with both?
  2. When there are 0 prefix matches (`candidates == []`) and `choose(name, [])` is called and returns a non-`None` string, may `choose` return only an existing contact from `ctx.address_book` or also an arbitrary raw `0x` address?
- What I did for now: Failed closed on both:
  1. Always invoked `choose` whenever prefix matches `len(candidates) != 1` (so `"alice"` + `"alice smith"` prompts via `choose`).
  2. Validated any string returned by `choose` against `candidates` (when non-empty) or against `ctx.address_book` labels/addresses (when `candidates == []`), raising `ModuleError("dag.preflight", "unresolved_contact", ...)` if `choose` returns an unknown string or raw address not in the address book. Also raised `ModuleError("dag.preflight", "duplicate_contact", ...)` on case-colliding `address_book` keys.
- Options:
  - Prefer exact case-insensitive match when unique before falling back to prefix candidates.
  - Allow `choose` to return a newly entered `0x` address when `candidates == []` (note: that would require downgrading origin from `{"address_book"}` to `{"user"}`).
- Risk if left as is: Users with contacts sharing a prefix (e.g. `"alice"` and `"alice2"`) will always get a disambiguation prompt for `"alice"`.

## 7. Equality comparisons (`==`/`!=`) between two yes/no values in `check_dag`
- Where: `docs/specs/WP4_dag.md` (Static checks #2) and `src/access_layer/dag/static_checks.py:check_dag`
- Question: `WP4_dag.md` states "`==` and `!=` may compare numbers with numbers or yes/no values with a `'yes'`/`'no'` literal. Mixed is `arg_type`." It does not state whether comparing two yes/no tool outputs (`output:ask_user == output:websearch:yes_no`) or two `'yes'`/`'no'` literals is permitted.
- What I did for now: Failed closed — permitted `(numeric, numeric)` and `(yes/no tool output, 'yes'/'no' literal)` in either order; rejected `(yes/no output, yes/no output)`, `('yes'/'no' literal, 'yes'/'no' literal)`, and mixed operands with `arg_type`.
- Options:
  - Allow any `(yes/no, yes/no)` pair for `==`/`!=` (both outputs and literals).
  - Keep strict requirement that yes/no equality compares a yes/no output against a `'yes'`/`'no'` literal.
- Risk if left as is: A DAG directly comparing two yes/no tool outputs (e.g. `math(<output_1> == <output_2>)`) fails static checks with `arg_type`.

## 8. `DEFAULT_SPENDERS` imported from `tools.base` rather than `tools.approve` (quoting WP3)
- Where: `docs/specs/WP4_dag.md` (Static checks #4), `src/access_layer/dag/static_checks.py:default_spenders`, `src/access_layer/dag/executor.py:run_dag`
- Earlier entry (`docs/surfaced/WP3.md`):
  > ## 8. Shared helpers moved to `base.py` (including `deadline`, `DEFAULT_SPENDERS`, `exact_approval_amount`)
  > - What I did for now: Moved `UNLIMITED_WORDS`, `UNISWAP_V2_ROUTER`, `DEFAULT_SPENDERS`, `resolve_spender`, `exact_approval_amount`, and `deadline` into `tools/base.py` as well so there are zero tool-to-tool imports except `swap_and_send` importing `build_swap` from `swap`.
- Question: `WP4_dag.md` refers to `approve.DEFAULT_SPENDERS`, which no longer exists on `access_layer.tools.approve`, and `access_layer.tools.__init__` only exports `TOOLS` and `Tool` (not `DEFAULT_SPENDERS`).
- What I did for now: Imported `DEFAULT_SPENDERS` lazily from `..tools.base` in `static_checks.py:default_spenders()`, leaving `tools/` untouched per Rule 5.
- Options:
  - Re-export `DEFAULT_SPENDERS` in `src/access_layer/tools/__init__.py` (so it is a package-level public name per COMMON Rule 4) or keep importing from `access_layer.tools.base`.
- Risk if left as is: External callers importing `DEFAULT_SPENDERS` from `access_layer.tools.approve` will raise `ImportError`.

## 9. Tests not executed (Rule 8: no shell commands)
- Where: `tests/pytest/test_dag.py`, `tests/pytest/test_integration.py`
- Question: Rule 8 prohibits running shell commands in this session, so `pytest` has not been executed after implementing WP4 and updating the test suite.
- What I did for now: Verified all imports, function signatures, type annotations, static check error codes, and 25-node `reference_dag.yaml` paths by careful static inspection of `core/`, `policy/`, `tools/`, `dag/`, and both test files.
- Options:
  - Orchestrator runs `.venv/Scripts/python.exe -m pytest -q` (including `tests/pytest/test_dag.py` and `tests/pytest/test_integration.py`) to verify all unit and integration tests pass.
- Risk if left as is: Any subtle runtime, Pydantic, or test-assertion mismatch remains unverified until the orchestrator runs `pytest`.

## FIX1: Placement of `"auto_approved"` and `SignRequest.summary` in F1
- Where: `src/access_layer/dag/executor.py:_run_signing_step`, `docs/specs/FIX1_review_bugs.md` (Shared contract for F1)
- Question: The F1 shared contract specifies building a copy of `SignRequest` "whose `display` dict has one extra key, `"summary"`, holding exactly the dict returned by `policy.summaries.summarize`: `{"title": str, "lines": list[str], "sources": dict[str, str], "authorises": str}`, plus `"auto_approved": bool`." Should `"auto_approved"` live inside `display["summary"]` or as a sibling key on `display`? Also, should `SignRequest.summary` (the tool-built string) remain unchanged?
- What I did for now: Placed `"auto_approved": bool(is_auto)` inside `display["summary"]` (preserving `"summary"` as the single extra key on `display` and leaving all other `display` keys, `SignRequest.summary`, and `RunReport.summaries[step_id]` untouched).
- Options:
  - Keep `"auto_approved"` inside `display["summary"]` (matching "one extra key, `'summary'`").
  - Place `"auto_approved"` at the top level of `display` instead (would add two extra keys to `display`).
- Risk if left as is: If the browser page explicitly looks for `msg.display.auto_approved` instead of `msg.display.summary.auto_approved`, it will miss the flag.

## FIX1: Order of `no_submit_configured` check vs cap/balance checks and `summarize`
- Where: `src/access_layer/dag/executor.py:_run_signing_step`
- Question: When `submit=None` on a signing node, should `no_submit_configured` fail immediately at entry to `_run_signing_step` (before `spend_of`, `CapLedger.check`, `_balance_check`, `summarize`, and `approve`), or after `summarize` just before `AutoApprover.eligible` / `approve`?
- What I did for now: Checked `if submit is None` at entry to `_run_signing_step` so a missing submitter fails closed immediately without making `get_bal` RPC calls, requiring caps to be configured, calling `approve`, appending to `auto_approved`, or writing a synthetic `{"status": "no_bridge"}` output.
- Options:
  - Keep checking `submit is None` at entry to `_run_signing_step`.
  - Move the `submit is None` check after `summarize` (just before `AutoApprover.eligible` / `approve`) so cap/balance/mismatch checks and `RunReport.summaries` still run first.
- Risk if left as is: When `submit=None`, `RunReport.summaries` is not populated for the failed signing step and cap/balance errors on that step are masked by `no_submit_configured`.

## FIX1: `Fake` sign tools in `tests/pytest/test_dag.py` updated for parallel `F14` (`request_mismatch`)
- Where: `tests/pytest/test_dag.py` (`_build_fake_swap_tx`, `Fake.run`, `fake_swap`, `fake_approve`, `fake_permit`, `_run`)
- Question / Assumption: Agent POLICY is concurrently updating `spend_of` and `summarize` (`F14`) to verify `SignRequest` (`tx.to`, `tx.value`, `tx.data`, `typed_data.message`) against resolved arguments and raise `request_mismatch`. Existing `Fake` sign tools in `tests/pytest/test_dag.py` previously emitted dummy `tx={"to": ROUTER, "value": "0x0", "data": "0x"}` and `"0xalice"`/`"0xbob"` addresses that would fail `F14`.
- What I did for now: Updated `Fake` sign tools and `_run` in `tests/pytest/test_dag.py` to emit ABI-encoded `tx` / `typed_data` matching `src/access_layer/tools/` and valid 20-byte addresses (`ALICE`/`BOB`), while keeping all `display` fields aligned.
- Options:
  - Verify against Agent POLICY's `F14` implementation by running `pytest` once both agents finish.
- Risk if left as is: If Agent POLICY's `F14` check expects any additional field in `Fake` `SignRequest`s (e.g. `types` in `fake_permit`), `tests/pytest/test_dag.py` may need minor alignment.

## FIX1: Tests not executed after FIX1 edits (Rule 8: no shell commands)
- Where: `src/access_layer/dag/executor.py`, `src/access_layer/dag/preflight.py`, `tests/pytest/test_dag.py`, `tests/pytest/test_integration.py`
- Question: Rule 8 prohibits running shell commands, so `pytest` was not run after these FIX1 edits.
- What I did for now: Verified all modified files by static inspection.
- Options:
  - Orchestrator runs `.venv/Scripts/python.exe -m pytest -q` after all parallel FIX1 agents complete.
- Risk if left as is: Runtime behavior and cross-agent integration (`F1`, `F14`) remain unverified until `pytest` runs.

## FIX1: `make_tools` sign-tool delegation and `approval_needed` token/amount cross-check
- Where: `tests/pytest/test_dag.py:make_tools`, `src/access_layer/dag/executor.py:run_dag`
- Question:
  1. In `tests/pytest/test_dag.py`, `_build_fake_swap_tx` encoded `amountOutMin = 1` base unit (`1E-18` ETH) while `fake_swap` set `display["min_amount_out"] = "1"`, causing `policy._verify.verify_and_extract` (`F14`) to raise `request_mismatch`.
  2. In `src/access_layer/dag/executor.py`, auto-inserted `<nid>.approve` builds `approve_arg_values` from `needed["token"]` and `needed["amount"]` returned by `policy.allowance.approval_needed`, without verifying that `needed["token"]` matches `arg_values["from"]` or `needed["amount"] <= arg_values["amount"]`.
- What I did for now:
  1. Replaced the hand-crafted fake sign-request builders in `tests/pytest/test_dag.py:make_tools` with delegation to the real `access_layer.tools.TOOLS` sign tools using a `FakeRpc` that answers `getAmountsOut` and `nonces` (and strips `needs_allowance` when `swap_needs_allowance=False`), and added non-monkeypatched tests `test_executor_real_request_mismatch_cancels_run` and `test_executor_bad_allowance_meta_cancels_run`.
  2. Left `src/access_layer/dag/executor.py` unchanged (its `except ModuleError` handlers already catch `request_mismatch` and `bad_allowance_meta` and cancel the run with `RunReport.cancel_reason = err.code` before calling `approve`/`submit`).
- Options:
  - Keep `executor.py` as is (relying on `swap`/`swap_and_send` tools and `policy.allowance`), or add an explicit check in `executor.py` verifying `needed["token"]` matches `arg_values["from"]` and `needed["amount"] <= arg_values["amount"]`.
- Risk if left as is: A buggy or untrusted custom `swap` tool returning `needs_allowance` for a different token than `from` would have `approve` checked against `needed["token"]` while inheriting `from`'s trust/origins; `pytest` still needs to be run by the orchestrator (Rule 8).
