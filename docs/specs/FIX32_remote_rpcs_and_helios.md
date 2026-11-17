# FIX32: remote RPC providers (Pocket, Ankr, dRPC) for Sepolia, verified through a local Helios light client

Read this whole file first, then `docs/specs/COMMON.md` and `docs/surfaced/FIX31.md` (the predefined RPC
and model lists this builds on). Surfaced file: `docs/surfaced/FIX32.md`.

## The user's decisions
- Add alternate RPC providers to the same RPC dropdown: Pocket, Ankr, dRPC.
- "just implement for when we switch over to sepolia. for now when it knows it is anvil then grey out those
  options". So: entries for Sepolia (chain 11155111) only; when the wallet is on Anvil (31337) they are
  shown greyed out and cannot be chosen.
- Helios (a local light client that checks an untrusted RPC's answers against the beacon chain) is ON by
  default for remote entries; using a remote entry directly stays selectable but is marked "not verified"
  everywhere.

## 0. Ground rules
- You may edit: `src/access_layer/app/`, `src/access_layer/bridge/`, `src/access_layer/core/rpc.py` (only if
  needed), `web/src/`, `examples/app_settings*.json`, `README.md`, `tests/`, `docs/modules/`.
  Not: `dag/`, `policy/`, `tools/`, `screening/`, `visibility/`, `prompts/`, `bench/`, `evidence/`.
- Run ONLY `.venv/Scripts/python.exe -m pytest -q --tb=short` (842 pass before) and
  `npm --prefix web run build`, in a loop until both pass. No git, installs, deletions or network. You
  cannot run Helios or reach any provider: everything is tested with fakes (a fake subprocess and a fake
  RPC). Say clearly in the report what is untested for that reason.

## 1. Settings
1.1 Each `rpc_options` entry gains `chain_id` (int, required for new entries; legacy one-entry lists infer
    it lazily as today) and `kind`: `"local"` (loopback, as FIX31) or `"remote"`. Remote entries must be
    `https://`, may name an `api_key_env` (the key is read from the environment, appended as the provider
    requires, never sent to the page, never logged; redact it in every log and egress record). Loopback is
    still required for `kind: "local"`.
1.2 New optional block:
    ```json
    "helios": {
      "binary": "helios",
      "consensus_rpc": {"11155111": "<Sepolia beacon API URL>"},
      "checkpoint": {"11155111": null},
      "port": 8547,
      "sync_timeout_seconds": 120
    }
    ```
1.3 `examples/app_settings.json` and `.cloud.json`: add three Sepolia remote entries, Pocket, Ankr and
    dRPC, with their public Sepolia endpoints as you best know them, and the Helios block with a public
    Sepolia beacon endpoint. Mark every URL in a `"_note"` field as "verify before use" and list them in
    the report; the orchestrator will check them. Keep Anvil as the default.

## 2. Page
2.1 The RPC dropdown lists all entries. Entries whose `chain_id` differs from the wallet's chain are shown
    greyed out (disabled, with "(Sepolia)" or the chain name in the label) and cannot be selected; if the
    selected entry becomes unavailable after a wallet chain switch, fall back to the first available one.
2.2 Next to the dropdown, a "Verify with Helios" checkbox, shown only when a remote entry is selected,
    ticked by default. It travels in the prompt message as `"rpc_verify": true|false` (bool; anything else
    `bad_prompt`; absent means true for remote entries, ignored for local ones).
2.3 The bridge `hello` gains `chain_id` and `kind` per RPC option (still never urls, keys or env names).

## 3. App: running Helios
3.1 When a run uses a remote entry with verify on, the app uses a local Helios process as its RPC:
    start (or reuse, if already running for the same execution RPC and chain) the configured binary with
    the remote entry as the execution RPC and the configured consensus RPC, bound to 127.0.0.1 on the
    configured port, network matching the chain. Build the command line in one function and record in the
    report the exact flags you used and that they must be checked against `helios --help` (you cannot run
    it). Switching to a different remote entry restarts Helios; the app stops Helios on exit.
3.2 Wait until Helios answers `eth_chainId` with the right chain and reports it is synced (use
    `eth_syncing == false` or the closest check Helios offers; note which), up to `sync_timeout_seconds`;
    then the run's RPC is `http://127.0.0.1:<port>`. All chain reads in the run go through it.
3.3 Failures before the run, each a plain message: `helios_not_installed` (binary not found; message says
    how to install it and that the user can untick "Verify with Helios"), `helios_not_synced` (timeout),
    `helios_failed` (process exited; include the last lines of its stderr, redacted).
3.4 Direct (verify off): the run uses the remote URL directly. Every approval card gets one line
    `Chain data from <label>, not verified`, and the run's status detail carries `rpc_verified: false`.
    With Helios: `rpc_verified: true` and the card line `Chain data verified by Helios (source: <label>)`.
3.5 The FIX31 checks stay: chain-id match with the wallet (`rpc_chain_mismatch`), unreachable
    (`rpc_unreachable`).
3.6 Egress panel: a remote provider is shown as leaving this computer (host only, never the key), with a
    note that it sees your account address and the read requests; with Helios, also the consensus RPC host.

## 4. README
- Settings section: the new fields.
- "If a provider goes away or turns bad", RPC row: remote providers, what they see (address, balances,
  read calls), that Helios checks their answers against the beacon chain so a lying provider is caught,
  what is not covered (Helios trusts its checkpoint and consensus endpoint; a provider can still refuse to
  answer or censor), and the fallback (pick another entry; untick Helios at your own risk).
- One line: Sepolia support covers ETH only until Sepolia token addresses are added to the token list.

## 5. Tests (fakes only)
- Settings: remote entry needs https; local entry still needs loopback; api key never appears in `hello`,
  logs or egress.
- Page contract: `hello` carries chain_id and kind; `rpc_verify` non-bool is `bad_prompt`.
- With wallet chain 31337, choosing a Sepolia entry is refused (`rpc_chain_mismatch`) even if a prompt
  sends it (the page greys it out; the app must refuse it too).
- Helios start command built correctly; reused for the same entry; restarted on switch; not-installed,
  not-synced and exited failures map to the codes; run uses the loopback Helios URL.
- Direct mode: card line and `rpc_verified: false`; Helios mode: card line and `rpc_verified: true`.

## 6. Report
Print and save to `docs/surfaced/FIX32.md`: pytest before and after, page build last line, files changed,
tests added, the settings shape, the provider and beacon URLs you put in (all marked to verify), the exact
Helios command line, the sync check used, error codes, what is untested because no network or binary was
available, anything not done and why.
