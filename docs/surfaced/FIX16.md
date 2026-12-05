# Surfaced notes for FIX16

## 1. Test suite, type-check, and frontend bundle not executed
- Where: Whole repository (`tests/`, `web/`, `src/access_layer/`, `prompts/`)
- Question: Do the full Python test suite, TypeScript type-check (`tsc`), and React/Vite build pass after all FIX16 changes and test rewrites?
- What I did for now: Static inspection of every changed Python module, test file, prompt part, markdown doc, and TypeScript/CSS file only. Shell commands were not permitted under the task constraints (`COMMON.md` Rule 8).
- Options: Run `pytest -q` and `npm --prefix web run build` (plus `npx tsc --noEmit`) in the orchestrator environment before accepting the patch.
- Risk if left as is: A typo, import mismatch, or legacy test expectation in an unread branch of `tests/` or a TypeScript error in `web/src/` would remain undetected until executed.

## 2. Non-balance chain reads in `[CALCULATED]` wording
- Where: `src/access_layer/policy/summaries.py:_classify_provenance` and `src/access_layer/dag/executor.py:_with_calc_provenance`
- Question: When a signing amount comes from `get_exchange_Rate`, `allowance`, or `get_permit2_allowance` (origins include `"chain"`, no `"doc"`/`"web"`/`"ens"`), without any `get_bal` ancestor, what exact Level-2 label should appear?
- What I did for now: Classified any `calculated` value or `"chain"`-origin value (without external `"doc"`/`"web"`/`"ens"` origins) as Level-2 `[CALCULATED]`. When `balance_tokens` is present it reads `calculated from your <TOKEN> balance (<expr>)`; otherwise it reads `calculated from your request (<expr>)` (omitting `(<expr>)` for multi-step math chains). Internal `Value.trusted` (`False` for `"chain"`, `True` for `"user"`/`"address_book"`) and all policy checks remain unchanged.
- Options: (a) Keep `"calculated from your request"` for non-balance reads; (b) Add `"calculated from on-chain data"` for non-`get_bal` `"chain"` reads (`allowance`, `get_exchange_Rate`) so rate/allowance arithmetic is not labelled "from your request".
- Risk if left as is: Amounts derived solely from `get_exchange_Rate` or `allowance` display `calculated from your request [CALCULATED]` instead of mentioning on-chain rate/allowance reads.

## 3. Multi-step math expression omission and operand formatting
- Where: `src/access_layer/dag/executor.py:_with_calc_provenance`
- Question: Spec G1 says "show the calculation when it is a single math step (`9999.989958 / 100000`)" and does not specify whether multi-step math chains should omit the expression or show a nested expression like `(a / b) + c`.
- What I did for now: Tracked `math_steps` in `Value.meta` across `math` nodes and attached `math_expr` only when `math_steps == 1` (`"<left> <op> <right>"` with resolved plain decimal operands). Multi-step `math` chains keep `[CALCULATED]` and `calculated from your <TOKEN> balance` / `calculated from your request` without a parenthetical expression.
- Options: (a) Show expression only for single-step `math` (current); (b) Format nested parenthetical expressions for multi-step chains up to a length limit.
- Risk if left as is: Users inspecting multi-step calculated amounts still see the neutral `[CALCULATED]` badge and source wording, but not the chained formula.

## 4. `SignRequest.display["nonce"]` required for `sign_permit2_permit` verification
- Where: `src/access_layer/tools/sign_permit2_permit.py` and `src/access_layer/policy/_verify.py`
- Question: Spec E says "the Permit2 nonce must fit uint48 and equal the nonce the tool read from chain (carry it the way other verified fields are carried)". Should verification require `display["nonce"]` to be present and equal `message.details.nonce` (similar to other verified `display` fields), or allow `display` without `"nonce"`?
- What I did for now: Added `"nonce": nonce` to `SignRequest.display` in `sign_permit2_permit` and required `_verify.py` to check both `0 <= int(details.nonce) <= 2**48 - 1` and `display["nonce"] == message.details.nonce` (failing closed with `request_mismatch` if `"nonce"` is missing or differs from `message.details.nonce`). Updated `test_sign_permit2_permit_typed_data_usdc_and_dai` in `tests/pytest/test_allowance_tools.py` for `"nonce": 9`.
- Options: (a) Require `display["nonce"] == message.details.nonce` unconditionally (current, matches spec E and prevents tool/display/message split); (b) Check `display["nonce"]` only when the key is present in `display`.
- Risk if left as is: Any hand-constructed test fixture creating a `sign_permit2_permit` `SignRequest` without `"nonce"` in `display` will fail with `request_mismatch`.

## 5. Browser file upload when `file.type` is empty string
- Where: `web/src/components/ComposerPanel.tsx`
- Question: Spec B requires refusing a file whose extension and MIME type disagree, while browsers on Windows/macOS sometimes report `file.type === ""` for `.md` (and occasionally `.csv`) files.
- What I did for now: Required the filename extension to be one of `.txt`, `.md`, `.csv`, `.pdf` (`EXT_TO_MIME`). If `file.type` is non-empty, it must match the extension's expected MIME type (otherwise refused in the UI before sending); if `file.type` is empty, the canonical MIME from `EXT_TO_MIME` is used. Server-side `bridge/server.py` and `front/tagger.py` independently enforce `_ALLOWED_DOC_MIMES`.
- Options: (a) Allow empty `file.type` with allowed extension and reject any non-empty mismatched `file.type` (current); (b) Reject empty `file.type` too (would break `.md` uploads on browsers that do not populate `file.type` for Markdown).
- Risk if left as is: A misnamed binary uploaded without browser-sniffed `file.type` passes the UI check and fails closed in `AppSession` doc decoding / PDF validation (`unsupported_attachment_type` / `pdf_rejected`).

## 6. Cloud planner approval button phrasing (`Approve` / `Deny`) vs timeout handling
- Where: `src/access_layer/app/session.py:_confirm_cloud` and `web/src/components/QuestionCard.tsx`
- Question: Spec D says "buttons 'Approve' and 'Deny'. Deny ends the run with `cloud_declined`... No timeout-based default: no answer is a deny." Should timeout on the question card wait indefinitely or time out as Deny?
- What I did for now: Kept the existing `bridge.ask_question(run_id, q_text, ["Approve", "Deny"])` timeout behaviour without auto-approving on timeout; `_confirm_cloud` returns `ans == "Approve"`, so both `"Deny"` and `None` (timeout/cancelled) return `False`, causing `planner` to raise `cloud_declined` (`"The request was not sent to the cloud model. Try a simpler request."`). `QuestionCard.tsx` renders the first line before `\n\n` as its `<h2>` heading (`Use the cloud model for this request?`).
- Options: (a) Reuse existing `ask_question` timeout and treat timeout as Deny (`ans != "Approve"`, current); (b) Exempt the cloud confirmation question from timeouts (not recommended — risks hanging a session).
- Risk if left as is: If the user ignores the cloud confirmation prompt until `BridgeServer.question` times out, the run ends with `cloud_declined` (fail-closed) rather than stalling.

## 7. Placement of `wallet_pending` relative to `ApprovalCard` -> MetaMask handoff
- Where: `web/src/bridge.ts` and `src/access_layer/bridge/server.py`
- Question: If `submitTransaction` / `signTypedData` throws synchronously (e.g. provider error before wallet popup opens) after `send({ type: "wallet_pending", id })` is emitted, could a subsequent timeout be misclassified?
- What I did for now: `send({ type: "wallet_pending", id })` is sent right after the page approval resolves and immediately before calling `walletClient.sendTransaction` / `walletClient.signTypedData`. Synchronous wallet throws reject the request immediately (returning an error frame, not waiting for timeout), so only an unanswered wallet prompt hits timeout with `wallet_pending: true`, while an unanswered page approval card hits timeout with `wallet_pending: false` -> `approval_timeout`.
- Options: Keep as implemented (`wallet_pending` right after UI Approve click and before wallet RPC call).
- Risk if left as is: Negligible — synchronous provider rejection sends an error response immediately without timing out.

## 8. `plan_failed` wire message scrubbing with empty-error or non-planner failures
- Where: `src/access_layer/front/planner.py` and `src/access_layer/app/session.py`
- Question: Spec G3 says any other malformed lookup stays a planner failure whose user-facing message is `"The model could not plan this request. Try rephrasing it."` with parser details kept in the local log only. Should `plan_failed` apply the generic wire message to all `plan_failed` errors, or only lookup failures?
- What I did for now: Applied the generic user-facing message `"The model could not plan this request. Try rephrasing it."` to `ModuleError("front.planner", "plan_failed", ...)` in both `planner.py` and `session.py` while keeping detailed error lists/parse reasons in local logs and `exc.details["errors"]` for diagnostics.
- Options: (a) Uniformly scrub all `plan_failed` wire messages (current); (b) Scrub only lookup-related `plan_failed` messages.
- Risk if left as is: `web/src/state.ts` already maps `code === "plan_failed"` (and `too_many_turns`) to friendly text; scrubbing on the backend ensures no raw parser syntax reaches any client over the WebSocket.
