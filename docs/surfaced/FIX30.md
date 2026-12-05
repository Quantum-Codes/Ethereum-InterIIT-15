# FIX30 Report

## Test and Build Results
- **Pytest before:** `833 passed in 15.95s`
- **Pytest after:** `835 passed in 15.35s`
- **Page build (`npm --prefix web run build`) last line:** `✓ built in 3.06s`

## Files Changed
- `src/access_layer/dag/static_checks.py`
- `src/access_layer/front/planner.py`
- `src/access_layer/dag/executor.py`
- `src/access_layer/app/session.py`
- `web/src/state.ts`
- `tests/pytest/test_dag.py`
- `tests/pytest/test_front.py`
- `tests/pytest/test_app.py`
- `docs/surfaced/FIX30.md`

## Tests Added and Changed
- **`tests/pytest/test_app.py` — `test_fix30_ask_before_name_search` (added):**
  - Verifies scripted `"Search anyway"` asks `<Name> is one of your contacts. Search the web for the word "<word>" anyway?` with `["Search anyway", "Don't search"]` and runs `websearch` with `"max supply of USDC"` (preserving the user's casing).
  - Verifies scripted `"Don't search"` and timeout (`None`) refuse with `app.search_name_declined` and `"Nothing was searched or sent: the search would have included your contact's name."`, without calling the search backend or signing anything.
  - Verifies two searches with the same name ask ONE question, and two different names ask TWO questions.
  - Verifies bare `<name_1>` source is still refused with `arg_type` and asks no question.
  - Verifies preview runs (`preview=True`) ask too and run the search on `"Search anyway"`.
- **`tests/pytest/test_dag.py` — `test_fix30_search_name_consent_per_node` (added):**
  - Verifies `search_name_consent=frozenset({"n1"})` does not allow a second unconsented `websearch` node `n2` with `<name_1>` (refused by `dag.static_checks.name_in_search_query` with `check=True`, and by `tool.websearch.name_in_query` at runtime with `check=False`).
  - Verifies bare `<name_1>` is still refused with `arg_type` even with `allow_search_name=True` or `search_name_consent=frozenset({"n1"})`.
- **`tests/pytest/test_dag.py` — `test_fix28_no_names_in_search_plan_and_runtime` (updated):**
  - Split the bare `<name_k>` assertion (`websearch(<name_1>, 'text')`) to expect `arg_type`, while keeping `name_in_search_query` for the unconsented embedded form (`websearch('price of <name_1> services', 'amount')`).
- **`tests/pytest/test_front.py` — `test_planner_test_cases_1_through_8` Case 4 (updated):**
  - Removed the obsolete planner retry turn after `websearch("<name_2> in Wonderland", 'text')` because the planner now accepts embedded `<name_k>` in `websearch` sources on the first DAG turn.

## How the Question Reaches the Page
- **Method:** `AppSession._execute_prompt` calls `self.bridge.ask_question(run_id, q_text, ["Search anyway", "Don't search"])`, which (`BridgeSession.ask_question` in `src/access_layer/bridge/adapter.py`) invokes `BridgeServer.question(text, options, run_id, timeout=self.timeout)` over the local WebSocket.
- **Payload sent to the page (`src/access_layer/bridge/server.py`):**
  ```json
  {
    "v": 1,
    "type": "question",
    "id": "<run_id>:q<seq>",
    "text": "<Name> is one of your contacts. Search the web for the word \"<word as the user typed it>\" anyway?",
    "options": ["Search anyway", "Don't search"]
  }
  ```
- **Page rendering (`web/src/components/QuestionCard.tsx`):** Because `input` is not `"text"`, `QuestionCard` renders the question text and a button for each option (`Search anyway`, `Don't search`); clicking a button sends `onAnswer(question.id, opt)`.
- **Scripted yes / no:**
  - Scripted yes returns `"Search anyway"` from `ask_question`; all `websearch` node IDs with embedded `<name_k>` are passed as `search_name_consent=frozenset({...})` to `run_dag`.
  - Scripted no returns `"Don't search"` (or `None` on timeout / non-matching answer); `AppSession` raises `ModuleError("app", "search_name_declined", ...)`.

## Refusal Code
- `app.search_name_declined` with message:
  `Nothing was searched or sent: the search would have included your contact's name.`
- `web/src/state.ts` (`formatRunError`) maps `code === "search_name_declined"` to that exact message.

## `AppSession` Address Book Scope
- `AppSession` accepts `address_book: dict[str, str]` **per construction** (`AppSession.__init__`), not per run (`BridgePrompt` has no address book field).
- In the app entrypoint, `load_settings` reads `"address_book"` (a file path) from the settings JSON, loads it via `load_address_book_file(...)`, and `AppSession.from_settings(...)` passes it to `AppSession.__init__`.

## Not Done
- None.
