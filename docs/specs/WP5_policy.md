# WP5: policy package (caps, trust, auto-approval, summaries, receipt check, allowance)

Read `docs/specs/COMMON.md` first. Surfaced file: `docs/surfaced/WP5.md`.

## Files you own
- `src/access_layer/policy/` (new package): `__init__.py`, `trust.py`, `caps.py`, `auto_approve.py`,
  `summaries.py`, `receipt.py`, `allowance.py`
- `tests/pytest/test_policy.py` (new)

This package is pure logic plus RPC reads through `ctx.rpc`. It does not import `dag/` or `bridge/`. The DAG
executor (another work package, later) will call it. Design each function so it can be tested alone.

## Decided behaviour

### `trust.py`
```
@dataclass(frozen=True)
class Value:            # a resolved argument value with its provenance
    value: Any
    origins: frozenset[str]
    trusted: bool
```
- `from_dict_entry(entry) -> Value`: trusted if origins contain `user` or `address_book`.
- `from_literal(x) -> Value`: origins empty, trusted.
- `from_tool_result(result, spec, inputs: list[Value]) -> Value`: origins = result.origins united with all
  input origins; trusted = `spec.output_trusted` and every input trusted.
- `source_label(v: Value) -> str`: a short fixed phrase for the approval window, for example
  "typed by you", "from your address book", "from a document", "from a web page", "from pasted text",
  "from an ENS lookup", "read from the chain", or a comma-joined combination, in a fixed order.

### `caps.py`
Per-token spending caps. No price feed, no conversion between tokens.
```
class CapLedger:
    def __init__(self, policy: PolicyConfig): ...
    def check(self, token_symbol: str, amount: Decimal, recipient: str) -> None
    def commit(self, token_symbol: str, amount: Decimal, recipient: str) -> None
```
- A token with no entry in `policy.caps` is blocked: `ModuleError("policy.caps", "no_cap_set")`.
- `check` raises `over_request_cap` if the running total for that token in this run plus `amount` exceeds
  `per_request`, and `over_recipient_cap` if the running total to that recipient plus `amount` exceeds
  `per_recipient`. Recipient comparison is case-insensitive.
- `commit` is called only after a signing step succeeded. `check` never mutates.
- One ledger per run.
- What counts as spending, per tool: `send` (amount of token, recipient = `to`); `swap` (amount of the token
  sold, recipient = the router); `swap_and_send` (amount of the token sold, recipient = `to_address`);
  `approve` and `permit` (the approved amount of the token, recipient = the spender). Provide
  `spend_of(tool_name, resolved_args, sign_request) -> tuple[symbol, Decimal, recipient]` implementing this
  table; an unknown signing tool raises `unknown_sign_tool` (fail closed).

### `auto_approve.py`
The user may pre-authorise small payments. Auto-approval skips only the in-app approval click; the wallet's
own confirmation always appears.
```
class AutoApprover:
    def __init__(self, policy: PolicyConfig): ...           # holds the cumulative session total per token
    def eligible(self, tool_name, args: dict[str, Value], symbol, amount: Decimal) -> tuple[bool, str]
    def commit(self, symbol, amount) -> None
```
Eligible ONLY if ALL hold; the string says which rule failed:
1. the tool is `send`;
2. the recipient `Value` has origins exactly `{"address_book"}` (a saved contact);
3. every argument `Value` is trusted;
4. `policy.auto_approve_limit` has an entry for the token;
5. the session total for that token plus `amount` is <= that limit.
Anything else (swap, approve, permit, any untrusted argument, a typed raw address) is not eligible.

### `summaries.py`
Explaining an action is done by fixed templates filled by code; no model writes them.
`summarize(tool_name, args: dict[str, Value], sign_request) -> dict` returns
`{"title": str, "lines": list[str], "sources": dict[arg_name, str], "authorises": str}`.
- One template per signing tool (`send`, `swap`, `swap_and_send`, `approve`, `permit`). `authorises` states
  in one sentence what the signature allows (for `permit`: an off-chain signature that lets the spender move
  up to the amount until the deadline; for `approve`: an on-chain allowance that stays until changed).
- Every argument's source label appears. An untrusted recipient or amount is marked so the UI can flag it.
- An unknown tool raises `no_template` (fail closed: nothing is shown as approvable without a template).
- Addresses are shown in full, never shortened.

### `receipt.py`
`verify_mined(rpc, tx_hash, sign_request, account) -> None`: fetch `eth_getTransactionByHash` and
`eth_getTransactionReceipt`; raise `ModuleError("policy.receipt", <code>)` unless: the receipt status is
success; `from` equals `account`; `to`, `value` and `input` equal the approved `sign_request.tx`
(addresses case-insensitive, hex values compared as integers). Codes: `not_found`, `reverted`,
`wrong_sender`, `wrong_to`, `wrong_value`, `wrong_data`. For `typed_data` requests there is no transaction:
raise `not_a_transaction`.

### `allowance.py`
Selling an ERC-20 through the router needs an allowance. The executor will insert an exact-amount approve
as its own signing step when the allowance is too low.
- `current_allowance(rpc, token_address, owner, spender) -> int` via `allowance(address,address)`
  (selector `0xdd62ed3e`, in `core.abi.SELECTORS`).
- `approval_needed(ctx, swap_result) -> Optional[dict]`: reads `swap_result.meta["needs_allowance"]`
  (`token`, `token_address`, `spender`, `amount` in base units). Returns `None` if the swap sells native ETH
  or the allowance already covers the amount; otherwise returns the arguments for the `approve` tool:
  `{"token": symbol, "spender": spender_address, "amount": <human-unit Decimal of exactly the swap amount>}`.
  It never approves more than the swap amount.

## Tests
Trust propagation for every origin and for mixed inputs; source labels; caps: no cap set, both caps, running
totals, check does not mutate, commit does; `spend_of` for all five tools and an unknown one; auto-approve:
one test per failing rule and the passing case, cumulative limit; summaries for all five tools, untrusted
marking, unknown tool; receipt: one test per error code and the passing case; allowance: enough, too low,
native token, exact amount.
