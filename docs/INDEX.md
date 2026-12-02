# Centralized Documentation Index (`docs/`)

> **Verified baseline:** `main` @ `50812cb` (2 Dec 2026). All live repository documentation is centralized here under three clear namespaces; nested module/bench docs link here, and historical logs/archives remain untouched for traceability and alternative-design comparisons.

---

## 1. Submission Documentation (`docs/submission/`) — Clean, Publication-Ready
*Zero institutional names, teammate usernames, or local user paths. Prepared to fold directly into the final private submission repository's `docs/` folder.*
- **[submission/README.md](submission/README.md)** — Setup, dependencies (Tor, Helios WASM, RapidOCR/ONNX, zk-API, OS keystore, local/cloud models), 11-stage flow (incl. 15 MB PDF/PNG/JPEG OCR), supported chains/DEXs/tokens, disk storage, and resource/latency baseline.
- **[submission/components.md](submission/components.md)** — Reused vs. team-built components, signing custody boundary, 22-tool authority table (incl. `list_approvals`), "Who sees what" & "If a provider fails/turns bad" matrices.
- **[submission/failure_analysis.md](submission/failure_analysis.md)** — Paired design/fix comparisons (Planner v1–v3, Retry vs. DRY, Remover v2, DeBERTa removal, Visibility Filter + OCR, Tor vs. Direct), reproduced failures (`FL-001`–`FL-096`, `195`-case runnable attack suite + 2 Dec Red Team audit + Sepolia hand test), and remaining weaknesses / theoretical protections.
- **[submission/THREAT_MODEL.md](submission/THREAT_MODEL.md)** — Current shipped rules, assets, trust boundaries, adversary classes, and residual risks.
- **[submission/PDF_REPORT_MASTER.md](submission/PDF_REPORT_MASTER.md)** — Long-form narrative manuscript for generating the optional storytelling PDF inside `docs/`.

---

## 2. Team Lead Hub (`docs/team_lead/`) — Internal Management & Strategy
*Do not copy into the clean submission repository.*
- **[team_lead/READ_FIRST.html](team_lead/READ_FIRST.html)** — Live team-lead status dashboard (1 Dec timeline, product state, audit C1–C20 scorecard, open decisions).
- **[team_lead/SUBMISSION_STATUS_AND_PLAN.md](team_lead/SUBMISSION_STATUS_AND_PLAN.md)** — Freeze schedule (2 Dec), pre-freeze triage, post-freeze benchmark plan, rubric checklist, and clean-repo scrub list.
- **[team_lead/DECISIONS_AND_RULINGS.md](team_lead/DECISIONS_AND_RULINGS.md)** — Organiser Discord rulings & source precedence, judging requirements, and settled product decisions.
- **[team_lead/ZKAPI_TECHNICAL_REFERENCE.md](team_lead/ZKAPI_TECHNICAL_REFERENCE.md)** — Scrubbed technical reference for Mode B (`oa_tickets.py` + `ZkApiLlm`), Privacy Pass protocol, and residual correlation analysis.

---

## 3. Engineering & Agent Anchors (`docs/agent_anchors/`)
*Do not copy into the clean submission repository (internal reference).*
- **[agent_anchors/CODEBASE_AND_MODULES.md](agent_anchors/CODEBASE_AND_MODULES.md)** — Live reference for all 12 `src/access_layer/` packages, 22 tools + `<doc_0>`, `approvals_record.json`, OS keystore (`secrets_store.py`), and `web/src/` React components.
- **[agent_anchors/BRIDGE_AND_PROTOCOLS.md](agent_anchors/BRIDGE_AND_PROTOCOLS.md)** — Loopback WebSocket protocol (`v=1`), OS keystore / `.pin.key` session auth, `setup`/`defaults`/`token_lookup`/`hello` schemas, egress, `approvals_record.json`, & `run_record/1` schemas.
- **[agent_anchors/ARCHITECTURE_DRIFT.md](agent_anchors/ARCHITECTURE_DRIFT.md)** — Exact deltas between early November designs and the shipped architecture (plus checklist for `diagram/<team>_architecture.svg`).
- **[agent_anchors/DEEPCHECK_REFERENCE.md](agent_anchors/DEEPCHECK_REFERENCE.md)** — Hardcoded constants/limits, network tiers (Anvil/Fork/Sepolia/Mainnet), and resolution of 24 Nov deep-check findings.
- **[agent_anchors/TESTING_AND_BENCH_GUIDE.md](agent_anchors/TESTING_AND_BENCH_GUIDE.md)** — Automated checks, `195`-case runnable attack suite (incl. 12 Red Team cases), `FIX38` ablation switches, hand-test stories, and post-freeze C19/C20 benchmark plan.

---

## 4. Untouched Historical Logs & Archives (Preserved for Traceability)
- `docs/WORKLOG.md`, `docs/specs/` (incl. `reference_dag.yaml`), `docs/surfaced/`, `docs/agent_logs/` (incl. `verify_onchain.py`), `docs/audit/`, `docs/review/`, `docs/submission_archive_18nov/`, `docs/report_evidence/`, `docs/project_docs/`, `docs/gap_check/`, `docs/research/`, `docs/external_audits/`.
- `evidence/FAILURE_LOG.md`, `evidence/attack_suite_v1/`, `evidence/browser_tests_20261201/`, `bench/`, `reference_experiments/`.
