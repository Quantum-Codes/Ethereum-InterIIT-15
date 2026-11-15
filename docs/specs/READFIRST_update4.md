# Update READ_FIRST.html (15 Nov, late)

Update one local HTML file: `../READ_FIRST.html` (one folder above this project). It is the only
agent-written page the project owner reads. Edit ONLY that file. Never publish or upload it.
Keep its structure, CSS classes, tag styles and plain writing style: full sentences, no jargon without a
short explanation. You cannot run shell commands.

Sources: `docs/agent_logs/STATUS_latest.txt` (current test and build results; quote its numbers exactly,
including any failure), the last section of `docs/WORKLOG.md` (heading "15 Nov (late)"),
`docs/surfaced/FIX11.md` (read it again: it gained sections after your last update),
`docs/surfaced/FIX13.md`. State only what the sources say.

Changes:
1. Everywhere the page gives the test result, use the one in `STATUS_latest.txt`. Remove any statement
   that three tests fail if that file shows the suite passing.
2. Section 0, benchmark card:
   - Say plainly that `planner_bench_v2.zip` was rebuilt because the first two zips were written with
     Windows path separators and would not unpack correctly on Linux or macOS; the contents were the
     same; the current zip was unpacked into a fresh folder and its validator passed there. A run that
     already started on Windows from the earlier zip does not need restarting.
   - The package has 18 seed cases.
3. Section 0, "Changed since this morning": add the reader switch from `FIX13.md` (what the user sees,
   the default, the warning, what the cloud model then receives).
4. Section 0, test list: add "if a cloud model is configured, switch the reader to Cloud model: the
   warning appears before Run, and the choice resets afterwards".
5. Questions section: add or update open questions for these items from `FIX11.md`, each in the page's
   card format, and tag as "For the doc, once decided" the ones marked (doc):
   - (doc) The team's injection screening applies its English-vocabulary and language checks to
     documents and web pages only, not to typed or pasted text, because short requests full of token
     names failed them. All other stages run on everything.
   - (doc) Short or terse real documents may be refused as "not English": the team module's word list
     lacks common business words such as "invoice" and "payee", and its language detector misjudges
     snippets of 25 to 40 characters. The module was left exactly as the team wrote it. Decision needed
     from the module's author: tune it, or accept.
   - The model-based injection classifier is off unless a local model folder is configured; the page
     says so once per run.
   - `set_vocab` in the team's module replaces its word list instead of extending it; the adapter works
     around this. The author may want to fix the module.
   - A plan containing any `<...>` text that is not a known placeholder is now rejected by the team's
     placeholder validator.
   - Anything else in `FIX11.md` sections 2 and 5, and in `FIX13.md`, that needs a human decision.
   Do not duplicate a question that already exists; update it.
6. Fix the counts in the lead paragraphs and the contents list, and the "last updated" line
   (15 Nov 2026, late).

Every `href="#x"` must still have a matching `id`. Report each change by section.
