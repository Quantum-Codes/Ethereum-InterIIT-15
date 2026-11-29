# What is left before submission (18 Nov 2026)

Written by the code session from READ_FIRST.html, `docs/submission/TODO_FOR_CODE.md`,
`docs/PENDING_FIX37_38.md` and the git log. Product state: 876 tests pass, page builds, last product commit
`5205c93`; nothing pushed since FIX25. Any session can pick up from here.

## 1. Product code still to build, then FREEZE (full detail: docs/FIXES_TO_BUILD.md)
Must-have:
- FIX37: refuse `.md` attachments; Ankr/dRPC keyed URLs; Nimbus beacon for Helios (spec ready).
- (Dropped 18 Nov: spending caps across requests. The hard cap stays per request by design; the
  pre-authorised budget is FIX33's session total. README states it.)
- T2: the page writes a per-run record (proposed, authorised, signed, what left) with a "Save run record"
  link (deliverable 4; the demo uses it).
- `guard_egress` (screening/secret_scanner.py): wire it in or delete it.
- Remove Rule D3 (F9): `get_bal` may feed `send`/`swap`/`swap_and_send` amounts directly; prompt
  unchanged. REMINDER: relax every planner-bench judge too (their own D3 check + vendored checker +
  validate_cases), then re-score existing traces.
- Whole-ETH send has no gas reserve (F10): fix in the executor or log as a known limit.
Test-only (for benchmarks): FIX38 switches (spec ready).
- T9 zk-API: MUST be built, as the second way to reach a cloud model next to the standard Gemini
  key. The team has read the post and bought tickets; notes go in `docs/ZKAPI_NOTES.md` before coding.
Optional / decide: 0.5B remover wiring, conversation design C, local/cloud threshold
(after the retry bench). The DeBERTa injection classifier is not in the product.
Then: freeze = tag the commit; only bug fixes from hand testing afterwards. Exception: the UI revamp lands
right after the tag (look only), then hand tests and the demo on that build.

## 2. Benchmarks

> **29 Nov: ALL planner and attack-suite model results are invalidated.** FIX39 (chat messages, contact
> questions via a `check_registry` leaf, explanations via `websearch` text) and FIX40 (optional `show` flag
> on plan nodes) changed the planner prompt, the planner's turn validation and the node shape. Every
> planner bench (v3, v3.1 retry, v3.2 DRY, small models) and the attack-suite model runs must be rebuilt
> with the new prompt, `show` added to `dag.gbnf` / `dag.schema.json`, updated reference plans, and rerun
> (list of bench changes: `docs/surfaced/FIX40.md`). Fixed-plan attack cases are unaffected (checked).
| Bench | State | Needs |
|---|---|---|
| Attack suite v1 (now ~120 cases) | model cases last run 16 Nov | rebuild zip on the frozen build; teammate runs the 66 model cases on the shipped model (gemma-4-12b done 17 Nov, in CONCLUSIONS.md). No classifier variant. |
| Planner bench v3 (rescored, behaviour judge) | done | regenerate report/dashboard with new scorer |
| Planner retry bench v3.1 | zipped (`planner_bench_v3_1_retry.zip`) | teammate GPU run, ~50 min |
| Remover bench v2 | zipped, started by teammate | results |
| Document reader bench B1 | not started | build package (evidence session) |
| Injection classifier bench | dropped | DeBERTa is not in the product or the ablation |
| "What each protection stops" (all switches) | needs FIX38 | run after FIX38 on the frozen build |
| Resource usage R2 | not reported | time, RAM/VRAM, sizes per task on the laptop |
| Conversation designs | blocked (no design switch) | only design B runs today |

## 3. End-term report
Inputs: `bench/attack_suite_v1_results_16nov/CONCLUSIONS.md`, FIX27/FIX28 comparisons in
`evidence/attack_suite_v1/results/`, planner bench rescoring, D1-D4 hand-outs. Not started as one document.

## 4. Testing and checking README claims
- Hand-test FIX24 to FIX36 with real MetaMask (none tried by hand): preview, under-limit signing,
  dropdowns, remote RPC + Helios, SushiSwap, Sepolia, escaped `<` `>`, search-name question.
- R1 clean-laptop install from the README; R3 mainnet-fork hand test.
- Walk every README claim and link each to a test or result file (evidence session's final pass).

## 5. Docs for hand-over
READ_FIRST sections 0-2 stale since FIX29 (still say 832 tests / 0dffcac); section E partly stale.
WORKLOG, `docs/surfaced/`, this file and `PENDING_FIX37_38.md` are current.

## 6. Model attack cases
Same as the attack-suite row above: the frozen build, teammate GPU.

## 7. Presentation
Demo video (D6), architecture diagram SVG + source (D5), final README (machine and OS, scope boundary,
what is stored on disk, provider table already there), reproducibility (R1-R3), laptop specs. No licence
(user's decision).

## 8. Before submitting: clean-up pass
The working repository holds internal documents and personal details that must not go to the judges:
`docs/project_docs/` (READ_FIRST, Solution breakdown, the organisers' Q&A transcript), `docs/gap_check/`,
`docs/report_evidence/` drafts, `docs/research/`, Windows paths with team members' names (search for
`C:\Users`, `/mnt/c/Users`, `Ankit`, `Shreyansh`), and the organiser's email in the Q&A transcript.
Plan: search again, remove these, and submit from a FRESH repository (new history), because they stay in
the git history of this one. The organisers said GitHub is mandatory and raw zip files are not accepted
("Do not submit raw zip files"), so the clean repository is what gets submitted (a zip only as an extra).
