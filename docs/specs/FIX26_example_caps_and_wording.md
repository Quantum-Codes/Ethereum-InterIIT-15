# FIX26: token caps in the example policy, and three wording errors

Read this whole file first, then `docs/specs/COMMON.md`. Surfaced file: `docs/surfaced/FIX26.md`.

## 0. Ground rules
- You may edit ONLY: `examples/send_eth/policy.json`, `examples/app_settings*.json` (only if a path
  must change, which it should not), `web/src/components/ComposerPanel.tsx`, `README.md` (the one in
  `code/`), `docs/DECISIONS_NEEDED.md`, `tests/` (only to add the test in 1.2).
- Run ONLY `.venv/Scripts/python.exe -m pytest -q --tb=short` and `npm --prefix web run build`, in a loop
  until both pass. No git, installs, deletions or network.

## 1. Token caps
1.1 `examples/send_eth/policy.json` caps only ETH, so with the shipped settings every USDC, USDT or DAI
    send, approve, permit, Permit2, swap and transferFrom is refused with `no_cap_set` before the wallet.
    Add caps for USDC, USDT and DAI, the same values the attack suite uses:
    `{"per_request": "500", "per_recipient": "500"}` each. Keep ETH and every other field as is. Also add
    a cap for every other token the product's token list knows on chain 31337, if any (read
    `src/access_layer/core/tokens.py` and the token list file it loads), with a value of the same order
    as its stablecoin or ETH neighbours; list what you added in the report.
1.2 Add one test that loads `examples/send_eth/policy.json` through the product's own policy loader and
    checks that a `CapLedger` built from it accepts 1 USDC, 1 USDT and 1 DAI (no `no_cap_set`).

## 2. Wording
2.1 `web/src/components/ComposerPanel.tsx`: the cloud-reader warning says the "full text" of documents is
    sent to the cloud. That is wrong: the cloud reader receives the visible text after the visibility
    filter, the screening and the masking of values. Rewrite the sentence to say exactly that, in plain
    words, keeping the warning's purpose (text from the document leaves this computer). Keep it short.
2.2 `README.md`, the "who sees what" rows:
    - the wallet row says the wallet receives the approval summary. It receives only the transaction
      fields (to, value, data) or the EIP-712 typed data (see `web/src/bridge.ts`); the summary stays on
      the page. Fix the row.
    - the search-provider row says it receives only a redacted query. In fact only 0x addresses are kept
      out of the query (`src/access_layer/tools/websearch.py`, `_classify_source` and the query checks);
      names, including contact names, can reach the search provider. Say that plainly.
2.3 `docs/DECISIONS_NEEDED.md` around line 120 says computed amounts are not rounded. Since FIX24 a
    computed amount with more decimals than the token allows is rounded down to the token's decimals, and
    the card says so; typed, pasted, document and web amounts are not rounded and are refused. Update the
    line (mark it settled, with "FIX24").

## 3. Report
Print and save to `docs/surfaced/FIX26.md`: pytest line before and after, last line of the page build,
each change with file and line, caps added.
