# Update READ_FIRST.html (15 Nov, night)

Update one local HTML file: `../READ_FIRST.html` (one folder above this project). It is the only
agent-written page the project owner reads. Edit ONLY that file. Never publish or upload it.
Keep its structure, CSS classes, tag styles and plain writing style: full sentences, no jargon without a
short explanation. You cannot run shell commands.

Sources: `docs/agent_logs/STATUS_latest.txt` (current test and build results; quote its numbers
exactly, including any failure), the last section of `docs/WORKLOG.md` (heading "15 Nov (night)"),
`docs/surfaced/FIX11.md`, `docs/surfaced/FIX12.md`. State only what the sources say; where they do not
settle something, say it is unconfirmed.

Changes:
1. Section 0 "Do these next":
   - "Changed since this morning": add (a) attached documents now appear to the planner as
     "document1.pdf attached" style lines, and the user must say what the document is; (b) the team's
     own secret scanner, injection screening, placeholder validator and HTML hidden-text filter are now
     part of the flow (say for each, in one line, where it runs and what the user sees); (c) the test
     count from `STATUS_latest.txt`.
   - Test list: add "attach a document and type nothing, or just 'do it': refused with a message asking
     what the document is" and "type a seed phrase or private key: refused, and it must not appear in
     the app's terminal".
   - Benchmark card: add a subsection "Prompt to give the benchmark orchestrator" containing, in a
     `<pre>` block, exactly the text between the markers BEGIN PROMPT and END PROMPT in
     `docs/specs/BENCH_ORCHESTRATOR_PROMPT.md` (escape `<`, `>` and `&` for HTML).
2. Question 29 (file name): mark settled. The planner sees a generated name such as `document1.pdf`,
   never the real file name, and the user must explain the document.
3. Question 26 (should `hidden_text_filter.filter_html` replace webfetch's parser): mark settled if
   `FIX11.md` says it was wired; otherwise say what it says.
4. Add new open questions, in the existing card format with the next free numbers, for every item in
   `FIX11.md` and `FIX12.md` that needs a human decision. In particular: any suspected bug in the
   team's files; any stage of the injection screening that was NOT applied to typed requests and why;
   the model-based injection classifier being off unless a local model directory is configured; what
   was decided about `module_contracts_v2.py`, the Presidio trial and the LLM Guard trial. Tag the ones
   that change what a user can lose as "For the doc, once decided".
5. Section 2 "Not verified yet": add that the screening modules have only been tested with the
   project's unit tests and never on real documents or web pages.
6. Add one line to the status section: a note for later, that the planned small (about 0.5B) model for
   removing personal information must be instructed to keep the "documentN.ext attached" lines, the
   `<doc_N>` ids, `<paste>` tags and placeholders intact.
7. Fix the counts in the lead paragraphs and the contents list, and the "last updated" line
   (15 Nov 2026, night).

Every `href="#x"` must still have a matching `id`. Report each change by section.
