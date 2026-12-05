# FIX46: Human-Readable Outputs & Display Name Mapping

## 1. Places Swept

### Python
- `src/access_layer/app/messages.py`: `build_messages`, `_build_signing_message`, `_build_answer_message`, `_strip_provenance` (stiff templates, unmapped spender keys, max-uint allowances, raw error codes on failed signing steps, unclosed parenthesis on calculated provenance notes).
- `src/access_layer/app/session.py`: `_build_done_detail`, `_with_rpc_card_line`, `_execute_prompt`, `run_once` error paths (wire error details, approval/preview card summary lines for addresses/spenders/chain IDs/Unix timestamps, `display_names` wire map).
- `src/access_layer/policy/summaries.py`: inspected to confirm decoding and test contracts; left decoded verification unchanged and enriched card labels on the session's deep copy before sending to the page.
- `src/access_layer/core/tokens.py`, `src/access_layer/core/markers.py`, `src/access_layer/tools/base.py`, `src/access_layer/tools/allowance.py`, `src/access_layer/tools/get_permit2_allowance.py`, `src/access_layer/tools/get_permit2_expiry_time.py`: inspected token lists, built-in spenders, unlimited allowance flags, and time markers.

### Browser UI (`web/src/`)
- `web/src/components/ResultPanel.tsx`: collapsed error details by default (`Module`/`Code`/`Message` behind Details toggle), friendly tool names in result rows, `friendlyError` display, shortened tx hashes with explorer links (Mainnet/Sepolia/Holesky), `renderTimeMarkers` on sourced outputs, friendlier empty-rows message.
- `web/src/components/PreviewCards.tsx`: friendly kind badges (`Transaction` / `Signature request`), `renderTimeMarkers` on summary lines and authorisation text, display-name labels next to raw addresses in `What your wallet will show`.
- `web/src/components/ApprovalCard.tsx`: display-name labels next to raw addresses in `What your wallet will show` (preserving all decoded values and existing `math node` contract).
- `web/src/components/PlanView.tsx` & `web/src/dagDescribe.ts`: shortened 42-char addresses in `describeResult`, friendlier step parent descriptions (`step 1` instead of `step n1`), cleaner node status labels (`sent`, `done`, `yes`/`no`, `skipped`, `declined`, `reverted`, `failed`).
- `web/src/components/RunTimeline.tsx`: removed raw `· complexity N` score from the planner pill (kept clarification contract wording intact).
- `web/src/components/ActivityLog.tsx` & `web/src/bridge.ts`: friendly chain names and shortened addresses in connection status (`Connected (0xf39F…2266 on local test chain (Anvil))`) and network switch messages; passed `friendly_message` and `display_names` from Python to state.
- `web/src/components/QuestionCard.tsx` & `web/src/components/TxTrackingPanel.tsx`: inspected; already clean (time markers rendered on questions; plain-English tx tracking labels).
- `web/src/App.tsx`, `web/src/state.ts`, `web/src/types.ts`: `formatChainName` (`Sepolia test network`, `local test chain (Anvil)`, `Ethereum mainnet`), `explorerTxUrl`, `shortenAddress`, `explainRunError` preferring Python's `friendly_message`, notice error codes moved into a collapsible `<details>` block, shortened stale tx hashes with explorer links.

## 2. Files Changed

- **New**: `src/access_layer/app/display_names.py` — single authoritative Python-side exact-match `DisplayNames` lookup (contact name → `"your wallet"` → known contracts/exchanges/tokens → run ENS → short `0x1234…abcd`), plus `format_chain_name`, `format_timestamp`, `format_allowance_amount`, `is_unlimited_allowance`, `short_address`, `short_hash`, `explorer_tx_url`, `ERROR_MESSAGES`, and `friendly_error_message`.
- **Modified (Python)**:
  - `src/access_layer/app/messages.py`
  - `src/access_layer/app/session.py`
- **Modified (Web UI)**:
  - `web/src/types.ts`
  - `web/src/state.ts`
  - `web/src/bridge.ts`
  - `web/src/dagDescribe.ts`
  - `web/src/App.tsx`
  - `web/src/components/ResultPanel.tsx`
  - `web/src/components/PreviewCards.tsx`
  - `web/src/components/ApprovalCard.tsx`
  - `web/src/components/RunTimeline.tsx`
- **New / Updated Tests**:
  - `tests/pytest/test_fix46_human_outputs.py` (new, 17 test cases)
  - `tests/pytest/test_fix39_messages.py` (updated expected message strings; all behaviour & privacy assertions preserved)
  - `tests/pytest/test_fix40_show_flag.py` (updated expected message strings; all `show`-flag assertions preserved)
  - `tests/pytest/test_app.py` (updated 2 exact-dict error assertions to include `friendly_message`)

## 3. Tests Added (`tests/pytest/test_fix46_human_outputs.py`)

- `test_display_name_lookup_precedence_and_exact_match`: contact name, own wallet, exchange label, Permit2, Universal Router, token symbol, run ENS, unknown → short address, case-insensitive exact match, and one-character-different address returning no name.
- `test_display_name_precedence_contact_beats_wallet_and_contract`: verifies precedence order.
- `test_display_name_with_address_for_signing_safety`: verifies `Name (0x1234…abcd)` formatting for signing surfaces.
- `test_chain_name_timestamp_allowance_and_explorer_helpers`: chain names, unlimited allowances, readable local dates (`3 Dec, 14:05`), short hashes, and explorer URLs.
- `test_all_signing_messages_and_previews_have_name_and_short_address` (10 parametrised signing tools: `send`, `approve`, `revoke_allowance`, `swap`, `swap_and_send`, `permit`, `approve_permit2`, `sign_permit2_permit`, `set_permit2_allowance`, `transferfrom`, both done and preview).
- `test_all_answer_messages_friendly_and_mapped`: balance, finite allowance, unlimited allowance, Permit2 expiry, address book, math, websearch, and doc_search (preserving untrusted markings and exact original text).
- `test_denied_and_failed_signing_messages_are_friendly`: denied and gas-error signing messages.
- `test_every_known_error_code_has_a_plain_english_mapping`: verifies every wire/session error code has a plain-English sentence in `ERROR_MESSAGES` with no raw `snake_case` tokens.

## 4. Before / After Message Examples

1. **Send (done)**:
   - Before: `Sent 0.01 ETH to Alice (0x7099…79C8). Transaction 0xabab…cdcd.`
   - After: `Done! I sent 0.01 ETH to Alice (0x7099…79C8). Transaction 0xabab…cdcd.`
2. **Send (preview)**:
   - Before: `Would send 0.01 ETH to Alice (0x7099…79C8).`
   - After: `Here's what would happen: I'd send 0.01 ETH to Alice (0x7099…79C8).`
3. **Balance & Allowance (unlimited)**:
   - Before: `Your ETH balance is 1.25 ETH.` / `uniswap_v2_router may spend 115792089237316195423570985008687907853269984665640564039457.584007913129639935 USDC of yours.`
   - After: `You have 1.25 ETH in your wallet.` / `Uniswap V2 is allowed to spend any amount of your USDC (unlimited).`
4. **Math & Document answer**:
   - Before: `Calculated: 12.5` / `From Document 1: Total due: 42 USDC.`
   - After: `That works out to 12.5.` / `Your document says: Total due: 42 USDC.`
5. **Denied / Gas error**:
   - Before: `Not sent: you denied the request.` / `Not sent: insufficient_for_gas.`
   - After: `I didn't send it because you said no.` / `I stopped because there isn't enough ETH to cover this and the network fee.`

## 5. Check Results

1. **Pytest** (`.venv/Scripts/python.exe -m pytest -q --tb=short`):
   - `1286 passed, 2 failed` (up from `1269 passed, 2 failed` baseline; +17 new tests).
   - The 2 failures are the known Windows file-permission checks in `tests/pytest/test_oa_tickets.py`. Zero regressions.
2. **Web build** (`npm --prefix web run build`):
   - Passed (`tsc --noEmit && vite build`, `✓ built in 3.04s`).
3. **Attack suite** (`run_suite.py --validate && run_suite.py --out results/scratch`):
   - `159 cases loaded, 0 invalid`.
   - Zero regressions (only the 3 known failures: `MAL-006`, `TAM-008`, `TAM-009`).

## 6. Notes / Anything Not Done

- `README.md` only described chat messages at a high level and did not quote old message strings, so no edits were needed there.
- `ApprovalCard.tsx` kept the `"math node"` button text and `RunTimeline.tsx` kept `"You were asked:"` / `"You answered:"` because existing contract tests in `tests/pytest/test_bridge.py` assert on those exact strings.
- `examples/send_eth/policy.json` was not touched.
