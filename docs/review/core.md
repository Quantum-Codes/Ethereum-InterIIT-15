# Review: `core` (`src/access_layer/core`)

Spec: `docs/specs/WP0_contracts.md`, `docs/specs/COMMON.md`. Surfaced: `docs/surfaced/WP0.md`.
Files read: `__init__.py`, `abi.py`, `contracts.py`, `errors.py`, `policy_config.py`, `registry.py`, `rpc.py`,
`tokens.py`; tests `tests/pytest/test_contracts.py` (and core use in `tests/pytest/test_read_tools.py`, `tests/pytest/test_sign_tools.py`).
`dag/models.py` is WP0-owned but sits in the `dag` package and is left to the other reviewer.

Findings are ordered most severe first.

---

### `check_address` accepts mixed-case addresses with a wrong EIP-55 checksum
- Severity: medium
- Where: `core/abi.py:check_address` (line 23), used by every sign tool through `tools/base.py:address`
- What happens: `0x70997970C51812dc3A010C7d01b50e0d17dc79c8` (one letter's case changed, so the checksum is wrong) passes. A typo in a checksummed recipient or spender is accepted and becomes the `to` of a transfer. The mixed-case checksum is the only built-in typo check an Ethereum address has, and here it is thrown away.
- Spec says: spec is silent.
- Kind: unsafe default
- Suggested fix: If an address has mixed case, check its EIP-55 checksum (keccak is already available through pycryptodome in `ens_resolve`). Raise `bad_checksum` if it fails. Accept all-lower and all-upper addresses as they are.

### `to_base_units` silently rounds instead of raising `too_many_decimals` for long inputs
- Severity: low
- Where: `core/tokens.py:TokenList.to_base_units` (lines 47-51)
- What happens: The multiplication `d * 10**decimals` uses the default Decimal context, which keeps 28 significant digits. `"12345678901.1234567890123456789"` DAI has 19 decimals, one more than DAI allows. The scaled value is rounded to 28 digits, so the integer check passes, and the call returns `12345678901123456789012345680` with no error. Any amount with more than 28 significant digits is affected, including a long number taken from a web page by `websearch(..., amount)`.
- Spec says: COMMON: "converted to base units only inside sign tools via `TokenList.to_base_units`"; WP3 §7: "No rounding of amounts: more decimals than the token has stays an error."
- Kind: bug
- Suggested fix: Before scaling, compare `-d.as_tuple().exponent` (after `normalize()`) with `token.decimals`. Or do the scaling inside a local context with enough precision and the `Inexact` trap enabled.

### `SignRequest` does not check that its contents match its `kind`
- Severity: low
- Where: `core/contracts.py:SignRequest` (lines 69-76)
- What happens: `SignRequest(kind="transaction", chain_id=-5, summary="", tx=None, typed_data={...})` is accepted. Nothing checks that `tx` is set for transactions and `typed_data` for typed data, that `tx["to"]` is an address, that `value` and `data` are hex, or that `chain_id` is positive. The bridge receives whatever a tool or a replaced tool (`TOOLS.register(..., replace=True)`) builds.
- Spec says: spec is silent.
- Kind: hidden decision
- Suggested fix: Add a model validator. Exactly one of `tx` or `typed_data` must be set, and it must match `kind`. Check `tx` keys and formats, and require `chain_id > 0`. Fail with `ModuleError("core.contracts", "bad_sign_request")`.

### `PolicyConfig` can be changed after construction without validation
- Severity: low
- Where: `core/policy_config.py:PolicyConfig` (no `validate_assignment`); `core/contracts.py:ToolContext.policy`
- What happens: Code like `ctx.policy.slippage_max_bps = 20000` or `ctx.policy.caps["usdc"] = ...` skips every rule: the bps bounds, upper-casing, and positive Decimals. A lower-case cap key added this way is never found (that fails closed). A bad bps value reaches `swap` (`10000 - bps`).
- Spec says: "Validation: symbols upper-cased on load; ... Failures raise ... `bad_policy`."
- Kind: unsafe default
- Suggested fix: Set `model_config = ConfigDict(validate_assignment=True, frozen=True)`, or document that a policy must be rebuilt rather than mutated.

### `ToolContext.policy` and the other `ToolContext` fields are not type-checked
- Severity: low
- Where: `core/contracts.py:ToolContext` (dataclass, line 109)
- What happens: `ToolContext(policy={"caps": {...}})` builds without error. The first `ctx.policy.slippage_default_bps` access then raises `AttributeError`, which is not a `ModuleError`. A dict is never converted into a `PolicyConfig`.
- Spec says: "`policy: PolicyConfig` (default: `PolicyConfig()`)".
- Kind: hidden decision
- Suggested fix: Add a `__post_init__` that checks `isinstance(self.policy, PolicyConfig)` (or converts a dict through `PolicyConfig.model_validate`) and raises `ModuleError("core.contracts", "bad_context")`.

### Some construction failures raise pydantic `ValidationError`, not `ModuleError`
- Severity: low
- Where: `core/policy_config.py:TokenCap`, `core/contracts.py:ArgSpec`, `ToolSpec`, `ToolResult`, `SignRequest`
- What happens: `TokenCap(per_request=1)` (missing `per_recipient`) raises `pydantic.ValidationError`. The same happens for a missing `name` in `ArgSpec` or a wrong `kind` in `SignRequest`. Only `PolicyConfig._validate_caps` converts this error. The custom validators raise `ModuleError` directly, so there are two error types for the same object.
- Spec says: COMMON rule 3: "Every failure is `ModuleError(...)`". WP0: "Failures raise `ModuleError("core.policy_config", "bad_policy", ...)`".
- Kind: spec mismatch
- Suggested fix: Wrap model construction in a helper that converts `ValidationError` into `ModuleError`, or add `model_validator(mode="wrap")` hooks.

### `enabled_tools` names are not normalised, unlike token symbols
- Severity: low
- Where: `core/policy_config.py:PolicyConfig._validate_enabled_tools` (lines 111-131)
- What happens: `enabled_tools={" send"}` is accepted, because blank-only names are rejected but nothing is stripped. `dag/static_checks.py` then compares `pc.tool not in enabled_tools` exactly, so `send` is reported as disabled. This fails closed, but the rule is not stated and differs from how symbols are handled (strip and upper-case).
- Spec says: spec is silent on normalisation of `enabled_tools`.
- Kind: hidden decision
- Suggested fix: Strip the names, or reject names with surrounding whitespace, and record the choice in `WP0.md`.

### `dec_uint` and `HttpRpcClient.call` can raise non-`ModuleError` exceptions
- Severity: low
- Where: `core/abi.py:dec_uint` (lines 44-49); `core/rpc.py:HttpRpcClient.call` (lines 30-33)
- What happens: `dec_uint("zz" * 33)` drops the first two characters without checking for `0x`, then `int(word, 16)` raises `ValueError`. In the RPC client, a node that answers `{"error": "boom"}` makes `out["error"].get` raise `AttributeError`, and a JSON list makes `out.get` raise `AttributeError`. Callers such as `tools/permit.py` catch only `ModuleError`.
- Spec says: COMMON rule 3.
- Kind: bug
- Suggested fix: In `dec_uint`, check the `0x` prefix and hex characters and raise `bad_return`. In `call`, check that `out` is a dict and `out["error"]` is a dict before reading them.

### `HttpRpcClient` uses urllib's default opener (environment proxies, redirects)
- Severity: low
- Where: `core/rpc.py:HttpRpcClient.call` (`urllib.request.urlopen`, line 26)
- What happens: If `HTTP_PROXY`/`HTTPS_PROXY` is set, every JSON-RPC call is sent to that proxy, including `eth_call` bodies that contain the user's address. Redirects are also followed. Nothing records this choice. The web fetcher, by contrast, disables environment proxies on purpose.
- Spec says: spec is silent.
- Kind: hidden decision
- Suggested fix: Build an opener with `ProxyHandler({})` and no redirect handler. Allow a proxy only through an explicit argument.

### `ToolResult.trusted` is independent of `origins` and is ignored downstream
- Severity: low
- Where: `core/contracts.py:ToolResult` (lines 79-106)
- What happens: `ToolResult(tool="x", trusted=True, origins={"web"})` is valid. The executor (`policy/trust.py:from_tool_result`) ignores `result.trusted` and recomputes trust from `spec.output_trusted` and the inputs, so tools set the field inconsistently (for example `math` always sets `True`). Already recorded in `WP0.md` ("`ToolResult.origins` validation and consistency with `ToolResult.trusted`").
- Spec says: "Add `origins` ... Keep `trusted`."
- Kind: hidden decision (surfaced)
- Suggested fix: Document `trusted` as advisory, or deprecate it. Alternatively, reject `trusted=True` when `origins` contains an untrusted origin.

### `ToolSpec` accepts duplicate argument names and empty `accepted` lists
- Severity: low
- Where: `core/contracts.py:ToolSpec._validate_optional_trailing`
- What happens: `ToolSpec(args=[ArgSpec(name="a", accepted=[]), ArgSpec(name="a", accepted=["x"])])` builds. The executor maps arguments by name (`{s.name: v ...}`), so the second argument overwrites the first. An empty `accepted` list makes the argument impossible to fill.
- Spec says: spec is silent.
- Kind: hidden decision
- Suggested fix: Reject duplicate names and empty `accepted` lists with `bad_spec`.

### Tests do not cover the core helpers the sign path depends on
- Severity: low
- Where: `tests/pytest/test_contracts.py`
- What happens: There are no direct tests for `to_base_units` (precision, scientific notation, bool, `"1_000"`, which `Decimal` accepts as 1000), `from_base_units` formatting, `enc_uint` bounds, `check_address`, `dec_uint` error paths, or the `HttpRpcClient` error branches. WP0 only required the listed tests, but these functions decide the amounts and addresses that go into calldata.
- Spec says: WP0 lists only optional-ordering, PolicyConfig, DictEntry and ToolContext tests.
- Kind: missing test
- Suggested fix: Add a `tests/pytest/test_core_units.py` covering the cases above, including the 28-digit rounding case.

---

## Checked and found sound
- `ArgSpec.optional` exists, and `ToolSpec` raises `ModuleError("core.contracts", "bad_spec")` when a required argument follows an optional one. Tests cover both bad orders.
- `ToolResult.origins` defaults to an empty set, rejects unknown names, and rejects a bare string.
- `ToolContext` has every new field (`run_id`, `fetch_url`, `search`, `extract`, `policy`) with the stated defaults, keeps `web_search` and `config`, and each instance gets its own `PolicyConfig`.
- `PolicyConfig` implements every listed rule: upper-cased symbols, finite positive Decimals, `0 <= default <= max < 10000`, `bad_policy` codes. Case-colliding keys are rejected (surfaced).
- `ModuleError` raised inside pydantic v2 validators propagates unchanged, because pydantic only wraps `ValueError`/`AssertionError`.
- `ALLOWED_ORIGINS` matches the COMMON origin list exactly.
- Nothing is imported or contacted over the network at import time. There are no private keys, no signing, and no `eval`/`exec`. The RPC default is `127.0.0.1:8545`.
- `enc_uint` rejects bool, negative, and values above `2**256-1`. `enc_address` lower-cases and left-pads.
- `TokenList.get` raises `unknown_token` and never guesses. `default_token_list` USDC permit domain (`USD Coin`, version `2`) matches mainnet.
- The ABI selectors in `SELECTORS` are the standard 4-byte selectors for the listed signatures.

## Not reviewed
- `src/access_layer/dag/models.py` (WP0-owned `DictEntry`): it is in the `dag` package, which the other reviewer covers. I only saw it through `tests/pytest/test_contracts.py`.
- Runtime behaviour: I was not allowed to run the tests, so I don't know if they pass.
- `HttpRpcClient` against a real node.
