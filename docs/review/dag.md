# Code Review: `dag` (`src/access_layer/dag`)

Reviewed files:
- `src/access_layer/dag/__init__.py`
- `src/access_layer/dag/models.py`
- `src/access_layer/dag/parser.py`
- `src/access_layer/dag/static_checks.py`
- `src/access_layer/dag/scheduler.py`
- `src/access_layer/dag/preflight.py`
- `src/access_layer/dag/executor.py`
- `tests/pytest/test_dag.py`, `tests/pytest/test_integration.py`
- `docs/specs/WP4_dag.md`, `docs/specs/COMMON.md`, `docs/specs/reference_dag.yaml`, `docs/surfaced/WP4.md`

---

## Findings

### 1. Approval summary, provenance labels, and `[UNTRUSTED]` flags are never attached to `SignRequest` before `submit`
- Severity: high
- Where: `src/access_layer/dag/executor.py:_run_signing_step` (lines 184-207)
- What happens: `_run_signing_step` builds the deterministic template summary via `summary = summarize(step_tool_name, step_arg_values, step_sr)`, stores it in `rep.summaries[step_id]`, and passes it to the Python `approve(step_node, summary, step_sr)` callback, but then calls `submit(step_id, step_sr)` with the original `SignRequest` built by the sign tool. Because sign tools only receive unwrapped raw values (`raw_args`), `step_sr.summary` and `step_sr.display` contain no `source_label` provenance strings, no `[UNTRUSTED]` flags on untrusted recipients or amounts, and no `authorises` sentence. Consequently, the browser bridge approval window (`web/src/main.ts:showRequest`) — and any auto-approved `send` that skips the Python `approve` callback — never shows the user the provenance labels or `[UNTRUSTED]` warnings.
- Spec says: `WP4_dag.md`: "e. `policy.summaries.summarize` -> stored in `RunReport.summaries`. f. Approval: if `AutoApprover.eligible(...)` is true, skip the callback and record the node in `auto_approved`. Otherwise call `approve(node, summary, sign_request) -> bool`. g. `submit(node_id, sign_request) -> dict`." `WP5_policy.md`: "`source_label(v: Value) -> str`: a short fixed phrase for the approval window" and "Every argument's source label appears. An untrusted recipient or amount is marked so the UI can flag it."
- Kind: bug
- Suggested fix: Before calling `submit(step_id, step_sr)`, attach `summary` (its `title`, `lines`, `sources`, and `authorises`) onto `step_sr.display` and update `step_sr.summary` so the browser approval page renders the provenance labels and `[UNTRUSTED]` markers.

### 2. Signing sequence submits `<node_id>.approve` on-chain before checking the swap's spending caps and balance
- Severity: high
- Where: `src/access_layer/dag/executor.py:run_dag` (lines 336-434) and `_run_signing_step` (lines 178-183)
- What happens: When an ERC-20 `swap` or `swap_and_send` of amount `A` needs allowance, step 4b executes `<node_id>.approve` through `_run_signing_step` (steps c to g: `CapLedger.check` for `1 * A`, no `_balance_check` because `step_tool_name == "approve"`, user approval, on-chain submission, receipt verification, and `CapLedger.commit` of `1 * A`) before `<node_id>` itself runs steps 4c and 4d. When `<node_id>` subsequently runs `CapLedger.check` (which charges another `A`, requiring `per_request` and `per_recipient` caps `>= 2 * A`) or `_balance_check` (when the user's token balance is `< A`), the swap is cancelled with `over_request_cap`, `over_recipient_cap`, or `insufficient_balance` after the user has already approved and mined the on-chain `approve` transaction. (Surfaced in `docs/surfaced/WP4.md` #2 and #4.)
- Spec says: `WP4_dag.md` Executor step 4: "b. If the tool is `swap` or `swap_and_send`: `policy.allowance.approval_needed`. If it returns arguments, run the `approve` tool with them and put that approval through steps c to g as its own signing step with id `"<node_id>.approve"`, before the swap... c. `policy.caps.spend_of` then `CapLedger.check`. d. Balance pre-check: for `send`, `swap`, `swap_and_send`, read the balance of the token being spent with the `get_bal` tool; if it is lower than the amount -> `insufficient_balance`."
- Kind: spec mismatch
- Suggested fix: Run the swap node's `_balance_check` and `CapLedger.check` before executing `<node_id>.approve`, and avoid double-counting an auto-inserted exact-amount `<node_id>.approve` against the immediately following swap in `CapLedger`.

### 3. `check_registry` outputs produced by `preflight` have `origins={"address_book", "user"}` and are always rejected by `AutoApprover`
- Severity: high
- Where: `src/access_layer/dag/preflight.py:preflight` (lines 133, 147) and `tests/pytest/test_dag.py:test_executor_auto_approve_only_eligible_send` (lines 1057-1080)
- What happens: In `preflight`, `<name_i>` is resolved via `input_val = from_dict_entry(d[ph])` (which has `origins={"user"}` for user-typed names) and `outputs[n.id] = from_tool_result(res, check_tool.spec, [input_val])`. Because `from_tool_result` unions `res.origins` (`{"address_book"}`) with `input_val.origins` (`{"user"}`), every `check_registry` output has `origins=frozenset({"address_book", "user"})`. `AutoApprover.eligible` Rule 2 requires `to_val.origins == frozenset({"address_book"})`, so every `send` to a contact resolved via `check_registry` in a real DAG fails Rule 2 and is never auto-approved. `tests/pytest/test_dag.py:test_executor_auto_approve_only_eligible_send` works around this by passing a `<crypto_address_1>` `DictEntry` with `origins={"address_book"}` directly to `send` without `check_registry`. (Surfaced in `docs/surfaced/WP4.md` #3.)
- Spec says: `WP4_dag.md`: "Every resolved argument and every output is tracked as a `policy.trust.Value`, so origins and trust propagate. Dict entries use `from_dict_entry`, literals `from_literal`, tool results `from_tool_result`." `WP5_policy.md`: "2. the recipient `Value` has origins exactly `{"address_book"}` (a saved contact)".
- Kind: spec mismatch
- Suggested fix: Either update `AutoApprover.eligible` Rule 2 to accept `to_val.origins <= frozenset({"address_book", "user"})` when `"address_book" in to_val.origins`, or have `preflight` assign `origins=frozenset({"address_book"})` when `check_registry`'s input `Value` is trusted with `origins == frozenset({"user"})`.

### 4. `run_dag(..., check=False)` and standalone `preflight` bypass `ctx.policy.enabled_tools` for DAG nodes
- Severity: medium
- Where: `src/access_layer/dag/executor.py:run_dag` (lines 251-263, 299-310) and `src/access_layer/dag/preflight.py:preflight` (lines 112-148)
- What happens: `ctx.policy.enabled_tools` is only passed to `check_dag` inside the `if check:` block (line 260) and checked for auto-inserted `"approve"` (line 340). If a caller validates a DAG upfront with `check_dag(nodes, dict_entries, tools)` (where `enabled_tools` defaults to `None`) and then executes it with `run_dag(nodes, dict_entries, ctx, tools, check=False)` — or calls `preflight` directly — disabled tools in `ctx.policy.enabled_tools` execute without raising `tool_disabled`. This behaviour is not recorded in `docs/surfaced/WP4.md`.
- Spec says: `WP4_dag.md`: "1. `check_dag` (with `ctx.policy.enabled_tools`), then `preflight`" and `run_dag(nodes, dict_entries, ctx, tools=None, *, approve=None, submit=None, choose=None, verify_receipt=True, check=True) -> RunReport`.
- Kind: bug
- Suggested fix: Check `ctx.policy.enabled_tools` inside `preflight` and before `tool.run(...)` in `run_dag` even when `check=False`.

### 5. Auto-inserted `<node_id>.approve` ignores trust/origins of `to`, `to_address`, and `slippage`, marks `spender` as `from_literal`, and constructs an unparseable synthetic `Node`
- Severity: medium
- Where: `src/access_layer/dag/executor.py:run_dag` (lines 358-370)
- What happens: When building `approve_arg_values` for `<node_id>.approve`, `run_dag` copies origins and trust only from `arg_values["from"]` and `arg_values["amount"]`, sets `"spender": from_literal(needed["spender"])` (which produces `origins=frozenset()`, `trusted=True`, and `source_label="literal"`), and ignores the origins and trust of `arg_values["to"]`, `arg_values.get("to_address")`, and `arg_values.get("slippage")`. If `swap_and_send` has an untrusted `to_address` (e.g. from `websearch` or `ens_resolve`), `<node_id>.approve` still appears in `summaries` with every argument trusted and `Spender: ... (literal)`. In addition, the synthetic `approve_node` passed to `approve(step_node, summary, step_sr)` has `id="n14.approve"` and `call="approve(USDC, 0x..., 150)"`, which raises `ValueError` in `node_num(approve_node.id)` and `ModuleError("dag.parser", "bad_token")` in `parse_call(approve_node.call)`. None of these choices are recorded in `docs/surfaced/WP4.md`.
- Spec says: `WP4_dag.md` step 4b: "If it returns arguments, run the `approve` tool with them and put that approval through steps c to g as its own signing step with id `"<node_id>.approve"`, before the swap. Its trust is that of the swap's arguments."
- Kind: hidden decision
- Suggested fix: Propagate the combined origins and conjunctive trust of all arguments of the `swap` / `swap_and_send` node onto `<node_id>.approve`'s argument `Value`s, and record the synthetic `approve_node` structure in `docs/surfaced/WP4.md`.

### 6. `_resolve_arg` wraps quoted string arguments (`a.kind == "string"`) with `from_literal` without recording the decision in `WP4.md`
- Severity: medium
- Where: `src/access_layer/dag/executor.py:_resolve_arg` (lines 98-121)
- What happens: When a tool argument is a quoted string with no embedded `<placeholder_i>` (such as `'uniswap'` in `approve(<currency_1>, 'uniswap', <amount_1>)` or `'uniswap_v2_router'` in `permit`), `_resolve_arg` calls `from_literal(text)`, assigning `origins=frozenset()` and `trusted=True` so `summarize` renders `Spender: ... (literal)`. Conversely, when a quoted string in `websearch` contains an embedded placeholder like `<currency_1>` with `origins={"user"}`, `_resolve_arg` assigns `origins=frozenset({"user"})` and `trusted=True` to the entire model-written query string. Neither choice is documented in `docs/surfaced/WP4.md`.
- Spec says: `WP4_dag.md` step 3: "Every resolved argument and every output is tracked as a `policy.trust.Value`, so origins and trust propagate. Dict entries use `from_dict_entry`, literals `from_literal`, tool results `from_tool_result`." (Spec is silent on `a.kind == "string"`.)
- Kind: hidden decision
- Suggested fix: Record how `a.kind == "string"` arguments (with and without embedded placeholders) are mapped to `Value` in `docs/surfaced/WP4.md`.

### 7. Check 7 (`wallet_data_in_query`) is pre-empted by Check 3 and Check 4, leaving its bare-placeholder branch unreachable
- Severity: medium
- Where: `src/access_layer/dag/static_checks.py:check_dag` (lines 162-171, 258-269, 374-398)
- What happens: Because Check 3 runs before Check 7, a `websearch` node whose `source` string contains `<output_1>` without listing `n1` in `parents` fails with `output_not_parent` instead of `wallet_data_in_query`, and one containing an undeclared `<crypto_address_1>` fails with `unknown_placeholder` instead of `wallet_data_in_query`. Furthermore, because Check 4 (line 258) runs before Check 7 and rejects any bare placeholder other than `<url_i>` in `websearch.source` with `arg_type`, lines 391-398 (`elif src_arg.kind == "placeholder" and src_arg.ptype not in WEBSEARCH_SOURCE_PLACEHOLDERS: raise _err("wallet_data_in_query", ...)`) are dead code.
- Spec says: `WP4_dag.md` Static checks item 5: "Additionally, a `websearch` node's `source` string may not contain an `<output_k>` of any node, and may contain only placeholders of type `name`, `number`, `url`, `currency` (never `crypto_address`, `amount`, `ens`): `wallet_data_in_query`."
- Kind: bug
- Suggested fix: Move the `websearch` source placeholder check ahead of Check 3 and Check 4 so any `<output_k>` or disallowed placeholder type in `websearch` consistently raises `wallet_data_in_query`.

### 8. `parse_call` converts any quoted string inside `math(...)` into `kind="literal"`, allowing quoted integers `math('2' + '3')`
- Severity: low
- Where: `src/access_layer/dag/parser.py:parse_call` (lines 84-92) and `src/access_layer/dag/static_checks.py:literal_ok` (lines 76-79)
- What happens: `parse_call` rewrites every `Arg(kind="string")` inside `math(...)` to `Arg(kind="literal", raw=a.raw)` without distinguishing `'yes'`/`'no'` from quoted numbers. Because `literal_ok` accepts `raw.isdigit() and 2 <= int(raw) <= 20`, calls such as `math('2' + '3')` or `math("10" / "2")` pass `check_dag` and evaluate as numbers in `run_dag`. Not recorded in `docs/surfaced/WP4.md`.
- Spec says: `WP4_dag.md` Static checks item 2 & 4: "`==` and `!=` may compare numbers with numbers or yes/no values with a `'yes'`/`'no'` literal" and "Quoted strings outside math and websearch...".
- Kind: bug
- Suggested fix: In `parse_call`, only convert quoted strings `'yes'` and `'no'` to `kind="literal"` inside `math(...)` (or reject quoted numeric strings in `check_dag`).

### 9. Check 5 (`is_complement`) rejects reversed yes/no equality `math('yes' == <output_1>)` that Check 4 permits, and pairs `== 'yes'` with `!= 'yes'`
- Severity: low
- Where: `src/access_layer/dag/static_checks.py:check_dag` (lines 317-318 vs lines 341-350)
- What happens: Check 4 permits `==` / `!=` between a yes/no output and a `'yes'`/`'no'` literal in either order (`'yes' == <output_1>` or `<output_1> == 'yes'`), as noted in `docs/surfaced/WP4.md` #7. However, `is_complement` in Check 5 requires the `'yes'`/`'no'` literal to be the second operand (`oa[0] == ob[0] and {oa[1], ob[1]} == {"yes", "no"}`), so `math('yes' == <output_1>)` paired with `math('no' == <output_1>)` passes Check 4 but fails Check 5 with `cond_pairing`. Conversely, line 341 (`COMPLEMENT.get(pa.op) == pb.op and oa == ob`) allows `math(<output_1> == 'yes')` paired with `math(<output_1> != 'yes')`.
- Spec says: `WP4_dag.md` Static checks item 2: "`==` and `!=` may compare numbers with numbers or yes/no values with a `'yes'`/`'no'` literal."
- Kind: bug
- Suggested fix: Update `is_complement` to match yes/no literal complements in either operand position, or restrict Check 4 to require the `'yes'`/`'no'` literal on the right-hand side.

### 10. Default `submit=None` synthesizes `{"status": "no_bridge"}` and fails with `tx_failed`, and `<node_id>.approve` failure marks `<node_id>` as executed and failed/denied
- Severity: low
- Where: `src/access_layer/dag/executor.py:_run_signing_step` (lines 203-220) and `run_dag` (lines 294, 383-417)
- What happens: When `run_dag` is called with its default `submit=None`, `_run_signing_step` sets `receipt = {"status": "no_bridge"}`, stores it in `rep.outputs[step_id]`, and raises `ModuleError("dag.executor", "tx_failed", ...)`. Also, when a user rejects a request in the browser bridge or wallet (`receipt["status"] == "rejected"`), `_run_signing_step` records `status="failed"` and `cancel_reason="tx_failed"` rather than `"denied"`. Finally, `rep.order.append(nid)` runs at line 294 before `<node_id>.approve`, so when `<node_id>.approve` is denied or fails, `nid` remains in `rep.order` and `cancel_run` sets both `rep.status["<node_id>.approve"]` and `rep.status["<node_id>"]` to `"denied"` / `"failed"`. None of these choices are recorded in `docs/surfaced/WP4.md`.
- Spec says: `WP4_dag.md` step 4g: "`submit(node_id, sign_request) -> dict`. Success requires `status == "success"`." Step 6: "A denied approval, a cap violation, any failed node (tool error, failed submit, failed receipt check) cancels the WHOLE remaining run".
- Kind: hidden decision
- Suggested fix: Document the `submit=None` failure and `extra_id` status/order behaviour in `docs/surfaced/WP4.md`, and append `nid` to `rep.order` only when `nid`'s own signing step begins.

---

## Checked and found sound
- **No private keys, no signing, no `eval`/`exec`, no import-time network access**: `dag/parser.py`, `dag/static_checks.py`, `dag/scheduler.py`, `dag/preflight.py`, and `dag/executor.py` use regex/state-machine parsing, `yaml.safe_load`, and deterministic dispatch; Python never holds keys or signs.
- **Static checks (`check_dag`)**: Sequential node IDs (`n1..nk`), lower parent IDs, duplicate parent detection, optional trailing argument count bounds (`req_count <= len(args) <= len(spec.args)`), `output:websearch:<type>` kind resolution, `websearch(..., 'text')` child and `<output_k>` isolation (`text_output_used`), `math`/`cond` operand kind checks and yes/no arithmetic/ordering rejection, bounded literals (`2..20`, `'yes'`, `'no'`) restricted to `math`, `known_spenders` check on `approve`/`permit`, branch merge prohibition (`branch_merge`), `get_bal -> websearch` path prohibition (`wallet_to_web`), and removal of the signing-node count limit while keeping `max_nodes=40`.
- **Scheduler (`Scheduler`)**: Outcome `"cancel"` immediately halts readiness (`ready() == []`, `done() is True`) and leaves all unfinished nodes in `strays()`; `"ok"` and `"true"` decrement children's indegree while `"false"` and `"failed"` do not.
- **Pre-flight (`preflight`)**: Rejects `check_registry` nodes with parents (`registry_has_parents`), resolves unique case-insensitive prefix matches without calling `choose`, invokes `choose(name, candidates)` on zero or multiple matches, validates `choose` return values against the address book, and prevents re-execution of `check_registry` nodes in `run_dag`.
- **Whole-run cancellation and receipt verification**: Any tool error, cap violation, insufficient balance, denied approval, failed submit, or failed `verify_mined` check cancels the entire remaining run (`cancelled=True`, `cancel_reason=err.code`), marks remaining nodes `stray`, and preserves already-confirmed nodes as `"ok"` without calling `CapLedger.commit` or `AutoApprover.commit` on the failed step.
- **Reference 25-node stress DAG (`docs/specs/reference_dag.yaml`)**: Tested in `tests/pytest/test_integration.py` across all four mutually exclusive execution paths with real `TOOLS` and `FakeRpc`.

## Not reviewed
- **Live test execution (`pytest`)**: Shell commands are prohibited by the review brief, so `tests/pytest/test_dag.py` and `tests/pytest/test_integration.py` were verified by static inspection rather than running `pytest`.
- **Internal implementation of `core/`, `tools/`, and `webfetch/`**: Covered by the parallel reviewer per brief instructions (inspected only as needed to verify boundary contracts with `dag`).
