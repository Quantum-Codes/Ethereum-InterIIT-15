# FIX28 Report

## Test and Build Results
- **Pytest before:** `830 passed in 18.91s`
- **Pytest after:** `832 passed in 19.31s`
- **Page build (`npm --prefix web run build`) last line:** `✓ built in 3.38s`

## Files Changed
- `src/access_layer/dag/static_checks.py`
- `src/access_layer/dag/executor.py`
- `src/access_layer/tools/websearch.py`
- `README.md`
- `docs/modules/dag.md`
- `docs/modules/webfetch.md`
- `tests/pytest/test_dag.py`
- `tests/pytest/test_websearch.py`
- `tests/pytest/test_front.py`

## Tests Added (and Updated)
- `tests/pytest/test_dag.py`: `test_fix28_no_names_in_search_plan_and_runtime` (added); updated `test_check7_wallet_to_web_and_query_hygiene` and `test_fix2_static_checks_websearch_and_description_hygiene` to reflect `<name_k>` refusal in `websearch` source.
- `tests/pytest/test_websearch.py`: `test_fix28_websearch_blocks_address_book_names_whole_word` (added).
- `tests/pytest/test_front.py`: updated Case 4 in `test_planner_test_cases_1_through_8` to include the planner retry after `name_in_search_query` on `websearch("<name_2> in Wonderland", 'text')`.

## Failure Codes and Messages
1. **`dag.static_checks.name_in_search_query`**
   - Message: `websearch source must not contain a name placeholder (<name_k>); search without the name or use a URL`
2. **`tool.websearch.name_in_query`**
   - Message: `A contact name cannot be sent to a search engine. Nothing was searched.`

## What the User Sees
- Normally nothing: the planner sees `dag.static_checks.name_in_search_query` as a turn error and re-plans the search without the name (or using a URL).
- If the planner cannot fix the plan before retries are exhausted, the run ends with the planner's existing failure message (`plan_failed`).
- If a plan reaches run time with an address-book contact name or a Dict `<name_k>` value in the `websearch` query or URL query string, execution is refused before any network call with `tool.websearch` / `name_in_query` and the page displays `A contact name cannot be sent to a search engine. Nothing was searched.`

## README Row (as written)
```markdown
| **Search provider (`webfetch`)** | The `websearch` query or URL; `0x` addresses and contact names (address-book names and names the request mentions) are kept out of it; other words of the query can reach it. | `websearch` fails closed with `ModuleError` (`fetch_failed` / `no_results` / etc.); the DAG aborts safely. |
```
Also updated the duplicate wallet sentence in `README.md` (line 72) to match FIX26's wallet row.

## Not Covered (Section 1.3 Limit)
- A capitalised name that the tagger did not recognise as a name (so it is neither masked as `<name_k>` nor present in the address book) is not caught by either the plan-time `<name_k>` check or the run-time address-book/Dict-name check.
