# WP4: DAG static checks, scheduler and executor (runs after WP0, WP1, WP3, WP5)

Read `docs/specs/COMMON.md` first. Surfaced file: `docs/surfaced/WP4.md`.
Read before you start: `src/access_layer/policy/` (all files), `src/access_layer/tools/` (specs of every
tool), `src/access_layer/bridge/adapter.py`, `src/access_layer/core/contracts.py`.

## Files you own
- `src/access_layer/dag/parser.py`, `static_checks.py`, `scheduler.py`, `executor.py`, `__init__.py`
- `src/access_layer/dag/preflight.py` (new)
- `tests/pytest/test_dag.py`, `tests/pytest/test_integration.py`

Not yours: `dag/models.py`, `core/`, `tools/`, `policy/`, `bridge/`. Surface anything you need changed there.

## Decided behaviour

### Parser
- A call may omit trailing optional arguments.
- Placeholder types now include `number` and `url` (the grammar is already generic; add tests).

### Static checks (`check_dag`)
Keep all nine existing checks and their error codes, with these changes:
1. **Check 4, argument kinds.** Argument count must be between the number of required and the total number
   of arguments of the tool. The kind of an `<output_k>` produced by `websearch` is
   `output:websearch:<type>`, where `<type>` is the literal second argument of that websearch node.
2. **Check 4 applies to math and cond nodes too.** Each operand of a math or cond node must be one of the
   kinds in the `math` tool's `spec.args[0].accepted`. `math(<name_1> / 2)` must fail with `arg_type`.
   Additionally: arithmetic (`+ - * /`) operands may not be `output:ask_user`, `output:websearch:yes_no`
   or a `'yes'`/`'no'` literal; ordering comparisons (`> >= < <=`) likewise. `==` and `!=` may compare
   numbers with numbers or yes/no values with a `'yes'`/`'no'` literal. Mixed is `arg_type`.
3. **A `websearch` node of type `text` has no children.** Its output is display-only. Any node listing it as
   a parent, or using its `<output_k>`, fails with `text_output_used`.
4. **Quoted strings outside math and websearch.** A quoted string is allowed as: the `type` argument of
   `websearch` (must be one of `address`, `amount`, `yes_no`, `text`, else `bad_websearch_type`); the
   `question` of `ask_user`; and the `spender` of `approve`/`permit`, where it must be a key of the spender
   table (`approve.DEFAULT_SPENDERS` merged with `ctx.spenders` is not available statically, so accept a
   `known_spenders: set[str]` parameter of `check_dag`, default = the names in `DEFAULT_SPENDERS`; unknown
   name -> `unknown_spender`).
5. **Check 7.** No path from a `get_bal` node to a `websearch` node (keep). Additionally, a `websearch`
   node's `source` string may not contain an `<output_k>` of any node, and may contain only placeholders of
   type `name`, `number`, `url`, `currency` (never `crypto_address`, `amount`, `ens`): `wallet_data_in_query`.
6. **Check 9.** Remove the limit on signing nodes. Keep `max_nodes` (default 40).
7. **Tool permission.** New parameter `enabled_tools: Optional[set[str]]`; a tool not in it fails with
   `tool_disabled`.

### Scheduler
Add outcome `"cancel"`: after it, `ready()` returns nothing and every unfinished node is a stray.
`ok`/`true` decrement children; `false` and `failed` do not (unchanged).

### Pre-flight (`dag/preflight.py`), run after the static checks and before any node executes
`preflight(nodes, dict_entries, ctx, tools, choose=None) -> dict[str, Value]`
1. Resolve every `check_registry` node now (they have no parents by construction; if one has parents,
   raise `registry_has_parents`). A name with no match or several matches calls
   `choose(name, candidates: list[tuple[label, address]]) -> Optional[str]` (the UI shows radio buttons).
   `choose` is `None` or returns `None` -> `ModuleError("dag.preflight", "unresolved_contact")`.
   Candidates are address-book entries whose name starts with the given name, case-insensitive.
   The resolved outputs are returned and the executor does not run those nodes again.
2. Nothing else is resolved early.

### Executor (`run_dag`)
Signature (keyword arguments after the first four keep working where they exist today):
```
run_dag(nodes, dict_entries, ctx, tools=None, *, approve=None, submit=None, choose=None,
        verify_receipt=True, check=True) -> RunReport
```
`ctx.run_id` must be non-empty (`missing_run_id`). `RunReport` gains `run_id`, `cancelled: bool`,
`cancel_reason: Optional[str]`, `summaries: dict[node_id, dict]`, `auto_approved: list[node_id]`.

Order of work:
1. `check_dag` (with `ctx.policy.enabled_tools`), then `preflight`.
2. Loop over ready nodes exactly as today (non-signing first, signing nodes one at a time in ascending id).
3. Every resolved argument and every output is tracked as a `policy.trust.Value`, so origins and trust
   propagate. Dict entries use `from_dict_entry`, literals `from_literal`, tool results `from_tool_result`.
4. **Signing node sequence**, in this order, each failure cancels the run (see 6):
   a. Run the sign tool to get the `SignRequest`.
   b. If the tool is `swap` or `swap_and_send`: `policy.allowance.approval_needed`. If it returns arguments,
      run the `approve` tool with them and put that approval through steps c to g as its own signing step
      with id `"<node_id>.approve"`, before the swap. Its trust is that of the swap's arguments.
   c. `policy.caps.spend_of` then `CapLedger.check`.
   d. Balance pre-check: for `send`, `swap`, `swap_and_send`, read the balance of the token being spent
      with the `get_bal` tool; if it is lower than the amount -> `insufficient_balance`. (No gas estimate.)
   e. `policy.summaries.summarize` -> stored in `RunReport.summaries`.
   f. Approval: if `AutoApprover.eligible(...)` is true, skip the callback and record the node in
      `auto_approved`. Otherwise call `approve(node, summary, sign_request) -> bool`. No callback = denied.
   g. `submit(node_id, sign_request) -> dict`. Success requires `status == "success"`. For a
      `transaction` request with `verify_receipt=True` and `ctx.rpc` set, call `policy.receipt.verify_mined`
      with the returned hash. Then `CapLedger.commit` and, if auto-approved, `AutoApprover.commit`.
5. `ask_user`, `websearch`, read tools and math run as ordinary nodes. A node with a `false` condition
   unlocks nothing (unchanged).
6. **Cancel rule.** A denied approval, a cap violation, any failed node (tool error, failed submit, failed
   receipt check) cancels the WHOLE remaining run: scheduler outcome `cancel`, `RunReport.cancelled = True`,
   `cancel_reason` = the error code, every unfinished node is `stray`. Transactions already confirmed stay
   listed as `ok`. A `false` condition is not a failure.
7. The `CapLedger` is created per run. The `AutoApprover` is passed in through
   `ctx.config["auto_approver"]` if present (it lives for the session), otherwise created per run.

### Tests
Each static-check change (passing and failing DAG); optional slippage argument parses and type-checks;
websearch output kinds into `send` and into a condition; text output with a child rejected; scheduler
cancel; pre-flight: unique, missing, several matches with and without `choose`; executor: deny cancels
everything including independent branches; cap violation cancels; tool failure cancels; swap inserting an
approve when the allowance is low and not when it is enough; balance pre-check; auto-approval skipping the
callback only for an eligible send; receipt mismatch cancels; trust of a document-origin recipient reaches
the summary as untrusted; the 25-node reference DAG in `docs/specs/reference_dag.yaml` passes the static
checks and runs on each of its four paths with fakes.
