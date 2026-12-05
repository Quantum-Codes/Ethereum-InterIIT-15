# WP2: websearch tool and web fetching

Read `docs/specs/COMMON.md` first. Surfaced file: `docs/surfaced/WP2.md`.

## Files you own
- `src/access_layer/tools/websearch.py` (rewrite)
- `src/access_layer/webfetch/` (new package: `__init__.py`, `fetch.py`, `visible_text.py`, `search.py`, `validate.py`)
- `tests/pytest/test_websearch.py` (new). Remove the old websearch test from `tests/pytest/test_read_tools.py` ONLY (you may
  delete that one test function there and nothing else in that file).

Reference only, do not import from it: `reference_experiments/Code Experiments/hidden_text_filter.py` is the
team's earlier prototype for hidden-HTML filtering. Read it for the rules it applies.

## Known defect to fix
The current tool returns `<web>yes</web>`, which never equals `'yes'`, so a condition on a web answer can
never be true.

## Decided behaviour

### Tool signature
`websearch(source, type)`, class `read`, `output_trusted=False`.
- `source`: accepted kinds `url` (a `<url_i>` placeholder) or `string` (a quoted question; placeholders
  inside the string are allowed and are substituted by the executor before the tool runs).
- `type`: accepted kind `string`, and the value must be exactly one of `address`, `amount`, `yes_no`, `text`.
  Anything else: `ModuleError("tool.websearch", "bad_type")`.
- If `source` came in as a URL it is FETCHED (exactly that URL). Otherwise it is a SEARCH-ENGINE query.
  Decide by the value: a string that parses as an absolute `http://` or `https://` URL with a host is a URL.
  Any other scheme (file, ftp, data, javascript) is rejected: `bad_url`.

### Pipeline inside the tool
1. Get text: `ctx.fetch_url(url)` for a URL, `ctx.search(query)` for a question. If the needed callback is
   `None`, fail closed: `missing_context`. One call per node, never a loop.
2. The text is untrusted. Strip the tags `<user>`, `<paste>`, `<doc>`, `<web>` (and closing forms) from it,
   repeating until the text stops changing.
3. Ask the extractor: `ctx.extract(text, type, question)` where `question` is the original question, or
   `""` for a URL. The extractor is a small local model supplied by the caller; it has no tools. If
   `ctx.extract` is `None`: `missing_context`.
4. Validate the extractor's answer in code (`webfetch/validate.py`). The answer is used only if it passes:
   - `address`: matches `0x` + 40 hex digits AND that exact address (case-insensitive) appears verbatim in
     the text from step 2. Otherwise `not_in_page`.
   - `amount`: a plain positive decimal number AND that number appears verbatim in the text. Otherwise
     `not_in_page`.
   - `yes_no`: after trimming and lower-casing, exactly `yes` or `no`. Otherwise `bad_answer`.
   - `text`: any string, cut to 2000 characters. It is display-only (the static checks stop it feeding any
     other node; you do not enforce that here).
5. Return `ToolResult(value=<bare validated value>, trusted=False, origins={"web"},
   meta={"source", "type", "kind": "url"|"search"})`. The value is NOT wrapped in tags.
   `address` returns the address string, `amount` a `Decimal`, `yes_no` the string, `text` the string.

### Query hygiene (search-engine path)
The query must be non-empty, at most 300 characters, and must not contain a 40-hex-digit address
(`wallet_data_in_question`). The same address check applies to a URL's query string.

### `webfetch/fetch.py`
`make_fetcher(proxy: Optional[str] = None, timeout=15, max_bytes=2_000_000) -> Callable[[str], str]`
- One HTTPS/HTTP GET, no cookies, a generic User-Agent, redirects followed only to `http`/`https`.
- Refuse hosts that resolve to loopback, private or link-local addresses (`blocked_host`), so a web page
  cannot make the tool read the local bridge or settings API.
- Size limit, timeout, non-text content type -> distinct error codes.
- `proxy`: Tor is an OPTIONAL setting, direct is the default. If a proxy is given, use it; if the standard
  library cannot speak that proxy type, raise `proxy_unsupported` and surface it. Do not add dependencies
  without surfacing.
- Returns the page passed through `visible_text`.

### `webfetch/visible_text.py`
`visible_text(html: str) -> str`: drop content a reader would not see: `script`, `style`, `template`,
`noscript`, HTML comments, elements with the `hidden` attribute, and elements whose inline style has
`display:none`, `visibility:hidden`, `opacity:0`, `font-size:0`, or off-screen positioning. Use the standard
library HTML parser. State clearly in the module docstring what it does NOT catch (external stylesheets,
class-based hiding, same-colour text).

### `webfetch/search.py`
A `SearchProvider` protocol (`name`, `search(query) -> str`), a registry of providers, and one default that
needs no API key. Its endpoint and parsing live in one small class so it can be swapped. If you are not
certain of a keyless provider's current response format, implement the provider interface and a clearly
marked default, write tests against a saved sample response, and surface the uncertainty.

## Tests
URL vs question routing; scheme rejection; each `type` with a passing and a failing extractor answer;
address not in page; tag stripping to a fixed point (`<we<web>b>`); missing callbacks fail closed; query
with an address rejected; `visible_text` for each hiding rule; fetcher refusing loopback and private hosts
(no real network: inject the resolver/opener).
