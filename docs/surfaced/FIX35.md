# FIX35 Report: Per-Chain Token and Spender Tables; Swaps on Sepolia

## Test and Build Results
- **pytest before**: `868 passed in 20.62s`
- **pytest after**: `874 passed in 19.88s`
- **Page build (`npm --prefix web run build`)**: `✓ built in 3.55s`

## Files Changed
- [tokens.py](file:///D:/Code/0%20InterIIT%20Ethereum/code/src/access_layer/core/tokens.py) — added `chain_name()`, `Token.verified`, `_SEPOLIA` (`ETH`, `WETH`, `USDC` with `verified=False` on contract addresses), `default_token_list()` returning Mainnet (`1`), Anvil (`31337`), and Sepolia (`11155111`), and `token_not_on_chain` in `TokenList.get()` when a known symbol is absent on the active chain.
- [base.py](file:///D:/Code/0%20InterIIT%20Ethereum/code/src/access_layer/tools/base.py) — added `SEPOLIA_UNISWAP_V2_ROUTER`, `SEPOLIA_UNISWAP_V2_FACTORY`, `DEFAULT_SPENDERS_BY_CHAIN`, `SPENDER_METADATA_BY_CHAIN` (`verified: False` for Sepolia), `default_spenders_for_chain()`, `spender_not_on_chain` in `resolve_spender()`, and shared `quote_amounts_out()` converting failed/zero quotes to `no_liquidity`.
- [get_exchange_rate.py](file:///D:/Code/0%20InterIIT%20Ethereum/code/src/access_layer/tools/get_exchange_rate.py) — resolved tokens/router per chain (`exchange_not_on_chain` if missing) and used `quote_amounts_out()` for `no_liquidity`.
- [swap.py](file:///D:/Code/0%20InterIIT%20Ethereum/code/src/access_layer/tools/swap.py) — resolved router per chain (`exchange_not_on_chain` if missing) and used `quote_amounts_out()` (and `min_out <= 0` -> `no_liquidity`).
- [session.py](file:///D:/Code/0%20InterIIT%20Ethereum/code/src/access_layer/app/session.py) — removed the FIX32 `_session_token_list()` stop-gap, added `verified` support to `ExchangeOption` / `_EXCHANGE_OPTION_KEYS`, added `_exchange_matches_chain()` (allowing `chain_id: 1` on Anvil `31337`, refusing explicit mismatched exchanges with `exchange_not_on_chain`), and selected matching fallback exchange when `prompt.exchange` is omitted.
- [state.ts](file:///D:/Code/0%20InterIIT%20Ethereum/code/web/src/state.ts) — updated `isExchangeOptionAvailable()` so Anvil (`31337`) keeps Mainnet (`1`) exchanges enabled while Sepolia (`11155111`) greys them out (and vice versa).
- [app_settings.json](file:///D:/Code/0%20InterIIT%20Ethereum/code/examples/app_settings.json), [app_settings.cloud.json](file:///D:/Code/0%20InterIIT%20Ethereum/code/examples/app_settings.cloud.json) — added `uniswap-v2-sepolia` (`chain_id: 11155111`, `"verified": false`, `"_note": "verify on chain"`).
- [README.md](file:///D:/Code/0%20InterIIT%20Ethereum/code/README.md) — updated Sepolia support note and added the per-chain exchanges and tokens table with every Sepolia entry marked **unverified**.
- [WORKLOG.md](file:///D:/Code/0%20InterIIT%20Ethereum/code/docs/WORKLOG.md) — appended FIX35 entry.
- [test_fix32.py](file:///D:/Code/0%20InterIIT%20Ethereum/code/tests/pytest/test_fix32.py) — updated the README assertion in `test_fix32_web_and_readme_contracts` that previously checked the FIX32 stop-gap sentence.
- [test_fix35.py](file:///D:/Code/0%20InterIIT%20Ethereum/code/tests/pytest/test_fix35.py) (new) — added 6 tests covering FIX35 requirements.
- [FIX35.md](file:///D:/Code/0%20InterIIT%20Ethereum/code/docs/surfaced/FIX35.md) (new) — this report.

## Tests Added (`tests/pytest/test_fix35.py`)
1. `test_fix35_mainnet_anvil_unchanged_and_sepolia_tokens_added`
2. `test_fix35_missing_token_on_sepolia_refused_token_not_on_chain`
3. `test_fix35_sepolia_spenders_and_refusals`
4. `test_fix35_zero_and_failed_quote_give_no_liquidity`
5. `test_fix35_session_exchange_not_on_chain_and_stopgap_removed`
6. `test_fix35_web_and_readme_contracts`

## Per-Chain Table (Exchanges, Spenders, Tokens)

**Every Sepolia address below is unverified until checked on chain.**

| Chain | Chain ID | Exchanges / Spenders | Tokens | Verification Status |
|---|---|---|---|---|
| **Mainnet** | `1` | Uniswap V2 (`0x7a250d5630B4cF539739dF2C5dAcb4c659F2488D`), SushiSwap V2 (`0xd9e1cE17f2641f24aE83637ab66a2cca9C378B9F`), Permit2 (`0x000000000022D473030F116dDEE9F6B43aC78BA3`), Aave V3 (`0x87870Bca3F3fD6335C3F4ce8392D69350B4fA4E2`), Uniswap Universal Router (`0x3fC91A3afd70395Cd496C647d5a6CC9D4B2b7FAD`) | ETH (native, 18), WETH (`0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2`, 18), USDC (`0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48`, 6), USDT (`0xdAC17F958D2ee523a2206206994597C13D831ec7`, 6), DAI (`0x6B175474E89094C44Da98b954EedeAC495271d0F`, 18) | Existing Mainnet entries (SushiSwap V2 marked verify on chain in settings) |
| **Anvil (Mainnet fork)** | `31337` | Same as Mainnet (`1`) | Same as Mainnet (`1`) | Existing Anvil entries |
| **Sepolia** | `11155111` | Uniswap V2 Router02 (`0xeE567Fe1712Faf6149d80dA1E6934E354124CfE3`, factory `0xF62c03E08ada871A0bEb309762E260a7a6a880E6`), Permit2 (`0x000000000022D473030F116dDEE9F6B43aC78BA3`). No SushiSwap, Aave, or Universal Router. | ETH (native, 18), WETH (`0xfFf9976782d46CC05630D1f6eBAb18b2324d6B14`, 18), USDC (`0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238`, 6). No USDT or DAI. | **All Sepolia contract addresses unverified (`verified: false`)** |

## What Only Unit Tests Verified
- All Sepolia token/spender/exchange resolutions, `token_not_on_chain` / `spender_not_on_chain` / `exchange_not_on_chain` refusals, `no_liquidity` quote failure handling, and `AppSession` Sepolia swap execution were verified only with `FakeRpc` and fake bridge test doubles (no network access in this environment).
- Web UI exchange dropdown availability (`isExchangeOptionAvailable`) and greying out were verified via `tsc --noEmit && vite build` and source contract assertions, not live browser/MetaMask interaction.

## Unverified Sepolia Addresses
- **Every Sepolia contract address is unverified** (marked `verified=False` / `"verified": false` in code, settings, and `README.md`):
  - Uniswap V2 Router02: `0xeE567Fe1712Faf6149d80dA1E6934E354124CfE3`
  - Uniswap V2 Factory: `0xF62c03E08ada871A0bEb309762E260a7a6a880E6`
  - WETH: `0xfFf9976782d46CC05630D1f6eBAb18b2324d6B14`
  - USDC (Circle): `0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238`
  - Permit2: `0x000000000022D473030F116dDEE9F6B43aC78BA3`
