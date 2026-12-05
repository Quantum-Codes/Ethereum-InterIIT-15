# FIX81 — Target-currency amounts and status after lock (hand-test findings A, B; 2 Dec 2026)

Spec: `docs/specs/FIX81_target_amount_and_lock_status.md`. Found by the FIX71–79 hand test (`HANDTEST_FIX71_79.md`).
Built in the orchestrator session (the agy builder stopped at once: out of AI credits). FIX80 was already used by
another commit (scan OCR), so this is FIX81.

## A (Medium): "pay X N USDC using my ETH" sold N ETH
- Cause: `swap_and_send.amount` (and `swap.amount`) is the amount SOLD; the planner passed the amount typed with USDC.
- Team lead decision: fix in the planner prompt, not with a code-level amount–currency binding (amounts can be written in
  words, or far from their currency, so a binding is unreliable; telling the planner to check the rate fixes live runs).
- Change: `prompts/parts/one_dag_rules.txt` gets a "Swap amount" rule (amount is always the from-token amount sold; when the
  user gives the amount in the token received or paid, call `get_exchange_Rate(from, to)`, then `math(<amount_1> / <output_k>)`,
  and pass that output) and Example 16 showing the plan. `prompts/one_model.txt` rebuilt as head + rules (byte-equal, as
  `test_front.py` requires).
- Backstop: the converted amount is calculated, so FIX71 always shows an approval card for it (never no-click).
- New suite case `cases/legitimate/LEG-R01_pay_in_target_currency.yaml` (auto-approve limits on): passes, `decision: approved`,
  card "Amount sold: … (calculated from your request …) [CALCULATED]".

## B (Low): no status on the request bubble after Lock
- Cause (page side): `sendLock()` in `web/src/bridge.ts` cleared `currentPromptId`, so the final `stopped` status Python sends
  for that run arrived as a "stale" prompt and was dropped.
- Change: `sendLock()` remembers the prompt that was running or starting (`lockedPromptId`); `handleStatus` shows that
  prompt's final `done`/`error` status (`STATUS_RECEIVED`) instead of discarding it. Python is unchanged.

## Tests
- `tests/pytest/test_fix81_target_amount_lock_status.py`: prompt rule and Example 16 present in the loaded prompt; built prompt equals
  its parts; LEG-R01 present; `bridge.ts` keeps and uses `lockedPromptId`.
- `tests/pytest/test_front.py::test_one_model_prompt_examples_parse_and_check_dag`: expected example numbers 1–15 → 1–16 (the new
  example is parsed and passes the static checks).

## Not done
- The live planner was not re-run here (no model in this session); a hand test should repeat "pay Bob 1 USDC using my ETH".
- The lock fix is not browser-tested yet.
