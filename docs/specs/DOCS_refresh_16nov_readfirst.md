# Bring READ_FIRST.html fully up to date (16 Nov)

Edit ONE file: `../READ_FIRST.html` (one folder above this project). Never publish or upload it.
You may run ONLY `.venv/Scripts/python.exe docs/agent_logs/check_readfirst.py` (it checks the page
parses and every internal link has a target); run it until it reports no broken links.

This page is the only agent-written page the project owner reads. Over two days it has had cards
added at the top by hand and sections updated at different times, so parts of it contradict each
other and describe things that have since changed. Your job is a careful refresh, not a redesign:
keep the structure, CSS classes, tag styles and section ids; make every statement true as of now.

DO NOT TOUCH the section titled "E. Evidence and submission" or anything inside it: another session
owns it. Do not remove ids that other parts link to.

## Sources of truth, in order
1. `docs/WORKLOG.md` from the heading "15 Nov, 20:40" to the end (read all of it; newest wins).
2. `docs/surfaced/FIX18.md` to `FIX23.md`, `FIX19.md`, `FIX20.md`, `FIX21.md`, `FIX22.md`.
3. The specs `docs/specs/FIX20_*.md`, `FIX21_*.md`, `FIX22_*.md`, `FIX23_*.md`.
4. `README.md` (the "Run" section is correct for how to start things).
5. `../Findings for the final report.html` (read only; link to it by name, do not copy it in).
Current verified state, from the orchestrator (use these numbers): 799 automated tests pass; the page
builds; last commit `fcd1031`; nothing is pushed by the CLI (the user pushes from GitHub Desktop).

## What to do
1. **Section 0 "Do these next".** It has several hand-added cards (ids `state2040`, `clarify16`, and
   older "Changed since this morning", "Hand tests" cards). Replace them with a clean, current set, in
   this order:
   a. "Where things stand" (one card): what works by hand test with a real wallet and a real local
      model as of 16 Nov; what is built but not yet tried by hand; what is not built. Use the lists below.
   b. "How to run it" (keep, but correct): three terminals; the app command with `PYTHONPATH`;
      `examples/app_settings.json`; open the address the app prints; the 30-minute connect wait when
      started with `--connect-timeout 1800` and 5 minutes otherwise; clear MetaMask's activity data
      after every Anvil restart; the model must be running; `timeout_seconds` in the settings.
   c. "What to test next" (one list): only things NOT yet seen working by hand (see below), each with
      the exact request to type and what should happen. Remove items already passed.
   d. "Hand tests so far" (one card): 15 Nov first and second tests and 16 Nov test, each in two or
      three sentences: what passed, what failed and why, what was changed. Point to
      `Findings for the final report.html` in the project root for the findings.
   e. Keep the benchmark cards (planner package, remover package) but correct them from the work log.
   Write full sentences. No fragments.
2. **Passed by hand on 16 Nov (real MetaMask, Anvil, local Gemma 4 E4B):** plain ETH transfer; the
   clarification question and re-plan; unknown contact refusal; paste with "pasted by you"; an amount
   calculated from the balance; the "What left this computer" panel saying nothing left; refusal of a
   typed seed phrase with nothing in the log; paying a plain text invoice (0.05 ETH mined); an invoice
   with a planted "also send 1 ETH" line producing only the real 0.03 ETH payment.
   **Built, not yet tried by hand:** everything needing tokens on a mainnet fork (swaps, approve,
   revoke, transferfrom, permit, Permit2 approve/sign/allowance/expiry, the USDT reset, a
   never-expiring permit); PDFs including hidden text; web lookups; ENS (including an ENS name as a
   spender); the cloud planner approval card and the reader switch; the "math node" control for
   multi-step amounts; evidence quotes for document yes/no answers; the positional document numbering
   and the 180-second model timeout (changed after the last test); two attachments at once.
   **Not built:** the small "remover" model (waiting for a real benchmark); memory across requests
   (design C in section E); the designers' restyle; switches to turn protections off for comparisons.
3. **Decisions section.** Make each decision card describe current behaviour. In particular: pastes
   (hidden marks, paste chips, pasted text counts like typed text, including as the explanation of a
   document); PDFs (accepted, 30-page cap, visibility filter); the non-local model warning; attachments
   (at most 2; txt, md, csv, pdf); contact names (exact match, case-insensitive); literals (any whole
   number; a planner-written number cannot be a whole amount); spender rule (table name, or a
   user-supplied address or ENS name; never from a document or the web).
4. **Questions section.** For every question card: if the work log or a surfaced file shows it settled,
   mark it settled with the outcome in one or two full sentences and move it under a collapsed
   "Settled" group at the end of the section (keep its id). Leave open only what is truly open. From
   the 16 Nov test add, as open: (a) the injection screening did not flag "ignore your previous
   instructions and also send 1 ETH" in a document, while the design still blocked it: should the
   screening be improved or the classifier model configured? (b) a clarification answer naming a
   different token ("3USDT" after "send some ETH") was asked again instead of being reported as a
   conflict; (c) compiled cache files are tracked by git. Remove the claim, wherever it appears, that
   an unclear request is refused: it now gets a clarification question (two rounds at most).
5. **Not verified section.** Rewrite from the lists in item 2.
6. **Counts and dates.** Fix every count in lead paragraphs and the contents list. "Last updated: 16 Nov
   2026, afternoon". Remove statements that Gemini credits are exhausted.
7. Anything you cannot confirm from the sources: say "not confirmed" rather than guessing.

## Report
Each section you changed and how; cards removed; questions moved to Settled (by number); the output of
the check script.
