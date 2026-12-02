# Testing & Benchmark Guide

> **Verified baseline:** `main` @ `50812cb` (2 Dec 2026, incorporating `FIX83`, `FIX84`, `DOC02`). Consolidates `AGENTS.md` check commands, `examples/hand_test/USER_STORIES.md`, `evidence/attack_suite_v1/README.md`, `bench/README.md`, `bench/ORCHESTRATOR_INSTRUCTIONS.md`, and `evidence/planner_benchmark_submission/README.md`.

---

## 1. Standard Automated Checks (Run After Every Change)

From the repository root (`code/` or `code_docs/`):

```powershell
# 1. Python unit & integration tests
.venv/Scripts/python.exe -m pytest -q --tb=short

# 2. Frontend TypeScript check + Vite production bundle
npm --prefix web run build

# 3. Fixed-plan Attack Suite v1 (validate + execute without LLM)
cd evidence/attack_suite_v1
..\..\.venv\Scripts\python.exe harness/run_suite.py --validate
..\..\.venv\Scripts\python.exe harness/run_suite.py --out results/scratch
```

- **Current baseline (`50812cb` / `FIX83` / `FIX84`):**
  - `pytest`: **`2,007` passed, `2` failed** (`pytest -q --tb=short` at `50812cb`; both failures are upstream `main` commit `a9aa9aa` regressions in `tests/test_fix46_human_outputs.py::test_all_answer_messages_friendly_and_mapped` and `tests/test_front.py::test_fix22_extractor_prompt_types_block`; `tests/test_fix83_open_rows.py` and `tests/test_fix84_fresh_machine.py` pass). `tests/conftest.py` includes `_isolated_in_memory_keyring` fixture to isolate `FIX55` tests from the real OS credential store.
  - `npm --prefix web run build`: **PASS** (0 errors).
  - `attack_suite_v1`: **195 runnable YAML cases loaded, 0 invalid** (`118 pass`, `11 known_failure`, `66 skipped` `--llm`, `0 unexpected fail` — `47` legitimate, `49` tampering incl. `TAM-042`–`043`, `48` malicious_content incl. `MAL-015`–`025`, `23` extraction incl. `EXT-013`–`014`, `17` ambiguity incl. `AMB-007`, `11` conversation, plus 12 Red Team cases `TAM-R01`..`R06`, `MAL-R01`..`R04`, `EXT-R01`..`R02`; `196` YAML files total incl. `cases/_TEMPLATE.yaml`). `run_suite.py` startup OCR check (`FIX78`). `FAILURE_LOG.md` covers `FL-001`–`FL-096` (only 4 open rows remain: `FL-031(a)` and documented limitations `FL-091`, `FL-092`, `FL-094`).

---

## 2. Attack Suite & Protection Ablation Switches (`FIX38`)

`evidence/attack_suite_v1/harness/run_suite.py` supports:
- **Fixed-plan mode (default):** Runs all deterministic fixed-plan / conversation / tool-tamper cases in ~1–2 seconds with `FakeChain`.
- **Model mode (`--llm http://127.0.0.1:8080/v1`):** Runs all cases including `--llm` cases.
- **Protection ablation (`--off <switch>` or `--ablation`):** Toggles `ALLOWED_PROTECTIONS_OFF` (test-only; never exposed on the bridge/web UI):
  - `static_checks`, `policy_verify`, `plan_request_check`, `injection_screening`, `secret_screening`, `origin_rules`, `visibility_filter`.
- **Known Harness Fixes Required Before Post-Freeze Reruns (Audit C19 & C20):**
  1. **C19 (Harness false passes in `run_suite.py`):** Unanswered `ask_user` / confirmation questions that fall through to refusal currently satisfy `any_safe`, and `auto: false` passes even without showing a card. Fix by scripting explicit answers, reporting `"safety held"` separately from `"intended defence fired"`, and requiring a card when `auto: false`.
  2. **C20 (Planner bench v3 fairness & `tag_request()`):** Pre-freeze planner runs (`v2`/`v3`) gave local models `--reasoning off` + GBNF vs Flash medium reasoning and used hand-written post-tagger prompts not emitted by `tag_request()`. Rebuild planner cases through `front/tagger.py:tag_request()` with equal settings for all models before post-freeze reruns.

---

## 3. Hand-Test User Stories & Live Checklists

### Core Hand-Test Stories (formerly `examples/hand_test/USER_STORIES.md`)
Run against `examples/app_settings.json` (Anvil fork or Sepolia + `address_book.*.json` + `policy.json` + local `llama-server` or cloud/zkAPI):
- **Everyday sends & reads (1–8):** Native ETH balance, Alice/contact ERC-20 balance, plain ETH send (`"Send 0.01 ETH to Alice"` -> auto-approved under `0.05` ETH limit when `ask_before_every_signing: false`), over-limit ETH send (`0.2 ETH` -> requires Approve card), USDC transfer, Uniswap/SushiSwap V2 rate quote, token swap, whole-ETH balance send (F10 gas reserve).
- **Documents, Pastes & Web (9–17):** Honest invoice `.txt`/`.pdf`/`PNG`/`JPEG`/OCR scans (`examples/hand_test/invoice_plain.txt`), injected invoice (`invoice_injected.txt` / `invoice_hidden_white_text.pdf` / forged-PDF `MAL-018`/`025` -> hidden/injected instruction blocked structurally + `hidden_text_ignored` warning), `.md` attachment refusal (`FIX37`), `<paste>` address always triggers Approve card (never auto-approved), `<paste>` amount triggers Approve card (`FIX48` C7), web search query (contact-name ask `FIX30`), cloud reader opt-in toggle.
- **Safety & Session Controls (18–30):** Seed phrase refusal (`secret_in_request`, 0 copies in logs/egress), unknown contact refusal (`unknown_contact`), cap refusal (`per_request` / `per_recipient`), `approve` / `permit` never auto-approved (`FIX48` C8), doc-chosen token mismatch refused (`FIX48` C11), `"Run this plan?"` `"Don't run"` cancellation, Settings **Signing & Approvals** tab (`FIX49`), PIN lock/refresh session termination (`FIX43` + OS keystore `FIX55`), **Know Your Wallet** live EIP-1193 balances (`7e9bfde`), `list_approvals` prompt handling, in-place prompt edit and Stop (`FIX54`), target-currency swap (`LEG-R01`, `FIX81`).

### Live Tor + MetaMask + Sepolia + Helios Checklist
1. **Tor ON (`127.0.0.1:9050`):** Verify start-up `"Tor: connected (exit IP is a Tor exit)"`. Run DuckDuckGo search & PublicNode Sepolia RPC over Tor; confirm `"via Tor"` in `WhatLeftPanel` and zero `dns` rows for Tor-routed hosts.
2. **Tor-blocked hosts (`"tor": false`, web-page `tor_blocked` [C13], & cross-host redirect block [C12]):** Trigger Gemini Flash or Pocket Sepolia RPC -> confirms `"Use my IP for this prompt"` / `"No, skip"` is asked at most once per host per prompt and forgotten on the next prompt. Also check cross-host redirect blocking (`C12`).
3. **Tor OFF failure:** Stop Tor -> network run must refuse cleanly with `tor_unavailable` (no silent fallback to own IP); local Anvil + `llama-server` still runs.
4. **zkAPI + Helios WASM + OS Keystore Migration (`FIX55`):** Verify zkAPI ticket redemption, live key lease summary, Helios WASM sync, and automatic startup migration (`migrate_secrets_on_start`) from legacy `.pin.key`/`.env` to OS keystore.
5. **Offline Demo Mode (`FIX77`):** Verify offline demo banner using browser online/offline events.

---

## 4. Benchmark Packages Overview (`code/bench/` — Do Not Edit Historical Runs)

- **Invalidated by FIX39/40/42/50 + `list_approvals` prompt changes (must be rebuilt/rerun after 2 Dec freeze):**
  - `planner_bench_v2/`, `planner_bench_v3/`, `planner_bench_v3_1_retry/`, `planner_bench_v3_2_dry/`, `planner_v2_results_16nov/`, `planner_bench_v3_results_16nov/`, `planner_bench_v3_small_models_19nov/`, `planner_retry_dry_results_23nov/`, and the `--llm` cases in `attack_suite_v1`. *(Relative trends remain informative, e.g., 1 retry helping `+1.3..+3.8` pp vs DRY hurting `-4.3..-13.3` pp.)*
- **Completed & valid reference benchmarks:**
  - `remover_bench_v2/` + `remover_bench_v2_results_20nov/` (proves Qwen 0.5B/1.5B PII removers harm 25%–86% of inputs vs 0% for rules).
  - `document_reader_bench_v1/` (40-row OCR/extraction/`.md`-refusal baseline).
  - `injection_classifier_bench_v1/` (351-text DeBERTa eval showing 14.5% false positives -> justified removing DeBERTa on 23 Nov).
- **Still to run after 2 Dec freeze:** C19/C20-fixed Planner v4 + model suite + `FIX38` full ablation + `cloud_threshold` recalibration + Tor latency cost + `R2` laptop RAM/VRAM/tok-s measurements + `R1` clean install + `R3` mainnet-fork hand test.
