# AGENTS.md — Repository Guide (Updated 2 Dec 2026, synced through `50812cb`, `FIX57`–`FIX84`, `FIX83` (`FL-048`/`051`/`056`/`093` fixed, leaving only 4 open rows `FL-031(a)`, `FL-091`, `FL-092`, `FL-094` in `FAILURE_LOG.md`), `FIX84` (pinned `requirements.txt`, `requirements.lock.txt`, `H-6` closed, loopback `llama-server` connection-refused hint), `HANDTEST_FIX65_66_80_82.md`, `a9aa9aa` (`doc_search` leaf `yes_no` -> `'no'`), and 195 runnable attack-suite cases)

An access layer between an AI model and an EIP-6963 Ethereum extension wallet.

## Centralized Documentation (`docs/`)

All live documentation is centralized inside `docs/` (see [docs/INDEX.md](docs/INDEX.md)):
- **`docs/submission/`** — Clean, publication-ready submission docs (`README.md`, `components.md`, `failure_analysis.md`, `THREAT_MODEL.md`, `PDF_REPORT_MASTER.md`). **Zero institutional names, teammate usernames, or local paths.**
- **`docs/team_lead/`** — Team lead dashboard & planning (`READ_FIRST.html`, `SUBMISSION_STATUS_AND_PLAN.md`, `DECISIONS_AND_RULINGS.md`, `ZKAPI_TECHNICAL_REFERENCE.md`). Internal working docs; exclude from clean submission repo.
- **`docs/agent_anchors/`** — Engineering references (`CODEBASE_AND_MODULES.md`, `BRIDGE_AND_PROTOCOLS.md`, `ARCHITECTURE_DRIFT.md`, `DEEPCHECK_REFERENCE.md`, `TESTING_AND_BENCH_GUIDE.md`). Internal working docs.

Historical logs and archives (`docs/WORKLOG.md`, `docs/specs/`, `docs/surfaced/`, `docs/agent_logs/`, `docs/audit/`, `docs/review/`, `docs/submission_archive_18nov/`, `docs/report_evidence/`, `docs/project_docs/`, `docs/gap_check/`, `docs/research/`, `bench/`, `reference_experiments/`) are preserved untouched for traceability and design comparisons.

## Freeze & Submission Rules (1 Dec 2026)

1. **Code freeze:** End of **2 Dec 2026** (`freeze-2026-12-02`). After the tag, only benchmarks, docs, look-only UI polish, and fixes for hand-test bugs breaking honest requests. Any unbuilt fix becomes a documented weakness with its theoretical protection in `docs/submission/failure_analysis.md`.
2. **Work stops:** End of **4 Dec 2026**; **submission deadline:** End of **5 Dec 2026** (fresh private GitHub repo `<team_code>_endterm_submission`, clean commit history, neutral author names, strict anonymity scrub).
3. **Failure logging:** Log every finding with a case file in `evidence/attack_suite_v1/cases/<category>/` (`CASE_FORMAT.md`) and one row in `evidence/FAILURE_LOG.md` (`FL-001`–`FL-096`+).

## Checks to Run After Every Change (from repo root)

```powershell
.venv/Scripts/python.exe -m pytest -q --tb=short
npm --prefix web run build
cd evidence/attack_suite_v1 && ..\..\.venv\Scripts\python.exe harness/run_suite.py --validate && ..\..\.venv\Scripts\python.exe harness/run_suite.py --out results/scratch
```

## Security & Hygiene Rules

- Never commit real private keys, seed phrases, `.pin.key`, `.env`, `.zkapi_tickets.json`, `approvals_record.json`, OS keystore secrets, or API keys (Anvil test keys only).
- Never publish internal project documents online.
- Never allow institutional names, teammate usernames, or local `C:\Users` / `/home/` paths in `docs/submission/` or the submission repository.
