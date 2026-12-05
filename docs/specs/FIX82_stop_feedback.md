# FIX82 — Stop during "Submitting request…" gives feedback at once (2 Dec 2026) · agy Neon medium

Read `FIX71_78_COMMON.md` first (same rules; worktree `code_fix82`, branch `fix82-stop-feedback`; use `82` wherever it
says `7N`). Investigation: `D:\Code\0 InterIIT Ethereum\redteam_scratch\findings\STOP_DELAY.md`.

Problem: Stop pressed while the page shows "Submitting request…" takes 10–20 s to show a status. The first cancel check in
`AppSession` runs only after `check_rpc_chain_id(rpc)` (`src/access_layer/app/session.py` ~L6159), whose `eth_chainId` can
block up to 2 × 10 s over Tor (`core/rpc.py:221` timeout 10 s; `net/transport.py:915` two attempts). Meanwhile
`web/src/components/RunTimeline.tsx` ignores `run.stopRequested`, so the timeline keeps saying "Submitting request…" (only
the Stop button reads "Stopping...").

Your files: `web/src/components/RunTimeline.tsx`, `web/src/App.tsx` (only to pass `stopRequested` down, if needed), and in
`src/access_layer/app/session.py` ONLY the lines right after `check_rpc_chain_id(rpc)` in the run start-up.

1. Page: when `state.run.stopRequested` is true and the run has not ended, the timeline's stage pill shows "Stopping…"
   immediately (reuse the existing "Stopping..." wording/style of the Stop button; no new colours). It clears when the
   terminal status arrives (the existing stopped line then shows).
2. Python: add `self._check_cancelled(run_id)` immediately after `check_rpc_chain_id(rpc)` returns (before attachment
   extraction, ENS resolution and anything else that touches the network), so a stopped run ends as soon as that call
   returns. Do not change timeouts or Tor retry logic.
3. Tests in `tests/pytest/test_fix82_stop_feedback.py`: a Python test that a run whose stop arrives while `check_rpc_chain_id` is
   running (fake RPC that sets the cancel reason during `eth_chainId`) ends `stopped` without calling ENS, the planner or
   any later network call; a source-contract test that `RunTimeline.tsx` reads `stopRequested` and renders "Stopping".

Run pytest, `npm --prefix web run build`, and the suite (expect 118 pass, 11 known_failure, 0 fail). Commit once, write
`docs/surfaced/FIX82.md`.
