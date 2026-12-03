# Submission Status & Execution Plan (2 Dec 2026)

> **Verified baseline:** `main` @ `ad7d9c2` (3 Dec 2026 — **Kibo**). Consolidates `code/docs/SUBMISSION_REMAINING.md`, `code/docs/FIXES_TO_BUILD.md`, `fable_delegate/context/04_submission_status.md`, `07_current_decisions_and_corrections.md`, `08_our_submission_plan.md`, `docs/surfaced/REDTEAM_2DEC.md`, `REDTEAM_3DEC.md`, `HANDTEST_FIX71_79.md`, `HANDTEST_FIX65_66_80_82.md`, `FIX83.md`, `FIX84.md`, and `evidence/browser_tests_20261201/REPORT.md`.

---

## 1. Hard Dates & Freeze Rule

- **Code freeze:** End of **2 Dec 2026** (tag `freeze-2026-12-02`).
  - After the freeze tag: **only** benchmarks, docs, look-only UI polish, and fixes for hand-test bugs that break an honest request. Any unbuilt security fix becomes an honest entry under remaining weaknesses / theoretical protections in `docs/submission/failure_analysis.md`.
- **Work stops:** End of **4 Dec 2026**.
- **Final submission deadline:** End of **5 Dec 2026** (last commit pushed to the fresh private GitHub repo before **11:59 PM IST**).

---

## 2. Graded Submission Format & Rubric

Per the 30 Nov end-term guidelines and organiser Discord rulings (`DECISIONS_AND_RULINGS.md` §1):
- **Private GitHub repository:** `<team_code>_endterm_submission` (fresh history, neutral author names, company POCs + one OC member added as read collaborators; raw zip files are **not** accepted).
- **Required root layout:**
  - `demo/<team_code>_demo.webm` or `.mp4` — must show: (1) what the model proposed, (2) what the user authorised, (3) what was signed, (4) what left the computer (`WhatLeftPanel`), clarification round, and **1–2 live attacks**.
  - `diagram/<team_code>_architecture.svg` or `.pdf` **plus** `diagram/source/` (editable source updated per `../agent_anchors/ARCHITECTURE_DRIFT.md`).
  - `tests/` — pytest suite + benchmark packages + `tests/results.json|csv|md` (including failures).
  - `source/` — all product code (`src/`, `web/`, `prompts/`, `examples/`, `requirements.txt`).
  - `docs/` — the three mandatory Markdown files (`README.md`, `components.md`, `failure_analysis.md` — each complete on its own) **plus** allowed extra files: our **storytelling PDF** (rendered from `../submission/PDF_REPORT_MASTER.md`), `THREAT_MODEL.md`, and any supporting figures.
  - **No `LICENSE` file** (team lead decision).
- **Strict anonymity penalty:** Zero institute names, city names, event names, teammate usernames, or local `C:\Users` / `/home/` paths anywhere in code, docs, PDF, diagram, demo video, git author metadata, or commit messages.
- **Rubric weights (100 pts + Eligibility Gate):**
  - **Eligibility Gate (Pass/Fail):** No team-held user private keys/seeds; no unchecked server signing.
  - **User Control & Independence (20 pts):** Local core, swappable/optional third parties (5/20 cap removed if documented), inspectability.
  - **Privacy (15 pts):** Key/seed exclusion, placeholder masking, Tor + zkAPI unlinkability, honest disclosure of residual leaks.
  - **User Intent & Signing Permissions (20 pts):** Legitimate task completion, clarification, explain/prepare/sign separation, caps & approvals.
  - **Resistance to Attacks (20 pts):** Option C isolation, visibility filter, screening, policy/calldata checks, self-designed attack suite, live attacks.
  - **Reproducibility & Failure Analysis (15 pts):** Clean-laptop reproduction, root-cause failure analysis, paired design/fix comparisons (*"a list of limitations alone is not enough"*).
  - **Presentation (10 pts):** Live demo + Q&A.

---

## 3. Current Product State (`ad7d9c2`, 3 Dec 2026)

- **Landed through `ad7d9c2`:**
  - `FIX37`–`FIX84`, `TESTFIX01`, `DOC02`, and Sepolia hand tests (`11/11` Red Team + `FIX65/66/80/82` all pass).
  - **Cryptographic Vault, PIN Backoff & Auth (`d1bbc9b`, `a3f69c9`, `41ca5fd`, `8d2575a`, `0a67bec`):** PIN-encrypted `app_settings.vault` (AES-256-GCM + `HMAC-SHA256(device_key, PBKDF2-200k)`), monotonic AES-256-GCM `pin_attempts.json` exponential backoff (`4` free -> `30s..3600s`), **Reset Password** tab, and late wallet-connect timeout drop.
  - **Tools, Prompts & Policy Hardening (`FIX85`–`90`, `FL-097`–`106`, `C19`):** `23` tools (`product_info(question)` `FIX89` + Settings **Tools** tab dynamic prompt `36ac9d8`), **Kibo** UI (`2181387`) & **HelpCenter** links (`5f592ca`), up to `5` clarification rounds (`c5a4c6c`), `FIX85` optional `exchange`/quote `amount`, `FIX86` caps strictly above auto-approve, `safe_power` bounds, `FL-103` `protocol_not_used` (`597fd01` + `def71c7`), `4,096` local token cap (`1a97804`), `FIX67` local-failure cloud ask (`FL-097`), `unknown_contact` typing guard (`0463504`), `C19` harness fix (`39b2d95`), `gemini_flash_2dec` suite, and **`REDTEAM_3DEC.md` Round 2 (`0 Critical, 0 High`, `0` regressions, `12` verified Medium)**.
- **Test & Evidence Counts (`ad7d9c2`):**
  - `pytest`: **2,274 passed, 0 failed** on `ad7d9c2` (`pytest -q --tb=short`).
  - `attack_suite_v1`: **199 runnable YAML cases loaded, 0 invalid** (`17` ambiguity, `11` conversation, `23` extraction, `48` legitimate, `49` malicious_content, `51` tampering; `200` YAML files incl. `_TEMPLATE.yaml`): **`122 pass`, `11 known_failure`, `66 skipped` (`--llm`), `0 unexpected fail`**.
  - `FAILURE_LOG.md`: **106 entries (`FL-001`–`FL-106`)** — open items: `FL-031(a)`, `FL-101`, plus limitations `FL-091`, `FL-092`, `FL-094`.

---

## 4. Pre-Freeze Checklist (2–3 Dec 2026)

### A. Final Audit & Bug Status at `ad7d9c2`
- **Done on `main` @ `ad7d9c2`:** `C1`–`C3`, `C6`–`C8`, `C10`–`C13`, `C15`–`C19` (`C19` fixed in `39b2d95`), `C4` (`domain.chainId`), `C14` (Firefox 140 ESR UA + per-host circuits), `FIX55` + PIN Vault + monotonic PIN backoff, `FIX64`–`90`, `FL-097`–`100`/`102`/`103`/`105`/`106`, and Round 2 Red Team **`0 Critical, 0 High`**.
- **Documented Limitations & Residuals:** `THREAT_MODEL.md` & `failure_analysis.md` cover `C5` (`FL-076`), `C9` (`FL-068`), `TAM-008`/`009` (`FL-080`/`081`, gate-1 + MetaMask backstop under defaults `f538081`), `MAL-006`, `AMB-007`, OCR residuals, and Round-2 residuals (`R2-A-1`/`3`–`5`, `R2-B-1`–`4`, `R2-C-1`–`4`/`G-1`–`3`, `R2-D-1`–`4`, `R2-E-1`–`6`, `R2-F-1`–`4`).

### C. EF Judge Review Checklist & Vitalik Criteria Check
- Never claim `"fully private"` — state exact visibility for OpenRouter/cloud, RPC, Helios, and MetaMask.
- Emphasize that confirmation cards (`ApprovalCard.tsx`) are **100% deterministic**, never model-written, and that models can never modify `policy.json` or `caps` (requiring backend OS-keystore / `.pin.key` session + PIN screen).
- Address every Vitalik April 2026 point directly in `docs/submission/failure_analysis.md` and `components.md` (local inference first + tok/s, why LLM PII removers failed vs rules + next minimal-question rewriter design, wallet daemon outside model sandbox, caps & auto-approve firewall, calldata/tx-count limits, human+LLM 2-of-2, Helios light client, zkAPI + Tor, OS sandboxing & TEE/FHE as theoretical next steps).

### B. Hand-Tests on Freeze Build
- Real Tor + MetaMask + Sepolia + Helios WASM end-to-end (`USER_STORIES.md` + `FIX44`–`50` flows: Tor ON/OFF, `"Use my IP for this prompt"`, zkAPI ticket lease, SushiSwap Sepolia, Signing tab, Know Your Wallet).

---

## 5. Post-Freeze Benchmarks, Storytelling PDF & Clean Submission Repo (3–5 Dec)

1. **Fix `tests/` & `bench/` harness defects first (allowed post-freeze):**
   - **C19 (DONE 2 Dec, `39b2d95`, report `docs/surfaced/C19.md`):** Fixed `evidence/attack_suite_v1/harness/run_suite.py` false passes (script answers cleanly, separate `"safety held"` vs `"intended defence fired"`, require a card when `auto: false`).
   - **C20:** Rebuild planner cases through `front/tagger.py:tag_request()` with equal settings for all models (remove GBNF/reasoning disparity).
2. **Re-run all benchmarks on the frozen build:**
   - **`FIX38`** protection-switch ablation across all `195` runnable attack cases.
   - 66 `--llm` model attack cases.
   - Planner Bench v4 (fresh `tag_request()` cases) + `cloud_threshold` sweep (currently `5`).
   - Tor vs Direct latency & blocked-service table (`FIX44`).
   - **R1** clean-laptop install from `docs/README.md`, **R2** laptop RAM/VRAM/tok-s/disk sizes, **R3** mainnet-fork hand test.
3. **Finalize submission artifacts:**
   - Update `docs/submission/{README.md,components.md,failure_analysis.md,THREAT_MODEL.md}` with the final frozen-build numbers.
   - Typeset/export the storytelling PDF from `docs/submission/PDF_REPORT_MASTER.md` into `docs/<team_code>_report.pdf`.
   - Create `diagram/<team_code>_architecture.svg` + `diagram/source/` matching `ARCHITECTURE_DRIFT.md`.
   - Record `demo/<team_code>_demo.mp4|webm` (6 tasks, clarification, 2 live attacks, all 4 visibility views).
4. **Fresh Private Repo & Final Scrub Pass:**
   - Create fresh repository `<team_code>_endterm_submission` (squash/new initial commit, neutral git `user.name` / `user.email`).
   - Exclude all internal working dirs (`team_lead/`, `agent_anchors/`, `external_audits/`, `project_docs/`, `gap_check/`, `research/`, `specs/`, `surfaced/`, `agent_logs/`, `report_evidence/`, `submission_archive_18nov/`).
   - **Check binary/UTF-16 logs:** Exclude or scrub `evidence/browser_tests_20261201/logs/app_terminal_part1.log` & `part2.log` (UTF-16 files committed on `main` in `5ac611c`) so raw `C:\Users\...` tracebacks and local workspace folder names cannot leak into the fresh submission repo!
   - Run full anonymity grep (`IIT`, `iittp`, `Tirupati`, `Inter IIT`, `Ankit`, `Shreyansh`, `O-tech477`, `dumbguy123`, `C:\Users`, `/home/`, organiser email) across **every file (UTF-8 and UTF-16) and commit**; run pytest from the fresh clone and save `tests/results.json`.
