# FIX35: per-chain token and spender tables; swaps on Sepolia

Read this whole file, then the brief `../gap_check/EVIDENCE_brief_FIX33_35.md` section FIX35, then
`docs/surfaced/FIX32.md` (Sepolia RPCs) and `docs/surfaced/FIX34.md` (exchange options). Surfaced file:
`docs/surfaced/FIX35.md`.

## 0. Ground rules
- You may edit: `src/access_layer/core/tokens.py`, `src/access_layer/core/contracts.py`,
  `src/access_layer/tools/`, `src/access_layer/policy/`, `src/access_layer/app/`, `src/access_layer/
  bridge/`, `web/src/`, `examples/app_settings*.json`, `README.md`, `docs/WORKLOG.md` (append), `tests/`,
  `docs/modules/`. Not: `front/`, `prompts/`, `screening/`, `bench/`, `evidence/`.
- Run ONLY `.venv/Scripts/python.exe -m pytest -q --tb=short` and `npm --prefix web run build`, in a loop
  until both pass. No git, installs, deletions or network.
- You cannot look anything up. Use ONLY the addresses below for Sepolia; never invent one. Mark each
  `"verified": false` in code or data; the orchestrator verifies them on chain afterwards.

## 1. Addresses for Sepolia (chain 11155111), all to verify
- Uniswap V2 Router02 `0xeE567Fe1712Faf6149d80dA1E6934E354124CfE3`, factory
  `0xF62c03E08ada871A0bEb309762E260a7a6a880E6`.
- WETH `0xfFf9976782d46CC05630D1f6eBAb18b2324d6B14` (18 decimals).
- USDC (Circle) `0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238` (6 decimals).
- No SushiSwap, USDT or DAI for Sepolia: leave them out on that chain.
- Permit2 `0x000000000022D473030F116dDEE9F6B43aC78BA3` (same address on all chains; mark to verify).

## 2. Build
2.1 Token list and spender table keyed by chain id. Mainnet and Anvil (31337, a mainnet fork) keep today's
    entries exactly. Sepolia gets the entries in section 1 plus native ETH (replace the FIX32 stop-gap that
    adds ETH for 11155111 in `session.py`).
2.2 A token, spender or exchange with no entry on the run's chain: refused with a clear code
    (`token_not_on_chain`, `spender_not_on_chain`, `exchange_not_on_chain`) and a message naming the chain.
    The exchange dropdown greys out exchanges with no deployment on the wallet's chain.
2.3 A failed or zero quote (thin Sepolia liquidity, or no pair) becomes a clear refusal `no_liquidity`
    ("No pool with enough liquidity for <A> to <B> on <chain>"), never a crash.
2.4 README: a per-chain table of exchanges and tokens, every Sepolia entry marked "unverified" (the
    orchestrator will update it after checking on chain).

## 3. Tests
Mainnet/Anvil behaviour unchanged (existing suite); Sepolia token resolution; USDT on Sepolia refused
`token_not_on_chain`; SushiSwap on Sepolia refused or greyed; zero quote gives `no_liquidity`; the FIX32
stop-gap removed without breaking FIX32 tests.

## 4. Report
`docs/surfaced/FIX35.md`: pytest before/after, page build, files changed, tests added, the per-chain
table, what only unit tests verified, and that every Sepolia address is unverified.
