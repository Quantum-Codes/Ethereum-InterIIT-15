# Decisions needed from the team

Collected from surfaced files and earlier review rounds. Rows retain the original question for traceability;
their “Now” column records current behavior, and rows marked **Settled** have an outcome documented in the work log.
Items marked **(spec fault)** came from a gap or contradiction in the original spec.

## A. Decide first: these change behaviour a user or judge would notice

| # | Question | Now | Options |
|---|---|---|---|
| 1 | **Auto-approval never triggers for a named contact. (spec fault)** The rule says the recipient's origins must be exactly `address_book`. A contact looked up from a name the user typed has origins `user` + `address_book`, so it is never eligible. | Every send still asks for the click. Safe, but the feature does nothing. | (a) Eligible if origins are a subset of `user`, `address_book` and include `address_book`. (b) Leave auto-approval off for this version. |
| 2 | **A swap counts twice against the cap. (spec fault)** The inserted approval and the swap each count the full amount. | A 100 USDC swap uses 200 of the cap. | (a) The inserted approval does not count; the swap does. (b) Both count. (c) Only approvals count. |
| 3 | **The inserted approval is mined before the swap's own cap and balance checks. (spec fault)** | An approval can be confirmed on-chain and then the swap is cancelled for being over the cap. A live allowance is left behind. | (a) Run the swap's cap and balance checks first, then the approval, then the swap. (b) Keep the order. |
| 4 | **Is "per request" a cumulative cap or a per-transaction cap?** | Cumulative over the whole run: two sends of 60 hit a cap of 100. There is no per-transaction cap. | (a) Keep cumulative only. (b) Add a separate per-transaction cap. |
| 5 | **`swap_and_send`: which token and which recipient does the cap charge?** | The sold token, charged to the final recipient. The recipient actually receives the bought token. | (a) Sold token against the request cap only; no recipient charge. (b) Keep. (c) Charge the minimum bought amount of the bought token to the recipient. |
| 6 | **Mixed origins.** A value seen in the user's text and also in a web page or document. | Trusted, because the rule is "contains `user`". | (a) Keep. (b) Trusted only if every origin is trusted, so a page cannot borrow trust by repeating what the user typed. |
| 7 | **Disabled tools: does disabling apply to helpers?** If `approve` is disabled in settings, a swap needing an approval is cancelled. Math is treated as a tool that can be disabled. The internal balance read ignores the setting. | As described. | Decide for each: inserted approve (blocked / allowed), math (can be disabled / always allowed), internal balance read (exempt / not). |
| 8 | **A question containing a colon is rejected.** "ETH: current price?" parses as a URL with scheme `eth`. | Rejected as `bad_url`. | (a) Only `http://` and `https://` prefixes count as URLs; everything else is a question. (b) Keep. |
| 9 | **Slippage typed as 50.** | Clamped to the 1% maximum, shown as clamped. | (a) Keep clamping. (b) Reject values of 100% or more, or values above some sanity bound, as a likely unit mistake. |
| 10 | **Tor.** Python's standard library cannot use a SOCKS proxy. | The Tor setting fails with `proxy_unsupported`. | (a) Add the `PySocks` dependency. (b) Drop Tor from this version. |
| 11 | **Keyless search provider.** DuckDuckGo's HTML page changes format and blocks automated clients. | Implemented and tested against a saved sample only; never run live. | (a) Keep as default and accept failures. (b) Require a provider key. (c) No default; URL fetching still works. |

## B. Security points to decide or accept

| # | Question | Now | Options |
|---|---|---|---|
| 12 | **DNS rebinding.** The fetcher checks the host is not local, then the system resolves the name again when connecting. A hostile DNS server could answer differently the second time and reach the local bridge. | Pre-check only. | (a) Connect to the checked IP and pin it. (b) Accept and document; the bridge also requires a token and Origin. |
| 13 | **Values with no stated origin.** A caller passing a bare value used to get origin `user` (trusted). | The executor now treats a bare value as `doc` (untrusted). The static checker still accepts bare values for tests. | (a) Keep. (b) Reject bare values everywhere. |
| 14 | **Typos in the settings file are ignored.** `slippage_max_bips` silently falls back to the default. | Ignored. | (a) Reject unknown keys. (b) Keep. |
| 15 | **Wallet addresses in URLs.** | **Settled:** addresses in URL query strings are rejected; addresses in URL paths remain allowed for explorer pages. Bare 40-hex strings without `0x` are not blocked. | Settled in the 15 Nov team rulings. |
| 16 | **Contact matching.** | **Settled:** names match exactly after trimming, case-insensitively; prefix matches are not offered, and an unknown name fails with `unknown_contact`. | Settled in FIX16. |
| 17 | **Amount on a web page with a minus sign.** "-50" on the page satisfies an extracted "50". | **Settled:** the amount validator rejects values preceded by a minus or dash (including spaced and full-width minus forms); the separate space-grouping rule for `1 500` was vetoed and removed. | Settled by the FIX14/FIX15 hand-test rulings. |

## C. Browser page (no agent was allowed to edit `web/`)

| # | Question | Now |
|---|---|---|
| 18 | After a server-side timeout the page keeps showing the approval prompt and stays busy. There is no cancel message in the protocol. | **Settled:** terminal status, cancel, disconnect, and Start over clear the pending request and unlock the page; late wallet settlements are ignored and reported with a Notice. The server wait exceeds the page's receipt wait. |
| 19 | If the user switches account or network in the wallet after connecting, the server keeps the old account and chain. | **Settled:** the page watches account and chain changes and sends an updated `hello`; a change during a run cancels it with `wallet_changed`, and removing the account reports a disconnected wallet. |
| 20 | The page's security policy allows only `ws://127.0.0.1:8765`. Any other port is blocked by the browser. | **Settled:** CSP permits loopback WebSocket ports and local HTTP RPC endpoints (`127.0.0.1` and `localhost`); the page still blocks non-local hosts. |
| 21 | If the page's hello has no chain id, should submit refuse? | **Settled:** a connected `hello` requires a positive integer `chainId`; a missing, null, or blank address is a disconnect. Submission also fails closed if the server has no chain id or it differs from the request. |

## D. Small, low risk: confirm or ignore

22. `per_request` may be set larger than `per_recipient` without a warning.
23. An auto-approve limit may exist for a token that has no cap (the token is blocked anyway).
24. `get_exchange_Rate` for the same token on both sides returns 1 without reading the chain, but is labelled `chain`.
25. `{"slippage": None}` passed in code is an error; only an omitted argument uses the default.
26. Comparing two yes/no answers with each other (not with a literal) is rejected.
27. Stored bridge results are evicted least-recently-used, 20 runs.
28. **Settled:** the bridge request timeout covers both waiting for the serialized request lock and waiting for the wallet response.
29. An untrusted value is marked in the summary by appending `[UNTRUSTED]` to its line; there is no separate field for the UI.
30. Address validation requires a lowercase `0x` prefix.
31. **Settled:** tokens marked `approve_zero_first` (mainnet USDT) emit a zero-reset approval before a new positive allowance whenever the current allowance is non-zero; the reset is an internal signing step in the same DAG node. Whether to keep that reset when current already equals the target remains open in item 27.

## F. Review findings (13 Nov): independent reviewers, full text in `docs/review/`

Reviewers: Gemini 4 Argon (High) for dag, policy, bridge; Claude Opus 5.5 for core, tools, webfetch.
62 findings in total, no blockers, 9 high.

### F1. Bugs with an obvious fix (no decision needed)

**Status (13 Nov, after the fix round): F1 to F14, F16 and F17 are fixed, each with a test. 374 tests pass
and the page type-checks. F15 (two permits sharing a nonce) was moved to F2: a permit's nonce only advances
when the permit is used on-chain, so there is no fix without a design decision.**

| # | Severity | Finding | Where |
|---|---|---|---|
| F1 | high | Source tags and `[UNTRUSTED]` marks never reach the browser page. The executor builds the summary but sends the page the sign tool's own request. An auto-approved payment shows no provenance anywhere. | `dag/executor.py` signing step; `web/src/main.ts` |
| F2 | high | Hidden web text reaches the extractor. `<div style='display:none'/>HIDDEN` and `<span style='display:none'><div></span>HIDDEN` come out as visible, because the parser closes hidden elements earlier than a browser does. A hidden address then passes the "appears in page" check. | `webfetch/visible_text.py` |
| F3 | high | The allowance check fails open: a swap whose metadata lacks the token address is treated as needing no approval. | `policy/allowance.py` |
| F4 | high | After a bridge timeout the server forgets the request; a late wallet result is dropped and a retry sends the transaction to the wallet again. | `bridge/server.py`, `web/src/main.ts` |
| F5 | high | The page's security policy blocks receipt polling on any RPC but local Anvil, and any bridge port but 8765. | `web/index.html` |
| F6 | medium | The amount check on web pages is weak: "500" passes against "1,500", "20" passes against "ERC-20". | `webfetch/validate.py` |
| F7 | medium | Amounts are shown in scientific notation ("1E-7 ETH") in summaries and the approval display. | `tools/base.py`, `tools/send.py` |
| F8 | medium | Error results are cached, so a transient wallet error cannot be retried in the same run. | `bridge/server.py` |
| F9 | medium | Inline CSS is not read the way browsers read it: `!important`, CSS escapes and a second `style` attribute let `display:none` text through. | `webfetch/visible_text.py` |
| F10 | medium | The fetch timeout applies per socket read, not to the whole fetch. | `webfetch/fetch.py` |
| F11 | medium | `hello` accepts a 42-character non-hex "address" and a missing chain id. | `bridge/server.py` |
| F12 | medium | `forget_run` changes shared state from another thread without synchronisation. | `bridge/server.py` |
| F13 | medium | `run_dag(check=False)` and a standalone `preflight` skip the disabled-tools check. | `dag/executor.py`, `dag/preflight.py` |
| F14 | medium | `spend_of` and `summarize` trust the request's display fields without checking they match the resolved arguments. | `policy/caps.py`, `policy/summaries.py` |
| F15 | low | Two permits in one plan share a nonce (read at build time), so the second fails. | `tools/permit.py` |
| F16 | low | Long amounts are rounded in one conversion path where the rule is "error, no rounding". | `core/tokens.py` |
| F17 | low | Several tests pass for the wrong reason or assert the implementation; decided behaviours without a test are listed in each review file. | `tests/` |

### F2. Review findings that need a decision

| # | Question | Now |
|---|---|---|
| F18 | **Hidden decision:** quoted strings (a protocol name, a question written by the model) are treated as trusted literals. | Trusted. |
| F19 | **Hidden decision:** the inserted approval ignores the trust of the swap's own arguments and marks its spender as a trusted literal. | Always trusted. |
| F20 | The spender name `uniswap` approves Permit2, but `swap` spends through the V2 router, so approving "uniswap" does not enable a swap. Which contract should `uniswap` mean? | Permit2. |
| F21 | Mixed-case addresses with a wrong checksum are accepted, so a one-character typo is not caught. Enforce the checksum? | Not enforced. |
| F22 | The swap deadline can be overridden by an undocumented, unchecked config value. Keep, bound, or remove? | Unchecked. |
| F23 | "Unlimited" is defined as 2^255 or more, a threshold written nowhere. | As coded. |
| F24 | Nothing outside the web package wires up the fetcher or the search providers; the tool relies on the caller to supply them. Who constructs them, and with which settings? | Not wired. |

## G. Raised by the fix round (13 Nov)

| # | Question | Now |
|---|---|---|
| G1 | **The request-matches-arguments check only knows the built-in token list.** `spend_of` and `summarize` do not receive the context, so a token that is not in the default list (for example a mock token deployed on plain Anvil for tests) fails with `request_mismatch`. This collides with the "mock contracts for tests" choice. | **Settled:** the executor passes the run's token list to policy verification and summaries, so custom tokens are checked against `ctx.tokens`; direct callers that omit the list use the built-in defaults. |
| G2 | Two permits in one plan share a nonce (moved from F15). Forbid two permits for the same token in one plan, or accept that the second fails? | Second permit would fail on-chain. |
| G3 | Receipt polling by the page on a non-local chain is blocked by the page's security policy, which now allows local addresses only. On such a chain the page returns the hash with an error status. | Works on local Anvil (including a local fork). |
| G4 | If a run is forgotten while one of its requests is waiting on the wallet, the wait ends with `run_forgotten`. | As described. |
| G5 | An amount on a web page followed by sentence punctuation ("rate 5." or "100, plus gas") is accepted; an amount inside a larger number or word is rejected. | As described. |
| G6 | Hiding techniques the web filter still does not catch are now listed in its docstring: closed `details`, `dialog`, fallback content of `iframe`/`canvas`/`video`, `content-visibility`, `color: transparent`, `clip`, external stylesheets, class-based hiding, same-colour text. Accept and document, or extend? | Not caught. |
| G7 | A stalled DNS lookup cannot be interrupted by the fetch timeout (a limit of Python's standard library). | Deadline is checked before and after the lookup. |
| G8 | `auto_approved` is placed inside `display["summary"]`. | As described; the page reads it there. |
| G10 | **F10 is only partly fixed.** The fetch timeout can still be overrun: one 64 KiB read is made of many small reads, each bounded on its own. A reviewer measured 12 seconds against a 1 second deadline with a server sending one byte every 0.3 seconds. The existing test cannot catch it because its fake read returns at once. | Slow server can hold a run well past the timeout. |
| G11 | **F6 is only partly fixed.** Numbers grouped with a space or apostrophe ("1 500", "1'500") and ranges ("10/20") still let a part of the number pass as the amount. | Partial match accepted in those forms. |
| G12 | The request check in `policy/_verify.py` compares the tools' `display` keys and amount formats with the decoded calldata. Renaming a display key or changing amount formatting in a tool now breaks policy with `request_mismatch`. The coupling is not written in any contract. | Works today; fragile to change. |
| G13 | Values that are not formatted for display (`get_bal`, `get_exchange_Rate`, `math` outputs) are still `Decimal`s that print as `1E-7` if shown raw, for example inside an `ask_user` question. | Only summaries and sign-tool displays are clean. |
| G14 | Item B17 is out of date: an amount preceded by a minus sign on a page is now rejected. | Fixed. |
| G9 | Three policy review findings were not assigned and are still open: auto-approval does not check that amount and token arguments are present; the receipt check does not wrap RPC errors under its own module; summaries omit the slippage-clamp details. | Open. |

## E. Left unchanged on purpose (your unconfirmed defaults)

- **Settled (FIX24):** computed amounts with more decimals than the token allows are rounded down to the token's decimals (and the approval card says so); typed, pasted, document, and web amounts are not rounded and are refused.
- No gas reserve when sending a whole ETH balance.
- `approve`, `permit`, and `sign_permit2_permit` accept a spender from the known table or a user-supplied
  address or ENS name; document- and web-derived spenders are refused, and ENS-based approvals are never
  auto-approved. The policy summary treats a raw address as unlabelled even though the sign tool's raw
  display field contains that address; see entry 35 for that remaining display choice.

## From the 14 and 15 Nov team-ruling fixes (FIX4A, FIX4B, FIX5B)

| # | Question | Now | Source |
|---|---|---|---|
| 32 | Should an ENS name result be allowed as the spender of an approval, permit or Permit2 signature? | **Settled (FIX18):** a user-supplied ENS name may resolve as the spender for `approve`, `permit`, or `sign_permit2_permit`; document- and web-derived spenders remain refused, and ENS approvals are never auto-approved. | FIX18.md |
| 33 | Should a DAG be able to compare the Permit2 expiry time with the current time? | **Settled:** `get_permit2_expiry_time(..., 'no')` returns signed seconds remaining, so a DAG can compare expiry with zero. | FIX5A.md; work log, 15 Nov ruling |
| 34 | Should Permit2 expiry checks use the host clock or the latest block timestamp? | **Settled (15 Nov):** use the host clock (`ctx.config["now_ts"]` when supplied, otherwise `time.time()`); no latest-block timestamp call is made. | Work log, question 20 |
| 35 | Should a raw `0x` spender show its own address as the approval label, or no label? | The display label is the raw address. The policy summary treats it as unlabelled and says "Spender is not in the known-contract list". Only code that reads `display["spender_label"]` directly sees the address. | FIX4A.md entry 4 |
| 36 | Who updates the bridge contract test that still checks for "paste" in `web/src/`, once FIX4A removes paste attachments? | **Settled by the current protocol:** paste text is still accepted as request text with `<paste>` marks; only the paste attachment kind was removed. The test should continue to cover paste tagging. | FIX4B.md; `docs/bridge_protocol.md` |
| 37 | Should a positive "days until" value far beyond 3,650 days also be shown as "never set", as a large negative value is? | Shown normally, for example "in 11574074 days (...)". It is plain text only when the resulting date is outside the JavaScript Date range. | FIX5B.md entry 1 |
| 38 | Should a time of exactly zero seconds from now count as expired? | Yes. Zero is treated as past and shown as "expired on <date>". Confirmation needed. | FIX5B.md entry 2 |
| 39 | What wording should a "days until" value of zero, or under one minute, use on the negative side? | Negative side: "expired less than a minute ago (date)". Positive side: "in less than a minute (date)". The spec gives only the positive wording, so the negative wording is the implementer's choice. | FIX5B.md entry 3 |
| 40 | Should dates use the fixed en-GB locale with 24-hour time, or the user's browser locale? | en-GB with `hour12: false`, in the browser's local time zone. The spec fixes the format options but not the locale. | FIX5B.md entry 4 |
| 41 | Should relative time markers also appear on sourced outputs, errors, approval card text and the activity log? | No. They appear only on plain node output in PlanView, plain output in the ResultPanel table, and the QuestionCard text. | FIX5B.md entry 6 |
