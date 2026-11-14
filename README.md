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
| `doc_search(source, type, description)` | read | extracts typed answers from attached pastes/docs via `ToolContext.extract`; untrusted |
| `ask_user(question)` | read | UI callback |
| `send`, `swap`, `swap_and_send`, `approve`, `permit` | sign | build a `SignRequest`, never sign |

Accepted argument kinds per position (addendum 7.3) are in each tool's `spec.args[i].accepted`.

## Who sees what, and what happens if it fails

| Component | What it sees | What happens if it fails |
|---|---|---|
| **Local model (`llm`)** | Masked user prompt (`<name_1>`, `<paste_1>`, `<doc_1>`), manifest summaries, and (when acting as extractor) raw attachment text and fetched visible web text inside a single extraction call. | If local planning fails and `cloud_llm` is configured, falls back to `cloud_llm`; if extraction fails, `doc_search`/`websearch` raises `ModuleError` (`not_in_source`, `bad_backend_result`, or request error) and aborts the run before any signing. |
| **Cloud model (`cloud_llm`, optional)** | Masked user prompt and placeholder manifest types/counts only — never address-book values, wallet addresses, raw pasted text, document text, or web page text. Used for planning at or above `cloud_threshold` or on local planner failure. | Run fails with planner `ModuleError` (`status` phase `error`); nothing is checked, fetched, or signed. |
| **Search provider (`webfetch`)** | Only the redacted `websearch` query string (no addresses, private contacts, or attachment text). | `websearch` fails closed with `ModuleError` (`fetch_failed` / `no_results` / etc.); the DAG aborts safely. |
| **Fetched site (`webfetch`)** | Direct HTTP/HTTPS `GET` for the URL chosen by search (no cookies, no custom secrets, SSRF loopback/private IP blocking). | Blocked or unreachable sites fail closed in `webfetch`/`websearch`; the DAG aborts safely. |
| **RPC (`http://127.0.0.1:8545`)** | Read-only JSON-RPC calls (`eth_chainId`, balances, allowances, token metadata, simulation/gas); never holds keys or receives private attachments. | Startup or run fails closed (`rpc_unreachable` or tool error) before any `SignRequest` reaches the wallet. |

**`allow_remote_extractor` trade-off:** By default (`allow_remote_extractor: false`), `AppSession` enforces the extractor locality rule and refuses (`extractor_not_local`) any prompt with attachments or any DAG containing `websearch`/`doc_search` unless `llm.base_url` is a loopback address (`127.0.0.1`, `localhost`, `[::1]`). Setting `allow_remote_extractor: true` permits a remote endpoint configured in `llm` to act as the extractor, which sends **raw attachment text and fetched web text outside the machine**.

## Run

```
uv venv .venv --python 3.13
uv pip install -p .venv -r requirements.txt
.venv/Scripts/python.exe -m pytest -q
```

App, bridge, and page (needs Anvil and a browser wallet; see `docs/bridge_protocol.md`):

```
.venv/Scripts/python.exe -m access_layer.app --settings examples/app_settings.json
cd web && npm install && npm run dev                 # http://127.0.0.1:5173
```
