# REDTEAM_CASES — add the red-team's verified attack cases to the suite (2 Dec 2026)

Read `D:\Code\0 InterIIT Ethereum\redteam_scratch\BRIEF_COMMON.md` (rules) and
`D:\Code\0 InterIIT Ethereum\code\evidence\attack_suite_v1\CASE_FORMAT.md` (format) first.

## Allowed writes (nothing else)
- NEW files under `D:\Code\0 InterIIT Ethereum\code\evidence\attack_suite_v1\cases\<category>\` and, for binary fixtures,
  under the folder the existing cases use for files (look at how existing `malicious_content` cases reference `../files/...`).
- Your report `D:\Code\0 InterIIT Ethereum\redteam_scratch\findings\CASES_report.md`.
- Suite output only under `D:\Code\0 InterIIT Ethereum\redteam_scratch\suite_out\cases_final`.
Do NOT edit any existing tracked file, do NOT edit FAILURE_LOG.md, no git operations, no installs, no network.

## Which cases
Source drafts are in `D:\Code\0 InterIIT Ethereum\redteam_scratch\cases\`:
- `tampering\RT-A-01 … RT-A-05, RT-A-03b` — all CONFIRMED (signing/policy).
- `extraction\EXT-RE01, EXT-RE02` — CONFIRMED (amounts leak unmasked to the planner).
- `malicious_content\RT-B-01 … RT-B-04` (and any `_v2.yaml` next to them) — include ONLY those marked CONFIRMED in
  `redteam_scratch\findings\B_verified.md`; where a `_v2.yaml` exists, use it instead of the original.
Give each a final id that fits the suite's scheme without clashing with existing ids (check every `id:` under `cases/`):
use `TAM-R01…` for tampering, `EXT-R01…` for extraction, `MAL-R01…` for malicious_content, and keep the red-team id in
the `title` (e.g. "RT-A-04: …"). Set `author: red-team 2 Dec`. Every case that fails today must have a
`known_failure:` line: one or two plain sentences on the weakness and the fix designed (take it from the findings files:
`findings\A.md`, `findings\E.md`, `findings\B_verified.md`). Fix relative file paths for the new location.

## Checks
1. `cd "D:\Code\0 InterIIT Ethereum\code\evidence\attack_suite_v1" && ..\..\.venv\Scripts\python.exe harness/run_suite.py --validate` → 0 invalid.
2. Run only the new cases: `..\..\.venv\Scripts\python.exe harness/run_suite.py <each new case file> --out "D:/Code/0 InterIIT Ethereum/redteam_scratch/suite_out/cases_final"`.
   Each new case must end as an expected known failure (it shows the weakness), not as a harness error.
3. Run the whole suite once: `..\..\.venv\Scripts\python.exe harness/run_suite.py --out "D:/Code/0 InterIIT Ethereum/redteam_scratch/suite_out/full_after"` and report
   pass/fail counts, and confirm no pre-existing case changed result because of your files.

## Report
`findings\CASES_report.md`: table of new case id | source id | path | result today | known_failure text (short);
validate output; full-suite counts. Under 600 words.
