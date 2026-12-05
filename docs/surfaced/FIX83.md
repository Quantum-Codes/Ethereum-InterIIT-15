# FIX83: open failure-log row audit, small fixes, and status refresh

Audited all 22 rows in `evidence/FAILURE_LOG.md` whose status started with `open` (`FL-019`, `FL-021`–`025`, `FL-027`–`028`, `FL-030`, `FL-031(a)`, `FL-048`–`052`, `FL-055`–`056`, `FL-090`–`094`).

- **13 rows** were already fixed in earlier commits (`fc7efeb`, `e0f584a`, `FIX67`, `FIX68`, `FIX69`, `FIX70`) and verified in current code/tests; statuses updated with commit/file/test evidence.
- **5 rows** (`FL-048` + backend completion of `FL-019`/`FL-027`, `FL-051`, `FL-056`, `FL-093`) had small, safe fixes implemented now with regression tests in `tests/pytest/test_fix83_open_rows.py`.
- **4 rows** remain open (`FL-031(a)` needs browser verification at 720 px; `FL-091`, `FL-092`, and `FL-094` stay open as documented limitations for `failure_analysis.md` and were appended to `docs/SUBMISSION_REMAINING.md`).

## Row-by-row verdict table

| Row | Verdict | Evidence | Change made |
|---|---|---|---|
| FL-019 | fixed (`fc7efeb` + FIX83) | `web/src/state.ts:2708-2722` (`fc7efeb`); `src/access_layer/app/display_names.py` `friendly_error_message`; `tests/pytest/test_fix83_open_rows.py` | Completed backend `friendly_error_message` handling for `planner_error` (`unsupported_action`, `needs_explicit_steps`, `forbidden_flow`) so it no longer overrides `state.ts`; updated status |
| FL-021 | already fixed (`fc7efeb`) | `web/src/components/ComposerPanel.tsx:895-899` hides textarea behind running bar when `runActive`; line 307 computes `charCount` from `wireTextPreview.length` | Status updated in `FAILURE_LOG.md` |
| FL-022 | already fixed (`fc7efeb`) | `web/src/bridge.ts:775-792` clears `awaitingRunStart` and ends submitting on pre-run errors | Status updated in `FAILURE_LOG.md` |
| FL-023 | already fixed (`fc7efeb`) | `web/src/bridge.ts:1934` and `:1114` call wagmi `reconnect(config)` on startup and before signing | Status updated in `FAILURE_LOG.md` |
| FL-024 | already fixed (`fc7efeb` + `e0f584a`) | `web/src/App.tsx:1271-1286` resets from live backend policy and confirms cap diffs; `src/access_layer/app/session.py:4214-4240` logs diffs and syncs `AutoApprover._policy` (`tests/pytest/test_app.py`; second PIN dropped in FL-039) | Status updated in `FAILURE_LOG.md` |
| FL-025 | already fixed (`e0f584a`) | `src/access_layer/policy/plan_request.py:174-180` `_DELEGATED_SPEND_PATTERNS`; `LEG-024_let_uniswap_spend_approve.yaml`; `tests/pytest/test_policy.py` | Status updated in `FAILURE_LOG.md` |
| FL-027 | already fixed (`e0f584a` + `fc7efeb`, refined in FIX83) | `unsupported_action` in `src/access_layer/front/planner.py:57` and `prompts/one_model.txt` (`tests/pytest/test_front.py`); action-naming message in `display_names.py` (`tests/pytest/test_fix83_open_rows.py`) | Status updated in `FAILURE_LOG.md` |
| FL-028 | already fixed (`fc7efeb`) | `web/src/bridge.ts` StrictMode WS retry; `web/src/components/HeaderBar.tsx:207-211` shows "Reconnect bridge" whenever disconnected without requiring `address` | Status updated in `FAILURE_LOG.md` |
| FL-030 | already fixed (`e0f584a`) | `src/access_layer/policy/summaries.py:72-76`; `TAM-037_math_paste_provenance_label.yaml`; `tests/pytest/test_policy.py` | Status updated in `FAILURE_LOG.md` |
| FL-031(a) | stays open (needs browser) | Responsive layout at 720 px cannot be verified without browser (UI revamped with collapsible left sidebar); not a limitation for `failure_analysis.md` | Clarified reason in `FAILURE_LOG.md` |
| FL-048 | fixed in FIX83 | `src/access_layer/app/display_names.py` `friendly_error_message`; `tests/pytest/test_fix83_open_rows.py::test_fl048_*` | Mapped `unsupported_action` (direct or wrapped in `planner_error`) to a message naming the unsupported action and listing supported actions |
| FL-049 | already fixed (`FIX67`, `cd52126`) | `src/access_layer/app/session.py`, `web/src/App.tsx`; `tests/pytest/test_fix41_search_providers.py` FL-049 tests pass | Status updated in `FAILURE_LOG.md` |
| FL-050 | already fixed (`FIX68`, `b354319`) | `src/access_layer/app/session.py`, `web/src/App.tsx`, `web/src/state.ts`; `tests/pytest/test_fl050_fl090_hidden_text_warnings.py` passes | Status updated in `FAILURE_LOG.md` |
| FL-051 | fixed in FIX83 | `src/access_layer/app/run_record.py` (`_TX_HASH_RE`, `_scrub_string`, `_scrub_recursive`); `tests/pytest/test_fix83_open_rows.py::test_fl051_*` | Exempted valid 32-byte `signed[].hash` / `tx_hash` fields from `hex_private_key` redaction while keeping configured secrets and 32-byte private keys redacted everywhere else |
| FL-052 | already fixed (`FIX70`, `8f270cc`) | `src/access_layer/app/session.py`, `web/src/components/RunTimeline.tsx`, `web/src/bridge.ts`; `tests/pytest/test_fix39_messages.py` FL-052 tests pass | Status updated in `FAILURE_LOG.md` |
| FL-055 | already fixed (`FIX69`, `ac29933`) | `src/access_layer/front/llm.py`, `src/access_layer/app/display_names.py`, `src/access_layer/app/model_catalog.py`, `web/src/state.ts`; `tests/pytest/test_front.py` FL-055 tests pass | Status updated in `FAILURE_LOG.md` |
| FL-056 | fixed in FIX83 | `src/access_layer/app/session.py`, `src/access_layer/app/run_record.py`; `tests/pytest/test_fix83_open_rows.py::test_fl056_*` | Stored `tracking.masked_request` in `session.py`, preferred it in `finalize_and_save_run_record`, fixed sentence-ending period boundary regex (`to Shallini.`), and replaced `<name>` fallback with `<contact_N>` |
| FL-090 | already fixed (`FIX68`, `b354319`) | `tests/pytest/test_fl050_fl090_hidden_text_warnings.py` FL-090 tests pass | Status updated in `FAILURE_LOG.md` |
| FL-091 | stays open (limitation) | Fiat totals are tagged as plain numbers rather than crypto amounts; changing tagger/planner right before freeze risks amount/cap regressions | Kept open with limitation note in `FAILURE_LOG.md` and appended to `docs/SUBMISSION_REMAINING.md` |
| FL-092 | stays open (limitation) | RapidOCR line/column grouping on skewed photos and tight tables; safe for payments via FIX64 cross-check and EIP-55 checksum | Kept open with limitation note in `FAILURE_LOG.md` and appended to `docs/SUBMISSION_REMAINING.md` |
| FL-093 | fixed in FIX83 | `src/access_layer/app/display_names.py` `friendly_error_message`, `web/src/state.ts`; `tests/pytest/test_fix83_open_rows.py::test_fl093_*` | Mapped `injection_blocked` with `non_english` / `language_detection_failed` to `"This document isn't in English. Only English documents can be read, to keep hidden instructions out."` while keeping the refusal |
| FL-094 | stays open (limitation) | `tests/pytest/test_visibility.py::test_fix14_non_rect_cover_unknown_backgrounds_and_direct_filter_pdf_safety` enforces fail-closed `unknown_background`; OCR-witness resolution kept as a theoretical protection so visibility checks are not weakened before freeze | Kept open with limitation note in `FAILURE_LOG.md` and appended to `docs/SUBMISSION_REMAINING.md` |

## Verification results

- **pytest:** `.venv/Scripts/python.exe -m pytest -q --tb=short` -> **2,001 passed** (0 failed) in 149.43s.
- **web build:** `npm --prefix web run build` (`tsc --noEmit && vite build`) -> **passed** in 3.29s.
- **attack suite:** `harness/run_suite.py --validate` -> **195 cases loaded, 0 invalid**; `harness/run_suite.py --out results/scratch` -> **30/31** legitimate passed (`LEG-023` known failure), **10/98** known-failure attacks, **0** unexpected failures, **0** unstable.
- **compare (`harness/compare.py results/scratch_fix65_verify results/scratch`):** **0 regressions** (all 14 newly added cases since `scratch_fix65_verify` pass 1/1).
