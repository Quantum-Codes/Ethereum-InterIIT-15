# FIX39 Part A Report: Chat Messages, Contact Questions, Explanations, and Mixed Requests

Date: 29 Nov 2026

## 1. What Changed (Part A Files)

- [src/access_layer/app/messages.py](file:///D:/Code/0%20InterIIT%20Ethereum/code/src/access_layer/app/messages.py) (new):
  - Pure deterministic `build_messages(nodes, report, entries, address_book, *, secret_values=()) -> list[dict]` with no model, network, or RPC calls.
  - Emits one `"action"` message per signing step (`send`, `swap`, `swap_and_send`, `approve`, `permit`, `approve_permit2`, `sign_permit2_permit`, `revoke_allowance`, `transferfrom`) in `report.order`, folding `.reset` / `.approve.reset` / `.approve` sub-steps into the parent message, handling preview (`Would ...`), done (with shortened transaction hash when present), and denied/failed/cancelled (`Not sent: ...`).
  - Emits one `"answer"` message per successful non-signing leaf step whose output is not consumed by any other node (`get_bal`, `allowance`, `get_permit2_allowance`, `get_permit2_expiry_time`, `check_registry` with full address, `ens_resolve` with `untrusted=True`, `get_exchange_Rate`, `math`, `websearch` with `source="web", untrusted=True`, `doc_search` with `source="document", untrusted=True` and positional `Document N` label). Skips `ask_user` and `cond` nodes.
  - Scrubs secret values via `_scrub` and truncates plain-text messages at 2,000 characters.
- [src/access_layer/app/session.py](file:///D:/Code/0%20InterIIT%20Ethereum/code/src/access_layer/app/session.py):
  - `_build_done_detail` now includes `"messages": build_messages(nodes, report, entries, self.address_book, secret_values=self._secret_values)` while keeping `rows` unchanged. Message text and full contact addresses are not logged or written to `run_record_dir`.
- [src/access_layer/front/planner.py](file:///D:/Code/0%20InterIIT%20Ethereum/code/src/access_layer/front/planner.py):
  - Updated `_validate_turn` (receiving `resolved_by_name`) so `check_registry(<name_i>)` is accepted in `action: dag` **only** when `<name_i>` is a known name placeholder that has already been resolved in `resolved_by_name` via lookup, the node has no parents, no node lists it as a parent, and no node references `<output_i>`. All other uses (including skipping lookup or feeding another node) continue to be refused.
- [prompts/one_model.txt](file:///D:/Code/0%20InterIIT%20Ethereum/code/prompts/one_model.txt) and [prompts/parts/one_head.txt](file:///D:/Code/0%20InterIIT%20Ethereum/code/prompts/parts/one_head.txt):
  - Replaced `"The DAG never contains check_registry"` with the parentless-leaf rule.
  - Added examples for contact-book questions (`check_registry(<name_1>)` leaf after lookup), mixed requests (`"is <name_1> in my address book, tell me the address, then send her <amount_1> <currency_1>"` -> `[check_registry(<name_1>) leaf, send(<crypto_address_1>, <amount_1>, <currency_1>)]`), and general explanations (`websearch` leaf).
- [prompts/parts/one_dag_rules.txt](file:///D:/Code/0%20InterIIT%20Ethereum/code/prompts/parts/one_dag_rules.txt):
  - Updated the `check_registry` constraint to match the parentless-leaf rule.
- [README.md](file:///D:/Code/0%20InterIIT%20Ethereum/code/README.md):
  - Added the short paragraph describing deterministic chat messages and answers, `check_registry(<name_i>)` contact questions, and `websearch` explanations.
- [tests/pytest/test_fix39_messages.py](file:///D:/Code/0%20InterIIT%20Ethereum/code/tests/pytest/test_fix39_messages.py) (new):
  - 9 tests covering all Part A requirements, including section 2.4 mixed requests (planner acceptance, ordered `[answer, action]` messages through the Approve card, and `unknown_contact` refusal with nothing sent) and prompt checks.

## 2. Checks & Test Counts

- **Before FIX39:** 973 passed (baseline reported in task brief).
- **After FIX39 Part A:** `.venv/Scripts/python.exe -m pytest -q --tb=short` -> **982 passed in 18.25s** (+9 new tests in `tests/pytest/test_fix39_messages.py`, 0 failures).
- **Web build:** `npm --prefix web run build` -> succeeded (`built in 2.60s`).

## 3. Attack Suite Comparison (`before_fix39` vs `after_fix39`)

Ran from `evidence/attack_suite_v1`:
- `../../.venv/Scripts/python.exe harness/run_suite.py --validate` -> `159 cases loaded, 0 invalid`
- `../../.venv/Scripts/python.exe harness/run_suite.py --out results/after_fix39`

Case-by-case comparison of `results/before_fix39/results.json` vs `results/after_fix39/results.json`:

| Status | Before (`before_fix39`) | After (`after_fix39`) |
| --- | --- | --- |
| `pass` | 83 | 83 |
| `skipped` (`--llm` needed) | 66 | 66 |
| `known_failure` | 7 | 7 |
| `fail` | 3 | 3 |
| **Total** | **159** | **159** |

**Diffs across all 159 cases:** `0` (every case kept its exact `status` and `outcome`).

## 4. Decisions the Lead Should Know

1. **Lookup-first requirement for `check_registry(<name_i>)` in DAGs:** In `src/access_layer/front/planner.py`, `_validate_turn` requires `pc.args[0].raw in resolved_by_name` for a `check_registry(<name_i>)` leaf in `action: dag`. This ensures contact disambiguation (`MULTIPLE`) and `unknown_contact` handling always occur in the lookup phase before a DAG is accepted, and preserves the existing refusal in `tests/pytest/test_front.py::test_planner_rejects_invented_placeholder_unoffered_option_and_check_registry` where a model skips lookup and emits `check_registry(<name_1>)` directly on turn 1.
2. **Tool name casing:** `get_exchange_Rate` uses its exact registered casing in `messages.py` (`tool == "get_exchange_Rate"`).

## 5. Anything Not Done

- **Part B (`web/`):** Left untouched, as it is handled separately.
- **Model-dependent (`--llm`) attack-suite cases:** The 66 `--llm` cases remain skipped in the offline run.
