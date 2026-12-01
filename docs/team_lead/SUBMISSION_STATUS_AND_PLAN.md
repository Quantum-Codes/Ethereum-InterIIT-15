# Submission Status & Execution Plan (1 Dec 2026)

> **Verified baseline:** `main` @ `5805d1d` (1 Dec 2026). Consolidates `code/docs/SUBMISSION_REMAINING.md`, `code/docs/FIXES_TO_BUILD.md`, `fable_delegate/context/04_submission_status.md`, `07_current_decisions_and_corrections.md`, `08_our_submission_plan.md`, and `evidence/browser_tests_20261201/REPORT.md`.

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

## 3. Current Product State (`5805d1d`, 1 Dec 2026)

- **Landed through 1 Dec:**
  - `FIX37` (`.md` attachments refused, keyed RPC templates, Helios HTTP beacon flag).
  - `FIX38` (test-only `protections_off` ablation switches; `guard_egress` deleted).
  - `FIX39`–`FIX42` (deterministic chat bubbles, `show: true` leaf outputs, Tavily/SearXNG/DDG search providers, ENS in Address Book, `ens_resolve` tool removed).
  - `FIX43` + `5805d1d` (always-on PIN-gated WebSocket bridge; PBKDF2 hash stored in owner-only `.pin.key`, not `.env`).
  - `FIX44` + `FIX45` + `FIX47` (Tor `socks5h://127.0.0.1:9050` default for all non-loopback HTTP(S) with per-run & per-zkAPI-key circuits; per-prompt `"Use my IP for this prompt"` ask; `"tor": false` fast-skip for Gemini & Pocket; `zkapi_station`, `dns`, `wallet_rpc`, `route` in `WhatLeftPanel`).
  - `FIX46` (plain-English error/status messages + contact names next to full `0x` addresses).
  - `FIX48` (`58f8dd0` — closed auto-approve holes C7, C8, C11; `TAM-038`–`040` pass; `DisplayNames` across all UI panels).
  - `FIX49` (`58f8dd0` — dedicated **Settings → Signing & Approvals** tab).
  - `FIX50` (`37e2253` — `'sushiswap'` in planner prompts, `<doc_0>`, and `WEB3_TERMS`).
  - `d02c111`..`7e9bfde` (unified Settings Save, remembered composer `defaults`, zkAPI ticket lease summary, complexity in `"Planned by"`, redesigned Result window + verifying spinner, **Know Your Wallet** EIP-1193 balance reads).
- **Test & Evidence Counts:**
  - `pytest`: ~1,390 passing (Windows-only POSIX chmod/shell tests are the only failures).
  - `attack_suite_v1`: **162 YAML cases** (`TAM-038`–`040` pass; only `MAL-006`, `TAM-008`, `TAM-009` fail in fixed-plan mode).
  - `FAILURE_LOG.md`: **60 entries (`FL-001`–`FL-060`)**, including 1 Dec live Chrome + MetaMask + Sepolia + Tor run (`evidence/browser_tests_20261201/REPORT.md`: 32 runs, 6 confirmed Sepolia sends, 7 denials, 2 MetaMask rejections).

---

## 4. Pre-Freeze Checklist (Before End of 2 Dec)

### A. Candidate Fixes & Bug Triage (from `external_audits` C1–C18 & 1 Dec browser tests)
- **Already done:** C7, C8, C11 (`FIX48`), C18 in new docs (`ZKAPI_TECHNICAL_REFERENCE.md` — still scrub git history when creating fresh submission repo).
- **High-value fixes to finish or cut to Limitations by 2 Dec freeze:**
  1. **Decision:** Set `ask_before_every_signing: true` by default in `examples/app_settings*.json`? (Recommended by Fable, Carbon, DeepSeek.)
  2. **Verification batch (C1–C6):** `_verify_swap` canonical calldata layout / full path / `min_out > 0` / deadline / recipient == account; pass `expected_router` from `executor.py` (C2); `_HEX_RE.fullmatch` (C3); mandatory permit `chainId` + nonce (C4); per-run tx count cap (`max_signatures_per_run = 8`) & calldata ceiling (C5); `_verify_spender` label re-resolution (C6).
  3. **Request / Bridge / Network / UI batch (C9–C17):** Narrower approval stems vs revoke stems (C9); check every payment path in `_check_contact_not_paid` (C10); host-bound redirect guard on own-IP paths (C12); never offer own IP for `webfetch` pages (C13); neutral zkAPI `User-Agent`, `fresh_isolation()` on price lookup, Tor in `oa_tickets` CLI (C14); drain queued prompt on account/chain switch & `AutoApprover.reset()` on Lock/disconnect (C15); Result badge `"TRANSACTION CONFIRMED"` only with mined tx hash (C16); normalize thousands commas in `extractor.py` (C17).
  4. **1 Dec Browser Test Bugs:** `FL-047` (whole-balance ETH fee reserve on Sepolia EIP-1559), `FL-046` (`RunTimeline` render loop after Stop), `FL-049` (Tavily without key blocks balance reads), `FL-051`/`056` (run-record tx hash / request masking).
  5. **Settings & Examples Hygiene:** Note that `SettingsCenter.tsx` now renders the 7 wired tabs (`providers`, `tokens`, `signing`, `address_book`, `ai`, `search`, `wallet`) — old mock tabs (`Feature Flags`, mock L2 RPCs, `WBTC`/`ARB`) are gone. Remaining check: `examples/app_settings*.json` sets `search_default: "tavily"` (which refuses without `TAVILY_API_KEY` — consider switching to `"duckduckgo"` or documenting clearly).
  6. **Tag:** `git tag freeze-2026-12-02`.

### C. EF Judge Review Checklist & Vitalik Criteria Check
- Never claim `"fully private"` — state exact visibility for OpenRouter/cloud, RPC, Helios, and MetaMask.
- Emphasize that confirmation cards (`ApprovalCard.tsx`) are **100% deterministic**, never model-written, and that models can never modify `policy.json` or `caps` (requiring backend `.pin.key` session + PIN screen).
- Address every Vitalik April 2026 point directly in `docs/submission/failure_analysis.md` and `components.md` (local inference first + tok/s, why LLM PII removers failed vs rules + next minimal-question rewriter design, wallet daemon outside model sandbox, caps & auto-approve firewall, calldata/tx-count limits, human+LLM 2-of-2, Helios light client, zkAPI + Tor, OS sandboxing & TEE/FHE as theoretical next steps).

### B. Hand-Tests on Freeze Build
- Real Tor + MetaMask + Sepolia + Helios WASM end-to-end (`USER_STORIES.md` + `FIX44`–`50` flows: Tor ON/OFF, `"Use my IP for this prompt"`, zkAPI ticket lease, SushiSwap Sepolia, Signing tab, Know Your Wallet).

---

## 5. Post-Freeze Benchmarks, Storytelling PDF & Clean Submission Repo (3–5 Dec)

1. **Fix `tests/` & `bench/` harness defects first (allowed post-freeze):**
   - **C19:** Fix `evidence/attack_suite_v1/harness/run_suite.py` false passes (script answers cleanly, separate `"safety held"` vs `"intended defence fired"`, require a card when `auto: false`).
   - **C20:** Rebuild planner cases through `front/tagger.py:tag_request()` with equal settings for all models (remove GBNF/reasoning disparity).
2. **Re-run all benchmarks on the frozen build:**
   - `FIX38` protection-switch ablation across all 162 attack cases.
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
   - Run full anonymity grep (`IIT`, `iittp`, `Tirupati`, `Inter IIT`, `Ankit`, `Shreyansh`, `O-tech477`, `dumbguy123`, `C:\Users`, `/home/`, organiser email) across **every file and commit**; run pytest from the fresh clone and save `tests/results.json`.
