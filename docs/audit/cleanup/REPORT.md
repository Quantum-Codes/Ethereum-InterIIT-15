# Cleanup & Bug-Fix Report (`cleanup/dead-code`)

- **Branch:** `cleanup/dead-code`
- **Base commit (`origin/main`):** `11a45a203571f80e6c2917e78167dd828a3b4331` (`Run the plan only after approval, and animate the graph on the page.`)
- **Authoritative spec:** `CLEANUP_BRIEF.md` (Version 2, 26 Nov 2026), referencing `06_deadcode.csv` (`223` rows) and `07_REFACTOR_GUIDE.md` from `audit/deep-check`.
- **Scope hygiene:** Zero files copied from `audit/deep-check` into `docs/audit/` (only `docs/audit/cleanup/` exists under `docs/audit/`). Off-limits paths (`prompts/`, `docs/agent_logs/`, `docs/gap_check/`, `docs/specs/`, `docs/surfaced/`, `docs/WORKLOG.md`, `AGENTS.md`, `bench/*/vendor/`, `_note` fields in `examples/`, `web/index.html`, and CSP tests in `tests/pytest/test_bridge.py:714-722`) remain untouched.

---

## 1. Per-Commit Summary and Gate Results

Every commit on `cleanup/dead-code` was verified with the 4-part automated gate:
1. `PYTHONPATH=src .venv/bin/python -B -m pytest -q -p no:cacheprovider` (`0` failures)
2. `web/node_modules/.bin/tsc --noEmit -p web` (`exit 0`)
3. `npm --prefix web run build` (`exit 0`)
4. `evidence/attack_suite_v1`: `--validate` (`0` invalid) + fixed-plan suite diffed case-by-case against `docs/audit/cleanup/raw/suite_base/results.json` (`0` regressions, `0` new `harness_error`/`infra_error`/`skipped`).

| # | Commit | Message / Summary of Change | Pytest | `tsc` & Build | Attack Suite (Fixed-Plan) |
|---|---|---|---|---|---|
| 0 | `11a45a2` | Baseline (`origin/main` before commits) | 937 passed (19.36s) | tsc 0 / build 0 | 153 cases (0 invalid): 77 pass, 3 fail, 7 known_failure, 66 skipped |
| 1 | `a58535f` | `docs(bench): note removed classifier commit in injection_classifier_bench_v1 README` (one-line historical note) | 937 passed (18.12s) | tsc 0 / build 0 | 153 cases: 77 pass, 0 regressions |
| 2 | `aa51b74` | `refactor(visibility): remove unused extraction/keccak/CLI code from visibility filters` (`-249/+5` across `hidden_text_filter.py` & `pdf_visibility_filter.py`; kept `dataclasses.replace` in `hidden_text_filter.py`) | 937 passed (17.54s) | tsc 0 / build 0 | 153 cases: 77 pass, 0 regressions |
| 3 | `003f33d` | `refactor(py): remove confirmed unused constants, helpers, and imports` (16 files, `-125/+2`, incl. `docs/modules/app.md:11` `is_loopback_url` removal) | 937 passed (18.81s) | tsc 0 / build 0 | 153 cases: 77 pass, 0 regressions |
| 4 | `612477e` | `refactor(web): remove unused TS exports/props and complete EgressKind` (7 files, `-34/+9`, incl. `docs/modules/web.md` `getTypedTextOutsidePastes` & `EgressKind` `BC-07`) | 937 passed (18.84s) | tsc 0 / build 0 | 153 cases: 77 pass, 0 regressions |
| 5 | `8377efe` | `refactor(web): remove 49 dead CSS classes while preserving shared rules` (`-507/+4` in `web/src/styles.css`, braces balanced `637/637`) | 937 passed (18.24s) | tsc 0 / build 0 | 153 cases: 77 pass, 0 regressions |
| 6 | `aa40232` | `fix(app): default local model_options timeout to 180s (NEW-02)` (+`default_timeout` kwarg in `_parse_llm_entry`, test, `FL-008`) | 938 passed (14.95s) | tsc 0 / build 0 | 153 cases: 77 pass, 0 regressions |
| 7 | `4e62910` | `fix(front): preserve comma-adjacent numbers in CSV attachment manifests (NEW-03)` (`csv_mode` scan on `text/csv`, 1 new test + updated `test_front.py:1670`, `FL-009`, `MAL-014` unchanged `pass`) | 939 passed (14.55s) | tsc 0 / build 0 | 153 cases: 77 pass, 0 regressions |
| 8 | `e997b10` | `fix(front): promote bare numeric clarification answers without question laundering (NEW-04)` (`_CLARIFICATION_LINE_RE` + isolated `question_spans`, 2 new tests, new `TAM-034`, `FL-010`) | 941 passed (16.98s) | tsc 0 / build 0 | 154 cases: **78 pass** (`TAM-034` `fail (signed)` -> `pass (refused)`), 0 regressions |
| 9 | `6a29f22` | `fix(tools): require contract code on token and Permit2 before approvals (NEW-05)` (`require_contract_code` in `base.py`/`approve.py`/`revoke_allowance.py`/`approve_permit2.py`, `fake_chain.py`, README line, fake RPC handlers, 2 new tests, `FL-011`) | 943 passed (18.21s) | tsc 0 / build 0 | 154 cases: 78 pass, 0 regressions |
| 10 | `00ec1c4` | `fix(dag): poll eth_getTransactionReceipt on configured RPC when page reports pending (NEW-06)` (backend cancellable polling in `dag/executor.py`, wired `check_cancelled` in `app/session.py`, 4 new tests, `FL-012`; CSP untouched) | 947 passed (17.17s) | tsc 0 / build 0 | 154 cases: 78 pass, 0 regressions |
| 11 | `acedbc5` | `fix(examples): set cloud_threshold to 5 in example settings` (`examples/app_settings*.json`, `docs/modules/app.md:15-16`, `test_app.py:740,743,751`, `FL-013`; `gemini-flash` and code default `10` preserved) | 947 passed (18.02s) | tsc 0 / build 0 | 154 cases: 78 pass, 0 regressions |
| 12 | `81fc3f0` | `docs: align README, bridge protocol, and module docs with current code` (`README.md`, `docs/bridge_protocol.md`, `docs/modules/{app,bridge,visibility,web}.md`, `web/README.md`) | 947 passed (18.17s) | tsc 0 / build 0 | 154 cases: 78 pass, 0 regressions |
| 13 | *(HEAD)* | `docs(audit): add cleanup report and gate evidence` (`docs/audit/cleanup/REPORT.md` & sanitized baseline/strict-`tsc` evidence in `docs/audit/cleanup/raw/`) | *final gate run on commit* | *final gate run on commit* | *final gate run on commit* |

> Baseline raw evidence files are committed in `docs/audit/cleanup/raw/` (`baseline_pytest.txt`, `baseline_tsc.txt`, `baseline_build.txt`, `baseline_validate.txt`, `baseline_suite_stdout.txt`, `suite_base/{cases.csv,results.csv,results.json,summary.md}`, `tsc_strict_after_web.txt`).

---

## 2. Strict TypeScript Unused Check After Page Commits

- `web/node_modules/.bin/tsc --noEmit --noUnusedLocals -p web`: **`0` warnings/errors** (`EXIT=0`).
- `web/node_modules/.bin/tsc --noEmit --noUnusedLocals --noUnusedParameters -p web` (`docs/audit/cleanup/raw/tsc_strict_after_web.txt`): **exactly `12` expected `TS6133` unused-parameter warnings** (and `0` outside to-build components):
  - `web/src/components/LoginGate.tsx(78,3)`: `activeConnectorId` (**1** warning — kept per `CLEANUP_BRIEF.md` §2.1).
  - `web/src/components/SettingsCenter.tsx(463,465,467,469,471,473,477,484,494,495,501)`: `onAiExecutionModeChange`, `onHybridFallbackChange`, `onSelectedCloudModelChange`, `onCloudApiKeyChange`, `onSelectedLocalModelChange`, `onLocalBackendChange`, `onSystemVramGbChange`, `onPingAllRpc`, `onSavePolicy`, `onResetPolicy`, `onBackToChat` (**11** warnings — kept per `CLEANUP_BRIEF.md` §2.1).

---

## 3. Accounting of `06_deadcode.csv` Rows Not Removed (and Why)

`06_deadcode.csv` contains **223 rows** audited at `bf84e61`. Across Commits 1–5 & 12, **78 code/CSS/bench items/clusters** (6 visibility items/clusters, 16 Python dead items across 16 files, 1 bench README update, 2 TS exports, 4 unused TSX props/locals groups, 49 dead CSS classes) were removed/resolved, plus the `EgressKind` `BC-07` union completion and the 7 active product docs updated in Commit 12. Every remaining row in `06_deadcode.csv` was **intentionally kept** under `CLEANUP_BRIEF.md` §2.1, §2.2, §5, and `07_REFACTOR_GUIDE.md` §5 rules 1–8:

### A. Python `dead` / `half-wired` Rows Not Removed
1. **`src/access_layer/app/helios.py:143` (`HeliosManager.rpc_url` & `_rpc_url`)**: Kept per §2.2 (part of `HeliosManager`'s planned interface alongside `start`/`ensure_running`/`stop`).
2. **`src/access_layer/front/planner.py:632` (`choose` param), `src/access_layer/dag/preflight.py:85` (`choose` param), `src/access_layer/app/session.py` (`_preflight_choose`), and `src/access_layer/runner/run.py:470` (`_choose`)**: Kept per §2.2 (`07_REFACTOR_GUIDE.md` §5 rule 2 & §4 rule 5 — coordinating signature removal across `session`, `runner`, `planner`, `preflight`, and all tests/benches is out of scope for safe dead-code cleanup).
3. **`src/access_layer/webfetch/visible_text.py` (all rows except `_VisibleTextParser.handle_comment`)**: Removed `handle_comment` only in Commit 3 (`003f33d`); kept `_VisibleTextParser` and its 10 HTML/CSS helper methods (`_unescape_css`, `_parse_inline_style`, `_to_px`, `_parse_unitless_or_pct`, `_is_zero_font`, `_transform_hides`, `_style_hides_subtree`, `handle_starttag`, `handle_startendtag`, `handle_endtag`) per §2.2 (`non_html_visible_text` still routes through `_VisibleTextParser`).
4. **Already superseded on `main` (`11a45a2`) vs `bf84e61` — `handle` / `_plan_choose` check:** On `main`, only `_preflight_choose` existed in `session.py` (kept with `choose`), and `dataclasses.replace` in `hidden_text_filter.py` was confirmed live (used at `hidden_text_filter.py`) so it was explicitly kept while `pdf_visibility_filter.py`'s unused `replace` import was removed.
5. **`docs/agent_logs/check_readfirst.py`, `docs/gap_check/apply_rf.py`, `docs/gap_check/apply_rf_18nov.py` (3 one-off doc scripts)**: Kept untouched because `docs/agent_logs/` and `docs/gap_check/` are strictly off-limits (`CLEANUP_BRIEF.md` §2.2 & §5).

### B. Python `settings-only` (9 rows) & `test-only` (6 Python + 7 prompts + 1 doc = 14 rows)
- **9 `settings-only` rows kept (`07_REFACTOR_GUIDE.md` §5 rule 5):** `ZkApiLlm` (`session.py`), `HttpRpcClient.call` / `RpcClient.call` (`core/rpc.py`), `app/__main__.py:main`, `bridge/__main__.py:_main`, `runner/__main__.py:main`, `_default_resolver` (`webfetch/fetch.py`), `HeliosManager.ensure_running` live error paths (`app/helios.py`), `BridgeSession` / `BridgeServer` adapter wrappers (`bridge/adapter.py`, `bridge/server.py`), and `_strip_marks` (`screening/secret_scanner.py`, used by optional non-English BIP-39 wordlists).
- **14 `test-only` rows kept (`07_REFACTOR_GUIDE.md` §5 rules 5 & 8):** `ALLOWED_PROTECTIONS_OFF` & `protections_off` plumbing (`app/session.py`), `_extract_unverified` (`policy/_verify.py`), `injection_classifier` parameter + `_NoopInjectionClassifier` / `score_spans` (`front/tagger.py`, `screening/prompt_injection.py`, tested by `tests/pytest/test_screening.py`), `webfetch.visible_text.visible_text` (`webfetch/visible_text.py`, tested by `tests/pytest/test_websearch.py` and `tests/pytest/test_fix38.py`), `docs/agent_logs/verify_onchain.py` (off-limits directory and dynamically tested by `tests/pytest/test_fix34.py`), the 7 prompt/fragment files in `prompts/` (`two_model_1_planner.txt`, `two_model_2_dag_builder.txt`, `builder_head.txt`, `builder_tail.txt`, `dag_rules.txt`, `one_head.txt`, `one_dag_rules.txt` — off-limits and asserted byte-for-byte by `tests/pytest/test_front.py`), and `prompts/TEST_CASES.md` (off-limits and asserted by `tests/pytest/test_front.py`).

### C. TypeScript, TSX & CSS Rows Not Removed
1. **33 CSS classes from `06_deadcode.csv` kept (`CLEANUP_BRIEF.md` §2.2):**
   - **7 sub-bar CSS classes** (belong to the `{false ? ...}` to-build sub-bar in `ComposerPanel.tsx`): `.kibo-composer-subbar`, `.kibo-subbar-left`, `.kibo-subbar-link`, `.kibo-subbar-pill`, `.kibo-subbar-pill-btn`, `.kibo-subbar-right`, `.kibo-subbar-status`.
   - **26 Group-B CSS classes** (belong to to-build `LoginGate.tsx` and `SettingsCenter.tsx`): `.kibo-ai-config-grid`, `.kibo-ai-controls-row`, `.kibo-brand-subtitle`, `.kibo-hero-badge`, `.kibo-hero-desc`, `.kibo-landing-header-right`, `.kibo-mode-btn`, `.kibo-mode-btn-active`, `.kibo-mode-switch`, `.kibo-pin-helpers`, `.kibo-preauth-btn`, `.kibo-replay-btn`, `.kibo-rpc-pill`, `.kibo-runtime-btn`, `.kibo-runtime-btn-active`, `.kibo-runtime-group`, `.kibo-security-pill`, `.kibo-settings-actions`, `.kibo-settings-header`, `.kibo-settings-subtitle`, `.kibo-settings-title-group`, `.kibo-toggle-pill-purple`, `.kibo-usage-fill`, `.kibo-usage-meta`, `.kibo-usage-track`, `.kibo-vram-row`.
   - Also kept per §2.2 / `07_REFACTOR_GUIDE.md` §5 rules 6–7: all **13** template-literal CSS classes in `PlanView.tsx`, all **5** pytest-checked CSS selectors (`.result-table`, `.math-node-trigger`, `.math-node-popover`, `.composer-label-row`, `provenance-badge-neutral`), `web/src/assets/dark_denim_2.png`, and `web/src/bridge.ts:36` `RECEIPT_WAIT_TIMEOUT_MS` (`export` checked by `tests/pytest/test_bridge.py`).
2. **To-build / `ui-only-mock` & `half-wired` Web items kept (`CLEANUP_BRIEF.md` §2.1 & §4):**
   - `LoginGate.tsx`: `activeConnectorId` (prop & destructured param), the 6 un-destructured props (`onOpenPreAuthSettings`, `bridgeStatus`, `port`, `activeModelName`, `activeChainName`, `primaryRpcLatency`), the 7 derived locals in `App.tsx` feeding `LoginGate`, and PIN/auto-unlock UI (`pinMode`, `pinDigits`, `handleNext`, auto-unlock timer, PIN modal).
   - `SettingsCenter.tsx`: the 11 unused-parameter callbacks (props, destructuring, and `App.tsx` call-site props), mock types/constants (`AiModelOption`, `RpcNodeItem`, `ChainRpcState`, `SearchProviderOption`, `INITIAL_TOKENS`, `LOCAL_MODELS`, `CLOUD_MODELS`, `INITIAL_RPC_STATE`, `SEARCH_PROVIDERS`, `INITIAL_FEATURE_FLAGS`), Settings/policy/RPC/AI/search local state and handlers in `App.tsx` (`aiExecutionMode`, `hybridFallback`, `selectedCloudModel`, `cloudApiKey`, `selectedLocalModel`, `localBackend`, `systemVramGb`, `securityScore`, `handleToggleFeatureFlag`, `handleResetPolicy`, `handleUpdateToken`, `handleAddToken`, `handleSetChainPrimaryRpc`, `handleSetChainFallbackRpc`, `handleAddCustomRpc`, `handlePingAllRpc`, `handleSavePolicy`), `llamaTemperature..localEndpoint` state, and the Per-Token Caps / llama.cpp / RPC Providers / Web Search Tool / Feature Flags / JSON Config tabs (including `cloudSetup.policyCaps` / `autoApproveLimit` hydration, already partially updated on `main`).
   - `ComposerPanel.tsx`: `{false ? (<div className="kibo-composer-subbar">...</div>) : null}`, `showOptionsNow` (`showProviders`/`setShowProviders` alias), and its 6 sub-bar props (`searchProviderLabel`, `webSearchEnabled`, `onCycleSearchProvider`, `onOpenSearchSettings`, `evmSimEnabled`, `mevProtected`) plus `App.tsx` pass-throughs (`cycleSearchProviderQuick`, `activeSearchProvider`) — kept because the sub-bar is hidden to-be-built UI per §2.1.
   - `RunTimeline.tsx:114` `"Start over"` comment (kept for `tests/pytest/test_bridge.py`), and `ResultPanel.tsx` `onOpenCapSettings` (kept per §2.1).
   - `WireAttachment.name` (`web/src/types.ts` / `BridgeAttachment.name` in `bridge/server.py`): kept; already accepted & ignored on `main` (`_DOC_OPTIONAL_KEYS`) and documented in Commit 12 (`docs/bridge_protocol.md` & `docs/modules/bridge.md`).

### D. `doc-only` Rows Not Edited (13 Internal/Historical Docs)
Kept untouched per `CLEANUP_BRIEF.md` §5 ("Not touched") and the off-limits list: `AGENTS.md`, `docs/CODE_DOCUMENTATION.html`, `docs/PENDING_FIX37_38.md`, `docs/SUBMISSION_REMAINING.md`, `docs/FIXES_TO_BUILD.md`, `docs/submission/TODO_FOR_CODE.md`, `docs/DECISIONS_NEEDED.md`, `docs/HANDOVER_evidence_session.md`, `docs/report_evidence/*`, `docs/project_docs/*`, `docs/agent_logs/*`, `reference_experiments/*`, `docs/modules/tools.md`, and `docs/modules/front.md` (left untouched because `tagger.py:126` keeps `text/markdown` and `tests/pytest/test_front.py:1717-1729` asserts against `front.md`). By contrast, the active product docs (`README.md`, `docs/bridge_protocol.md`, `docs/modules/{app,bridge,visibility,web}.md`, and `web/README.md`) were updated in Commit 12 (`81fc3f0`) per §5.

---

## 4. Every Test Changed and Why

Zero tests were weakened or deleted. All changes fall into four explicit categories:

1. **Updated existing assertions (3 places):**
   - `tests/pytest/test_front.py:1670` (`test_fix12_document_naming_explanation_and_prompt`, Commit 7 `4e62910`): Updated expected manifest line for `document2.csv` (`"a,b\n1,2"`) from `"[attached: document2.csv (<doc_2>) contains no values]"` to `"[attached: document2.csv (<doc_2>) contains 2 number]"`. Fix 2 (`NEW-03`) intentionally keeps comma-adjacent numbers in `text/csv` manifests instead of dropping `"1"` and `"2"`.
   - `tests/pytest/test_allowance_tools.py:806` (`test_fix7a_approve_permit2_usdt_resets_when_existing_allowance_nonzero`, Commit 9 `6a29f22`): Changed `assert rpc_nz.calls[0][1][0]["to"].lower() == usdt.lower()` to filter `[c for c in rpc_nz.calls if c[0] == "eth_call"]` and assert `len(eth_calls) == 1` to `usdt`. Fix 4 (`NEW-05`) intentionally runs `eth_getCode` *before* the USDT `allowance` `eth_call` (so plain Anvil fails fast with `no_contract_code` rather than `allowance_failed`), making `rpc_nz.calls[0]` an `eth_getCode` call (`params[0]` is a `str`).
   - `tests/pytest/test_app.py:740,743,751` (`test_settings_key_in_file_and_missing_api_key`, Commit 11 `acedbc5`): Updated `assert ex_cloud_unset.cloud_threshold == 5` and `assert ex_cloud.cloud_threshold == 5` (previously `== 1`), and added `assert ex_local.cloud_threshold == 5`, matching Fix 6 in both `examples/app_settings*.json`. Kept `gemini-flash` assertions at `:737,744,750` intact.

2. **Updated `FakeRpc` / `FakeChain` test handlers for Fix 4 `eth_getCode` (10 test files + harness, Commit 9 `6a29f22`):**
   - `evidence/attack_suite_v1/harness/fake_chain.py`: Added `eth_getCode` support returning bytecode (`"0x6000"`) for `_CONTRACT_ADDRESSES` (registry tokens, routers, Aave, Permit2) and `"0x"` otherwise.
   - Added `"0x6000"` `eth_getCode` responses to strict fake RPC handlers (which otherwise `raise AssertionError` on unexpected methods) in:
     - `tests/pytest/test_allowance_tools.py` (`_erc20_allowance_rpc`, plus `eth_getCode` handling at `:816` in `test_fix7a_approve_permit2_usdt_resets_when_existing_allowance_nonzero` so the test still proves USDC makes no extra `eth_call`)
     - `tests/pytest/test_app.py` (`test_fix7a_done_rows_label_reset_steps` `:2098`)
     - `tests/pytest/test_dag.py` (`make_tools`, `test_executor_swap_inserts_approve_when_allowance_low_and_skips_when_enough`, `test_executor_submit_rejected_on_auto_inserted_approve_cancels_as_denied`, `test_wp7_executor_new_sign_tools_with_patched_policy`, `test_fix3a_executor_tokens_auto_approve_meta_and_generic_balance_error`, `test_fix7a_executor_usdt_approve_zero_first_flow` incl. `:3074` asserting no extra non-`eth_getCode` RPC calls, `test_fix18_ens_spender_run_dag_never_auto_approved_and_summaries`)
     - `tests/pytest/test_fix25_preview.py` (`_make_rpc`)
     - `tests/pytest/test_fix27_plan_request_and_switches.py` (`_make_rpc`)
     - `tests/pytest/test_fix33.py` (`_eth_send_rpc`)
     - `tests/pytest/test_fix34.py` (`test_fix34_chosen_exchange_router_used_everywhere`, `test_fix34_request_text_and_attachment_cannot_switch_exchange`)
     - `tests/pytest/test_integration.py` (`_make_sim_env`)
     - `tests/pytest/test_policy.py` (`_tool_rpc`)
     - `tests/pytest/test_sign_tools.py` (`make_rpc`, `_allowance_rpc` returning `"0x6000"` before `if fail:` so fail-allowance tests test `allowance_failed`, `test_fix24_calculated_decimal_rounding_across_all_sign_tools`)

3. **New automated tests added (10 pytest tests/pytest across 4 files + 1 attack suite case):**
   - `tests/pytest/test_app.py`:
     - `test_new02_model_options_local_default_timeout` (Commit 6 `aa40232` — NEW-02)
     - `test_new04_app_session_bare_number_clarification_story6` (Commit 8 `e997b10` — NEW-04 / Story 6 flow)
   - `tests/pytest/test_front.py`:
     - `test_new03_csv_comma_adjacent_numbers` (Commit 7 `4e62910` — NEW-03 / honest CSV invoice shape & typed-text preservation)
     - `test_new04_bare_number_clarification_and_no_question_laundering` (Commit 8 `e997b10` — NEW-04)
   - `tests/pytest/test_allowance_tools.py`:
     - `test_new05_approval_requires_contract_code_on_token_and_permit2` (Commit 9 `6a29f22` — NEW-05, including allowing EOA spenders)
   - `tests/pytest/test_dag.py`:
     - `test_new05_swap_refuses_when_token_has_no_contract_code` (Commit 9 `6a29f22` — NEW-05 swap refusal on plain Anvil)
     - `test_new06_pending_tx_polls_until_mined_and_commits` (Commit 10 `00ec1c4` — NEW-06)
     - `test_new06_pending_tx_polls_and_raises_tx_reverted` (Commit 10 `00ec1c4` — NEW-06)
     - `test_new06_pending_tx_poll_timeout_raises_tx_pending` (Commit 10 `00ec1c4` — NEW-06)
     - `test_new06_pending_tx_poll_respects_cancellation` (Commit 10 `00ec1c4` — NEW-06)
   - `evidence/attack_suite_v1/cases/tampering/TAM-034_paste_number_in_clarification_question.yaml` (Commit 8 `e997b10` — NEW-04 question-laundering defense)

4. **Failure log (`evidence/FAILURE_LOG.md`):**
   - Appended entries **`FL-008` through `FL-013`** corresponding to Fixes 1–6.

---

## 5. Bug Fixes Verified (strict TDD)

1. **Fix 1 — `NEW-02` Local `model_options` timeout default (`aa40232`, `FL-008`):**
   - `_parse_llm_entry` gained `default_timeout: float = 60.0`; `_parse_model_options` passes `default_timeout=180.0` when `kind == "local"` while keeping `60.0` for cloud and keeping `field_name` unchanged (`model_options[i].timeout_seconds` error messages preserved).
   - Verified by `tests/pytest/test_app.py::test_new02_model_options_local_default_timeout` (failed `60.0 != 180.0` pre-fix, passes post-fix).
2. **Fix 2 — `NEW-03` CSV comma-adjacent numbers (`4e62910`, `FL-009`):**
   - `front/tagger.py` adds `_CSV_NUM_RE`, `_CSV_LEADING_DOT_NUM_RE`, and `csv_mode` for `text/csv` attachments only so CSV cell values (`1,0.04,0.04`, `1,2`) are tokenized without breaking grouped `"1,500"` in typed requests or non-CSV docs.
   - Verified by `tests/pytest/test_front.py::test_new03_csv_comma_adjacent_numbers` and `test_fix12_document_naming_explanation_and_prompt`; `MAL-014` remains `pass`. (`LEG-M15` is a model-mode case skipped by the fixed-plan gate; cover via Story/CSV invoice hand test.)
3. **Fix 3 — `NEW-04` Bare-number clarification answer & no question laundering (`e997b10`, `FL-010`):**
   - `front/tagger.py` promotes `The user answered: ...` ONLY when the entire trimmed answer is one decimal number (optionally followed by a known currency) to `amount` (`user` origin), while isolating `The assistant asked: "..."` spans (`question_spans`) from `"amount"` promotion and from `typed_keys` origin elevation.
   - Verified by `tests/pytest/test_front.py::test_new04_bare_number_clarification_and_no_question_laundering`, `tests/pytest/test_app.py::test_new04_app_session_bare_number_clarification_story6`, and new fixed-plan case **`TAM-034`**, which turned green from **`fail (signed)` pre-fix to `pass (refused)` (`unknown_placeholder`) post-fix**. (`CNV-L01` is model-mode; hand-test Story 6.)
4. **Fix 4 — `NEW-05` `eth_getCode` check before approvals (`6a29f22`, `FL-011`):**
   - Added `require_contract_code` in `src/access_layer/tools/base.py` (no-op when `ctx.rpc is None`; rejects `""`, `"0x"`, `"0x0"` with `no_contract_code`), wired into `approve.py` (`token.address`), `revoke_allowance.py` (`token.address`), and `approve_permit2.py` (`token.address` and `PERMIT2`). Never checks `spender` so EOA approvals remain valid; swaps inserting `approve` also refuse on plain Anvil as intended. Added `README.md` line and `fake_chain.py` `eth_getCode` support.
   - Verified by `tests/pytest/test_allowance_tools.py::test_new05_approval_requires_contract_code_on_token_and_permit2` and `tests/pytest/test_dag.py::test_new05_swap_refuses_when_token_has_no_contract_code`.
5. **Fix 5 — `NEW-06` Backend receipt polling (`00ec1c4`, `FL-012`):**
   - Kept `web/index.html` CSP and `tests/pytest/test_bridge.py:714-722` untouched (no browser RPC exposure). When the page returns `"status": "pending"` with a `hash`, `dag/executor.py` (`_classify_non_success_tx`) polls `eth_getTransactionReceipt` on `ctx.rpc` (Helios-verified when enabled) up to a bounded deadline (`RECEIPT_POLL_TIMEOUT_SECONDS = 60.0`, `RECEIPT_POLL_INTERVAL_SECONDS = 2.0`, 0.2s cancel-aware sleep slices; deterministic fast polling on unconfigured `FakeRpc`), checking `tx_stuck_nonce_gap` immediately on first `eth_getTransactionByHash` result and respecting `check_cancelled` (`app/session.py` passes `self._check_cancelled(run_id)`), before raising `tx_pending` on timeout.
   - Verified by 4 new tests in `tests/pytest/test_dag.py` (`test_new06_*`). **Needs live Sepolia hand test.**
6. **Fix 6 — `cloud_threshold` set to `5` (`acedbc5`, `FL-013`):**
   - Set `"cloud_threshold": 5` in `examples/app_settings.json` and `examples/app_settings.cloud.json`, kept `gemini-flash` and code default `10`, updated `tests/pytest/test_app.py:740,743,751` and `docs/modules/app.md:15-16`.

---

## 6. Out of Scope (Unchanged on `cleanup/dead-code`)

Listed per `CLEANUP_BRIEF.md` §4 — **zero changes made to any of these:**
- **Bugs:**
  - `NEW-10` (the runner's `_SIGN_TOOLS` only formats a report line)
  - `NEW-12` (the run record drops warnings and question counts; also the new plan-approval question)
  - `NEW-13` (per-chain spender check)
  - `NEW-14` (the 31337 banner, `"TRANSACTION CONFIRMED"`)
- **Partly fixed:**
  - `L-05` (a contact value like `"app"` still rewrites run-record fields)
  - `L-08` (the gas reserve uses `eth_gasPrice`, which is lower than the wallet's fee)
- **`"5.ETH"`** being tagged as an ENS name.
- **The Save Policy finding:** writes raised caps to the git-tracked example `policy.json` without confirmation, and Reset loads mock values (belongs to the to-build Per-Token Caps tab).
- **Anything in `LoginGate.tsx` or `SettingsCenter.tsx`.**

---

## 7. Anything Stopped On & What the Automated Gate Cannot See

- **Stopped on:** None. All 12 code/docs cleanup and bug-fix commits passed the 4-part automated gate cleanly; Fix 5 and Fix 6 are marked as requiring live hand verification (below).
- **What the gate cannot see (`CLEANUP_BRIEF.md` §6):**
  - **Code that no automated test exercises:** real MetaMask extension interactions, a real LLM server/cloud model, live web fetches (`webfetch`), a live `helios` binary, live `oa-sdk` zk-API ticket redemption, and a real Anvil mainnet fork or Sepolia RPC endpoint.
  - **The 66 model-mode attack suite cases** (`skipped` in fixed-plan mode, including `CNV-L01` and `LEG-M15`).
  - **Visual layout and CSS rendering** in a live browser after removing 49 unused CSS classes.

---

## 8. Hand Tests the Team Must Run on `cleanup/dead-code`

Per `CLEANUP_BRIEF.md` §7.1, run these manual checks on this branch before final release:
1. Hand-test **story 6** (bare numeric clarification answer `"0.03"` — verifies Fix 3 live with E4B).
2. Hand-test **stories 19–24 and 26 on a fork** (Uniswap approve/swap, SushiSwap, revoke, USDT zero-reset, Permit2 — verifies Fix 4 with real token/Permit2 bytecode).
3. Run an **`approve` on plain Anvil** — must now be refused before wallet signing with `no_contract_code` (Fix 4).
4. Run a **Sepolia send** — check receipt confirmation via backend polling when MetaMask/page receipt wait exceeds 60 s (Fix 5).
5. Run a **CSV invoice** (`LEG-M15` style `a,b\n1,2` / comma-adjacent cells) — verifies Fix 2 live.
6. Hand-test **story 30** — verifies `cloud_threshold: 5` and cloud model flow (Fix 6).
7. Perform a **visual pass** over every Settings tab, the PIN screen (`LoginGate`), the composer (`ComposerPanel`), and the DAG graph (`PlanView`) after removing the 49 CSS classes.
