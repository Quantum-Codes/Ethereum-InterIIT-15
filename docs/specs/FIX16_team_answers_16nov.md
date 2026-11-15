# FIX16: team answers after the first hand test (NOT STARTED: the team asked for no code edits until
# their second hand test is done. Launch only when the orchestrator says so.)

Read `docs/specs/COMMON.md`. Surfaced file: `docs/surfaced/FIX16.md`. You cannot run anything.
You may edit `src/access_layer/` (not `screening/`, not `visibility/`), `tests/`, `web/src/`, the
one-model prompt parts (keeping `prompts/one_model.txt` byte-for-byte their concatenation),
`docs/bridge_protocol.md`, `docs/modules/`, `README.md`, `examples/`. Not `bench/`.
Every Python change gets a test that fails without it; the suite must pass; the page must build.

## A. A document's or web page's answer that steers the plan is shown, with its evidence
Team decision: a yes/no (or any value) read from a document can be planted by the document's author;
this cannot be prevented, so it must be VISIBLE. Do both of the following.
1. **Cause on the card.** When a signing step runs inside a branch whose condition used a value that
   came from `doc_search` or `websearch` (directly or through `math`), its approval summary gains, for
   each such value, a line marked untrusted, for example:
   `This step runs because document1.pdf answered "yes" to: is the invoice overdue?`
   (source name: the generated document name, or the page's host for a web page; the question is the
   planner's own description; the answer is the validated value). Such a step is never auto-approved.
   Trace the condition's operands the way the existing math-leaf tracing does.
2. **Evidence.** For answer type `yes_no`, the extractor must also return the sentence it based the
   answer on. The code accepts the answer only if that sentence occurs verbatim (after the same
   cleaning the text went through) in the document or page text, is between 10 and 300 characters, and
   is not empty; otherwise the node fails with `no_evidence`. The quote travels in `Value.meta` and is
   shown on the card under the cause line as `Quoted from the document: "..."`, rendered as text with
   the existing untrusted styling. The quote is never given to the planner and never used as a value.
   Update the extractor prompt and its output parsing; keep other answer types unchanged.
3. Page: the two lines render like other untrusted lines (text badge, never colour alone).

## B. Attachments: at most 2, and only txt, md, csv, pdf
- Limit 2 attachments per request (was 5) in the page, the bridge and the tagger (`too_many_attachments`).
- Accepted types are exactly `text/plain`, `text/markdown`, `text/csv`, `application/pdf` (the page's
  file picker: `.txt,.md,.csv,.pdf`). Confirm nothing else is accepted anywhere, and that a file whose
  extension and MIME type disagree is refused. Update messages, docs and tests.

## C. Contact names match exactly
A typed contact name resolves only on an exact match, ignoring letter case and surrounding spaces. No
prefix matching and no "did you mean" list of contacts: when the name is not in the address book the
request is refused with `unknown_contact` and the message `No contact named "<name>" in your address
book.` (the name is the user's own typed text). Apply the same rule in `front/planner.py` and
`dag/preflight.py`; remove the candidate-picking question for prefixes. Two entries that differ only by
case are a configuration error reported at start-up.

## D. Switching to the cloud model needs the user's approval
Today, when a cloud model is configured, planning moves to it without asking in two cases: the
complexity score reaches the threshold, or the local model fails to produce a valid plan.
- Before the first call to the cloud model in a run, the app asks the user through the existing
  question mechanism: title "Use the cloud model for this request?", body giving the reason ("This
  request is too complex for the model on this computer" or "The model on this computer could not plan
  this request") and exactly what will be sent ("your request with addresses, amounts and names
  replaced by placeholders, and one line per attached document giving counts only; no document text"),
  buttons "Approve" and "Deny".
- Deny ends the run with `cloud_declined` ("The request was not sent to the cloud model. Try a simpler
  request."). No timeout-based default: no answer is a deny.
- One approval covers the planning calls of that run only. It is asked again on the next run.
- A settings key `cloud_planner_ask` (default true) lets a team turn the question off; document it.
- This is separate from the reader switch (FIX13), which the user sets explicitly.

## E. Permit checks (READ_FIRST question 10, option a)
In policy verification of `permit` and `sign_permit2_permit` requests: the typed-data `types` must be
exactly the expected structure for that primary type (field names, order and Solidity types), nothing
extra; the Permit2 nonce must fit uint48 and equal the nonce the tool read from chain (carry it the way
other verified fields are carried); and the page refuses to show Approve for a request that has no
verified summary (it shows the request and an explanation instead). Keep it small; if any part is not
simple, do the simple parts and surface the rest.

## F. Recorded, no code
An address in a URL path stays allowed; loose currency matching is accepted (the approval card is the
check); the fail-closed number rules stay; no web settings are added; a document address is not
checksum-enforced. Remove any TODO or doc text that still presents these as open.

## When you finish
Files changed, tests added and rewritten, surfaced entries, anything not done with the reason.
