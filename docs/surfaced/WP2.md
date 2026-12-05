# WP2 Surfaced Design Questions, Risks, and Assumptions

## 1. Static checks do not enforce `type="text"` display-only restriction
- Where: `docs/specs/WP2_web.md` (Pipeline step 4, `text`) vs `src/access_layer/dag/static_checks.py:check_dag` (`kind_of`) and `src/access_layer/tools/math.py:MathTool.spec`
- Question: The WP2 spec states that `websearch(..., "text")` is display-only and "the static checks stop it feeding any other node; you do not enforce that here." However, `dag/static_checks.py` (`kind_of`) maps every `websearch` node output to `"output:websearch"` regardless of its `type` argument, and `MathTool.spec` accepts `"output:websearch"`, so a `websearch(..., "text")` node can currently feed a `math` or `cond` node.
- What I did for now: Returned the truncated display-only string from `websearch` without modifying `src/access_layer/dag/static_checks.py` (outside WP2 ownership).
- Options:
  1. Update `dag/static_checks.py` to inspect the second argument (`type`) of `websearch` calls and reject any downstream node consuming `output_k` when `type == "text"` (or produce distinct output kinds like `"output:websearch:text"`).
  2. Reject `"text"` in `MathTool` / `static_checks` only when the `type` literal is `"text"`, while allowing `address`, `amount`, `yes_no` to feed authorized downstream tools.
- Risk if left as is: An untrusted web page string returned via `websearch(..., "text")` can still enter `math` / `cond` nodes in a DAG, bypassing the display-only guarantee.

## 2. Existing codebase references 1-arg `websearch(question)` and blocks `output:websearch` from sign tools
- Where: `README.md` (Tools table), `src/access_layer/core/contracts.py:ToolContext`, `src/access_layer/tools/send.py:SendTool.spec` (and `tests/pytest/test_dag.py:make_tools` / `test_check7_wallet_to_web`)
- Question:
  1. `README.md` still describes `websearch(question)` with `ToolContext.web_search`, and `tests/pytest/test_dag.py` uses a 1-arg `Fake("websearch", ...)` and `websearch('price of <currency_1>')`. Any end-to-end test using real `TOOLS` with 1-arg `websearch` syntax will fail `arg_count`.
  2. `ToolContext` still has legacy `web_search` alongside `fetch_url`, `search`, `extract`. Should legacy `web_search` be removed or kept?
  3. `SendTool.spec` (`to`) only accepts `["crypto_address", "output:check_registry", "output:ens_resolve"]` and (`amount`) only accepts `["amount", "output:math"]` — it does not accept `"output:websearch"` even for `type="address"` or `type="amount"`. Is `websearch(..., "address")` supposed to feed `send` directly, or must it remain disallowed from sign tools?
- What I did for now: Implemented `websearch(source, type)` strictly using `ctx.fetch_url`, `ctx.search`, and `ctx.extract` (failing closed with `missing_context` even if `ctx.web_search` is populated), and left `README.md`, `contracts.py`, `send.py`, and `tests/pytest/test_dag.py` untouched.
- Options:
  1. Update `README.md`, `tests/pytest/test_dag.py`, and remove legacy `ToolContext.web_search` once all callers migrate.
  2. Decide explicitly whether `output:websearch` (for `address`/`amount`) may feed `send`/`swap`/`approve` or should stay restricted to `math`/`cond`/display.
- Risk if left as is: Docs and `tests/pytest/test_dag.py` drift from the real `WebSearchTool.spec`; callers setting only `ctx.web_search` will fail closed.

## 3. URL vs search-query routing when a question contains a colon
- Where: `docs/specs/WP2_web.md` (Tool signature) and `src/access_layer/tools/websearch.py:WebSearchTool._classify_source`
- Question: The spec states: "a string that parses as an absolute `http://` or `https://` URL with a host is a URL. Any other scheme (file, ftp, data, javascript) is rejected: `bad_url`." In Python's `urllib.parse.urlsplit`, a plain English question containing a colon before any space/slash (e.g. `"ETH: current price?"` or `"uniswap:v2 router"`) parses with a non-empty `scheme` (e.g. `"eth"`, `"uniswap"`), causing it to be rejected as `bad_url` instead of routed to search.
- What I did for now: Failed closed — any string where `urlsplit` reports a non-empty `scheme` other than `http` or `https` (or `//netloc` without a scheme) raises `ModuleError("tool.websearch", "bad_url", ...)`.
- Options:
  1. Keep strict `urlsplit.scheme` rejection (safest against unknown/smuggled URI schemes).
  2. Reject only strings matching `^[A-Za-z][A-Za-z0-9+.-]*://` or an explicit allowlist/denylist of non-http schemes (`file:`, `ftp:`, `data:`, `javascript:`, `vbscript:`, `about:`, `blob:`, `mailto:`, `ws:`, `wss:`), treating `"ETH: price"` (colon followed by whitespace) as a search query.
- Risk if left as is: Legitimate user/model search questions starting with `"WORD: ..."` are rejected with `bad_url`.

## 4. Wallet-address hygiene scope in URLs and bare 40-hex strings
- Where: `docs/specs/WP2_web.md` (Query hygiene) and `src/access_layer/tools/websearch.py:WebSearchTool._classify_source`
- Question:
  1. The spec forbids a "40-hex-digit address" in search queries and in a URL's query string (`wallet_data_in_question`). It is ambiguous whether this means `0x` + 40 hex digits (as in the original `websearch.py`) or also bare 40 hex digits without `0x` (which collides with SHA-1 hashes / commit IDs).
  2. The spec applies the check to "a URL's query string" (`?q=0x...`), leaving the URL path (e.g. `https://etherscan.io/token/0x...`) and fragment (`#0x...`) unchecked. If a user's personal wallet address is placed in a URL path or fragment, it would not be blocked by query-string inspection alone.
- What I did for now: Checked `0[xX][0-9a-fA-F]{40}` in search queries and in both raw and percent-decoded URL query strings (`parsed.query` and `unquote(parsed.query)`), leaving URL paths and fragments allowed (needed for public contract/token pages) and not blocking bare 40-hex strings without `0x`.
- Options:
  1. Keep `0x` + 40 hex on query string only (allows fetching `/token/0x...` docs).
  2. Also check URL fragments, or cross-check against `ctx.account` (plus `address_book` values) across the entire URL including path.
- Risk if left as is: A wallet address placed in a URL path or fragment (or stripped of `0x`) would not trigger `wallet_data_in_question`.

## 5. Tor / SOCKS5 proxy unsupported by Python standard library (`webfetch/fetch.py`)
- Where: `docs/specs/WP2_web.md` (`webfetch/fetch.py`) and `src/access_layer/webfetch/fetch.py:make_fetcher`
- Question:
  1. Tor's native proxy protocol is SOCKS5/SOCKS5h (`socks5h://127.0.0.1:9050`), which Python's standard library `urllib.request` cannot speak without adding a third-party dependency (e.g. `PySocks` or `httpx[socks]`).
  2. When an `http://` or `https://` proxy IS configured (for example Tor's `HTTPTunnelPort` or Privoxy), resolving DNS locally in Python leaks DNS queries over clearnet, whereas skipping local DNS prevents verifying that a hostname does not resolve to a private/loopback IP behind the proxy.
- What I did for now: Accepted `http://` and `https://` proxies via `urllib.request.ProxyHandler`, raised `ModuleError("webfetch.fetch", "proxy_unsupported", ...)` for `socks*` and any other scheme without adding dependencies, and continued running local SSRF IP/DNS checks (failing closed).
- Options:
  1. Approve adding `PySocks` (or `httpx[socks]`) to `requirements.txt` for native `socks5h://` Tor support, or require users to point `proxy` at Tor's `HTTPTunnelPort` (`http://127.0.0.1:8118`).
  2. When a proxy is configured, decide whether DNS resolution should be delegated to the proxy (preserving Tor anonymity for `.onion`/DNS) while still blocking literal local/private IPs and `localhost`.
- Risk if left as is: Users passing a standard Tor SOCKS URI (`socks5h://127.0.0.1:9050`) receive `proxy_unsupported`; using an HTTP proxy still performs local clearnet DNS lookups unless changed.

## 6. DNS rebinding TOCTOU window in `webfetch/fetch.py`
- Where: `src/access_layer/webfetch/fetch.py:make_fetcher`
- Question: `urllib.request` resolves DNS again internally inside `http.client` when opening the TCP socket after our `_validate_target` pre-check. A malicious authoritative DNS server with TTL=0 could return a public IP during pre-check and `127.0.0.1` during `http.client` connection (DNS rebinding).
- What I did for now: Pre-resolved hostnames (and every redirect target via `_SafeRedirectHandler`) before `urllib` connects, without subclassing `http.client.HTTPSConnection` to pin the socket IP (which interacts delicately with TLS SNI/certificate hostname verification).
- Options:
  1. Subclass `HTTPConnection`/`HTTPSConnection` (or use a custom transport) to connect directly to the validated IP while preserving `server_hostname` for TLS SNI and cert verification.
  2. Accept pre-resolution for the prototype and enforce egress firewalling at the OS/sandbox layer.
- Risk if left as is: Vulnerable to a fast DNS-rebinding attack reaching `127.0.0.1` (local bridge) or link-local metadata endpoints.

## 7. Keyless `SearchProvider` endpoint stability and anti-bot challenges (`webfetch/search.py`)
- Where: `docs/specs/WP2_web.md` (`webfetch/search.py`) and `src/access_layer/webfetch/search.py:DuckDuckGoHtmlProvider`
- Question: No keyless general web-search API guarantees format stability or automated access. `https://html.duckduckgo.com/html/` returns HTML without an API key, but its HTML structure can change without notice and DuckDuckGo frequently serves anti-bot/CAPTCHA challenges to automated clients (which cannot be bypassed). Meanwhile `https://api.duckduckgo.com/?format=json` only returns entity instant answers, not general web search results.
- What I did for now: Defined `SearchProvider` protocol and `SEARCH_PROVIDERS` registry, isolated the keyless default in `DuckDuckGoHtmlProvider` (`https://html.duckduckgo.com/html/` using `make_fetcher`), and tested it against a saved sample HTML response via an injected opener/resolver.
- Options:
  1. Keep `DuckDuckGoHtmlProvider` as the keyless best-effort default and allow operators to register an API-backed provider (e.g. SearXNG instance, Brave Search, Serper, Tavily) in `SEARCH_PROVIDERS`.
  2. Switch the keyless default to a self-hosted SearXNG JSON endpoint or Wikipedia/entity API depending on product needs.
- Risk if left as is: Live `DuckDuckGoHtmlProvider.search()` calls may return bot-challenge pages or empty results in production without an alternative provider registered.

## 8. Static HTML visibility and verbatim number/address validation edge cases
- Where: `src/access_layer/webfetch/visible_text.py` and `src/access_layer/webfetch/validate.py`
- Question:
  1. `visible_text` uses stdlib `HTMLParser` and intentionally does not catch external stylesheets, `<style>` class/ID rules (`.sr-only`, `.d-none`), same-colour text, or sibling z-index overlays (documented in `visible_text.py` docstring). Also `visibility: visible` inside a `visibility: hidden` parent is treated as visible per CSS inheritance, whereas an attacker could potentially misuse nested visibility rules; `font-size: 0` catches `<= 0` rather than small non-zero sizes like `1px`.
  2. In `validate.py`, `amount` requires a plain decimal (`\d+(?:\.\d+)?`) to appear verbatim with digit/decimal boundaries (`10` will not match `1000` or `10.5`). Consequently, comma-grouped numbers on pages (e.g. `"1,000 USDC"`) fail validation if the extractor strips commas to `"1000"`. Also `address` checks `0x` + 40 hex case-insensitively without rejecting mixed-case bad EIP-55 checksums if the page itself contains one.
- What I did for now: Implemented the exact rules stated in `WP2_web.md` (`visible_text` inline rules, strict verbatim `address` and `amount` matching).
- Options:
  1. Keep strict verbatim matching and inline-style filtering; optionally add a tiny-font threshold (e.g. `<= 2px`) or ignore `visibility: visible` overrides inside `visibility: hidden` if stricter hiding is desired.
  2. Allow comma-stripped matching in `amount` (e.g. matching `1,000` on page for `1000`) or EIP-55 checksum verification in `address`.
- Risk if left as is: Comma-formatted amounts on real web pages will be rejected with `not_in_page`; class-hidden or same-colour adversarial text in HTML will pass `visible_text`.

## 9. Tests and live network paths not executed (Rule 8)
- Where: `tests/pytest/test_websearch.py`, `tests/pytest/test_read_tools.py`
- Question: Shell execution is disallowed for this module agent (Rule 8), so `pytest` could not be run after writing the implementation and tests. Live network fetching and live `DuckDuckGoHtmlProvider` calls are also untested by design (Rule 6).
- What I did for now: Verified all imports, types, signatures, and edge cases by inspection and wrote unit tests in `tests/pytest/test_websearch.py` using injected resolvers, openers, and saved sample HTML.
- Options: Orchestrator runs `.venv/Scripts/python.exe -m pytest -q` (and any integration checks for `tests/pytest/test_dag.py` if real `TOOLS` are tested).
- Risk if left as is: Any syntax, import, or assertion discrepancy will remain unverified until the orchestrator runs the test suite.

## 10. `validate.py` uppercase `0X` address prefix, ASCII digits, and `-` boundary
- Where: `src/access_layer/webfetch/validate.py:validate_answer`
- Question:
  1. `_ADDRESS_RE` requires lowercase `0x` (`^0x[0-9a-fA-F]{40}$`), consistent with `core/abi.py:check_address`, whereas the verbatim page-text regex uses `re.IGNORECASE`. If a page prints `0X...` and an extractor echoes `0X...` verbatim, `validate_answer` rejects it with `not_in_page` (whereas returning `0x...` passes).
  2. `_AMOUNT_RE` was tightened from `\d` to ASCII `[0-9]` so non-ASCII Unicode digits (e.g., Arabic-Indic `٢`) are rejected consistently with the `[0-9]` verbatim boundary checks.
  3. The `amount` verbatim regex (`(?<![0-9])(?<![0-9]\.)...`) does not reject a leading `-` in `page_text` (e.g., `"-50"` on the page would satisfy `"50"`).
- What I did for now: Kept lowercase `0x` requirement in `_ADDRESS_RE`, enforced ASCII `[0-9]` across `_AMOUNT_RE` and the verbatim boundary regex, and added tests in `tests/pytest/test_websearch.py` (unexecuted per Rule 8).
- Options:
  1. Keep lowercase `0x` and ASCII `[0-9]`; optionally add `(?<!-)` (if hyphenated ranges like `10-50` are not meant to match `50`) or normalize `0X` to `0x` only after verifying `core/abi.py` expectations.
  2. Accept `0[xX]` in `_ADDRESS_RE` and normalize to `0x` if extractors commonly preserve uppercase `0X`.
- Risk if left as is: An extractor returning verbatim `0X...` is rejected; a negative number `-50` on a page could satisfy a `50` extraction; new/updated tests await orchestrator execution.

## FIX1: Review-fix questions, assumptions, and unverified tests

### 11. Trailing `.` and `,` punctuation after a validated amount (`F6`)
- Where: `src/access_layer/webfetch/validate.py:validate_answer` (`amount` branch)
- Question: F6 states an extracted amount must not match "after or before a digit, `.`, `,`, `-`, or a letter". When `.` or `,` immediately follows an amount WITHOUT a following word/digit character (e.g., sentence-ending `"rate 5."` in `tests/pytest/test_websearch.py` or `"Fee is 100, plus gas"`), should trailing sentence punctuation `.` and `,` be permitted or rejected?
- What I did for now: Rejected `[\w.,-]` before the amount (`(?<![\w.,-])`), rejected `[\w-]` after the amount, and rejected `.` or `,` after the amount only when followed by a word/digit character (`(?!\.\w)(?!,\w)`). This rejects `"500"` and `"1"` in `"1,500"`, `"000.50"` in `"1,000.50"`, `"20"` in `"ERC-20"`, `"50"` in `"-50"`, `"15"` in `"2024-01-15"`, and `"100"` in `"100USDC"` / `"100.000"`, while keeping `"5"` in `"rate 5."` and `"25"` in `"Fee: $25, paid."` passing.
- Options:
  1. Keep `(?!\.\w)(?!,\w)` so trailing sentence punctuation does not break valid prose extractions.
  2. Reject `.` and `,` after an amount unconditionally (`(?![\w.,-])`), and update `test_validate_amount_pass_and_fail` (`"rate 5."`).
- Risk if left as is: A malformed page writing `"100."` or `"100,"` (with no digit after the separator) would allow `"100"`; conversely, option 2 would reject legitimate amounts at the end of a sentence or before a prose comma.

### 12. Remaining unmodelled HTML/CSS hiding techniques in `visible_text.py`
- Where: `src/access_layer/webfetch/visible_text.py` (`_NEVER_RENDERED`, `_style_hides_subtree`, module docstring)
- Question: `docs/review/webfetch.md` flagged additional hiding techniques not assigned in FIX1 (`<dialog>` without `open`, closed `<details>` body, `<iframe>`/`<canvas>`/`<object>`/`<video>`/`<audio>`/`<noembed>`/`<noframes>` fallback content, `<body><title>`, `content-visibility: hidden`, standalone `scale: 0`, `filter: opacity(0)`, `color: transparent`, `clip: rect(1px,1px,1px,1px)`, `overflow: clip`, `margin` shorthands, `calc()`, `var(...)`, and `<head>` without `</head>`). In particular, treating any `calc(` or `var(` on an element as hidden could drop real visible page content that uses `width: calc(...)` or `color: var(--fg)`, whereas ignoring them allows `opacity: calc(0)` or `display: var(--none)` to pass.
- What I did for now: Left those unassigned behaviours unchanged and updated the `visible_text.py` module docstring to list them explicitly under "What this filter does NOT catch".
- Options:
  1. Add the missing non-rendered/fallback tags and extra CSS properties (`content-visibility: hidden`, `scale: 0`, `filter: opacity(0)`, `color: transparent`, 1px `clip`, `overflow: clip`, `margin` shorthand), and fail closed on `calc(` / `var(` only when used inside hiding-relevant properties (or on the whole element).
  2. Leave them documented as unsupported in `visible_text.py`.
- Risk if left as is: Adversarial HTML using e.g. `opacity: calc(0)`, `<dialog>`, or `content-visibility: hidden` can expose hidden text to the extractor.

### 13. DNS resolution (`socket.getaddrinfo`) and total fetch timeout (`F10`)
- Where: `src/access_layer/webfetch/fetch.py` (`_default_resolver`, `make_fetcher`, `_read_limited`, `_SafeRedirectHandler`)
- Question: Python's standard-library `socket.getaddrinfo` does not accept a timeout parameter, so a stalled DNS lookup cannot be interrupted mid-call without threads/async.
- What I did for now: Enforced a single monotonic `deadline = time.monotonic() + timeout` across initial validation, `transport.open`, `_SafeRedirectHandler.redirect_request` (updating `req.timeout` / `new_req.timeout` and response socket timeout), and `_read_limited` (updating the underlying socket timeout before each read and checking `time.monotonic()` before and after each read). If `getaddrinfo` exceeds the deadline, `fetch` raises `timeout` immediately upon return.
- Options:
  1. Keep single-threaded stdlib `getaddrinfo` + deadline checks around every step.
  2. Run `getaddrinfo` in a bounded worker/executor if strict DNS-hang cancellation is required.
- Risk if left as is: A hung OS DNS query can still block up to the OS resolver timeout before Python regains control.

### 14. FIX1 tests not executed (Rule 8)
- Where: `tests/pytest/test_websearch.py`
- Question: Shell execution is disallowed for this agent (`COMMON.md` Rule 8 / `FIX1_review_bugs.md`), so `pytest` was not run after applying the FIX1 edits.
- What I did for now: Added tests for F2, F9, F6, F10, and missing review cases (`bad_config`, `http_error`, `fetch_failed`, `Content-Length`, `fc00::/7`, `bad_backend_result`, end-to-end `text`, real-opener redirects, and proxy routing), and removed private helper imports from `tests/pytest/test_websearch.py`.
- Options: Orchestrator runs `.venv/Scripts/python.exe -m pytest -q tests/pytest/test_websearch.py` (and the full suite once all parallel agents finish).
- Risk if left as is: Any assertion or test-harness detail in the new tests remains unverified until the orchestrator runs `pytest`.

### 15. Redirect edge-case codes (`max_redirections`, missing `Location`, empty `Location`) and unexecuted fix test
- Where: `src/access_layer/webfetch/fetch.py:_SafeRedirectHandler.http_error_302` and `tests/pytest/test_websearch.py:test_fetcher_blocks_unsafe_redirect_target`
- Question:
  1. `WP2_web.md` requires non-`http`/`https` redirect targets to be refused as `bad_url` (which `urllib.request.HTTPRedirectHandler.http_error_302` previously converted into `HTTPError` -> `http_error` for schemes such as `file:`, `javascript:`, `data:`). It does not specify whether exceeding `max_redirections` (5) or a 3xx response with a missing `Location` header should keep `http_error` or use a dedicated code (e.g. `too_many_redirects`), nor whether an empty/whitespace-only `Location` header should be `bad_url` or `http_error`.
  2. Shell execution is disallowed (Rule 8), so `tests/pytest/test_websearch.py` has not been re-run after this fix.
- What I did for now: Overrode `http_error_302` (and aliased `http_error_301`, `http_error_303`, `http_error_307`, `http_error_308`) on `_SafeRedirectHandler` to reject any non-`http`/`https` scheme, malformed redirect URL, or empty/whitespace-only `Location`/`URI` with `ModuleError("webfetch.fetch", "bad_url", ...)` before `HTTPRedirectHandler.http_error_302` runs, while leaving `max_redirections` loops and missing-`Location` 3xx responses mapped to `http_error`.
- Options:
  1. Keep `max_redirections` / missing-`Location` as `http_error` and empty/non-`http(s)` `Location` as `bad_url`.
  2. Introduce a dedicated `too_many_redirects` code if callers need to distinguish redirect loops from 4xx/5xx responses.
- Risk if left as is: Redirect loops surface as `http_error`; the updated `test_fetcher_blocks_unsafe_redirect_target` awaits orchestrator execution.
