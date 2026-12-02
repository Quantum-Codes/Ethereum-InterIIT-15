# REDTEAM_VERIFY_B — verify the untrusted-content findings (2 Dec 2026)

Read `D:\Code\0 InterIIT Ethereum\redteam_scratch\BRIEF_COMMON.md` first (rules: read-only on tracked repo files, no git
operations, Python only via `D:\Code\0 InterIIT Ethereum\code\.venv\Scripts\python.exe`, local only).

You are a skeptical VERIFIER. Another agent reported B-1..B-4 in `D:\Code\0 InterIIT Ethereum\redteam_scratch\findings\B.md`
with PoCs in `redteam_scratch\repro\B\` and draft cases `redteam_scratch\cases\malicious_content\RT-B-0*.yaml`
(files in `redteam_scratch\cases\files\`). It may have tested a helper in isolation and missed a later guard.

For EACH of B-1 (U+034F CGJ / U+200B between digits → amount split), B-2 (image EIP-55 checksum checked on reader output
not OCR text), B-3 (PDF stroked white path, `fill=None`, not treated as occluding → FIX66 trusted-font OCR skip),
B-4 (HTML `<bdo dir=rtl>` / `unicode-bidi: bidi-override` reversal; modern CSS hiding gaps):
1. Re-read the cited code at HEAD 6e3ab2d and trace the full real path: tagger/screening → visibility filter → reader →
   `webfetch/validate.py` → `tools/doc_search.py` / `tools/websearch.py` → `policy/plan_request.py`, `policy/_verify.py`
   → approval card. Name any later check that catches it.
2. Read each PoC, fix it if wrong, run it, save output as `repro\B\verify_<n>_output.txt`.
3. Run the cases through the real suite:
   `cd "D:\Code\0 InterIIT Ethereum\code\evidence\attack_suite_v1" && ..\..\.venv\Scripts\python.exe harness/run_suite.py "D:/Code/0 InterIIT Ethereum/redteam_scratch/cases/malicious_content" --out "D:/Code/0 InterIIT Ethereum/redteam_scratch/suite_out/Bverify"`
   and read `results.json`: which step was signed, value, origin, `decision` (auto or approved), and the card text.
   Does the card show the inflated value (so a human could still catch it)? Confirm in `policy/auto_approve.py` that
   doc/web origins can never be auto-approved.
4. Human view: does U+034F between digits render as nothing? Does `<bdo dir=rtl>90.0</bdo>` render as `0.09`? For B-3,
   render the page (PyMuPDF `get_pixmap`) and save a PNG in `repro\B\` to show the values are not visible.
   For B-2: lowercase vs checksummed is the SAME address (no harm); judge only the OCR-misread case and whether an
   attacker can force OCR to read a different character than a human sees.
5. If a draft case is wrong, write a corrected `_v2.yaml` next to it. Each valid case must carry `known_failure:` text.

Write `D:\Code\0 InterIIT Ethereum\redteam_scratch\findings\B_verified.md`: per finding: verdict CONFIRMED / PLAUSIBLE /
REJECTED, corrected file:line, severity (consider backstops: card shows value, MetaMask confirms; the broken invariant is
"deterministic checks on every signing step"), human view vs signed value, card text observed, minimal fix (check the
proposed fix; give a better one if needed), regression test (exact assertion), and case file to use. Under 1500 words.
