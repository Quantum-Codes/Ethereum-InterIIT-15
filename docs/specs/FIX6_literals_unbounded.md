# FIX6: literals in `math` are no longer limited to 2..20

Team ruling of 15 Nov: the 2..20 bound is arbitrary and is removed. A plan may write any whole number,
including 0 and 1. Read `docs/specs/COMMON.md` first. Surfaced file: `docs/surfaced/FIX6.md`.

You may edit anything under `src/access_layer/`, `tests/`, `prompts/one_model.txt`,
`prompts/parts/one_head.txt`, `prompts/parts/one_dag_rules.txt`, `prompts/TEST_CASES.md`, `docs/modules/`.
Do NOT touch `web/`, `bench/`, `prompts/two_model_*`, `prompts/parts/builder_*`, `prompts/parts/dag_rules.txt`.
Run the suite with `.venv/Scripts/python.exe -m pytest -q --tb=short`; it passes today (637) and must pass
when you finish. `prompts/one_model.txt` must stay byte-for-byte `parts/one_head.txt` +
`parts/one_dag_rules.txt`. No git command that changes state.

## 1. The grammar
- `literal_ok` accepts `'yes'`, `'no'` and any non-negative whole number written in plain digits, at most
  30 digits, no sign, no decimal point, no exponent, no leading zeros except the single digit `0`.
  (Negative numbers and decimals stay out: a decimal amount is always a user value and so a placeholder.)
- Literals are still allowed only inside `math` expressions and conditions, as today
  (`literal_position` unchanged). Update the `literal_bound` message and every doc that says "2..20".
- Division by a literal 0 must fail the node with the error `math` already uses for division by zero
  (find it; if there is none, add `division_by_zero`), never a Python exception. Test it.

## 2. A number the planner wrote is not a number the user wrote (new guard)
Today `policy/trust.py::from_literal` gives a literal empty origins and treats it as trusted. With the bound
gone, `math(5000)` feeding `send` would be an amount nobody typed, carrying a trusted label. Close this:
- A literal `Value` gets the origin `planner`. Add `planner` to the known origins. It is NOT a trusted
  origin for auto-approval or for the spender/`from` trust checks.
- Origins combine through `math` as they do today (union). So `<amount_1> / 2` has origins
  `{user, planner}`.
- Rule for sign tools: an amount whose origins are ONLY `{planner}` (no user, chain, document or web
  value went into it) is refused statically where the kinds allow it to be known, and in policy at run
  time, with `planner_only_amount`. An amount with `planner` mixed with other origins is treated exactly
  as that amount would be treated without `planner` (so "half of <amount_1>" behaves as it does today:
  same trust, same auto-approve eligibility, same summary label). In other words `planner` never lowers
  the trust of a mixed value and never counts as a source by itself.
- Conditions: a literal on either side of a comparison is always fine.
- `ask_user` questions and final outputs: unaffected.
Check every place that inspects origins (`policy/trust.py`, `policy/_verify.py`, caps, summaries,
auto-approve, executor, static checks, `core/contracts.py` origin validation) so `planner` is known
everywhere and nothing raises `bad_origin`.

## 3. Prompt
- Replace the "small whole numbers (2..20)" rule with: whole numbers may be written directly inside
  `math` and conditions (for counting words such as "half" -> 2, and for comparisons such as `<= 0`);
  an amount, price or threshold the user typed is always its placeholder, never retyped as a number; a
  number the planner writes can never be the whole amount of a transfer, swap or approval.
- The expiry example (Example 10 or wherever `math(<output_1> - <output_1>)` is used to make a zero)
  becomes a direct comparison with `0`.
- Keep the tool table in the form the prompt test parses.

## 4. Tests (each fails without its change)
Literals 0, 1, 21, 1000000 accepted; `-1`, `1.5`, `007`, `1e3`, a 31-digit number rejected; a condition
`<output_1> <= 0` on `get_permit2_expiry_time(..., 'no')` passes `check_dag` and runs correctly for
expired and not expired; division by literal 0; `math(5000)` into `send` amount refused with
`planner_only_amount` (static and policy); `<amount_1> / 2` into `send` behaves exactly as before
(same summary lines, same auto-approve outcome as today: assert against the current behaviour);
`from_literal` origins; the prompt tests updated.
Update `tests/pytest/test_dag.py::test_fix5a_condition_grammar_facts_for_already_expired` to the new facts.

## Surface in `docs/surfaced/FIX6.md`
Anything you had to interpret, and every place where a literal-only value can still reach a signing
argument other than an amount (slippage, for example): say what happens there today; do not change it.

## Report
Final pytest line; files changed; tests added; surfaced entries; anything not done and why.
