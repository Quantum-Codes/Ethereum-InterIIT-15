# AGENTS.md — Repository Guide (Updated 3 Dec 2026, synced through `7464b67`, `b8048d0` (`FL-107`), `7a03c4c` (Red-Team Round 2 fixes `FL-108`–`FL-136`, remaining P2 limits `FL-137`–`FL-150`), UI polish through `7464b67`, and `210` runnable attack-suite YAML cases (`11` new `RT2-*` cases))

An access layer between an AI model and an EIP-6963 Ethereum extension wallet.

## Repository Layout (submission layout, 3 Dec 2026)

- **`source/`** — the system: `src/` (Python access layer), `web/` (page), `prompts/`, `examples/` (settings, policy, address books, SearXNG), `reference_experiments/`, `requirements*.txt`, `launch.py` (one-command setup and start; downloads go to `%LOCALAPPDATA%\access-layer` or `~/.local/share/access-layer`). The app's `.env` lives in `source/` (next to `examples/`).
- **`tests/`** — `pytest/` (the pytest suite, its `conftest.py` and `fixtures/`), `bench/` (every bench, including `bench/attack_suite_v1/`), `FAILURE_LOG.md`, and `run_all_tests.py` with `test_prompts.json` (every test prompt through the real pipeline with a chosen model).
- **`docs/`** — `README.md`, `components.md`, `failure_analysis.md`, `THREAT_MODEL.md`, `PDF_REPORT_MASTER.md` at the top; internal folders below.

## Centralized Documentation (`docs/`)

All live documentation is centralized inside `docs/` (see [docs/INDEX.md](docs/INDEX.md)):
- **`docs/` top level** — Clean, publication-ready submission docs (`README.md`, `components.md`, `failure_analysis.md`, `THREAT_MODEL.md`, `PDF_REPORT_MASTER.md`). **Zero institutional names, teammate usernames, or local paths.**
- **`docs/team_lead/`** — Team lead dashboard & planning (`READ_FIRST.html`, `SUBMISSION_STATUS_AND_PLAN.md`, `DECISIONS_AND_RULINGS.md`, `ZKAPI_TECHNICAL_REFERENCE.md`). Internal working docs; exclude from clean submission repo.
- **`docs/agent_anchors/`** — Engineering references (`CODEBASE_AND_MODULES.md`, `BRIDGE_AND_PROTOCOLS.md`, `ARCHITECTURE_DRIFT.md`, `DEEPCHECK_REFERENCE.md`, `TESTING_AND_BENCH_GUIDE.md`). Internal working docs.

Historical logs and archives (`docs/WORKLOG.md`, `docs/specs/`, `docs/surfaced/`, `docs/agent_logs/`, `docs/audit/`, `docs/review/`, `docs/submission_archive_18nov/`, `docs/report_evidence/`, `docs/project_docs/`, `docs/gap_check/`, `docs/research/`, `tests/bench/`, `source/reference_experiments/`) are preserved untouched for traceability and design comparisons.

## Freeze & Submission Rules (1 Dec 2026)

1. **Code freeze:** End of **2 Dec 2026** (`freeze-2026-12-02`). After the tag, only benchmarks, docs, look-only UI polish, and fixes for hand-test bugs breaking honest requests. Any unbuilt fix becomes a documented weakness with its theoretical protection in `docs/failure_analysis.md`.
2. **Work stops:** End of **4 Dec 2026**; **submission deadline:** End of **5 Dec 2026** (fresh private GitHub repo `<team_code>_endterm_submission`, clean commit history, neutral author names, strict anonymity scrub).
3. **Failure logging:** Log every finding with a case file in `tests/bench/attack_suite_v1/cases/<category>/` (`CASE_FORMAT.md`) and one row in `tests/FAILURE_LOG.md` (`FL-001`–`FL-096`+).

## Checks to Run After Every Change (from repo root)

```powershell
.venv/Scripts/python.exe -m pytest -q --tb=short
npm --prefix source/web run build
cd tests/bench/attack_suite_v1 && ..\..\..\.venv\Scripts\python.exe harness/run_suite.py --validate && ..\..\..\.venv\Scripts\python.exe harness/run_suite.py --out results/scratch
```

## Security & Hygiene Rules

- Never commit real private keys, seed phrases, `.pin.key`, `.env`, `.oa_tickets.json` (or the old `.zkapi_tickets.json`), `approvals_record.json`, OS keystore secrets, or API keys (Anvil test keys only).
- Never publish internal project documents online.
- Never allow institutional names, teammate usernames, or local `C:\Users` / `/home/` paths in the top-level `docs/*.md` files or the submission repository.
