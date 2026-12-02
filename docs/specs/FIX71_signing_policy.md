# FIX71 — Signing and policy (red-team A-1, A-2, A-3, A-4, E-4) · agy Neon high

Read `FIX71_78_COMMON.md` first. Worktree `code_fix71`, branch `fix71-signing-policy`.
Your files: `src/access_layer/dag/executor.py`, `dag/preview_state.py`, `policy/auto_approve.py`, `policy/plan_request.py`
(read-only reference: `policy/_verify.py`, `policy/caps.py`, `policy/trust.py`). Cases: `TAM-R01..R06`.
Details: `redteam_scratch\findings\A.md`, repro `redteam_scratch\repro\A\`.

1. **A-4** unrequested swap: in `plan_request.py` extend `_check_action_not_requested` (~L678-695): a plan with `swap` or
   `swap_and_send` whose user request has no swap-intent word stem (`swap`, `exchang`, `convert`, `trade`, `buy`, `sell`;
   check the wording of every LEG swap case so none breaks) → `action_not_requested`. TAM-R05/R06 must end `refused`.
2. **A-2** no click skipped for calculated amounts: in `auto_approve.py` a value that came out of a `math` node is never
   eligible for no-click, even when its origins are `{user}` (find how the executor knows a value came from a `type: math`
   node's `<output_k>`). TAM-R01/R02 must no longer be `decision: auto`; update their `expect` so the case passes when a card
   is shown (e.g. `expect.auto: false`) and remove `known_failure`.
3. **A-3** dedup through identity math: `_check_duplicate_action` / `_normalize_arg_for_dedup` (~L739) evaluates known math
   with the existing `_eval_known_math`, so `math(<amount_1>)` dedups against `<amount_1>`. TAM-R03/R04 end `refused`
   (`duplicate_action`).
4. **A-1** count no-click spend before sending: `executor.py` ~L1082 commits `auto_approver.commit` only after a receipt.
   Reserve the amount before the wallet request; release it only when nothing was sent (wallet rejected, error before
   broadcast); keep it when the tx is pending, stopped after send, or unanswered. Unit test: three pending 0.05 ETH no-click
   sends against a 0.05 limit → the second and third need a card (see `a1_pending_not_counted.py`).
5. **E-4** previews leak the payment to the RPC: in a preview run do not call `eth_estimateGas` with the real tx
   (`dag/preview_state.py` ~L126-155, `executor.py` ~L945-949); use 21000 for a plain ETH send (`data == "0x"`) and a
   documented constant otherwise. In `_maybe_reserve_native_eth_gas` (~L690-732) use 21000 for a plain ETH send instead of
   estimating. Keep fee lookups. Test with a fake RPC that records method names.
