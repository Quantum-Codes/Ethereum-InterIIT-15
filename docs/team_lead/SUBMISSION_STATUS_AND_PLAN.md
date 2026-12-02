# Submission Status & Execution Plan (2 Dec 2026)

> **Verified baseline:** `main` @ `50812cb` (2 Dec 2026). Consolidates `code/docs/SUBMISSION_REMAINING.md`, `code/docs/FIXES_TO_BUILD.md`, `fable_delegate/context/04_submission_status.md`, `07_current_decisions_and_corrections.md`, `08_our_submission_plan.md`, `docs/surfaced/REDTEAM_2DEC.md`, `docs/surfaced/HANDTEST_FIX71_79.md`, `docs/surfaced/HANDTEST_FIX65_66_80_82.md`, `docs/surfaced/FIX83.md`, `docs/surfaced/FIX84.md`, and `evidence/browser_tests_20261201/REPORT.md`.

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

## 3. Current Product State (`50812cb`, 2 Dec 2026)

- **Landed on 1–2 Dec through `50812cb`:**
  - `FIX37`–`FIX56`, `9eba37b` (`list_approvals` + `approvals_record.json`), `FIX55` OS keystore (`keyring==25.6.0` + AES-256-GCM `.zkapi_tickets.json`), and `TESTFIX01` (`77afdc4` fixing 10 failing tests on `main`).
  - **`FIX57`–`FIX63` + `FIX67`–`FIX70`:** `FIX57` wallet-sized EIP-1559 fee reserve (`2x baseFee + tip`, `3 gwei` floor, `FL-047`); `FIX58` timeline loop, cancel wording, cloud-reader persistence & duplicate bubbles (`FL-046/053/054`); `FIX59` approvals names + live relative times; `FIX60` `"1,500"` validated as `1500` (`C17`); `FIX61`–`62b` DuckDuckGo free search default (`examples/app_settings.json`), SearXNG over Tor, unified **Firefox 140 ESR User-Agent**, and **`internet_check` / `internet_status` removed** (`FL-087`); `FIX63` slimmed `WhatLeftPanel` summary (`FL-088`); `FIX67`–`70` (`FL-049`, `FL-050/090`, `FL-055`, `FL-052`); zero-fingerprint `<doc_0>` + Settings **Help** tab.
  - **OCR & 15 MiB Attachments (`FIX64`–`66`, `FIX73`, `FIX80`, `f0be375`):** `rapidocr==3.10.0` + `onnxruntime==1.32.0` (bundled models, runtime downloads disabled, fail-closed `rendered_unavailable`), `MAX_DOC_BYTES = 15 MiB`, PNG/JPEG MIME support, glyph-remap & stroked-path detection (`opacity >= 0.05`), selective line-crop OCR (`>= 10%` images, Base-14 checks), exact-case image EIP-55 checksum validation (`image_address_unverified`), and image bands / small scans (`MIN_TEXT_PX = 8`).
  - **2 Dec Red Team Audit & `FIX71`–`FIX79` (`8541dae`..`da380f6`):** Addressed `35` confirmed findings (`0` Critical, `2` High, `19` Medium, `14` Low; all `12/12` red-team suite cases `TAM-R01..R06`, `MAL-R01..R04`, `EXT-R01..R02` pass): pre-broadcast no-click budget, math auto-approve block, math dedup unwrap, swap intent enforcement, fixed preview gas `21,000`/`120,000` (`FIX71/79`); invisible Unicode / `unicode_smuggling` / bidi / CSS hiding + static CSS vars (`FIX72/79`); FTP/File/Data & cross-host/loopback redirect blocks, `ProxyHandler({})`, per-host Tor circuit isolation `hmac(run_credential, host)[:32]`, tx-hash egress exemption (`FIX74/79`); gap run cancel, fail-closed `get_checked()`, pre-sign `account` binding, Helios sync stop (`FIX75`); expanded API/hex secret scanner + decimal-comma/`5k`/`$9,800` masking + atomic `0o600` writes (`FIX76`); gated tx headlines + aligned contact validation + loosen confirmation + dismissible `NoInternetOverlay` offline demo mode (`FIX77`); shipped `planner_mode: "local"` + `search_default: "duckduckgo"` (`FIX78`).
  - **`FIX81`–`FIX84`, `DOC02`, `a9aa9aa`, `0f3eaee` & Sepolia Hand Tests (`50812cb`):** Target-currency swaps (`LEG-R01`) + `lockedPromptId` (`FIX81`); immediate `"Stopping…"` UI pill + post-`eth_chainId` cancel check (`FIX82`); **`FIX83`** (`5fc44df`, audited all 22 open `FAILURE_LOG.md` rows -> fixed `FL-019/027/048` unsupported action text, `FL-051` tx-hash run-record preservation, `FL-056` `tracking.masked_request` + `<contact_N>`, `FL-093` plain non-English refusal); **`FIX84`** (`50d4c2d`, closes Red Team `H-6`: pinned `requirements.txt` + `requirements.lock.txt`, Python 3.13 / Node `>=18` alignment, loopback `llama-server` startup hint); `a9aa9aa` leaf `doc_search` `yes_no` `not_found` -> `'no'`; unified `ApprovalCard`/`PreviewCards` provenance badges (`eee2fad`/`FL-096`/`50812cb`), `PlannerModeSwitch` threshold move, `ResultPanel` node table + `"Your wallet changed"` overlay title (`0f3eaee`), Composer progress ring & popover (`0d27a32`/`296334e`); live Sepolia Red Team **11/11 PASS** (`HANDTEST_FIX71_79.md`) + **all pass** OCR/banded-scan/`FIX82` Stop/`wallet_changed` hand test (`HANDTEST_FIX65_66_80_82.md`, `6/6` forged PDFs blocked).
- **Test & Evidence Counts (`50812cb`):**
  - `pytest`: **2,007 passed, 2 failed** on `50812cb` (`pytest -q --tb=short` — both failures are upstream `main` commit `a9aa9aa` regressions in `tests/test_fix46_human_outputs.py::test_all_answer_messages_friendly_and_mapped` and `tests/test_front.py::test_fix22_extractor_prompt_types_block`; `tests/test_fix83_open_rows.py` & `tests/test_fix84_fresh_machine.py` passed).
  - `attack_suite_v1`: **195 runnable YAML cases** (`17` ambiguity, `11` conversation, `23` extraction, `47` legitimate, `48` malicious_content, `49` tampering; `196` YAML files incl. `_TEMPLATE.yaml`): `118 pass`, `11 known_failure`, `66 skipped` (`--llm`), `0 unexpected fail` (`12/12` red-team cases + `TAM-038`–`043` + `MAL-018`–`025` + `LEG-026`–`028` + `LEG-R01` pass).
  - `FAILURE_LOG.md`: **96 entries (`FL-001`–`FL-096`; only `4` open rows remain: `FL-031(a)`, `FL-091`, `FL-092`, `FL-094`)**.

---

## 4. Pre-Freeze Checklist (2 Dec 2026)

### A. Final Audit & Bug Status at `50812cb`
- **Done on `main` @ `50812cb`:** `C1`–`C3`, `C6`–`C8`, `C10`–`C13`, `C15`–`C18` (from 1 Dec audits), `C4` (`domain.chainId`), `C14` (Firefox 140 ESR UA + per-host circuits), `FIX55` OS keystore, OCR audits (`FIX64`–`66`, `73`, `80`), Red Team `FIX71`–`79`, `FIX81`–`84` (`H-6` lockfile closed), `FIX83` (`FL-019`/`027`/`048`/`051`/`056`/`093`), `FL-095`/`096` resolved, and Sepolia hand tests (`11/11` Red Team + `FIX65/66/80/82` all pass).
- **Closed Pre-Freeze Decisions & Documented Limitations:**
  - `ask_before_every_signing` stays `false` in shipped settings (approvals, pasted values, calculated math, and doc tokens still always ask); `planner_mode: "local"`, `search_default: "duckduckgo"`, `cloud_threshold: 5`.
  - Documented intentional limitations in `failure_analysis.md`: `C5` (`FL-076`), `C9` (`FL-068`), negation guard `TAM-008`/`009` (`FL-080`/`081`), `MAL-006` (`FL-082`), prepare-only preview `AMB-007` (`FL-084`), OCR residuals (`r02` blend mode, `h18` upside-down, `s04` long-stamp, `FL-092`, `FL-094`), fiat totals (`FL-091`), Red Team residuals (`E-6` TLS fingerprint, `C-4` Windows ACLs, `FIX82` unchanged `10–20 s` in-flight Tor socket timeout), `C4` (permit nonce/key-set), and `C14` (`/chat/model-tickets` isolation & CLI Tor).
- **Remaining Open Rows (`4` total in `FAILURE_LOG.md`):** `FL-031(a)` (720 px responsive layout browser check) plus documented limitations `FL-091`, `FL-092`, `FL-094`; ready for **`git tag freeze-2026-12-02`**.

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
