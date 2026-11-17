Reflects the code as of 16 Nov 2026

# Module Documentation: `dag` (`src/access_layer/dag`)

## 1. Purpose
`access_layer.dag` parses YAML tool-call DAGs, enforces static safety and dataflow checks (including attachment IDs, `doc_search` isolation, description strings, spender names/trust, and `transferfrom.from` trust) before execution, resolves `check_registry` contacts in a pre-flight pass, and schedules and executes nodes deterministically. During execution it enforces `enabled_tools` on every node, resolves `<doc_i>` attachment IDs, propagates provenance via `policy.trust.Value`, inserts exact-amount ERC-20 `approve` steps when swap allowance is insufficient, enforces spending caps and balance pre-checks, attaches deterministic approval summaries (`display["summary"]`) to every `SignRequest`, and cancels the entire run on any failure or denial.

## 2. Files
- `src/access_layer/dag/__init__.py`: Re-exports `Arg`, `DictEntry`, `Node`, `ParsedCall`, `parse_call`, `parse_dag`, `check_dag`, `preflight`, `Scheduler`, `RunReport`, and `run_dag`.
- `src/access_layer/dag/models.py`: Defines Pydantic models `Node`, `Arg`, `ParsedCall`, and `DictEntry`, plus helper `node_num(node_id)`.
- `src/access_layer/dag/parser.py`: Implements `parse_call(call)` and `parse_dag(yaml_text)` using regex tokenization and `yaml.safe_load` (no `eval`).
- `src/access_layer/dag/static_checks.py`: Implements `dict_map`, `literal_ok`, `default_tools`, `default_spenders`, and the nine static checks in `check_dag`.
- `src/access_layer/dag/scheduler.py`: Implements `Scheduler`, a step-driven modified Kahn topological scheduler supporting branch gating (`"true"`/`"false"`) and whole-run `"cancel"`.
- `src/access_layer/dag/preflight.py`: Implements `preflight`, enforcing `ctx.policy.enabled_tools` for `check_registry` and resolving all `check_registry` nodes before execution by exact case-insensitive trimmed lookup (`unknown_contact` when absent, `duplicate_contact` on address-book collisions).
- `src/access_layer/dag/executor.py`: Implements `RunReport` and `run_dag`, orchestrating static checks, pre-flight, non-signing and signing node execution, policy checks, `display["summary"]` attachment, and run cancellation.

## 3. Public Interface

### `models.py`
- `Node(id: str, type: Literal["tool", "math", "cond"], call: str, parents: list[str] = [])`
- `Arg(kind: Literal["placeholder", "output", "string", "literal", "expression"], raw: str, ptype: Optional[str] = None, index: Optional[int] = None)`
- `ParsedCall(tool: str, args: list[Arg] = [], op: Optional[str] = None)`
- `DictEntry(placeholder: str, value: Any, origins: set[str] = {"user"})`
  - Property `trusted -> bool`: `True` iff `self.origins & {"user", "paste", "address_book"}` is non-empty.
  - Accepts legacy `origin: str` key on construction if `origins` is not also passed.
  - Raises `ModuleError("dag.models", "bad_origin")`: when both `origin` and `origins` are given, `origin` is not a `str`, `origins` is not a set/frozenset/list/tuple of strings, `origins` is empty, or any element is not in `ALLOWED_ORIGINS`.
- `node_num(node_id: str) -> int`: returns `int(node_id[1:])`. Raises `ValueError` if `node_id[1:]` is not a base-10 integer (for example on `"n14.approve"`).

### `parser.py`
- `parse_call(call: str) -> ParsedCall`
  - Raises `ModuleError("dag.parser", "bad_call")`: `call` is not a `str` or does not match `name(args)`.
  - Raises `ModuleError("dag.parser", "bad_token")`: token inside parentheses is not whitespace, `<ptype_index>`, single/double-quoted string without backslashes, unsigned number `\d+(?:\.\d+)?`, operator, or comma.
  - Raises `ModuleError("dag.parser", "bad_math")`: `math(...)` contains a comma or is not `operand` or `operand op operand`. (Note: any quoted string inside `math(...)` is converted to `Arg(kind="literal", raw=...)`.)
  - Raises `ModuleError("dag.parser", "bad_args")`: ordinary tool call has missing argument, missing comma between arguments, or trailing comma.
- `parse_dag(yaml_text: str) -> list[Node]`
  - Raises `ModuleError("dag.parser", "bad_yaml")`: `yaml_text` is not a `str` or `yaml.safe_load` fails.
  - Raises `ModuleError("dag.parser", "no_nodes")`: parsed YAML (or `data["nodes"]` if mapping) is not a non-empty `list`.
  - Raises `ModuleError("dag.parser", "bad_node")`: an element is not a `dict` or fails `Node` Pydantic validation.

### `static_checks.py`
- `dict_map(dict_entries: Any, default_origins: Optional[set[str]] = None) -> dict[str, DictEntry]`
  - Normalizes `None` to `{}`, a `dict` of `DictEntry` or raw values into `placeholder -> DictEntry` (using `default_origins` or `{"user"}` for raw values), or an iterable of `DictEntry`.
  - Raises `ModuleError("dag.static_checks", "bad_dict")`: `dict_entries` is not a `dict` or iterable of `DictEntry`.
- `literal_ok(raw: str) -> bool`: returns `True` iff `raw in ("yes", "no")` or `raw` is `0` or a whole number in ASCII digits with no leading zero and at most 30 digits (FIX6; was 2..20).
- `check_dag(nodes: list[Node], dict_entries: Any, tools: Any = None, max_nodes: int = 40, known_spenders: Optional[set[str]] = None, enabled_tools: Optional[set[str]] = None, attachments: Optional[set[str]] = None) -> None`
  - Raises `ModuleError` with `module="dag.static_checks"` and code:
    - `"bad_dict"`: invalid `dict_entries` container.
    - `"too_many_nodes"`: `len(nodes) > max_nodes` (Check 9).
    - `"bad_id"`: node at 1-based position `i` does not have `id == f"n{i}"` matching `^n([1-9]\d*)$` (Check 1).
    - `"duplicate_parent"`: a node lists the same parent ID twice (Check 1).
    - `"bad_parent"`: a parent ID does not match `^n([1-9]\d*)$` or has `node_num(parent) >= i` (Check 1).
    - `"grammar"`: `parse_call(n.call)` raised `ModuleError` (Check 2).
    - `"type_mismatch"`: `n.type == "tool"` calls `"math"`, or `n.type in ("math", "cond")` calls anything other than `"math"` (Check 2).
    - `"cond_operator"`: `n.type == "cond"` and `pc.op` is not in `{">", ">=", "<", "<=", "==", "!="}` (Check 2).
    - `"math_operator"`: `n.type == "math"` and `pc.op` is not `None` and not in `{"+", "-", "*", "/"}` (Check 2).
    - `"unknown_tool"`: tool name (or `"math"` for `math`/`cond` nodes) is not registered in `tools`, or `math` tool spec has no `args` (Check 2 / Check 4).
    - `"tool_disabled"`: `enabled_tools is not None` and `pc.tool not in enabled_tools` (checked for `tool`, `math`, and `cond` nodes in Check 2).
    - `"attachment_position"`: `<doc_i>` appears anywhere other than the bare first argument of `doc_search` (including inside a string, in another tool, or in `math`) (Check 3).
    - `"unknown_attachment"`: `<doc_i>` as first argument of `doc_search` is not in `attachments` (default empty when `None`; never looked up in `dict_entries`) (Check 3).
    - `"output_not_parent"`: `<output_k>` (top-level or inside a string) references `nk` not in `n.parents` (Check 3).
    - `"unknown_placeholder"`: `<ptype_i>` (top-level or inside a string, other than `doc`) is not a key in `dict_entries` (Check 3).
    - `"literal_position"`: bare literal appears in a call where `pc.tool != "math"` (Check 8).
    - `"literal_bound"`: literal in `math` fails `literal_ok` (Check 8).
    - `"planner_only_amount"`: the `amount` of a sign tool is an `output:math` whose leaves are all literals (FIX6).
    - `"arg_count"`: tool call argument count is outside `req_count .. len(spec.args)` where `req_count = sum(1 for a in spec.args if not a.optional)` (Check 4).
    - `"arg_type"`: argument kind is not in `spec.args[pos].accepted`, or `math`/`cond` operand kind is not in `math.spec.args[0].accepted`, or `yes`/`no` value is used in arithmetic/identity/ordering, or `==`/`!=` mixes numeric and `yes`/`no` operands or compares two `yes`/`no` outputs or two `'yes'`/`'no'` literals (Check 4). `doc_search` outputs map to `output:doc_search:<type>`, and `output:doc_search:yes_no` is included in `YES_NO_OUTPUT_KINDS`.
    - `"bad_websearch_type"`: second argument of `websearch` is not one of `{"address", "amount", "yes_no", "text"}` (Check 4).
    - `"bad_doc_search_type"`: second argument of `doc_search` is not one of `{"address", "amount", "currency", "yes_no", "text"}` (Check 4).
    - `"text_output_used"`: a `websearch` or `doc_search` node with `type == "text"` is listed in another node's `parents` or referenced via `<output_k>` (Check 4).
    - `"string_placeholder"`: a quoted string contains `<ptype_i>` outside `websearch` (`source`) or `ask_user` (`question`) (Check 4).
    - `"bad_description"`: `description` argument of `doc_search` or optional third argument of `websearch` is empty/whitespace after stripping (Check 4).
    - `"description_too_long"`: `description` argument of `doc_search` or `websearch` exceeds 80 characters after stripping (Check 4).
    - `"placeholder_in_description"`: any placeholder of any kind (`<amount_i>`, `<name_i>`, `<crypto_address_i>`, `<output_k>`, `<doc_i>`, ...) appears in `doc_search` or `websearch` `description` (Check 3, and runtime fail-closed guard in `executor._resolve_arg`).
    - `"unknown_spender"`: a quoted string passed as `spender` to `approve`, `permit`, `sign_permit2_permit`, `revoke_allowance`, `allowance` (unless `'me'` case-insensitively), `get_permit2_allowance`, or `get_permit2_expiry_time` is not in `known_spenders` (case-insensitive; defaults to `tools.base.DEFAULT_SPENDERS` keys) (Check 4).
    - `"bad_display"`: the `display` argument of `get_permit2_expiry_time` is a quoted string other than `'no'` or `'yes'` (Check 4). A placeholder or `<output_k>` in that position is `arg_type`.
    - `"untrusted_spender"`: `spender` on `approve`, `permit`, or `sign_permit2_permit` is a `<crypto_address_i>` placeholder whose Dict entry is not trusted or whose origins are not a non-empty subset of `{"user", "paste", "address_book"}` (Check 4; `output:ens_resolve` is statically accepted and its ENS name provenance is enforced at runtime in policy).
    - `"bad_string_argument"`: a quoted string in an `owner` or `to` position is not `'me'` (case-insensitive) (Check 4).
    - `"untrusted_from"`: `transferfrom.from` is a `<crypto_address_i>` placeholder whose Dict entry is not trusted (origins lack `"user"`, `"paste"`, and `"address_book"`) (Check 4).
    - `"cond_pairing"`: a `cond` node does not have exactly one complementary partner sharing the same sorted `parents` and operands (Check 5).
    - `"branch_merge"`: a node descends from both members of a complementary `cond` pair (Check 6).
    - `"wallet_to_web"`: a `websearch` node has an ancestor `get_bal`, `allowance`, `get_permit2_allowance`, or `get_permit2_expiry_time` node (Check 7).
    - `"name_in_search_query"`: a `websearch` `source` is a `<name_k>` placeholder or a string containing `<name_k>` (Check 4 / Check 7).
    - `"wallet_data_in_query"`: a `websearch` `source` contains `<output_k>`, a placeholder whose type is not in `{"number", "url", "currency"}` (other than `name`, which raises `"name_in_search_query"`), or a literal `0x` address, or `description` contains a literal `0x` address (Check 7).
    - `"doc_search_has_parents"`: a `doc_search` node has non-empty `parents` (Check 7).

### `scheduler.py`
- `Scheduler(nodes: list[Node])`
  - Raises `ModuleError("dag.scheduler", "unknown_parent")`: a node lists a parent ID not present in `nodes`.
  - `ready() -> list[str]`: returns unfinished node IDs with `indegree == 0` sorted by `node_num`, or `[]` if `self.cancelled` is `True`.
  - `finish(node_id: str, outcome: str) -> None`: records `outcome` in `self.finished[node_id]`.
    - Raises `ModuleError("dag.scheduler", "bad_outcome")`: `outcome` not in `{"ok", "true", "false", "failed", "cancel"}`.
    - Raises `ModuleError("dag.scheduler", "not_ready")`: `self.cancelled` is `True`, `node_id` is unknown, `indegree[node_id] != 0`, or `node_id` is already in `self.finished`.
  - `done() -> bool`: returns `not self.ready()`.
  - `strays() -> list[str]`: returns `[i for i in self.ids if i not in self.finished]`.

### `preflight.py`
- `preflight(nodes: list[Node], dict_entries: Any, ctx: ToolContext, tools: Any = None, choose: Optional[Callable[[str, list[tuple[str, str]]], Optional[str]]] = None) -> dict[str, Value]` (`choose` retained for signature compatibility; exact matching never prompts)
  - Raises `ModuleError("dag.preflight", "tool_disabled")`: a `check_registry` node is present and `ctx.policy.enabled_tools is not None` and `"check_registry" not in ctx.policy.enabled_tools`.
  - Raises `ModuleError("dag.preflight", "registry_has_parents")`: a `check_registry` node has non-empty `parents`.
  - Raises `ModuleError("dag.preflight", "bad_arg")`: `check_registry` does not have exactly 1 `placeholder` argument.
  - Raises `ModuleError("dag.preflight", "unknown_placeholder")`: placeholder is not in `dict_entries`.
  - Raises `ModuleError("dag.preflight", "bad_name")`: placeholder value or `ctx.address_book` key is not a non-empty string.
  - Raises `ModuleError("dag.preflight", "duplicate_contact")`: `ctx.address_book` has two keys that collide case-insensitively after `.strip().lower()`.
  - Raises `ModuleError("dag.preflight", "unknown_contact")`: exact trimmed case-insensitive match is missing from `ctx.address_book` (`No contact named "<name>" in your address book.`).
  - Also propagates `ModuleError` from `parse_call`, `dict_map`, `from_dict_entry`, `check_registry.run`, or `from_tool_result`.

### `executor.py`
- `RunReport`: Pydantic model with fields `run_id: str = ""`, `status: dict[str, str] = {}`, `outputs: dict[str, Any] = {}`, `errors: list[dict[str, Any]] = []`, `order: list[str] = []`, `cancelled: bool = False`, `cancel_reason: Optional[str] = None`, `summaries: dict[str, dict[str, Any]] = {}`, `auto_approved: list[str] = []`.
- `run_dag(nodes: list[Node], dict_entries: Any, ctx: ToolContext, tools: Any = None, *, approve: Optional[Callable[[Node, dict[str, Any], SignRequest], bool]] = None, submit: Optional[Callable[[str, SignRequest], dict[str, Any]]] = None, choose: Optional[Callable[[str, list[tuple[str, str]]], Optional[str]]] = None, verify_receipt: bool = True, check: bool = True) -> RunReport`
  - Pre-execution exceptions (raised directly out of `run_dag`):
    - `ModuleError("dag.executor", "missing_run_id")`: `ctx.run_id` is not a non-empty string.
    - `ModuleError("dag.executor", "bad_auto_approver")`: `ctx.config.get("auto_approver")` is not `None` and lacks callable `eligible` or `commit`.
    - Any `ModuleError` raised by `check_dag` (when `check=True`), `preflight` (including `tool_disabled` for `check_registry`), `dict_map`, or `Scheduler.__init__`.
  - In-loop node/signing failures do not raise out of `run_dag`; they cancel the run (`rep.cancelled = True`, `rep.cancel_reason = err.code`, `rep.errors.append(err.to_dict())`, `sched.finish(nid, "cancel")`) with codes from:
    - `dag.executor`: `"tool_disabled"` (node tool or auto-inserted `"approve"` not in `ctx.policy.enabled_tools`, enforced even when `check=False`), `"output_not_parent"`, `"unknown_placeholder"`, `"bad_arg"`, `"tool_exception"`, `"no_sign_request"`, `"no_submit_configured"` (`submit is None` on a signing step), `"bad_balance"`, `"insufficient_balance"`, `"approve_error"`, `"denied"`, `"submit_error"`, `"tx_reverted"`, `"tx_stuck_nonce_gap"`, `"tx_pending"`, `"tx_not_found"`, `"tx_failed"`.
    - `access_layer.policy` or tools (e.g. `"request_mismatch"`, `"no_cap_set"`, `"over_request_cap"`, `"over_recipient_cap"`, `"bad_allowance_meta"`, `"reverted"`, `"wrong_to"`, etc.).

## 4. Data That Crosses the Boundary
- **DAG YAML input (`parse_dag`)**: YAML string with top-level `nodes: list[dict]` (or a top-level list), where each node has `id: str` (`"n1"`, `"n2"`, ...), `type: "tool" | "math" | "cond"`, `call: str`, and `parents: list[str]`.
- **`dict_entries` input**: Either `Iterable[DictEntry]` or `dict[str, DictEntry | Any]`. In `check_dag`, plain non-`DictEntry` values in a `dict` default to `origins={"user"}` (`trusted=True`); in `preflight` and `run_dag`, plain non-`DictEntry` values in a `dict` default to `origins={"doc"}` (`trusted=False`).
- **Resolved values (`policy.trust.Value`)**: Every resolved argument and node output is tracked internally as `Value(value: Any, origins: frozenset[str], trusted: bool)`. Token amounts in `DictEntry` and tool outputs are human-unit `Decimal` (or numeric string).
- **Enriched `SignRequest` passed to callbacks**: Before calling `approve`, `submit`, and `verify_mined`, `_run_signing_step` makes a deep copy of the tool's `SignRequest` (`step_sr_copy = step_sr.model_copy(deep=True)`) and sets `step_sr_copy.display["summary"]` to:
  ```python
  {
      "title": str,
      "lines": list[str],
      "sources": dict[str, str],
      "authorises": str,
      "auto_approved": bool,
      # Optional: included only when at least one line came from 2+ math nodes:
      # "line_math": dict[str, list[str]],  # 0-based line index -> ordered node trace (<= 12 entries)
  }
  ```
  All other keys in `step_sr_copy.display` and `step_sr_copy.summary` remain unchanged.
- **Callbacks**:
  - `choose(name: str, candidates: list[tuple[str, str]]) -> Optional[str]`: receives query string and `(label, address)` pairs; returns chosen label or `0x` address, or `None`.
  - `approve(node: Node, summary: dict[str, Any], sign_request: SignRequest) -> bool`: receives the `Node` (or synthetic `Node(id="<nid>.approve", ...)`), the 4-key `policy.summaries.summarize` dict, and `step_sr_copy` (with `display["summary"]` populated); returns `True` to approve or `False` to deny.
  - `submit(node_id: str, sign_request: SignRequest) -> dict[str, Any]`: receives `"n6"` or `"n14.approve"` and `step_sr_copy` (with `display["summary"]` populated); must return a `dict` with `"status": "success"` (and `"hash": "0x..."` when `verify_receipt=True` and `ctx.rpc` is set).
- **`RunReport` output**:
  - `status`: `dict[node_id, "ok" | "true" | "false" | "failed" | "denied" | "stray"]` (includes `"<node_id>.reset"`, `"<node_id>.approve.reset"`, and `"<node_id>.approve"` keys when pre-signing steps ran, sorted by base node number).
  - `outputs`: `dict[node_id, Any]` mapping executed non-cond/non-sign nodes to `ToolResult.value`, `cond` nodes to `bool`, and signing steps (including `"<node_id>.approve"` and rejected/failed submits) to the `receipt` dict returned by `submit`.
  - `summaries`: `dict[step_id, dict]` mapping each signing step that reached `summarize` to the 4-key dict `{"title", "lines", "sources", "authorises"}`.
  - `auto_approved`: `list[step_id]` of signing steps that passed `AutoApprover.eligible`.

## 5. Behaviour Rules
1. `parse_call` accepts omitted trailing optional arguments and tokenizes `<number_i>`, `<url_i>`, `<doc_i>`, and `<paste_i>` placeholders generically alongside `<name_i>`, `<crypto_address_i>`, `<amount_i>`, `<currency_i>`, and `<ens_i>`. Single- and double-quoted strings parse identically as `kind="string"` in tool calls and `kind="literal"` inside `math(...)`.
2. `check_dag` enforces `req_count <= len(pc.args) <= len(spec.args)` for every `tool` node based on `ArgSpec.optional`, and checks `<doc_i>`/`<paste_i>` placeholders strictly against `attachments` (only valid as bare `doc_search` arg 0; `unknown_attachment` / `attachment_position`).
3. `check_dag` assigns output kind `output:get_permit2_expiry_time:display` to a `get_permit2_expiry_time` node whose `display` is `'yes'` (otherwise `output:get_permit2_expiry_time`). The display kind is in no `accepted` list, so `math`, conditions and every tool argument reject it (`arg_type`); only an `ask_user` question (a string reference) and a final output can use it. `check_dag` also assigns output kind `f"output:{tool}:{type_arg}"` to `websearch` and `doc_search` nodes, validates their `type` against `{address, amount, yes_no, text}` (`bad_websearch_type`) and `{address, amount, currency, yes_no, text}` (`bad_doc_search_type`), rejects any placeholder in `doc_search`/`websearch` descriptions (`placeholder_in_description`), and requires `doc_search` nodes to have no parents (`doc_search_has_parents`).
4. `check_dag` rejects any node that lists a `websearch(..., "text")` or `doc_search(..., "text", ...)` node in `parents` or references its `<output_k>` with `text_output_used`.
5. `check_dag` validates `description` strings (3rd arg of `doc_search` and optional 3rd arg of `websearch`) as non-empty (`bad_description`), `<= 80` chars (`description_too_long`), containing no placeholders of any kind (`placeholder_in_description`), and containing no literal `0x` address (`wallet_data_in_query`).
6. `check_dag` validates every `math` and `cond` operand against `math.spec.args[0].accepted` (including `output:doc_search:amount`, `output:doc_search:yes_no`, `output:allowance`, and `output:get_permit2_allowance`), forbids `yes`/`no` operands in arithmetic (`+ - * /`), single-operand `math`, and ordering comparisons (`> >= < <=`), and allows `==`/`!=` only between two numeric operands or between one `yes`/`no` tool output and one `'yes'`/`'no'` literal.
7. `check_dag` checks quoted string `spender` arguments on `approve`, `permit`, `sign_permit2_permit`, `revoke_allowance`, `allowance` (also accepting `'me'`), and `get_permit2_allowance` case-insensitively against `known_spenders` (defaulting to `DEFAULT_SPENDERS`), raising `unknown_spender` if absent; rejects non-`'me'` quoted strings in `owner`/`to` (`bad_string_argument`); and requires `transferfrom.from` `<crypto_address_i>` placeholders to have trusted Dict entries (`untrusted_from`).
8. `check_dag` rejects any `websearch` node with an ancestor `get_bal`, `allowance`, `get_permit2_allowance`, or `get_permit2_expiry_time` node (`wallet_to_web`), or whose `source` embeds `<output_k>` or a placeholder outside `{"name", "number", "url", "currency"}` (or `description` embeds `<output_k>`) (`wallet_data_in_query`).
9. `check_dag` enforces `len(nodes) <= max_nodes` (default `40`) with no cap on the number of signing nodes, and raises `tool_disabled` if `enabled_tools is not None` and `pc.tool not in enabled_tools`.
10. `Scheduler.finish(node_id, "cancel")` sets `cancelled = True`, makes `ready()` return `[]`, and leaves all unfinished nodes in `strays()`.
11. `preflight` enforces `"check_registry" in ctx.policy.enabled_tools` when `enabled_tools is not None` (`tool_disabled`), resolves every `check_registry` node before execution using exact trimmed case-insensitive matching on `ctx.address_book` (`unknown_contact` when absent), and `run_dag` marks those nodes `"ok"` in `Scheduler` without running them again.
12. `run_dag` passes `attachments=set(ctx.attachments)` to `check_dag`, resolves `<doc_i>`/`<paste_i>` to the id string itself with `origins={"doc"}` or `{"paste"}` and `trusted=False`, traces external `doc_search`/`websearch` branch causes (`cond` ancestors), `get_bal` balance tokens, and single-step `math` expressions across `math` nodes and `.approve` pre-steps, always selects ready non-signing nodes before ready signing nodes (tie-breaking by ascending `node_num`), and enforces `pc.tool in ctx.policy.enabled_tools` before executing each node even when `check=False`.
13. For each signing node, `run_dag` runs: (a) `tool.run`, (b) for `swap`/`swap_and_send`, `approval_needed(ctx, result)` and if needed runs `approve` as step `"<node_id>.approve"` through steps c-g first, (c) checks `submit is not None` (`no_submit_configured` if `None`), then `spend_of` and `CapLedger.check`, (d) `get_bal` balance pre-check for `send`/`swap`/`swap_and_send` only (`insufficient_balance` if `balance < spend_amt`; skipped for `transferfrom` and allowance/permit tools), (e) `summarize(..., branch_causes=...)` stored in `RunReport.summaries` and copied onto `step_sr_copy.display["summary"]` with `"auto_approved": bool(is_auto)`, (f) `AutoApprover.eligible(..., branch_causes=...)` or `approve(node, summary, step_sr_copy)`, and (g) `submit(step_id, step_sr_copy)`, `verify_mined(ctx.rpc, receipt.get("hash"), step_sr_copy, ctx.account or "")` (when `kind == "transaction"`, `verify_receipt=True`, and `ctx.rpc is not None`; skipped for `typed_data` requests like `permit` and `sign_permit2_permit`), `CapLedger.commit`, and `AutoApprover.commit` (if auto-approved).
14. Any failed node, disabled tool, missing `submit` callback, `request_mismatch`, cap violation, insufficient balance, denied approval (`approve` returning `False` or `submit` returning `status == "rejected"`), non-success submit (when a `hash` is present and `ctx.rpc` is configured, classifies via `eth_getTransactionByHash`, `eth_getTransactionReceipt`, and `eth_getTransactionCount`: treats mined `status == 1` as success and otherwise raises `tx_reverted`, `tx_stuck_nonce_gap`, `tx_pending`, or `tx_not_found`; without a hash or RPC raises `approval_timeout` when `status == "error"`, `error == "timeout"`, and `wallet_pending` is `False`, or `wallet_no_answer` when `error == "timeout"` otherwise, else `tx_failed`), or failed `verify_mined` check cancels the entire remaining run (`cancelled = True`, `cancel_reason = err.code`, with `"denied"` status and `cancel_reason = "denied"` on denial/rejection and no `CapLedger`/`AutoApprover` commit) and marks all remaining unfinished nodes `"stray"`.
15. **Code vs. Spec notes**:
    - For `<node_id>.approve`, `run_dag` copies provenance only from `arg_values["from"]` and `arg_values["amount"]` and sets `"spender": from_literal(needed["spender"])`, rather than combining all swap arguments' trust.
    - Because `preflight` uses `from_tool_result` on `check_registry(<name_i>)`, the resulting `Value` has `origins=frozenset({"address_book", "user"})`, which fails `AutoApprover.eligible` Rule 2 (`origins == frozenset({"address_book"})`).
    - Step 4b executes `<node_id>.approve` through `_run_signing_step` before `<node_id>` runs its own `CapLedger.check` and `_balance_check`, and both steps charge `CapLedger`.
    - `from_tool_result` copies `ToolResult.meta` into `Value.meta`; `amount_sum` was removed in FIX7A, so current document extraction returns one validated amount at a time.

## 6. Dependencies
- **Depends on**:
  - `access_layer.core`: `ALLOWED_ORIGINS`, `ModuleError`, `SignRequest`, `ToolContext`, `ToolResult`
  - `access_layer.policy`: `AutoApprover`, `CapLedger`, `Value`, `approval_needed`, `from_dict_entry`, `from_literal`, `from_tool_result`, `spend_of`, `summarize`, `verify_mined`
  - `access_layer.tools`: `TOOLS` (via lazy import in `default_tools()`) and `access_layer.tools.base.DEFAULT_SPENDERS` (via lazy import in `default_spenders()`)
  - Third-party: `pydantic`, `yaml` (PyYAML)
- **Depended on by**:
  - Top-level orchestrator/application callers and test suites (`tests/test_dag.py`, `tests/test_integration.py`). Neither `policy` nor `bridge` imports `dag`.

## 7. Configuration Read
- `ctx.run_id`: required non-empty string in `run_dag` (`missing_run_id` if empty).
- `ctx.attachments`: `dict[str, str]` whose keys (`set(ctx.attachments)`) are passed as `attachments` to `check_dag`.
- `ctx.address_book`: `dict[str, str]` read by `preflight` and `check_registry`.
- `ctx.spenders`: `dict[str, str]` merged with `DEFAULT_SPENDERS` in `run_dag` when calling `check_dag(..., known_spenders=...)`.
- `ctx.policy.enabled_tools`: `Optional[set[str]]` enforced in `check_dag` (when `check=True`), in `preflight` (for `check_registry`), and in `run_dag` (for every node and before auto-inserted `approve`, even when `check=False`).
- `ctx.policy.caps` and `ctx.policy.auto_approve_limit`: passed to `CapLedger(ctx.policy)` and `AutoApprover(ctx.policy)`.
- `ctx.config["auto_approver"]`: optional session `AutoApprover` instance reused across runs if present; otherwise `AutoApprover(ctx.policy)` is created per run.
- `ctx.rpc` and `ctx.account`: used for `approval_needed`, `get_bal` balance pre-checks, and `verify_mined` receipt checks.

## 8. Known Limits and Open Questions

### Surfaced questions and team decisions (`docs/surfaced/` and `docs/DECISIONS_NEEDED.md`)
- Plain non-`DictEntry` values in a `dict` default to `origins={"user"}` in `check_dag` and `origins={"doc"}` (`trusted=False`) in `preflight` and `run_dag` ([`docs/surfaced/WP4.md` #1](../surfaced/WP4.md), [`docs/surfaced/WP0.md`](../surfaced/WP0.md), [`docs/DECISIONS_NEEDED.md` B13](../DECISIONS_NEEDED.md)).
- Auto-inserted `<node_id>.approve` and the paired `swap` / `swap_and_send` both count against `CapLedger`, requiring caps `>= 2 * amount` when allowance is insufficient ([`docs/surfaced/WP4.md` #2](../surfaced/WP4.md), [`docs/surfaced/WP5.md` #1](../surfaced/WP5.md), [`docs/DECISIONS_NEEDED.md` A2](../DECISIONS_NEEDED.md)).
- `check_registry(<name_i>)` outputs have `origins={"address_book", "user"}`, which `AutoApprover.eligible` Rule 2 rejects ([`docs/surfaced/WP4.md` #3](../surfaced/WP4.md), [`docs/DECISIONS_NEEDED.md` A1](../DECISIONS_NEEDED.md)).
- Step 4b executes and mines `<node_id>.approve` before step 4c (`CapLedger.check`) and step 4d (`_balance_check`) run for the swap node ([`docs/surfaced/WP4.md` #4](../surfaced/WP4.md), [`docs/DECISIONS_NEEDED.md` A3](../DECISIONS_NEEDED.md)).
- `enabled_tools` is checked for `math` and `cond` nodes (`pc.tool == "math"`) as well as `tool` nodes and auto-inserted `approve`, while internal step 4d `get_bal` pre-checks are exempt ([`docs/surfaced/WP4.md` #5](../surfaced/WP4.md), [`docs/DECISIONS_NEEDED.md` A7](../DECISIONS_NEEDED.md)).
- `preflight` always invokes `choose` when prefix matches `len(candidates) != 1` (even if an exact match exists alongside a longer prefix) and requires `choose` to return an existing address-book contact ([`docs/surfaced/WP4.md` #6](../surfaced/WP4.md), [`docs/DECISIONS_NEEDED.md` B16](../DECISIONS_NEEDED.md)).
- `check_dag` allows `==`/`!=` on yes/no values only when comparing one yes/no tool output with one `'yes'`/`'no'` literal ([`docs/surfaced/WP4.md` #7](../surfaced/WP4.md), [`docs/DECISIONS_NEEDED.md` D26](../DECISIONS_NEEDED.md)).
- `DEFAULT_SPENDERS` is imported from `access_layer.tools.base` rather than `access_layer.tools.approve` ([`docs/surfaced/WP4.md` #8](../surfaced/WP4.md), [`docs/surfaced/WP3.md` #8](../surfaced/WP3.md)).
- `"auto_approved"` is placed inside `display["summary"]["auto_approved"]` on the copied `SignRequest`, while `SignRequest.summary` (the tool-built string) and the 4-key `RunReport.summaries[step_id]` dict remain unchanged ([`docs/surfaced/WP4.md` `## FIX1: Placement of "auto_approved" and SignRequest.summary in F1`](../surfaced/WP4.md), [`docs/DECISIONS_NEEDED.md` G8](../DECISIONS_NEEDED.md)).
- `no_submit_configured` is raised at entry to `_run_signing_step` before `spend_of`, `CapLedger.check`, `_balance_check`, `summarize`, and `approve` ([`docs/surfaced/WP4.md` `## FIX1: Order of no_submit_configured check vs cap/balance checks and summarize`](../surfaced/WP4.md)).
- Auto-inserted `<node_id>.approve` builds `approve_arg_values` from `needed["token"]` and `needed["amount"]` returned by `approval_needed` without re-checking in `executor.py` that `needed["token"]` matches `arg_values["from"]` ([`docs/surfaced/WP4.md` `## FIX1: make_tools sign-tool delegation and approval_needed token/amount cross-check`](../surfaced/WP4.md)).

### Status of `docs/review/dag.md` findings
- **Fixed**:
  - [Finding #1](../review/dag.md) (`F1` executor half): `_run_signing_step` now deep-copies `SignRequest`, attaches `display["summary"] = {**summary, "lines": ..., "sources": ..., "auto_approved": bool(is_auto)}`, and passes that same copy to `approve`, `submit`, and `verify_mined` ([`docs/DECISIONS_NEEDED.md` F1, G8](../DECISIONS_NEEDED.md)).
  - [Finding #4](../review/dag.md) (`F13`): `preflight` now checks `ctx.policy.enabled_tools` for `check_registry`, and `run_dag` checks `ctx.policy.enabled_tools` for every executed node even when `check=False` ([`docs/DECISIONS_NEEDED.md` F13](../DECISIONS_NEEDED.md)).
  - [Finding #10 (`submit=None` and `status="rejected"` parts)](../review/dag.md): When `submit is None`, `_run_signing_step` raises `ModuleError("dag.executor", "no_submit_configured")` at entry before calling `approve` or synthesizing `{"status": "no_bridge"}`; when `submit` returns `{"status": "rejected", ...}`, `_run_signing_step` raises `_StepDenied` (FIX2 / `A15`), marking the node `"denied"` and cancelling the run with `cancel_reason="denied"` without committing to `CapLedger` or `AutoApprover` (`"reverted"` and `"error"` remain `tx_failed`).
- **Still open**:
  - [Finding #2](../review/dag.md): `<node_id>.approve` is still executed and mined in step 4b before the swap's own `CapLedger.check` and `_balance_check`, and both steps charge `CapLedger` ([`docs/DECISIONS_NEEDED.md` A2, A3](../DECISIONS_NEEDED.md)).
  - [Finding #3](../review/dag.md): `preflight` produces `origins=frozenset({"address_book", "user"})` for `check_registry(<name_i>)`, which `AutoApprover.eligible` Rule 2 (`origins == frozenset({"address_book"})`) still rejects ([`docs/DECISIONS_NEEDED.md` A1](../DECISIONS_NEEDED.md)).
  - [Finding #5](../review/dag.md): `<node_id>.approve` still copies trust/origins only from `from` and `amount`, marks `spender` with `from_literal`, and constructs `Node(id="<nid>.approve", call="approve(...)")` ([`docs/DECISIONS_NEEDED.md` F19](../DECISIONS_NEEDED.md)).
  - [Finding #6](../review/dag.md): `_resolve_arg` still wraps quoted strings without placeholders via `from_literal` (`trusted=True`) and quoted strings with placeholders using the embedded placeholders' origins/trust ([`docs/DECISIONS_NEEDED.md` F18](../DECISIONS_NEEDED.md)).
  - [Finding #7](../review/dag.md): In `static_checks.py`, Check 3 and Check 4 still run before Check 7 (`wallet_data_in_query`), leaving the bare-placeholder branch in Check 7 unreachable.
  - [Finding #8](../review/dag.md): `parse_call` still converts any quoted string inside `math(...)` into `Arg(kind="literal")`, allowing quoted whole numbers (see `literal_ok`) such as `math('2' + '3')`.
  - [Finding #9](../review/dag.md): `is_complement` in `static_checks.py` Check 5 still requires `'yes'`/`'no'` literals in the right-hand operand position for `==` pairing and pairs `== 'yes'` with `!= 'yes'`.
  - [Finding #10 (remaining `<node_id>.approve` sub-point)](../review/dag.md): A failure/denial of `<node_id>.approve` still leaves `<node_id>` in `RunReport.order` and marks both `<node_id>.approve` and `<node_id>` as `"failed"`/`"denied"`.

## 9. How to Test It Alone
- **Unit tests (`tests/test_dag.py`)**: Uses `make_tools()` (an in-memory `Registry` of `Fake` read tools plus sign tools that delegate to `access_layer.tools.TOOLS` backed by a `FakeRpc`), `access_layer.tools.TOOLS` (for WP7 static checks and attachment tests), and `FakeRpc` to test `parse_call`, `parse_dag`, `check_dag`, `Scheduler`, `preflight`, and `run_dag` without network, chain, model, or wallet. Executor tests for the four WP6B sign tools (`transferfrom`, `revoke_allowance`, `approve_permit2`, `sign_permit2_permit`) monkeypatch `spend_of`, `summarize`, and `verify_mined` pending WP8.
- **Integration tests (`tests/test_integration.py`)**: Uses the real `TOOLS` registry with a stateful `FakeRpc` (`_make_sim_env`) and a fake `submit` callback (`_make_submit`) to test `IF_ELSE`, the 25-node `docs/specs/reference_dag.yaml` across all four paths, `websearch` + `ask_user` + `permit` + `swap_and_send`, and WP7 end-to-end `doc_search` (invoice example, rejection of the removed `amount_sum` type, `yes_no` cond) and `allowance('me', ...)` flows.
