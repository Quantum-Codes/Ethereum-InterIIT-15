# FIX53 report: exact swap checks (C1), swap router from settings (C2), spender name = address (C6)

Built by the team lead's session on 1 Dec 2026 (no separate spec; the findings are C1, C2 and C6 in the outside-model
audits). C5 (signatures per run, calldata size) was declined by the team lead and logged as limitation FL-076.

## What changed
- `src/access_layer/policy/_verify.py`
  - `_verify_swap` (C1): path offset must be exactly 0x80 / 0xa0 (canonical); no words after the path; route direct
    or one hop via WETH (what `tools/swap.py` `_path` builds); `amountOutMin > 0`; deadline in the future and at most
    `_MAX_SWAP_DEADLINE_SECONDS` (3600) ahead; a plain swap (not swap-and-send) must pay out to the user's account.
    Takes `account` and `now`.
  - `_verify_spender` (C6): when a spender table is given, a spender name must be in it and map to the decoded
    spender address; `me` is exempt (it is the account). The table is passed through a context variable set by
    `verify_and_extract(..., spender_table=...)`; direct calls without a table behave as before.
- `src/access_layer/policy/caps.py`, `summaries.py`: `spender_table` passed through to the verifier.
- `src/access_layer/dag/executor.py` (C2): builds the spender table (chain defaults plus settings spenders, as
  `tools/base.py` `resolve_spender` does), passes it to `spend_of` and `summarize`, and for swaps passes
  `expected_router` (settings `exchange_router`, else the table's `uniswap_v2_router`); no router means refuse with
  `no_exchange_router`.

## Not done (limitation)
- Min-out floor against an independent price quote: the verifier has no second price source, so it can only require
  `amountOutMin > 0` and match the builder's display. The slippage cap is enforced by the swap tool itself.

## Tests
- New: `tests/pytest/test_fix53_swap_and_spender_checks.py` (16 tests: honest swaps for token-token, ETH-token and
  token-ETH still verify; recipient swapped to another address with the builder's display changed too; extra word;
  non-canonical offset; unknown middle hop; zero min-out; past and far deadline; wrong router; executor passes the
  router; honest named spender; name pointing at another address; unknown name; no table keeps old behaviour).
- Updated: `tests/pytest/test_policy.py` (two swap requests used deadline 1,900,000,000 against a clock of 100 or the real
  clock; now within the window), `tests/pytest/test_dag.py` (two fakes accept the new keyword arguments).

## Checks (combined with FIX54 and FIX55, 1 Dec night)
- pytest: 1450 passed, 7 failed: the 4 known (2 zkAPI ticket file-mode tests on Windows, 2 Helios) and 3 caused by
  the 16:01 pull, not by these fixes (prompt files checked out with mixed line endings break two byte-compare tests;
  teammate commit ba17dd4 switched the shipped `planner_mode` to "cloud" while the settings test expects "local").
- Page build passes. Attack suite: 163 cases valid; all pass except the known MAL-006, TAM-008, TAM-009; the 17 swap
  cases pass.
