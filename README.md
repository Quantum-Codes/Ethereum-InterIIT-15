# Access layer: LLM to Ethereum extension wallet

Natural-language request -> validated, user-approved signing. Design: `../Solution breakdown.md`;
interfaces: `../Interface spec addendum.md` (wins on conflicts).

**Eligibility rule enforced by the code layout:** Python never signs and never holds a key. Sign tools
only build an unsigned `SignRequest` (transaction or EIP-712 typed data). It travels over a
127.0.0.1-only WebSocket to a local page, and the user's extension wallet (EIP-6963 + wagmi) signs.

## Layout

```
src/access_layer/
  core/        shared contracts only: ModuleError, Registry, ToolSpec/ToolResult/SignRequest/ToolContext,
               token list, JSON-RPC client (Anvil by default), minimal ABI encoding
  tools/       one file per tool, common interface in base.py, self-registering in TOOLS
  bridge/      local WebSocket server (session token + Origin check)
  dag/         DAG parser, static checks (6.7), modified Kahn scheduler (7.1), executor (7.2)
  visibility/  static visibility filter for PDF and HTML untrusted text
  screening/   secret scanner, prompt-injection screener, and placeholder validator adapters
web/           Vite page: wagmi + EIP-6963, shows each request, calls the wallet, returns hash + receipt
tests/         one test file per module
docs/          bridge message format
reference_experiments/   the team's earlier prototypes (read-only reference)
```

## Module rules

- Every module has a typed contract (pydantic models in `core/contracts.py` or its own `models.py`).
- Implementations are looked up by name in a `Registry`; swap one with
  `TOOLS.register("get_bal", replace=True)(MyTool())`. Nothing imports another module's internals.
- Every failure is a `ModuleError(module, code, message, details)`; `module` names who raised it
  (`tool.swap`, `dag.static_checks`, `bridge`, `core.tokens`, ...).
- Tools get everything through `ToolContext` (rpc, account, token list, address book, callbacks), so
  each can be tested and benchmarked alone with `FakeRpc`.

## Tools

| Tool | Class | Notes |
|---|---|---|
| `get_bal(token)` | read | ETH via `eth_getBalance`, ERC-20 via `balanceOf` |
| `get_exchange_Rate(base, quote)` | read | on-chain Uniswap V2 `getAmountsOut`; untrusted |
| `check_registry(name)` | read | local address book; trusted |
| `ens_resolve(ens)` | read | on-chain registry; ASCII names only; untrusted |
| `math(expression)` | compute | regex-grammar parser, one operator, `math` and `cond` modes, no `eval` |
| `websearch(query, type, description)` | read | searches the web via `ToolContext.search`, fetches pages via `ToolContext.fetch_url`, extracts via `ToolContext.extract`; untrusted |
| `doc_search(source, type, description)` | read | extracts typed answers from attached docs via `ToolContext.extract`; untrusted |
| `ask_user(question)` | read | UI callback |
| `send`, `swap`, `swap_and_send`, `approve`, `permit` | sign | build a `SignRequest`, never sign |

Accepted argument kinds per position (addendum 7.3) are in each tool's `spec.args[i].accepted`.

## Who sees what, and what happens if it fails

| Component | What it sees | What happens if it fails |
|---|---|---|
| **Local model (`llm`)** | Masked user prompt (`<name_1>`, `<doc_1>`), manifest summaries, and (when acting as extractor) raw document text and fetched visible web text inside a single extraction call. | If local planning fails and `cloud_llm` is configured, falls back to `cloud_llm`; if extraction fails, `doc_search`/`websearch` raises `ModuleError` (`not_in_source`, `bad_backend_result`, or request error) and aborts the run before any signing. |
| **Cloud model (`cloud_llm`, optional — planning)** | Masked user prompt and placeholder manifest types/counts only — never address-book values, wallet addresses, document text, or web page text. Used for planning at or above `cloud_threshold` or on local planner failure. | Run fails with planner `ModuleError` (`status` phase `error`); nothing is checked, fetched, or signed. |
| **Cloud model (`cloud_llm`, optional — per-request reader opt-in)** | Default off; only when you switch *"Read documents and web pages with"* to *"Cloud model"* for a single request (resets to local after the run and on page reload), `cloud_llm` also receives the visible text of attached documents and fetched web pages for that request **after** visibility filtering, secret masking, and injection screening, plus the masked user prompt if planning uses `cloud_llm`. | If `cloud_llm` is not configured, the run refuses to start (`cloud_reader_unavailable`); if extraction fails mid-run, `doc_search`/`websearch` fails closed before any signing. |
| **Search provider (`webfetch`)** | Only the redacted `websearch` query string (no addresses, private contacts, or attachment text). | `websearch` fails closed with `ModuleError` (`fetch_failed` / `no_results` / etc.); the DAG aborts safely. |
| **Fetched site (`webfetch`)** | Direct HTTP/HTTPS `GET` for the URL chosen by search (no cookies, no custom secrets, SSRF loopback/private IP blocking). | Blocked or unreachable sites fail closed in `webfetch`/`websearch`; the DAG aborts safely. |
| **RPC (`http://127.0.0.1:8545`)** | Read-only JSON-RPC calls (`eth_chainId`, balances, allowances, token metadata, simulation/gas); never holds keys or receives private attachments. | Startup or run fails closed (`rpc_unreachable` or tool error) before any `SignRequest` reaches the wallet. |

After any run finishes, expand the **"What left this computer"** panel below the result or error card on the browser page to inspect the exact masked requests and hosts sent off-machine (or confirm that only your computer's local model ran).

**`allow_remote_extractor` trade-off:** By default (`allow_remote_extractor: false`), `AppSession` emits a non-blocking `"extractor_not_local"` warning on any prompt with attachments or any DAG containing `websearch`/`doc_search` unless `llm.base_url` is a loopback address (`127.0.0.1`, `localhost`, `[::1]`). Setting `allow_remote_extractor: true` silences that warning when using a remote endpoint configured in `llm` as the extractor, which sends **raw document text and fetched web text outside the machine**.

**`injection_classifier` (optional):** App settings accept an optional local directory path (`"injection_classifier"`). When set, `access_layer.screening` loads the local DeBERTa model offline (`local_files_only=True`; never downloads at runtime, and `torch`/`transformers` are not required unless set). When unset, deterministic screening checks still run and each run emits the non-blocking warning `"injection_classifier_off"`.

**Screening pipeline:** Requests, `<paste>` blocks, clarification answers (`[clarification N]` on `ambiguous_prompt`, up to 2 rounds per run), attached documents, and fetched web pages flow through `visibility -> secret_scanner -> prompt_injection` (`secret_in_request`, `secret_removed`, `injection_blocked`, `suspicious_text_removed`), log formatting installs `RedactingFormatter`, and planner DAG outputs pass `placeholder_validator` (`placeholder_malformed`) before `check_dag`.

## Document attachments & PDF visibility filtering

Prompts may attach plain-text formats (`text/plain`, `text/markdown`, `text/csv`, strictly UTF-8 decoded) and `application/pdf` files (2 MB bridge payload limit; up to 30 pages in the app and 50 MB in the filter). PDF attachments are capped at 30 pages and refused (never truncated) if longer. In the team's measurement across 60 documents, extraction accuracy was about 80–90% under 50 pages and fell to about 70% above 50 pages, so the cap is set at 30 pages. PDFs are filtered statically through `access_layer.visibility.pdf_visible_text`, which keeps only **VISIBLE** text (text a human reading the rendered page would see) and drops both **HIDDEN** text (invisible render mode `Tr 3`, transparent text, tiny font `<= 2 pt`, off-page text, text `>= 90%` covered by a later opaque axis-aligned rectangle, foreground ~ background colour contrast `< 1.25`, hidden OCG layers, Unicode tag smuggling / invisible chars) and **UNRESOLVED** text (partially covered `30-90%`, covered by a later non-rectangular shape `covered_by_non_rect_shape`, overlapping any raster image or earlier non-rectangular fill `unknown_background`, annotations, form-field values, embedded files, image-only pages). Hidden and unresolved text is never sent to the LLM; non-blocking `hidden_text_ignored` / `unclear_text_ignored` warnings are emitted on the `tagging` status instead, and an encrypted, oversized, >30-page, unreadable, or visible-text-free PDF fails closed (`pdf_too_many_pages` / `pdf_rejected` / `pdf_unreadable` / `pdf_no_visible_text`).

**What the PDF filter does not cover** (from [pdf_visibility_filter.py](src/access_layer/visibility/pdf_visibility_filter.py); see also [docs/modules/visibility.md](docs/modules/visibility.md)):
- No OCR: image-only pages are flagged `image_only_page` (`pdf_no_visible_text` if nothing else is visible) and text inside images is not read.
- Clipping paths, soft masks, blend modes, and patterns/gradients as backgrounds.
- Text covered by an image drawn later (images have no paint-order index in this pass).
- Multi-column reading order is approximate (lines are rebuilt by position).
- OCR-layer text (invisible render mode `Tr 3` over a scan) is treated as hidden by default (`trust_ocr_layer=False`).
- Text/markdown/CSV hidden-text filtering is out of scope here.

## Run

```
uv venv .venv --python 3.13
uv pip install -p .venv -r requirements.txt
.venv/Scripts/python.exe -m pytest -q
```

App, bridge, and page (needs Anvil and a browser wallet; see `docs/bridge_protocol.md`):

Start these in order, each in its own terminal, from this folder (PowerShell):

```
~/.foundry/bin/anvil.exe                                   # 1. local chain on 127.0.0.1:8545
npm --prefix web install; npm --prefix web run dev         # 2. page dev server on 127.0.0.1:5173
$env:PYTHONPATH = "src"; .venv/Scripts/python.exe -m access_layer.app --settings examples/app_settings.json   # 3. app
```

- The package is not installed into the environment, so `PYTHONPATH` must point at `src` (the tests get
  this from `pytest.ini`). Without it the app fails with "No module named 'access_layer'".
- The app prints `Open wallet bridge page: http://...:5173/#token=...&port=...`. Open THAT address. The
  bare `http://127.0.0.1:5173` shows "Missing token in URL" and stays disabled. The token changes on
  every start, and the app waits 300 seconds for the wallet to connect before giving up.
- `examples/app_settings.json` runs only a local model at `http://127.0.0.1:8080/v1` with no cloud calls.
  To add a cloud model, add a `cloud_llm` block (and optional `cloud_threshold`, `cloud_planner_ask`, default `true`) to your settings or pass
  `--settings examples/app_settings.cloud.json`, and set `ACCESS_LAYER_LLM_API_KEY` in the environment
  (otherwise the app refuses to start with `missing_api_key`). When a cloud model is configured, it
  receives only placeholder-masked requests and attachment manifests if a plan passes `cloud_threshold`
  (or the local planner fails — asking once per run via an in-page `"Approve"`/`"Deny"` confirmation while
  `cloud_planner_ask` is `true`), and receives filtered document/web text only on requests where you turn on
  the per-request Cloud reader option in the page. Both `llm` and `cloud_llm` settings accept an optional
  `timeout_seconds` (number from 5 to 900; default 180 for `llm`, 60 for `cloud_llm`) limiting each model HTTP call.
- Policy files (`examples/send_eth/policy.json`) support `max_permit_deadline_seconds` (integer in
  `60..31536000`, default `86400` = 24 hours). Policy rejects EIP-2612 `permit` deadlines and
  Permit2 `expiration`/`sigDeadline` values in the past or more than `max_permit_deadline_seconds`
  ahead (`bad_deadline`). The tools themselves build permits with `PERMIT_DEADLINE_SECONDS` (`1800`
  seconds = 30 minutes), so the app refuses to start (`bad_settings`) if `max_permit_deadline_seconds`
  is configured below `1800`.
