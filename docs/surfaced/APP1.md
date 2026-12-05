# Surfaced Design Questions & Observations: APP1 (`bridge`, `web/`, `app`)

## 1. Page Deny (`status="rejected"`) cancels the run as `tx_failed` (`status="failed"`), not `status="denied"`
- Where: `src/access_layer/dag/executor.py:_run_signing_step` (lines 226-233) & `run_dag` (lines 455-460) vs `docs/specs/APP1_page_app.md` ("App loop" item 3)
- Question: When the user clicks Deny on the page (or rejects in the extension wallet), `submit()` returns `{"status": "rejected", ...}`. `dag/executor.py` treats any `status != "success"` from `submit()` as `ModuleError("dag.executor", "tx_failed", ...)` and sets `RunReport.status[nid] = "failed"` (rather than `"denied"`), though it DOES cancel the whole run so no later signing node is submitted. Should `dag/executor.py` map `receipt.get("status") == "rejected"` to `_StepDenied` / `status="denied"`?
- What I did for now: Kept `dag/executor.py` untouched (as required by APP1), kept `approve` returning `True` without terminal prompts, verified in `tests/pytest/test_app.py::test_deny_cancels_whole_run` that a `rejected` result cancels the whole run and never submits a second signing node, and added `@pytest.mark.xfail(..., strict=True)` test `tests/pytest/test_app.py::test_deny_marks_status_denied` asserting `status == "denied"`.
- Options: (a) Update `dag/executor.py` so `receipt.get("status") == "rejected"` raises `_StepDenied` (recording `status="denied"` and `cancel_reason="denied"`); (b) Keep `"failed"` / `"tx_failed"` for all non-`"success"` bridge results.
- Risk if left as is: User-initiated Deny in the browser UI is reported as `"failed"` (`dag.executor.tx_failed`) instead of `"denied"` in `RunReport`, node statuses, and the `status` `error` banner.

## 2. `auto_approved` requests on `web/` still require an explicit Approve/Deny click
- Where: `web/src/main.ts:showRequest` & `handleRequest` vs `docs/specs/APP1_page_app.md` ("Page" -> "Signing requests")
- Question: The APP1 spec states that when `display.summary.auto_approved` is true, the page should show the `"Auto-approved by session policy"` badge and hand the request to the wallet without a click, *unless* the page today already behaves differently (in which case keep the code's behaviour and surface the difference). Today's `web/src/main.ts` (and `docs/bridge_protocol.md` / `docs/modules/bridge.md`) renders the `"Auto-approved by session policy"` badge and still waits for an explicit Approve/Deny click in `showRequest`.
- What I did for now: Kept the existing `showRequest` Approve/Deny click behaviour for `auto_approved === true` requests and preserved the `"Auto-approved by session policy"` badge.
- Options: (a) Keep explicit Approve/Deny click on the page as a second confirmation before the wallet popup; (b) Skip `showRequest` when `display.summary.auto_approved === true` and invoke `sendTransaction` / `signTypedData` directly while displaying the badge.
- Risk if left as is: Auto-approved sends still require the user to click Approve on the page before the extension wallet prompt appears.

## 3. `run_dag` has no per-node completion callback for live non-signing node updates
- Where: `src/access_layer/dag/executor.py:run_dag` vs `docs/specs/APP1_page_app.md` ("App loop" item 6) and `docs/surfaced/RUN1.md` #2
- Question: `run_dag` returns `RunReport` only when the entire DAG finishes or cancels. Non-signing nodes (`get_bal`, `math`, `cond`, `websearch`, etc.) and `verify_mined` verification outcomes are not observable live while `run_dag` is executing.
- What I did for now: Left `dag/executor.py` untouched; emitted live `status` `running` updates inside `AppSession`'s `submit` wrapper (`"submitted"` or error status immediately when `bridge.submit` returns) and emitted all final per-node `running` statuses from `RunReport` right after `run_dag` returns, before `done` / `error`.
- Options: (a) Keep post-`run_dag` emission for non-signing nodes and `verify_mined`; (b) Add an optional `on_node_finish` callback parameter to `run_dag`.
- Risk if left as is: During slow non-signing nodes (such as `websearch`) or RPC receipt polling, the page's node status list lags behind until the next signing step or until `run_dag` finishes.

## 4. Exact JSON shape of `status.detail` and `status.run` for pre-run errors
- Where: `docs/bridge_protocol.md`, `src/access_layer/bridge/server.py`, `src/access_layer/app/session.py`, `web/src/main.ts`
- Question: The spec defines `status` as `{"type":"status","run":"<run id>","phase":"tagging|planning|checking|running|done|error","detail":{...}}` (an object), while also describing `detail` for `planning` done as "the DAG as a list of `{id, type, call, parents}`" and for `done` as "final table", and does not specify `run` when rejecting a `prompt` before a run begins (`not_connected` / `busy`).
- What I did for now: Kept `detail` strictly as a JSON object: `{"nodes": [...]}` for `planning` done, `{"run_id": ..., "rows": [{"id", "tool", "status", "auto_approved", "output"|"error"}, ...]}` for `done`, `{"module", "code", "message"}` for `error`, and `run: ""` (or active `run_id` for `busy`) when rejecting a `prompt`.
- Options: (a) Keep object-wrapped `{"nodes": [...]}` and `{"rows": [...]}`; (b) Allow `detail` to be a bare JSON array for `planning` done.
- Risk if left as is: Any external consumer reading `status` messages must read `detail.nodes` and `detail.rows`.

## 5. `BridgeServer.question` timeout exception vs `BridgeSession.ask_question` returning `None`
- Where: `src/access_layer/bridge/server.py:BridgeServer.question` and `src/access_layer/bridge/adapter.py:BridgeSession.ask_question`
- Question: The spec says "A question times out like a request does (same timeout, `cancel` sent, treated as no answer)." `BridgeServer.request()` raises `ModuleError("bridge", "timeout")` while `BridgeSubmitter.submit()` converts `timeout` to an error dict. Should `BridgeServer.question()` raise `ModuleError("bridge", "timeout")` or return `None` directly?
- What I did for now: Made `BridgeServer.question()` send `cancel` and raise `ModuleError("bridge", "timeout")` (mirroring `BridgeServer.request()`), and made `BridgeSession.ask_question()` catch `timeout` and return `None` (treated as no answer by `front.plan`, `dag.preflight`, and `ask_user`).
- Options: (a) Keep current two-layer contract (`BridgeServer` raises `timeout`, `BridgeSession` returns `None`); (b) Make `BridgeServer.question()` return `Optional[str]` (`None` on timeout).
- Risk if left as is: Direct async callers of `BridgeServer.question()` must handle `ModuleError("bridge", "timeout")` if they want `None`.

## 6. Cooperative cancellation for `stop` / `wallet_changed` during synchronous `llm(...)` calls and case-insensitive `hello.address` comparison
- Where: `src/access_layer/bridge/server.py:_on_message` and `src/access_layer/app/session.py:_execute_prompt`
- Question: (a) `front.plan` invokes `llm(...)` synchronously (`urllib.request.urlopen` up to 60s), which cannot be forcibly aborted mid-socket-read from another thread in Python. (b) Should `hello.address` mid-run comparison be case-insensitive (EIP-55 checksum vs lowercase) or exact?
- What I did for now: (a) `BridgeServer` immediately cancels any active `question` or `request` (sending `cancel` on the wire) and records the cancel reason (`stopped` / `wallet_changed`), while `AppSession` checks `cancel_reason` before/after each phase and inside every `choose`/`ask_user`/`submit` callback, keeping the run marked busy until the synchronous worker unwinds so runs never overlap. (b) Compared `addr.lower() != self._run_account.lower()` so checksum-casing differences on the same address do not spuriously cancel a run.
- Options: (a) Current cooperative cancellation + case-insensitive address check; (b) Emit `status error` immediately on `stop` before `llm` returns (risking concurrent background threads if a new prompt arrives immediately); (c) Exact case-sensitive `addr != self._run_account`.
- Risk if left as is: Clicking Stop while an LLM HTTP call is in flight waits for that HTTP call to return before the page returns to idle.

## 7. Relative paths, unknown fields, and API-key checks in `load_settings` (`app_settings.json`)
- Where: `src/access_layer/app/session.py:load_settings`
- Question: The spec does not state whether relative `address_book` / `policy` paths in `app_settings.json` resolve relative to the settings file or CWD, whether unknown fields in `app_settings.json` should be rejected, or whether `api_key_env` may be omitted on loopback LLM URLs.
- What I did for now: Resolved relative paths against the settings file's parent directory (falling back to CWD only if the relative path exists from CWD and not from the settings directory); rejected unknown fields (`bad_settings`); recursively rejected forbidden secret keys (`api_key`, `apikey`, `key`, `secret`, `token`, `password`, etc.) and non-identifier `api_key_env` values (`key_in_settings_file`); and required a populated env var whenever `llm.base_url` host is not in `{"127.0.0.1", "localhost", "::1"}` (`missing_api_key`).
- Options: Resolve strictly from CWD; allow unknown keys in `app_settings.json`; allow empty `api_key` on remote URLs.
- Risk if left as is: Settings files containing extra metadata keys (e.g. `"comment"`) are rejected with `bad_settings`.

## 8. `preflight` `choose` option formatting and session-scoped `AutoApprover`
- Where: `src/access_layer/app/session.py:_preflight_choose` & `AppSession.__init__`
- Question: (a) `dag.preflight` calls `choose(name, candidates)` with `(label, addr)` pairs (or `[]` on 0 prefix matches) and expects a matching `label` or `0x` address back. (b) Should `AutoApprover` persist across prompts in an `AppSession` or reset per run?
- What I did for now: (a) Displayed `f"{label} ({addr})"` option buttons on the page (using `candidates`, or all `address_book` entries when `candidates` is empty) and mapped the chosen button back to `label` for `preflight` (returning `None` if `address_book` is empty). (b) Created one `AutoApprover(policy)` per `AppSession` and passed it via `ToolContext.config["auto_approver"]` so session auto-approve limits track cumulative session spend across prompts.
- Options: Show only `label` without address, or fail immediately (`None`) when `candidates` is empty; create a fresh `AutoApprover` per run.
- Risk if left as is: A large `address_book` renders all entries as buttons if a contact has 0 prefix matches.

## 9. Page UI layout and `Stop` button before `run_id` arrives
- Where: `web/index.html` and `web/src/main.ts`
- Question: The spec leaves layout details of the prompt box, Run/Stop buttons, run panel, and question card open, including what happens if Stop is clicked before the first `status` message delivers `run_id`.
- What I did for now: Added a Request panel (`textarea#prompt-input`, `button#run-btn`, `button#stop-btn`), a view-only Run panel (`#run-phase`, `#run-id`, `#run-error`, `ul#run-dag`, `ul#run-nodes`, `table#run-table`), and a Question card (`#question`, `#question-text`, `#question-options`) above the existing Signing Request card and Log area. Kept `#stop-btn` disabled until `activeRunId` arrives from the first `status` message.
- Options: Buffer a premature Stop click and emit `stop` once `activeRunId` arrives; adjust styling/layout.
- Risk if left as is: Stop cannot be clicked during the brief gap between clicking Run and receiving the initial `tagging` status message.

## 10. Checks and live integrations not executed in this session
- Where: `tests/pytest/test_bridge.py`, `tests/pytest/test_app.py`, `web/src/main.ts`, `src/access_layer/app/__main__.py`
- Question: Per `COMMON.md` rules 6 and 8, no shell commands (`pytest`, `tsc --noEmit`, `vite build`), real Anvil node, browser extension wallet, or live LLM API calls were run. `src/access_layer/front/` (`__init__.py`, `tagger.py`, `llm.py`, `planner.py`) is now present and its interface was verified by inspection against `app/session.py` and `app/__main__.py`, plus a fake-LLM integration test in `tests/pytest/test_app.py::test_session_with_real_front_interface`.
- What I did for now: Verified all protocol, bridge, session, settings, cancellation, secret-redaction, and `front` interface wiring in `tests/pytest/test_bridge.py` and `tests/pytest/test_app.py` using `FakeRpc`, fake `LlmCall`, fake callables, and loopback fake WebSocket pages, plus static DOM/CSP checks on `web/`.
- Options: Orchestrator runs `.venv/Scripts/python.exe -m pytest -q tests/pytest/test_bridge.py tests/pytest/test_app.py`, runs `npm --prefix web run build`, and tests `python -m access_layer.app --settings examples/app_settings.json` end-to-end against Anvil + `npm run dev` + browser wallet.
- Risk if left as is: TypeScript compilation errors or live browser/wallet/LLM UI issues remain unverified until the orchestrator runs the suite and manual browser flow.

## 11. Loopback host check asymmetry between `app/session.py` and `front/llm.py`
- Where: `src/access_layer/app/session.py:_is_loopback_url` vs `src/access_layer/front/llm.py:_is_loopback`
- Question: `app/session.py` treats only `{"127.0.0.1", "localhost", "::1"}` as loopback when deciding whether `api_key_env` may be unset, whereas `front/llm.py` accepts any `ipaddress.ip_address(...).is_loopback` (e.g. `127.0.0.2`) and `*.localhost` over `http://`. Should `app/session.py` match `front/llm.py`?
- What I did for now: Kept the stricter `{"127.0.0.1", "localhost", "::1"}` allowlist in `app/session.py` (conservative: requires `api_key` for anything else).
- Options: (a) Keep `app/session.py` stricter; (b) Align `_is_loopback_url` in `app/session.py` with `ipaddress.is_loopback` and `*.localhost`.
- Risk if left as is: A local LLM server bound to e.g. `127.0.0.2` or `sub.localhost` without an API key env var will be rejected by `load_settings` with `missing_api_key` even though `front.make_llm` allows it.

## FIX2

### 1. `RunReport.outputs` and `RunReport.auto_approved` when `submit` returns `status="rejected"`
- Where: `src/access_layer/dag/executor.py:_run_signing_step`
- Question: When `submit` returns `{"status": "rejected", ...}`, should `rep.outputs[step_id]` record that receipt dict (like `tx_failed`) or stay absent (like `approve` returning `False`), and should `step_id` remain in `rep.auto_approved` if policy auto-approved it before the user rejected in the wallet?
- What I did for now: Recorded `rep.outputs[step_id] = receipt` before raising `_StepDenied(step_id)`, left `step_id` in `rep.auto_approved` (reflecting `AutoApprover.eligible` before `submit`), and skipped `CapLedger.commit` and `AutoApprover.commit` identically to an `approve` denial.
- Options: (a) Keep `rep.outputs[step_id] = receipt` and `rep.auto_approved` as-is; (b) Omit `rep.outputs[step_id]` or pop `step_id` from `rep.auto_approved` on wallet rejection.
- Risk if left as is: Minimal; callers inspecting `RunReport.outputs` see the rejected bridge dict and `RunReport.auto_approved` indicates the in-app click was skipped even though the wallet rejected.

### 2. Static `Approval required` heading in `web/index.html` during auto-approved wallet prompts
- Where: `web/index.html` (`#request > h2`) vs `web/src/main.ts:renderRequest`
- Question: When `msg.display.summary.auto_approved === true`, `#approve` and `#deny` are hidden and the `"Auto-approved by session policy"` badge is shown while `#request` stays visible during the wallet prompt, but `web/index.html` (outside owned files for FIX2) still has static `<h2>Approval required</h2>`.
- What I did for now: Left `web/index.html` untouched per file ownership; hid `#approve` and `#deny` in `web/src/main.ts` when `autoApproved` is `true` and restored them when `false`.
- Options: (a) Keep static heading as-is (wallet confirmation is still required); (b) Update the heading text dynamically or in `web/index.html`.
- Risk if left as is: Cosmetic only — users see "Approval required" above the "Auto-approved by session policy" badge while the wallet confirmation popup is open.

### 3. Tests and TypeScript build not executed in this session
- Where: `tests/pytest/test_dag.py`, `tests/pytest/test_app.py`, `tests/pytest/test_bridge.py`, `web/src/main.ts`
- Question: Per `COMMON.md` rule 8 (no shell commands), `pytest` and `tsc` / `vite build` were not run in this session.
- What I did for now: Verified logic, types, and existing tests by reading the edited files and `app/session.py` / `policy/`.
- Options: Orchestrator runs `.venv/Scripts/python.exe -m pytest -q tests/pytest/test_dag.py tests/pytest/test_app.py tests/pytest/test_bridge.py` and `npm --prefix web run build` (plus manual browser wallet verification for auto-approved vs manual requests).
- Risk if left as is: Unexecuted test/build checks remain unverified until the orchestrator runs them.
