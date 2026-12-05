# Round 2 Review — Front, App, Bridge, Runner, and Page

Scope: 14 Nov round (`FRONT2`, `APP2`, `UI1`, `FIX2`) across `src/access_layer/front/`, `prompts/one_model.txt`, `src/access_layer/app/`, `src/access_layer/bridge/`, `src/access_layer/runner/`, `web/src/`, and `web/index.html`, checked against `docs/specs/` and `docs/bridge_protocol.md` by static inspection (no shell commands or live runs were executed).

---

### `AppSession` defaults `llm_is_local=True`, failing open to remote extraction without opt-in

- Severity: high
- Where: `src/access_layer/app/session.py:419, 441, 576-581, 660-668, 716` (also `src/access_layer/front/extractor.py:67-108`)
- What happens: `AppSession.__init__` defaults `llm_is_local: bool = True` (`:419`) and stores `self._llm_is_local = bool(llm_is_local)` (`:441`). Any direct Python caller passing a non-local `llm` without also passing `llm_is_local=False` bypasses the `extractor_not_local` guards at `:577` and `:661` and calls `self._extractor_factory(self.llm)` (`:716`) without `allow_remote_extractor=True`, sending raw attachment or fetched web text to a remote model without user opt-in. (Surfaced for tests in `docs/surfaced/APP2.md:55`.)
- Spec says: `docs/specs/APP2_attachments_app.md:70-73` specifies checking that `llm.base_url` is a loopback URL rather than trusting a caller flag that defaults to `True`.
- Kind: unsafe default
- Suggested fix: Inspect the configured `llm` client's `base_url` for a loopback host inside `AppSession` / `extractor_factory`, or default `llm_is_local` to `False` and require explicit loopback verification when deriving it.

---

### `front/llm.py` follows HTTP 307/308 redirects on POST requests off loopback

- Severity: high
- Where: `src/access_layer/front/llm.py:130` (caller path from `src/access_layer/front/extractor.py:67-108` and `src/access_layer/front/planner.py`)
- What happens: `urllib.request.urlopen(req, timeout=timeout_s)` uses `urllib`'s default `HTTPRedirectHandler`, which follows HTTP `307` and `308` redirects while preserving `method="POST"`, the JSON request body (raw attachment/web text from the extractor or masked planner prompt), and the `Authorization: Bearer` header to non-loopback or plain-`http` destinations, even when the configured `base_url` is a loopback address.
- Spec says: `docs/specs/APP2_attachments_app.md:70-73` requires extractor calls to target a loopback endpoint unless opted in, and `docs/specs/COMMON.md` prohibits leaking credentials or raw user/document data off loopback.
- Kind: bug
- Suggested fix: Build a `urllib.request.OpenerDirector` without redirect handlers (or with a custom `HTTPRedirectHandler` that rejects all `3xx` redirects) for `front/llm.py` requests.

---

### Manual `Approve` click clears `ApprovalCard` before chain check or wallet confirmation opens

- Severity: high
- Where: `web/src/bridge.ts:332-340, 412-419`; `web/src/components/ApprovalCard.tsx:158`; `web/src/state.ts:359-368`; `web/src/types.ts:177`
- What happens: When `await waitForPromptDecision()` returns `"approved"`, `bridge.ts:335` immediately calls `dispatch({ type: "REQUEST_CLEARED" })` before the `chainId` check, setting `handedToWallet = true`, and calling `sendTransaction` / `signTypedData`. Only `autoApproved === true` keeps `pending.request` mounted until the `finally` block (`bridge.ts:413`). `types.ts:177` and `state.ts:359-368` define `REQUEST_HANDED_TO_WALLET` (which sets `phase: "awaiting_wallet"`), but it is never dispatched anywhere, and `ApprovalCard.tsx:158` checks `!request.autoApproved` rather than `request.phase`. As a result, the transaction or typed-data summary vanishes from the page as soon as the user clicks `Approve`, while the wallet prompt is still pending.
- Spec says: `docs/bridge_protocol.md:73`: page `"keeps the summary visible while the wallet prompt is open"`.
- Kind: bug
- Suggested fix: Dispatch `REQUEST_HANDED_TO_WALLET` instead of `REQUEST_CLEARED` when manual approval is clicked, hide or disable the `Approve`/`Reject` buttons when `request.phase === "awaiting_wallet"` in `ApprovalCard.tsx`, and keep `REQUEST_CLEARED` in the `finally` block for both manual and auto-approved flows.

---

### Disconnect and reconnect during wallet signing leaves `busy` set while unlocking the composer

- Severity: high
- Where: `web/src/bridge.ts:317-320, 459-477`; `web/src/state.ts:139-155, 453-467`
- What happens: On `sock.onclose` (`bridge.ts:464`), `activeId` and `busy` are reset only when `activeId && !handedToWallet`. If the WebSocket closes while the wallet prompt is open (`handedToWallet === true`), `busy` remains `true` and `activeId` stays set, while `SET_BRIDGE_STATUS` (`status: "disconnected"`, `bridge.ts:472-476`) resets `run` (`active: false`, `runId: null`, `stopRequested: false`) and clears `pending.question` and `pending.request` (`state.ts:148-153`). Once the bridge reconnects (`bridgeStatus === "connected"`), `getComposerDisabledReason` (`state.ts:453-467`) returns `null`, allowing the user to submit a second prompt; when the new run sends a signing `request`, `bridge.ts:317-319` rejects it with `"page busy"`.
- Spec says: `docs/specs/UI1_react_page.md` and `docs/bridge_protocol.md`: the page handles one wallet request at a time and reflects busy/run state accurately across connection state changes.
- Kind: bug
- Suggested fix: Keep the composer locked (or surface an in-flight wallet signing indicator in state) whenever a wallet promise is still unresolved across reconnect, and either reject/drop the stale bridge `id` cleanly on close or reconcile it before accepting a new run.

---

### `prompts/one_model.txt` rules contradict `front/planner.py`, `dag/static_checks.py`, and `tools/*.py`

- Severity: high
- Where: `prompts/one_model.txt:170-175, 181, 206` vs `prompts/one_model.txt:69-70`; `src/access_layer/front/planner.py:318-320`; `src/access_layer/dag/static_checks.py:296, 560-566`; `src/access_layer/tools/{approve.py:21, permit.py:43, allowance.py:37,40, get_permit2_allowance.py:39,42, revoke_allowance.py:28, approve_permit2.py:28,31, sign_permit2_permit.py:62,66, transferfrom.py:40,48,53}`
- What happens: Several explicit rules in `prompts/one_model.txt` instruct the planner to emit DAGs that `planner.py` or `check_dag` will reject:
  1. `prompts/one_model.txt:172` states `"For transferfrom, from must be a trusted <crypto_address_i> or <output_k> of check_registry"`, directly contradicting `:69-70` and `planner.py:318-320` (`if pc.tool == "check_registry": raise _TurnError(...)`), which forbid `check_registry` DAG nodes.
  2. `prompts/one_model.txt:175` states `"token: a <currency_i>, or the <output_k> of a doc_search node of type 'currency'"`, which fails `static_checks.py:296` (`arg_type`) for eight tools whose `ArgSpec(name="token", accepted=["currency"])` (`approve.py:21`, `permit.py:43`, `allowance.py:37`, `get_permit2_allowance.py:39`, `revoke_allowance.py:28`, `approve_permit2.py:28`, `sign_permit2_permit.py:62`, `transferfrom.py:40`).
  3. `prompts/one_model.txt:173-174` states `amount` accepts `<output_k>` of `websearch` (`'amount'`) and `doc_search` (`'amount'` / `'amount_sum'`), which `approve_permit2.py:31`, `sign_permit2_permit.py:66`, and `transferfrom.py:53` reject (`arg_type`); meanwhile `transferfrom.py:53` accepts `output:allowance`, which is omitted from the prompt.
  4. `prompts/one_model.txt:206` (`D5.7`) requires putting branch-only reads inside the branch by listing the `cond` node in `parents`, directly contradicting `:181` and `static_checks.py:560-566`, which reject any `doc_search` node with non-empty `parents` (`doc_search_has_parents`).
  5. `prompts/one_model.txt:170-172` states any address tool output works for `to_address` and omits `owner` rules, whereas `transferfrom.py:48` (`to`) rejects `output:websearch:address` and `output:doc_search:address` (`arg_type`), and `get_permit2_allowance.py:42` (`owner`) omits `output:ens_resolve` compared with `allowance.py:40`.
- Spec says: `docs/specs/FRONT2_option_c_planner.md`: `prompts/one_model.txt` must describe the exact DAG grammar, tool signatures, and static checks accepted by `front` and `dag/static_checks.py`.
- Kind: spec mismatch
- Suggested fix: Update `prompts/one_model.txt` lines `170-175` and `206` to remove `check_registry` DAG node instructions, list per-tool `token`/`amount`/`to`/`owner` restrictions accurately, and reconcile `D5.7` with the parentless `doc_search` rule at `:181`.

---

### `doc_search(..., "text", ...)` outputs, un-wrapped `websearch` errors, and un-stripped `paste` / custom `doc_text` leak document text

- Severity: medium
- Where: `src/access_layer/app/session.py:163-176, 502, 522, 593, 600`; `src/access_layer/webfetch/validate.py:29, 146`; `src/access_layer/tools/websearch.py:126` vs `src/access_layer/tools/doc_search.py:108-114`
- What happens:
  1. `_emit_report_nodes` (`session.py:502`) and `_build_done_detail` (`session.py:522`) serialize `_json_safe(report.outputs.get(sid))` into `status` `"running"` and `"done"` frames. For `doc_search(..., "text", ...)`, `webfetch/validate.py:29, 146` returns up to `2000` characters of tag-stripped extracted attachment or paste text directly into those browser-facing `status` messages. (Partially surfaced in `docs/surfaced/APP2.md:47-48`, though `APP2.md` omits that `tests/pytest/test_app.py:1299` never exercises `doc_search`.)
  2. Unlike `doc_search.py:108-114`, `websearch.py:126` does not wrap `webfetch.validate.validate_answer` errors, allowing invalid extractor text `cand` to appear in `not_in_page` / `bad_answer` error messages forwarded to `status`.
  3. The invisible/bidi/control character stripper `_STRIP_DOC_CHARS` (`FIX2` #14) is applied inside `default_doc_text` (`session.py:173`), but skipped for `paste` attachments (`session.py:593`) and custom `doc_text` (`session.py:600`).
- Spec says: `docs/specs/APP2_attachments_app.md:61` prohibits putting attachment or pasted text into status messages, logs, or errors.
- Kind: bug
- Suggested fix: Redact or omit `doc_search` `'text'` node outputs when building `status` payloads in `session.py`, wrap `validate_answer` errors in `websearch.py:126` cleanly without echoing `cand`, and apply `_STRIP_DOC_CHARS` uniformly to `paste` and custom `doc_text` inputs.

---

### `front/tagger.py` misses `0X...` and non-boundary `0x...` addresses and `.5` / `1,000` amounts

- Severity: medium
- Where: `src/access_layer/front/tagger.py:63, 68` (compare `src/access_layer/dag/static_checks.py:53`)
- What happens: `_ADDR_RE = re.compile(r"\b0x[0-9a-fA-F]{40}\b")` fails to match uppercase `0X...` addresses (whereas `static_checks.py:53` matches `0[xX][0-9a-fA-F]{40}`) and non-boundary-separated forms (such as an address immediately adjacent to a symbol or punctuation without a word boundary). `_NUM_RE` fails to match leading-dot decimals (e.g., `.5`) and comma-grouped amounts (e.g., `1,000`). Unmatched addresses and numbers remain raw inside `<user>`, reaching both the local and cloud planner models as well as `INFO` logs.
- Spec says: `docs/specs/FRONT2_option_c_planner.md`: user addresses and numeric amounts must be tagged before `<user>` reaches planner models or logs.
- Kind: bug
- Suggested fix: Align `_ADDR_RE` with `0[xX][0-9a-fA-F]{40}` (using non-alphanumeric boundary checks rather than requiring lowercase `0x`) and extend `_NUM_RE` to recognize leading-dot decimals and comma-grouped numbers before token normalization.

---

### Wallet disconnect over an open WebSocket never updates `BridgeServer`, and `onopen` marks `"connected"` without an address

- Severity: medium
- Where: `web/src/bridge.ts:174-176, 449-457, 571-583`; `web/src/components/HeaderBar.tsx:139`; `src/access_layer/bridge/server.py:246-249, 431`
- What happens:
  1. `sock.onopen` (`bridge.ts:451-456`) dispatches `SET_BRIDGE_STATUS` with `status: "connected"` before calling `sendHello()`, which silently returns early at `:174-176` when `!acct.address`.
  2. When `watchAccount` detects `!next.address` while the WebSocket is open (`bridge.ts:571-580`), it dispatches `SET_BRIDGE_STATUS` (`status: "connected", message: "Wallet disconnected."`) and sends nothing to `BridgeServer`. `BridgeServer` continues to hold the previous `self.account`, `self.chain_id`, and `self._connected` set (`server.py:246-249, 431`).
  3. `HeaderBar.tsx:139` renders the `Reconnect bridge` button only when `tokenPresent && address && bridgeStatus === "disconnected"`.
- Spec says: `docs/bridge_protocol.md`: bridge status and account/chain state reflect an active wallet-backed session (`hello` establishes account and chain).
- Kind: spec mismatch
- Suggested fix: Only report bridge `"connected"` after a `hello` with a connected account is sent (or send an explicit disconnect/close when `!next.address` so `BridgeServer` clears `self.account`, `self.chain_id`, and `self._connected`).

---

### WebSocket disconnect between `prompt` receipt and `begin_run()` permanently leaks `BridgeServer._run_active`

- Severity: medium
- Where: `src/access_layer/bridge/server.py:244-252, 434, 454-466`
- What happens: When `_on_message` validates a `prompt`, it sets `self._run_active = True` (`:454`) and enqueues `BridgePrompt` on `self._prompt_queue` (`:458`) while `self._active_run_id` is still `None` until `AppSession.run_once()` calls `begin_run()`. If `_handler` exits in that window, `finally` (`:250`) only clears run state `if self._active_run_id is not None:`, leaving `self._run_active = True` and the orphaned prompt in `_prompt_queue`. Any subsequent connection receives `"busy"` (`:434`) or `AppSession` later dequeues and runs a prompt from the closed session.
- Spec says: `docs/specs/APP1_page_app.md` / `docs/bridge_protocol.md`: closing the bridge connection cancels/clears the active connection's state and prevents runs from outliving a disconnect before starting.
- Kind: bug
- Suggested fix: In `_handler`'s `finally` block, reset `self._run_active = False` whenever `self._active_run_id is None` as well, and drain any queued unstarted `BridgePrompt` belonging to the closed connection.

---

### `busy` `status` `error` sends the active `run` ID instead of `""`, and any `status` `error` clobbers active run UI while leaving `pending.request` open

- Severity: medium
- Where: `src/access_layer/bridge/server.py:434-439`; `web/src/bridge.ts:267-280`; `web/src/state.ts:293-329`; `docs/bridge_protocol.md:55`
- What happens: `server.py:438` rejects a concurrent `prompt` with `status` `error` (`code="busy"`) and `run=self._active_run_id or ""` instead of `""`. On the page side, `bridge.ts:271-277` and `state.ts:309-310, 325-328` reset `activeRunId = null`, `activeQuestionId = null`, `run.active = false`, `run.runId = null`, and `pending.question = null` on ANY `status` `error` frame (so even a pre-run error with `run: ""` wipes out an ongoing run and pending question), while leaving `pending.request` un-cleared (`state.ts:325-328`).
- Spec says: `docs/bridge_protocol.md:55`: `` `error` emits `{"module", "code", "message"}` (`run` is `""` if a prompt was rejected before a run started). ``
- Kind: spec mismatch
- Suggested fix: Emit `run=""` for pre-run `"busy"` rejections in `server.py:438`, and on `web/src`, only end the active run/question when `status.run` matches the active run ID (while clearing `pending.request` only when the error terminates that run).

---

### `prompts/one_model.txt` omits enforced `static_checks.py` constraints and over-restricts `spender` on three tools

- Severity: medium
- Where: `prompts/one_model.txt:138-142, 176-180, 216` vs `src/access_layer/dag/static_checks.py:39, 43-50, 94-97, 307-350, 470-478, 498-524`; `src/access_layer/tools/{revoke_allowance.py:31, allowance.py:45, get_permit2_allowance.py:47}`
- What happens:
  1. `prompts/one_model.txt` omits `DESCRIPTION_PLACEHOLDERS = {"name", "number", "url", "currency"}` plus `"user" in entry.origins` (`untrusted_in_description`) for `doc_search`/`websearch` descriptions, `"user" in entry.origins` (`untrusted_in_query`) for `websearch` source, and `ask_user` placeholder rules (`string_placeholder`).
  2. `D7` (`:216`) warns only about paths `"direct or through math or cond nodes"`, whereas `static_checks.py:470-478` forbids any `WALLET_READ_TOOLS` ancestor in `anc[n.id]` (`wallet_to_web`), including order-only or `send`/`ask_user` paths.
  3. `D2` (`:138-140`) restricts `spender` across all six spender tools to protocol-name literals (or `'me'` for `allowance`), whereas `static_checks.py:345` only checks protocol names when the argument kind is `string`, and `revoke_allowance.py:31`, `allowance.py:45`, and `get_permit2_allowance.py:47` accept `crypto_address` (with `allowance.py:45` also accepting `output:ens_resolve` / `output:check_registry`).
- Spec says: `docs/specs/FRONT2_option_c_planner.md`: `prompts/one_model.txt` rules (`D1`–`D7` and tool syntax) should match the enforced `static_checks.py` constraints and tool `ArgSpec`s.
- Kind: spec mismatch
- Suggested fix: Document the description/query/`ask_user` origin constraints, state `D7` in terms of any ancestor edge from a wallet-read node to a web node, and narrow the `D2` `spender` literal rule to match `approve`, `permit`, `approve_permit2`, and `sign_permit2_permit` vs `revoke_allowance`, `allowance`, and `get_permit2_allowance`.

---

### Composer validation diverges from `BridgeServer` limits and `explainRunError` omits FIX2 error codes

- Severity: medium
- Where: `web/src/components/ComposerPanel.tsx:94-106, 130-163, 168-176`; `web/src/state.ts:509-537, 723-777`; `src/access_layer/bridge/server.py:65, 334-335, 424-430`
- What happens:
  1. `ComposerPanel.tsx:95` checks `!pasted` instead of `!pasted.trim()`, so whitespace-only pastes are accepted in the UI and then rejected by `BridgeServer` (`server.py:334-335`, FIX2 #15) with `bad_prompt`.
  2. `ComposerPanel.tsx:168-176` does not enforce the `4000`-character prompt cap (`MAX_PROMPT_CHARS` added at `server.py:65, 424`, FIX2 #15) before submitting.
  3. `buildWirePrompt` (`state.ts:520-525`) leaves any typed or dragged literal `\uFFFC` character in `wireText` without a matching paste attachment, triggering `front.tagger` `paste_marker_mismatch`.
  4. `ComposerPanel.tsx:130-163` captures `totalAttachments` before `await file.arrayBuffer()`, letting concurrent paste/file drops temporarily exceed 5 attachment chips until `handleRunClick` rejects at `:173`.
  5. `explainRunError` (`state.ts:723-777`) omits entries for `bad_prompt`, `paste_marker_mismatch`, `request_too_long`, `empty_attachment`, `bad_attachment_encoding`, and `unsupported_attachment_type`.
- Spec says: `docs/specs/FIX2_round_findings.md` (#15) and `docs/specs/UI1_react_page.md`: composer validation aligns with bridge constraints and errors render clear explanations.
- Kind: bug
- Suggested fix: Reject whitespace-only pastes (`!pasted.trim()`), strip or escape literal `\uFFFC` outside paste markers, enforce `MAX_PROMPT_CHARS` (`4000`) and atomic attachment count checks before submitting, and add user-facing cases for the six error codes in `explainRunError`.

---

### `tests/pytest/test_app.py` masks a stale two-model fixture via retry and skips `doc_search` in leakage tests

- Severity: medium
- Where: `tests/pytest/test_app.py:764-823, 1299-1362`; `src/access_layer/front/planner.py:175`
- What happens: `test_session_with_real_front_interface` (`tests/pytest/test_app.py:764-823`) supplies the obsolete two-model `"action: plan"` format in `replies` (`:781-790`), causing Turn 1 to fail and the test to pass only because `_call_with_retry` grants one retry (`front/planner.py:175`). In addition, `test_attachment_text_never_in_status_logs_or_errors` (`tests/pytest/test_app.py:1299-1362`) executes a planner DAG with `check_registry` + `send` only and never runs `doc_search`, missing the `doc_search(..., "text", ...)` `status` exposure above.
- Spec says: `docs/specs/FRONT2_option_c_planner.md` & `docs/specs/APP2_attachments_app.md`: tests should exercise the single-model `one_model.txt` contract directly and verify that extracted attachment text never appears in `status`, logs, or errors.
- Kind: missing test
- Suggested fix: Update `test_session_with_real_front_interface` to use the single-model reply format directly without relying on retry recovery, and add a `doc_search(..., "text", ...)` case to `test_attachment_text_never_in_status_logs_or_errors`.

---

### Unknown `status.phase` coerces to `"running"` instead of being ignored

- Severity: low
- Where: `web/src/bridge.ts:187-189`
- What happens: Unrecognized `status.phase` strings coerce to `"running"` instead of being ignored/rejected, which can misclassify future or malformed `status` messages as active run progress in the timeline.
- Spec says: `docs/bridge_protocol.md`: `status.phase` is one of `"running"`, `"done"`, or `"error"`.
- Kind: bug
- Suggested fix: Ignore `status` frames whose `phase` is not one of `"running"`, `"done"`, or `"error"` (or log them in activity without transitioning run state).

---

### `insufficient_balance` and `insufficient_allowance` expose wallet balance and address details in `status`

- Severity: low
- Where: `src/access_layer/app/session.py:494, 520, 542`; `src/access_layer/dag/executor.py:168-174`; `src/access_layer/tools/transferfrom.py:76-80`
- What happens: `_scrub(..., self._secret_values)` in `session.py` only scrubs API keys, forwarding downstream `ModuleError.message` verbatim to browser `status` frames. `executor.py:168-174` includes the wallet's token balance (`balance {bal} {sym}`) in `insufficient_balance.message`, and `transferfrom.py:76-80` includes `from_addr` and `account` in `insufficient_allowance.message`. (These stay on the local browser bridge only and are not sent to models or logs.)
- Spec says: `"spec is silent"` on balances and addresses inside downstream `ModuleError.message` forwarded only to the local browser `status` stream (not sent to models or logs).
- Kind: hidden decision
- Suggested fix: Omit raw numeric balances and raw hex addresses from error message strings in `executor.py` and `transferfrom.py` (or redact them in `session.py` before emitting `status`).

---

### `front/planner.py` and `dag/preflight.py` disagree on exact vs prefix contact matching

- Severity: low
- Where: `src/access_layer/front/planner.py:353` vs `src/access_layer/dag/preflight.py:57`
- What happens: `planner.py:353` resolves `address_book` contact queries using exact lowercase equality (`==`), whereas `preflight.py:57` uses prefix matching (`low.startswith(q)`), so a unique prefix can pass one path and fail the other.
- Spec says: `docs/specs/FRONT2_option_c_planner.md`: `check_registry` behavior should remain consistent across planner queries and execution preflight.
- Kind: spec mismatch
- Suggested fix: Share one normalized lookup helper (or match `preflight.py`'s unique-prefix semantics) in `planner.py:353`.

---

### `app/session.py` wires web tools unconditionally and `docs/surfaced/FRONT2.md` retains a stale Example 6 note

- Severity: low
- Where: `src/access_layer/app/session.py:444-445`; `docs/surfaced/FRONT2.md:67-70` (compared with `tests/pytest/test_front.py:1137-1166`)
- What happens: `session.py:444-445` wires `_fetch_url` / `_search` unconditionally rather than gating as noted in `docs/specs/APP2_attachments_app.md:59-60` (already surfaced in `docs/surfaced/APP2.md:20-23`). Separately, `docs/surfaced/FRONT2.md:67-70` still claims `prompts/one_model.txt` Example 6 fails `check_dag`, even though `FIX2` #12 fixed Example 6 and all eight examples (`prompts/one_model.txt:234-304`) now pass `check_dag` (`tests/pytest/test_front.py:1137-1166`).
- Spec says: `docs/specs/APP2_attachments_app.md:59-60` and `docs/WORKLOG.md` require surfaced files to reflect current code state.
- Kind: spec mismatch
- Suggested fix: Confirm whether unconditional web tool wiring in `session.py` is intentional per `APP2.md:20-23`, and remove or update the obsolete Example 6 entry in `docs/surfaced/FRONT2.md:67-70`.

---

## Checked and found sound

- **HTML rendering & browser storage (`web/index.html`, `web/src/**`)**: All UI content renders through React text children with zero `dangerouslySetInnerHTML`, `innerHTML`, or raw HTML injection sinks; zero `localStorage` or `sessionStorage` persistence is used in `web/src`.
- **URL fragment token handling (`web/src/bridge.ts`)**: The bridge authentication token is read from the URL fragment and scrubbed from the URL bar, never persisted to browser storage.
- **Strict `auto_approved` wallet gate & overlapping request protection (`web/src/bridge.ts:317-320`)**: A signing/transaction `request` only skips manual `Approve` confirmation when `auto_approved === true` (strict boolean check); when `auto_approved` is not strictly `true`, it waits for explicit user `Approve` click before reaching the wallet. While `busy === true`, `bridge.ts` rejects any overlapping second `request` with `"page busy"`, preventing a second request from replacing the card on screen.
- **Paste wire format (`web/src/state.ts:509-537`)**: Composer paste chips stay out of the editable prompt text as pills and are serialized into `attachments` plus inline `\uFFFC` markers by `buildWirePrompt` when inserted via paste.
- **Planner/extractor separation & secret scrubbing (`src/access_layer/front/extractor.py:67-108`, `src/access_layer/app/session.py`)**: Direct calls to `front/extractor.py` fail closed on non-local endpoints unless `allow_remote_extractor=True`; `cloud_llm` is never passed to `make_extractor`; `Dict` values remain behind mask tags out of planner model turns; `session.py` scrubs discovered API-key `_secret_values` from logs and status payloads.
- **`prompts/one_model.txt` examples (`prompts/one_model.txt:234-304`, `tests/pytest/test_front.py:1137-1166`)**: All 8 DAG examples parse and pass `check_dag` after `FIX2` #12.
- **Bridge protocol core (`src/access_layer/bridge/server.py`)**: WebSocket option validation on `question`, `Request`/`Question` wire serialization, and the core `hello`/`prompt`/`stop`/`question`/`answer`/`request`/`result`/`status` schemas match `docs/bridge_protocol.md` aside from the edge cases listed above.
- **Runner checks (`src/access_layer/runner/run.py:203-219`)**: Loopback RPC binding, fail-closed checks, `extract` defaulting to `None` (`APP2` §6), and `check_dag(..., attachments=set(ctx.attachments))` via `run_dag(..., check=True)` are sound (`load_attachments_file` accepts arbitrary non-empty string keys at load time, which `check_dag` / `doc_search` subsequently reject if invalid).

## Not reviewed

- `web/src/styles.css` lines `61-1040` (CSS layout/styling beyond lines `1-60`).
- `bench/` prompts and benchmarking scripts.
- Live runtime execution: `pytest`, `vite build`, live Anvil/MetaMask wallet signing, local model inference, Gemini cloud model calls, and DuckDuckGo web searches (shell commands were disabled for this review; see `docs/WORKLOG.md:212`, `docs/surfaced/APP2.md:58-60`, `docs/surfaced/UI1.md:59-64`, `docs/surfaced/FIX2.md:40-43`).
