# WP0 Surfaced Questions, Assumptions, and Cross-Module Findings

## `DictEntry.trusted` on mixed trusted and untrusted origins
- Where: `src/access_layer/dag/models.py:DictEntry.trusted`, `docs/specs/COMMON.md` (Vocabulary), `docs/specs/WP0_contracts.md` (`dag/models.py DictEntry`)
- Question: Both `COMMON.md` and `WP0_contracts.md` state that a `DictEntry` is trusted if `origins` *contains* `user` or `address_book`. By contrast, `COMMON.md` states a tool output is trusted only if *every* input is trusted. For a mixed set such as `{"user", "web"}`, should `DictEntry.trusted` be `True` (contains `user`/`address_book`, e.g., user-confirmed value) or `False` (all origins must be in `{"user", "address_book"}` to prevent taint laundering)?
- What I did for now: Implemented the exact predicate stated in both specs (`bool(self.origins & {"user", "address_book"})`) so mixed sets containing `user` or `address_book` return `True`.
- Options:
  - Keep `bool(self.origins & {"user", "address_book"})`: matches current wording; allows user-confirmed values from untrusted sources to be marked trusted.
  - Change to `self.origins <= {"user", "address_book"}`: treats any entry with an untrusted origin as tainted (`trusted=False`), preventing taint laundering if a producer merges origins onto one `DictEntry`.
- Risk if left as is: If a downstream component merges `web`/`doc` provenance into a `DictEntry` alongside `user`, that entry will still report `trusted=True` and could bypass untrusted-input guards.

## `DictEntry` empty `origins` set
- Where: `src/access_layer/dag/models.py:DictEntry._validate_origins`, `docs/specs/WP0_contracts.md` (`dag/models.py DictEntry`)
- Question: The spec requires `origins` values to be in `COMMON`'s allowed origin names, but is silent on whether `origins=set()` (empty set) is permitted.
- What I did for now: Failed closed by raising `ModuleError("dag.models", "bad_origin", "origins must not be empty")` when `origins` is empty.
- Options:
  - Reject empty `origins`: guarantees every `DictEntry` has explicit provenance.
  - Allow empty `origins`: `trusted` would evaluate to `False`, treating provenance-less entries as untrusted.
- Risk if left as is: Any caller passing `origins=set()` expecting an untrusted provenance-less placeholder will receive `ModuleError("dag.models", "bad_origin", ...)` instead.

## `ToolResult.origins` validation and consistency with `ToolResult.trusted`
- Where: `src/access_layer/core/contracts.py:ToolResult`, `docs/specs/WP0_contracts.md` (`ToolResult`)
- Question: The spec adds `origins: set[str] = set()` to `ToolResult` referencing `COMMON` vocabulary, and keeps `trusted`, but does not specify (a) whether unknown origin names in `ToolResult.origins` should raise `ModuleError` (or what module/code), or (b) whether `ToolResult.trusted` must be derived from or consistent with `ToolResult.origins`. Note that existing tools (`check_registry`, `get_bal`, `websearch`, `send`) and `tests/pytest/test_dag.py` construct `ToolResult` without `origins` (relying on default `set()`), and `check_registry` sets `trusted=True` with default `origins=set()`.
- What I did for now: Allowed empty `set()` as default, validated any elements present in `ToolResult.origins` against `ALLOWED_ORIGINS` (raising `ModuleError("core.contracts", "bad_origin", ...)` on unknown strings), and kept `trusted` independent of `origins`.
- Options:
  - Validate `ToolResult.origins` against `ALLOWED_ORIGINS` and allow empty `set()` (current): catches typos while keeping all existing tools working.
  - Leave `ToolResult.origins` unvalidated (`set[str]`): allows arbitrary labels like `"math"` or `"tool"`, at the risk of silent typos in origin checks.
  - Couple `trusted` and `origins` (e.g., disallow `trusted=True` with untrusted origins like `"web"`): would require updating tools or careful handling when `origins=set()`.
- Risk if left as is: If a future WP expects non-COMMON origin labels in `ToolResult.origins` (e.g., `"math"`), `ToolResult` construction will fail with `bad_origin`. Conversely, because `trusted` and `origins` are uncoupled, a buggy tool could still return `ToolResult(tool=..., trusted=True, origins={"web"})`.

## `TokenCap` ordering between `per_request` and `per_recipient`
- Where: `src/access_layer/core/policy_config.py:TokenCap`, `docs/specs/WP0_contracts.md` (`core/policy_config.py`)
- Question: `TokenCap` requires `per_request > 0` and `per_recipient > 0`, but the spec does not say whether `per_request <= per_recipient` must hold (e.g., if `per_recipient` is a cumulative cap per recipient, `per_request > per_recipient` makes part of `per_request` unreachable).
- What I did for now: Enforced only finite `Decimal > 0` for both fields as stated in the spec, without enforcing `per_request <= per_recipient`.
- Options:
  - Keep independent (`> 0` only): avoids rejecting configs or tests that set `per_request` and `per_recipient` independently.
  - Enforce `per_request <= per_recipient` with `bad_policy`: catches misconfigurations where `per_recipient` is accidentally smaller than `per_request`.
- Risk if left as is: A user/operator config with `per_request > per_recipient` will load without error, though the tighter `per_recipient` cap would still govern at enforcement time.

## `PolicyConfig` cross-field validation and unknown keys
- Where: `src/access_layer/core/policy_config.py:PolicyConfig`, `docs/specs/WP0_contracts.md` (`core/policy_config.py`)
- Question: Three areas are unspecified for `PolicyConfig`:
  1. Whether keys in `auto_approve_limit` must also exist in `caps` (since tokens absent from `caps` are blocked), or satisfy `auto_approve_limit[sym] <= caps[sym].per_request`.
  2. How duplicate keys differing only by case (e.g., `{"usdc": ..., "USDC": ...}`) should be handled on load.
  3. Whether unknown extra fields (e.g., a typo like `slippage_max_bips: 100`) should be forbidden rather than silently ignored by Pydantic's default `extra="ignore"`.
- What I did for now:
  1. Left `auto_approve_limit` and `caps` independent (no cross-field subset check) so tests can configure either alone.
  2. Failed closed on case-colliding keys and empty/blank symbol keys by raising `ModuleError("core.policy_config", "bad_policy", ...)`, and stripped/upper-cased symbols (`sym.strip().upper()`).
  3. Kept Pydantic's default `extra="ignore"` (matching all other models in the repo).
- Options:
  - Require `auto_approve_limit` keys to be in `caps`: prevents dead auto-approve rules for blocked tokens, but would fail tests that only populate `auto_approve_limit`.
  - Set `model_config = ConfigDict(extra="forbid")` (converted to `ModuleError("core.policy_config", "bad_policy", ...)`): prevents silent policy-file typos, at the cost of rejecting configs with extra metadata keys.
- Risk if left as is: A typo in a policy config key (e.g., `slippage_max_bips`) will be silently ignored and fall back to the default (`100` bps) instead of failing closed.

## Existing DAG/Tool arg validation does not yet handle `ArgSpec.optional`
- Where: `src/access_layer/dag/static_checks.py:check_dag` (line 138), `src/access_layer/tools/base.py:Tool.check_args` (lines 19-22), `src/access_layer/dag/executor.py:run_dag` (line 94)
- Question: `WP0` adds `ArgSpec.optional: bool = False`, but existing `static_checks.py` checks `len(pc.args) != len(spec.args)` and `Tool.check_args` checks `sorted(args) != sorted([a.name for a in self.spec.args])`. Neither accepts omitted optional trailing arguments yet. (These files are outside WP0's owned files.)
- What I did for now: Did not edit `static_checks.py`, `tools/base.py`, or `executor.py` per Rule 5.
- Options:
  - Update `check_dag` and `Tool.check_args` in the DAG/tools WP to count required args (`sum(not a.optional ...)` to `len(spec.args)`) and only require non-optional keys in `Tool.check_args`.
- Risk if left as is: Any tool that declares an `optional=True` trailing argument will fail `arg_count` in `check_dag` and `bad_arguments` in `Tool.check_args` when the optional argument is omitted.

## `dag/static_checks.py:dict_map` assigns trusted `{"user"}` origin to plain dict entries
- Where: `src/access_layer/dag/static_checks.py:dict_map` (line 32)
- Question: `dict_map` converts plain `(placeholder, value)` pairs into `DictEntry(placeholder=k, value=v)` when `v` is not already a `DictEntry`. With `DictEntry`'s default `origins={"user"}`, any plain-dict entry is implicitly marked `trusted=True`.
- What I did for now: Did not edit `static_checks.py` per Rule 5.
- Options:
  - Reject non-`DictEntry` values in `dict_map` (fail closed) or require explicit `DictEntry` construction at every caller so untrusted values cannot accidentally receive `origins={"user"}`.
- Risk if left as is: If any caller passes raw `dict[str, Any]` values from an untrusted source into `check_dag`/`run_dag`, `dict_map` will silently mark them `trusted=True`.

## Untested checks (Rule 8: no shell commands)
- Where: `tests/pytest/test_contracts.py` and existing test suite (`tests/pytest/test_dag.py`, `tests/pytest/test_bridge.py`)
- Question: Because shell commands are forbidden for this agent, `pytest` could not be executed after making WP0 changes.
- What I did for now: Carefully verified imports, Pydantic v2 validators, and compatibility with existing tests by static inspection.
- Options:
  - Orchestrator runs `.venv/Scripts/python.exe -m pytest -q` to verify `tests/pytest/test_contracts.py` and all existing tests pass.
- Risk if left as is: Any runtime/Pydantic-version discrepancy (e.g., validator signatures or exception propagation) would remain undetected until the orchestrator runs the test suite.
