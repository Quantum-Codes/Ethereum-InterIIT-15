# WP3: tool fixes (ask_user, swap slippage, math kinds, shared helpers)

Read `docs/specs/COMMON.md` first. Surfaced file: `docs/surfaced/WP3.md`.

## Files you own
- `src/access_layer/tools/base.py`, `ask_user.py`, `math.py`, `send.py`, `swap.py`, `swap_and_send.py`,
  `approve.py`, `permit.py`, `get_bal.py`, `get_exchange_rate.py`, `check_registry.py`, `ens_resolve.py`
- `tests/pytest/test_sign_tools.py`, `tests/pytest/test_read_tools.py` (another agent deletes the single websearch test in
  that file; leave that test alone and do not depend on it)

Not yours: `tools/websearch.py`, `core/`, `dag/`.

## Decided behaviour

### 1. Shared helpers
`address`, `base_amount`, `resolve_token`, `hex_wei` live in `send.py` today and are imported by four other
tools. Move them to `tools/base.py` as public functions; every tool imports them from `base`. No tool module
imports from another tool module, with one allowed exception: `swap_and_send` may import the public
`build_swap` from `swap`, and `permit`/`approve` may share spender resolution through `base`.

### 2. `ask_user(question)`
Returns exactly `'yes'` or `'no'`. The UI callback `ctx.ask_user(question)` may return a bool or a string;
accept `True`/`False`, and the strings `yes`/`no` in any case with surrounding spaces. Anything else:
`ModuleError("tool.ask_user", "bad_answer")`. `output_trusted=True`, `origins={"user"}`.
`question` accepts kind `string`.

### 3. `swap(from, to, amount, slippage)` and `swap_and_send(from, to, amount, to_address, slippage)`
- `slippage` is an OPTIONAL trailing argument (`ArgSpec(optional=True)`), accepted kind `number`. Its unit is
  percent (0.5 means 0.5%). Convert to basis points exactly with `Decimal`; more than two decimal places of
  percent is an error (`bad_slippage`).
- Missing: use `ctx.policy.slippage_default_bps`.
- Given: it must be > 0 (`bad_slippage` otherwise). A value above `ctx.policy.slippage_max_bps` is CLAMPED
  down to the maximum (team decision: "optional argument, capped by settings"). Clamping only ever makes the
  swap stricter. The clamp must be visible: `display` carries `slippage_requested_bps`, `slippage_used_bps`
  and `slippage_clamped: true`, and the summary sentence says the requested value was reduced.
- Stop reading `ctx.config["slippage_bps"]`.
- The display dict and summary show the slippage actually used and whether it came from the prompt or from
  settings.
- Keep: quote via `getAmountsOut`, refuse a zero minimum, 10-minute deadline, `meta["needs_allowance"]`.

### 4. `math`
`spec.args[0].accepted` gains `number`, `output:websearch:yes_no`, `output:websearch:amount` and loses
`output:websearch`. No behaviour change otherwise.

### 5. Origins on results
Every tool sets `ToolResult.origins`: `get_bal` and `get_exchange_Rate` -> `{"chain"}`;
`check_registry` -> `{"address_book"}`; `ens_resolve` -> `{"ens"}`; `ask_user` -> `{"user"}`.
Sign tools and `math` leave it empty (the executor computes it from the inputs).

### 6. Accepted kinds for values from the web
`send.to`, `swap_and_send.to_address`: add `output:websearch:address`.
`send.amount`, `swap.amount`, `swap_and_send.amount`, `approve.amount`, `permit.amount`: add
`output:websearch:amount`.

### 7. Not changing (do not "improve" these; surface if you think they are wrong)
- `approve`/`permit` spender still accepts a raw address or a table name.
- No rounding of amounts: more decimals than the token has stays an error.
- No gas reserve logic.
- `permit` stays EIP-2612 with a 10-minute deadline.

## Tests
Helpers importable from `base` and no tool-to-tool imports except the allowed ones (a test that scans the
source files); `ask_user` accepted and rejected answers; slippage default, given, above max (clamped and flagged), zero, negative,
too many decimals, shown in display; origins per tool; the new accepted kinds present in each spec.
