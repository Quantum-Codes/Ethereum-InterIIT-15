# WP6B: allowance and Permit2 tools, spender table, deadline, accepted kinds

Read `docs/specs/COMMON.md` first; every rule applies, above all rule 7 (surface, do not decide).
Surfaced file: `docs/surfaced/WP6B.md`. Then read every file in `src/access_layer/tools/`,
`src/access_layer/core/abi.py`, `src/access_layer/core/tokens.py`, `src/access_layer/policy/allowance.py`,
`tests/pytest/test_sign_tools.py`, `tests/pytest/test_read_tools.py`.

Another agent (WP6A) is working in parallel on `tools/doc_search.py`, `tools/websearch.py`,
`core/contracts.py` and `webfetch/validate.py`. Do not touch them.

## Files you own (touch nothing else)
- `src/access_layer/core/abi.py`
- every file in `src/access_layer/tools/` EXCEPT `doc_search.py` and `websearch.py`
- new: `tools/allowance.py`, `tools/transferfrom.py`, `tools/revoke_allowance.py`,
  `tools/approve_permit2.py`, `tools/sign_permit2_permit.py`, `tools/get_permit2_allowance.py`
- `tests/pytest/test_allowance_tools.py` (new), `tests/pytest/test_sign_tools.py`, `tests/pytest/test_read_tools.py`
- `docs/modules/tools.md`: add one section per new tool and update `approve`/`permit`. WP6A edits the
  `doc_search` and `websearch` sections of the same file; leave those two sections alone.

## Decided behaviour

### 1. `core/abi.py`
Add selectors (these are the real values; do not recompute or guess others):
- `"transferFrom(address,address,uint256)": "0x23b872dd"`
- `"allowance(address,address,address)": "0x927da105"` (Permit2's allowance read)
If you need a decoder for Permit2's `allowance` return value `(uint160 amount, uint48 expiration, uint48
nonce)`, three 32-byte words, add it here. If you need any other selector, surface it; do not invent one.

### 2. Spender table (`tools/base.py`)
```
DEFAULT_SPENDERS = {
    "aave": Aave V3 Pool (unchanged address),
    "uniswap": the Uniswap V2 router (CHANGED: it was Permit2),
    "uniswap_v2_router": the same router (alias, unchanged),
    "permit2": "0x000000000022D473030F116dDEE9F6B43aC78BA3",
    "uniswap_universal_router": "0x3fC91A3afd70395Cd496C647d5a6CC9D4B2b7FAD",
}
PERMIT2 = the Permit2 address, exported as a constant
```
`resolve_spender` gains a keyword `allow_raw: bool`. With `allow_raw=False` a `0x` address is rejected with
`raw_spender_rejected`. It also gains `allow_me: bool = False`: with it, the exact string `me` (any case)
resolves to `ctx.account` (`missing_context` if there is no account) with label `"you"`.

### 3. Raw spender addresses (team decision D17)
- `approve`, `permit`, `sign_permit2_permit`: `spender` accepts ONLY kind `string` (a table name).
  Remove `crypto_address` from the accepted kinds. Their `run` still calls `resolve_spender` with
  `allow_raw=True`, because the executor's own inserted approval before a swap passes the router address
  directly (see `policy/allowance.py`); the rejection of raw addresses written by the model happens in the
  DAG static checks through the accepted kinds. State this in each tool's docstring.
- `revoke_allowance` and the two read tools accept a raw address as well (kinds below).

### 4. Deadline (team decision D30)
`base.deadline(ctx)`: default is now 30 minutes (`PERMIT_DEADLINE_SECONDS = 1800`), still overridden by
`ctx.config["deadline_ts"]`. Used by `permit` and `sign_permit2_permit`. `swap` keeps its own 10 minutes;
if `swap` uses `base.deadline`, give it its own constant so its behaviour does not change.

### 5. New tools
`'me'` below is the quoted literal string `me`, meaning the connected account `ctx.account`.
Human units everywhere; convert with the token's decimals. Native ETH has no allowance:
`native_not_approvable` for every tool in this section.

**`allowance(token, owner, spender)`**: read, `output_trusted=False`, origins `{"chain"}`.
- `token`: `currency`. `owner`: `string` (`'me'` only), `crypto_address`, `output:check_registry`,
  `output:ens_resolve`. `spender`: `string` (a table name or `'me'`), `crypto_address`,
  `output:check_registry`, `output:ens_resolve`.
- Reads ERC-20 `allowance(owner, spender)` at `latest`. Value: `Decimal` in human units.
  `meta`: owner, spender, spender label, token. An allowance of `2**255` or more is reported with
  `meta["unlimited"] = True` and the value still the exact number.
- RPC failure -> `allowance_failed`.

**`transferfrom(token, from, to, amount)`**: sign, a `transaction` to the token calling
`transferFrom(from, to, amount)`.
- `token`: `currency`. `from`: `crypto_address`, `output:check_registry` (nothing else: an address from a
  document, a web page or ENS may never be pulled from). `to`: `string` (`'me'` only), `crypto_address`,
  `output:check_registry`, `output:ens_resolve`. `amount`: `amount`, `output:math`, `output:allowance`.
- Before building, read `allowance(from, ctx.account)`; lower than the amount -> `insufficient_allowance`
  (details: the allowance in human units). `from` equal to the account -> `bad_arguments`.
- `display`: action, token, token address, from, to, amount, amount in base units. Summary sentence:
  "Pull {amount} {symbol} from {from} to {to}".

**`revoke_allowance(token, spender)`**: sign, ERC-20 `approve(spender, 0)`.
- `spender`: `string` (table name), `crypto_address`. `resolve_spender(..., allow_raw=True)`.
- Do not use `exact_approval_amount` (it rejects zero). `display.action = "revoke_allowance"`, amount `"0"`.

**`approve_permit2(token, amount)`**: sign, ERC-20 `approve(PERMIT2, amount)`, exact amount, never unlimited
(`exact_approval_amount`). `amount`: `amount`, `output:math`. `display.spender_label = "permit2"`.

**`sign_permit2_permit(token, spender, amount)`**: sign, `typed_data`. Permit2 AllowanceTransfer
`PermitSingle`:
```
domain:  {name: "Permit2", chainId: ctx.chain_id, verifyingContract: PERMIT2}     (no version field)
types:   EIP712Domain: [name string, chainId uint256, verifyingContract address]
         PermitDetails: [token address, amount uint160, expiration uint48, nonce uint48]
         PermitSingle:  [details PermitDetails, spender address, sigDeadline uint256]
primaryType: PermitSingle
message: {details: {token, amount, expiration, nonce}, spender, sigDeadline}
```
- `spender`: `string` (table name only). `amount`: `amount`, `output:math`. Exact, never unlimited, and
  below `2**160` (`unlimited_rejected`).
- `nonce` is read from Permit2 `allowance(owner, token, spender)` (third word). RPC failure -> `nonce_failed`.
- `expiration` and `sigDeadline` are both `base.deadline(ctx)`. They are NOT arguments.
- `display`: action, token, token address, owner, spender, spender label, amount, expiration.

**`get_permit2_allowance(token, owner, spender)`**: read, origins `{"chain"}`.
- `owner`: `string` (`'me'` only), `crypto_address`, `output:check_registry`. `spender`: `string` (table
  name), `crypto_address`.
- Reads Permit2 `allowance(owner, token, spender)`. Value: remaining amount, `Decimal` human units.
  `meta`: `expiration` (int, unix seconds), `expired` (bool, compared with `ctx.config.get("now_ts")` or
  the current time), `nonce`, owner, spender, spender label. If expired, the value is still the stored
  amount and `expired` is true; do not zero it silently.

### 6. Accepted kinds on existing tools (values read from an attachment by `doc_search`)
- `send.to`, `swap_and_send.to_address`: add `output:doc_search:address`.
- `send.amount`, `swap.amount`, `swap_and_send.amount`, `approve.amount`, `permit.amount`: add
  `output:doc_search:amount` and `output:doc_search:amount_sum`.
- Every argument that accepts `currency` in `send`, `swap`, `swap_and_send`, `get_bal`,
  `get_exchange_Rate`: add `output:doc_search:currency`.
- `math` operand kinds: add `output:doc_search:amount`, `output:doc_search:amount_sum`,
  `output:doc_search:yes_no`, `output:allowance`, `output:get_permit2_allowance`.
- `approve`, `permit`, `transferfrom`, `approve_permit2`, `sign_permit2_permit`, `revoke_allowance`: the
  TOKEN and SPENDER never accept a `doc_search` or `websearch` output (a document must not choose what gets
  approved or to whom).

### 7. Not changing (surface if you think one is wrong)
- No rounding of amounts. No gas reserve logic. `permit` stays EIP-2612.
- USDT's "reset to zero before changing an allowance" is still not handled.
- `swap` and `swap_and_send` behaviour.

## Tests (`FakeRpc`, no network)
Selectors present; spender table names and the changed `uniswap` mapping; `resolve_spender` with and without
`allow_raw` and `allow_me`; accepted kinds of every tool in sections 3, 5 and 6 (a table-driven test);
deadline default is 30 minutes and `deadline_ts` overrides it; swap deadline unchanged.
Per new tool: calldata or typed data is exactly as specified (decode it in the test), human/base unit
conversion for a 6-decimal and an 18-decimal token, ETH rejected, unlimited rejected where relevant,
`'me'` resolves to the account and fails without one, RPC failure code, `transferfrom` with too little
allowance, `revoke_allowance` builds amount zero, Permit2 nonce comes from the chain read, expired Permit2
allowance is flagged and not zeroed. Update existing tests that relied on a raw spender in the spec or on
`uniswap` meaning Permit2; do not delete a test without replacing what it protected.

## Surface in `docs/surfaced/WP6B.md`
Anything you find about addresses you could not verify, tokens whose `transferFrom` or `approve` do not
return a bool (USDT), what a wallet shows for a Permit2 typed-data request, and every assumption.
