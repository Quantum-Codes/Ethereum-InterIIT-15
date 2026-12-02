# REDTEAM_VERIFY_H — verify the fresh-machine / demo findings (2 Dec 2026)

Read `D:\Code\0 InterIIT Ethereum\redteam_scratch\BRIEF_COMMON.md` first (rules: read-only on tracked repo files, no git
operations, Python only via `D:\Code\0 InterIIT Ethereum\code\.venv\Scripts\python.exe`, local only). Do NOT run
`npm run build` (it writes into the repo).

You are a skeptical VERIFIER of `redteam_scratch\findings\H.md` (H-1..H-6) and of three local-leakage / UI items.
1. H-1 (PDF glyph-swap invoice paid when OCR is absent or turned off, silently): find the switch/condition in
   `tools/doc_search.py`, `visibility/ocr.py`, settings (`core/policy_config.py`, `app/session.py`); is it fail-open by
   design and documented (README ~line 445)? Is the user told on the card or in a banner? Can a judge's fresh machine hit it
   by default (are OCR models shipped in the package)? Reproduce with the existing case for the glyph-remap attack
   (`code/evidence/attack_suite_v1/cases/malicious_content/` grep MAL-018) by forcing OCR unavailable in a scratch script.
2. H-2 (`examples/app_settings.json` planner_mode cloud vs docs saying local default): quote both.
3. H-3 (NoInternetOverlay blocks the UI offline): read `web/src/components/NoInternetOverlay.tsx`; does it trigger on
   `navigator.onLine` only? Would a judge with Tor-only or a captive network see it?
4. H-4 (attack suite not reproducible from README): try the README steps literally; list the gaps.
5. H-5 (local paths, names, institute name in shipped files): re-run the grep on `git ls-files` output (read-only git is
   fine) and list file:line hits. Do NOT paste personal names into your output: write "<name>" and give file:line only.
6. Also verify G-1 note: tracked run records under `code/evidence/browser_tests_20261201/logs/run_records/` and
   `docs/surfaced/HANDTEST_FIX63.md`/`HANDTEST_FIX64.md` contain non-Anvil wallet addresses (list file:line; the
   ten Anvil addresses are 0xf39F…, 0x7099…, 0x3C44…, 0x90F7…, 0x15d3…, 0x9965…, 0x976E…, 0x14dC…, 0x2361…, 0xa0Ee…).

Write `D:\Code\0 InterIIT Ethereum\redteam_scratch\findings\H_verified.md`: per item verdict CONFIRMED / PLAUSIBLE /
REJECTED, file:line, severity, judge-demo impact (one line), and minimal fix. Under 1200 words.
