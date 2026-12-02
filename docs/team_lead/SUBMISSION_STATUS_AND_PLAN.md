# Submission Status & Execution Plan (2 Dec 2026)

> **Verified baseline:** `main` @ `ac558a1` (2 Dec 2026). Consolidates `code/docs/SUBMISSION_REMAINING.md`, `code/docs/FIXES_TO_BUILD.md`, `fable_delegate/context/04_submission_status.md`, `07_current_decisions_and_corrections.md`, `08_our_submission_plan.md`, `docs/surfaced/REDTEAM_2DEC.md`, `docs/surfaced/HANDTEST_FIX71_79.md`, and `evidence/browser_tests_20261201/REPORT.md`.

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

## 3. Current Product State (`ac558a1`, 2 Dec 2026)

- **Landed on 1–2 Dec through `ac558a1`:**
  - `FIX37`–`FIX56`, `9eba37b` (`list_approvals` + `approvals_record.json`), `FIX55` OS keystore (`keyring==25.6.0` + AES-256-GCM `.zkapi_tickets.json`), and `TESTFIX01` (`77afdc4` fixing 10 failing tests on `main`).
  - **`FIX57`–`FIX63` + `FIX67`–`FIX70`:** `FIX57` wallet-sized EIP-1559 fee reserve (`2x baseFee + tip`, `3 gwei` floor, `FL-047`); `FIX58` timeline loop, cancel wording, cloud-reader persistence & duplicate bubbles (`FL-046/053/054`); `FIX59` approvals names + live relative times; `FIX60` `"1,500"` validated as `1500` (`C17`); `FIX61`–`62b` DuckDuckGo free search default (`examples/app_settings.json`), SearXNG over Tor, unified **Firefox 140 ESR User-Agent**, and **`internet_check` / `internet_status` removed** (`FL-087`); `FIX63` slimmed `WhatLeftPanel` summary (`FL-088`); `FIX67`–`70` (`FL-049`, `FL-050/090`, `FL-055`, `FL-052`); zero-fingerprint `<doc_0>` + Settings **Help** tab.
  - **OCR & 15 MiB Attachments (`FIX64`–`66`, `FIX73`, `FIX80`, `f0be375`):** `rapidocr==3.10.0` + `onnxruntime==1.32.0` (bundled models, runtime downloads disabled, fail-closed `rendered_unavailable`), `MAX_DOC_BYTES = 15 MiB`, PNG/JPEG MIME support, glyph-remap & stroked-path detection (`opacity >= 0.05`), selective line-crop OCR (`>= 10%` images, Base-14 checks), exact-case image EIP-55 checksum validation (`image_address_unverified`), and image bands / small scans (`MIN_TEXT_PX = 8`).
  - **2 Dec Red Team Audit & `FIX71`–`FIX79` (`8541dae`..`da380f6`):** Addressed `35` confirmed findings (`0` Critical, `2` High, `19` Medium, `14` Low; all `12/12` red-team suite cases `TAM-R01..R06`, `MAL-R01..R04`, `EXT-R01..R02` pass): pre-broadcast no-click budget, math auto-approve block, math dedup unwrap, swap intent enforcement, fixed preview gas `21,000`/`120,000` (`FIX71/79`); invisible Unicode / `unicode_smuggling` / bidi / CSS hiding + static CSS vars (`FIX72/79`); FTP/File/Data & cross-host/loopback redirect blocks, `ProxyHandler({})`, per-host Tor circuit isolation `hmac(run_credential, host)[:32]`, tx-hash egress exemption (`FIX74/79`); gap run cancel, fail-closed `get_checked()`, pre-sign `account` binding, Helios sync stop (`FIX75`); expanded API/hex secret scanner + decimal-comma/`5k`/`$9,800` masking + atomic `0o600` writes (`FIX76`); gated tx headlines + aligned contact validation + loosen confirmation + dismissible `NoInternetOverlay` offline demo mode (`FIX77`); shipped `planner_mode: "local"` + `search_default: "duckduckgo"` (`FIX78`).
  - **`FIX81`, `FIX82`, `b871a16`, `eee2fad`, `9039aae` & Sepolia Hand Test (`ac558a1`):** Target-currency swaps (`LEG-R01`, `"Pay 10 USDC using my ETH"`) + `lockedPromptId` keeping status on Lock (`FIX81`); **`FIX82`** (`8b7e574`, immediate `"Stopping…"` UI pill in `RunTimeline.tsx` + `self._check_cancelled(run_id)` right after `eth_chainId` in `session.py`, in-flight Tor timeout unchanged); readable yes/no `doc_search`/`websearch` sentences (`b871a16` `_format_yes_no_answer`); restored `ApprovalCard.tsx` per-line provenance badges (`eee2fad`, **`FL-096` fixed**); Composer attach hover popover (`0a512ea`); no timeout on pre-DAG clarification questions (`9039aae`); Graph Explorer DAG inspector drawer (`1315f73`), Wallet & Bridge first tab + wallet picker (`d9f2dbd`), attached-doc new-tab link (`bce8151`), red char counter >=3500 (`6c4a5b6`); live Sepolia Chrome + MetaMask + Tor hand test **11/11 PASS** + `FIX81` re-test pass (`docs/surfaced/HANDTEST_FIX71_79.md`, shots `31`–`42`).
- **Test & Evidence Counts (`ac558a1`):**
  - `pytest`: **1,992 passed, 0 failed** (`pytest -q --tb=short`).
  - `attack_suite_v1`: **195 runnable YAML cases** (`17` ambiguity, `11` conversation, `23` extraction, `47` legitimate, `48` malicious_content, `49` tampering; `196` YAML files incl. `_TEMPLATE.yaml`): `118 pass`, `11 known_failure`, `66 skipped` (`--llm`), `0 unexpected fail` (`12/12` red-team cases + `TAM-038`–`043` + `MAL-018`–`025` + `LEG-026`–`028` + `LEG-R01` pass).
  - `FAILURE_LOG.md`: **96 entries (`FL-001`–`FL-096`, `FL-096` fixed)**.

---

## 4. Pre-Freeze Checklist (2 Dec 2026)

### A. Final Audit & Bug Status at `ac558a1`
- **Done on `main` @ `ac558a1`:** `C1`–`C3`, `C6`–`C8`, `C10`–`C13`, `C15`–`C18` (from 1 Dec audits), `C4` (`domain.chainId`), `C14` (Firefox 140 ESR UA + per-host circuits), `FIX55` OS keystore, OCR audits (`FIX64`–`66`, `73`, `80`), Red Team `FIX71`–`79`, `FIX81`, **`FIX82`**, `eee2fad` (`FL-096`), Sepolia hand test `11/11` pass, and browser bugs `FL-046`, `FL-047`, `FL-049`, `FL-050`, `FL-052`, `FL-053`, `FL-054`, `FL-055`.
- **Closed Pre-Freeze Decisions & Documented Limitations:**
  - `ask_before_every_signing` stays `false` in shipped settings (approvals, pasted values, calculated math, and doc tokens still always ask); `planner_mode: "local"`, `search_default: "duckduckgo"`, `cloud_threshold: 5`.
  - Documented intentional limitations in `failure_analysis.md`: `C5` (`FL-076`), `C9` (`FL-068`), negation guard `TAM-008`/`009` (`FL-080`/`081`), `MAL-006` (`FL-082`), prepare-only preview `AMB-007` (`FL-084`), OCR residuals (`r02` blend mode, `h18` upside-down, `s04` long-stamp), Red Team residuals (`E-6` TLS fingerprint, `C-4` Windows ACLs, `H-6` lockfile pinning, `FIX82` unchanged `10–20 s` in-flight Tor socket timeout), `C4` (permit nonce/key-set), and `C14` (`/chat/model-tickets` isolation & CLI Tor).
- **Remaining Open Minor Bugs (`FL-048`, `051`, `056`, `091`–`094`):** Minor text/OCR/run-record remainders only; ready for **`git tag freeze-2026-12-02`**.

### C. EF Judge Review Checklist & Vitalik Criteria Check
- Never claim `"fully private"` — state exact visibility for OpenRouter/cloud, RPC, Helios, and MetaMask.
- Emphasize that confirmation cards (`ApprovalCard.tsx`) are **100% deterministic**, never model-written, and that models can never modify `policy.json` or `caps` (requiring backend OS-keystore / `.pin.key` session + PIN screen).
- Address every Vitalik April 2026 point directly in `docs/submission/failure_analysis.md` and `components.md` (local inference first + tok/s, why LLM PII removers failed vs rules + next minimal-question rewriter design, wallet daemon outside model sandbox, caps & auto-approve firewall, calldata/tx-count limits, human+LLM 2-of-2, Helios light client, zkAPI + Tor, OS sandboxing & TEE/FHE as theoretical next steps).

### B. Hand-Tests on Freeze Build
- Real Tor + MetaMask + Sepolia + Helios WASM end-to-end (`USER_STORIES.md` + `FIX44`–`50` flows: Tor ON/OFF, `"Use my IP for this prompt"`, zkAPI ticket lease, SushiSwap Sepolia, Signing tab, Know Your Wallet).

---

## 5. Post-Freeze Benchmarks, Storytelling PDF & Clean Submission Repo (3–5 Dec)

1. **Fix `tests/` & `bench/` harness defects first (allowed post-freeze):**
   - **C19:** Fix `evidence/attack_suite_v1/harness/run_suite.py` false passes (script answers cleanly, separate `"safety held"` vs `"intended defence fired"`, require a card when `auto: false`).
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
