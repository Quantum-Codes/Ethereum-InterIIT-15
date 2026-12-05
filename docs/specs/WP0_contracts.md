# WP0: shared contracts (runs first, alone)

Read `docs/specs/COMMON.md` first. Surfaced file: `docs/surfaced/WP0.md`.

## Files you own
- `src/access_layer/core/contracts.py`
- `src/access_layer/core/policy_config.py` (new)
- `src/access_layer/core/__init__.py` (exports only)
- `src/access_layer/dag/models.py`
- `tests/pytest/test_contracts.py` (new)

Existing tests must keep passing: keep every existing field and default working. Additions only, except
where stated.

## Changes

### `ArgSpec`
Add `optional: bool = False`. Only trailing arguments may be optional (validate in `ToolSpec`: once an
optional argument appears, all later ones must be optional; otherwise raise `ModuleError("core.contracts",
"bad_spec", ...)` at construction).

### `ToolResult`
Add `origins: set[str] = set()` (where the value came from; see COMMON vocabulary). Keep `trusted`.

### `ToolContext`
Add, keeping all existing fields (including `web_search`, which becomes unused later):
- `run_id: str = ""`  identifier of the current run; part of every approval and idempotency key.
- `fetch_url: Optional[Callable[[str], str]] = None`  URL -> visible page text.
- `search: Optional[Callable[[str], str]] = None`  search query -> result text.
- `extract: Optional[Callable[[str, str, str], str]] = None`  (text, wanted_type, question) -> raw answer.
- `policy: PolicyConfig` (default: `PolicyConfig()`), see below.

### `core/policy_config.py`
Pydantic models, no logic beyond validation:

```
TokenCap:        per_request: Decimal (> 0), per_recipient: Decimal (> 0)
PolicyConfig:
  caps: dict[str, TokenCap] = {}            # key = token symbol, upper case. A token with NO entry is blocked.
  auto_approve_limit: dict[str, Decimal] = {}  # per token, cumulative per session. No entry = never auto-approve.
  slippage_default_bps: int = 50            # 0.5%
  slippage_max_bps: int = 100               # 1%
  enabled_tools: Optional[set[str]] = None  # None = all tools enabled
```
Validation: symbols upper-cased on load; all Decimals finite and > 0; `0 <= slippage_default_bps <=
slippage_max_bps < 10000`. Failures raise `ModuleError("core.policy_config", "bad_policy", ...)`.

### `dag/models.py` `DictEntry`
Replace `origin: str = "user"` with `origins: set[str] = {"user"}`. Accept the legacy keyword `origin="doc"`
(convert to `{"doc"}`) so existing tests keep working. Allowed origin names are exactly those in COMMON;
anything else raises `ModuleError("dag.models", "bad_origin", ...)`.
Add a read-only property `trusted` (true if origins contain `user` or `address_book`).

## Tests (`tests/pytest/test_contracts.py`)
Optional-argument ordering rule; PolicyConfig validation (each failure); DictEntry legacy `origin`, bad
origin, `trusted` for each origin and for mixed sets; ToolContext defaults.
