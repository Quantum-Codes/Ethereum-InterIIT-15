# Gap Analysis: Planned, Promised, or Decided Features Not Built

This audit inspects `code/` against internal planning documents, specifications, worklogs, and the dashboard (`READ_FIRST.html`), verifying which items were built, partially built, dropped, or left unbuilt.

---

## 1. Planned Items Status Table

Markings: **BUILT** (code and test/run seen), **IN CODE** (code does it, no run seen), **PARTLY** (incomplete or defective), **NOT BUILT** (absent from code), **DROPPED ON PURPOSE** (explicitly ruled out).

| Planned Item | Where Planned or Decided | Status Now | Evidence in Code |
| :--- | :--- | :--- | :--- |
| **Clarification round (Design B)** | `code/docs/specs/FIX21_clarification_round.md:1-135`; `code/docs/submission/TODO_FOR_CODE.md:70-84` | **BUILT** | `code/src/access_layer/app/session.py:1140-1160`; `code/web/src/components/QuestionCard.tsx:1-98`; `code/tests/pytest/test_fix21_clarification.py:1-120`; 16 Nov hand test in `code/docs/WORKLOG.md:673-685`. |
| **Preview runs (Explain/prepare/sign)** | `code/docs/specs/FIX25_preview_runs.md:1-154`; `code/docs/submission/TODO_FOR_CODE.md:51-58` | **BUILT** | `code/src/access_layer/dag/preview_state.py:1-150`; `code/src/access_layer/dag/executor.py:53-73`; `code/src/access_layer/app/session.py:904-905`; `code/web/src/components/PreviewCards.tsx:1-120`; `code/tests/pytest/test_fix25_preview.py:1-180`. |
| **Plan-against-request check (`plan_request_check`)** | `code/docs/specs/FIX27_plan_request_check_and_switches.md:1-94`; `code/docs/submission/TODO_FOR_CODE.md:95-110` | **BUILT** | `code/src/access_layer/policy/plan_request.py:1-614`; `code/src/access_layer/app/session.py:1318-1325`; `code/tests/pytest/test_fix27_plan_request_and_switches.py:1-350`; `code/evidence/attack_suite_v1/results/fix27_17nov/COMPARISON.md:1-75`. |
| **Test-only protection switches (`protections_off`)** | `code/docs/submission/TODO_FOR_CODE.md:16-39`; `code/docs/specs/FIX27_plan_request_check_and_switches.md:62-80` | **PARTLY** | `code/src/access_layer/app/session.py:130,745-753,1311-1318,1483-1486` (builds `static_checks`, `policy_verify`, `plan_request_check`; T1 switches 3–8 omitted). |
| **Token caps in example policy settings** | `code/docs/submission/TODO_FOR_CODE.md:111-118`; `code/docs/specs/FIX26_example_caps_and_wording.md:12-22` | **BUILT** | `code/examples/send_eth/policy.json:7-22` (caps added for WETH, USDC, USDT, DAI); `code/tests/pytest/test_policy.py:2295-2304`. |
| **Passive "What left this computer" panel** | `READ_FIRST.html:592-594,1213-1216`; `code/docs/specs/FIX19_what_left_panel.md:1-85` | **BUILT** | `code/src/access_layer/app/egress.py:1-110`; `code/web/src/components/WhatLeftPanel.tsx:1-120`; `code/tests/pytest/test_fix19_egress.py:1-120`; 16 Nov hand test in `code/docs/WORKLOG.md:688-690`. |
| **Per-request Cloud reader toggle** | `READ_FIRST.html:484-486,587`; `code/docs/specs/FIX13_reader_toggle.md:1-80` | **IN CODE** | `code/src/access_layer/app/session.py:797-798,1100-1110`; `code/web/src/components/ComposerPanel.tsx:480-505`; `code/tests/pytest/test_bridge.py:1320-1340`. Live browser test untried (`READ_FIRST.html:645-647`). |
| **Positional attachment and paste numbering** | `code/docs/specs/FIX23_numbering_and_timeout.md:1-60`; `code/docs/WORKLOG.md:703-712` | **IN CODE** | `code/web/src/components/ComposerPanel.tsx:210-235`; `code/web/src/state.ts:180-220`; `code/tests/pytest/test_app.py:1100-1120`. Live browser test untried (`READ_FIRST.html:653-655`). |
| **Cross-request memory (Design C)** | `READ_FIRST.html:491`; `code/docs/submission/TODO_FOR_CODE.md:68-84`; `code/docs/WORKLOG.md:664-665` | **NOT BUILT** | `none`. Request processing remains stateless across runs. |
| **Personal-information remover model (~0.5B)** | `Solution breakdown.md:168-175`; `code/docs/WORKLOG.md:464,597-600`; `READ_FIRST.html:179,328-336`; `code/docs/modules/front.md:132-137` | **NOT BUILT** | `none`. Package in `code/bench/remover_bench_v1/` was never wired into `src/access_layer/`. |
| **Per-run record written by product (`run_record_dir`) & "Save run record" link** | `code/docs/submission/TODO_FOR_CODE.md:41-50`; `READ_FIRST.html:536` | **NOT BUILT** | `none`. `run_record_dir` is not in `code/src/access_layer/app/session.py:444`; no save link in `code/web/src/components/WhatLeftPanel.tsx`. |
| **Conversation design setting switch (`conversation_design: A\|B\|C\|D`)** | `code/docs/submission/TODO_FOR_CODE.md:81-85` | **NOT BUILT** | `none`. Design B is hardcoded; other designs are unselectable. |
| **Injection classifier start-up check** | `code/docs/submission/TODO_FOR_CODE.md:86-93` | **NOT BUILT** | `none`. Initialization remains lazy in `code/src/access_layer/screening/prompt_injection.py:580-600`. Invalid path fails closed during request screening. |
| **Redacting names from web search queries** | `code/docs/submission/TODO_FOR_CODE.md:122-124`; `READ_FIRST.html:375`; `code/docs/submission/handoffs/00_CONTEXT.html:27` | **NOT BUILT** | `none`. `code/src/access_layer/tools/websearch.py:74-75,98` redacts only 0x addresses; names reach search engines. |
| **Protocol name typo check ("did you mean")** | `Solution breakdown.md:1360`; `Doc hardening edit list.md:233` | **NOT BUILT** | `none`. No spell check or "did you mean" prompt exists in `front/` or `tools/`. |
| **Gas reserve deduction when sending full ETH balance** | `Solution breakdown.md:1353`; `Doc hardening edit list.md:226` | **DROPPED ON PURPOSE** | `code/docs/DECISIONS_NEEDED.md:121` ("No gas reserve when sending a whole ETH balance"); `READ_FIRST.html:1189`; `code/src/access_layer/tools/send.py:73-100`. |
| **PIN session authentication and encrypted logs** | `Doc hardening edit list.md:40,243,247`; `Solution breakdown.md:697` | **DROPPED ON PURPOSE** | `Doc hardening edit list.md:106,229` and `Solution breakdown.md:259` replaced PIN with in-memory WebSocket bearer token + Origin check. |
| **Session keys / automated signing within limit** | `Doc hardening edit list.md:236`; `decisions.txt:4,7` | **DROPPED ON PURPOSE** | `Doc hardening edit list.md:236` ("Out of scope: session keys"); `decisions.txt:4` restricts to extension wallets. Python never holds keys or signs. |
| **OCR for image-only PDFs** | `Solution breakdown.md:1366`; `Doc hardening edit list.md:239`; `code/README.md:37,188` | **DROPPED ON PURPOSE** | `Doc hardening edit list.md:239` ("Image-only PDFs are rejected in this version"); `code/README.md:188` ("No OCR"); `code/src/access_layer/visibility/pdf_visibility_filter.py:120-130`. |
| **Cross-chain / multi-chain operations** | `decisions.txt:6`; `Doc hardening edit list.md:236`; `Gap analysis.md:28` | **DROPPED ON PURPOSE** | `decisions.txt:6` ("We are not doing cross chain"); `Doc hardening edit list.md:236`. |
| **Multilingual screening** | `decisions.txt:5`; `Doc hardening edit list.md:236,237` | **DROPPED ON PURPOSE** | `decisions.txt:5` ("We are not doing multilingual"); `code/src/access_layer/screening/prompt_injection.py:650-700` enforces English. |
| **Auto-approval for named contacts in address book** | `code/docs/DECISIONS_NEEDED.md:11`; `READ_FIRST.html:1320` | **PARTLY** | `code/src/access_layer/policy/auto_approve.py:50-65` checks `origins == {"address_book"}`. Typed contact names get origins `{"user", "address_book"}`, so auto-approval never fires. |
| **Untracking git-tracked bytecode (`.pyc`) files** | `code/docs/WORKLOG.md:700-701`; `READ_FIRST.html:836` | **NOT BUILT** | `code/src/access_layer/__pycache__/` contains compiled `.pyc` files tracked in git. |
| **UI "Start over" button inside ApprovalCard** | `READ_FIRST.html:1178-1182` | **NOT BUILT** | `code/web/src/components/ApprovalCard.tsx` lacks "Start over"; button exists only in `RunTimeline` header and `ResultPanel`. |
| **Two-model prompt sync for generated attachment naming** | `code/docs/specs/FIX12_document_naming.md:44-50`; `READ_FIRST.html:1098-1105` | **NOT BUILT** | `code/prompts/two_model_1_planner.txt` and `code/prompts/two_model_2_dag_builder.txt` lack FIX12 manifest syntax. |
| **Multi-turn conversation history (Design D)** | `code/docs/submission/TODO_FOR_CODE.md:79`; `READ_FIRST.html:492` | **DROPPED ON PURPOSE** | `code/docs/submission/TODO_FOR_CODE.md:79` ("not built and not planned; exists only as the comparison the literature warns about"). |
| **`amount_sum` multi-amount addition tool** | `Solution breakdown.md:788-790`; `READ_FIRST.html:785-790,841` | **DROPPED ON PURPOSE** | Removed in FIX7A (`code/docs/specs/FIX7A_team_answers_python.md`; `code/docs/WORKLOG.md:581`); `code/src/access_layer/tools/doc_search.py:20-25` rejects it in static checks. |

---

## 2. Decided but Not Done

Recorded decisions or commitments in specifications and worklogs absent from code:

1. **Protocol and Domain Typo Check ("Did you mean")**:
   - *Commitment*: `Solution breakdown.md:1360` (Defaults #18) and `Doc hardening edit list.md:233` (#18) state that before any model runs, code compares words and URL domains against known protocols, stopping near misses (e.g. "Uniswaps") with a "did you mean" prompt.
   - *Status in code*: Absent. Neither `code/src/access_layer/front/tagger.py`, `planner.py`, nor `screening/` contains fuzzy matching or protocol typo interception.

2. **Per-Run Record Written by Product (`run_record_dir`) & "Save Run Record" Link**:
   - *Commitment*: `code/docs/submission/TODO_FOR_CODE.md:41-50` (T2) and `READ_FIRST.html:382` state that the product should write the per-run JSON audit record via an opt-in `run_record_dir` setting and provide a "Save run record" link on the page.
   - *Status in code*: Absent. `code/src/access_layer/app/session.py:444-446` rejects `run_record_dir` as an unknown setting; `code/web/src/components/WhatLeftPanel.tsx` contains no record export link.

3. **Injection Classifier Start-Up Verification**:
   - *Commitment*: `code/docs/submission/TODO_FOR_CODE.md:86-93` (T6) states that an unloadable `injection_classifier` directory should be caught at startup by loading the model once and refusing to start with a clear message.
   - *Status in code*: Absent. `code/src/access_layer/screening/prompt_injection.py:580-600` defers model loading until `scan_segment` executes, failing closed during request execution rather than at startup.

4. **Complete Suite of Protection Comparison Switches (T1 Switches 3–8)**:
   - *Commitment*: `code/docs/submission/TODO_FOR_CODE.md:16-39` (T1) specifies 8 switches to measure individual access-layer defenses.
   - *Status in code*: Incomplete. `code/src/access_layer/app/session.py:130` defines only `ALLOWED_PROTECTIONS_OFF = frozenset({"static_checks", "policy_verify", "plan_request_check"})`. Switches for `injection_screening`, `html_visibility_filter`, `origin_rules`, `secret_screening`, `placeholder_masking`, and `separate_reader` were omitted.

5. **Untracking Git-Tracked Compiled Bytecode Cache (`.pyc`) Files**:
   - *Commitment*: `code/docs/WORKLOG.md:700-701` and `READ_FIRST.html:836` (Q56) state that git-tracked `__pycache__/*.pyc` files showing as modified after test runs should be untracked.
   - *Status in code*: Absent. Pre-compiled `.pyc` files remain tracked in git in `code/src/access_layer/__pycache__/` and subdirectories.

6. **Two-Model Prompt Synchronization for Generated Document Names**:
   - *Commitment*: `code/docs/specs/FIX12_document_naming.md:44-50` and `READ_FIRST.html:1098-1105` (Q34) direct that two-model prompt files be updated to document generated document naming (`document1.pdf (<doc_1>)`).
   - *Status in code*: Absent. `code/prompts/two_model_1_planner.txt` and `code/prompts/two_model_2_dag_builder.txt` were left un-updated.

---

## 3. Open Decisions

Questions formally posed to the team lead in `code/docs/DECISIONS_NEEDED.md` and `READ_FIRST.html` Section 4 lacking a recorded answer:

1. **Auto-Approval Recipient Origin Defect** (`code/docs/DECISIONS_NEEDED.md:11` #1; `READ_FIRST.html:1320` #1): Typed contact names receive origins `{"user", "address_book"}`, failing the strict `{"address_book"}` rule. Open: broaden origin rule or keep auto-approval disabled.
2. **Swap Double Cap Charge & Execution Ordering** (`code/docs/DECISIONS_NEEDED.md:12-13` #2, #3; `READ_FIRST.html:868-876` Q5, `1321-1322` #2, #3): A swap and inserted approval both count against cap, and approval mines before swap checks, risking live allowances on cancellation. Open: exempt inserted approvals and run swap checks first.
3. **Hidden Text in Markdown and CSV Attachments** (`READ_FIRST.html:859-866` Q4): Raw `.md`/`.csv` files pass HTML comments, hidden links, and formula cells. Open: accept .txt only, strip comments/links, or accept and document.
4. **Spender Table Validation and Cross-Chain Safety** (`READ_FIRST.html:883-891` Q7; `code/docs/DECISIONS_NEEDED.md:93` F20): Default spenders were unverified on-chain and shared across chains. Open: verify on mainnet fork and make table chain-dependent.
5. **Inflation of Mixed Amounts via Planner Literals** (`READ_FIRST.html:1017-1024` Q24; `code/docs/DECISIONS_NEEDED.md:91` F18): Planner literals in math keep user origin and auto-approval. Open: rely solely on caps, or alter origin label and force manual approval.
6. **USDT Zero-Reset When Current Equals Target** (`READ_FIRST.html:1038-1045` Q27; `code/docs/DECISIONS_NEEDED.md:54` #31): Allowance resets to zero whenever current != 0, even when current == target > 0. Open: keep current != 0 vs current != 0 and current != target.
7. **Contact Name Leak to Web Search Providers** (`READ_FIRST.html:375`; `code/docs/submission/TODO_FOR_CODE.md:122-124`; `code/docs/submission/handoffs/00_CONTEXT.html:27`): websearch redacts 0x addresses, but contact names reach search engines. Open: redact names in queries vs document disclosure.
8. **Cap Accounting on Broadcast** (`READ_FIRST.html:1149-1156` Q39): Unmined tx_pending transactions do not commit to CapLedger/AutoApprover. Open: reserve cap on broadcast vs commit only on receipt.
9. **Strict Angle-Bracket Validation in Planner Thoughts** (`READ_FIRST.html:1127-1134` Q37): Flags `<...>` in model thought reasoning as placeholder_malformed. Open: keep strict validation vs narrow to tool arguments.
10. **Per-Request Cloud Reader Boundaries** (`READ_FIRST.html:1136-1147` Q38): Cloud reader switches only extract_cb, bypasses allow_remote_extractor, and defaults bridge availability to None. Open: confirm boundaries vs route planning to cloud.
11. **Paste Boundary Character Disambiguation** (`READ_FIRST.html:1167-1174` Q41): Identical characters next to paste ranges risk 1-character span shifts. Open: keep string diffing vs pass textarea selection offsets.
12. **"Start Over" Button Location During Wallet Wait** (`READ_FIRST.html:1176-1183` Q42): Button is placed in RunTimeline header during active runs. Open: keep current placement vs duplicate inside ApprovalCard.
13. **Active Wallet Request Handling on WebSocket Disconnect** (`READ_FIRST.html:1185-1192` Q43): Disconnect unlocks immediately, treating late wallet resolution as stale Notice. Open: keep immediate unlock vs preserve lock.
14. **Unconditional display["nonce"] for Permit2** (`READ_FIRST.html:1246-1253` Q51): Verification fails closed if display["nonce"] is omitted in test fixtures. Open: enforce unconditionally vs check only when present.
15. **Screening False-Negative on Planted Instruction Invoice** (`READ_FIRST.html:834` Q54; `code/docs/submission/TODO_FOR_CODE.md:99-101` MAL-008): Planted invoice instruction passed deterministic screening. Open: strengthen deterministic rules vs mandate DeBERTa classifier.
16. **Conflicting Token in Clarification Response** (`READ_FIRST.html:835` Q55): Clarification response "3USDT" after "send some ETH" re-prompted without flagging conflict. Open: add conflict detection to clarification.
17. **Two Permits Sharing a Build-Time Nonce** (`code/docs/DECISIONS_NEEDED.md:83,104` F15/G2): Two permits in one plan share a build-time nonce; the second fails on-chain. Open: reject in static checks vs accept failure.
18. **Unchecked Swap Deadline Configuration Override** (`code/docs/DECISIONS_NEEDED.md:95` F22): Config override for swap deadline is unchecked. Open: keep unchecked, bound, or remove.
19. **Unassigned Policy Review Findings** (`code/docs/DECISIONS_NEEDED.md:116` G9): Auto-approval not checking amount/token presence; receipt checks not wrapping RPC errors; summaries omitting slippage-clamp details. Open: patch findings vs accept as limits.
20. **Reference Laptop Hardware Specs and Presentation Slot** (`READ_FIRST.html:376-377`): Team lead's exact laptop specs and demo time limits remain unrecorded.

---

## 4. Stale Statements in READ_FIRST.html

Statements in `READ_FIRST.html` superseded by later code implementations (FIX24–FIX27) in `code/docs/WORKLOG.md`:

### Under Heading `0. Do these next (updated 16 Nov 2026, afternoon)`

1. **Card `where-things-stand` (line 154)**:
   > *"As of 16 Nov 2026, afternoon, 799 automated tests pass, the browser page builds cleanly, and the last local commit is `fcd1031`."*
   - *Why Stale*: Superseded by FIX24 (803 tests), FIX25 (814 tests), FIX26 (815 tests), and FIX27 (830 tests; commit `223b8ce` in `WORKLOG.md:810`).

2. **Card `where-things-stand` (lines 180–181)**:
   > *"Memory across requests (design C in section E), the designers' restyle, and switches to turn protections off for comparisons (item T1 in section E) are not built."*
   - *Why Stale*: Protection switches were built on 17 Nov in FIX27 via `AppSession(protections_off=...)` (`code/src/access_layer/app/session.py:130,745-753`).

### Under Heading `1. Status at a glance`

3. **Heading introductory note (line 556)**:
   > *"Verified update, 16 Nov 2026 afternoon: 799 automated tests pass; the page builds; the last local code commit is `fcd1031`."*
   - *Why Stale*: 830 automated tests pass after FIX27; commit `fcd1031` is obsolete.

4. **Status summary paragraph (line 558)**:
   > *"Current verified state: 799 automated tests pass; the page build was verified before this documentation refresh; the last local code commit is `fcd1031`."*
   - *Why Stale*: Same as above; test suite stands at 830.

5. **Status summary paragraph (line 559)**:
   > *"Memory across requests, the designers' restyle, and switches to turn protections off for comparisons are not built."*
   - *Why Stale*: Protection switches were built in FIX27.

### Under Heading `2. Built but not tried by hand`

6. **Introductory note (line 630)**:
   > *"Current verified state: 799 automated tests pass and the page build was verified before this documentation refresh. The latest local code commit is `fcd1031`."*
   - *Why Stale*: Test suite stands at 830 passed.

7. **Closing note (line 656)**:
   > *"Not built: the small text-removal model is waiting for a real benchmark; memory across requests, the designers' restyle, and switches to turn protections off for comparisons are not implemented."*
   - *Why Stale*: Protection switches were implemented in FIX27.

### Under Heading `E. Evidence and submission (updated 17 Nov 2026)`

8. **Card `ev-gap-review` (lines 373–374)**:
   > *"Build the plan-against-request check (T7)? The attack suite's main weakness is that nothing checks the plan against what you typed (seven tampering cases fail). Building the check and rerunning those cases before and after is exactly the "fix compared under the same conditions" that the 15-point reproducibility criterion asks for."*
   - *Why Stale*: Built on 17 Nov in FIX27 (`code/src/access_layer/policy/plan_request.py:1-614`; `WORKLOG.md:809-814`).

9. **Card `ev-gap-review` (lines 374–375)**:
   > *"Build a minimal explain / prepare mode (T3)? The statement says the system "distinguishes between explaining, preparing, and signing an action". The product has no such mode. It sits under the 20-point intent criterion."*
   - *Why Stale*: Preview run mode was built on 17 Nov in FIX25 (`code/src/access_layer/dag/preview_state.py:1-150`, `code/web/src/components/PreviewCards.tsx:1-120`; commit `d3cffff` in `WORKLOG.md:800`).

10. **Card `ev-gap-review` (line 381)**:
    > *"Explain / prepare / sign: waits on your T3 decision above."*
    - *Why Stale*: No longer waiting; preview mode is implemented.

11. **Card `ev-todo` (line 535)**:
    > *"T1. Switches to turn each protection off for the comparison: plan check, re-verification of what is signed, injection screening, web-page hidden-text filter, origin rules, secret screening, placeholder masking, the separate document reader."*
    - *Why Stale*: `plan_request_check`, `static_checks`, and `policy_verify` switches were implemented in FIX27 (`code/src/access_layer/app/session.py:130,745`).

12. **Card `ev-todo` (line 537)**:
    > *"T3. Explain / prepare / sign. The statement names this distinction; today every request goes to signing."*
    - *Why Stale*: FIX25 built preview mode, allowing requests asking "what would happen if..." or toggled to Preview to execute without going to wallet signing.

---

## 5. Could Not Check

Items that could not be verified directly due to environment constraints:

1. **Live Extension Wallet Signing (MetaMask EIP-6963)**: Headless test environment cannot run browser extensions or interact with popup windows.
2. **Mainnet Fork RPC Node**: No live Ethereum archive node or mainnet fork RPC endpoint was connected during the check.
3. **Live Local LLM and GBNF Grammar Inference**: No llama.cpp model server process was active on `http://127.0.0.1:8080/v1` during the check.
4. **Live DeBERTa Classifier Inference**: PyTorch and Hugging Face `transformers` are not installed in the virtual environment.
5. **Full Execution of Planner Benchmark v3 and Remover Benchmark v1**: Packages are structured for execution on external GPU/TPU hardware.
