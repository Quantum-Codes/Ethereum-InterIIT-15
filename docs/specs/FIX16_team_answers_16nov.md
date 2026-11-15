# FIX16: team answers and findings from the first two hand tests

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

## G. Findings from the second hand test (real wallet, real local model)
A plain transfer completed end to end (mined, shown as done). Four things were wrong or unclear.

1. **Source wording on the approval card.** For "send one hundred-thousandth of my ETH balance to
   <pasted address>" the amount line read `0.09999989958 ETH (typed by you, read from the chain)
   [UNTRUSTED]` with a red UNTRUSTED badge. The user asked why their own balance is "untrusted" and
   why it says "typed by you". Three levels are needed, in wording and in styling:
   - **from you**: every origin is typed, pasted or the address book. Label as today ("typed by you",
     "pasted by you", "from your address book"). No badge.
   - **calculated**: the value was computed from what the user gave and from the chain or the planner's
     own arithmetic, with NO document or web origin. Label `calculated from your <TOKEN> balance` when a
     balance read is among its sources (name the token), otherwise `calculated from your request`; show
     the calculation when it is a single math step (`9999.989958 / 100000`). A neutral text badge
     "calculated". NOT the word "untrusted" and not the red style. It is still never auto-approved.
   - **from outside**: any origin is a document or the web (or ENS). Label and red UNTRUSTED badge as
     today.
   Do not list "typed by you" for a calculated value merely because a token symbol the user typed was
   an input to a read. Keep the internal trust decision (auto-approve eligibility, spender and `from`
   checks) exactly as it is; this item changes wording and styling only. Update the summary tests.
2. **An unanswered approval is not a wallet problem.** The user left the approval card unanswered and
   the run ended with `wallet_no_answer: The wallet did not answer in time`. But the wallet had not
   been opened yet. Distinguish: no click on the page's Approve/Deny in time -> `approval_timeout`,
   "You did not approve or deny this request in time. Nothing was sent."; request handed to the wallet
   and no answer -> `wallet_no_answer` as now. The page must tell the server when it hands a request to
   the wallet if the server cannot already tell (smallest protocol addition; document it).
3. **An unknown name must give a plain refusal.** "Send to bob" (address book: only Alice) ended with
   `plan_failed: model output failed twice: invalid lookup call 'check_registry(bob)': unexpected text
   at 'bob'`. The tagger only makes a name placeholder for names it can match, so the model saw the
   bare word and wrote it into the lookup. Fix in code, not only in the prompt: when a lookup call's
   argument is a bare word or quoted string instead of a placeholder, and that exact word occurs in the
   user's typed text, end planning with the `unknown_contact` refusal, message
   `No contact named "bob" in your address book.` Any other malformed lookup stays a planner failure,
   but its user-facing message becomes "The model could not plan this request. Try rephrasing it." with
   the parser detail kept in the local log only. Also add one line to the prompt: a person's name that
   has no placeholder is not in the address book; answer `unknown_contact`. The request also had no
   amount or token; `unknown_contact` takes priority.
4. **Results must be readable.** The plan view and the Result table printed a signing step's output as
   raw JSON (`{"id":"run-...","status":"success","hash":...,"receipt":{...}}`), and the Result table's
   first three columns were so narrow that "ID", "Tool" and "Status" wrapped one letter per line.
   - For a signing step show a sentence built by the page from known fields, as text: for a
     transaction "Confirmed in block 1. Gas used 21000." plus the hash with its Copy button; for a
     signature "Signed." The raw object stays available behind a "Show details" toggle.
   - Fix the table layout: fixed sensible widths for ID, Tool and Status that never wrap a short word
     letter by letter; the Detail column takes the rest and wraps long hex strings.
   - Read steps keep showing their value as today (with time markers rendered).

## When you finish
Files changed, tests added and rewritten, surfaced entries, anything not done with the reason.
