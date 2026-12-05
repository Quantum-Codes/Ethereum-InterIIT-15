# Surfaced questions and observations for WP5 (`access_layer.policy`)

## Auto-inserted `approve` + `swap` double-counting in `CapLedger`
- Where: `docs/specs/WP5_policy.md` (`caps.py`, `allowance.py`) / `src/access_layer/policy/caps.py:spend_of`
- Question: When an ERC-20 `swap` triggers an auto-inserted `approve(token, router, amount)` before `swap(from, to, amount)`, `spend_of` charges `amount` against `per_request` and `router`'s `per_recipient` for `approve`, AND charges `amount` again for `swap` — totaling `2 * amount` for a single swap.
- What I did for now: Implemented `spend_of` and `CapLedger` literally per the spec table so both `approve` and `swap` count full `amount`.
- Options: (1) Keep double-counting and document that caps must be >= 2x intended ERC-20 swap size when allowance is insufficient; (2) Have the executor exempt auto-inserted `approve` steps from `CapLedger` (or only track `max(approve, swap)` for `(token, router)` within a run).
- Risk if left as is: Users whose `per_request` or `per_recipient` cap equals their intended swap size will hit `over_request_cap` or `over_recipient_cap` whenever an approval is needed.

## `per_request` cap semantics: cumulative run total vs single signing step
- Where: `docs/specs/WP5_policy.md` (`caps.py`) and `src/access_layer/core/policy_config.py:TokenCap`
- Question: `WP5_policy.md` defines `per_request` as "the running total for that token in this run plus `amount` exceeds `per_request`". In a multi-step DAG (e.g., two `send` calls to different recipients in one prompt), `per_request` acts as a per-run cumulative cap rather than a per-transaction cap.
- What I did for now: Checked the cumulative running total for that token in the run against `per_request`, as stated in `WP5_policy.md`.
- Options: (1) Keep cumulative run total as `per_request` (prevents splitting one prompt into multiple nodes to bypass `per_request`); (2) Enforce `per_request` per single signing call and add a separate `per_run` cap field.
- Risk if left as is: Multi-recipient prompts in a single DAG run will fail `over_request_cap` if users expect `per_request` to mean per-transaction.

## `swap_and_send` cap accounting charges sold token (`from`) to `to_address`
- Where: `docs/specs/WP5_policy.md` (`caps.py:spend_of`)
- Question: `spend_of` maps `swap_and_send` to `(from_token, amount_sold, to_address)`. On-chain, `from_token` is sent to the `router`, while `to_address` receives `to_token` (bought token).
- What I did for now: Implemented `spend_of` literally as `(from_token, amount_sold, to_address)`.
- Options: (1) Keep `(from_token, amount_sold, to_address)` (avoids relying on quoted/output token caps); (2) Charge `to_address` against `to_token` using `min_amount_out` / `quoted_amount_out`, or charge `router` against `from_token`.
- Risk if left as is: `to_address`'s `per_recipient` cap for `from_token` is consumed even though they received `to_token`, and the router's `from_token` cap is not charged.

## USDT non-zero-to-non-zero `approve` revert in `allowance.py`
- Where: `docs/specs/WP5_policy.md` (`allowance.py:approval_needed`) and `src/access_layer/core/tokens.py` (`USDT`)
- Question: `USDT` (`0xdAC17F958D2ee523a2206206994597C13D831ec7`, included in `default_token_list()`) reverts on `approve(spender, amount)` if current allowance > 0 and `amount > 0`; it requires resetting allowance to `0` first. `approval_needed` returns a single `approve` argument dict.
- What I did for now: Returned `{"token": symbol, "spender": spender, "amount": human_amount}` whenever `current_allowance < needed_raw`, per spec.
- Options: (1) Keep single exact-amount `approve` (works when existing allowance is 0 or token is standard ERC-20); (2) Support a two-step `[0, amount]` reset when `0 < have < needed_raw` for tokens like USDT.
- Risk if left as is: A `USDT` swap with a non-zero but insufficient existing allowance will revert on-chain when executing the inserted `approve`.

## `source_label` for empty origins (`from_literal`) and label order
- Where: `docs/specs/WP5_policy.md` (`trust.py:source_label`)
- Question: `from_literal(x)` produces empty `origins`, and the spec does not state what `source_label` should return for empty `origins` or fix the exact join order of the 7 origin phrases.
- What I did for now: Used fixed order `("user", "address_book", "doc", "web", "paste", "ens", "chain")`. For empty `origins`, returned `"literal"` when `v.trusted` is True and raised `ModuleError("policy.trust", "bad_origin", ...)` when `v.trusted` is False.
- Options: (1) Keep `"literal"` / fail-closed on untrusted originless `Value`; (2) Return `"unknown source"` for untrusted originless `Value`.
- Risk if left as is: UI or downstream tests expecting another label for literals or non-raising fallback on invalid `Value(origins=frozenset(), trusted=False)` will see a mismatch.

## `AutoApprover.eligible` return string when eligible is `True`
- Where: `docs/specs/WP5_policy.md` (`auto_approve.py:AutoApprover.eligible`)
- Question: The spec says "the string says which rule failed" when not eligible, without specifying the string returned when `eligible` returns `True`.
- What I did for now: Returned `(True, "")`.
- Options: (1) `(True, "")`; (2) `(True, "eligible")` or `(True, "ok")`.
- Risk if left as is: Callers checking `bool(msg)` on the `True` branch instead of `ok` would treat `""` as falsy.

## Untrusted marking representation in `summaries.summarize`
- Where: `docs/specs/WP5_policy.md` (`summaries.py:summarize`)
- Question: The spec fixes the return keys `{"title", "lines", "sources", "authorises"}` and states "An untrusted recipient or amount is marked so the UI can flag it", without specifying whether the flag is text inside `lines` or a separate structured key.
- What I did for now: Preserved the exact 4-key dict shape and appended `" [UNTRUSTED]"` to `lines` entries for any untrusted argument (including recipient/spender and amount).
- Options: (1) Keep text marker in `lines` only; (2) Add an `"untrusted": list[str]` field to the returned dict for structured UI rendering.
- Risk if left as is: The browser/UI layer must either match `"[UNTRUSTED]"` or agree on a structured key with WP5/WP6/WP7.

## Existing `tools/swap.py` and `dag/executor.py` not yet updated to use policy/PolicyConfig
- Where: `src/access_layer/tools/swap.py:64` and `src/access_layer/dag/executor.py:53` (outside WP5 owned files)
- Question: Observed in existing code: `tools/swap.py` still reads `ctx.config.get("slippage_bps", 50)` instead of `ctx.policy.slippage_*` (being handled by WP3), and `dag/executor.py` passes raw `args` to `approve` without calling `access_layer.policy` (`trust`, `caps`, `auto_approve`, `summaries`, `receipt`, `allowance`) or checking `ctx.policy.enabled_tools`.
- What I did for now: Left `tools/` and `dag/` untouched per Rule 5, and wrote `policy/summaries.py` to support both current and WP3 `swap` `display` keys.
- Options: Land WP3 and the future executor WP to integrate `access_layer.policy` into `dag/executor.py`.
- Risk if left as is: Policy enforcement exists in `access_layer.policy` but is not enforced by `run_dag` until the executor WP wires it in.

## Unit tests not executed (no shell commands) and no live Anvil/wallet test
- Where: `tests/pytest/test_policy.py`
- Question: Rule 8 forbids running shell commands, and Rule 6 restricts tests to `FakeRpc` and plain callables (no live chain/wallet).
- What I did for now: Verified all imports, types, and contracts by reading `src/access_layer/core/*.py` and `src/access_layer/tools/*.py`, and wrote unit tests in `tests/pytest/test_policy.py` using `FakeRpc` and plain callables.
- Options: Orchestrator runs `.venv/Scripts/python.exe -m pytest -q tests/pytest/test_policy.py`.
- Risk if left as is: Any subtle syntax or runtime assertion mismatch will be caught when the orchestrator runs pytest.

## FIX1: `tests/pytest/test_dag.py` mock sign tools fail F14 `request_mismatch` checks
- Where: `tests/pytest/test_dag.py:make_tools` (`Fake`, `fake_swap`, `fake_approve`, `fake_permit`) and `_run` (`address_book={"alice": "0xalice", "bob": "0xbob"}`) (outside Agent POLICY's owned files)
- Question: F14 requires `spend_of` and `summarize` to decode `tx` (`to`/`value`/`data`) and `typed_data` (`domain`/`message`) and fail closed with `request_mismatch` on any mismatch or malformed payload. Existing `Fake` sign tools in `tests/pytest/test_dag.py` construct stub `tx={"to": ROUTER, "value": "0x0", "data": "0x"}`, 4-byte selectors without calldata arguments, and `message={"deadline": "123"}`, as well as non-20-byte addresses `"0xalice"`/`"0xbob"`.
- What I did for now: Implemented strict F14 verification in `src/access_layer/policy/_verify.py`, `caps.py`, and `summaries.py`; updated `tests/pytest/test_policy.py` fixtures; left `tests/pytest/test_dag.py` untouched per Rule 5.
- Options: Update `Fake` and `_run` in `tests/pytest/test_dag.py` (Agent DAG / orchestrator) to build valid ABI-encoded `tx`/`typed_data` payloads and 20-byte hex addresses.
- Risk if left as is: `run_dag` tests in `tests/pytest/test_dag.py` that use `make_tools()` will fail with `request_mismatch`.

## FIX1: `spend_of` and `summarize` verify tokens and protocol spenders without `ctx.tokens` or `ctx.spenders`
- Where: `src/access_layer/policy/_verify.py:verify_and_extract` vs `docs/specs/WP5_policy.md`
- Question: `spend_of(tool_name, resolved_args, sign_request)` and `summarize(tool_name, args, sign_request)` do not receive `ToolContext`, so they cannot access custom `ctx.tokens` entries, chains outside `default_token_list()` (`1`, `31337`), or `ctx.spenders` protocol-to-address overrides when verifying `SignRequest` against `resolved_args`.
- What I did for now: Verified token addresses/decimals against `default_token_list()` for `sign_request.chain_id` (raising `request_mismatch` if unknown), and for protocol-name `spender` args verified `display["spender_label"]` / `display["spender"]` consistency with decoded calldata/`message` without hardcoding `DEFAULT_SPENDERS` (preserving `ctx.spenders` override compatibility).
- Options: (a) Keep current 3-argument signature and `default_token_list()` check; (b) Pass optional `ctx` (or `tokens`/`spenders`) into `spend_of` and `summarize` so custom tokens, other chains, and `ctx.spenders` mappings are verified directly.
- Risk if left as is: Custom tokens or chains other than `1`/`31337` fail closed with `request_mismatch`, and a protocol-name `approve`/`permit` whose `SignRequest` replaces both calldata `spender` and `display["spender"]` while keeping `display["spender_label"]` is not independently checked against `ctx.spenders`.

## FIX1: `format_amount` normalization of fractional trailing zeros
- Where: `src/access_layer/core/tokens.py:format_amount` and `src/access_layer/policy/summaries.py`
- Question: F7 specifies "plain decimal, no exponent, no trailing zeros beyond what the value has". Stripping fractional trailing zeros turns `"10.5000"` into `"10.5"` and `"10.00"` into `"10"`, matching `from_base_units`.
- What I did for now: Stripped fractional trailing zeros (and a trailing decimal point) in `format_amount` after `format(d, "f")`.
- Options: (a) Strip fractional trailing zeros in `format_amount` (current); (b) Preserve explicit decimal places from raw string inputs.
- Risk if left as is: Cosmetic formatting difference only (`"10.5"` vs `"10.5000"`).

## FIX1: Review findings in `policy` outside FIX1 assignment (`review/policy.md` #5, #6, #7)
- Where: `src/access_layer/policy/auto_approve.py`, `receipt.py`, `summaries.py`
- Question: `docs/review/policy.md` also noted missing `args` key/value checks in `AutoApprover.eligible` (#5), unwrapped `core.rpc` errors and omitted `tx["value"]` handling in `verify_mined` (#6), and omitted slippage clamping details in `summarize` (#7), none of which are in `FIX1_review_bugs.md`.
- What I did for now: Left these untouched per "Fix ONLY the findings assigned to you."
- Options: Schedule a follow-up fix pass for `review/policy.md` #5, #6, and #7.
- Risk if left as is: Those three lower-severity issues remain until addressed.
