# Module: `front` (`src/access_layer/front`)

Reflects the code as of 16 Nov 2026.

## 1. Purpose
`front` turns a user's plain-text request (plus optional document attachments) into a statically validated tool-call DAG. The planner receives the masked request and attachment manifest, never attachment text; the app selects the reader and warns when a configured reader may be remote. It holds five pieces:
- `tagger.py`: a deterministic, code-only **STAND-IN** for the teammate's real anonymizer (no model, no network), stripping invisible formatting/control chars and `U+FFFC` from typed text, replacing recognized spans (`<crypto_address_i>`, `<ens_i>`, `<url_i>`, `<email_i>`, `<phone_i>`, `<currency_i>`, `<amount_i>`, `<number_i>`, `<name_i>`) with numbered placeholders, wrapping the user text in `<user>...</user>`, and appending document manifest lines containing distinct-value counts only.
- `llm.py`: a standard-library OpenAI-compatible chat-completions HTTP client (`POST {base_url}/chat/completions`) enforcing HTTPS for remote hosts and keeping `api_key` strictly in the `Authorization: Bearer` header.
- `complexity.py`: computes `complexity(tagged)` (distinct placeholders in the `<user>` block plus condition-phrase matches matching `bench/scripts/extract_complexity.py`) for local-vs-cloud planner routing.
- `extractor.py`: wraps a local `LlmCall` into `extract(text, type, description) -> str` for `doc_search` / `websearch`, enclosing untrusted text in delimiters with strict length and formatting safeguards.
- `planner.py`: drives the one-model prompt protocol (`prompts/one_model.txt`), routes between local and optional cloud models by `complexity >= threshold` (calling `confirm_cloud` once per run before sending to cloud if configured), escalates once to cloud on local `plan_failed` / `too_many_turns` (never on `planner_error` / `unknown_contact` / `cloud_declined`), resolves `check_registry` lookups deterministically by exact `.strip().lower()` match against `address_book` (refusing unknowns with `unknown_contact`), parses YAML safely, retries once on a bad turn or invalid DAG, and validates the final DAG through `parse_dag` and `check_dag`.

## 2. Files
| File | Holds |
|---|---|
| `front/__init__.py` | Re-exports `Attachment`, `TaggedRequest`, `tag_request`, `LlmCall`, `make_llm`, `complexity`, `Extract`, `make_extractor`, `PlanResult`, `plan`. |
| `front/tagger.py` | Stand-in anonymizing tagger and manifest builder: `Attachment`, `TaggedRequest`, `tag_request`, `MAX_REQUEST_CHARS = 4000`, `MAX_ATTACHMENTS = 2`, `MAX_ATTACHMENT_CHARS = 200_000`. |
| `front/llm.py` | Standard-library `urllib` client: `LlmCall`, `make_llm`. |
| `front/complexity.py` | Complexity scorer: `CONDITION_PHRASES`, `complexity`. |
| `front/extractor.py` | Local-model value extractor wrapper: `Extract`, `make_extractor`, `MAX_EXTRACT_CHARS = 24_000`. |
| `front/planner.py` | One-model planner loop, routing/escalation, and DAG validation: `PlanResult`, `plan`, `MAX_PLANNER_TURNS = 6`, `ALLOWED_ERROR_CODES`. |

## 3. Public interface

### `tagger.py` (STAND-IN for the anonymizer)
- `Attachment(kind: Literal["doc"], text: str, mime: str | None = None)`: Pydantic model for an attached document (real file names are never stored or sent; `mime` selects `.pdf`/`.txt`/`.md`/`.csv` for the generated manifest name `document{i}{ext}`, defaulting to `.txt` if omitted).
- `TaggedRequest(text: str, entries: list[DictEntry] = [], attachments: dict[str, str] = {}, manifest: list[str] = [], warnings: list[str] = [], attachment_names: dict[str, str] = {})`: Pydantic model holding `<user>...</user>` (preserving `<paste>...</paste>` blocks, plus manifest lines `[attached: document{i}{ext} (<doc_i>) contains ...]`), request `DictEntry` entries (`origins={"user"}` if the value occurs in typed text, or `origins={"paste"}` if it occurs only inside `<paste>...</paste>` blocks), raw attachment map keyed by `<doc_i>`, document names `attachment_names`, manifest lines, and screening warnings (`secret_removed`, `suspicious_text_removed`).
- `tag_request(text: str, address_book: dict[str, str], attachments: Sequence[Attachment] = (), *, injection_classifier: Any = None, protections_off: frozenset[str] = frozenset()) -> TaggedRequest`: The app does not pass a model. `injection_classifier` is only a test hook for a score stub.
  - Runs `access_layer.screening` (`screen_secrets` and `screen_injection`) on each typed segment (`source="user"`), each `<paste>` block (`source="paste"`), and each attachment (`source="doc"`): refuses request/paste secrets (`ModuleError("screening", "secret_in_request")`), refuses unsafe prompt injections (`ModuleError("screening", "injection_blocked")`), masks doc secrets (`secret_removed`), and records stripped suspicious markup (`suspicious_text_removed`) before span tagging and manifest generation.
  - Raises `ModuleError("front.tagger", ...)`:
    - `bad_request`: `text` is not a `str`.
    - `bad_address_book`: `address_book` is not a `dict` or contains non-string/blank keys.
    - `bad_attachments`: `attachments` is not a sequence of `Attachment` objects.
    - `bad_paste_block`: `<paste>`/`</paste>` tags are unmatched, nested, empty after trimming, or exceed 10 blocks (validated before length/angle-bracket checks).
    - `document_needs_explanation`: at least one attachment is present and the request text (typed and pasted together, `<paste>`/`</paste>` marks removed) is empty after trimming.
    - `empty_request`: `text` is empty or whitespace-only (with no attachments, including after stripping `U+FFFC` and invisible control/format chars).
    - `request_too_long`: `len(text) > 4000` (after stripping `U+FFFC` and invisible control/format chars; `<paste>` and `</paste>` tags count toward this limit).
    - `angle_bracket_in_input`: `text` outside valid `<paste>`/`</paste>` tags (typed or inside a paste block) contains `<` or `>`. (Allowed inside attachments.)
    - `too_many_attachments`: `len(attachments) > 2`.
    - `empty_attachment`: an attachment's text is empty or whitespace-only.
    - `attachment_too_long`: an attachment's text exceeds `200,000` characters.
    - `unsupported_attachment_type`: an attachment specifies a `mime` other than `application/pdf`, `text/plain`, `text/markdown`, or `text/csv`.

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

### `complexity.py`
- `complexity(tagged: TaggedRequest) -> int`:
  - Counts distinct placeholders matching `<[a-zA-Z][a-zA-Z0-9_]*_\d+>` inside the `<user>...</user>` block plus case-insensitive longest-first matches of `CONDITION_PHRASES` in `<user>...</user>`.
  - Raises `ModuleError("front.complexity", "bad_input")` if `tagged` is not a `TaggedRequest`.

### `extractor.py`
- `Extract = Callable[[str, str, str], str]`
- `make_extractor(llm: LlmCall) -> Extract`:
  - Wraps the supplied `LlmCall`; it cannot determine whether the endpoint is local. `AppSession` chooses the local `llm` by default and can choose `cloud_llm` for a request when the user switches on the Cloud reader (or use a remote `llm` when `allow_remote_extractor` is enabled).
  - Returns `extract(text, type, description) -> str`, putting `Type` and `Description` before `<<<UNTRUSTED_TEXT>>>\n...\n<<<END_UNTRUSTED_TEXT>>>`, stripping whitespace, and removing at most one surrounding code fence or pair of quotes.
  - Raises `ModuleError("front.extractor", ...)`:
    - `bad_input`: `llm` is not callable or any `extract` argument is not a `str`.
    - `text_too_long`: `len(text) > 24_000` (no silent truncation).
    - `bad_response`: `llm` returned a non-string reply.

### `planner.py`
- `PlanResult(nodes: list[Node], entries: list[DictEntry], dag_text: str, transcript: list[dict[str, str]] = [], used: Literal["local", "cloud"] = "local", complexity: int = 0)`
- `render_question_for_user(question: str, entries_by_ph: dict[str, DictEntry]) -> str` and `build_clarification_question(missing: Any, entries: list[DictEntry]) -> str | None`: validate `missing` from an `ambiguous_prompt` planner error (single line, at most 200 chars after trim, no `<` or `>` other than known placeholders of the current request, no `<paste>`, `</paste>`, `<user>`, `</user>`, `<registry>`, `<choice>`, `[attached:`, or `[clarification` text, no URL, and no `0x` + 40 hex chars; generic fallback `"I need one more detail. What exactly should I do?"` when empty after trim) and render placeholders back to the user's words (`"I need one more detail: <rendered missing>"`), or return `None` to fail closed with the ordinary `ambiguous_prompt` refusal.
- `plan(tagged: TaggedRequest, address_book: dict[str, str], llm: LlmCall, choose: Callable[[str, list[str]], str | None], *, cloud_llm: LlmCall | None = None, threshold: int = 10, confirm_cloud: Callable[[str], bool] | None = None) -> PlanResult`:
  - Loads `prompts/one_model.txt` from disk on each call.
  - Checks `address_book` for duplicate names after `.strip().lower()` (`duplicate_contact`).
  - Routes initially to `cloud_llm` if `cloud_llm is not None` and `complexity(tagged) >= threshold`, else `llm` (calling `confirm_cloud(reason)` before contacting `cloud_llm`; refusal raises `cloud_declined`).
  - On local `plan_failed` or `too_many_turns`, if `cloud_llm is not None`, calls `confirm_cloud(reason)` if set and runs the protocol once more from the start with `cloud_llm`, retaining both attempts in `PlanResult.transcript`.
  - Raises `ModuleError("front.planner", ...)`:
    - `bad_input`: invalid arguments, non-integer `threshold`, or duplicate placeholder in `tagged.entries`.
    - `duplicate_contact`: two address-book keys collide case-insensitively after trimming.
    - `missing_prompt`: prompt file unreadable.
    - `bad_address`: matched `address_book` entry fails `check_address`.
    - `cloud_declined`: `confirm_cloud(reason)` returned `False`.
    - `unknown_contact`: model emitted `action: error, error: unknown_contact` OR emitted `check_registry(<bare_or_quoted_word>)` for an untagged typed-text name not in `address_book` (`No contact named "<name>" in your address book.`).
    - `planner_error`: model returned `action: error` with another allowed code (`ambiguous_prompt`, `forbidden_flow`, `needs_explicit_steps`). Never escalates.
    - `too_many_turns`: exceeded 6 turns without `dag` or `error` (and did not succeed on cloud escalation).
    - `plan_failed`: a turn or DAG failed validation twice (and did not succeed on cloud escalation; logs raw parser details locally and shows `"The model could not plan this request. Try rephrasing it."`).

## 4. Data that crosses the boundary
- **Into `tag_request`**: raw user string, `address_book: dict[str, str]`, and `Sequence[Attachment]`.
- **Out of `tag_request` / into `plan`**: `TaggedRequest` with `<user>...</user>` + manifest lines, user `DictEntry` list, and raw `attachments` map.
- **To/from planner `llm` / `cloud_llm`**: `list[dict[str, str]]` (`role`, `content`) containing only `prompts/one_model.txt`, `tagged.text` (`<user>...</user>` and `[attached: documentN.ext (<doc_N>) contains ...]`), `<registry>...</registry>`, `<choice>...</choice>`, retry error hints, and YAML replies. No `DictEntry.value`, raw address, account, balance, or attachment text/labels/values is ever sent.
- **To/from extractor `llm` (local only)**: `EXTRACTOR_SYSTEM_PROMPT` and raw untrusted `text` wrapped in delimiters with `type` and `description` before the text; returns stripped raw value or `not_found`.
- **To `choose(question, options)`**: rendered question string and list of contact-name strings from `address_book` (never `<option_i>` placeholders).
- **Out of `plan`**: `PlanResult` with validated `list[Node]`, combined `entries` (`{"user"}` plus `{"address_book"}`), `dag_text`, `transcript`, `used` (`"local"` or `"cloud"`), and `complexity`.

## 5. Behaviour rules
1. `tag_request` strips `U+FFFC` and Unicode format/control chars (except `\t\n\r`) from typed text, then matches spans in priority order (`<url_i>`, `<crypto_address_i>`, `<ens_i>`, `<currency_i>`, `<name_i>`, then numbers as `<amount_i>` if adjacent across whitespace to `<currency_i>`, else `<number_i>`, except that a 1- or 2-digit whole number directly after `document`, `doc`, `file`, `attachment`, `pasted text`, or `paste` with an optional single space is kept as plain text with no `DictEntry`).
2. Manifest lines list distinct-value counts in canonical order (`crypto_address, ens, amount, number, currency, url, name`), omitting zero counts, capping counts >20 at `20+`, and printing `"no values"` if none match. Attachment text never enters `TaggedRequest.text` or `TaggedRequest.entries`.
3. `complexity` counts distinct placeholders and `CONDITION_PHRASES` matches inside `<user>...</user>`.
4. `plan` enforces `check_registry` exact `.strip().lower()` matching against `address_book` in code (`NONE`, single `<crypto_address_i>`, or `MULTIPLE`).
5. Every model reply must parse via `yaml.safe_load` as a single YAML mapping of one of the four shapes (`lookup`, `ask_user`, `error` with an `ALLOWED_ERROR_CODES` code, or `dag`), referencing only known input/registry placeholders and attachment ids, and for `dag` replies passing `access_layer.screening.validate_dag_placeholders` (failing with `placeholder_malformed` before `check_dag` on unknown placeholders, dropped brackets, or dropped indices), `parse_dag`, no-`check_registry`, and `check_dag(nodes, entries, attachments=set(tagged.attachments))`.
6. A single invalid turn or invalid DAG triggers one retry appending the error message; a second failure raises `plan_failed` (which escalates once to `cloud_llm` if running locally and `cloud_llm` was provided). DAGs are never repaired in code.

## 6. Dependencies
  - **Depends on**:
  - `access_layer.core`: `ModuleError`, `default_token_list`, `core.abi.check_address`.
  - `access_layer.dag`: `DictEntry`, `Node`, `parse_call`, `parse_dag`, `check_dag`.
  - `access_layer.screening`: `configure_vocab`, `screen_secrets`, `screen_injection`, `screen_untrusted_text`, `validate_dag_placeholders`.
  - Standard library (`re`, `json`, `ipaddress`, `socket`, `http.client`, `urllib.*`, `pathlib`) + `pydantic` v2, `pyyaml`.
- **Depended on by**:
  - `app/` / `APP1` (caller of `tag_request`, `make_llm`, `make_extractor`, `plan`).

## 7. Configuration it reads
- `make_llm`: `base_url`, `model`, `api_key`, `timeout`.
- `plan`: reads `prompts/one_model.txt` from disk at call time; reads `address_book` and routing `threshold` (`10` default) passed by caller.

## 8. Known limits and open questions
- `tagger.py` remains a stand-in regex tagger (see [`docs/surfaced/FRONT1.md`](../surfaced/FRONT1.md)).
- `make_extractor` cannot programmatically enforce that its `llm` is local rather than cloud; callers must pass a local `LlmCall`.
- `prompts/one_model.txt` Example 6 (`ask_user` with `<output_1>`) fails `dag.static_checks.check_dag` with `string_placeholder`, and several design/routing details are surfaced in [`docs/surfaced/FRONT2.md`](../surfaced/FRONT2.md).

## 9. How to test it alone
- Test file: `tests/test_front.py`.
- Uses a local `http.server.ThreadingHTTPServer` on `127.0.0.1` for `llm.py` and in-memory fake `LlmCall` callables for `planner.py` and `extractor.py` (no external network, real model, chain, or wallet). Also reads `bench/scripts/extract_complexity.py`, `bench/dataset/cases.jsonl`, `bench/dataset/prompt_complexity.json`, and `prompts/one_model.txt`.
- Run: `.venv/Scripts/python.exe -m pytest -q tests/test_front.py` from `code/`.

## 10. Notes for components that are not built yet
- **Planned small PII-removal model (~0.5B)**: The team plans to introduce a small (about 0.5B) local model that removes unnecessary personal information from text before planning. When it is implemented, its prompt/instructions and its test suite must preserve attached manifest lines (`[attached: documentN.ext (<doc_N>) ...]`), the generated document names (`documentN.ext`), `<doc_N>` ids, `<paste>`/`</paste>` tags, and every typed placeholder (`<name_i>`, `<crypto_address_i>`, `<amount_i>`, etc.) byte-for-byte intact. Stripping or rewriting them would hide attached documents or required references from the planner.
