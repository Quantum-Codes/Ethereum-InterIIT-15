# Update READ_FIRST.html (15 Nov, after the first hand test)

Update one local HTML file: `../READ_FIRST.html` (one folder above this project). It is the only
agent-written page the project owner reads. Edit ONLY that file. Never publish or upload it.
Keep its structure, CSS classes, tag styles and plain writing style: full sentences, no jargon without a
short explanation. You cannot run shell commands.

Sources: `docs/agent_logs/STATUS_latest.txt` (current test and build results; quote its numbers exactly,
including any failure), the section "15 Nov: first hand test" at the end of `docs/WORKLOG.md`,
`docs/surfaced/FIX15.md`. State only what the sources say.

Changes:
1. Section 0, run instructions:
   - The settings file in the app command is now `examples/app_settings.json` (local only). The cloud
     variant is `examples/app_settings.cloud.json`.
   - Add a step, clearly marked as needed EVERY time Anvil is restarted: in MetaMask open Settings,
     Advanced, "Clear activity tab data" for the test account. Explain why in two sentences (the wallet
     remembers the transaction count from the previous chain, sends the next transaction with too high
     a number, and the fresh chain then holds it for ever).
   - Note that MetaMask labels chain 31337 "GoChain Testnet"; that is only a label for the local chain.
2. Section 0: add a card "First hand test, 15 Nov" with what the work log records: what worked
   (wallet connect, tagging, planning by the local model, plan check, approval card with value sources
   and the wallet preview, hand-off to MetaMask, the transaction reaching the chain with the right
   recipient and amount), what went wrong and why (the nonce), and what was changed because of it.
3. Section 2 "Not verified yet": the page with a real wallet is now PARTLY verified; say exactly which
   parts (from the work log) and that a completed, mined transfer has not been seen yet.
4. Decisions and questions:
   - The rule that "1 500" is read as one number: vetoed by the team, removed. Update the question
     about fail-closed number rules and any other place that mentions it.
   - Blocking redirects for model calls: accepted by the team.
   - Paste marks: the box no longer shows them; the page tracks pasted spans and adds the marks when
     sending. Update decision 9 and the test list.
   - The default settings are local only.
5. Add open questions from `FIX15.md` that need a human decision, in the existing card format.
6. Section 0, known behaviour during testing: remove items that are fixed, keep the rest.
7. Fix the counts in the lead paragraphs and the contents list, and the "last updated" line
   (15 Nov 2026, after the first hand test).

Every `href="#x"` must still have a matching `id`. Report each change by section.
