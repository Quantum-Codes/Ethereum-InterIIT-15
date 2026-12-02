# REDTEAM_FIX_REVIEW — review the merged FIX71–78 diff (read-only, 2 Dec 2026)

Read `docs/specs/FIX71_78_COMMON.md`, the eight specs `docs/specs/FIX71_*.md … FIX78_*.md`, and the builders' reports
`docs/surfaced/FIX71.md … FIX78.md`. The merged diff is `git diff 29572f6..HEAD -- src web/src examples requirements.txt`
in `D:\Code\0 InterIIT Ethereum\code` (read-only git commands only; edit nothing in the repo).

For each FIX, check:
1. Does the code actually fix each red-team ID as the spec says (re-run the original repro where cheap:
   `D:\Code\0 InterIIT Ethereum\redteam_scratch\repro\<letter>\`; Python via `code\.venv\Scripts\python.exe`, loopback only)?
2. Over-eager fixes that would refuse honest requests in a judge demo. Try, with `front.tagger.tag_request`, the plan check
   and the visibility filters directly: "swap 0.01 ETH for USDC", "pay Bob 10 USDC using my ETH", "send 5 USDC to Alice
   on 3 Dec at 10:30", "send 2 USDC to Alice and 3 USDC to Bob", an invoice with an accented name (Zoë, José), an HTML
   page with `<u>` underlines and table borders, a PDF with underlined Base-14 text, contact names like "Mom" and "Dr. Lee".
3. Interactions between branches that merged without conflicts but may clash (session.py edited by FIX74, 75, 76, 77;
   egress.py by FIX74 vs secret scanner by FIX76; tagger masking (FIX76) vs the auto-approve `calculated` flag (FIX71)).
4. Security regressions: any new path that sends something outside Tor, any new unscrubbed log line, any check removed.
Write `D:\Code\0 InterIIT Ethereum\redteam_scratch\findings\FIX_REVIEW.md`: per FIX a verdict (OK / ISSUE), each issue with
file:line, a concrete failing input, severity, and the smallest fix. Under 1200 words. Prefer real issues over style notes.
