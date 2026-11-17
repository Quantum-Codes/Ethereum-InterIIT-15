Reflects the code as of FIX20 (15 Nov 2026)

# Module: `webfetch` (`src/access_layer/webfetch`) and `tools/websearch.py`

## 1. Purpose
`webfetch` provides the parts the `websearch` tool needs: a fetcher that refuses local hosts and bounds the
total fetch time, a filter that keeps only visible page text, a search provider, and code that checks the
extractor's answer against the page. `tools/websearch.py` puts them together: it fetches or searches, strips
delimiter tags, asks `ctx.extract`, validates the answer, and returns it as untrusted `web` data.

## 2. Files
| File | Holds |
|---|---|
| `webfetch/__init__.py` | Re-exports `make_fetcher`, `visible_text`, `SearchProvider`, `SEARCH_PROVIDERS`, `DuckDuckGoHtmlProvider`, `validate_answer`. |
| `webfetch/fetch.py` | `make_fetcher`, plus private host checks, the redirect handler, proxy checks, the content-type check, the deadline helpers and the limited reader. |
| `webfetch/visible_text.py` | `visible_text` (delegating to `access_layer.visibility.html_visible_text` / `filter_html` and returning `_HtmlVisibleText` with hidden/unresolved counts), plus `non_html_visible_text` strictly for non-HTML responses. |
| `webfetch/search.py` | `SearchProvider` protocol, `SEARCH_PROVIDERS` registry, `DuckDuckGoHtmlProvider` (preserving `_HtmlVisibleText` warning metadata across `.strip()`). |
| `webfetch/validate.py` | `validate_answer`, `validate_yes_no_with_quote`, `MAX_TEXT_CHARS = 2000`, `MIN_QUOTE_CHARS = 10`, `MAX_QUOTE_CHARS = 300`. |
| `tools/websearch.py` | `WebSearchTool` (registered as `websearch`), `strip_tags`, `MAX_QUESTION = 300`, `VALID_TYPES`. |

## 3. Public interface

### `make_fetcher(proxy=None, timeout=15, max_bytes=2_000_000, *, resolver=None, opener=None) -> Callable[[str], str]`
- `proxy`: `None` (direct; environment proxies are turned off) or an `http://` or `https://` proxy URL with a
  host. `resolver(host) -> Iterable[str]` defaults to `socket.getaddrinfo`. `opener` is any object with
  `.open(req, timeout=)`, or a callable `(req, timeout=)`. When `opener` is given, `proxy` and the built-in
  redirect handler are not used, but the deadline checks still apply.
- Errors raised when the fetcher is built (module `webfetch.fetch`):
  - `bad_config`: `timeout <= 0` or `max_bytes <= 0`.
  - `proxy_unsupported`: the proxy is not an `http`/`https` URL with a host, or contains whitespace or a
    control character. `socks5h://` is one such case.
- The returned `fetch(url) -> str` raises (module `webfetch.fetch`):
  - `bad_url`:
    - not a string, empty, contains whitespace or a control character, the scheme is not `http`/`https`, the
      host or port is malformed, or there is no host. This is checked for the first URL, each redirect, and
      the final URL.
    - a redirect whose `Location` (or `URI`) is empty or blank, cannot be parsed, or has a scheme other than
      `http`/`https` (for example `file:`, `javascript:`, `data:`). This is checked before urllib handles
      the redirect.
  - `blocked_host`:
    - The host is `localhost` or `*.localhost` (a trailing dot is ignored).
    - The host is a literal IP that is blocked, or has a zone index.
    - Any resolved address is blocked, has a zone index, or cannot be parsed.

    "Blocked" means loopback, private, link-local, unspecified, multicast or reserved, with IPv4-mapped IPv6
    unwrapped. These are Python `ipaddress` flags.
  - `fetch_failed`: DNS failure (`OSError`) or no addresses; a `URLError` or `OSError` during the request.
  - `timeout`: the total deadline (`timeout` seconds from the start of `fetch`) has passed at any check
    point, or a `TimeoutError`/`socket.timeout` is raised, directly or inside `URLError`.
  - `http_error`: an `HTTPError` (non-2xx after redirects; also more than 5 redirects, and a 3xx with no
    `Location`). `details={"status", "url"}`.
  - `too_large`: `Content-Length > max_bytes`, or the body passes `max_bytes` while being read.
  - `bad_content_type`: the MIME type is missing, or is not `text/*`, `application/xhtml+xml`,
    `application/xml` or `application/json`.
- Raw exceptions that can escape: `UnicodeError` (IDNA, for example a label over 63 characters) and
  `http.client.HTTPException` (`InvalidURL` for `user:pass@host`, `IncompleteRead`, `LineTooLong`).
- On success, HTML responses (`text/html`, `application/xhtml+xml`) are filtered through `access_layer.visibility.html_visible_text` (`filter_html`) and returned as an `_HtmlVisibleText(str)` subtype carrying `hidden_count`, `unresolved_count`, and `flags`; non-HTML text types (`text/plain`, `application/xml`, `application/json`, etc.) continue using `visible_text(decoded)`. Both `doc_search` and `websearch` then run `access_layer.screening.screen_untrusted_text` (`secret_scanner` -> `prompt_injection`) before `clean_untrusted_text` and `ctx.extract`.

### `visible_text(html: str) -> str`
- Raises `ModuleError("webfetch.visible_text", "bad_html")` if `html` is not a `str`.
- Returns the normalised text (rules in section 5).

### `SearchProvider` (Protocol)
- `name: str`, `search(query: str) -> str`.

### `SEARCH_PROVIDERS: Registry[SearchProvider]`
- `Registry("search_provider")`. At import it holds one instance under `"duckduckgo"`, built with no fetcher
  and `proxy=None`.

### `DuckDuckGoHtmlProvider(fetcher=None, proxy=None)`
- `name = "duckduckgo"`, `endpoint = "https://html.duckduckgo.com/html/"`.
- `build_url(query)` returns `endpoint + "?q=" + quote_plus(query)`.
- `parse_response(text)` returns `text.strip()`. It does not pick out result items.
- `search(query)`:
  - Raises `ModuleError("webfetch.search", "bad_query")` for a non-string or blank query.
  - Uses the given `fetcher`, or builds `make_fetcher(proxy=self._proxy)` on every call.
  - Fetches `build_url(query.strip())` and returns `parse_response(...)`. Every `webfetch.fetch` error can
    pass through.

### `validate_answer(answer: Any, qtype: str, page_text: str) -> str | Decimal`
Module `webfetch.validate`.
- `bad_type`: `qtype` is not one of `address`, `amount`, `yes_no`, `text`.
- A non-string `answer` gives `not_in_page` for `address`/`amount` and `bad_answer` otherwise.
- `address`:
  - The trimmed answer must match `^0x[0-9a-fA-F]{40}$` (lower-case `0x`).
  - It must appear in `page_text`, ignoring case, with no ASCII letter or digit right before or after it.
  - It is returned trimmed, in the case the extractor gave. The page's case is not used.
  - Failures: `not_in_page`.
- `amount`:
  - Before validation, `normalize_amount_answer(answer, tokens)` strips a trailing token symbol if the trimmed reply is `<number><optional spaces><SYMBOL>` where `SYMBOL` (case-insensitive) is in `tokens` (or `default_token_list()`). Any other leading or trailing text is left untouched and fails validation.
  - The trimmed answer must match `^[0-9]+(\.[0-9]+)?$` (or comma-grouped `1,000` form, ASCII digits), be finite and be > 0.
  - It must appear in `page_text` as a whole number token. The pattern is
    `(?<![\w.,-])<amount>(?![\w-])(?!\.\w)(?!,\w)`, where `\w` is Unicode-aware (letters, any script's digits,
    `_`). So the character before it may not be a word character, `.`, `,` or `-`. The character after it may
    not be a word character or `-`, and it may not be followed by `.` or `,` and then a word character.
    Sentence punctuation after it is allowed (`"rate 5."`, `"100, plus gas"`).
  - It is returned as a `Decimal` (`"12.50"` gives `Decimal("12.50")`).
  - Failures: `not_in_page`.
- `yes_no`: `websearch` and `doc_search` validate via `validate_yes_no_with_quote(answer, page_text)` requiring
  `answer: yes|no` and a verbatim `quote:` of `10..300` characters present in the cleaned text (`no_evidence` if
  missing/not verbatim); direct `validate_answer(..., "yes_no", ...)` still accepts trimmed `"yes"` or `"no"`.
- `text`: returns `answer[:2000]`. It is not checked against the page and not tag-stripped.

### `websearch(source, type)` (`WebSearchTool`)
- Spec: class `read`, `output_trusted=False`. `source` accepts `url` or `string`. `type` accepts `string`.
- `strip_tags(text)` removes delimiter tags (`user`, `paste`, `doc`, `web`, `registry`, `choice`, `doc_N`,
  `paste_N`, `option_N`) in opening, closing, self-closing (`<doc/>`, `<doc_1 />`), and attribute
  (`<doc id=1>`, `<registry x="y">`) forms. Matching ignores case and optional inner spaces, and repeats until
  nothing changes (ordinary `<` / `>` text like `a < b and c > d`, `<3`, `x <= 5` survives). Since FIX5A it also
  removes any `<:word:anything>` form (`core/markers.py`).
- Errors (module `tool.websearch` unless noted):
  - `bad_arguments`: missing or extra keys.
  - `bad_type`: `type` is not exactly one of the four strings.
  - `bad_question`: `source` is not a string, or is blank.
  - `bad_url`:
    - The scheme is not `http`/`https`. This includes any `word:` prefix that `urlsplit` reads as a scheme,
      such as `"ETH: price?"`.
    - A URL contains whitespace or control characters.
    - The host or port is malformed, or there is no host.
    - `//host` with no scheme.
  - `wallet_data_in_question`: `0x`/`0X` + 40 hex appears in a search query, or in a URL's query string
    (raw or percent-decoded).
  - `name_in_query`: `source` carried a `<name_k>` placeholder (run-time origin check), or a contact name
    from `ctx.address_book` or a Dict `name` entry value appears as a whole word (case-insensitive) in both
    the search query / URL query string and the masked `<user>` prompt text.
  - `question_too_long`: the search query is over 300 characters (measured untrimmed).
  - `missing_context`: `fetch_url` (URL path), `search` (query path) or `extract` is `None`.
  - `bad_backend_result`: the backend returned something other than a `str`.
  - `webfetch.validate`/`not_in_page` or `bad_answer`.
  - Anything the injected callbacks raise, for example `webfetch.fetch` errors.

## 4. Data that crosses the boundary
- `ctx.fetch_url(url: str) -> str`: page text. With `make_fetcher` it has already been through
  `visible_text`.
- `ctx.search(query: str) -> str`: results text. The query is passed untrimmed.
- `ctx.extract(text: str, type: str, question: str) -> str`. `text` is the tag-stripped page. `question` is
  `""` for a URL and the query for a search.
- `ToolResult`:
  - `tool="websearch"`.
  - `value`: a `str` address, a `Decimal` amount, `"yes"`/`"no"`, or a `str` of up to 2000 characters.
  - `trusted=False`, `origins={"web"}`.
  - `meta={"source": <the original argument>, "type": <type>, "kind": "url"|"search", "source_name": <host or "web search">}` (plus `"description"` if given, and `"quote"` when `type == "yes_no"`).
- Output kinds seen by `dag/static_checks.py`: `output:websearch:address`, `output:websearch:amount`,
  `output:websearch:yes_no`. A `text` node may have no children (`text_output_used`).
- Request headers sent by `make_fetcher`:
  - `User-Agent: Mozilla/5.0 (compatible; AccessLayer/1.0)`
  - `Accept: text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.1`
  - No cookies and no `Accept-Encoding`. `Cookie` is removed from redirected requests.

## 5. Behaviour rules

### `websearch`
1. A `source` that `urlsplit` reads as `http`/`https` with a host is fetched as is (trimmed), through
   `ctx.fetch_url`, exactly once.
2. A `source` with no scheme and no netloc is sent to `ctx.search` exactly once.
3. `file:`, `ftp:`, `data:`, `javascript:` and `//host` sources raise `bad_url`.
4. `websearch("who owns 0x<40 hex>", ...)` raises `wallet_data_in_question`. So does
   `https://x/?a=%30x<40 hex>`. `https://x/token/0x<40 hex>` (in the path) is allowed.
5. `ctx.web_search` is never used. With only `web_search` set, the tool raises `missing_context`.
6. `strip_tags("<we<web>b>x</we</web>b>")` returns `"x"`.
7. Validation runs on the tag-stripped text, the same text the extractor saw.
8. The returned value is never wrapped in tags.

### `validate_answer`
9. An address on the page in another case validates, and the extractor's casing is returned.
10. An address that is the first 42 characters of a 64-hex hash is rejected.
11. An `amount` of `"10"` is rejected against a page that shows only `1000` or `10.5`.
12. An `amount` is rejected when it is only part of a larger token: `"500"` against `1,500`, `"000.50"`
    against `1,000.50`, `"50"` against `12.50`, `50,000` or `-50`, `"20"` against `ERC-20`, `"15"` against
    `2024-01-15`, `"100"` against `100USDC` or `100.000`, `"10"` after a non-ASCII digit.
13. An `amount` passes when followed by sentence punctuation (`"5"` in `"rate 5."`), when separated by spaces, NBSP, thin space, or apostrophes (e.g., `"1"` and `"500"` in `1 500` or `1'500`, which are two separate numbers), or in a range (`"20"` in `10/20`). Only commas group digits (`"1,500"`).
14. `"1e2"`, `"1,000"`, `"-5"`, `"0"` and non-ASCII digits are rejected as amounts.
15. `"  YeS \n"` becomes `"yes"`. `"yes!"` and `"true"` are rejected.

### `visible_text`
16. Everything inside `script`, `style`, `template`, `noscript`, `head`, `meta`, `link` and `base` is dropped,
    and so are comments.
17. Elements with a `hidden` attribute (any value) are dropped with their whole subtree.
18. When an attribute appears twice on one tag, the first value is used, as in HTML
    (`<p style='display:none' style=''>` is hidden).
19. Inline `style` is read as follows: `/* */` comments are removed; CSS escapes are resolved in property
    names and values (`\6e `, `\00006e`, `n\one`, `dis\play`; an invalid code point becomes U+FFFD); a value
    ending in `!important` (after escapes) wins over a later plain declaration of the same property;
    otherwise the last declaration wins. Names and values are lower-cased.
20. An element is dropped with its subtree when its style has any of these:
    - `display:none`.
    - `opacity` `<= 0.05` (a number or a `%`).
    - `font-size` `<= 0`.
    - `transform` with `scale`, `scaleX`, `scaleY` or `scale3d` at `<= 0.01` on a checked axis, or
      `translate*` moving `<= -500px` or `>= 5000px`.
    - `clip: rect(0,0,0,0)`, or `clip-path` `inset(50%|100%...)`, `circle(0...)` or `polygon(0...)`.
    - `position` absolute, fixed, relative or sticky with `left`, `top`, `right` or `bottom` `<= -500px` or
      `>= 5000px`.
    - `margin-left` or `margin-top` `<= -500px`, or `text-indent` with `|value| >= 500px`.
    - `overflow` (or `overflow-x`/`-y`) `hidden` together with `width`, `height`, `max-width` or
      `max-height` `<= 1px`.
21. Units are turned into pixels as follows: `px`, or no unit, = 1; `pt` = 1.333; `em` and `rem` = 16; `vw`,
    `vh` and `%` = 10.
22. `visibility:hidden` or `collapse` hides an element's own text and its children's text, unless a child sets
    `visibility:visible`.
23. `<br>`, `<hr>` and block elements add line breaks. `td` and `th` add a space when they close.
24. `/>` on a non-void tag is ignored: `<div style='display:none'/>X` keeps the `div` open, so `X` is hidden.
    Void tags (`img`, `br`, `input`, ...) never open an element.
25. An end tag closes the nearest open element with that name and everything opened after it, with these
    browser-like limits (walking down from the newest open element):
    - an end tag for a non-"special" element (for example `span`, `b`) is ignored if a "special" element
      (`div`, `p`, `table`, `li`, ... the HTML list in `_SPECIAL_TAGS`) is open above its match. So
      `<span style='display:none'><div></span>X` keeps `X` hidden;
    - an end tag for a special element is ignored if a scope barrier (`table`, `td`, `th`, `caption`,
      `template`, `object`, `title`, `textarea`, `html`, `applet`, `marquee`) is open above its match, except
      that `td`/`th` do not stop `table`, `tbody`, `thead`, `tfoot` or `tr` end tags and `caption` does not stop
      `table`. So `<div style='display:none'><table></div>X` keeps `X` hidden;
    - an end tag with no reachable match is ignored.
26. Implied end tags are not modelled: `<head>` without `</head>` hides the rest of the document, and
    `<p hidden>a<p>b` hides `b`. Both fail closed.
27. The output is NFKC-normalised.
28. Format characters (`Cf`) and control characters (except `\n` and `\t`) are removed, and so are variation
    selectors. U+200B, U+2028 and U+2029 become spaces.
29. Runs of spaces become one space. Spaces around newlines are removed, at most two newlines are kept in a
    row, and the result is trimmed.

### `make_fetcher`
30. With `proxy=None`, environment proxy variables are ignored. With a proxy, requests go to the proxy host.
31. Each redirect target is checked (syntax, host and DNS) before it is followed. At most 5 redirects are
    followed. `Cookie` is removed from redirected requests.
32. The final `geturl()` is checked again after the response arrives.
33. Every address the resolver returns must be allowed. One bad address blocks the fetch.
34. One deadline, `time.monotonic() + timeout`, is set when `fetch` starts. It is checked after the host
    check, before each redirect is followed, when the response arrives, and before and after each body read.
    The remaining time is passed as the connect timeout, set as `req.timeout` on redirects, and set on the
    response socket (found through `fp`/`raw`/`_sock`) before each read.
35. A single `read()` call is not interrupted at the deadline: each socket `recv` inside it is bounded by the
    time left when the call started, but one 64 KiB read can make many `recv` calls. A server that sends a
    byte just faster than that timeout keeps the fetch running until the chunk is full. A local test with a
    1 s deadline and a 40-byte body sent at 0.3 s per byte raised `timeout` only after 12 s. DNS lookups are
    not bounded either.
36. The `Content-Length` header is checked before the body is read. The body is read in chunks of up to
    64 KiB and stops at `max_bytes + 1`. A `Content-Length` that is not an integer is ignored.

## 6. Dependencies
- Depends on: `access_layer.core` (`ModuleError`, `Registry`, the `ToolResult`/`ToolSpec`/`ArgSpec`
  contracts) and the standard library (`urllib`, `http.client` through urllib, `ipaddress`, `socket`,
  `time`, `html.parser`, `unicodedata`). There are no third-party packages.
- Used by:
  - `tools/websearch.py` imports `validate_answer`.
  - `dag/static_checks.py` builds `output:websearch:<type>` kinds and stops `text` outputs from being used.
  - `tools/send.py`, `swap_and_send.py`, `swap.py`, `approve.py`, `permit.py` and `math.py` accept
    websearch output kinds.
  - `access_layer.app.AppSession` wires `ctx.fetch_url` to `make_fetcher()` and `ctx.search` to the
    `duckduckgo` provider by default. `access_layer.runner` leaves both callbacks unset unless a caller injects
    them; other hosts must wire the callbacks themselves.

## 7. Configuration it reads
- `WebSearchTool` reads `ToolContext.fetch_url`, `search`, and `extract`; it also uses `tokens` for amount
  validation and `config["_injection_classifier"]` / `config["_screening_warn"]` for untrusted-text screening.
  It does not read `policy`, `account`, or the legacy `web_search` callback.
- `make_fetcher` arguments: `proxy`, `timeout`, `max_bytes`, `resolver`, `opener`. Environment: when a proxy is
  given, urllib's `proxy_bypass` still reads `no_proxy` and, on Windows, the registry `ProxyOverride`.
- No `PolicyConfig` fields.

## 8. Known limits and open questions

### Status of the findings in `docs/review/webfetch.md` (checked against the code, not the fix spec)
Fixed:
- "Hidden text becomes visible through `/>` on a non-void tag or an end tag that browsers ignore": fixed (FIX1
  F2). Both review inputs now give empty output; rules 24 and 25. Tested in
  `test_visible_text_drops_hidden_content` and `test_visible_text_unclosed_self_closing_non_void_keeps_hiding`.
- "Inline CSS is not read the way browsers read it: `!important`, escapes and duplicate `style` attributes":
  fixed (FIX1 F9); rules 18 and 19. Tested in `test_visible_text_drops_hidden_content` and
  `test_visible_text_important_and_duplicate_style_precedence`. Values with `calc()` or `var()` are still not
  understood (see below).

Partly fixed:
- "An amount 'appears verbatim' when it is only the tail of a larger number, a date or a name" (FIX1 F6): the
  comma, dot, hyphen, letter and date cases are now rejected (rule 12). Still accepted: numbers grouped with a
  space or an apostrophe (`"500"` in `1 500` or `1'500`), ranges (`10/20`), and an amount before sentence
  punctuation, which is deliberate: `docs/surfaced/WP2.md` #11; `docs/DECISIONS_NEEDED.md` G5.
- "The timeout limits each socket read, not the whole fetch" (FIX1 F10): a total deadline now exists (rule 34),
  but one read call can still overrun it many times over (rule 35), and DNS is not bounded:
  `docs/surfaced/WP2.md` #13; `docs/DECISIONS_NEEDED.md` G7. The test
  `test_fetcher_total_timeout_bounds_trickle_and_redirects` uses a fake whose `read` returns at once, so it
  cannot catch the single-read overrun.
- "Many common ways to hide content are kept, and the docstring does not list them": the docstring now lists
  them; the behaviour is unchanged (`<dialog>DLG</dialog>` and `opacity:calc(0)` still show their text):
  `docs/surfaced/WP2.md` #12; `docs/DECISIONS_NEEDED.md` G6.
- "`visible_text` hides more than a browser in some cases": unchanged in behaviour, but the docstring now says
  implied end tags fail closed (rule 26). The thresholds (`-500`/`5000` px, `<= 0.05` opacity, unit factors)
  are still not surfaced.
- "Unsurfaced choices in `fetch.py`": the redirect codes are now surfaced (`docs/surfaced/WP2.md` #15). The
  other choices (accepted MIME types, missing `Content-Type` rejected, charset fallback, invalid
  `Content-Length` ignored, `visible_text` also applied to `text/plain` and JSON, `proxy` ignored when an
  `opener` is injected) are unchanged and not surfaced.
- "Tests miss several behaviours, and some test the implementation rather than the spec": most listed cases are
  now tested (both structural bypasses, `!important`, escapes, duplicate attributes, `visibility:collapse`,
  overflow/width, `clip-path`, `margin-top`, positive offsets, `http_error`, `fetch_failed`, `bad_config`,
  `Content-Length`, `bad_backend_result`, `text` end to end, IPv6 unique-local, redirects through the real
  opener chain, proxy routing), and private helpers are no longer imported (the test only monkeypatches
  `fetch.time`). Still untested: numeric host forms (`2130706433`, `0x7f000001`, `127.1`) with the default
  resolver, and the single-read overrun above.

Still open (confirmed by running or reading the code):
- "The host check and the connection resolve DNS separately (DNS rebinding)": `docs/surfaced/WP2.md` #6;
  `docs/DECISIONS_NEEDED.md` #12.
- "`websearch` leaves all host blocking to whatever callable is put in `ctx.fetch_url`, and nothing wires
  `make_fetcher`": `docs/DECISIONS_NEEDED.md` F24.
- "The extractor's NFKC-normalised view can differ from what the page shows": `<p>10² USDC</p>` still gives
  `102 USDC`.
- "Some inputs raise exceptions that are not `ModuleError`": a 70-character label raises
  `UnicodeEncodeError`; an `IncompleteRead` from the opener escapes.
- "The host is checked with one URL parser and connected with another; URLs with userinfo are accepted":
  `http://127.0.0.1@example.com/` still reaches the opener.
- "Shared address space and future special ranges are not blocked": `100.64.0.1` is allowed.
- "The `text` answer is neither tag-stripped nor checked against the page".
- "`strip_tags` misses delimiter tags with attributes or a misplaced slash": `<web id=1>`, `< /web>` and
  `<web/>` survive.
- "The proxy setting can be bypassed quietly, and the default search provider never uses it".
- "The keyless search provider returns the whole results page, not results": `docs/surfaced/WP2.md` #7;
  `docs/DECISIONS_NEEDED.md` #11.
- "Small unsurfaced choices in `websearch.py`" (untrimmed query, transaction hashes rejected as
  `wallet_data_in_question`, `bad_backend_result`, validation errors under `webfetch.validate`).

### Other limits and open questions
- In SVG or MathML, `/>` really closes an element, but the parser keeps it open, so text after a self-closed
  hidden `<svg .../>` is dropped (fails closed).
- Colon questions are rejected as `bad_url`: `docs/surfaced/WP2.md` #3; `docs/DECISIONS_NEEDED.md` #8.
- Resolved design decisions (FIX16 Item F — closed, not to be reopened): addresses in a URL path/fragment (e.g. token contract lookups) are allowed; un-comma'd numbers (`1,000`) and scientific notation remain fail-closed (`not_in_page`); proxy configuration stays code-only (not exposed in web settings); and document addresses remain validated by format + source presence rather than EIP-55 checksum.
- `yes_no` answers now require a verbatim `10..300`-char `quote:` from the cleaned source (`validate_yes_no_with_quote`), attached to branch summaries instead of auto-approving; `text` answers remain isolated from downstream nodes (`text_output_used`).
- Out of date in the surfaced and decision files:
  - `docs/surfaced/WP2.md` #10.3 and `docs/DECISIONS_NEEDED.md` #17 say `-50` on a page satisfies `50`. The
    code now rejects it (rule 12).
  - `docs/surfaced/WP2.md` #1 (static checks now isolate `text` outputs), #2.3 (WP3 now lets
    `output:websearch:address` feed `send`), and #9, #14, #15 (tests were not run): the full suite now runs
    and passes (374 tests, 93 in `tests/test_websearch.py`).
- `ctx.web_search` is legacy and unused: `docs/surfaced/WP2.md` #2.

## 9. How to test it alone
- Test file: `tests/test_websearch.py` (93 tests). Run `.venv/Scripts/python.exe -m pytest -q
  tests/test_websearch.py` from `code/`.
- Fakes in that file:
  - `_FakeResponse(body, content_type, url, headers, code, msg)`: has `read(n)`, `geturl()`, `headers` and is
    a context manager.
  - `_FakeHeaders`: a case-insensitive `get`.
  - `_RecordingOpener(response_fn)`: records each `Request`.
  - Inject `resolver=lambda host: [...]` and `opener=...` into `make_fetcher` so no DNS or socket is used.
  - To run the real opener chain (redirects, proxy routing), the tests monkeypatch
    `urllib.request.HTTPHandler.http_open`. To test the deadline, they monkeypatch `fetch.time.monotonic`.
- For the tool, build `ToolContext(fetch_url=..., search=..., extract=...)` with plain lambdas.
  `validate_answer` and `visible_text` are pure functions.
- `SAVED_DDG_HTML` is a saved sample results page for `DuckDuckGoHtmlProvider`.
- The tests never use real DNS, a real socket or a real proxy.
