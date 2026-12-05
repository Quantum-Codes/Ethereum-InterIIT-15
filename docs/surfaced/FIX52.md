# FIX52 Report: Honest Result Badge (C16) and Status Wording Sweep

## Files Changed

- `web/src/resultHeadline.ts` (new): pure `deriveResultHeadline` and `isSigningTool` helpers for C16.
- `web/src/App.tsx`: pass `preview={state.run.preview}` into `<ResultPanel />`.
- `web/src/components/ResultPanel.tsx`: replace `hasSigningAction` with `deriveResultHeadline`; fix error banner titles, approval tag, pending/signed step status rows, and empty-state text.
- `web/src/state.ts`: fix `extractTxResult` permit-classification bug; handle signature-only text and `"0x0"` revert status in `extractTxFromText`; tighten status wording in `normalizeNodeStatus`, `formatSigningOutputSummary`, and `explainRunError`.
- `web/src/dagDescribe.ts`: align `describeResult` wording with the rest of the page and clarify off-chain signatures.
- `web/src/components/ApprovalCard.tsx`: distinguish `typed_data` signatures (`"Signed"`) from on-chain transactions (`"Mined"`) and align waiting status wording.
- `web/src/components/PlanView.tsx`: align tool labels in `FRIENDLY_TOOL_LABELS` with sentence case and `ResultPanel.tsx`.
- `web/src/components/TxTrackingPanel.tsx`: change `"After you confirm in MetaMask"` to `"After you approve in MetaMask"` to avoid conflating wallet approval with on-chain confirmation.

Reviewed and left unchanged: `web/src/components/RunTimeline.tsx`, `web/src/components/ActivityLog.tsx` (see "Considered, not changed").

---

## C16 Headline Rules (`web/src/resultHeadline.ts`)

`deriveResultHeadline({ executedRows, preview, error })` ignores `skipped` / `stray` rows, identifies signing rows (by tool name including `"approve (reset allowance to zero)"`, `row.tx`, `row.txHash`, `extractTxFromText(row.output)`, or `formatSigningOutputSummary(row.output)`), classifies each signing row into one mutually exclusive outcome (`preview`, `reverted`, `rejected`, `refused`, `failed`, `signed`, `confirmed`, `pending`, `other`), and combines those counts with any top-level `RunError`:

- **Preview (`preview === true` or `status === "preview"`, no live outcomes or error):** `"Preview only, nothing sent"`.
- **No signing rows:**
  - No error and no failed row: `"Completed"`.
  - With error: `"Reverted"`, `"Sent, waiting for confirmation"`, `"Rejected by you"`, `"Stopped by you"`, `"Refused by policy"`, `"Request refused"`, or `"Failed"`.
- **Single-outcome signing runs:**
  - Mined with a tx hash and `tx.state === "confirmed"`: `"Transaction confirmed"` (or `"N transactions confirmed"`).
  - Sent with hash / `pending` / `submitted`, not mined: `"Sent, waiting for confirmation"` (or `"N sent, waiting for confirmation"`).
  - Signature-only (`permit`, `sign_permit2_permit`, or `tx.state === "signed"` with no hash): `"Permit signed, nothing sent on chain"` (or `"N permits signed, nothing sent on chain"`), or `"Signed, nothing sent on chain"` for non-permit typed data.
  - Reverted: `"Reverted"` (or `"N transactions reverted"`).
  - Rejected / denied: `"Rejected by you"`.
  - Refused by policy: `"Refused by policy"`.
  - Failed: `"Failed"`.
  - Signing tool with `ok` status but no hash, receipt, or signature: `"Completed"` (never overclaims `"Transaction confirmed"`).
- **Mixed runs (more than one outcome bucket, or a signing outcome plus a distinct top-level error):** joins every true clause concisely in sentence case, e.g.:
  - 1 confirmed + 1 rejected → `"1 confirmed, 1 rejected"`
  - 1 confirmed + 1 reverted → `"1 confirmed, 1 reverted"`
  - 1 confirmed + 1 pending → `"1 confirmed, 1 waiting for confirmation"`
  - 1 confirmed + 1 signed → `"1 confirmed, 1 signed"`
  - 1 confirmed + top-level `denied` error → `"1 confirmed, rejected by you"`
  - 1 confirmed + top-level `over_request_cap` error → `"1 confirmed, refused by policy"`

Also fixed an underlying bug in `extractTxResult` (`web/src/state.ts`): previously `receipt || status === "success"` was checked before `hasSignature && !hash`, which misclassified `{ status: "success", signature: "0x..." }` (a permit) as `state: "confirmed"`. It now checks `hasSignature && !hash` first and requires `hash` for `"confirmed"`.

### Cases Checked by Reading `deriveResultHeadline`

`web/package.json` has no unit test runner (`"build": "tsc --noEmit && vite build"` only), so no test dependencies were added. Traced all required scenarios by reading `deriveResultHeadline` and `extractTxResult`:

1. **Mined send:** `tool: "send"`, `status: "ok"`, `tx: { state: "confirmed", hash: "0x..." }` → `confirmed = 1` → `"Transaction confirmed"`, `isProblem: false`.
2. **Multiple mined sends:** two confirmed `send` rows → `confirmed = 2` → `"2 transactions confirmed"`, `isProblem: false`.
3. **Sent, not mined:** `tool: "send"`, `status: "submitted"` or `tx: { state: "pending", hash: "0x..." }` → `pending = 1` → `"Sent, waiting for confirmation"`, `isProblem: false` (or `true` if `error.code === "tx_pending"`).
4. **Mined but reverted:** `tool: "send"`, `tx: { state: "reverted", hash: "0x..." }` (or `status: "reverted"`) → `reverted = 1` → `"Reverted"`, `isProblem: true`.
5. **Permit only:** `tool: "permit"` or `"sign_permit2_permit"`, `output: { status: "success", signature: "0x..." }` → `extractTxResult` produces `{ state: "signed" }` → `signed = 1, signedPermits = 1` → `"Permit signed, nothing sent on chain"`, `isProblem: false`.
6. **Preview / dry run:** `preview: true` (or `row.status === "preview"`) with a `send` row and no error → `"Preview only, nothing sent"`, `isProblem: false`.
7. **Rejected:** `tool: "send"`, `status: "denied"` or `"rejected"`, or top-level `error.code === "denied"` → `"Rejected by you"`, `isProblem: true`.
8. **Refused by policy:** `error.code === "over_request_cap"` (or `module: "policy..."`) with no signing rows → `"Refused by policy"`, `isProblem: true`.
9. **Failed:** `tool: "send"`, `status: "failed"` or `row.error` set → `"Failed"`, `isProblem: true`.
10. **No signing at all:** `get_bal` + `math` rows, `status: "ok"`, no error → `"Completed"`, `isProblem: false`.
11. **Mixed run:** 1 confirmed `send` + 1 rejected `send` → `clauses = ["1 confirmed", "1 rejected"]` → `"1 confirmed, 1 rejected"`, `isProblem: true`.

---

## Every String Changed (Old → New)

| File | Old | New |
| --- | --- | --- |
| `web/src/components/ResultPanel.tsx` | `"Auto-sent · under limit"` | `"Auto-approved · under limit"` |
| `web/src/components/ResultPanel.tsx` | `"STOPPED BY YOU"` | `"Rejected by you"` (for `denied`/`rejected`) / `"Stopped by you"` (other user cancellations) |
| `web/src/components/ResultPanel.tsx` | `"BLOCKED BY YOUR LIMITS"` | `"Blocked by your limits"` |
| `web/src/components/ResultPanel.tsx` | `"NO ANSWER FOUND"` | `"No answer found"` |
| `web/src/components/ResultPanel.tsx` | `"LOOKUP FAILED"` | `"Lookup failed"` |
| `web/src/components/ResultPanel.tsx` | `"REQUEST REFUSED"` | `"Refused by policy"` (for `policy*` modules) / `"Request refused"` |
| `web/src/components/ResultPanel.tsx` | `"TRANSACTION FAILED"` (catch-all) | `"Transaction reverted"` (`tx_reverted`) / `"Sent, waiting for confirmation"` (`tx_pending`) / `"Transaction failed"` (`tx_failed`, `tx_not_found`, `tx_stuck_nonce_gap`) / `"Request failed"` (other errors) |
| `web/src/components/ResultPanel.tsx` | `"TRANSACTION CONFIRMED"` / `"COMPLETED"` (folded badge) | `headline.text` from `deriveResultHeadline` (sentence case) |
| `web/src/components/ResultPanel.tsx` | `"Failed"` / `"Transaction confirmed"` / `"Completed"` (modal badge) | `headline.text` from `deriveResultHeadline` |
| `web/src/components/ResultPanel.tsx` | *(no status row for pending/signed tx in modal)* | `"Sent, waiting for confirmation."` (`tx.state === "pending"`) and `"Signed. Nothing sent on chain."` (`tx.state === "signed"`) |
| `web/src/components/ResultPanel.tsx` | `"All done. There were no step details to show."` | `"No step details to show."` |
| `web/src/state.ts` | `normalizeNodeStatus`: `"waiting"`, `"running"`, `"sent"`, `"previewed"`, `"done"`, `"yes"`, `"no"`, `"skipped"`, `"declined"`, `"reverted"`, `"failed"` | `"Waiting"`, `"Running"`, `"Sent"`, `"Sent, waiting"` (`pending`), `"Confirmed"` (`confirmed`), `"Signed"` (`signed`), `"Previewed"`, `"Done"`, `"Yes"`, `"No"`, `"Skipped"`, `"Rejected by you"` (`denied`/`rejected`), `"Refused by policy"` (`refused`), `"Reverted"`, `"Failed"` |
| `web/src/state.ts` | `formatSigningOutputSummary`: `"Signed."` | `"Signed (nothing sent on chain)."` |
| `web/src/state.ts` | `formatSigningOutputSummary`: `"Submitted (pending confirmation)."` / `"Submitted."` | `"Sent, waiting for confirmation."` |
| `web/src/state.ts` | `explainRunError` (`denied`/`rejected`): `"You stopped the transaction, so it cannot proceed. No further transactions were submitted."` | `"You rejected this request. Nothing further was sent."` |
| `web/src/state.ts` | `explainRunError` (`plan_declined`): `"You declined the plan, so the transaction cannot proceed."` | `"You declined the plan. Nothing was sent."` |
| `web/src/dagDescribe.ts` | `"The transaction failed (reverted in block ${block})."` / `"The transaction failed (reverted)."` | `"Reverted in block ${block}."` / `"Reverted."` |
| `web/src/dagDescribe.ts` | `"Transaction sent, waiting for it to be confirmed."` | `"Sent, waiting for confirmation."` |
| `web/src/dagDescribe.ts` | `"Transaction confirmed in block ${block}."` | `"Confirmed in block ${block}."` |
| `web/src/dagDescribe.ts` | `"Signed in your wallet."` | `"Signed (nothing sent on chain)."` |
| `web/src/dagDescribe.ts` | `"You rejected this in your wallet."` | `"Rejected by you."` |
| `web/src/dagDescribe.ts` | `"Transaction sent."` | `"Sent, waiting for confirmation."` (plus `"Failed."` for `failed`/`error` status) |
| `web/src/components/ApprovalCard.tsx` | `"Mined"` (for both transactions and `typed_data`) | `"Signed"` (for `typed_data`) / `"Mined"` (for transactions) |
| `web/src/components/ApprovalCard.tsx` | `"Mined. Verifying the transaction…"` (for both transactions and `typed_data`) | `"Signed. Finishing up…"` (for `typed_data`) / `"Mined. Verifying the transaction…"` (for transactions) |
| `web/src/components/ApprovalCard.tsx` | `"Sent; waiting to be mined..."` | `"Sent, waiting for confirmation…"` |
| `web/src/components/PlanView.tsx` | `"Swap & Send"` | `"Swap and send"` |
| `web/src/components/PlanView.tsx` | `"Sign Permit2"` | `"Sign Permit2 permit"` |
| `web/src/components/PlanView.tsx` | `"Permit"` | `"Sign permit"` |
| `web/src/components/PlanView.tsx` | `"Ask user"` | `"Ask you"` |
| `web/src/components/TxTrackingPanel.tsx` | `"After you confirm in MetaMask, the app waits for the transaction to be mined."` | `"After you approve in MetaMask, the app waits for the transaction to be mined."` |

---

## Considered, Not Changed

- `web/src/components/RunTimeline.tsx`:
  - `STAGE_LABELS` (`"Submitting request"`, `"Tagging inputs"`, `"Planning steps"`, `"Checking safety & policy"`, `"Executing plan"`), `"Waiting for your answer…"`, and `"Getting ready"` are already plain, accurate, sentence-case progress labels.
  - `"stopped"` meta tag on an errored stage (`kibo-feed-pill-meta`): kept as-is; it accurately describes that execution stopped at that stage.
- `web/src/components/ActivityLog.tsx`:
  - `"No activity recorded yet."`, `"Date & Time"`, and `"Task"` are already clear and do not overclaim. (Log line contents originate in `bridge.ts`, which is outside the wording-sweep scope.)
- `web/src/components/PlanView.tsx`:
  - `transferfrom: "TransferFrom"`: kept as-is to stay distinct from `permit2_transferfrom: "Permit2 transfer"` and match the ERC-20 function name.
  - `KIND_LABELS` (`"read"`, `"compute"`, `"condition"`, `"sign"`, `"tool"`): kept lowercase because they appear parenthetically as `n1 (read)`.
- `web/src/components/ApprovalCard.tsx`:
  - `"Approval required"`, `"Waiting for wallet"`, `"Rejected in wallet"`, `"Sent"`, and `"Auto-approved by session policy"`: already accurate and clear.
- `web/src/components/TxTrackingPanel.tsx`:
  - `"shows the result as soon as MetaMask shows it confirmed"`: kept because it explicitly refers to MetaMask's own confirmation status after mining.

---

## Check Results

- `npm --prefix web run build`: **PASS** (`tsc --noEmit && vite build`, 1445 modules transformed, built in 3.49s).
- `.venv/Scripts/python.exe -m pytest -q --tb=short tests/pytest -k "web or page or bridge"`: **PASS** (`301 passed, 1115 deselected in 17.31s`).
