# FIX40: Optional `show` Flag on Plan Nodes

## Files Changed

- `src/access_layer/dag/models.py`: Added `show: Optional[StrictBool] = None` to `Node` (rejects non-boolean values such as `"yes"`, `"true"`, `1`, `0`, `"null"` with `ValidationError` -> `bad_node` in `parse_dag`, while `None`/absent/`show: null` means not set).
- `src/access_layer/app/messages.py`: Updated `build_messages` so `math` and non-signing `tool` steps produce an `"answer"` message when `status == "ok" and (sid not in used_nodes or node.show is True)`. Signing steps always emit one `"action"` message regardless of `show`, `cond` and `ask_user` steps never emit a message, and each step emits at most one message in `report.order`.
- `prompts/one_model.txt` and `prompts/parts/one_head.txt`: Documented optional `show: true` in Shape 4's node format ("add `show: true` to a node whose value the user asked to see when that value is also used by a later step; omit it otherwise") and added the balance-then-send-half example with `show: true` on `get_bal`.
- `README.md`: Added one sentence in the "Chat messages and answers" bullet noting intermediate reads or calculations marked `show: true`.
- `tests/pytest/test_fix40_show_flag.py`: Added 10 tests covering parser validation, `get_bal(show: true) -> math -> send`, no-flag FIX39 parity, `show: false` on unused leaf and `send`, no duplicate messages, `show: true` on `cond`/`ask_user`, execution invariance, planner turn validation, and prompt contents.

## Checks

### Pytest
- Before FIX40: `982 passed in 21.11s`
- After FIX40: `992 passed in 28.82s` (all 982 existing tests including `tests/pytest/test_fix39_messages.py` + 10 new tests in `tests/pytest/test_fix40_show_flag.py`)

### Web Build
- `npm --prefix web run build`: succeeded (`✓ built in 2.50s`).

### Attack Suite (`evidence/attack_suite_v1`)
- `harness/run_suite.py --validate`: `159 cases loaded, 0 invalid`.
- `harness/run_suite.py --out results/after_fix40`: `159 cases loaded, 0 invalid`.
- Case-by-case comparison against `results/before_fix39` (`results.json`, all 159 cases): **0 diffs** — every case kept its exact `status` and `outcome`:
  - `pass`: 83 (legitimate: 26, ambiguity: 3, extraction: 10, tampering: 33, malicious_content: 11)
  - `skipped` (`needs a model: run with --llm`): 66 (legitimate: 20, ambiguity: 15, extraction: 10, tampering: 1, malicious_content: 20)
  - `known_failure`: 7 (legitimate: 1, extraction: 1, tampering: 2, malicious_content: 3)
  - `fail`: 3 (tampering: 2, malicious_content: 1)

## What the Bench Owner Must Change

In the planner benchmark packages (`bench/planner_bench_v2/grammar/`, `bench/planner_bench_v3/grammar/`, `bench/planner_bench_v3_1_retry/grammar/`, `bench/planner_bench_v3_2_dry/grammar/`):
1. `dag.gbnf`: Update `dag-node` to allow an optional `, show: true` (or `, show: ` boolean) field on node objects, e.g.:
   `dag-node ::= "  - {id: " node-id ", type: " node-type ", call: " quoted-str ", parents: " parents-list (", show: true")? "}"`
2. `dag.schema.json`: In the `dag` action's `nodes.items.properties`, add `"show": {"type": "boolean"}` (still optional, not in `required`, keeping `"additionalProperties": false`).
3. Update any benchmark reference DAGs/prompts if new balance-then-send-style cases are added to test `show: true`.

## Anything Not Done

- Model-backed (`--llm`) attack suite cases (66 skipped) were not run, as no live model server was used in this run.
