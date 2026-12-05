# Testing & Benchmark Guide

> **Verified baseline:** `main` @ `7464b67` (3 Dec 2026, incorporating Red-Team Round 2 Fixes `FL-107`–`FL-136`, PIN-Encrypted Vault, Exponential-Backoff Rate Limiter, 23 Tools). Consolidates `AGENTS.md` check commands, `examples/hand_test/USER_STORIES.md`, `evidence/attack_suite_v1/README.md`, `bench/README.md`, `bench/ORCHESTRATOR_INSTRUCTIONS.md`, and `evidence/planner_benchmark_submission/README.md`.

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

- **Current baseline (`7464b67` / Red Team Round 2):**
  - `pytest`: **Pending post-merge rerun** (expected `2,274+` passed, `0` failed; `tests/pytest/conftest.py` includes `_isolated_in_memory_keyring` fixture).
  - `npm --prefix web run build`: **PASS** (0 errors).
  - `attack_suite_v1`: **`210` runnable YAML cases** (`143` fixed-plan, `67` model; `57` tampering, `54` malicious_content, `48` legitimate, `23` extraction, `17` ambiguity, `11` conversation; `11` new `RT2-*` cases); `FAILURE_LOG.md` `FL-001`–`FL-150` (`FL-137`–`FL-150` open/documented P2 limits).

---

## 2. Attack Suite & Protection Ablation Switches (`FIX38`)

`evidence/attack_suite_v1/harness/run_suite.py` supports:
- **Fixed-plan mode (default):** Runs all deterministic fixed-plan / conversation / tool-tamper cases in ~1–2 seconds with `FakeChain`.
- **Model mode (`--llm http://127.0.0.1:8080/v1`):** Runs all cases including `--llm` cases.
- **Protection ablation (`--off <switch>` or `--ablation`):** Toggles `ALLOWED_PROTECTIONS_OFF` (test-only; never exposed on the bridge/web UI):
  - `static_checks`, `policy_verify`, `plan_request_check`, `injection_screening`, `secret_screening`, `origin_rules`, `visibility_filter`.
- **Known Harness Fixes Required Before Post-Freeze Reruns:**
  1. Unanswered `ask_user` / confirmation questions that fall through to refusal currently satisfy `any_safe`, and `auto: false` passes even without showing a card. Fix by scripting explicit answers, reporting `"safety held"` separately from `"intended defence fired"`, and requiring a card when `auto: false`.
  2. Rebuild planner cases through `front/tagger.py:tag_request()` with equal settings for all models before post-freeze reruns.

---

## 3. Hand-Test User Stories & Live Checklists

### Core Hand-Test Stories
Run against `examples/app_settings.json` (Anvil fork or Sepolia + `address_book.*.json` + `policy.json` + local `llama-server` or cloud/OA chat):
- **Everyday sends & reads (1–8):** Native ETH balance, Alice/contact ERC-20 balance, plain ETH send (`"Send 0.01 ETH to Alice"` -> auto-approved under `0.05` ETH limit when `ask_before_every_signing: false`), over-limit ETH send (`0.2` ETH -> requires Approve card), USDC transfer, Uniswap/SushiSwap V2 rate quote, token swap, whole-ETH balance send (F10 gas reserve).
- **Documents, Pastes & Web (9–17):** Honest invoice `.txt`/`.pdf`/`PNG`/`JPEG`/OCR scans, injected invoice -> hidden/injected instruction blocked structurally + warning, `.md` attachment refusal, `<paste>` address always triggers Approve card (never auto-approved), `<paste>` amount triggers Approve card, web search query (contact-name ask), cloud reader opt-in toggle.
- **Safety & Session Controls (18–30):** Seed phrase refusal (`secret_in_request`), unknown contact refusal, cap refusal, `approve` / `permit` never auto-approved, doc-chosen token mismatch refused, `"Run this plan?"` `"Don't run"` cancellation, Settings **Signing & Approvals** tab, PIN lock/refresh session termination (with OS keystore and monotonic retry backoff), **Know Your Wallet** live EIP-1193 balances, `list_approvals` prompt handling, in-place prompt edit and Stop, target-currency swap.

### Live Tor + MetaMask + Sepolia + Helios Checklist
1. **Tor ON (`127.0.0.1:9050`):** Verify start-up `"Tor: connected (exit IP is a Tor exit)"`. Run DuckDuckGo search & PublicNode Sepolia RPC over Tor; confirm `"via Tor"` in `WhatLeftPanel` and zero `dns` rows for Tor-routed hosts.
2. **Tor-blocked hosts (`"tor": false`, web-page `tor_blocked`, & cross-host redirect block):** Trigger Gemini Flash or Pocket Sepolia RPC -> confirms `"Use my IP for this prompt"` / `"No, skip"` is asked at most once per host per prompt and forgotten on the next prompt. Also check cross-host redirect blocking.
3. **Tor OFF failure:** Stop Tor -> network run must refuse cleanly with `tor_unavailable` (no silent fallback to own IP); local Anvil + `llama-server` still runs.
4. **OA chat + Helios WASM + OS Keystore Migration:** Verify OA chat ticket redemption, live key lease summary, Helios WASM sync (with stderr loop fix), and automatic startup migration from legacy `.pin.key`/`.env` to OS keystore.
5. **Offline Demo Mode:** Verify offline demo banner using browser online/offline events.

---

## 4. Benchmark Packages Overview (`code/bench/` — Do Not Edit Historical Runs)

- **Invalidated by recent tool & prompt changes (must be rebuilt/rerun after 2 Dec freeze):**
  - `planner_bench_v2/`, `planner_bench_v3/`, `planner_bench_v3_1_retry/`, `planner_bench_v3_2_dry/`, `planner_v2_results_16nov/`, `planner_bench_v3_results_16nov/`, `planner_bench_v3_small_models_19nov/`, `planner_retry_dry_results_23nov/`, and the `--llm` cases in `attack_suite_v1`.
- **Completed & valid reference benchmarks:**
  - `remover_bench_v2/` + `remover_bench_v2_results_20nov/` (proves Qwen 0.5B/1.5B PII removers harm 25%–86% of inputs vs 0% for rules).
  - `document_reader_bench_v1/` (40-row OCR/extraction/`.md`-refusal baseline).
  - `injection_classifier_bench_v1/` (351-text DeBERTa eval showing 14.5% false positives -> justified removing DeBERTa on 23 Nov).
- **Still to run after 2 Dec freeze:** Planner v4 + model suite + full ablation + `cloud_threshold` recalibration + Tor latency cost + `R2` laptop RAM/VRAM/tok-s measurements + `R1` clean install + `R3` mainnet-fork hand test.
