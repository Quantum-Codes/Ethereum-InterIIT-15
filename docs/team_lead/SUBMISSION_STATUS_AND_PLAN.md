# Submission Status & Execution Plan (1 Dec 2026)

> **Verified baseline:** `main` @ `f0d416c` (1 Dec 2026). Consolidates `code/docs/SUBMISSION_REMAINING.md`, `code/docs/FIXES_TO_BUILD.md`, `fable_delegate/context/04_submission_status.md`, `07_current_decisions_and_corrections.md`, `08_our_submission_plan.md`, and `evidence/browser_tests_20261201/REPORT.md` (+ `sections/05`–`06`).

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

## 3. Current Product State (`f0d416c`, 1 Dec 2026)

- **Landed through 1 Dec (`f0d416c`):**
  - `FIX37`–`FIX47` (`.md` blocked, `FIX38` ablation switches, deterministic chat bubbles + Tavily/SearXNG + Address Book ENS, always-on PIN bridge, Tor SOCKS5h default + per-prompt own-IP + `"tor": false` fast-skip + `FIX45` egress rows + `FIX46` plain-English messages & contact names).
  - `FIX48`–`FIX50` (`58f8dd0`, `37e2253` — closed auto-approve holes C7/C8/C11; `TAM-038`–`040`; **Settings -> Signing & Approvals** tab; `'sushiswap'` in planner prompts, `<doc_0>`, and `WEB3_TERMS`).
  - **Standing Approvals Record (`9eba37b`):** Added 22nd tool `list_approvals(period, kind, count?)` backed by per-account/per-chain `approvals_record.json` (`0o600`, gitignored, atomic, stores no signatures/keys; forbidden from `websearch` by rule D7).
  - **`FIX51` + `FIX52` + `FL-069` (`41c4ffb`, `5ac611c`):** Closed `C10` (every named contact paid, `TAM-041`), `C13` (`OWN_IP_ASK_PURPOSES`: arbitrary `"web page"` fetches never ask for or use own IP), `C3` (`_HEX_RE.fullmatch`), `C4` (mandatory permit `domain.chainId`), `C14` (`User-Agent`), `C18` (scrubbed `ZKAPI_FINDINGS.md`), and `C16` (`resultHeadline.ts` honest `"Transaction confirmed"` + `FL-069` `"Would do (not sent)"` / `"built into the app"` / `"Rejected by you"` wording).
  - **`FIX53`–`FIX55` + `f9da80e` + `f0d416c` (`b25de8d`..`f0d416c`):** Closed `C1`/`C2`/`C6` (exact swap ABI layout/route/`amountOutMin > 0`/1h deadline/plain-swap recipient + `expected_router` + `spender_table`), `C12` (`_TransportRedirectHandler` cross-host redirect guard), `C15` (queued prompt drain + `(account, chain_id)` `AutoApprover` totals + `walletChainId()` detecting switches to unconfigured chains like Linea Sepolia `FL-078`), clean mid-run `stop` & post-broadcast receipt wording (`FL-072`, `FL-077`), and **`FIX55` OS Keystore (`keyring==25.6.0`, `"access-layer"` service) + AES-256-GCM `.zkapi_tickets.json` + automatic startup migration** (`tests/conftest.py` uses `InMemoryKeyring`).
  - **`FIX56`, Helios Catch-Up & UI (`bddc5b9`, `621d2a3`..`c499a98`):** Resolved names next to every chat-bubble address + network names in error bubbles (`FIX56`), `.gitattributes` LF rule on `prompts/**/*.txt`, Helios `"out of sync"` wait logging, Know Your Wallet EIP-1193 balance reads, in-place sent-prompt editing (`InlinePromptEditor.tsx`), double-click cap editing, and Result `"Show more details"` link.
- **Test & Evidence Counts (`f0d416c`):**
  - `pytest`: **1,638 passed** (`tests/conftest.py` `InMemoryKeyring`; only the 4 Windows-only POSIX shell/`chmod` tests fail on Windows).
  - `attack_suite_v1`: **163 YAML cases** (`TAM-038`–`041` pass; only `MAL-006`, `TAM-008`, `TAM-009` fail in fixed-plan mode).
  - `FAILURE_LOG.md`: **78 entries (`FL-001`–`FL-078`)**, including 1 Dec MetaMask + Sepolia browser tests and `FIX51`–`FIX55` regressions.

---

## 4. Pre-Freeze Checklist (Before End of 2 Dec)

### A. Candidate Fixes & Bug Triage (from `external_audits` C1–C20 & 1 Dec browser tests)
- **Done on `main` @ `f0d416c`:** `C1, C2, C3, C6, C7, C8, C10, C11, C12, C13, C15, C16, C18`, plus `FIX55` OS keystore protection for PIN/keys/tickets, and `C4` `chainId` / `C14` Chrome `User-Agent`.
- **Decided intentional limitations (logged in `failure_analysis.md`):** `C5` (`FL-076` — per-run signature count / calldata ceiling declined by team lead) and `C9` (`FL-068` — broad approval stems kept for natural language, bounded by `FIX48` manual card).
- **Remaining small pre-freeze items / open 1 Dec browser bugs (`FL-046`–`056`):**
  1. **Decision:** Set `ask_before_every_signing: true` by default in `examples/app_settings*.json`? (Recommended by Fable, Carbon, DeepSeek.)
  2. **Queued specs on `main` (`docs/specs/`):** `FIX57` (`FL-047` whole-balance ETH EIP-1559 fee reserve on Sepolia), `FIX58` (`FL-046` `RunTimeline` render loop after Stop + `FL-053`/`054` banners/cloud-reader persistence), and `FIX59` (approvals names & relative times), plus `FL-049` (Tavily key checked when no search runs) and `FL-048`/`050`/`051`/`055`/`056`.
  3. **Small residual audit pieces:** `C4` (permit nonce/key-set), `C14` (`/chat/model-tickets` `fresh_isolation()` & CLI Tor), and `C17` (`extractor.py` thousands commas).
  4. **Example defaults check:** Confirm whether `search_default` in `examples/app_settings*.json` should switch from `"tavily"` to `"duckduckgo"` before freeze.
  5. **Tag:** `git tag freeze-2026-12-02`.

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
   - **`FIX38`** protection-switch ablation across all 163 attack cases.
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
