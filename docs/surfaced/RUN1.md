# Surfaced Design Questions & Observations: RUN1 (`access_layer.runner`)

## 1. Example `policy.json` auto-approval limit 0 contradicts `PolicyConfig` validation
- Where: `docs/specs/RUN1_runner.md` ("Example files") vs `src/access_layer/core/policy_config.py:_check_positive_decimal`
- Question: The WP spec asks for "auto-approval limit 0 (so the approval prompt is exercised)" in `examples/send_eth/policy.json`, but `PolicyConfig` rejects `0` (`<= 0`) in `auto_approve_limit` with `ModuleError("core.policy_config", "bad_policy")`.
- What I did for now: Set `"auto_approve_limit": {}` (omitting `ETH`) in `examples/send_eth/policy.json`. In `AutoApprover.eligible`, an omitted token returns `(False, "rule 4 failed: no auto-approve limit set for ETH")`, so the terminal approval prompt is exercised while passing `PolicyConfig` validation.
- Options: (a) Keep `"auto_approve_limit": {}` to mean auto-approval disabled for that token (current `PolicyConfig` contract); (b) relax `PolicyConfig` to accept `0` as "disabled".
- Risk if left as is: Anyone writing `"ETH": 0` in a `policy.json` file gets `bad_input_file` / `bad_policy` instead of disabled auto-approval.

## 2. `run_dag` has no per-node completion callback for "as it finishes" printing
- Where: `docs/specs/RUN1_runner.md` (Behaviour 8) vs `src/access_layer/dag/executor.py:run_dag`
- Question: Behaviour 8 asks to print one line per node as it finishes (including receipt-check result for signing nodes). However, `run_dag` executes all non-signing nodes, `submit`, and `verify_mined` inside its loop without an `on_node` callback, returning `RunReport` only when the entire run ends.
- What I did for now: Recorded `SignRequest` and `receipt` in the runner's `submit` wrapper, printed interactive prompts/auto-approve lines in real time during `ask_user`, `choose`, `approve`, and `submit`, and printed all per-node finish lines (in `report.order` plus any `"stray"` nodes) and the final summary table immediately after `run_dag` returns.
- Options: (a) Keep printing node lines from `RunReport` after `run_dag` returns; (b) add an optional `on_step_finish` callback to `run_dag` in `dag/executor.py`.
- Risk if left as is: For long DAGs or hanging RPC/wallet calls, non-signing node results and `verify_mined` outcomes are not visible until `run_dag` completes or cancels.

## 3. Chosen JSON format for `--dict` (`dict.json`)
- Where: `docs/specs/RUN1_runner.md` (Behaviour 1) and `src/access_layer/runner/run.py:load_dict_file`
- Question: No existing JSON file loader or documented JSON schema exists for `DictEntry` lists on disk (`tests/` construct `DictEntry(...)` in Python).
- What I did for now: Chose a JSON array of objects matching `DictEntry` fields (`[{"placeholder": str, "value": Any, "origins": [str, ...]}]`, also accepting legacy `"origin": str`). Failed closed by rejecting non-lists, unknown keys, missing `"origins"`/`"origin"` (rather than letting `DictEntry` silently default to `{"user"}`), and duplicate placeholders.
- Options: (a) Keep this JSON array of `DictEntry` objects; (b) accept a JSON object `{placeholder: {"value": ..., "origins": [...]}}`.
- Risk if left as is: External scripts generating `dict.json` as an object instead of an array will fail with `bad_input_file`.

## 4. Chosen JSON format and strictness for `--address-book` and `--policy`
- Where: `docs/specs/RUN1_runner.md` (Behaviour 1) and `src/access_layer/runner/run.py:load_address_book_file`, `load_policy_file`
- Question: `ToolContext.address_book` is `dict[str, str]` and `PolicyConfig` ignores unknown keys by default (pydantic default), meaning typos like `"slippage_max_bips"` would silently revert to defaults.
- What I did for now: Represented `address_book.json` as a JSON object `{name: address}` validated with `check_address` and case-insensitive duplicate detection. Represented `policy.json` as a JSON object matching `PolicyConfig.model_fields` and rejected any unknown keys with `bad_input_file`.
- Options: (a) Keep strict unknown-key rejection in the runner; (b) let `PolicyConfig` silently ignore unknown keys.
- Risk if left as is: None for valid configs; old configs with extra metadata fields (e.g. `"comment"`) will be rejected unless removed.

## 5. `BridgeSubmitter` does not expose `page_url()` or `forget_run()` directly
- Where: `docs/specs/RUN1_runner.md` (Behaviour 3, 9, 10) vs `src/access_layer/bridge/adapter.py:BridgeSubmitter`
- Question: `run.py` takes an already-constructed `submitter`/`bridge` object so tests can pass a fake, while `BridgeSubmitter` only exposes `start`, `wait_connected`, `submit`, `stop`, and `chain_id`, keeping `page_url()` and `forget_run(run_id)` on `submitter.server`.
- What I did for now: Accessed `bridge.page_url()` / `bridge.forget_run(run_id)` if present, falling back to `bridge.server.page_url()` / `bridge.server.forget_run(run_id)` for `BridgeSubmitter`.
- Options: (a) Keep this adapter lookup in `run.py`; (b) add `page_url()` and `forget_run()` delegating methods to `BridgeSubmitter`.
- Risk if left as is: Future bridge doubles must either implement `page_url`/`forget_run` or expose `.server`.

## 6. `web/src/main.ts` hardcodes RPC URL (`127.0.0.1:8545`) and chain list for `waitForTransactionReceipt`
- Where: `web/src/main.ts:11-16, 251` vs `docs/specs/RUN1_runner.md` (`--rpc` flag and Behaviour 2)
- Question: The runner accepts `--rpc` (allowing e.g. `http://127.0.0.1:8546` or `http://localhost:8545`), and `verify_mined` queries that `--rpc` URL. However, `web/src/main.ts` configures wagmi with `chains: [foundry, mainnet, sepolia]` and `http()` (which uses `foundry`'s hardcoded `http://127.0.0.1:8545` RPC URL).
- What I did for now: Left `web/` untouched (not owned by RUN1) and documented the mismatch.
- Options: (a) Require Anvil on `http://127.0.0.1:8545` with chain ID `31337` for real runs; (b) pass `--rpc` or have the bridge pass RPC/receipt polling back to Python instead of polling from `web/`.
- Risk if left as is: Running Anvil on a non-8545 port or non-31337 chain ID will break `waitForTransactionReceipt` in the browser page (`status: "error"` after `sendTransaction` broadcasts).

## 7. `default_token_list()` and `policy/_verify.py` only support chains `1` and `31337`
- Where: `src/access_layer/core/tokens.py`, `src/access_layer/policy/_verify.py`, `src/access_layer/runner/run.py:run_flow`
- Question: If `--rpc` points to a local node whose `eth_chainId` is not `1` or `31337` (for example `1337`), `resolve_token` and `policy._verify` will fail with `unknown_token` / `request_mismatch`.
- What I did for now: Used `default_token_list()` in `ToolContext` as specified in Behaviour 5.
- Options: (a) Restrict local Anvil runs to chain ID `31337`; (b) extend `TokenList` / `_verify` to accept custom local chain IDs.
- Risk if left as is: Any local chain with chain ID other than `31337` (or `1`) fails on token resolution.

## 8. `choose` callback behavior in `preflight`
- Where: `docs/specs/RUN1_runner.md` (Behaviour 5, 6) and `src/access_layer/runner/run.py:run_flow`
- Question: The spec requires `ask_user` on the terminal and `run_dag` defaults, without specifying whether `choose` (for 0 or >1 `check_registry` prefix matches in `preflight`) should prompt on the terminal or stay `None` (failing closed immediately).
- What I did for now: Implemented a terminal `choose` callback using `write_line`/`read_line` that lists candidates and still fails closed in `preflight` (`unresolved_contact`) on blank input, `EOFError`, or invalid selection.
- Options: (a) Keep interactive `choose` on the terminal; (b) pass `choose=None` so ambiguous contacts fail immediately before prompting.
- Risk if left as is: Automated runs without enough `read_line` inputs will hit `EOFError` -> `unresolved_contact` if a DAG has an ambiguous contact.

## 9. `approve` error handling on `KeyboardInterrupt` vs `ask_user` / `wait_connected`
- Where: `docs/specs/RUN1_runner.md` (Behaviour 7, 9) and `src/access_layer/runner/run.py:run_flow`
- Question: Behaviour 7 states Ctrl-C during approval denies (`approve` returns `False`), while Behaviour 9 states Ctrl-C stops the bridge and exits. Inside `run_dag`, returning `False` cancels the run (`denied`, exit code `1`) and proceeds through the `finally` block to forget the run and stop the bridge.
- What I did for now: Caught `(EOFError, KeyboardInterrupt)` inside `_approve` to return `False` (denying and cancelling the run cleanly), while letting `KeyboardInterrupt` outside `_approve` (e.g. during `wait_connected` or `ask_user`) unwind through `finally` (forgetting/stopping the bridge) and exit `1` in `__main__.py`.
- Options: (a) Current behavior; (b) treat `KeyboardInterrupt` inside `_approve` as immediate process abort rather than `RunReport(status="denied")`.
- Risk if left as is: On a single Ctrl-C at `Approve? [y/N]`, the runner prints the summary table showing `"denied"` before exiting `1`, which matches Behaviour 7 and 8.

## 10. Real Anvil + `web/` + browser extension wallet flow could not be tested
- Where: Whole end-to-end flow (`RUN1_runner.md` Goal)
- Question: Per `COMMON.md` rules 6 and 8 (no shell commands, no network/real chain/wallet in unit tests), only the fake-backed path was implemented and reviewed statically; neither `pytest` nor a live Anvil + `npm run dev` + MetaMask run was executed.
- What I did for now: Wrote unit tests covering all required failure and success paths in `tests/pytest/test_runner.py` using `FakeRpc` and `_FakeBridge`.
- Options: Orchestrator runs `.venv/Scripts/python.exe -m pytest -q tests/pytest/test_runner.py`, verifies `examples/send_eth/address_book.json` (`0x70997970C51812dc3A010C7d01b50e0d17dc79C8`) against Anvil, and performs the manual Anvil + `npm run dev` + browser wallet run.
- Risk if left as is: In a real Anvil + MetaMask run, common wallet-side issues can still break execution: (1) user must click "Connect <wallet>" on the `web/` page after opening `page_url()` (`web/src/main.ts` does not auto-reconnect on page load), (2) MetaMask must be switched to Anvil chain `31337` (`http://127.0.0.1:8545`) before clicking Connect or `chain_mismatch` will fire, (3) restarting Anvil while keeping MetaMask connected can cause stale-nonce transaction failures until MetaMask's account nonce is reset, and (4) the user sees two approvals (terminal `Approve? [y/N]` and `web/` Approve button + MetaMask popup) because `auto_approve_limit` is empty.
