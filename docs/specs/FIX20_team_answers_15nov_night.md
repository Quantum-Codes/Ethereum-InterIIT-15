# FIX20: team answers to READ_FIRST questions 25, 26, 47 to 50, 52, 53

Read `docs/specs/COMMON.md`, then `docs/surfaced/FIX14.md`, `docs/surfaced/FIX7B.md`,
`docs/surfaced/FIX11.md` and `docs/surfaced/FIX16.md` (they describe the items below).
Surfaced file: `docs/surfaced/FIX20.md`.
You may edit `src/access_layer/`, `tests/`, `web/src/`, `docs/modules/`, `docs/bridge_protocol.md`,
`README.md`. Not `bench/`, not `reference_experiments/`, not the prompts.

## You CAN and MUST run the checks yourself
Loop: edit, run, read failures, fix, until both pass.
- `.venv/Scripts/python.exe -m pytest -q --tb=short` (from the project folder)
- `npm --prefix web run build`
Run ONLY those two commands (pytest may take a file path). No git, no installs, no deleting files
(to retire a file, empty its uses and say so), no network. Never weaken or delete a check or a test to
get a pass.

## 1. PDF filter: fix both suspected quirks (question 25, team answer "a")
`docs/surfaced/FIX7B.md` listed two suspected flaws in `visibility/pdf_visibility_filter.py`: later
non-rectangular fills being skipped when deciding whether text is covered, and dark text over an image
or non-rectangular background being judged against white. FIX14 was told to assess and fix them. Read
the current code and `FIX14.md` and establish, for EACH of the two, whether it is now fixed, with a
test PDF built in the tests that proves it. Fix whatever is still open. The rule FIX14 introduced (any
character overlapping a raster image or a non-rectangular fill is dropped as unresolved,
`unknown_background`) is confirmed by the team and stays (question 49, answer "a").

## 2. Web pages go through the team's HTML filter (question 26)
- `webfetch.visible_text` (the function that turns a fetched HTML page into text) must use
  `visibility.hidden_text_filter.filter_html`. Establish whether FIX11 already did this fully. If any
  path still uses the old hand-written HTML parser for HTML content, switch it, keep `webfetch`'s size
  and time limits around the call, and retire the old parser for HTML (it may remain only for
  non-HTML content types). Hidden and unresolved text never reaches the extractor; the warnings
  `hidden_text_ignored` / `unclear_text_ignored` are sent as for PDFs.
- Remove `pdf_extractor_missing` everywhere: error code, messages, docs, page strings, tests. It can
  no longer happen since PDFs are handled.

## 3. Showing a calculated amount that went through several math steps (question 48)
Today a single math step shows its calculation on the approval card (`9999.989958 / 100000`). For a
chain of several math steps the team wants: the card line shows the label and the value, then the
words `math node` as a small text control; hovering it, focusing it with the keyboard, or clicking it
reveals the operations, one per line in order, for example
`n2: 9999.989958 / 100000` then `n4: 0.09999989958 * 2`.
- Server: the summary for such a value carries the ordered list of the math steps that produced it
  (node id and the expression with values filled in), in a structured field next to the line text
  (read how `summaries.py` returns lines and how the page receives `display.summary`; add the smallest
  structured addition and document it in `docs/bridge_protocol.md`). Cap at 12 steps; if there are
  more, the last entry says how many were left out.
- Page: render it as text built from React elements. It must work with keyboard focus and with a
  click (touch screens have no hover), not hover only. A single-step calculation keeps today's inline
  form.
- The label wording `calculated from your request` for values that come from a chain read other than
  a balance is confirmed (question 47, answer "a"). No change.

## 4. Verify three claims and report the truth (question 50). Change nothing unless a claim is false
The page READ_FIRST says three things were done by FIX14. For each, read the code and the tests and
state in the surfaced file whether it is TRUE today, with the file and function that proves it, and
which test exercises it. If one is not done, implement it and test it.
 a. The English-vocabulary and language checks of the injection screening run on typed and pasted
    request text (not only on documents and web pages), without refusing the project's example
    requests.
 b. Look-alike (homoglyph) characters inside an address-shaped string cause a hard block wherever
    text enters: typed text, pastes, documents, web pages.
 c. A person's name that is NOT in the address book is not masked by the tagger (so the planner sees
    the bare word), and the lookup turn then answers `unknown_contact` for it.
Do not write "done" for anything you did not see in the code.

## 5. Recorded, no code (questions 52, 53)
The three FIX16 choices in question 53 are accepted. A file whose name and real type disagree passing
the page's picker and failing closed on the server is accepted. Remove any TODO that still presents
these as open.

## When you finish
Report: the final pytest line and the last line of the page build; for items 1, 2 and 4 the exact
finding for each sub-point (already done / fixed now / not done and why); files changed; tests added;
surfaced entries.
