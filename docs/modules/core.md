Reflects the code as of 16 Nov 2026

# Module: `core` (`src/access_layer/core`)

## 1. Purpose
`core` holds the shared types every other package uses: the error class, the registry, tool contracts,
`ToolContext`, policy configuration, the token list with exact unit conversion and amount formatting, the ABI
helpers and the JSON-RPC client. It holds no policy logic, never signs, and opens no connection at import time.

## 2. Files
| File | Holds |
|---|---|
| `__init__.py` | Re-exports the public names (list in section 3). `abi` and `format_amount` are not re-exported; import them as `access_layer.core.abi` and `access_layer.core.tokens.format_amount`. |
| `errors.py` | `ModuleError`. |
| `registry.py` | `Registry[T]`, a name -> object map. |
| `contracts.py` | `ExecClass`, `ALLOWED_ORIGINS`, `ArgSpec`, `ToolSpec`, `SignRequest`, `ToolResult`, `ToolContext`. |
| `policy_config.py` | `TokenCap`, `PolicyConfig` (pydantic models with validation). |
| `tokens.py` | `Token`, `TokenList`, `default_token_list()`, the mainnet token table, and `format_amount`. |
| `abi.py` | `SELECTORS`, `MAX_UINT256`, `check_address`, `enc_address`, `enc_uint`, `enc_address_array`, `dec_uint`. |
| `rpc.py` | `RpcClient` protocol, `HttpRpcClient`, `FakeRpc`, `DEFAULT_RPC_URL`. |
| `markers.py` | `MARKER_KINDS`, `MARKER_RE`, `build_marker`, `parse_marker` (FIX5A time markers). |

## 3. Public interface

### `errors.py`
- `ModuleError(module: str, code: str, message: str, details: dict | None = None)`. Subclass of
  `Exception`. `str(e)` is `"[module] code: message"`. Attributes `module`, `code`, `message` and `details`
  (`None` or an empty dict becomes `{}`). `to_dict()` returns `{"module", "code", "message", "details"}`.

### `registry.py`
- `Registry(kind: str)`.
  - `register(name, *, replace=False)` returns a decorator that stores the object and returns it unchanged.
    It raises `ModuleError("registry.<kind>", "duplicate")` if the name exists and `replace` is false.
  - `get(name)` raises `ModuleError("registry.<kind>", "unknown")`, with `details={"known": [...]}`, when the
    name is missing.
  - `names()` returns a sorted list. `name in reg` works.
  - Names are exact, case-sensitive strings.

### `contracts.py`
- `ExecClass = Literal["read", "compute", "sign"]`.
- `ALLOWED_ORIGINS = frozenset({"user","paste","doc","web","address_book","ens","chain","planner"})` (`paste` is accepted pasted request text; `planner` is a number the planner wrote in a `math` literal, never trusted and never a source on its own; a Dict entry cannot carry it).
- `ArgSpec(name: str, accepted: list[str], description: str = "", optional: bool = False)`. Accepted-kind
  vocabulary (comment in the file): `currency`, `name`, `ens`, `crypto_address`, `amount` (placeholder
  types), `output:<tool>` (and `output:websearch:<type>`, built by `dag/static_checks.py`), `string`,
  `literal`. `number` and `url` are also used by tools.
- `ToolSpec(name, description, exec_class, args=[], output_trusted=False)`. The validator raises
  `ModuleError("core.contracts", "bad_spec", details={"arg"})` when a required argument comes after an
  optional one. Duplicate names and empty `accepted` lists are not checked.
- `SignRequest(kind: "transaction"|"typed_data", chain_id: int, summary: str, tx: dict|None = None,
  typed_data: dict|None = None, display: dict = {})`. There is no check that `tx`/`typed_data` match `kind`,
  that `chain_id` is positive, or that `tx` fields are well formed.
- `ToolResult(tool: str, value: Any = None, trusted: bool = False, origins: set[str] = set(),
  reset_sign_request: SignRequest|None = None, sign_request: SignRequest|None = None, meta: dict = {})`.
  `sign_requests` property returns `[reset_sign_request, sign_request]` filtering out `None` (so reset-to-zero
  runs before main approve when present). `origins` accepts a set, frozenset, list or tuple
  of names from `ALLOWED_ORIGINS`. Anything else (a bare `str` or `bytes`, an unknown name, a non-string)
  raises `ModuleError("core.contracts", "bad_origin")`. `trusted` is not tied to `origins`.
- `ToolContext` (a dataclass, not validated). Fields and defaults:

  | Field | Type | Default |
  |---|---|---|
  | `rpc` | `RpcClient \| None` | `None` |
  | `chain_id` | `int` | `31337` |
  | `account` | `str \| None` | `None` |
  | `tokens` | `TokenList` | `default_token_list()` |
  | `address_book` | `dict[str, str]` | `{}` |
  | `spenders` | `dict[str, str]` | `{}` |
  | `ask_user` | `Callable[[str], str] \| None` | `None` |
  | `web_search` | `Callable[[str], str] \| None` | `None` (legacy; no tool reads it) |
  | `config` | `dict[str, Any]` | `{}` |
  | `run_id` | `str` | `""` |
  | `fetch_url` | `Callable[[str], str] \| None` | `None` |
  | `search` | `Callable[[str], str] \| None` | `None` |
  | `extract` | `Callable[[str, str, str], str] \| None` | `None` |
  | `policy` | `PolicyConfig` | `PolicyConfig()` (new instance per context) |
  | `attachments` | `dict[str, str]` | `{}` (visible text keyed by document id, such as `<doc_1>`) |
  | `attachment_names` | `dict[str, str]` | `{}` (generated document labels keyed by id; no local filenames) |

### `policy_config.py`
- `TokenCap(per_request: Decimal, per_recipient: Decimal)`. Each value must be an `int`, `float`, `str` or
  `Decimal` (not `bool`, not `None`) that is finite and > 0. Otherwise it raises
  `ModuleError("core.policy_config", "bad_policy")`. A missing field raises pydantic's `ValidationError`, not
  `ModuleError`.
- `PolicyConfig(caps: dict[str, TokenCap] = {}, auto_approve_limit: dict[str, Decimal] = {},
  slippage_default_bps: int = 50, slippage_max_bps: int = 100, enabled_tools: set[str] | None = None,
  max_permit_deadline_seconds: int = 86400)`. The permit deadline bound must be an integer (not bool)
  from 60 through 31,536,000. Every
  failure is `ModuleError("core.policy_config", "bad_policy")`:
  - `caps` or `auto_approve_limit` is not a dict.
  - A symbol is not a non-empty string. Symbols are stripped and upper-cased, and two keys that become equal
    are a duplicate.
  - A cap value is not a `TokenCap` or dict, or a cap dict fails validation (the pydantic error is converted).
  - A limit is not a finite positive decimal.
  - A bps value is not an `int`, or is a `bool`.
  - `max_permit_deadline_seconds` is not an integer in `60..31536000` (or is a `bool`).
  - The bounds `0 <= slippage_default_bps <= slippage_max_bps < 10000` do not hold.
  - `enabled_tools` is not `None` or a set, frozenset, list or tuple of non-empty strings (names are not
    stripped).

  Unknown keys are ignored (pydantic default). Assignment after construction is not validated.

### `tokens.py`
- `Token(symbol, chain_id, address: str|None = None, decimals, supports_permit=False, permit_name="",
  permit_version="1", approve_zero_first=False)`. `is_native` is `address is None`. `approve_zero_first` marks
  USDT-style ERC-20 tokens whose non-zero allowance must be reset to `0` before setting a new non-zero allowance.
- `TokenList(tokens)`. The key is `(symbol.upper(), chain_id)`.
  - `get(symbol, chain_id)` raises `ModuleError("core.tokens", "bad_symbol")` for a non-string and
    `"unknown_token"` when the key is absent. The symbol is stripped and upper-cased.
  - `to_base_units(amount, token) -> int`. Module `core.tokens`.
    - `bad_amount`: `bool` or `None`; a value that `Decimal(str(amount).strip())` cannot parse (a `Decimal` is
      used as is); a value that is not finite or is `<= 0`.
    - `too_many_decimals`: the value has a non-zero digit beyond `token.decimals` places.
    - The conversion works on the digit tuple and exponent of the `Decimal` (`as_tuple()`). It does no
      arithmetic in a Decimal context, so it never rounds, whatever the number of digits. Trailing zeros
      beyond the token's decimals are allowed (`"1.0000000"` USDC is `1_000_000`).
    - Anything `Decimal` parses is accepted: `"1e3"`, `"1_000"`, `" 2 "`, and `float` values through their
      `str()` (`0.1` gives `"0.1"`).
  - `from_base_units(raw, token) -> Decimal` (static). `raw` must be an `int` and not a `bool`; otherwise
    `bad_amount`. The result is built from a decimal string, so it is exact for any size. Negative `raw` gives
    a negative result. The returned `Decimal` can still print in scientific notation through `str()`
    (`10**11` wei gives `1E-7`); use `format_amount` for display.
- `format_amount(amount: Decimal | int | str) -> str`. Module `core.tokens`.
  - Returns a plain decimal string: no exponent, trailing fractional zeros and a trailing `.` removed.
    `Decimal("1E-7")` gives `"0.0000001"`, `Decimal("1E+10")` gives `"10000000000"`, `Decimal("10.500")` gives
    `"10.5"`, any zero gives `"0"`.
  - Raises `bad_amount` for `bool`, `None`, a `float` or any other type, an unparseable string, and a value that
    is not finite.
  - Does not reject zero or negative values (`-0.50` gives `"-0.5"`).
  - It is the one formatting helper that every sign tool (`tools/*`) and `policy/summaries.py` use.
- `default_token_list()` has `ETH` (native, 18), `WETH` (18), `USDC` (6, permit `USD Coin` v`2`), `USDT` (6)
  and `DAI` (18), each for chains `1` and `31337` with the mainnet addresses.

### `abi.py`
- `check_address(addr, what="address") -> str` requires `^0x[0-9a-fA-F]{40}$` (lower-case `0x`). It does not
  check the EIP-55 checksum. Otherwise it raises `ModuleError("core.abi", "bad_address")`. It returns the
  input unchanged.
- `enc_address(addr) -> str` returns 64 hex characters, lower-case and left-padded. Raises `bad_address`.
- `enc_uint(n) -> str` returns 64 hex characters. It raises `bad_uint` for a non-`int`, a `bool`, a negative
  value or a value `> MAX_UINT256`.
- `enc_address_array(addrs)` returns the length word followed by the addresses. The caller writes the offset.
- `dec_uint(hexstr, index=0) -> int` reads 32-byte word `index` after dropping the first 2 characters (no
  check that they are `0x`). It raises `bad_return` if the word is short. A non-hex word raises a raw
  `ValueError`. `None` or `""` counts as `"0x"`.
- `SELECTORS`: `balanceOf`, `transfer`, `approve`, `allowance`, `nonces`, `getAmountsOut`,
  `swapExactETHForTokens`, `swapExactTokensForETH`, `swapExactTokensForTokens`.

### `markers.py`
- A time marker is the string `<:days_until:LEFT>` or `<:date_from_now:LEFT>`, `LEFT` a signed whole number of
  seconds in plain digits. `MARKER_RE` is `^<:(days_until|date_from_now):(-?[0-9]{1,15})>$`. A tool that wants
  the page to show a readable time returns a marker; the page renders it. Only `days_until` is emitted today
  (`get_permit2_expiry_time` with `display='yes'`); `date_from_now` is reserved.
- `build_marker(kind, left) -> str` raises `ModuleError("core.markers", "bad_marker_kind")` for an unknown kind
  and `bad_marker_value` for a non-`int` (a `bool` included) or a value with more than 15 digits.
- `parse_marker(text) -> (kind, left) | None` returns a result only when the whole string is one marker.
- `webfetch.validate.strip_tags` removes every `<:word:...>` form from document and web text so untrusted text
  cannot forge a marker.

### `rpc.py`
- `RpcClient` protocol: `call(method: str, params: list) -> Any`.
- `HttpRpcClient(url="http://127.0.0.1:8545", timeout=10.0)`. `call` POSTs a JSON-RPC 2.0 body with an
  increasing `id` through `urllib.request.urlopen`. Any exception in the request or the JSON decoding becomes
  `ModuleError("core.rpc", "rpc_unreachable", details={"url"})`. A response with an `error` key gives
  `"rpc_error"` (`details={"method"}`). Otherwise it returns `out.get("result")`. A non-dict response or a
  non-dict `error` raises `AttributeError`.
- `FakeRpc(handler)`. `call` appends `(method, params)` to `.calls` and returns `handler(method, params)`.

## 4. Data that crosses the boundary
- Amounts: human-unit `Decimal` everywhere except inside sign tools. Base units are Python `int`.
- Human amounts shown to a person (`summary`, `display`, policy summaries) are strings from `format_amount`.
- `SignRequest.tx`: `{"to": "0x..", "value": "0x<hex wei>", "data": "0x<hex>"}`. The wallet fills `from`,
  `nonce` and gas.
- `SignRequest.typed_data`: EIP-712 `{"domain", "types", "primaryType", "message"}`.
- `SignRequest.display`: set by sign tools. The executor later adds a `"summary"` key (the dict from
  `policy.summaries.summarize` plus `"auto_approved"`); `core` does not check its contents.
- `ModuleError.to_dict()`: `{"module": str, "code": str, "message": str, "details": dict}`. The executor
  stores this in its report.
- `ToolContext.extract(text, type, question) -> str`, `fetch_url(url) -> str`, `search(query) -> str`, and
  `ask_user(question) -> str` (tools also accept `bool`).

## 5. Behaviour rules
1. Every error raised on purpose in `core` is a `ModuleError` whose `module` is `core.contracts`,
   `core.policy_config`, `core.tokens`, `core.abi`, `core.rpc` or `registry.<kind>`.
2. `Registry.register` refuses a second object under the same name unless `replace=True`.
3. `ToolSpec` raises `bad_spec` when a non-optional argument follows an optional one.
4. `ToolResult(origins="web")` raises `bad_origin`. So does `origins={"math"}`. `origins=[]` is accepted.
5. `PolicyConfig(caps={"usdc": {...}}).caps` has the key `"USDC"`.
6. `PolicyConfig(caps={"usdc": ..., "USDC": ...})` raises `bad_policy`.
7. `PolicyConfig(slippage_default_bps=200, slippage_max_bps=100)` raises `bad_policy`.
8. `PolicyConfig(slippage_max_bps=True)` raises `bad_policy`.
9. `TokenCap(per_request=0, per_recipient=1)` raises `bad_policy`.
10. `TokenList.get(" usdc ", 1)` returns USDC. `get("XYZ", 1)` raises `unknown_token`.
11. `to_base_units("1.5", USDC) == 1_500_000`. `to_base_units("1.0000001", USDC)` raises
    `too_many_decimals`. `to_base_units("0", ...)`, `("NaN", ...)` and `(True, ...)` raise `bad_amount`.
12. `to_base_units("12345678901.1234567890123456789", DAI)` (19 decimals, 30 digits) raises
    `too_many_decimals`. `to_base_units("12345678901.123456789012345678", DAI)` returns
    `12345678901123456789012345678` exactly. No input is ever rounded.
13. `from_base_units(123456789011234567890123456789, DAI) == Decimal("123456789011.234567890123456789")`.
    `from_base_units("5", USDC)` raises `bad_amount`.
14. `format_amount(Decimal("1E-7")) == "0.0000001"`, `format_amount(Decimal("10.500")) == "10.5"`,
    `format_amount(1.5)` raises `bad_amount`.
15. `check_address` accepts any case mix and does not verify the checksum.
16. `enc_uint(2**256)` and `enc_uint(True)` raise `bad_uint`.
17. `HttpRpcClient` never raises a bare network exception. It raises `rpc_unreachable`.
18. Two `ToolContext()` objects never share one `PolicyConfig` instance.
19. Importing `core` opens no socket. `HttpRpcClient` connects only when `call` runs.

## 6. Dependencies
- Depends on: the standard library and `pydantic` v2. `pycryptodome` is used by `tools/ens_resolve.py`, not by
  `core`.
- Used by: every other package.
  - `tools` uses `ToolSpec`, `ToolResult`, `SignRequest`, `ToolContext`, `TokenList`, `format_amount`, `abi`
    and `Registry`.
  - `dag` uses the contracts and `PolicyConfig.enabled_tools`.
  - `policy` uses `PolicyConfig` (`caps`, `auto_approve_limit`, deadline bound), `TokenList`, and
    `format_amount` (`policy/summaries.py`). Executor calls pass the run's `ctx.tokens` to request
    verification and summaries; direct callers that omit the argument fall back to a module-level default
    token list.
  - `webfetch` uses `ModuleError` and `Registry`. `bridge` uses `SignRequest`.

## 7. Configuration it reads
`core` defines `ToolContext` and `PolicyConfig` but reads none of their fields itself. `HttpRpcClient` takes
`url` and `timeout` arguments. It uses urllib's default opener, so `HTTP_PROXY`/`HTTPS_PROXY` from the
environment apply to RPC calls, and redirects are followed.

## 8. Known limits and open questions

### Status of the findings in `docs/review/core.md` (checked against the code, not the fix spec)
Fixed:
- "`to_base_units` silently rounds instead of raising `too_many_decimals` for long inputs": fixed (FIX1 F16).
  The conversion uses the digit tuple and never rounds; behaviour rule 12. `from_base_units` is also exact
  now. Tested by `tests/test_sign_tools.py::test_f16_no_rounding_in_token_conversions`.

Partly fixed:
- "Tests do not cover the core helpers the sign path depends on": `to_base_units` precision, `from_base_units`
  and `format_amount` are now exercised through `tests/test_sign_tools.py` (`test_f16_...`, `test_f7_...`).
  There are still no direct tests for `check_address`, `enc_uint` bounds, `dec_uint` error paths, the
  `HttpRpcClient` error branches, or `format_amount` on its own, and `tests/test_contracts.py` has no
  token tests.

Still open (confirmed by running the code):
- "`check_address` accepts mixed-case addresses with a wrong EIP-55 checksum". Waits on a decision:
  `docs/DECISIONS_NEEDED.md` F21.
- "`SignRequest` does not check that its contents match its `kind`".
- "`PolicyConfig` can be changed after construction without validation" (`slippage_max_bps = 20000` is
  accepted on an existing instance).
- "`ToolContext.policy` and the other `ToolContext` fields are not type-checked" (`ToolContext(policy={...})`
  keeps the dict).
- "Some construction failures raise pydantic `ValidationError`, not `ModuleError`" (`TokenCap(per_request=1)`).
- "`enabled_tools` names are not normalised, unlike token symbols" (`{" send"}` is kept as is).
- "`dec_uint` and `HttpRpcClient.call` can raise non-`ModuleError` exceptions" (`dec_uint("zz" * 33)` raises
  `ValueError`).
- "`HttpRpcClient` uses urllib's default opener (environment proxies, redirects)".
- "`ToolResult.trusted` is independent of `origins` and is ignored downstream". Surfaced:
  `docs/surfaced/WP0.md`, "`ToolResult.origins` validation and consistency with `ToolResult.trusted`".
- "`ToolSpec` accepts duplicate argument names and empty `accepted` lists".

### Other limits and open questions
- `format_amount` is not re-exported from `access_layer.core`; callers import it from `core.tokens`.
- `from_base_units` returns a `Decimal` whose `str()` can be in scientific notation. Read tools return such
  values (`get_bal`, `get_exchange_Rate`); only code that calls `format_amount` gets plain text.
- `to_base_units` accepts `"1_000"` and exponent forms such as `"1e3"`, because `Decimal` does.
- `format_amount` strips fractional trailing zeros: `docs/surfaced/WP5.md`, "FIX1: `format_amount`
  normalization of fractional trailing zeros".
- Normal executor verification and summaries use `ctx.tokens`; direct callers that omit the token-list
  argument use the built-in default list. This was the FIX1 request-mismatch issue tracked as G1, which is
  settled by passing the run token list through policy.
- Unknown `PolicyConfig` keys are ignored (a typo such as `slippage_max_bips` falls back to the default), and
  `auto_approve_limit` is not cross-checked with `caps`: `docs/surfaced/WP0.md`, "`PolicyConfig` cross-field
  validation and unknown keys"; `docs/DECISIONS_NEEDED.md` #14 and #23.
- `TokenCap` does not require `per_request <= per_recipient`: `docs/surfaced/WP0.md`, "`TokenCap` ordering
  between `per_request` and `per_recipient`"; `docs/DECISIONS_NEEDED.md` #22.
- Addresses need a lower-case `0x`: `docs/DECISIONS_NEEDED.md` #30.
- Tokens marked `approve_zero_first` (mainnet USDT) automatically get a zero-reset pre-step inside an
  approval node when the existing allowance is non-zero and the requested amount is positive; see
  `docs/DECISIONS_NEEDED.md` #31 and #27 for the equal-current-and-target edge case.
- `DictEntry` trust on mixed origins (`dag/models.py`, owned by WP0): `docs/surfaced/WP0.md`, "`DictEntry.trusted`
  on mixed trusted and untrusted origins"; `docs/DECISIONS_NEEDED.md` #6.
- `ToolContext.web_search` is legacy and unused by tools: `docs/surfaced/WP2.md` #2.
- `ToolContext.ask_user` is typed as returning `str`, but tools accept `bool`: `docs/surfaced/WP3.md` #6.

## 9. How to test it alone
- Test file: `tests/test_contracts.py` (61 tests: optional-argument ordering, `PolicyConfig` and `TokenCap`
  validation, `DictEntry` origins and trust, `ToolResult.origins`, `ToolContext` defaults).
- Token conversion and formatting are tested through the sign tools in `tests/test_sign_tools.py`
  (`test_f16_no_rounding_in_token_conversions`, `test_f7_sign_tools_never_emit_scientific_notation`).
- Fakes: `FakeRpc(handler)` from `access_layer.core`. No network, chain or wallet is needed.
- Run: `.venv/Scripts/python.exe -m pytest -q tests/test_contracts.py` from `code/`. The full suite (374
  tests) passed on 13 Nov 2026.
