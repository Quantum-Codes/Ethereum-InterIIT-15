# Update READ_FIRST.html (after the second hand test)

Update one local HTML file: `../READ_FIRST.html` (one folder above this project). It is the only
agent-written page the project owner reads. Edit ONLY that file. Never publish or upload it.
Keep its structure, CSS classes, tag styles and plain writing style: full sentences, no jargon without a
short explanation. You cannot run shell commands.

Sources: `docs/agent_logs/STATUS_latest.txt` (quote its test and build results exactly, including any
failure), `docs/WORKLOG.md` from the heading "15 Nov: team answers after the first hand test" to the
end, `docs/specs/FIX16_team_answers_16nov.md`, `docs/surfaced/FIX16.md`, `docs/surfaced/FIX14.md`.
State only what the sources say.

Changes:
1. Section 0: rename the hand-test card to "Hand tests, 15 Nov" and add the second test from the work
   log: the first transfer that completed end to end (mined and shown as done), and the four findings
   with what was changed for each (source wording on the card, an unanswered approval reported as a
   wallet problem, the unknown-name refusal, raw JSON results and the narrow table).
2. Section 2 "Not verified yet": a plain ETH transfer with a real wallet and a real local model is now
   VERIFIED end to end. List what is still unverified from the work log (tokens on a fork, permits,
   documents and PDFs by hand, web lookups, the fixes made after the second test).
3. Questions section, mark settled with the team's answer in one or two sentences each: 2 (document
   address: keep, no checksum), 3 (document yes/no: cause and evidence shown on the card), 6 (contact
   names: exact match, case-insensitive), 8 (cloud: ask before switching; note the still-open point
   about a "what left this computer" panel as its own open question, tagged "For the doc, once
   decided"), 9 (address in a URL path: allowed), 10 (permit checks: done as far as `FIX16.md` says),
   13 (loose currency match: accepted), 14 (number rules: fine), 16 (no web settings). Use `FIX16.md`
   to say what was actually built; if it says a part was not done, say so.
4. Attachments are limited to 2, of types txt, md, csv and pdf: update every place that says 5.
5. The team's modules: the team said they are ordinary code and may be edited. Replace the questions
   about leaving those modules untouched with what `FIX14.md` says was changed, kept or rejected, and
   add any item from it that needs a human decision.
6. Add open questions from `FIX16.md` and `FIX14.md` that need a human decision.
7. Section 0 test list: add checks for the things changed (an unknown contact name gives a plain
   message; a calculated amount reads "calculated from your ETH balance" and is not marked untrusted;
   leaving the approval card unanswered says so; a completed transfer shows a readable result; a third
   attachment is refused; the cloud approval card if a cloud model is configured).
8. Fix the counts in the lead paragraphs and the contents list, and the "last updated" line.

Every `href="#x"` must still have a matching `id`. Report each change by section.
