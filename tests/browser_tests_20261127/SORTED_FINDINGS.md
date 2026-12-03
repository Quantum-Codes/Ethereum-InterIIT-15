# Automated test findings, sorted and checked against the code (27 Nov 2026)

**Inputs:**
- `deadcode_20261127/` (Gemini + MetaMask + Anvil, 33 runs);
- `e4b_exploratory_20261127/` (local Gemma 4 E4B + Gemini).

**Method:** each finding was checked against the code on `main` after the merge (`01f6ab7`, which has the same code as the tested `15886c3`).

**Where they're logged:** `code/evidence/FAILURE_LOG.md`, as **FL-022 to FL-036**. These replace the temporary `FL-DEAD-01..09` ids.

**Not repeated here:** hand-test findings, which are in `human-critique.md` (HC-01..HC-14, FL-019..FL-021).

## Product bugs (code confirmed), most important first

| New id | Was | What | Confirmed at | Fix size |
|---|---|---|---|---|
| **FL-024** | FL-DEAD-07 | **"Reset" loosens spending limits 5-10x**, and Save writes them to `policy.json` and the live policy with no confirmation, no PIN and no log. Spending limits are graded ("signs only what the user authorised, including spending limits"). | `web/src/App.tsx:290` (`setTokens(INITIAL_TOKENS)`), `app/session.py:2140-2168` | medium |
| **FL-026** | C2 | **The planner prompt and the policy contradict each other.** Rule D5 says to copy an "in every case" send onto every leaf path; `_check_duplicate_action` then refuses the identical sends on mutually exclusive branches. Valid branched plans can't run. | `prompts/one_model.txt:240-250`, `policy/plan_request.py:571` | small/medium |
| **FL-027** | A5-A7, HC-12 | **The planner has no "unsupported action" code.** NFT, staking and similar requests come back as `ambiguous_prompt`: a pointless question, a refusal shown inside an Answer box, then "missing required details" in the chat. This is the root cause of HC-12. | `front/planner.py:51` (`ALLOWED_ERROR_CODES`) | small/medium |
| **FL-025** | FL-DEAD-02 | **"Let Uniswap spend up to 20 USDC" is refused** with `action_not_requested`. The approval word list has no "spend". | `policy/plan_request.py:64-73` | small |
| **FL-022** | FL-DEAD-04 | **The UI locks** in "Submitting request" when the RPC is down before the run starts. | `web/src/bridge.ts:324` | small |
| **FL-023** | FL-DEAD-05 | **A reconnected tab can't sign** (`getChainId is not a function`): wagmi `reconnect(config)` is never called. | `web/src/bridge.ts` (no `reconnect`) | small |
| **FL-029** | FL-DEAD-06 (= HC-05) | "TRANSACTION FAILED" and "Adjust Caps" on every error; "TRANSACTION CONFIRMED" on read-only runs. | `ResultPanel.tsx:96-107`, `:168` | small |
| **FL-028** | FL-DEAD-01 | First load can show "Bridge disconnected" (a StrictMode double-mount race), and "Reconnect bridge" is hidden when no wallet is connected. | `web/src/main.tsx`, `HeaderBar.tsx:161`; race timing taken from the log, not re-measured | small |
| **FL-031** | FL-DEAD-08 | (a) the 720 px layout pushes the box off-screen; (b) the egress panel cuts the request at 20,000 characters; (c) **payment memos ("for the logo work") reach the cloud planner unmasked**. (c) needs a team decision: the PS names "why you are paying" as private. | `app/egress.py:10`; tagger masks entities only | (a)(b) small; (c) decision |
| **FL-030** | FL-DEAD-03 | "pasted by you" is lost when a pasted number goes through `math`. | `policy/summaries.py` (`calculated` checked first) | small; draft case `deadcode_20261127/cases/PROV-001_…yaml` |

## Model weaknesses (no product change needed; report them)

| New id | What |
|---|---|
| FL-032 | E4B planned **0 of 4** complex branched requests (complexity 6-26). Cloud escalation worked every time. This supports `cloud_threshold` 5. |
| FL-033 | E4B invented `<crypto_address_1>` after a clarification answer; the validator caught it. |
| FL-034 | Gemini merged "Bob and Carol" into one unknown contact. Resolved once both are in the address book. |
| FL-035 | Gemini read "USD" as a token, then timed out at 120 s. |

## Environment, not the product

- `search_blocked` in A1 and C3: DuckDuckGo's bot check, already FL-016. Use page URLs instead of search.

## Test-harness mistakes

- **FL-020:** the agent's typing didn't update React state (HC-10).
- **FL-036:** the live TAM-034 attempt never produced the echoed number, so it proves nothing. The fixed-plan TAM-034 case covers it.
- **Harness notes, not failures:**
  - MetaMask v13 opens prompts in `sidepanel.html`, and Confirm sits below the fold.
  - Switching the network in MetaMask's home view doesn't change the site's network.

## Still open after sorting

- **Settings mocks** (33+ no-op controls, `05_settings_catalogue.md`): not logged as failures. By the team's decision they're features **to build** (or to label "not built"), not bugs. "No mock cheats" applies.
- **Fixed-plan cases:** FL-024, FL-025, FL-026 and FL-030 should each get one (`CASE_FORMAT.md`), so the fix turns a case green.
- **Not checked in the code:** FL-028's race timing, and whether `over_request_cap_total` also adds up exclusive branches (see FL-026).
