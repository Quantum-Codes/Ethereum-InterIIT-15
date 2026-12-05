# WP7: DAG checks, parser and executor for attachments, `doc_search` and the allowance tools

Read `docs/specs/COMMON.md` first; every rule applies, above all rule 7 (surface, do not decide).
Surfaced file: `docs/surfaced/WP7.md`. Then read `docs/specs/WP6A_doc_search.md` and
`docs/specs/WP6B_allowance_tools.md` (both are already implemented; read the code they describe in
`src/access_layer/tools/`), every file in `src/access_layer/dag/`, `src/access_layer/policy/trust.py`,
`tests/pytest/test_dag.py`, `tests/pytest/test_integration.py`.

Another agent (WP8) is working in parallel on `src/access_layer/policy/`. Do not touch it. WP8 is adding
approval summaries and cap rules for the new sign tools (`transferfrom`, `revoke_allowance`,
`approve_permit2`, `sign_permit2_permit`) behind the SAME function signatures the executor already calls
(`policy.caps.spend_of`, `policy.summaries.summarize`, `policy.receipt.verify_mined`). Your executor tests
for those four tools must therefore inject fakes or monkeypatch those policy functions rather than rely on
WP8's code being present.

## Files you own (touch nothing else)
- `src/access_layer/dag/parser.py`, `static_checks.py`, `scheduler.py`, `executor.py`, `preflight.py`,
  `__init__.py`
- `tests/pytest/test_dag.py`, `tests/pytest/test_integration.py`
- `docs/modules/dag.md`
Not yours: `dag/models.py`, `core/`, `tools/`, `policy/`, `front/`. Surface anything you need changed there.

## Background
Attachments (a file or a pasted block) are never shown to the planner model. The planner sees an id per
attachment, written `<doc_1>` or `<paste_1>`, and plans `doc_search(<doc_1>, 'address', "payee address")`
nodes. An attachment id looks like a placeholder but is NOT a Dict entry: it is a key of
`ToolContext.attachments` (id -> text).

## Decided behaviour

### Parser
- `<doc_i>` and `<paste_i>` parse as placeholders of type `doc` and `paste` (the grammar is probably
  already generic; add tests).
- Double-quoted strings: the planner writes the description as `"payee address"` and the type as
  `'address'`. Both quote styles must parse as kind `string` in tool calls. If the parser already treats
  them the same, add tests only. If single quotes mean `literal` in some position today, keep that
  behaviour for math and surface how you reconciled it.

### Static checks (`check_dag`): keep every existing check and error code
New keyword parameter `attachments: Optional[set[str]] = None` (the ids available for this request; `None`
means none).

1. **Attachment ids.** A `doc` or `paste` placeholder is checked against `attachments`, not against the
   Dict: unknown id -> `unknown_attachment`. An attachment id may appear ONLY as the first argument of
   `doc_search`; anywhere else (any other tool, a math operand, inside a string) -> `attachment_position`.
2. **`doc_search` type.** The second argument must be a string in
   `{address, amount, amount_sum, currency, yes_no, text}` -> else `bad_doc_search_type`. The kind of a
   `doc_search` node's `<output_k>` is `output:doc_search:<type>`, built the same way as for `websearch`.
3. **Display-only outputs.** The existing rule for `websearch` type `text` (no children, output unusable,
   `text_output_used`) applies to `doc_search` type `text` as well.
4. **Nothing from the wallet or from another node flows into the extractor.** No argument of a
   `doc_search` node may contain an `<output_k>` (`wallet_data_in_query`, the existing code), and a
   `doc_search` node must have no parents (`doc_search_has_parents`).
5. **Description strings** (third argument of `doc_search`, optional third argument of `websearch`):
   at most 80 characters (`description_too_long`), not empty (`bad_description`). A placeholder inside the
   description must be a Dict entry of type `name`, `number`, `url` or `currency` whose origins include
   `user` -> otherwise `untrusted_in_description`. `doc_search` joins the set of tools in which a string may
   contain placeholders (description only; its `type` string may not).
6. **`websearch` third argument** is optional; the existing rules for `source` and `type` are unchanged.
7. **Quoted strings in the new tools.** The literal `'me'` (any case) is accepted where WP6B's specs accept
   kind `string` for `owner`, `to`, and for `spender` of `allowance` only. Every other `string` in a
   `spender` position must be a known spender name (`unknown_spender`), for these tools: `approve`,
   `permit`, `sign_permit2_permit`, `revoke_allowance`, `allowance`, `get_permit2_allowance`. A string in
   an `owner` or `to` position that is not `me` -> `bad_string_argument`.
   `default_spenders()` must pick up the new names from `tools.base.DEFAULT_SPENDERS`.
8. **`transferfrom.from` must be trusted at planning time.** If it is a `<crypto_address_i>` placeholder,
   its Dict entry must be trusted (origins contain `user` or `address_book`) -> otherwise `untrusted_from`.
   (An `output:check_registry` is trusted by construction. Other kinds are already rejected by the tool's
   accepted kinds.)
9. **Balance-to-web rule, extended.** Today: no path from a `get_bal` node to a `websearch` node. Extend
   the set of sources to every tool that reads the wallet: `get_bal`, `allowance`,
   `get_permit2_allowance`. Sinks stay `websearch`. (`doc_search` cannot be a sink because of rule 4.)

### Executor
1. A `doc` or `paste` argument resolves to the id string itself (for example `"<doc_1>"`), as a
   `policy.trust.Value` with origins `{"doc"}` or `{"paste"}`. It is not looked up in the Dict.
2. `check_dag` is called with `attachments=set(ctx.attachments)`.
3. `doc_search` runs as an ordinary read node. Its result's origins (`doc` or `paste`) propagate like any
   other untrusted origin, so a `send` whose recipient came from a document is never auto-approved and its
   summary marks the value as coming from a document. Add a test that proves both.
4. A failed `doc_search` (`not_in_source`) cancels the whole remaining run before any signing node runs
   (the existing cancel rule; add the test).
5. The four new sign tools go through the existing signing sequence unchanged, with these points:
   - Balance pre-check (step d of the existing sequence) applies only to `send`, `swap`, `swap_and_send`,
     as today. `transferfrom` spends someone else's tokens; do not pre-check the user's balance for it.
   - `sign_permit2_permit` is a `typed_data` request like `permit`: no receipt check.
   - The swap-inserted approval is unchanged.
6. For `amount_sum` results, the tool's `meta["items"]` must reach the approval summary. If the executor
   currently drops `ToolResult.meta` before summarising, surface it and pass the meta through in the
   smallest way that does not change `policy`'s function signatures (for example on the `Value`, if `Value`
   has a free-form field). If that is impossible without touching `policy/`, surface it and stop there.

### Not changing
Scheduler semantics, cond pairing, the merge check, node limit, pre-flight contact resolution.

## Tests
One passing and one failing DAG per static-check rule above; the invoice example below passes the checks
and runs end to end with a fake extractor and `FakeRpc`, and the same example with an extractor that
returns an address not present in the attachment cancels before the send:
```
nodes:
  - {id: n1, type: tool, call: "doc_search(<doc_1>, 'address', \"payee address\")", parents: []}
  - {id: n2, type: tool, call: "doc_search(<doc_1>, 'amount', \"invoice total due\")", parents: []}
  - {id: n3, type: tool, call: "doc_search(<doc_1>, 'currency', \"invoice currency\")", parents: []}
  - {id: n4, type: tool, call: "send(<output_1>, <output_2>, <output_3>)", parents: [n1, n2, n3]}
```
Also: a `doc_search` output of type `amount_sum` into `send.amount`; a `doc_search` `yes_no` output in a
cond pair; `allowance('me' ...)` feeding a cond; `transferfrom` with an untrusted `from` rejected; an
`allowance` -> `websearch` path rejected; every existing test still passes.

## Surface in `docs/surfaced/WP7.md`
Every place where the tools' accepted kinds and these rules disagree, anything a planner model could write
that passes all checks but moves funds in a way the user did not ask for, and every assumption.
