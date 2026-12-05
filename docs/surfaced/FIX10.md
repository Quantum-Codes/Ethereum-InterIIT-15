# Surfaced items — FIX10

## Start-up conflict check scoped to `access_layer.app` vs `PolicyConfig` / `access_layer.runner`
- Where: `src/access_layer/core/policy_config.py`, `src/access_layer/app/session.py:load_settings`, `src/access_layer/app/session.py:AppSession.__init__`, `src/access_layer/runner/run.py:load_policy_file`
- Question: FIX10 requires `PolicyConfig` and the policy JSON loader to accept whole numbers from `60` to `31536000`, while also requiring the app to fail at start-up with a clear config error if the configured maximum is below `PERMIT_DEADLINE_SECONDS` (`1800`). Should standalone `runner` (`load_policy_file` / `run_flow`) also reject values `< 1800`, or only `access_layer.app`?
- What I did for now: `PolicyConfig` and `runner.load_policy_file` validate only the `60..31536000` range (`bad_policy` / `bad_input_file`), while `app.load_settings` and `AppSession.__init__` reject `policy.max_permit_deadline_seconds < PERMIT_DEADLINE_SECONDS` (`1800`) with `ModuleError("app", "bad_settings", ...)`.
- Options: (1) Keep `< 1800` rejected only in `access_layer.app` so unit tests and `runner` flows with `ctx.config["deadline_ts"]` overrides can still test bounds like `60..1799`. (2) Also fail in `runner.run_flow` unless `deadline_ts` is set in `ctx.config`.
- Risk if left as is: A standalone `runner` invocation with `max_permit_deadline_seconds < 1800` and no `deadline_ts` override will build a `permit`/`sign_permit2_permit` request using `PERMIT_DEADLINE_SECONDS` (1800s) and then reject it at verification time with `bad_deadline`.

## Passing `max_permit_deadline_seconds` into `spend_of` and `summarize`
- Where: `src/access_layer/policy/caps.py:spend_of`, `src/access_layer/policy/summaries.py:summarize`, `src/access_layer/policy/_verify.py:verify_and_extract`, `src/access_layer/dag/executor.py:_run_signing_step`
- Question: Should `spend_of` and `summarize` accept `max_permit_deadline_seconds: Optional[int] = None` (defaulting to `86400`), or accept `policy: Optional[PolicyConfig] = None`?
- What I did for now: Added `max_permit_deadline_seconds: Optional[int] = None` (defaulting to `86400`, failing closed with `bad_deadline` if non-int/bool/`<= 0`) to `spend_of`, `summarize`, and `verify_and_extract`, and updated `dag.executor._run_signing_step` to pass `max_permit_deadline_seconds=ctx.policy.max_permit_deadline_seconds` the same way it already forwards `account=ctx.account` and `tokens=ctx.tokens`.
- Options: (1) Keep `max_permit_deadline_seconds: Optional[int] = None`. (2) Accept `policy: Optional[PolicyConfig] = None` in `spend_of` and `summarize`.
- Risk if left as is: Direct callers of `spend_of` or `summarize` outside `run_dag` must pass `max_permit_deadline_seconds=...` explicitly to override the `86400` default.

## Older prompt files did not match spec's assumed baseline
- Where: `prompts/two_model_1_planner.txt`, `prompts/two_model_2_dag_builder.txt`, `prompts/parts/builder_head.txt`, `prompts/parts/builder_tail.txt`, `prompts/parts/dag_rules.txt`
- Question: FIX10 §2 assumed these files still had 3-argument `get_permit2_expiry_time`, `amount_sum`, `<paste_k>`, and `2..20` bounds. None of those four strings existed in any of those five files (they were from an earlier pre-Permit2 revision; `dag_rules.txt` said `"small whole numbers that come from counting words"`, and `two_model_1_planner.txt` / `dag_rules.txt` lacked `get_permit2_expiry_time` and other newer tools). Should only `get_permit2_expiry_time(token, owner, spender, display)` and the whole-number literal rule be added, or all newer tools (`doc_search`, `allowance`, Permit2 tools, `transferfrom`, `revoke_allowance`)?
- What I did for now: Following "Do not otherwise rewrite them", updated the literal rule in `prompts/parts/dag_rules.txt` and `prompts/two_model_2_dag_builder.txt` to allow whole numbers (`<= 30` digits) using `one_dag_rules.txt` wording, added `get_permit2_expiry_time(token, owner, spender, display)` with the `'no'`/`'yes'` rule and wording from `one_dag_rules.txt` to `prompts/parts/dag_rules.txt`, `prompts/two_model_2_dag_builder.txt`, and `prompts/two_model_1_planner.txt`, and kept `two_model_2_dag_builder.txt == builder_head.txt + dag_rules.txt + builder_tail.txt`. Left `builder_head.txt` and `builder_tail.txt` untouched and did not add other newer tools.
- Options: (1) Minimal update (`get_permit2_expiry_time(token, owner, spender, display)` + whole-number literals only), as done. (2) Full sync of the two-model prompts with `one_dag_rules.txt`. (3) Retiring/removing the two-model prompts if unused.
- Risk if left as is: If the two-model prompts are used, they still do not cover the other newer tools (`doc_search`, `allowance`, `get_permit2_allowance`, `approve_permit2`, `sign_permit2_permit`, `revoke_allowance`, `transferfrom`).

## Public re-export of `PERMIT_DEADLINE_SECONDS` in `access_layer.tools`
- Where: `src/access_layer/tools/__init__.py` and `src/access_layer/app/session.py`
- Question: `PERMIT_DEADLINE_SECONDS` was defined in `access_layer.tools.base` and not in `access_layer.tools.__all__`. To respect `COMMON.md` Rule 4 (import only public package names across packages), should `PERMIT_DEADLINE_SECONDS` be exported in `access_layer.tools.__all__`?
- What I did for now: Exported `PERMIT_DEADLINE_SECONDS` in `src/access_layer/tools/__init__.py` and imported it via `from ..tools import PERMIT_DEADLINE_SECONDS` in `src/access_layer/app/session.py`.
- Options: (1) Export `PERMIT_DEADLINE_SECONDS` on `access_layer.tools`. (2) Import from `..tools.base` inside `app/session.py` (analogous to `policy/_verify.py` importing `PERMIT2`).
- Risk if left as is: Any test asserting an exact `access_layer.tools.__all__` tuple/list would see `"PERMIT_DEADLINE_SECONDS"` added.

## Runtime test suite not executed (shell commands prohibited)
- Where: Full test suite (`tests/`) and new FIX10 tests in `tests/pytest/test_contracts.py`, `tests/pytest/test_runner.py`, `tests/pytest/test_policy.py`, `tests/pytest/test_app.py`, `tests/pytest/test_front.py`
- Question: Do all existing tests and the 5 newly added FIX10 tests pass under pytest?
- What I did for now: Verified all edits by reading the modified files; did not run shell commands as instructed.
- Options: Run `.venv/Scripts/python.exe -m pytest -q` from the repository root (`code/`).
- Risk if left as is: Runtime behavior, edge cases, or test assertions remain unexecuted until the orchestrator runs the test suite.
