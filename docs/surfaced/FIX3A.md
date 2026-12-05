# FIX3A — Surfaced Questions, Assumptions, and Scope Notes

Decisions and judgment calls made while implementing `docs/specs/FIX3A_review_python.md` (covering Round 2 money-path findings `M1`–`M11` and front/app/page findings `F1`–`F17` within FIX3A's Python + single-model prompt + protocol-doc scope).

---

## 1. Tests Not Executed (Rule 8)

- Where: All modified files under `src/access_layer/`, `prompts/`, `docs/`, and `tests/`.
- Question: Did the changed code and new/updated tests pass `pytest`?
- What I did for now: Shell commands (`run_command`) were disabled for this agent per task instructions, so `pytest` was **not** run in this session. All edits were checked by inspection only and await verification by the orchestrator's test run.
- Options: Run the full suite (`pytest`) before accepting or merging FIX3A.
- Risk if left as is: Unverified edits could contain a typo, import mismatch, or edge-case interaction until `pytest` executes.

---

## 2. F16 — Contact Matching Rule Between `planner.py` and `preflight.py`

- Where: `src/access_layer/dag/preflight.py` (`match_contact_prefix`) and `src/access_layer/front/planner.py` (`_ask_for_contact`).
- Question: Should contact matching unify on exact case-insensitive lookup, substring matching, or unique case-insensitive prefix matching?
- What I did for now: Unified on `dag/preflight.py`'s unique case-insensitive prefix rule (`low.startswith(q)` via shared `match_contact_prefix` in `preflight.py`, imported by `planner.py`), while preserving `planner.py`'s ambiguity handling (calling `ask_user` when multiple distinct entries share the prefix or have duplicate case-insensitive names) and `preflight.py`'s `duplicate_contact` error on ambiguous keys.
- Options:
  1. Keep unique case-insensitive prefix matching (matches preflight behavior, resolves `"Ali"` -> `"Alice"`).
  2. Restrict to exact case-insensitive equality (`low == q`) if prefix convenience is undesired.
- Risk if left as is: Ambiguity resolution in `planner.py` depends on the user picking a candidate when 2+ entries share a prefix; a partial prefix that happens to match a single contact resolves without asking.

---

## 3. M8 — Expired Permit2 Allowance Representation

- Where: `src/access_layer/tools/get_permit2_allowance.py`.
- Question: When an on-chain Permit2 `allowance(owner, token, spender)` entry has a non-zero stored amount whose `expiration <= now_ts`, should `get_permit2_allowance` return the raw stored amount with `expired=True`, fail with an error, or return `0`?
- What I did for now: Always store the raw decoded `Decimal` in `meta["stored_amount"]` (alongside `meta["expired"]`), and when `expired` is `True`, return `"0"` (`Decimal(0)`) as the tool output value while keeping `meta["expiration"]` and `meta["nonce"]`. That prevents a DAG `cond`/`math` node using `output` from treating an expired allowance as spendable.
- Options:
  1. Return `"0"` when expired and keep raw value in `meta["stored_amount"]` (current).
  2. Raise a `ModuleError` on expired allowance (would break DAGs that inspect allowance and conditionally `approve`).
- Risk if left as is: Existing callers reading `.value` directly see `"0"` for expired entries instead of having to re-check `.meta["expired"]`; callers wanting the stale on-chain amount must read `.meta["stored_amount"]`.

---

## 4. M9 — EIP-2612 `permit` Owner & Deadline Window + Permit2 `display.owner`

- Where: `src/access_layer/policy/_verify.py` (`_verify_approve_or_permit`, `_verify_sign_permit2_permit`).
- Question: What upper bound should policy enforce on EIP-2612 `permit` `deadline`, and should `permit.owner` be matched against `account` when provided?
- What I did for now:
  - In `_verify_approve_or_permit`: checked `msg["owner"] == account` when `account` is provided (`bad_owner`), and required `now <= deadline <= now + 86400` (`bad_deadline`, using `_clock()`, 24-hour window matching `sign_permit2_permit`).
  - In `_verify_sign_permit2_permit`: added an owner match check verifying `display.owner == account` when both are non-empty (`bad_owner`).
  - Existing tests in `tests/pytest/test_policy.py` that used a hardcoded year-2030+ `deadline` (`1900000000` / `1999999999`) were updated to freeze `access_layer.policy._verify._clock` via `monkeypatch`.
- Options:
  1. Keep the 24-hour (`86400` s) upper bound matching Permit2 (`sign_permit2_permit`).
  2. Make the max `permit` deadline window configurable in `PolicyConfig` if longer-lived permits are later required.
- Risk if left as is: Any EIP-2612 `permit` flow expecting `deadline` further than 24 hours in the future will be rejected with `bad_deadline`.

---

## 5. M7 — `transferfrom` Self-Pull Guard & `to_is_self` Normalization

- Where: `src/access_layer/tools/transferfrom.py` and `src/access_layer/policy/caps.py` / `summaries.py`.
- Question: Should `transferfrom(token, from, to, amount)` forbid `from == to`, and should `policy` classify `to == account` and `to == "me"` identically?
- What I did for now:
  - `transferfrom.py` now rejects `from_addr.lower() == to_addr.lower()` with `ModuleError("tool.transferfrom", "bad_arguments", ...)`.
  - `policy/caps.py` and `policy/summaries.py` treat `to == "me"` and `to.lower() == account.lower()` identically as self-transfers (`to_is_self`), so using the raw address of `account` cannot behave differently from `'me'`.
- Options: Keep as implemented.
- Risk if left as is: Intentional self-to-self `transferFrom` no-ops are rejected at the tool layer.

---

## 6. F1 — `AppSession` `llm_is_local` Default Changed to `False`

- Where: `src/access_layer/app/session.py` (`AppSession.__init__`) and `tests/pytest/test_app.py`.
- Question: What should `llm_is_local` default to when callers construct `AppSession` directly in Python without passing `llm_is_local`?
- What I did for now: Changed the default of `llm_is_local` from `True` to `False` so direct callers fail closed on attachment extraction unless they explicitly assert the configured LLM is local (`llm_is_local=True`) or allow remote extraction (`allow_remote_extractor=True`). Updated existing attachment tests in `tests/pytest/test_app.py` to pass `llm_is_local=True` explicitly.
- Options: Keep fail-closed (`False`).
- Risk if left as is: Any external test or caller relying on `llm_is_local` defaulting to `True` with attachments will now hit `remote_extractor_blocked` unless it opts in.

---

## 7. F2 — HTTP Redirect Refusal in `front/llm.py`

- Where: `src/access_layer/front/llm.py` (`_NoRedirectHandler`, `_NO_REDIRECT_OPENER`).
- Question: How should HTTP 3xx responses from the configured LLM endpoint be handled?
- What I did for now: Built a module-level `_NO_REDIRECT_OPENER = urllib.request.build_opener(_NoRedirectHandler())` that refuses 301/302/303/307/308 redirects by raising `ModuleError("front.llm", "redirect_refused", ...)` so tagged/secret payloads or bearer API keys are never forwarded across redirects. Updated the existing `urllib.request.urlopen` monkeypatch in `tests/pytest/test_front.py` to patch `_NO_REDIRECT_OPENER.open`.
- Options: Keep redirect refusal unconditionally enabled.
- Risk if left as is: Self-hosted LLM reverse proxies that rely on HTTP 301/302 redirects (e.g., HTTP->HTTPS or path normalization) will fail until configured directly at the final URL.

---

## 8. F5 / F11 — Single-Model Prompt Rewrite (`one_head.txt`, `one_dag_rules.txt`, `one_model.txt`)

- Where: `prompts/parts/one_head.txt`, `prompts/parts/one_dag_rules.txt`, `prompts/one_model.txt`, `src/access_layer/tools/get_permit2_allowance.py`, `tests/pytest/test_allowance_tools.py`, `tests/pytest/test_front.py`.
- Question: How should the prompt docs match `TOOLS` and `static_checks` without touching the forbidden `two_model_*` / `builder_*` / `dag_rules.txt` files?
- What I did for now:
  - Updated `get_permit2_allowance.py` `owner` arg `accepted` list to include `"output:ens_resolve"` (matching `check_registry` and `allowance`, and updated the corresponding assertion in `tests/pytest/test_allowance_tools.py`).
  - Replaced conflicting prose in `prompts/parts/one_head.txt` and `prompts/parts/one_dag_rules.txt` with a single `## D3. Tools` one-line-per-tool table covering all 19 `TOOLS`, updated D2/D5.7/D7 placeholder and math-leaf rules (`doc_search`/`websearch`/`allowance`/`get_permit2_allowance` cannot pass through `math` nodes), and rebuilt `prompts/one_model.txt` as the exact concatenation of `one_head.txt + one_dag_rules.txt`.
  - Added a drift test in `tests/pytest/test_front.py` checking every tool in `TOOLS` is documented accurately in `prompts/one_model.txt` and checking exact concatenation.
- Options: Keep `two_model_*` untouched until their separate fix track.
- Risk if left as is: `prompts/parts/builder_*.txt` and `prompts/parts/dag_rules.txt` still retain their pre-FIX3A wording until a two-model prompt cleanup runs.

---

## 9. F7 — Address Prefix, Word-Glued Address / Tx Hash, and Number Formatting in `front/tagger.py`

- Where: `src/access_layer/front/tagger.py`.
- Question: How should uppercase `0X` addresses, tx hashes / glued hex tokens, leading-dot decimals (`.5`), and comma-grouped numbers (`1,000`) be handled?
- What I did for now:
  - Accepted uppercase `0X` prefix in addresses and normalized `"0X"` -> `"0x"` so `core.abi.check_address` validates checksum/formatting uniformly.
  - Raised `malformed_address` on `0[xX][0-9a-fA-F]{40}` glued to adjacent `\w` characters outside URLs, including standalone 64-hex transaction hashes (`0x` + 64 hex chars), while exempting addresses inside `https?://...` URLs per FIX3A's "Leave alone" list.
  - Tagged leading-dot decimals (`.5` -> `"0.5"`) and comma-grouped numbers (`1,000` -> `"1000"`) as `<amount_i>` only when whitespace-adjacent to a known currency token (avoiding false positives on prose numbers or section numbering).
- Options: Relax 64-hex rejection later if a future feature wants users to paste raw tx hashes inside prompts without untagged hex issues.
- Risk if left as is: Pasting a raw 64-hex transaction hash in a prompt now raises `malformed_address` cleanly instead of mis-tagging its first 40 hex chars as `<crypto_address_i>`.

---

## 10. F6 / F8 / F15 — Bridge Protocol & Error Redaction

- Where: `src/access_layer/app/session.py`, `src/access_layer/bridge/server.py`, `src/access_layer/tools/transferfrom.py`, `src/access_layer/dag/executor.py`, `docs/bridge_protocol.md`.
- Question: What belongs on the WebSocket wire vs local Python logs?
- What I did for now:
  - Added optional `"source"` (`"document" | "pasted text" | "web"`) on `doc_search`/`websearch` node outputs in `"running"` and `"done"` `status` frames and documented it in `docs/bridge_protocol.md`.
  - Redacted amounts, symbols, and addresses from wire `error` messages and stripped `details` for `insufficient_balance` and `insufficient_allowance` before calling `bridge.send_status`, while logging `exc.details` locally via `log.warning`.
  - Updated `bridge/server.py` to accept an address-less `hello` as a wallet disconnect signal (cancelling active/queued runs), release `_run_active` and drain `_prompt_queue` when the page disconnects before `begin_run`, and send `"run": ""` on `busy` errors.
- Options: Pair with the deferred `web/` changes to display `"source"` labels and wallet-disconnect states in the browser UI.
- Risk if left as is: Until the `web/` UI is updated, `"source"` fields are ignored by the browser and address-less `hello` frames are not yet emitted by `web/`.

---

## 11. Summary of Pre-Existing Tests Updated to Match New Behavior

| File | Test / Helper | Reason |
| --- | --- | --- |
| `tests/pytest/test_allowance_tools.py` | `get_permit2_allowance` accepted-types assertion | Added `"output:ens_resolve"` to `owner.accepted` (F5/F11). |
| `tests/pytest/test_policy.py` | EIP-2612 `permit` deadline tests | Froze `access_layer.policy._verify._clock` to `1700000000` so test deadlines fall within 24h (M9). |
| `tests/pytest/test_dag.py` | `fake_spend_of` / `fake_summarize` | Added `tokens=None` keyword parameter for `tokens` threading (M2). |
| `tests/pytest/test_front.py` | `urllib` urlopen monkeypatch test | Targeted `_NO_REDIRECT_OPENER.open` instead of `urllib.request.urlopen` (F2). |
| `tests/pytest/test_app.py` | Attachment extraction tests & `test_session_with_real_front_interface` | Added `llm_is_local=True` where local-LLM extraction is tested (F1); updated fake LLM fixture to 2-turn single-model flow (F13). |

---

## 12. Items Intentionally Left Alone / Deferred (Out of FIX3A Scope)

- **FIX3A §"Leave alone"**: Cap double-charge for swap + inserted approval; addresses inside URL paths; `amount_sum` combining line items and printed totals; `PERMIT2` constant (`M2`); anything in `web/`, `bench/`, `prompts/two_model_*`, `prompts/parts/builder_*`, `prompts/parts/dag_rules.txt`.
- **Browser-side items (`web/`)**: `F3`, `F4`, `F12`, `F14`, plus the browser UI halves of `F6` (rendering `"source"` badge), `F8` (sending address-less `hello`), and `F10` (busy error run handling).
- **Sibling surfaced docs (`F17`)**: Did not modify older surfaced docs such as `docs/surfaced/FRONT2.md` or `docs/surfaced/APP2.md`.

---

## Follow-up 1

Resolved the 7 test failures reported in `docs/agent_logs/FIX3A_failures_1.txt` (shell commands remain disabled, so verified by code inspection and full re-reading of every edited file):

1. **`src/access_layer/bridge/server.py` (`_send_cancel`) — code bug (`F8`):**
   - `_send_cancel` returned early when `not self._connected.is_set()`. When an address-less `hello` (wallet disconnect) arrived mid-run, `_on_message` cleared `_connected` before calling `_cancel_active_run(..., send_cancel=True)`, which suppressed the `cancel` wire frame even though `self._conn` was still open.
   - Fixed `_send_cancel` to check only `if conn is None:` so `cancel` is still sent over the open WebSocket on wallet disconnect (`test_fix3a_bridge_disconnect_hello_pre_begin_disconnect_and_busy_run_empty`).

2. **`tests/pytest/test_dag.py` (`test_fix3a_math_leaf_static_checks`) — test bug (`M1`):**
   - `math(...)` nodes in `bad_chains` and `ok_dag` had `type: tool` instead of `type: math`, triggering `type_mismatch` in `static_checks.py` before reaching the math-leaf check.
   - Changed those nodes to `type: math` and also asserted `"leaf" in exc.value.details`.

3. **`tests/pytest/test_dag.py` (`test_fix3a_executor_tokens_auto_approve_meta_and_generic_balance_error`) — test bug (`M2`, `M3`, `F15`):**
   - `low_bal_rpc` and `swap_rpc` returned unpadded `hex(...)` strings (`hex(1 * 10**18)`, `hex(1000 * 10**6)`, `hex(0)`) instead of 32-byte ABI words (`"0x" + enc_uint(...)`), causing `core.abi.dec_uint` to fail with `bad_return`.
   - Also updated the auto-inserted `approve` summary assertion from `"Sum of 2 items from document: 10 + 20 = 30"` to `"Sum of: 10 + 20"`, matching `policy/summaries.py`'s `_append_sum_line` format (`f"Sum of: {' + '.join(parts)}"`).

4. **`tests/pytest/test_policy.py` (`test_fix3a_math_metadata_and_derived_from_sum`) — test bug (`M1`):**
   - `from_tool_result(sum_res, sum_spec)` omitted the required `inputs` argument; passed `[]`.

5. **`tests/pytest/test_policy.py` (`test_fix3a_permit_owner_and_deadline_bounds`) — test bug (`M9`):**
   - `_verify_mod._clock` was monkeypatched to `1_700_000_000.0`, while `sign_permit2_permit` ran without `config={"deadline_ts": 1_700_000_600}` and used wall-clock `time.time()`, triggering `bad_deadline` before the `display.owner` mismatch check (`request_mismatch`). Added `config={"deadline_ts": 1_700_000_600}` to that `ToolContext`.

6. **`tests/pytest/test_websearch.py` (`test_fix3a_amounts_unicode_minus_grouped_and_sum_multiplicity`) — test bug (`M5`):**
   - `validate_answer(..., "amount_sum", ...)` returns `items` as `list[Decimal]` (matching existing `test_validate_amount_sum_pass_and_fail`), not `list[str]`. Updated the assertions to `Decimal(...)` values.

7. **`tests/pytest/test_websearch.py` (`test_fix3a_validation_errors_never_echo_candidate_or_page`) — test bug (`M4`):**
   - For `type="amount"` with `"BAD_SECRET_CANDIDATE"`, `validate_answer` raises `not_in_page` and `websearch` preserves `e.code` (`not_in_page` with `details={"type": "amount", "reason": "not_in_page"}`). Updated that assertion to `not_in_page` and added checks for `type="yes_no"` (`bad_answer`) and `"not_found"` (`not_in_page` with `reason="not_found"`).
