# APP2: attachments in the page and app, extractor and web tools wired, local and cloud models

Read `docs/specs/COMMON.md` first; every rule applies, above all rule 7 (surface, do not decide).
Surfaced file: `docs/surfaced/APP2.md`. Then read `docs/specs/APP1_page_app.md` (the previous spec for these
files), `docs/specs/FRONT2_option_c_planner.md` (implemented; its "Fixed interface" is what you call),
`docs/specs/WP6A_doc_search.md`, `docs/bridge_protocol.md`, every file in `src/access_layer/app/`,
`src/access_layer/bridge/`, `src/access_layer/runner/`, `src/access_layer/front/__init__.py`,
`src/access_layer/webfetch/__init__.py`, `tests/pytest/test_app.py`,
`tests/pytest/test_bridge.py`, `tests/pytest/test_runner.py`.

## Files you own (touch nothing else)
- `src/access_layer/app/*`, `src/access_layer/bridge/*`, `src/access_layer/runner/*`
- `tests/pytest/test_app.py`, `tests/pytest/test_bridge.py`, `tests/pytest/test_runner.py`
- `docs/bridge_protocol.md`, `docs/modules/app.md`, `docs/modules/bridge.md`, `docs/modules/runner.md`
- `README.md`, `examples/app_settings.json`

## What exists and what is missing
The app loop today takes typed text only, plans with one model setting, and builds a `ToolContext` with no
`extract`, `fetch_url`, `search` or `attachments`, so `websearch` and `doc_search` cannot run in the app.

## Decided behaviour

### 1. Bridge protocol: the `prompt` message carries attachments
```
{"v":1,"type":"prompt","id":"p-1","text":"pay this ￼","attachments":[
   {"kind":"paste","text":"0xabc..."},
   {"kind":"doc","mime":"text/plain","data_b64":"..."} ]}
```
- `attachments` is optional; absent means none. At most 5 (`too_many_attachments`).
- `paste`: `text` (string, at most 200,000 characters). Each paste corresponds, in order, to one U+FFFC
  character in `text`.
- `doc`: `mime` and `data_b64` (the file bytes, base64). Decoded size at most 2 MB (`attachment_too_large`).
  The file NAME is never sent, stored or logged (team decision: the name is attacker-controlled text).
- Any other field, kind or type -> the prompt is rejected with `status` phase `error`, code `bad_prompt`.
- Raise the WebSocket maximum message size only as far as this needs (5 x 2 MB base64 plus the text) and
  only for `prompt` messages if the library allows per-message limits; otherwise surface the single limit
  you set.
- Update `docs/bridge_protocol.md`.

### 2. Document text extraction (app side)
`AppSession` gains a constructor argument `doc_text: Callable[[bytes, str], str] | None` (bytes, mime ->
visible text). Default implementation, in `app/`:
- `text/plain`, `text/markdown`, `text/csv`: decode as UTF-8 strictly (`bad_attachment_encoding` on failure).
- `application/pdf`: `ModuleError("app", "pdf_extractor_missing")`. The team's PDF visibility filter is not
  in this repository yet; it will be passed in through `doc_text`. Do not add a PDF library.
- anything else: `unsupported_attachment_type`.
Surface what the default lets through that a visibility filter would remove (HTML is NOT accepted for this
reason).

### 3. The run flow in `AppSession._execute_prompt`
1. Build `front.Attachment` objects (pastes use their text; docs use `doc_text`).
2. `tagged = tag_request(text, address_book, attachments)`.
3. Status `tagging` detail gains `{"manifest": tagged.manifest}`.
4. `plan(tagged, address_book, local_llm, choose, cloud_llm=cloud_llm, threshold=settings.cloud_threshold)`.
   Status `planning` detail gains `{"model": plan.used, "complexity": plan.complexity}`.
5. `check_dag(..., attachments=set(tagged.attachments))` wherever the app calls `check_dag` itself.
6. `ToolContext` gains: `attachments=tagged.attachments`; `extract=make_extractor(local_llm)`;
   `fetch_url` and `search` from the public functions of `access_layer.webfetch` configured from the policy
   settings (read how `webfetch` expects to be configured; if a setting it needs does not exist, leave that
   callback `None` and surface it).
7. Attachment text and extracted file text are never logged, never put in a `status` message and never put
   in an error's `details`. The transcript log already holds placeholders only; keep it so. Test this.

### 4. Settings (`app_settings.json`)
- `llm`: the LOCAL model. Used for planning below the threshold and ALWAYS for extraction.
- `cloud_llm` (optional, same three fields as `llm`): used for planning at or above the threshold and as
  the fallback when the local planner fails.
- `cloud_threshold` (optional integer, default 10, minimum 1).
- `allow_remote_extractor` (optional bool, default false).
- **Extractor locality rule.** The extractor reads raw document and web text. If `llm.base_url` is not a
  loopback address and `allow_remote_extractor` is false, then a prompt that has attachments, or a DAG that
  contains a `websearch` or `doc_search` node, is refused with `ModuleError("app", "extractor_not_local")`
  before anything is sent to that model. With the flag true it is allowed, and the README must say that
  document and web text then leaves the machine.
- Existing settings files without the new keys keep working.
- Update `examples/app_settings.json` to show a loopback `llm` (for example
  `http://127.0.0.1:8080/v1`, the llama.cpp server default) and the current cloud entry as `cloud_llm`.

### 5. Page
NOT yours. A separate agent (UI1, `docs/specs/UI1_react_page.md`) is rewriting the page in React and
implements the page side of section 1 and the new `status` details of section 3. Do not touch `web/`.
The wire format in sections 1 and 3 is the contract between you; do not deviate from it, and surface
anything in it you cannot implement.

### 6. Runner (`runner/`)
The file-based runner gains an optional attachments input: a JSON file mapping ids to text
(`{"<doc_1>": "..."}`), passed to `ToolContext.attachments` and to `check_dag`. Without it behaviour is
unchanged. It does not get an extractor; a DAG file containing `doc_search` fails with the tool's existing
`missing_context` unless the caller injects `extract` (keep an injection point for tests).

### 7. README
Update the "who sees what, and what happens if it fails" table: local model (masked user text, manifest,
and raw attachment and web text as extractor); cloud model (masked user text and manifest counts only,
never attachment text); search provider; fetched site; RPC. State the `allow_remote_extractor` trade-off.

## Tests
Protocol: prompt with each attachment kind accepted; bad kind, extra field, too many, too large rejected;
marker count mismatch surfaces the tagger's error as a status error. App: doc text default for each mime;
PDF without an injected extractor; attachments reach `ToolContext.attachments`; `extract`, `fetch_url`,
`search` are set; cloud model chosen at the threshold (fake planner asserting its arguments); extractor
locality rule in each combination; no attachment text in any status message, log or error (scan them in
the test); old settings file still loads. Runner: attachments file loaded and passed; absent file
unchanged. An end-to-end app test with fakes: typed text plus an invoice document, fake planner returning
the four-node invoice DAG from `docs/specs/WP7_dag_attachments.md`, fake extractor, `FakeRpc`; the approval
summary sent to the page marks recipient and amount as coming from a document.

## Surface in `docs/surfaced/APP2.md`
Every protocol or settings choice you had to interpret, anything the page can send that the server does not
validate, and what a user could see on screen that came from an attachment author.
