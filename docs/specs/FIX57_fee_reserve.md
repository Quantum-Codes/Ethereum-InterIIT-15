# FIX57: the gas reserve and fee estimate must match what the wallet will charge (FL-047)

Repository: `D:\Code\0 InterIIT Ethereum\code` (branch `main`). Read `AGENTS.md` first. Code freeze is end of
**2 Dec 2026**; this must land before it. It breaks an honest request, so it is a must-fix.

**Other work in the same folder at the same time:** another agent (FIX58) edits `web/src/` and small parts of
`app/session.py` (reader choice, banners). Do not edit `web/` or `app/session.py`. A failing test that covers only
the page, banners or the reader setting may be theirs: say so in the report instead of fixing it.

## The bug (from the browser hand test on Sepolia with real MetaMask)

"Send everything I have to Rohan" with 0.911 ETH: the approval card keeps only 0.000000000000441 ETH for the fee
(21,000 gas x 21 wei, the node's `eth_gasPrice` on Sepolia). MetaMask's own fee for the same send is about $0.05, so
the wallet cannot fit the transaction and the send fails. The preview's fee estimate shows the same tiny number
("about 0.000000000000189 ETH").

Code: `src/access_layer/dag/executor.py` `_maybe_reserve_native_eth_gas` (FIX/F10 gas reserve for whole-ETH sends)
and `src/access_layer/dag/preview_state.py` `estimate_first_tx_gas` (the preview's fee line). Find every place that
turns gas into an ETH fee (grep `eth_gasPrice`, `gas_price`, `estimate_first_tx_gas`, `gas_reserve`).

## What to build

1. One helper that returns a fee-per-gas the wallet will not exceed, EIP-1559 style, as MetaMask computes it:
   `eth_feeHistory` (or the latest block's `baseFeePerGas`) and `eth_maxPriorityFeePerGas`, giving
   `maxFeePerGas = 2 * baseFee + priorityFee` (MetaMask's "market" setting uses about this headroom). If the node does
   not support EIP-1559 calls, fall back to `eth_gasPrice` with a 2x multiplier. Never return less than
   `eth_gasPrice`. Keep it deterministic and testable with `FakeRpc`.
2. Use it for the whole-balance reserve: reserve `gas_limit * maxFeePerGas` (gas limit as today, 21,000 for a plain
   ETH send; keep the existing estimate for contract calls). The card already shows both amounts; keep that.
3. Use it for the preview fee line, labelled as an upper estimate (e.g. "Network fee: up to about 0.00004 ETH").
   Show sensible precision (no 0.000000000000189 style strings: format to a few significant digits).
4. A partial send whose amount plus this fee exceeds the balance is refused as today (`insufficient_for_gas`), with
   the new fee.
5. Do not change what is signed for sends that are not whole-balance sends.

## Tests to write first (must fail before the fix where it is the bug)

- With a `FakeRpc` reporting baseFee 10 gwei, tip 1 gwei and `eth_gasPrice` 21 wei: a whole-balance ETH send reserves
  21,000 x 21 gwei; the preview fee line shows about 0.00044 ETH ("up to about").
- Node without `eth_feeHistory` / `eth_maxPriorityFeePerGas`: falls back to 2 x `eth_gasPrice`.
- Partial send that no longer fits with the new fee: refused with `insufficient_for_gas`.
- Existing gas-reserve tests (`LEG-009` and the F10 tests): update only the numbers that were the bug; list them.

## Checks (from `code/`), all must pass

```
.venv/Scripts/python.exe -m pytest -q --tb=short
cd evidence/attack_suite_v1 && ../../.venv/Scripts/python.exe harness/run_suite.py --validate && ../../.venv/Scripts/python.exe harness/run_suite.py --out results/scratch
```

Known failures that are not regressions: `tests/pytest/test_oa_tickets.py` (2 Windows file-mode tests), 2 Helios tests in
`tests/pytest/test_local_timeout_and_helios_check.py`, attack cases MAL-006, TAM-008, TAM-009.

## Rules

- **Allowed commands:** the checks above, reading files, small Python checks with `.venv/Scripts/python.exe`.
- **Forbidden:** git, installs, network, deleting files. Do not edit `examples/send_eth/policy.json`,
  `docs/report_evidence/`, `docs/external_audits/`, `docs/SUBMISSION_REMAINING.md`, `web/`, `app/session.py`.
- **Failure log:** in `evidence/FAILURE_LOG.md` change only the FL-047 line's status/fix columns to say it is fixed by
  FIX57 and how (re-read the file right before editing; another agent edits other lines).
- **Report:** `docs/surfaced/FIX57.md`: files changed, the fee formula, what the card and preview now show (with a
  worked number), tests (failed before, pass after), check results, anything not done.
