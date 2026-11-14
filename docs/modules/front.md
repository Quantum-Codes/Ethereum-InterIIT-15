# Module: `front` (`src/access_layer/front`)

## 1. Purpose
`front` turns a user's plain-text request into a statically validated tool-call DAG without letting sensitive values (addresses, amounts, token symbols, contact names, URLs, ENS names) reach the language model. It holds three pieces:
- `tagger.py`: a deterministic, code-only **STAND-IN** for the teammate's real anonymizer (no model, no network), replacing recognized spans with numbered placeholders and wrapping the text in `<user>...</user>`.
- `llm.py`: a standard-library OpenAI-compatible chat-completions HTTP client (`POST {base_url}/chat/completions`) enforcing HTTPS for remote hosts and keeping `api_key` strictly in the `Authorization: Bearer` header.
- `planner.py`: drives the two-model prompt protocol (`prompts/two_model_1_planner.txt` and `prompts/two_model_2_dag_builder.txt`), resolves `check_registry` lookups from `address_book` in code, disambiguates multiple matches via `choose`, parses YAML safely, retries once on a bad turn or invalid DAG, and validates the final DAG through `parse_dag` and `check_dag`.

## 2. Files
| File | Holds |
|---|---|
| `front/__init__.py` | Re-exports `TaggedRequest`, `tag_request`, `LlmCall`, `make_llm`, `PlanResult`, `plan`. |
| `front/tagger.py` | Stand-in anonymizing tagger: `TaggedRequest`, `tag_request`, `MAX_REQUEST_CHARS = 4000`. |
| `front/llm.py` | Standard-library `urllib` client: `LlmCall`, `make_llm`. |
| `front/planner.py` | Two-model planner loop and DAG validation: `PlanResult`, `plan`, `MAX_PLANNER_TURNS = 6`, `PLANNER_TOOLS`. |

## 3. Public interface

### `tagger.py` (STAND-IN for the anonymizer)
- `TaggedRequest(text: str, entries: list[DictEntry] = [])`: Pydantic model holding `<user>...</user>` tagged text and `DictEntry` list with `origins={"user"}`.
- `tag_request(text: str, address_book: dict[str, str]) -> TaggedRequest`:
  - Raises `ModuleError("front.tagger", ...)`:
    - `bad_request`: `text` is not a `str`.
    - `bad_address_book`: `address_book` is not a `dict` or contains non-string/blank keys.
    - `empty_request`: `text` is empty or whitespace-only.
    - `request_too_long`: `len(text) > 4000`.
    - `angle_bracket_in_input`: `text` contains `<` or `>`.

### `llm.py`
- `LlmCall = Callable[[list[dict[str, str]]], str]`
- `make_llm(base_url: str, model: str, api_key: str | None, timeout: float = 60) -> LlmCall`:
  - Makes no network request when called; validates configuration immediately and returns a synchronous callable.
  - Raises `ModuleError("front.llm", ...)`:
    - `bad_llm_url`: malformed URL, whitespace/control chars, userinfo, query/fragment, or missing host.
    - `insecure_llm_url`: scheme is not `https`, unless scheme is `http` and host is loopback (`localhost`, `*.localhost`, `127.0.0.0/8`, `::1`).
    - `bad_config`: blank/non-string `model`, non-positive/non-finite `timeout`, or invalid `api_key`.
  - Calling the returned `LlmCall(messages)` raises `ModuleError("front.llm", ...)`:
    - `bad_messages`: `messages` is not a non-empty list of `{"role": "system"|"user"|"assistant", "content": str}`.
    - `http_error`: non-2xx HTTP status (`details={"status": int}`, no response headers).
    - `timeout`: socket/request timeout.
    - `request_failed`: `URLError`/`OSError`/`HTTPException`.
    - `bad_response`: invalid UTF-8/JSON or missing `choices[0].message.content` (`details={"status": int}`).

### `planner.py`
- `PlanResult(nodes: list[Node], entries: list[DictEntry], dag_text: str, transcript: list[dict[str, str]] = [])`
- `plan(tagged: TaggedRequest, address_book: dict[str, str], llm: LlmCall, choose: Callable[[str, list[str]], str | None]) -> PlanResult`:
  - Loads `prompts/two_model_1_planner.txt` and `prompts/two_model_2_dag_builder.txt` from disk on each call.
  - Raises `ModuleError("front.planner", ...)`:
    - `bad_input`: invalid arguments or duplicate placeholder in `tagged.entries`.
    - `missing_prompt`: prompt file unreadable.
    - `bad_address`: matched `address_book` entry fails `check_address`.
    - `no_choice`: `choose` returned `None` or raised a non-`ModuleError` exception.
    - `invalid_choice`: `choose` returned a string not matching any offered contact name.
    - `planner_error`: model returned `action: error` (`details={"error", "missing"}`).
    - `too_many_turns`: Model 1 exceeded 6 turns without `plan` or `error`.
    - `plan_failed`: a Model 1 turn or Model 2 DAG build failed twice (`details={"errors": [err1, err2]}`).

## 4. Data that crosses the boundary
- **Into `tag_request`**: raw user string and `address_book: dict[str, str]`.
- **Out of `tag_request` / into `plan`**: `TaggedRequest` containing `<user>...</user>` and `DictEntry` entries with `origins={"user"}`.
- **To/from `llm`**: `list[dict[str, str]]` (`role`, `content`) containing only system prompts, `<user>...</user>`, `<registry>...</registry>`, `<choice>...</choice>`, `<resolved>...</resolved>`, `<tasks>...</tasks>`, retry error hints, and YAML replies. No `DictEntry.value`, raw address, account, or balance is ever sent.
- **To `choose(question, options)`**: rendered question string and list of contact-name strings from `address_book` (never `<option_i>` placeholders).
- **Out of `plan`**: `PlanResult` with validated `list[Node]`, combined `entries` (tagger `{"user"}` entries plus lookup `{"address_book"}` entries), `dag_text` (builder's raw reply), and `transcript` (all messages sent and received across both models).

## 5. Behaviour rules
1. `tag_request` matches spans in priority order: `<url_i>`, `<crypto_address_i>`, `<ens_i>`, `<currency_i>`, `<name_i>`, then numbers (`<amount_i>` if separated from a `<currency_i>` span only by whitespace, else `<number_i>`).
2. Placeholders are numbered from 1 per type in left-to-right order of appearance; repeated identical values (case-insensitive for addresses, ENS, currencies, and contact names; exact for URLs and numbers) reuse the same placeholder.
3. `<name_i>` matches whole-word, case-insensitive keys from `address_book` (longest key first); capitalized words not in `address_book` remain plain text.
4. `make_llm` never makes network requests at import or construction time; `api_key` is sent only in `Authorization: Bearer` and never appears in URLs, `repr(llm)`, `ModuleError` messages/details, or transcripts.
5. `plan` enforces `check_registry` exact `.strip().lower()` matching against `address_book` in code: 0 matches -> `NONE`; 1 match -> new `<crypto_address_i>` (`origins={"address_book"}`); >1 matching keys -> `MULTIPLE <option_1> | <option_2> ...`.
6. Every model reply must parse via `yaml.safe_load` as a single YAML mapping of a valid protocol shape, referencing only known placeholders and offered options, and (for Model 2) passing `parse_dag`, no-`check_registry`, and `check_dag(nodes, entries)`.
7. A single invalid turn or invalid DAG triggers one retry appending the error message to the same model conversation; a second failure raises `plan_failed` with both errors.

## 6. Dependencies
- **Depends on**:
  - `access_layer.core`: `ModuleError`, `default_token_list`, `core.abi.check_address`.
  - `access_layer.dag`: `DictEntry`, `Node`, `parse_call`, `parse_dag`, `check_dag`.
  - Standard library (`re`, `json`, `ipaddress`, `socket`, `http.client`, `urllib.*`, `pathlib`) + `pydantic` v2, `pyyaml`.
- **Depended on by**:
  - `app/` / `APP1` (caller of `tag_request`, `make_llm`, `plan`).

## 7. Configuration it reads
- `make_llm`: `base_url`, `model`, `api_key`, `timeout`.
- `plan`: reads `prompts/two_model_1_planner.txt` and `prompts/two_model_2_dag_builder.txt` from disk at call time; reads `address_book` passed in by caller.

## 8. Known limits and open questions
- `tagger.py` is a stand-in regex tagger: capitalized names not in `address_book`, non-default token symbols, non-`.eth` domains, comma-grouped numbers (`1,000`), and numbers attached without space (`100USDC`) are left untagged (see [`docs/surfaced/FRONT1.md`](../surfaced/FRONT1.md)).
- `tag_request` wraps a single `<user>...</user>` string and does not accept `<paste>`, `<doc>`, or `<web>` segments.
- Prompt vs. code mismatches (e.g., `ask_user` Example 6 failing `static_checks.string_placeholder`, `check_registry` exact match vs. `dag.preflight` prefix match for `MULTIPLE`) are surfaced in [`docs/surfaced/FRONT1.md`](../surfaced/FRONT1.md).

## 9. How to test it alone
- Test file: `tests/test_front.py`.
- Uses a local `http.server.ThreadingHTTPServer` on `127.0.0.1` for `llm.py` and in-memory fake `LlmCall` callables for `planner.py` (no external network, real model, chain, or wallet).
- Run: `.venv/Scripts/python.exe -m pytest -q tests/test_front.py` from `code/`.
