# WP7 Surfaced Questions & Risks

## 1. `amount_sum` `meta["items"]` cannot reach `policy.summaries.summarize` without modifying `policy/`
- **Where:** `src/access_layer/policy/trust.py` (`Value`, `from_tool_result`), `src/access_layer/policy/summaries.py` (`summarize`), `src/access_layer/dag/executor.py` (`run_dag`)
- **Question:** How should per-item breakdown metadata from `doc_search(..., "amount_sum", ...)` (`ToolResult.meta["items"]`) be forwarded to `policy.summaries.summarize` so sign approval cards display the summed items rather than only the numeric total?
- **What I did for now:** Stopped at the `dag/` boundary as instructed by the WP7 spec ("If that is impossible without touching `policy/`, surface it and stop there") and documented the limitation in `docs/modules/dag.md`. `Value` is a `@dataclass(frozen=True)` with only `(value, origins, trusted)`, `from_tool_result` discards `ToolResult.meta`, and `summarize` does not accept or inspect `meta["items"]`.
- **Options:**
  1. Have WP8 extend `Value` (or pass node-level `ToolResult.meta` alongside resolved args into `summarize`) and render `items` inside `policy/summaries.py`.
  2. Attach a formatted item breakdown in a separate summary field built by `dag/executor.py` before calling `summarize`.
- **Risk if left as is:** When a planner uses `doc_search` with `"amount_sum"` to feed a `send`/`swap`/`approve` amount, the user sees the summed total and `[UNTRUSTED]` tag on the approval prompt, but cannot inspect the individual extracted line items that produced that sum.

## 2. `math(...)` still flattens quoted strings to `Arg(kind="literal")` while tool calls parse both single and double quotes as `Arg(kind="string")`
- **Where:** `src/access_layer/dag/parser.py` (`_TOKEN`, `parse_call`)
- **Question:** Should quoted tokens inside `math(...)` be rejected or preserved as `kind="string"`, or is keeping `parse_call` converting them to `kind="literal"` inside `math` still intended?
- **What I did for now:** Kept `parser.py` unchanged: `_TOKEN` already supports both `'...'` and `"..."` as `kind="string"` in normal tool calls (and both `<doc_i>` and `<paste_i>` as `kind="placeholder"`), while `parse_call` converts quoted operands inside `math(...)` into `Arg(kind="literal")`. Added `test_wp7_parser_attachments_and_quote_styles` to lock in both behaviors.
- **Options:**
  1. Leave `math(...)` conversion untouched so existing expression parsing continues to work cleanly.
  2. Reject quoted non-numeric strings inside `math(...)` at parse time or in `static_checks.py`.
- **Risk if left as is:** Low; non-numeric quoted strings in `math(...)` are still caught by `math`'s expression validator at runtime, though single- and double-quoted tool args differ from `math` operands in AST `kind`.

## 3. `math` erases `output:doc_search:*`, `output:websearch:*`, and `output:allowance` type tags into `output:math`
- **Where:** `src/access_layer/tools/math.py` (`math.spec.args[0].accepted`), `src/access_layer/dag/static_checks.py` (`kind_of`)
- **Question:** Several sign and write tools intentionally omit `output:doc_search:*`, `output:websearch:*`, or `output:allowance` / `output:get_permit2_allowance` from their `ArgSpec.accepted` (e.g., `approve_permit2.amount`, `sign_permit2_permit.amount`, `transferfrom.amount`, `send.amount`), yet `math` accepts all of those kinds and outputs a single generic `"output:math"` kind that those tools do accept. Should `static_checks.py` track the upstream source kinds through `math`, or is runtime `origins`/`trusted=False` propagation sufficient?
- **What I did for now:** Left `kind_of` emitting `"output:math"` per tool spec so valid arithmetic like `math(<output_1> * 1000000)` on `doc_search(..., "amount", ...)` or `allowance(...)` works. At runtime, `from_tool_result` still propagates `trusted=False` and origins across `math`.
- **Options:**
  1. Keep `"output:math"` generic and rely on runtime untrusted-origin flagging plus policy approval summaries.
  2. Restrict `math` output kind propagation in `static_checks.py` (e.g., reject `"output:math"` fed by untrusted/allowance kinds where the direct kind is disallowed).
- **Risk if left as is:** A planner can wrap a disallowed output kind (such as `output:allowance` into `send.amount`, or `output:doc_search:amount` into `transferfrom.amount`) inside `math(<output_1>)` or `math(<output_1> * 1)` to bypass `ArgSpec.accepted` type filtering statically.

## 4. `websearch.source` does not enforce `"user"` origin on placeholders, unlike `description`
- **Where:** `src/access_layer/dag/static_checks.py` (Check 4 `description` check vs Check 7 `websearch` source check)
- **Question:** Check 4 rejects any non-user Dict placeholder (`"user" not in d[ptype_index].origins`) inside `doc_search`/`websearch` `description` (`untrusted_in_description`), whereas Check 7's `websearch.source` check (`wallet_data_in_query`) checks `ptype in {"name", "number", "url", "currency"}` without checking `"user" in entry.origins`. Should `websearch.source` also reject untrusted Dict entries (e.g., `<url_1>` or `<name_1>` from a document or paste)?
- **What I did for now:** Implemented WP7 Rule 5 specifically on `description` (`untrusted_in_description`) and left `websearch.source` unchanged so existing `websearch` tests and behavior stay intact.
- **Options:**
  1. Require `"user" in entry.origins` on placeholders in `websearch.source` as well (would block document-derived URL/name lookups unless explicitly allowed).
  2. Keep the current split so document-extracted names/URLs can be queried via `websearch` while `description` stays strictly user-sourced.
- **Risk if left as is:** An attacker-controlled document or paste can inject a `<url_1>` or `<name_1>` Dict entry that the planner passes into `websearch`'s `source` argument, causing a web fetch to a document-chosen URL or query string.

## 5. Static checks do not inspect literal `0x...` addresses inside `description` or post-substitution length
- **Where:** `src/access_layer/dag/static_checks.py` (`MAX_DESCRIPTION`), `src/access_layer/tools/doc_search.py`, `src/access_layer/tools/websearch.py`
- **Question:** `static_checks.py` checks `len(a.raw.strip()) <= 80` and placeholder types/origins on `description`, but cannot see the runtime length after `<name_i>`/`<number_i>`/`<url_i>`/`<currency_i>` substitution and does not regex-scan literal `description` text for `0x[0-9a-fA-F]{40}` addresses. Should `static_checks.py` also reject literal `0x` + 40-hex strings in `description`, or is leaving it to the runtime tool checks sufficient?
- **What I did for now:** Followed the WP7 spec rules (`bad_description`, `description_too_long`, `untrusted_in_description`), leaving runtime `0x` regex checks and post-substitution 80-char checks in `doc_search.py` / `websearch.py`. Note also that `<output_k>` inside `websearch`'s optional 3rd `description` argument is rejected in Check 7 with `wallet_data_in_query` rather than `untrusted_in_description`.
- **Options:**
  1. Leave runtime tool validation to catch literal `0x...` strings and expanded lengths > 80.
  2. Add the same `0x[0-9a-fA-F]{40}` regex check to `static_checks.py` Check 4/Check 7 for literal `description` strings.
- **Risk if left as is:** A DAG with a literal `0x...` address in `description` or a short template that expands past 80 characters at runtime passes static checks and fails at runtime instead of preflight.

## 6. Planner DAGs that pass all WP7 static checks yet allow untrusted inputs to steer fund movement
- **Where:** `src/access_layer/dag/static_checks.py`, `src/access_layer/tools/` (`send.py`, `swap.py`, `swap_and_send.py`, `approve.py`, `permit.py`, `transferfrom.py`, `revoke_allowance.py`, `get_permit2_allowance.py`, `doc_search.py`)
- **Question:** Which planner DAG patterns remain statically valid under WP7 rules even though an untrusted document/paste or stale allowance reading can steer funds or branch behavior?
- **What I did for now:** Documented and respected the WP7 spec boundaries without inventing stricter static bans outside the spec:
  1. **Document-steered `send`, `swap`, `swap_and_send`, `approve`, `permit`:** A planner can wire `doc_search(..., "address", ...)`, `doc_search(..., "amount", ...)` / `"amount_sum"`, and `doc_search(..., "currency", ...)` directly into `send` / `swap` / `swap_and_send` / `approve` / `permit`. Static checks pass; runtime relies on `output_trusted=False`, `[UNTRUSTED]` summary banners, and user confirmation.
  2. **Unanchored `doc_search(..., "yes_no", ...)` in `cond` pairs:** Because `doc_search` `yes_no` answers are `"yes"`/`"no"` without text grounding (`WP6A.md` #3), a malicious document or paste can flip which `cond(yes|no)` transfer branch executes.
  3. **`get_permit2_allowance` ignoring `meta["expired"]` in `math`/`cond`:** `get_permit2_allowance` returns the stored remaining `amount` even when `meta["expired"]` is `True`, and neither `math` nor `cond` can inspect `meta["expired"]`, so a DAG branching on `get_permit2_allowance` treats expired Permit2 allowances as active.
  4. **Indirectly untrusted `transferfrom.from` and unchecked `transferfrom.to` / `revoke_allowance.spender`:** Rule 8 enforces `d[a.raw].trusted` on `<crypto_address_i>` in `transferfrom.from`, which does not block `output:check_registry` when `check_registry` received an untrusted `<name_i>` (`origins={"doc"}`), nor does it restrict `transferfrom.to` or `revoke_allowance.spender` / `get_permit2_allowance.spender` from accepting untrusted `<crypto_address_i>` placeholders.
  5. **No cap on signing-node count below `max_nodes=40`:** A DAG can stack multiple `send`/`approve`/`permit`/`transferfrom`/`sign_permit2_permit` nodes up to `max_nodes=40` (mitigated only at runtime if `policy.caps` is configured).
- **Options:**
  1. Rely on runtime `policy/` untrusted-input banners, `CapLedger`, and mandatory user sign-off (`auto_approve` already blocks untrusted values).
  2. Coordinate with WP8/orchestrator on whether `check_registry(<untrusted_name>)` into `transferfrom.from` or `yes_no` document branches driving `cond` on sign tools should be restricted statically or flagged specifically in summaries.
- **Risk if left as is:** If a user hastily confirms an `[UNTRUSTED]` sign prompt (or if caps are absent/generous), hostile document/paste contents or expired Permit2 allowances can cause unintended transfers or branch execution.

## 7. Static-check error precedence and WP8 `policy/` dependency for execution tests
- **Where:** `src/access_layer/dag/static_checks.py` (Check 3 and Check 7), `tests/pytest/test_dag.py` (`test_wp7_executor_new_sign_tools_with_patched_policy`), `src/access_layer/policy/caps.py`, `src/access_layer/policy/summaries.py`
- **Question:** Two error-precedence choices and one test monkeypatch depend on conventions not yet finalized across WPs:
  1. Check 3 tests `attachment_position` before `unknown_attachment`, so an unknown `<doc_99>` placed inside a string or wrong argument raises `attachment_position` rather than `unknown_attachment`.
  2. Check 7 checks `<output_k>` in `doc_search` args (`wallet_data_in_query`) before checking `node.parents` (`doc_search_has_parents`), so a `doc_search` node given `<output_1>` raises `wallet_data_in_query` even when `parents` implicitly lists that dependency; when `parents` has an edge without an `<output_k>` arg, `doc_search_has_parents` fires.
  3. In `tests/pytest/test_dag.py:test_wp7_executor_new_sign_tools_with_patched_policy`, `spend_of`, `summarize`, `verify_mined`, and `_balance_check` are monkeypatched on `access_layer.dag.executor`, with `fake_spend_of` returning `Decimal(1)` for `revoke_allowance` because current `CapLedger` rejects `amount <= 0` until WP8 lands.
- **What I did for now:** Kept these orders cleanly testable and deterministic, and documented the WP8 monkeypatch scope clearly in `tests/pytest/test_dag.py`. Also note: per `COMMON.md` Rule 8 and prompt instructions, **no shell commands or pytest runs were executed** in this turn, so all WP7 code and test additions remain unexecuted on disk.
- **Options:**
  1. Reorder Check 3 / Check 7 error checks if different precedence is desired.
  2. Run `.venv/Scripts/python.exe -m pytest -q` now (by orchestrator) and replace the WP8 monkeypatch in `tests/pytest/test_dag.py` once WP8 updates `policy/`.
- **Risk if left as is:** Until pytest is executed and WP8 merges `policy/` support for `revoke_allowance`, `approve_permit2`, `sign_permit2_permit`, and `transferfrom`, full unpatched end-to-end execution of the 4 new sign tools and pytest verification of WP7 changes are pending.
