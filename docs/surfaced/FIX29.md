# FIX29 Report

## Test and Build Results
- **Pytest before:** `832 passed in 15.82s`
- **Pytest after:** `833 passed in 18.29s`
- **Page build (`npm --prefix web run build`) last line:** `✓ built in 3.40s`

## Files Changed
- `src/access_layer/tools/websearch.py`
- `src/access_layer/dag/executor.py`
- `src/access_layer/app/session.py`
- `docs/modules/webfetch.md`
- `tests/pytest/test_websearch.py`
- `tests/pytest/test_dag.py`
- `docs/surfaced/FIX29.md`

## Tests Added and Changed
- **`tests/pytest/test_dag.py` — `test_fix29_search_name_runtime_rule` (added):**
  - Verifies that with contact `Max` (`address_book` + Dict `<name_1>`), `websearch("max supply of USDC", "amount")` with masked prompt `<user>what is the <name_1> supply of <currency_1></user>` passes and calls the search backend.
  - Verifies that `websearch("<name_1> news", "text")` run with `check=False` is refused by rule 1.1 (`tool.websearch.name_in_query`) via `has_name_placeholder` origin tracking, and the backend is never called.
  - Verifies that a masking miss where `"Priya"` appears literally in the masked prompt (`<user>Priya payment address</user>`) and in `websearch("Priya payment address", "address")` is refused by rule 1.2 (`tool.websearch.name_in_query`), and the backend is never called.
- **`tests/pytest/test_websearch.py` — `test_fix28_websearch_blocks_address_book_names_whole_word` (updated):**
  - Updated `ctx_book` and the whole-word `"Al"`/`"Algorand price"` control to pass `config={"_masked_prompt": ...}` so the test exercises the FIX29 masking-miss rule rather than asserting a coincidental address-book refusal without a masked prompt.
  - Added a coincidental-word check (`"max supply of USDC"` with `address_book={"max": ...}` and `_masked_prompt="<user>what is the <name_1> supply of <currency_1></user>"`) verifying it passes.
  - Note: `tests/pytest/test_dag.py::test_fix28_no_names_in_search_plan_and_runtime` was kept intact because its runtime leak tests all use `<name_1>` in the plan (which rule 1.1 continues to refuse).

## How the Masked Prompt Reaches the Check
1. In `src/access_layer/app/session.py` (`_execute_prompt`), `tagged.text` holds the `<user>...</user>` block after tagging (including any clarification rounds re-tagged into `tagged`).
2. `session.py` passes `str(getattr(tagged, "text", "") or "")` both as `masked_prompt=...` to `run_dag(...)` and as `"_masked_prompt"` in `ctx.config`.
3. In `src/access_layer/dag/executor.py` (`run_dag`), `effective_masked_prompt` is taken from the `masked_prompt` argument (falling back to `ctx.config.get("_masked_prompt")`). Before running `websearch`, the executor checks rule 1.1 (`source_val.meta.get("has_name_placeholder")` from `_resolve_arg`) and rule 1.2 (`check_no_names_in_source(raw_args["source"], [*dict_names, *(ctx.address_book or {}).keys()], masked_prompt=effective_masked_prompt)`).
4. In `src/access_layer/tools/websearch.py` (`WebSearchTool.run`), `_classify_source` also reads `ctx.config.get("_masked_prompt")` and passes it to `check_no_names_in_source`, which extracts `<user>...</user>` block text (if present) and refuses only if a candidate name appears as a whole word (case-insensitive) in both the masked prompt and the query or URL query string.
