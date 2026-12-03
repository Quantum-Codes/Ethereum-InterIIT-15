# Centralized Documentation Index (`docs/`)

> **Verified baseline:** `main` @ `7464b67` (3 Dec 2026 — **Kibo**). All live repository documentation is centralized here under three clear namespaces; nested module/bench docs link here, and historical logs/archives remain untouched for traceability and alternative-design comparisons.

---

## 1. Submission Documentation (`docs/submission/`) — Clean, Publication-Ready
*Zero institutional names, teammate usernames, or local user paths. Prepared to fold directly into the final private submission repository's `docs/` folder.*
- **[submission/README.md](submission/README.md)** — Setup (`requirements.lock.txt`, Gemma 4 E4B `llama-server` flags), dependencies (Tor, Helios WASM, RapidOCR/ONNX, zk-API, OS keystore, relative-path/generation-pinned `app_settings.vault`, `pin_attempts.json`), 11-stage flow (`23` tools, `<= 5` clarification rounds, 15 MB OCR), `210`-case attack suite, supported chains/DEXs/tokens, and resource/latency baseline.
- **[submission/components.md](submission/components.md)** — Reused vs. team-built components, signing custody boundary, 23-tool authority table (incl. `list_approvals` & `product_info`), "Who sees what" & "If a provider fails/turns bad" matrices.
- **[submission/failure_analysis.md](submission/failure_analysis.md)** — Paired design/fix comparisons (Planner v1–v3, Prompt Variants v1–v2 `FIX87`–`90`, Retry vs. DRY, Remover v2, DeBERTa removal, Visibility Filter + OCR, Tor vs. Direct), reproduced failures (`FL-001`–`FL-150`, `210`-case attack suite with `C19` harness fix & `11` `RT2-*` cases, Red-Team Round 1 & Round 2 fixes `7a03c4c`, live Gemini Flash 2 Dec suite & Sepolia hand tests), and remaining P2 weaknesses (`FL-137`–`FL-150`).
- **[submission/THREAT_MODEL.md](submission/THREAT_MODEL.md)** — Comprehensive, professor-ready threat model at `7464b67`: security invariants, cryptographic vault/backoff assets, trust boundaries, 5 adversary surfaces (reflecting Round-2 fixes `b8048d0`/`7a03c4c` & remaining P2 limits), and empirical audit results.
- **[submission/PDF_REPORT_MASTER.md](submission/PDF_REPORT_MASTER.md)** — Long-form narrative manuscript for generating the optional storytelling PDF inside `docs/`.

---

## 2. Team Lead Hub (`docs/team_lead/`) — Internal Management & Strategy
*Do not copy into the clean submission repository.*
- **[team_lead/READ_FIRST.html](team_lead/READ_FIRST.html)** — Live team-lead status dashboard (`ad7d9c2`, product state, audit C1–C20 & Red-Team Round 1–2 scorecard, open rows `FL-001`–`FL-106`).
- **[team_lead/SUBMISSION_STATUS_AND_PLAN.md](team_lead/SUBMISSION_STATUS_AND_PLAN.md)** — Freeze schedule, pre-freeze triage (`REDTEAM_3DEC.md`, `FIX85`–`90`, `C19`), post-freeze benchmark plan, rubric checklist, and clean-repo scrub list.
- **[team_lead/DECISIONS_AND_RULINGS.md](team_lead/DECISIONS_AND_RULINGS.md)** — Organiser Discord rulings & source precedence, judging requirements, and settled product decisions.
- **[team_lead/ZKAPI_TECHNICAL_REFERENCE.md](team_lead/ZKAPI_TECHNICAL_REFERENCE.md)** — Scrubbed technical reference for Mode B (`oa_tickets.py` + `ZkApiLlm`), Privacy Pass protocol, and residual correlation analysis (incl. `R2-D-1`).

---

## 3. Engineering & Agent Anchors (`docs/agent_anchors/`)
*Do not copy into the clean submission repository (internal reference).*
- **[agent_anchors/CODEBASE_AND_MODULES.md](agent_anchors/CODEBASE_AND_MODULES.md)** — Live reference for all `src/access_layer/` packages (`settings_vault.py`, `pin_attempts.py`, `23` tools + `<doc_0>`) and `web/src/` **Kibo** React components (`ToolsPanel`, `HelpCenter`, `ResetPassword`, etc.).
- **[agent_anchors/BRIDGE_AND_PROTOCOLS.md](agent_anchors/BRIDGE_AND_PROTOCOLS.md)** — Loopback WebSocket protocol (`v=1`), PIN-encrypted vault & monotonic backoff limiter, `setup`/`defaults`/`token_lookup`/`hello` schemas, egress, `approvals_record.json`, & `run_record/1` schemas.
- **[agent_anchors/ARCHITECTURE_DRIFT.md](agent_anchors/ARCHITECTURE_DRIFT.md)** — Exact deltas between early November designs and the shipped build (`ad7d9c2`).
- **[agent_anchors/DEEPCHECK_REFERENCE.md](agent_anchors/DEEPCHECK_REFERENCE.md)** — Hardcoded constants/limits (`MAX_CLARIFICATION_ROUNDS = 5`, `4096` tokens, vault/backoff params), network tiers, and deep-check reconciliation.
- **[agent_anchors/TESTING_AND_BENCH_GUIDE.md](agent_anchors/TESTING_AND_BENCH_GUIDE.md)** — Automated checks, `C19`-fixed `199`-case attack suite, `gemini_flash_2dec` results, `FIX87`–`90` prompt-variant benches, `FIX38` ablation, and hand tests.

---

## 4. Untouched Historical Logs & Archives (Preserved for Traceability)
- `docs/WORKLOG.md`, `docs/specs/` (incl. `reference_dag.yaml`), `docs/surfaced/`, `docs/agent_logs/` (incl. `verify_onchain.py`), `docs/audit/`, `docs/review/`, `docs/submission_archive_18nov/`, `docs/report_evidence/`, `docs/project_docs/`, `docs/gap_check/`, `docs/research/`, `docs/external_audits/`.
- `evidence/FAILURE_LOG.md`, `evidence/attack_suite_v1/`, `evidence/browser_tests_20261201/`, `bench/`, `reference_experiments/`.
