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
| `websearch(question)` | read | backend injected via `ToolContext.web_search`; fails closed with none |
| `ask_user(question)` | read | UI callback |
| `send`, `swap`, `swap_and_send`, `approve`, `permit` | sign | build a `SignRequest`, never sign |

Accepted argument kinds per position (addendum 7.3) are in each tool's `spec.args[i].accepted`.

## Run

```
uv venv .venv --python 3.13
uv pip install -p .venv -r requirements.txt
.venv/Scripts/python.exe -m pytest -q
```

Bridge and page (needs Anvil and a browser wallet; see `docs/bridge_protocol.md`):

```
.venv/Scripts/python.exe -m access_layer.bridge     # prints the page URL with the session token
cd web && npm install && npm run dev                 # http://127.0.0.1:5173
```
