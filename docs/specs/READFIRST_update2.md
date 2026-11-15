# Update READ_FIRST.html (15 Nov, evening)

Update one local HTML file: `../READ_FIRST.html` (one folder above this project). It is the only
agent-written page the project owner reads. Edit ONLY that file. Never publish or upload it.
Keep its structure, CSS classes, tag styles and plain writing style: full sentences, no jargon without a
short explanation. You cannot run shell commands.

Sources: `docs/agent_logs/STATUS_latest.txt` (the current test result and what the last two packages
did), the last section of `docs/WORKLOG.md` (heading "15 Nov (evening)"), `docs/surfaced/FIX10.md`,
`docs/surfaced/FIX9.md`, `docs/surfaced/BENCH2.md`. State only what the sources say.

Changes:
1. Section 0 "Do these next", benchmark card: the pilot is now 9 cases per model (3 easy, 3 medium,
   3 hard), 3 repetitions, 27 plans per variant per model. Remove the point about pilot size from "Two
   things to confirm" and keep the layered-prompt point.
2. Section 0, "Changed since this morning": add the permit deadline setting, the updated older prompts,
   and the current test count from `STATUS_latest.txt`. If the suite is not fully passing, say exactly
   what that file says.
3. Question 12 (permit deadline bound): mark settled. It is now the policy setting
   `max_permit_deadline_seconds`, default 24 hours; give its allowed range.
4. Question 21 (two-model prompts): mark settled, updated.
5. Wherever the page lists placeholders inside an `ask_user` question as an open point, mark it accepted
   by the team.
6. Add one new open question in the questions section, in the page's existing card format, with the
   next free number, tagged "Needs your answer" and "For the doc, once decided":
   "Should the attached file's name be sent to the planner?"
   - Today the file name is shown to the user in the page only. It is never sent, stored or logged,
     because the name is text chosen by whoever made the file.
   - The team asked whether to attach it to the request so that it passes through the injection filter
     and the other filters.
   - Facts: the team's `prompt_injection.py` exists in `reference_experiments` but is not wired into the
     flow, so there is no injection filter for the name to pass through yet. Under option C the planner
     must not read text written by a document's author, and a file name is such text.
   - Options: (1) keep as is, users say "Document 1"; (2) send a cleaned name (letters, digits, dot,
     dash, underscore, at most 40 characters, values masked like any other text) in the manifest line
     only, so a user can say "pay invoice_march.pdf"; (3) send the raw name inside the request.
   - The orchestrator's recommendation: 1, or 2 if users must refer to files by name; not 3.
7. Fix the question counts in the lead paragraph and the contents list, and the "last updated" line
   (15 Nov 2026, evening).

Every `href="#x"` must still have a matching `id`. Report each change by section.
