# FIX10: permit deadline bound as a setting; older prompts brought up to date

Read `docs/specs/COMMON.md` first. Surfaced file: `docs/surfaced/FIX10.md`. You cannot run shell commands.
Another agent is editing only `bench/planner_bench_v2`; do not touch `bench/` or `web/`.
Do NOT change `prompts/one_model.txt` or its two parts (`parts/one_head.txt`, `parts/one_dag_rules.txt`).
Every code change gets a test that fails without it; the suite (703 tests) must still pass.

## 1. `max_permit_deadline_seconds` (team decision, 15 Nov)
Today policy refuses an EIP-2612 permit deadline, or a Permit2 permit deadline or expiration, that is in
the past or more than 24 hours ahead (code `bad_deadline`; search `src/access_layer/policy/`).
- Add the setting `max_permit_deadline_seconds` to the policy configuration (`PolicyConfig` and the
  policy JSON loader). Default 86400. It must be a whole number from 60 to 31536000; anything else is
  the config error the loader already uses for bad values.
- Use it everywhere the 24 hour bound is applied. Read how other settings (the caps) reach those checks
  and pass it the same way. The refusal of a deadline in the past stays.
- The deadline the tools themselves set (`PERMIT_DEADLINE_SECONDS`, 30 minutes) is unchanged. If the
  configured maximum is below that value, the app fails at start-up with a clear config error rather
  than build permits it will then refuse.
- Document it in `docs/modules/policy.md` and `README.md`, and add the key with its default to the
  example policy file under `examples/`.
- Tests: the default behaves as today; a larger setting admits a deadline 3 days ahead; a smaller
  setting refuses one 2 hours ahead; out-of-range and non-integer values are rejected; the start-up
  conflict.

## 2. Older prompt files (team decision, 15 Nov)
`prompts/two_model_1_planner.txt`, `prompts/two_model_2_dag_builder.txt` and the parts that feed them
under `prompts/parts/` (`builder_*`, `dag_rules.txt`) still teach `get_permit2_expiry_time` with three
arguments.
- Update them to `get_permit2_expiry_time(token, owner, spender, display)` with the same rule and
  wording as `prompts/parts/one_dag_rules.txt`: `'no'` for math and conditions (the value is the seconds
  left, zero or negative when expired); `'yes'` only to show the user.
- While there, remove from those files what the one-model prompt no longer has: `amount_sum`,
  `<paste_k>` attachment ids, and the 2..20 bound on literals (a literal is now any whole number).
- Do not otherwise rewrite them. If a test checks how those files are built from parts, keep that rule
  intact (read `tests/pytest/test_front.py`).

## When you finish
Files changed, tests added, surfaced entries, anything not done with the reason.
