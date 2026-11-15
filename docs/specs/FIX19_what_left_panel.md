# FIX19: a "What left this computer" panel in the run view

Team decision, 15 Nov. Read `docs/specs/COMMON.md` first. Surfaced file: `docs/surfaced/FIX19.md`.
You may edit `src/access_layer/` (not `screening/`, not `visibility/`), `tests/`, `web/src/`,
`docs/bridge_protocol.md`, `docs/modules/`, `README.md`. Not `bench/`, not the prompts.

## You CAN and MUST run the checks yourself
Loop: edit, run, read failures, fix, until both pass.
- `.venv/Scripts/python.exe -m pytest -q --tb=short` (from the project folder)
- `npm --prefix web run build`
Run ONLY those two commands (pytest may take a file path). No git, no installs, no deleting files, no
network. Never weaken or delete a check or a test to get a pass.

## Why
The competition scores privacy and asks teams to state what leaves the user's machine. A statement in
a report says what CAN leave; the app can show what DID leave for this request. The panel is passive:
it adds no click and no approval.

## What counts as "leaving this computer"
Every outbound call made during a run to something that is not a loopback address (127.0.0.1,
localhost, [::1]):
- a model call (planner or document/web reader) to a non-loopback endpoint;
- a web search query sent to the search provider;
- a web page fetched by `websearch`;
- JSON-RPC calls to the chain node, ONLY when the RPC address is not loopback (one summarised entry
  per run: the host, the number of calls and the list of distinct method names; not each call);
- an ENS lookup counts under the RPC entry.
The wallet extension and the local bridge are not "leaving". Local model calls are not listed, but the
panel's summary line counts them so the user can see that planning happened locally.

## Server
- One small recorder object per run (in `app/`), passed to the places that make outbound calls (read
  how the LLM client, `webfetch` and the RPC client are constructed in `app/session.py` and wrap them
  there; do not scatter recording code through the tools).
- Each record: `kind` ("cloud_model" | "search" | "web_page" | "rpc"), `host` (host name only, no path
  or query for RPC and model endpoints; for a fetched page the full URL that was requested, since that
  IS what left), `purpose` ("planning" | "reading a document" | "reading a web page" | "search" |
  "chain"), and `sent`: the exact text that was sent, as sent. For a model call that is the list of
  messages; for a search the query string; for a page fetch nothing beyond the URL; for RPC nothing
  beyond the summary.
- What is sent to a cloud PLANNER is already masked (placeholders, manifest counts). What is sent to a
  cloud READER is document or page text after secret masking. The recorder stores exactly what went
  out, so the panel never reveals anything that did not already leave. It must NOT resolve placeholders
  back to real values, and it must not include API keys or headers (test this with a fake key).
- Size: keep at most 20,000 characters of `sent` per record and at most 50 records per run; when cut,
  say so in the record (`truncated: true`, with the original length).
- Transport: a new optional `detail.egress` on the `status` message of phase `done` and of phase
  `error` (the array of records, plus `local_model_calls: <count>`). Document it in
  `docs/bridge_protocol.md`. Nothing about egress is written to the log beyond counts and hosts.

## Page
- In the run view, under the result or error panel: a section "What left this computer", collapsed by
  default, with a one-line summary always visible:
  - no records: "Nothing left this computer. Planning ran on this computer's model (N calls)."
  - otherwise: "Sent to: <kind labels and hosts, comma separated>" for example
    "Sent to: cloud model (generativelanguage.googleapis.com), 1 web page (etherscan.io)".
- Opened: one block per record with who received it, why, and the exact text in a scrollable
  monospace block rendered as TEXT (UI1 hard rule 1). A note at the top: "This is exactly what was
  sent. Addresses, amounts and names appear as placeholders because that is how they were sent."
  For a cloud reader record add: "This includes the text of your document or the web page."
- While a run is active the section shows "Available when the run finishes."
- Keyboard reachable, visible focus, text labels. Update `docs/modules/web.md`.

## README
Point the "who sees what" section at the panel in one sentence.

## Tests
Recorder unit tests (each kind, truncation, cap of 50, no key or header in any record, placeholders
not resolved). An app test with fakes: a run with a cloud planner records the masked messages and the
`done` status carries them; a local-only run carries an empty list and the local call count; a run that
ends in an error still carries the records made before it. The existing no-leak tests still pass.

## When you finish
Report: the final pytest line and the last line of the page build; files changed; tests added;
surfaced entries; anything not done with the reason.
