# Module Documentation: `runner` (`src/access_layer/runner`)

## 1. Purpose
`access_layer.runner` provides the developer CLI runner (`python -m access_layer.runner`) for executing one hand-written DAG end-to-end against a local JSON-RPC node (such as Anvil) and a real browser extension wallet over the local WebSocket bridge (`access_layer.bridge`). It loads and validates input files, verifies loopback RPC connectivity, waits for a wallet `hello`, executes `run_dag` with terminal `approve`/`ask_user`/`choose` callbacks, prints per-node outcomes and a final summary table, and always forgets the run and stops the bridge on exit.

## 2. Files
- `src/access_layer/runner/__init__.py`: Re-exports `LoadedInputs`, `RunnerResult`, `check_rpc_chain_id`, `load_address_book_file`, `load_attachments_file`, `load_dag_file`, `load_dict_file`, `load_inputs`, `load_policy_file`, `run_flow`, and `validate_local_rpc_url`.
- `src/access_layer/runner/__main__.py`: CLI entrypoint parsing `--dag`, `--dict`, `--address-book`, `--policy`, optional `--attachments`, `--rpc`, and `--connect-timeout`, wiring `HttpRpcClient`, `BridgeServer`, and `BridgeSubmitter`, and calling `run_flow`.
- `src/access_layer/runner/run.py`: Core file loaders, loopback RPC URL validator, `eth_chainId` check, injectable-I/O `run_flow` orchestrator, and report printer.
- `examples/send_eth/dag.yaml`, `dict.json`, `address_book.json`, `policy.json`: Hand-written example inputs for `"send 0.1 ETH to Alice"`.

## 3. Public Interface

### `run.py`
- `LoadedInputs(nodes: list[Node], dict_entries: list[DictEntry], address_book: dict[str, str], policy: PolicyConfig, attachments: dict[str, str] = {})`
- `RunnerResult(exit_code: int, report: RunReport, chain_id: int, account: str)`
- `load_dag_file(path: str | Path) -> list[Node]`
- `load_dict_file(path: str | Path) -> list[DictEntry]`
- `load_address_book_file(path: str | Path) -> dict[str, str]`
- `load_policy_file(path: str | Path) -> PolicyConfig`
- `load_attachments_file(path: str | Path) -> dict[str, str]`
- `load_inputs(dag_path, dict_path, address_book_path, policy_path, attachments_path=None) -> LoadedInputs`
  - Raises `ModuleError("runner", "bad_input_file", ..., {"file": ...})` on missing/unreadable files, JSON/YAML parse errors, unknown keys in `dict.json` or `policy.json`, missing `origins` in `dict.json`, non-string keys/values in `attachments.json`, duplicate placeholders or case-colliding address book names, or model validation failures.
- `validate_local_rpc_url(url: str) -> str`
  - Raises `ModuleError("runner", "rpc_not_local")` unless `url` is an `http`/`https` URL without userinfo targeting `127.0.0.1`, `localhost`, or `[::1]`.
- `check_rpc_chain_id(rpc: RpcClient) -> int`
  - Calls `eth_chainId` on `rpc` and returns the positive integer chain ID.
  - Raises `ModuleError("runner", "rpc_unreachable")` if `rpc.call` fails or returns a non-hex/non-positive result.
- `run_flow(nodes, dict_entries, address_book, policy, *, rpc, bridge, attachments=None, extract=None, read_line=None, write_line=None, connect_timeout=300.0, run_id=None) -> RunnerResult`
  - Raises `ModuleError("runner", "bad_config")` if `connect_timeout` is invalid/non-positive or `run_id` is empty or mismatches `bridge.run_id`.
  - Raises `ModuleError("runner", "rpc_unreachable")` if `eth_chainId` fails.
  - Raises `ModuleError("runner", "wallet_not_connected")` if `bridge.wait_connected(timeout=connect_timeout)` times out (`bridge.not_connected`) or returns an empty/invalid account address.
  - Raises `ModuleError("runner", "chain_mismatch")` (showing both chain IDs) if `bridge.chain_id != rpc_chain_id`.
  - Propagates pre-execution `ModuleError` from `run_dag` (`check_dag` / `preflight`), while always forgetting the run and stopping `bridge` in `finally`.

### `__main__.py`
- `main(argv: list[str] | None = None) -> int`: Parses CLI flags, wires real components, catches `ModuleError` and `KeyboardInterrupt` (printing to `stderr` and returning `1`), and returns `result.exit_code`.

## 4. Data That Crosses the Boundary
- **DAG YAML (`--dag`)**: Parsed via `access_layer.dag.parse_dag`.
- **Dict JSON (`--dict`)**: JSON array of `DictEntry` objects (`{"placeholder": str, "value": Any, "origins": list[str]}` or legacy `"origin"`).
- **Address book JSON (`--address-book`)**: JSON object mapping non-empty contact name `str` to `0x` + 40 hex address `str` (matching `ToolContext.address_book`).
- **Policy JSON (`--policy`)**: JSON object matching `PolicyConfig` fields (`caps`, `auto_approve_limit`, `slippage_default_bps`, `slippage_max_bps`, `enabled_tools`, `max_permit_deadline_seconds`; default `86400`, valid range `60..31536000`), with unknown keys rejected. `access_layer.app` additionally requires the configured maximum to be at least the tools' `1800`-second permit deadline.
- **Optional Attachments JSON (`--attachments`)**: JSON object mapping placeholder IDs to raw text (e.g. `{"<doc_1>": "..."}`), passed to `ToolContext.attachments` and `check_dag(..., attachments=...)`.
- **Injectable extractor (`extract`)**: Optional test/caller callback passed into `ToolContext.extract` (defaults to `None` so `doc_search` fails closed with `missing_context` unless supplied).
- **Injectable terminal I/O**: `read_line: Callable[[], str]` and `write_line: Callable[[str], None]`.
- **Bridge adapter**: Expects `start()`, `wait_connected(timeout) -> str`, `chain_id -> int | None`, `submit(node_id, sign_request) -> dict`, `stop()`, plus `page_url()` / `forget_run(run_id)` directly or on `.server`.

## 5. Behaviour Rules
1. Validates all four input files fail-closed before touching RPC or starting the bridge (`bad_input_file`).
2. Rejects any non-loopback `--rpc` URL (`rpc_not_local`) and verifies `eth_chainId` (`rpc_unreachable`) before starting the bridge.
3. Starts `BridgeServer` (`127.0.0.1` only via `BridgeSubmitter`), prints `page_url()` and `npm run dev` instructions via `write_line`, and waits at most `connect_timeout` seconds for a valid `hello` (`wallet_not_connected`).
4. Enforces `bridge.chain_id == rpc_chain_id` (`chain_mismatch`) and sets `ToolContext.account` strictly from the wallet's `hello` address; `fetch_url` and `search` remain `None`, and `extract` remains `None` unless injected by the caller (`doc_search` fails with `missing_context` otherwise).
5. Calls `run_dag` with default `check=True` (which calls `check_dag(..., attachments=set(ctx.attachments))`) and `verify_receipt=True`.
6. Prints the full approval summary (`title`, every line including `[UNTRUSTED]`, `sources`, `authorises`) and prompts `Approve? [y/N]`; only stripped case-insensitive `"y"` or `"yes"` approves, while anything else, `EOFError`, or `KeyboardInterrupt` denies.
7. Prints a line when a signing step is auto-approved (`display["summary"]["auto_approved"] == True`), without adding any runner-side auto-approval rule.
8. Prints one line per node in execution order (plus any strays) with `id`, `tool`, `status`, output or error (`module.code: message`), and for signing nodes `tx_hash` and `receipt_check`, followed by a summary table.
9. Exits `0` only if the run completed without `cancelled`, `errors`, `"failed"`, or `"denied"` (branch-skipped `"stray"` nodes do not fail a run); exits `1` otherwise.
10. Always calls `forget_run(run_id)` and `stop()` on the bridge in a `finally` block, including on errors and Ctrl-C.

## 6. Dependencies
- **Depends on**:
  - `access_layer.core`: `HttpRpcClient`, `ModuleError`, `PolicyConfig`, `RpcClient`, `SignRequest`, `ToolContext`, `default_token_list`, `core.abi.check_address`, `core.rpc.DEFAULT_RPC_URL`
  - `access_layer.dag`: `DictEntry`, `Node`, `RunReport`, `parse_call`, `parse_dag`, `run_dag`
  - `access_layer.bridge` (`__main__.py` only): `BridgeServer`, `BridgeSubmitter`
  - Standard library (`argparse`, `dataclasses`, `json`, `math`, `pathlib`, `sys`, `typing`, `urllib.parse`, `uuid`) and `pydantic.ValidationError`
- **Depended on by**:
  - Developer CLI runs (`python -m access_layer.runner ...`) and `tests/test_runner.py`.

## 7. Configuration Read
- CLI flags: `--dag`, `--dict`, `--address-book`, `--policy`, optional `--attachments`, `--rpc` (default `http://127.0.0.1:8545`), `--connect-timeout` (default `300.0`).
- No environment variables, keys, mnemonics, or accounts are read from flags, files, or `os.environ`.

## 8. Known Limits and Open Questions
- See [`docs/surfaced/RUN1.md`](../surfaced/RUN1.md) for surfaced design questions, chosen JSON file schemas, `auto_approve_limit: 0` vs `PolicyConfig` contradiction, lack of a per-node progress callback in `dag.executor.run_dag`, `BridgeSubmitter` ergonomics (`page_url` / `forget_run` on `.server`), and real Anvil + `web/` browser-wallet expectations that could not be tested without a live chain/wallet.

## 9. How to Test It Alone
- **Test file**: `tests/test_runner.py`
- **Fakes used**: `FakeRpc`, an in-memory `_FakeBridge` test double, `tmp_path` files, and plain `read_line`/`write_line` callables. No network, live chain, model, WebSocket, or browser wallet is used.
- **Run**: `.venv/Scripts/python.exe -m pytest -q tests/test_runner.py` from `code/`.
