# FIX67: in Local planner mode, ask before using the cloud model when the local model fails

Requested by the user on 2 Dec 2026 (freeze is end of today). It reverses one choice from the
teammate commit `2bd1b64` (Planner mode Local/Cloud), which turned the fallback off.

## Today
- `src/access_layer/app/session.py` (~line 6438) calls the planner with `fallback_to_cloud=False` and
  passes `confirm_cloud` only when `self.cloud_planner_ask` is true. So in Local mode `plan_failed` (two
  invalid replies in one turn), `too_many_turns` (more than 6 planner turns) and `local_unreachable`
  (llama.cpp not answering: `front.llm` / `request_failed`) all end the run with an error, and nothing
  goes to the cloud.
- `src/access_layer/front/planner.py` `plan()` already supports the fallback: with
  `fallback_to_cloud=True` it escalates once on those three, and never on a model-returned
  `action: error` (`planner_error`: ambiguous_prompt, unknown_contact, unsupported_action,
  forbidden_flow, needs_explicit_steps).
- `_confirm_cloud` in `session.py` (~line 6326) already has wording for `local_unreachable` and the
  other failure (`local_failed`), and asks Approve / Deny.

## Build
1. Local mode with a cloud model configured: after `plan_failed`, `too_many_turns` or
   `local_unreachable`, ALWAYS ask "Use the cloud model for this request?" with the existing wording,
   even when `cloud_planner_ask` is false (that setting only covers the reason `"complex"`).
   - Pass `fallback_to_cloud=True` in Local mode (Cloud mode is unchanged: threshold 0, no question).
   - Always pass `confirm_cloud=_confirm_cloud` in Local mode.
   - Inside `_confirm_cloud`, return True without asking only when `reason == "complex"` and
     `self.cloud_planner_ask` is false (today's behaviour for the complex case: today `confirm_cloud`
     is None then, which `plan()` treats as approved; keep exactly that result).
2. Approve: the cloud model plans the request (the existing escalation path).
3. Deny: the run ends with `cloud_declined`; change its message in `planner.py` to
   "The request was not sent to the cloud model. Try a simpler request, or rephrase it." Check the page's
   explanation of `cloud_declined` (`web/src/state.ts` `explainRunError`) still fits; adjust its text only
   if it contradicts.
4. No cloud model configured: unchanged (today's error).
5. A model-returned error never falls back (already true in `plan()`; prove it with a test).
6. Cloud mode: unchanged.
7. Update the `plan()` docstring and the comment at the call site so they no longer say Local mode never
   switches to the cloud.

## "What left this computer" (egress record, run record, page panel)
The fallback sends data off the machine, so it must be shown:
- After Approve, the egress record (`recorder.record_model` via `_on_planner_llm_call` under
  `observe_llm_calls`) must hold the cloud planning call: purpose "planning", the cloud host, the masked
  request as sent, and the route used (own IP or Tor), the same way a Cloud-mode planning call is recorded.
  Check that the cloud attempt is recorded with `slot == "cloud"` even though the run started local.
- The local attempts stay recorded as local (as today).
- After Deny: no cloud record.
- If the cloud call itself fails after Approve, it must still appear as attempted. Check where
  `notify_llm_call` fires (`front/planner.py` ~line 248, `front/llm.py` ~line 343): if it fires only after
  a successful reply, make it fire before the request is sent (or also on failure) so a failed call is
  listed. Do not record anything for a call that was never attempted.
- The page shows which model planned the run ("Cloud model" when `PlanResult.used == "cloud"`). Find how
  the planning status / done detail tells the page the model used, and make sure an escalated run says
  cloud. Change web code only if it does not already follow `used`.

## Tests (`tests/pytest/test_fix67_local_fallback.py`), with stub local/cloud LLMs and a recording bridge
(copy the setup style of existing session tests that drive `AppSession.run_once`, e.g. the cloud-mode or
`cloud_planner_ask` tests; search the tests folder for `cloud_planner_ask` and `planner_mode`):
- local model returns invalid replies twice -> question asked -> Approve -> the cloud plans; egress has a
  cloud model record with purpose "planning" and the masked request; the local attempts are local records;
- same with Deny -> no cloud record; the error is `cloud_declined` with the new "or rephrase it" text;
- local unreachable (`front.llm` `request_failed`) -> asks with the "not running" wording;
- too many turns -> asks;
- `cloud_planner_ask = false` -> a failure still asks; a complex request (score >= threshold) still does
  NOT ask (today's behaviour);
- no cloud model configured -> today's error, no question;
- the local model returns `action: error` ambiguous_prompt / unknown_contact / unsupported_action -> no
  question, no cloud call;
- Cloud mode unchanged (no question, cloud plans);
- cloud call fails after Approve -> the attempt is still in the egress record.
Update any existing test that pinned `fallback_to_cloud=False` or the old declined text.

## Rules
- Work in `D:\Code\0 InterIIT Ethereum\code`. Edit only `src/access_layer/app/session.py`,
  `src/access_layer/front/planner.py`, `src/access_layer/front/llm.py` (only if needed for the egress
  point above), the egress recorder module if needed, `web/src/state.ts` / the web file that shows the
  planner label (only if needed), `README.md` (only lines that say Local mode never uses the cloud after a
  failure), and tests. Do NOT edit `docs/report_evidence/` (another session owns uncommitted edits there):
  instead list in your report every line in `docs/report_evidence/` that says Local mode never contacts the
  cloud after a failure.
- You may run only `.venv/Scripts/python.exe -m pytest -q --tb=short` and `npm --prefix web run build`.
  No git, no installs, no deletes, no network, no starting the app.
- Never write an API key, private key or seed phrase anywhere.
- Done = whole test suite passes except known Windows-only failures
  (`test_local_timeout_and_helios_check.py::test_helios_check_binary_that_cannot_run`,
  `::test_helios_check_working_binary`, `test_oa_tickets.py::test_redeem_end_to_end_writes_oa_sdk_ticket_file`,
  `::test_crash_after_server_signs_resumes_without_reusing_the_code`) and the page builds.
- Write `docs/surfaced/FIX67.md`: what changed and why, what you found about egress on this path (before
  and after), the report_evidence lines to update, test results, anything not done.
