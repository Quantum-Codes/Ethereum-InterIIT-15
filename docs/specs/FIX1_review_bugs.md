# FIX1: clear bugs from the 13 Nov review

Read `docs/specs/COMMON.md` first (all its rules apply, including rule 7: do not decide design questions,
surface them). Then read the review file(s) for your package in `docs/review/` for the full description of
each finding below. Fix ONLY the findings assigned to you. Do not fix anything listed in
`docs/DECISIONS_NEEDED.md` sections A to D or F2: those wait for the team.

Every fix gets a test that fails before the fix and passes after. Where the review says an existing test
"passes for the wrong reason" or "asserts the implementation" in a file you own, correct that test.
Append new questions to your package's `docs/surfaced/WP<n>.md` under a heading `## FIX1: ...`.
Do not run shell commands.

## Shared contract for F1 (two agents implement the two halves; both must follow this exactly)
The approval summary must reach the screen the user approves on.
- Executor side: before calling `submit`, build a copy of the `SignRequest` whose `display` dict has one
  extra key, `"summary"`, holding exactly the dict returned by `policy.summaries.summarize`:
  `{"title": str, "lines": list[str], "sources": dict[str, str], "authorises": str}`, plus
  `"auto_approved": bool`. All other `display` keys stay. The SAME copy is what is passed to the `approve`
  callback, to `submit`, and to `verify_mined`.
- Page side: if `msg.display.summary` exists, render `title` as the heading, every entry of `lines` as its
  own line, `authorises` as a separate sentence, and the per-argument `sources`. Any line containing
  `[UNTRUSTED]` is visually marked (a warning style). Then the remaining display fields and the raw request
  as today. `textContent` only, never `innerHTML`. If `summary` is missing, show a visible warning
  "No summary supplied" above the raw request.

## Agent WEB owns: `src/access_layer/webfetch/*`, `tests/pytest/test_websearch.py`
- F2  Hidden text reaches the extractor: a self-closing hidden element (`<div style='display:none'/>X`) and
      a mis-nested close tag (`<span style='display:none'><div></span>X`) end the hidden region earlier than
      a browser would. Make hiding last as long as a browser keeps the element open; when unsure, keep
      hiding (fail closed: dropping visible text is acceptable, exposing hidden text is not).
- F9  Inline CSS read differently from browsers: `!important`, CSS escapes (`n\one`), and a second `style`
      attribute. Normalise before matching.
- F6  Amount check: an extracted amount must match a whole number token on the page. It must not match
      inside a larger number or word: not after or before a digit, `.`, `,`, `-`, or a letter
      ("500" vs "1,500", "20" vs "ERC-20", "000.50" vs "1,000.50").
- F10 The timeout must bound the whole fetch (connect + all reads), not each socket read.
- Update the module docstring of `visible_text.py` to list what it still does not catch.

## Agent BRIDGE owns: `src/access_layer/bridge/*`, `web/src/main.ts`, `web/index.html`,
##                    `tests/pytest/test_bridge.py`, `docs/bridge_protocol.md`
- F1 (page half) as specified above.
- F4  Timeout handling. Add a protocol message server -> page `{"v":1,"type":"cancel","id":...}` sent when a
      request times out or the run is forgotten; the page closes the prompt, clears `busy`, and answers
      nothing further for that id. If the page already handed the request to the wallet, it cannot be
      recalled: the page must still send the final `result` when it arrives, and the server must KEEP that
      late result (store it under its run and node) instead of dropping it, so that a retry of the same
      request returns it rather than sending a second transaction. A timed-out request whose final result is
      not yet known returns status `"error"`, error `"timeout"`, and is not cached as final.
- F8  Do not cache results with status `error` (they may be transient). `success`, `reverted` and
      `rejected` are final and are cached.
- F5  `web/index.html` Content-Security-Policy: allow WebSocket connections to `ws://127.0.0.1:*` and RPC
      connections to `http://127.0.0.1:*` and `http://localhost:*` only. Do not add remote hosts: the page
      talks to the wallet for anything remote. If receipt polling for a non-local chain needs a remote RPC
      from the page, do not add it; surface it.
- F11 `hello` must carry a valid `0x` + 40 hex address and an integer `chainId`; otherwise it is dropped and
      the page is not considered connected.
- F12 `forget_run` and every other access to stored results from `BridgeSubmitter`'s thread must go through
      the event loop (thread-safe).
- Also from `docs/surfaced/WP1.md` #3: when the wallet's account or chain changes, the page sends a new
  `hello`; the server updates its values.
- Keep `docs/bridge_protocol.md` exactly in line with the code.

## Agent POLICY owns: `src/access_layer/policy/*`, `src/access_layer/tools/*` (except `websearch.py`),
##                    `src/access_layer/core/tokens.py`, `tests/pytest/test_policy.py`, `tests/pytest/test_sign_tools.py`,
##                    `tests/pytest/test_read_tools.py`
- F3  `policy/allowance.py`: a `needs_allowance` entry for a non-native token with a missing or malformed
      `token_address`, `spender` or `amount` raises `ModuleError("policy.allowance", "bad_allowance_meta")`.
      Only a native token returns `None` without reading the chain.
- F14 `spend_of` and `summarize` must take token, amount and recipient from the resolved arguments and
      verify that the `SignRequest` agrees (decoded `to`/`data` for a transaction, `message` for typed
      data). A mismatch raises `request_mismatch` (fail closed).
- F7  Human amounts are never shown in scientific notation. One formatting helper, used by every summary,
      display dict and `SignRequest.summary`: plain decimal, no exponent, no trailing zeros beyond what the
      value has.
- F16 `core/tokens.py`: no code path rounds. More decimals than the token has is always `too_many_decimals`.

## Agent DAG owns: `src/access_layer/dag/executor.py`, `dag/preflight.py`, `tests/pytest/test_dag.py`,
##                 `tests/pytest/test_integration.py`
- F1 (executor half) as specified above.
- F13 The disabled-tools check must not be skippable: `run_dag(check=False)` and a direct call to
      `preflight` still enforce `ctx.policy.enabled_tools` for every node they execute.
- From `docs/review/dag.md` #10: with `submit=None`, a signing node fails with its own code
  `no_submit_configured` (not `tx_failed`), before the approval callback is called.
