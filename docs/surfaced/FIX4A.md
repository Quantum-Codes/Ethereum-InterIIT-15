# Surfaced points: FIX4A (team rulings of 14 Nov, Python side)

## 1. ENS result as spender (`approve`, `permit`, `sign_permit2_permit`, and other spender tools)
- Where: `src/access_layer/tools/approve.py`, `src/access_layer/tools/permit.py`, `src/access_layer/tools/sign_permit2_permit.py`, `src/access_layer/dag/static_checks.py:check_dag`, `src/access_layer/policy/_verify.py:_check_trusted_spender`, `src/access_layer/tools/allowance.py`
- Question: FIX4A R1 asks to keep whatever the code does today for an ENS result as spender and surface what that is.
- What I did for now: Kept current behaviour untouched:
  1. `approve`, `permit`, `sign_permit2_permit` (as well as `revoke_allowance`, `get_permit2_allowance`, and `get_permit2_expiry_time`) declare `spender` `accepted=["string", "crypto_address"]`, NOT `"output:ens_resolve"`, so `dag.static_checks.check_dag` rejects `<output_k>` from `ens_resolve` as `spender` with `arg_type`.
  2. At runtime in `policy/_verify.py`, `_check_trusted_spender` requires `raw_arg.trusted` and `raw_arg.origins <= {"user", "address_book"}`; an `ens_resolve` result (`trusted=False`, `origins={"ens"}`) is also rejected with `untrusted_spender`.
  3. By contrast, the read tool `allowance(token, owner, spender)` continues to accept `"output:ens_resolve"` on `spender`.
- Options:
  - Keep blocking `output:ens_resolve` as spender on approvals/permits (ENS resolution is untrusted off-chain data under Rule D17 unless elevated by user confirmation).
  - Alternatively, allow `output:ens_resolve` only with explicit user confirmation / untrusted banner if ENS spenders are desired later.
- Risk if left as is: Low / fail-closed. Users cannot approve or permit an `.eth` spender directly via `ens_resolve` without supplying the resolved `0x` address themselves (or via `address_book`), which protects against compromised/stale ENS records becoming token spenders.

## 2. DAG cannot compare `get_permit2_expiry_time` with "now"
- Where: `src/access_layer/tools/get_permit2_expiry_time.py`, `src/access_layer/tools/math.py`, `src/access_layer/dag/static_checks.py`, `src/access_layer/front/tagger.py`
- Question: FIX4A R4 asks to surface whether a DAG can today compare `output:get_permit2_expiry_time` with the current time (`"now"`), without inventing one.
- What I did for now: Registered `get_permit2_expiry_time` and `output:get_permit2_expiry_time` (accepted by `math`, `cond`, and `ask_user`, and rejected elsewhere with `arg_type`) without adding any `"now"` / clock tool, placeholder, or literal. Today a DAG has NO `"now"` value available to `math` or `cond`:
  - `TOOLS` has no current-time / block-timestamp read tool.
  - `front.tagger` has no `<now>` placeholder.
  - `dag.static_checks.literal_ok` only permits literals `'yes'`, `'no'`, and integers `2..20`.
  - Consequently, a DAG can only compare `output:get_permit2_expiry_time` against a user-typed Unix timestamp (`<number_i>`), another `output:get_permit2_expiry_time`, or display the timestamp to the user via `ask_user` / the run output (`meta["expired"]` and `meta["seconds_left"]` are computed inside Python runtime rather than in `cond`).
- Options:
  - Leave as is: users ask for the expiry time / pass it into `ask_user`, or pass an explicit timestamp threshold (`<number_i>`).
  - Add a dedicated read tool (e.g., `get_now()` or `get_block_timestamp()`) or a `"now"` clock source later if conditional branching on Permit2 expiry is needed.
- Risk if left as is: Planner prompts like "renew my Permit2 allowance if it has expired" cannot express "expired relative to now" in a `cond` node today; only Python's `meta["expired"]` / `(expired)` annotation on `get_permit2_allowance` exposes expiry state at runtime.

## 3. Wall clock vs on-chain block timestamp in `get_permit2_allowance` and `get_permit2_expiry_time`
- Where: `src/access_layer/tools/get_permit2_allowance.py:GetPermit2AllowanceTool.run`, `src/access_layer/tools/get_permit2_expiry_time.py:GetPermit2ExpiryTimeTool.run`
- Question: FIX4A R4 describes `meta["expired"]` as `"compared with the latest block timestamp, the same clock get_permit2_allowance uses"`. In existing code, `get_permit2_allowance` actually compares `expiration <= now_ts` where `now_ts` is `ctx.config.get("now_ts")` or `int(time.time())` (host wall clock), rather than fetching `eth_getBlockByNumber("latest")`.
- What I did for now: Matched `get_permit2_allowance`'s exact clock (`ctx.config.get("now_ts")` falling back to `int(time.time())`) inside `get_permit2_expiry_time`, instead of adding an unrequested RPC `eth_getBlockByNumber` call.
- Options:
  - Keep both tools on `ctx.config["now_ts"]` / `int(time.time())` (avoids an extra RPC call and preserves existing `FakeRpc` fixtures).
  - Switch both `get_permit2_allowance` and `get_permit2_expiry_time` (and `policy/_verify.py` deadline checks) to query `eth_getBlockByNumber("latest")["timestamp"]` if strict on-chain clock semantics are required (e.g., on forked/time-warped Anvil).
- Risk if left as is: Against a time-warped local Anvil node where block timestamp differs from host wall clock (and `ctx.config["now_ts"]` is unset), `meta["expired"]` and `meta["seconds_left"]` reflect host wall-clock time rather than the forked chain's latest block timestamp.

## 4. `SignRequest.display["spender_label"]` vs `VerifiedSpend.spender_label` for raw spenders
- Where: `src/access_layer/tools/base.py:resolve_spender`, `src/access_layer/tools/approve.py`, `src/access_layer/tools/permit.py`, `src/access_layer/tools/sign_permit2_permit.py`, `src/access_layer/policy/_verify.py:_verify_spender`, `src/access_layer/policy/summaries.py`
- Question: When `resolve_spender(..., allow_raw=True)` receives a raw `0x` address, it returns `(checksum_addr, checksum_addr)`, so `SignRequest.display["spender_label"]` and `SignRequest.summary` contain the raw address string as label. Meanwhile `policy/_verify.py:_verify_spender` sets `VerifiedSpend.spender_label = None` whenever `raw_spender` starts with `0x`/`0X`, triggering `"Spender is not in the known-contract list"` in `policy.summaries`.
- What I did for now: Kept `resolve_spender` returning `(a, a)` as before so existing tool `SignRequest` shapes stay unchanged, while ensuring `policy/_verify.py` ignores `display["spender_label"]` for raw `0x` spenders (returning `spender_label=None`) and `policy.summaries` renders `"Spender is not in the known-contract list"`.
- Options:
  - Keep as is (`SignRequest.display["spender_label"] == spender` when raw; `policy` treats `0x` spenders as unlabelled).
  - Change `resolve_spender` to return `(a, None)` for raw `0x` spenders so `SignRequest.display["spender_label"]` is also `None`.
- Risk if left as is: Low. Any consumer reading `SignRequest.display["spender_label"]` directly (rather than `policy.summaries.summarize(...)`) sees the hex address repeated rather than `None`; the in-app approval summary uses `policy.summaries` and accurately warns `"Spender is not in the known-contract list"`.

## 5. Verification not run locally (shell commands disallowed)
- Where: Whole FIX4A patch across `src/access_layer/`, `tests/`, `prompts/`, and `docs/`
- Question: Under FIX4A / COMMON rules, shell commands cannot be run from this agent session, so `pytest` was not executed after our edits.
- What I did for now: Visually verified edited source files, `prompts/one_model.txt == prompts/parts/one_head.txt + prompts/parts/one_dag_rules.txt` line/tool-table alignment, and test imports/fixtures.
- Options: Orchestrator runs the full test suite (`.venv/Scripts/python.exe -m pytest -q`) and reports any failures.
- Risk if left as is: Any subtle runtime or test-fixture mismatch won't be caught until the orchestrator runs `pytest`.
