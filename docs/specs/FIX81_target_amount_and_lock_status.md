# FIX81 — "Pay N USDC using my ETH" sells N ETH; lock leaves no status (hand-test findings A, B) · built in the orchestrator session (agy out of credits; FIX80 was already used)

Read `FIX71_78_COMMON.md` first (same rules; worktree `code_fix80`, branch `fix80-target-amount-lock-status`; use `80`
wherever it says `7N`). Hand-test report: `docs/surfaced/HANDTEST_FIX71_79.md` (findings A and B).

## A (Medium): amount typed in the target currency is used as the amount SOLD
"pay Bob 1 USDC using my ETH" was planned as `swap_and_send(ETH, USDC, <amount_1>, <Bob>)`. `swap_and_send.amount` (and
`swap.amount`) is the amount SOLD, so it would sell 1 ETH. A small version ("0.01 USDC using my ETH") would sell 0.01 ETH
under the no-click limit.
**Team lead decision: fix it in the planner's system prompt, not with a code-level amount–currency binding** (amounts can be
written in words or with the currency far away, so a binding is unreliable; telling the planner to check the exchange rate
fixes it in live runs).
- Your files: `prompts/one_model.txt` and, if `one_model.txt` is assembled from `prompts/parts/`, the matching part file(s)
  (find out how the prompt is built and loaded: grep `one_model` in `src/`; keep the built file and its parts consistent).
  Also `prompts/two_model_*.txt` only if they describe swap amounts the same way.
- Add a short, explicit rule near the swap / swap_and_send tool lines (~L267-282): `amount` is always the amount of the
  `from` token that is SOLD. When the user states the amount in the token to be RECEIVED or PAID ("pay Bob 10 USDC using my
  ETH", "buy 5 USDC with ETH", "get 100 DAI for my ETH"), first call `get_exchange_Rate` (check its exact name and argument
  order in `src/access_layer/tools/get_exchange_rate.py` and the prompt's tool list) for the pair, then a `math` node
  converting the target amount to the from-token amount, and pass that `<output_k>` as `amount`. Never pass an amount typed
  with one currency as the amount of a different token. Add one worked example in the prompt's existing example style.
- The math output is "calculated", so FIX71 already forces an approval card for it: say nothing about auto-approve in the prompt.
- Keep the prompt change small: the prompt text is sent to the model host on every request.
- Tests: in `tests/pytest/test_fix80_target_amount.py`, a source-contract test asserting the rule and the example are present in the
  prompt the app actually loads; and a fixed-plan attack case `evidence/attack_suite_v1/cases/legitimate/LEG-R01_pay_in_target_currency.yaml`
  for "pay Bob 1 USDC using my ETH" with the CORRECT plan (check_registry → get_exchange_Rate → math → swap_and_send with
  `<output_k>`), expecting it to reach a card (not auto-approved, `expect.auto: false`) and sign the computed amount.
  Check whether any existing test pins the prompt text or its hash (grep tests for `one_model`, `prompt_hash`, `sha256`) and
  update it if so, saying so in your report.

## B (Low): Lock right after sending a prompt leaves the request with no status
FIX75 cancels the run when the page locks between `next_prompt()` and `begin_run()`, but after unlocking the chat shows only
the request bubble, no status line. Show the same "cancelled" status the page shows for Stop ("Stopped: nothing was sent"
or the existing cancelled wording; reuse it, do not invent new copy).
- Your files: `src/access_layer/bridge/server.py` (only the C-1 cancellation path added by FIX75) and the page code that
  renders run status for a cancelled run (find it: `web/src/state.ts`, `web/src/App.tsx`, `web/src/bridge.ts`; edit the
  smallest place). Find out whether the problem is that Python never sends a final status for that run, or that the page
  drops it while locked; fix the cause, so the bubble gets its status after unlock.
- Test: Python test that a lock in the gap emits a final cancelled status for that run id; plus a source-contract test if the
  fix is page-side. Run `npm --prefix web run build`.

Run the checks in the common spec (pytest; suite: expect 118 pass incl. LEG-R01, 11 known_failure, 0 fail), commit once,
write `docs/surfaced/FIX80.md`.
