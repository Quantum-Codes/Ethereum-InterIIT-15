# FIX13: the user chooses which model reads documents and web pages

Team decision, 15 Nov. Read `docs/specs/COMMON.md`, `docs/specs/APP2_attachments_app.md` section 4 and
`docs/specs/FIX4A_team_rulings_python.md` R2 (how the non-local warning works today).
Surfaced file: `docs/surfaced/FIX13.md`. You cannot run anything.
You may edit `src/access_layer/app/`, `src/access_layer/bridge/`, `tests/`, `docs/bridge_protocol.md`,
`docs/modules/`, `README.md`, `examples/`, and under `web/src/` what section 2 needs. Not `bench/`, not
`reference_experiments/`, not the prompts, not `src/access_layer/screening/` or `visibility/`.
Every change gets a test that fails without it; the suite (723) must still pass.

## Background
The "extractor" is the model that reads the text of attached documents and fetched web pages and
answers the planner's questions (`doc_search`, `websearch`). Today it is always the `llm` setting
(meant to be local). The team wants the user to be able to switch it to the cloud model, per request,
at their own risk. Placeholders stay banned in descriptions (reading A); this change is only about
which model receives the document and web text.

## 1. Server
- The `prompt` message gains an optional field `"reader": "local" | "cloud"`. Absent means `"local"`.
  Any other value is `bad_prompt`.
- `"cloud"` is accepted only when a `cloud_llm` is configured; otherwise the prompt is refused with
  `ModuleError("app", "cloud_reader_unavailable")`.
- With `"cloud"`, the extractor for THAT run is built from `cloud_llm` (the planner selection rule is
  unchanged). The status of the tagging phase carries the warning code `reader_cloud` once per run, and
  the local log records the choice (code only). The existing `extractor_not_local` warning is not sent
  as well for the same run.
- With `"local"`, behaviour is exactly as today, including the `extractor_not_local` warning when the
  `llm` setting is not a loopback address and `allow_remote_extractor` is false.
- The `hello` exchange (or the first status after connect; read how the page learns server facts today
  and use the smallest existing channel) tells the page whether a cloud reader is available:
  `cloud_reader_available: true|false`. Document it in `docs/bridge_protocol.md`.
- Every screening step (visibility filter, secret scanner, injection screening) still runs before the
  text goes to whichever model reads it. Test that a private key in a document is masked before the
  cloud reader fake sees it.

## 2. Page
- In the composer, next to the attachment control: a labelled two-option switch "Read documents and web
  pages with: This computer's model / Cloud model". It is shown only when the server reported
  `cloud_reader_available`. It resets to "This computer's model" on every page load and after every
  run; the choice is never stored.
- Selecting "Cloud model" shows, directly under the switch and before Run, a warning block with a text
  badge "Warning" (never colour alone): "The full text of your documents and of any web page this
  request reads will be sent to the cloud model. Choose this only if you accept that."
- The run's warning area shows `reader_cloud` as: "Documents and web pages for this request were read
  by the cloud model."
- `explainRunError` gains a line for `cloud_reader_unavailable`.
- Keyboard reachable, visible focus, text labels (UI1 rules). Update `docs/modules/web.md`.

## 3. README
In the "who sees what" table, add the cloud reader row: when the user selects it, the cloud provider
sees the visible text of the attached documents and fetched pages for that request, after secret
masking, in addition to the masked request.

## When you finish
Files changed, tests added, surfaced entries, anything not done with the reason.
