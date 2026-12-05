# FIX26 Report

## Test and Build Results
- **Pytest before:** `814 passed in 17.35s`
- **Pytest after:** `815 passed in 16.14s`
- **Page build (`npm --prefix web run build`) last line:** `✓ built in 3.30s`

## Caps Added (`examples/send_eth/policy.json`)
All tokens known on chain `31337` in `src/access_layer/core/tokens.py` (`_MAINNET`):
- `ETH`: kept as is (`{"per_request": "1.0", "per_recipient": "1.0"}`)
- `WETH`: added `{"per_request": "1.0", "per_recipient": "1.0"}`
- `USDC`: added `{"per_request": "500", "per_recipient": "500"}`
- `USDT`: added `{"per_request": "500", "per_recipient": "500"}`
- `DAI`: added `{"per_request": "500", "per_recipient": "500"}`

## Changes by File and Line
- `examples/send_eth/policy.json` (lines 7–22): added `WETH`, `USDC`, `USDT`, and `DAI` caps under `"caps"`.
- `tests/pytest/test_policy.py` (lines 2295–2304): added `test_example_send_eth_policy_caps_stablecoins`, loading `examples/send_eth/policy.json` via `load_policy_file` and verifying `CapLedger(policy).check(symbol, Decimal("1"), BOB)` succeeds for `USDC`, `USDT`, and `DAI`.
- `tests/pytest/test_bridge.py` (line 1330): updated `warn_text` in `test_fix13_web_ui_reader_toggle_contract` to match the updated cloud-reader warning in `ComposerPanel.tsx`.
- `web/src/components/ComposerPanel.tsx` (lines 491–493): rewrote the cloud-reader warning to state that visible text from documents and web pages—after visibility filtering, screening, and masking of values—leaves this computer and is sent to the cloud model.
- `README.md` (line 170): updated the `Search provider (webfetch)` row to state that `0x` addresses are blocked, while names (including contact names) can reach the search provider.
- `README.md` (line 173): updated the `Browser wallet (EIP-6963, such as MetaMask)` row to state that only the unsigned transaction fields (`to`, `value`, `data`) or EIP-712 typed data are sent, and the approval summary stays on the page.
- `docs/DECISIONS_NEEDED.md` (line 120): marked the decimal-rounding item as `**Settled (FIX24):**` — computed amounts with more decimals than the token allows are rounded down (and the approval card says so), while typed, pasted, document, and web amounts are not rounded and are refused.

## Surfaced Notes
- **Existing string assertion in `tests/pytest/test_bridge.py`:** `test_fix13_web_ui_reader_toggle_contract` (line 1330) asserted the old `"The full text of your documents..."` string in `ComposerPanel.tsx`. Updated that assertion to match the new warning text so the test suite passes.
- **Duplicate mention in `README.md` (line 72):** Under `## Components`, line 72 still reads *"The wallet receives the unsigned transaction or typed-data payload and approval summary"*. Left untouched since section 2.2 specified the `"who sees what"` rows; flagged here for follow-up if desired.
