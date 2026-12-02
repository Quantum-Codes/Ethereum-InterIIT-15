# INVESTIGATE — why Stop during "Submitting request…" takes 10–20 s to show its status (read-only, 2 Dec 2026)

Hand test (main @ ab9f7a9, Sepolia, cloud planner over Tor): pressing Stop while the page shows "Submitting request…" made
the stopped status appear only 10–20 s later. Lock in the same window now shows the status (FIX81), and nothing unsafe
happens; the question is only WHY the status is slow.

Find the cause by reading code (no repo edits, no git writes, no network). Trace:
1. Page: `web/src/bridge.ts` `sendStop()` (the `awaitingRunStart && currentPromptId` branch, `stopWhenRunStarts`), and how
   the page then shows the stopped status (`handleStatus`, `STOP_REQUESTED` in `web/src/state.ts`).
2. Bridge: `src/access_layer/bridge/server.py` handling of `type: "stop"` whose id is a PROMPT id (not a run id): is it
   recorded and applied only when `begin_run()` happens? `_cancel_active_run`, `_last_dequeued_prompt_id`, `next_prompt()`.
3. Session: `src/access_layer/app/session.py` `run_once` — what runs between taking the prompt and `begin_run` / the first
   cancel check: tagging, screening, the planner call (`front/planner.py`, `front/llm.py`), the cloud-planner ask, Helios
   start, Tor circuit set-up. Is a blocking model call (or a network call) uninterruptible, so the stop is only seen after it
   returns? Note any timeouts (llm `timeout_seconds`, Tor retries).
Answer with: the exact chain of calls and the line where the stop is finally acted on; which step accounts for the 10–20 s
(with evidence: timeouts, retry counts, or a local timing run with a fake slow model on 127.0.0.1 if cheap); whether the
planner request still reaches the model host after Stop (privacy: does a stopped prompt still leave the computer?); and the
smallest fix (e.g. check the stop flag before sending to the model, run the model call in a cancellable task, or show
"Stopping…" at once on the page). Write `D:\Code\0 InterIIT Ethereum\redteam_scratch\findings\STOP_DELAY.md`, under 600 words.
