# What is left before submission (updated 30 Nov 2026)

Written by the code session from READ_FIRST.html, `docs/submission/TODO_FOR_CODE.md`,
`docs/PENDING_FIX37_38.md` and the git log. Product state (30 Nov): 1142 tests pass (2 zk-API
ticket tests fail on a Windows file-permission check), page builds, attack suite has only its 3
known failures (MAL-006, TAM-008, TAM-009).

Dates: Code freeze: end of 1 Dec 2026 (tag the commit). Submission: end of 5 Dec 2026.

## 1. Product code still to build, then FREEZE (full detail: docs/FIXES_TO_BUILD.md)
All build items are DONE:
- FIX37 (`b938809`): done.
- T2 run record ("Save run record" in the What left panel): done.
- `guard_egress`: deleted in FIX38 (`e3b2fc8`).
- Rule D3 removed (F9, `ff7390d`): done.
- Whole-ETH gas reserve (F10, `d97edf9`): done.
- FIX38 switches (`e3b2fc8` / `2eb71a9`): done.
- T9 zk-API (`79b52ad`, `9505eb3`): done.
- Later work landed: FIX39 to FIX42 (FIX42 = ENS names resolved in code, `ens_resolve` tool removed,
  Address book tab, merged `f1f37c5`), Sepolia Aave/SushiSwap/Universal Router/test USDT and DAI
  (`3b072a2`), one settings file for Anvil and Sepolia (`1f8f9c4`), PIN screen.

Still open:
- Freeze tag: not set yet (tag the commit at code freeze).
- Local/cloud threshold: set to 5 for now; remake and rerun after the freeze.
- 0.5B remover wiring: still undecided.
- (Dropped 18 Nov: spending caps across requests. DeBERTa injection classifier is not in the product.)
Then: freeze = tag the commit; only bug fixes from hand testing afterwards. Exception: the UI revamp lands
right after the tag (look only), then hand tests and the demo on that build.

## 2. Benchmarks

All benchmarks start AFTER the freeze.

> **29 Nov: ALL planner and attack-suite model results are invalidated.** FIX39 (chat messages, contact
> questions via a `check_registry` leaf, explanations via `websearch` text) and FIX40 (optional `show` flag
> on plan nodes) changed the planner prompt, the planner's turn validation and the node shape. FIX42 also
> changed the planner prompts (no `ens_resolve`; see `docs/surfaced/FIX42.md`). Every planner bench (v3,
> v3.1 retry, v3.2 DRY, small models) and the attack-suite model runs must be rebuilt with the new prompt,
> `show` added to `dag.gbnf` / `dag.schema.json`, updated reference plans, and rerun after the freeze
> (list of bench changes: `docs/surfaced/FIX40.md`). Fixed-plan attack cases are unaffected (checked).
| Bench | State | Needs |
|---|---|---|
| Attack suite v1 (now ~120 cases) | model cases invalidated | rebuild with the new prompt and rerun the 66 model cases after the freeze. No classifier variant. |
| Planner bench v3 (rescored, behaviour judge) | invalidated | rebuild with the new prompt and rerun after the freeze |
| Planner retry bench v3.1 | invalidated | rebuild with the new prompt and rerun after the freeze |
| Remover bench v2 | DONE | results in `bench/remover_bench_v2_results_20nov/` |
| Document reader bench B1 | DONE | results in `bench/document_reader_bench_v1/results/`; stays as the old run |
| Injection classifier bench | dropped | DeBERTa is not in the product or the ablation |
| "What each protection stops" (all switches) | FIX38 switches exist | run after the freeze |
| Local/cloud threshold (5) | set to 5 for now | remake and rerun after the freeze |
| Resource usage R2 | not reported | time, RAM/VRAM, sizes per task on the laptop |
| Conversation designs | blocked (no design switch) | only design B runs today |

## 3. End-term report
Inputs: `bench/attack_suite_v1_results_16nov/CONCLUSIONS.md`, FIX27/FIX28 comparisons in
`evidence/attack_suite_v1/results/`, planner bench rescoring, D1-D4 hand-outs. Not started as one document.

## 4. Testing and checking README claims
- Hand-test FIX24 to FIX36 with real MetaMask (none tried by hand): preview, under-limit signing,
  dropdowns, remote RPC + Helios, SushiSwap, Sepolia, escaped `<` `>`, search-name question.
- Hand-test new items with MetaMask on Sepolia: Aave approve, small SushiSwap swap, USDT approve,
  ENS send, Address book tab, PIN screen, Anvil/Sepolia network switch.
- R1 clean-laptop install from the README; R3 mainnet-fork hand test.
- Walk every README claim and link each to a test or result file (evidence session's final pass).

## 5. Docs for hand-over
READ_FIRST sections 0-2 are still stale (still say 832 tests; now 1142); section E partly stale.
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
