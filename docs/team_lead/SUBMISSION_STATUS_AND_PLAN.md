# Submission Status & Execution Plan (2 Dec 2026)

> **Verified baseline:** `main` @ `7464b67` (3 Dec 2026 — **Kibo**). Consolidates `code/docs/SUBMISSION_REMAINING.md`, `code/docs/FIXES_TO_BUILD.md`, `fable_delegate/context/04_submission_status.md`, `07_current_decisions_and_corrections.md`, `08_our_submission_plan.md`, `docs/surfaced/REDTEAM_2DEC.md`, `REDTEAM_3DEC.md`, `HANDTEST_FIX71_79.md`, `HANDTEST_FIX65_66_80_82.md`, `FIX83.md`, `FIX84.md`, and `evidence/browser_tests_20261201/REPORT.md`.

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

## 3. Current Product State (`7464b67`, 3 Dec 2026)

- **Landed through `7464b67`:**
  - `FIX37`–`FIX90`, `TESTFIX01`, `DOC02`, `C19` (`39b2d95`), PIN-encrypted `app_settings.vault` + `pin_attempts.json`, and Sepolia hand tests (`11/11` Red Team + `FIX65/66/80/82` all pass).
  - **Red-Team Round 2 Fixes (`b8048d0`, `7a03c4c`, `FL-107`–`FL-136` FIXED):** Secret check before number words (`FL-107`), invisible paste-tag breakout (`FL-108`), boilerplate `<style>` & hidden ancestors (`FL-109`), relative-path/generation-pinned vault + staged PIN reset + startup lock gate + per-computer monotonic PIN limiter (`FL-110`–`117`), `protocol_not_used` non-letter/constant-spender + approval contact check + exchange-keyed cap credit + `x ^ 1` unwrap + >60-digit `decimal_math` reject (`FL-118`–`122`), PDF `<2pt`/aspect `>4` & column-edge join + CSS `lab`/`oklch` RGB (`FL-123`–`125`), redirect header strip + configured-host own-IP + `ipaddress` SSRF check + **opt-in zk-API fallback defaulting Deny** + receipt watch surviving Stop (`FL-127`–`136`).
  - **UI & Catalog Polish (`1b33d8c`..`7464b67`):** `docs_tor` model-list fallback under Tor, immediate API key Delete/Save, setup model pickers, normalized untrusted approval boxes & paste visibility, and centered **Kibo** login hero.
- **Test & Evidence Counts (`7464b67`):**
  - `pytest`: verification pending post-merge rerun (previously `2,274 passed` at `ad7d9c2`; `7a03c4c` adds `tests/pytest/test_rt2_*.py`).
  - `attack_suite_v1`: **210 runnable YAML cases** (`143` fixed-plan, `67` model; `57` tampering, `54` malicious_content, `48` legitimate, `23` extraction, `17` ambiguity, `11` conversation; `11` new `RT2-*` cases).
  - `FAILURE_LOG.md`: **150 entries (`FL-001`–`FL-150`)** — open/P2 limits: `FL-031(a)`, `FL-101`, `FL-091`/`092`/`094`, and `FL-137`–`FL-150`.

---

## 4. Pre-Freeze Checklist (3 Dec 2026)

### A. Final Audit & Bug Status at `7464b67`
- **Done on `main` @ `7464b67`:** `C1`–`C3`, `C6`–`C8`, `C10`–`C13`, `C15`–`C19`, `FIX55` + PIN Vault + monotonic PIN backoff, `FIX64`–`90`, Round-1 Red Team (`FIX71`–`79`), and Round-2 Red Team fixes (`b8048d0` + `7a03c4c`: `FL-107`–`136`).
- **Documented Limitations & P2 Residuals:** `THREAT_MODEL.md` & `failure_analysis.md` cover `C5` (`FL-076`), `C9` (`FL-068`), `TAM-008`/`009` (`FL-080`/`081`, gate-1 + MetaMask backstop `f538081`), `MAL-006`, `AMB-007`, OCR residuals, and Round-2 P2 limits (`FL-137`–`FL-150`).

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
   - Run full anonymity grep (`IIT`, `Inter IIT`, the institute's name and email domain, teammate names, GitHub usernames and emails, roll numbers, `C:\Users`, `/home/`, organiser email) across **every file (UTF-8 and UTF-16) and commit**; run pytest from the fresh clone and save `tests/results.json`.
