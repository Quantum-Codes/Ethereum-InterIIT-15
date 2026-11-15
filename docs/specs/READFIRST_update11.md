# Update READ_FIRST.html (15 Nov, night)

Update one local HTML file: `../READ_FIRST.html` (one folder above this project). It is the only
agent-written page the project owner reads. Edit ONLY that file. Never publish or upload it. Run no
commands. Keep its structure, CSS classes, tag styles and plain writing style: full sentences, no
jargon without a short explanation.

Sources: `docs/agent_logs/STATUS_latest.txt` (quote its test and build results exactly, including any
failure), `docs/WORKLOG.md` from the heading "15 Nov: more team answers" to the end,
`docs/surfaced/FIX18.md`, `docs/surfaced/FIX19.md`, `docs/surfaced/FIX20.md`,
`docs/review/PII_REMOVER_BENCH_REVIEW.md`. State only what the sources say.

Changes:
1. Every place that gives the test or build result uses `STATUS_latest.txt`.
2. Questions, mark settled with the outcome in one or two sentences, using what the surfaced files say
   was actually built (if a part was not done, say so):
   20 (host clock, no chain call); 22 (a user-supplied ENS name may be a spender; never auto-approved);
   25 (both PDF filter quirks: state for each whether FIX20.md found it already fixed or fixed it now);
   26 (web pages go through the team's HTML filter; `pdf_extractor_missing` removed);
   47 (wording kept); 48 (several math steps: "math node" control that reveals the operations);
   49 (conservative rule kept); 52 (accepted); 53 (accepted);
   50: for each of its three claims, write exactly what `FIX20.md` section 4 found: true, or was not
   done and is now done, or still not done. Do not write "done" for a claim that file does not confirm.
   The open question about a "What left this computer" panel: settled, built; say what it shows.
3. Section 0: add a card "The small model that removes text useless for the transaction (Qwen2.5
   0.5B): benchmark review". Lead with the verdict from `PII_REMOVER_BENCH_REVIEW.md` in plain words,
   each claim attributed to the review ("the review found ..."), covering at least: whether a real run
   of the model is evidenced in the files; whether the summary's numbers match the raw results when
   recomputed; whether the documents were 30 to 50 pages or much shorter; whether the three kinds of
   error (deleting something the transaction needs, keeping something it should have removed, adding
   or rewording text) were measured separately; whether the test inputs looked like our real planner
   input (placeholders, paste marks, attached lines). Then the smallest further experiment the review
   recommends. Then one paragraph: the model is NOT wired into the flow; the proposed place for it
   (from the work log) and that it waits for a real benchmark and the team's go-ahead.
   Tag the card "Needs your answer".
4. Section 0 test list: add checks for the things changed by FIX18, FIX19 and FIX20 (an ENS name as
   the spender of a permit; the panel after a local run says nothing left; a web page with hidden text
   warns; an amount computed in several steps shows "math node" and reveals the steps).
5. Fix the question counts in the lead paragraphs and the contents list, and the "last updated" line.

Every `href="#x"` must still have a matching `id`. Report each change by section.
