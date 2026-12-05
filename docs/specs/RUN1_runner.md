# RUN1: developer runner for one end-to-end flow

Read `docs/specs/COMMON.md` first; every rule applies, above all rule 7 (surface, do not decide). Then read
`docs/modules/dag.md`, `docs/modules/bridge.md`, `docs/modules/policy.md`, `docs/modules/core.md`,
`docs/modules/tools.md`, `docs/bridge_protocol.md` and `src/access_layer/bridge/__main__.py`.

## Goal
One command that runs a hand-written DAG against a local Anvil chain with a real browser wallet:
executor -> policy -> bridge -> page -> wallet -> chain -> receipt check. No model, no web fetch, no
document handling. This is a developer tool for the first real run; it is not the product UI.

## Files you own (create; touch nothing else)
- `src/access_layer/runner/__init__.py`, `src/access_layer/runner/__main__.py`, `src/access_layer/runner/run.py`
- `examples/send_eth/dag.yaml`, `examples/send_eth/dict.json`, `examples/send_eth/address_book.json`,
  `examples/send_eth/policy.json`
- `tests/pytest/test_runner.py`
- `docs/modules/runner.md` (same nine-section structure as the other files in `docs/modules/`)
- `docs/surfaced/RUN1.md`

## Command
`python -m access_layer.runner --dag <file> --dict <file> --address-book <file> --policy <file>
 [--rpc http://127.0.0.1:8545] [--connect-timeout 300]`

## Behaviour
1. Load the four files. Use the EXISTING parsers and models (the DAG parser, the Dict value type with
   origins, `PolicyConfig`, the address book type used by `check_registry`). Do not invent a second format:
   if an existing loader or documented format exists, use it; where none exists, choose the plainest JSON
   mapping of the existing model's fields and record the format in `docs/surfaced/RUN1.md`.
   A file that is missing or malformed -> `ModuleError("runner", "bad_input_file")` naming the file.
2. `--rpc` must be a loopback URL (`127.0.0.1`, `localhost`, `[::1]`); otherwise
   `ModuleError("runner", "rpc_not_local")`. Check the RPC answers `eth_chainId`; failure ->
   `rpc_unreachable`.
3. Start `BridgeServer` (127.0.0.1 only). Print the page URL from `page_url()` and tell the user to start
   the page with `npm run dev` in `web/` and open that URL. Wait until the page has sent a valid `hello`
   (account + chainId), at most `--connect-timeout` seconds; else `wallet_not_connected`.
4. The wallet's chain id must equal the RPC's chain id; otherwise `chain_mismatch` (show both). The account
   used in `ToolContext` is the one from `hello`. The runner never takes an account, key or mnemonic from
   a flag, file or environment variable.
5. Build `ToolContext` with the RPC client, that account, the token list, the address book, the policy, and
   `ask_user` answered on the terminal. `fetch_url`, `search` and `extract` stay unset (those tools must
   keep failing closed).
6. Run the static checks and preflight exactly as `run_dag` does by default (never `check=False`), with
   `BridgeSubmitter` as `submit`.
7. Approval callback (the in-app approval step): print the full summary the executor provides (title, every
   line, sources, the `authorises` sentence, any `[UNTRUSTED]` marker) and ask `Approve? [y/N]`. Only the
   exact answers `y` or `yes` (case-insensitive, stripped) approve; anything else, EOF or Ctrl-C denies.
   Auto-approval is whatever the executor and policy already do; the runner adds no rule of its own and
   prints a line when a node was auto-approved.
8. Print one line per node as it finishes: id, tool, status, output or error (`module`, `code`, `message`).
   For a signing node also the transaction hash and the receipt-check result. At the end print a table of
   all nodes and exit 0 only if the run finished without a failed or denied node; exit 1 otherwise.
9. Always stop the bridge and forget the run on exit, including on error and Ctrl-C.
10. All terminal input/output goes through two injectable callables (`read_line`, `write_line`) so the tests
    need no terminal. Put the logic in `run.py` as a function taking already-constructed parts (rpc, bridge
    or submitter, callables) so tests can pass `FakeRpc` and a fake submitter; `__main__.py` only parses
    flags and wires the real parts.

## Example files
`examples/send_eth/`: the request "send 0.1 ETH to Alice". Alice is in the address book with Anvil's
second default account address, exactly `0x70997970C51812dc3A010C7d01b50e0d17dc79C8` (the orchestrator will
confirm it against Anvil's own output). The DAG follows the conventions in
`docs/specs/reference_dag.yaml`: resolve the name with `check_registry`, then `send`. The policy file has an
ETH cap comfortably above 0.1 and auto-approval limit 0 (so the approval prompt is exercised).

## Tests (`tests/pytest/test_runner.py`, fakes only)
Each numbered behaviour above that can fail gets a test: bad file, non-local rpc, unreachable rpc, wallet
never connects, chain mismatch, deny answer cancels and no request is submitted, `y` approves and the fake
submitter receives exactly one request, exit code 0/1, bridge stopped on error, the example files load and
pass the static checks.

## Surface in `docs/surfaced/RUN1.md`
Any place where the documented interfaces do not fit together well enough to do the above without changing
a file you do not own; every file format you had to choose; anything about the real wallet/chain run you
expect to break and could not test.
