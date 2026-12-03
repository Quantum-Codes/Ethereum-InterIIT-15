# Access layer: LLM to Ethereum extension wallet

## Getting started

### 1. Prerequisites

- **Python 3.13** (checked with CPython 3.13).
- **Node.js 18+ and npm** (for the local web page and the default WebAssembly Helios light client).
- **MetaMask** (or another EIP-6963 browser wallet extension).
- **Optional — Foundry (`anvil`)**: needed only for local test-chain runs (`127.0.0.1:8545`). Skip if you only use Sepolia.
- **Optional — Tor**: outbound network requests route through Tor by default (`socks5h://127.0.0.1:9050`, or `9150` with Tor Browser). On Linux: `sudo apt install tor && sudo systemctl start tor`; on macOS: `brew install tor && brew services start tor`; on Windows: run `tor.exe` from the Tor Expert Bundle or keep Tor Browser open. You can also switch to direct connections in **Settings > Providers & Toolchain > Network**.
- **Optional — Local model server**: `examples/app_settings.json` expects an OpenAI-compatible local server (such as `llama-server` from `llama.cpp`) at `http://127.0.0.1:8080/v1` for local planning/reading. The model we tested is Gemma 4 E4B (`gemma-4-E4B-it-Q4_K_M.gguf`); start it before the app with `llama-server -m <path>/gemma-4-E4B-it-Q4_K_M.gguf --host 127.0.0.1 --port 8080 -ngl 99 -c 32768 -np 1 --jinja` (drop `-ngl 99` without a GPU). If you only want to use a cloud model, you can configure a cloud key and switch the planner in Settings.

### 2. Install

From the repository root:

**Windows (PowerShell):**
```powershell
python -m venv .venv
.venv\Scripts\python.exe -m pip install -r requirements.txt
npm --prefix web ci
```

**macOS / Linux (bash / zsh):**
```bash
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
npm --prefix web ci
```

*(Alternative with `uv`: `uv venv .venv --python 3.13` and `uv pip install -p .venv -r requirements.txt`.)*

Use `requirements.txt` for a normal install (pinned top-level packages), or `requirements.lock.txt` (`pip install -r requirements.lock.txt`) for an exact copy of the tested Python 3.13 environment including all transitive dependencies.

To verify the install with the test suite:
- Windows: `.venv\Scripts\python.exe -m pytest -q`
- macOS / Linux: `PYTHONPATH=src .venv/bin/python -B -m pytest -q -p no:cacheprovider`

### 3. API keys and secrets

API keys are never stored in `app_settings.json`. They are kept in your operating system's keystore (`access-layer` service in **Windows Credential Manager**, **macOS Keychain**, or **Linux Secret Service / KWallet**):

- **Recommended:** Start the app first and paste your keys in **Settings** on the web page.
- **First-start `.env` or shell:** You can also place keys (for example `ACCESS_LAYER_LLM_API_KEY=...`, `TAVILY_API_KEY=...`, `ANKR_API_KEY=...`) in a `.env` file at the repository root (when using `examples/app_settings.json`; otherwise next to your `--settings` file) or export them in your shell.
  - On start-up, the app moves recognized keys from `.env` into the OS keystore and comments those lines out in `.env`.
  - A variable already set in your shell always wins over the keystore and `.env`.
- **Headless Linux (no keystore):** If no usable keystore is available, the app logs `"No system keystore found; your keys are kept in files on this computer."` and keeps keys in `.env`.
- **macOS:** Click **Allow** if macOS prompts for Keychain access.
- **Never commit `.env`** (it is listed in `.gitignore`).

### 4. Start the app and connect your wallet

Open separate terminals in the repository root and run in order:

**Windows (PowerShell):**
```powershell
# 1. Local test chain on 127.0.0.1:8545 (skip if using Sepolia only)
~/.foundry/bin/anvil.exe

# 2. Local web page dev server on 127.0.0.1:5173
npm --prefix web run dev

# 3. Access-layer app
$env:PYTHONPATH = "src"; .venv\Scripts\python.exe -m access_layer.app --settings examples/app_settings.json
```

**macOS / Linux (bash / zsh):**
```bash
# 1. Local test chain on 127.0.0.1:8545 (skip if using Sepolia only)
~/.foundry/bin/anvil

# 2. Local web page dev server on 127.0.0.1:5173
npm --prefix web run dev

# 3. Access-layer app
PYTHONPATH=src .venv/bin/python -m access_layer.app --settings examples/app_settings.json
```

Then in your browser:
1. Open **`http://127.0.0.1:5173`** (no terminal token is needed).
2. **Set your 6-digit PIN** when prompted on first start (until a PIN is set, the first person to open the page sets it, so do this right away).
3. **Connect MetaMask** in the sidebar and select **Anvil** or **Sepolia** under the wallet card.

### Optional: free web search with SearXNG

Web search works out of the box with **DuckDuckGo** (the default, no key). For more results from several engines at once, run a local **SearXNG** (free, no key, no Docker) and pick **SearXNG (local)** in the **Web search** dropdown:

**Windows (PowerShell):**
```powershell
.venv\Scripts\python.exe examples\searxng\searxng_local.py install
```
```powershell
.venv\Scripts\python.exe examples\searxng\searxng_local.py run
```

**macOS / Linux (bash / zsh):**
```bash
.venv/bin/python examples/searxng/searxng_local.py install
.venv/bin/python examples/searxng/searxng_local.py run
```

The same two commands work on Windows, macOS and Linux: no Docker, WSL or git needed, only the Python you installed the app with. (SearXNG is written for Linux; on Windows the script quietly supplies the one Unix-only module SearXNG imports, `pwd`, which it uses only for a Valkey server this setup turns off. You do nothing extra.) `install` runs once (about a minute): it downloads one pinned SearXNG version and installs it in its own folder (`%LOCALAPPDATA%\access-layer\searxng` on Windows, `~/.local/share/access-layer/searxng` elsewhere). `run` serves `http://127.0.0.1:8888` (this computer only) until you press Ctrl+C; keep it open in its own terminal while you use the app. Settings are in `examples/searxng/settings.yml`. **Privacy:** SearXNG sends the (masked) search words to DuckDuckGo, Brave, Google's custom search, Wikipedia and others, without cookies or an account. By default it sends them **through Tor** (`127.0.0.1:9050`; add `--tor-socks 127.0.0.1:9150` for Tor Browser) and refuses to start when Tor is not running; with `--no-tor` they go from your own IP address. The app itself only talks to `127.0.0.1:8888`, so its "What left this computer" list shows that local call, not the engines. `install` also downloads SearXNG and its packages through Tor (pip still sends its usual User-Agent, which names the OS, CPU, Python and OpenSSL versions, as every pip install does); `--no-tor` works for `install` too. **Tavily** (paid API key) is also in the dropdown.

### 5. Try a first request & troubleshooting

- **First request on a test network:** Try `"What is my ETH balance?"` or `"Send 0.01 ETH to Alice"` (Alice is pre-configured in `examples/send_eth/address_book.anvil.json` and `examples/send_eth/address_book.sepolia.json`). You can also turn on **Preview only** to inspect the plan and approval card without contacting MetaMask.
- **If something fails:**
  - Check the **error card** on the page and expand **"What left this computer"** below it to see what ran and which step failed.
  - Check the **terminal** running `access_layer.app` for `ERROR [module] code: message` lines, Tor connectivity status, or keystore notices.
  - If you get `No module named 'access_layer'`, make sure `PYTHONPATH` is set to `src`.
  - After restarting Anvil, clear MetaMask's activity data for your test account (**Settings → Advanced → Clear activity tab data**) so stale nonces do not block transactions.

### 6. Run the tests and the attack suite

From the repository root, using the virtual environment created above:

**Unit & integration tests (`pytest`):**
- **Windows (PowerShell):** `.venv\Scripts\python.exe -m pytest -q`
- **macOS / Linux (bash / zsh):** `PYTHONPATH=src .venv/bin/python -B -m pytest -q -p no:cacheprovider`

**Attack suite (`evidence/attack_suite_v1`, 210 cases; fixed-plan cases need no model or chain):**

**Windows (PowerShell):**
```powershell
cd evidence\attack_suite_v1
..\..\.venv\Scripts\python.exe harness/run_suite.py --validate
..\..\.venv\Scripts\python.exe harness/run_suite.py --out results/mine
```

**macOS / Linux (bash / zsh):**
```bash
cd evidence/attack_suite_v1
../../.venv/bin/python harness/run_suite.py --validate
../../.venv/bin/python harness/run_suite.py --out results/mine
```

See `evidence/attack_suite_v1/README.md` for running model cases (`--llm`), Anvil fork runs (`--rpc`), and protection ablations (`--ablation`).

## Current limits and data flow

Each request is limited to 4,000 characters, two attachments (`.txt`, `.csv`, `.pdf`, `.png`, `.jpg`), PDFs of at
most 30 pages, and at most five clarification rounds. Clarification answers are typed, screened, appended
to the original request, and planned from scratch; no earlier plan or tool result is carried forward.

The request path is: page paste confirmation and attachment selection; authenticated local bridge;
PDF visibility filtering to visible text; secret scan; injection screening; provenance tagging and
placeholder masking; optional clarification;
local planner (or cloud planner after per-run approval); placeholder validation; DAG/static plan checks;
plan-against-request check (after planning, before any card);
DAG execution, with document and web nodes reading through visibility filters and the selected reader
(keeping contact names out of web searches);
policy and request verification for each signing node; approval card (or, on a preview run, each signing
card without an Approve button, a running assumed-state table, a first-step network-fee estimate, and a
closing totals card without contacting the wallet); browser wallet signing; result and
receipt; then the per-run “What left this computer” record.

- **Plan-against-request check:** After planning and before any card, refuses a plan that pays a document
  or web address when a named contact is never paid, exceeds the spending cap in total, uses a token the
  user never typed, adds an unrequested approval/permit/revoke, or repeats the same action.
- **Preview runs:** Turning on *"Preview only"* on the page (or `preview: true` from the planner) runs the
  whole plan and every check, shows each signing card with no Approve button, never contacts the wallet,
  carries assumed balances and allowances across steps, estimates network fees on the first transaction
  step, and ends with a totals card.
- **Chat messages and answers:** Every completed run builds deterministic plain-text chat messages from
  the run report (never from a model): one action sentence per signing step (folding any `.reset`/`.approve`
  sub-steps into the parent message) and one answer sentence per unused leaf read or calculation, plus any
  intermediate read or calculation marked `show: true` on the node. Contact
  questions resolve through `check_registry(<name_i>)` as a single leaf, and general explanations go
  through `websearch` rather than being answered by the planner model itself.

Signing tools produce unsigned requests for the browser wallet. `send` authorizes one native or ERC-20
transfer; `swap` authorizes a token exchange and any required allowance transaction; `swap_and_send`
authorizes the exchange and transfer of its output to the named recipient; `approve` authorizes an ERC-20
allowance; `permit` authorizes an EIP-2612 typed-data allowance; `approve_permit2` authorizes an ERC-20
allowance to Permit2; `sign_permit2_permit` authorizes a Permit2 typed-data allowance; `transferfrom`
authorizes a transfer using an existing allowance; `set_permit2_allowance` authorizes an on-chain Permit2
allowance for a spender (expiry from the permit expiry setting, 30 minutes by default); `permit2_transferfrom` authorizes the connected account, as
spender, to pull tokens through Permit2; `revoke_allowance` authorizes setting an allowance to
zero. The wallet still presents and signs each request.

## Resource usage

| Model | Memory | Seconds per plan |
|---|---|---|
| Local Gemma 4 E4B on the user's laptop | To be measured | 33–42 seconds for an ordinary plan |
| Other supported models | To be measured | To be measured |

## Known limits

- DNS rebinding is not prevented because the fetcher checks DNS and the connection resolves the host again.
- The standard-library fetch timeout cannot interrupt DNS lookup or an in-progress body read.
- The keyless DuckDuckGo search provider has only been checked against a saved sample, not a live service. DuckDuckGo may answer automated searches with a bot check instead of results (seen on 27 Nov 2026); the app then stops with `search_blocked` and asks for a page URL instead. It never tries to solve or bypass the check.
- Multi-column reading order in PDFs is approximate, and OCR cross-checks or reads at most the first 10 pages of a PDF.
- Deterministic injection screening missed a planted instruction in the 16 Nov invoice test; the split design
  still prevented the extra payment because the planner never reads document text.
- The small text-removal model and cross-request memory are not built; the remover model is waiting for a
  real benchmark. When `ask_before_every_signing` is `false` (the default in the example settings, overridable per run via the page's *"Ask me before every signing action"* toggle), any signing step whose recipient/spender address comes from `user`, `address_book`, `chain`, or calculations on those (and not a pasted raw address or a document/web/ENS origin or a document/web-driven branch) goes straight to the wallet without an Approve/Deny click as long as the token's cumulative session total stays within `auto_approve_limit`; pasted raw addresses (`to`, `to_address`, `spender`, `from`) are never auto-approved and always show today's Approve card with `Needs your click: <reason>.`, steps over `auto_approve_limit` show `Over your no-click limit:` (without refusing), and steps with document/web/ENS/planner-only origins or document/web-driven branches show `Needs your click: <reason>.`.
- Past transaction recipients are intentionally **not** tracked or cross-checked (neither in RAM nor on disk): the app never retains or inspects your past transaction history, so unknown raw addresses rely on explicit approval-card confirmation (and pasted raw addresses are never auto-approved).
- Free-text payment memos or notes (for example, `"for lunch yesterday"`) are not replaced by the entity tagger and are sent as plain text if the cloud planner is used, while addresses, names, amounts, currencies, and pasted blocks are replaced with placeholders.
- The whole-balance gas reserve applies to native ETH sends. A swap (or swap-and-send) of the whole ETH
  balance is not reduced by the fee, so the wallet can reject it (LEG-023).
- The zk-API station call that redeems a ticket for an ephemeral key is listed in "What left this
  computer" alongside the later model call; the station sees the ticket redemption and this computer's IP,
  not the prompt (EXT-012).
- Token, router, Permit2 and Aave addresses stay in the per-chain tables in code. That allowlist is what
  stops a document, a settings file or the model from substituting a contract (TAM-030, TAM-033). Spending
  limits, the cloud threshold, RPC endpoints and models are settings.

## What is stored on disk

- The settings file you pass with `--settings` (RPC URLs, model ids, address book, policy). Secrets are never stored in settings JSON: API keys saved in Settings, the PIN hash (`SAYIT_PIN_HASH`, PBKDF2-SHA256 with a random salt; the PIN itself is never stored), and the random 256-bit key that encrypts the zk-API tickets file (AES-256-GCM) are kept in the operating system's keystore (Windows Credential Manager, macOS Keychain, or Linux Secret Service / KWallet) under the service name `access-layer`. Shell environment variables still take precedence over the keystore and `.env`, and on headless systems with no usable keystore the app falls back to owner-only `.env`, `.pin.key`, and plain ticket files with a one-time notice. On start-up, existing secrets in `.env`, `.pin.key`, or a plain ticket file are migrated into the keystore (and read back to confirm) before the plain copy is removed or commented out.
- **What the keystore does and does not protect:** Keeping secrets in the OS keystore protects against copied project folders, cloud backups, accidental git leaks, and other local user accounts on the same computer. It does **not** protect against malware running as the same OS user, which can ask the keystore for those secrets just as this app does. For the 6-digit PIN, moving the hash out of `.pin.key` removes the copied-file offline brute-force path; wrong PINs are rate-limited with exponential backoff (the 5th wrong PIN in a row locks for 30 s, each further one doubles the lock, up to 1 hour). The count and the lock time still to serve are kept in `pin_attempts.json` next to `.env`, encrypted and authenticated with AES-256-GCM under a key in the keystore (`SAYIT_PIN_ATTEMPTS_KEY`); the lock is measured on the backend's monotonic clock and stored as seconds left, not a date, so restarting the app or changing the system clock does not shorten it, and an edited, plain-text or deleted record locks the PIN for the full hour. Someone with the same OS user can still delete both the key and the record (host compromise is out of scope).
- Optional `run_record_dir`: one JSON file per run (`<run_id>.json`) in the schema used by the attack suite (`evidence/attack_suite_v1/RUN_RECORD.md`). Names, addresses and amounts appear only as placeholders; secrets are redacted. The "What left this computer" panel also has a **Save run record** link that downloads the same JSON.
- Python logs (stdout), with the same redaction. Nothing else is written, and no log or run record holds keys, seed phrases or raw contact values.
- A local `.env` file (next to the settings file, or the repository root when the settings file is in `examples/`) is still supported for headless setups and non-secret paths such as `ZKAPI_TICKETS_FILE`. Keys are never sent back to the page.
- **Settings are encrypted with the PIN.** The settings file, the policy file and every address-book file it names are kept in one encrypted file, `app_settings.vault` next to the settings file (gitignored). Its key is `HMAC-SHA256(device key, PBKDF2-SHA256(PIN, salt, 200,000 rounds))`, where the device key is a random 256-bit key in the OS keystore (`SAYIT_SETTINGS_VAULT_KEY`), so a copied vault cannot be opened on another computer; AES-256-GCM authenticates the contents and the header, so a changed byte makes it refuse to open. The app starts with only the bridge and its PIN screen and loads no settings until the PIN opens the vault (`app/settings_lock.py`). The first time the PIN is entered, the plain JSON files are copied into the vault; after that they are only a template, and editing them changes nothing. Saving settings or the Address book on the page re-encrypts the vault. Settings -> Reset Password opens the vault with the old PIN and encrypts it again with the new one. A forgotten PIN cannot be recovered: deleting the stored PIN hash does not help (the app then asks for the PIN the vault was encrypted with); delete `app_settings.vault` to start again from the template. Without a usable keystore the vault is protected by the PIN alone. Someone with the same OS user can still delete the vault and the keys and start over (host compromise is out of scope).
- Logs and run records are plain text by design: they hold placeholders, not keys, seed phrases or raw contact values. Protecting files from someone who already controls this computer is out of scope (organisers' threat model).
- **Hidden network leaks shown in "What left this computer":** Every request to a remote host also asks this computer's DNS server (usually your router or internet provider) to resolve the site name from your IP address. When a run asks the browser wallet to sign, MetaMask contacts its own RPC node (Infura by default) directly from the browser with your IP address, account address, and the transaction (and again while watching receipts when `receipt_source` is `"wallet"`), which this app cannot route or hide.

## Settings defaults and dependencies

`app_settings.json` requires `rpc` (or `rpc_options`), `address_book`, `policy`, and `llm` (or `model_options`). Each `rpc_options` entry has `id`, `label`, `url`, `kind` (`"local"` for loopback URLs, or `"remote"` for `https://` endpoints), `chain_id` (int, required for remote entries), optional `api_key_env` (for remote entries; Ankr Sepolia uses `ANKR_API_KEY`, dRPC uses `DRPC_API_KEY`; never placed in JSON, never sent to the page, and redacted from logs and egress records), and optional `helios` (default `true`; `false` marks a node that does not serve `eth_getProof` for recent blocks, so Helios cannot verify it: the page greys out **Verify with Helios** for it and the app refuses Helios on it with `helios_unsupported_rpc`). Keys are read from the environment; at start-up the app loads the `.env` file next to `examples/` itself (names not already set in the shell), so `ANKR_API_KEY=...` in `.env` is enough without `source .env`. Sepolia nodes checked 30 Nov 2026: **PublicNode** (no key) serves proofs near the head and works with Helios; **Pocket** answers but its `eth_getProof` fails (witness root mismatch, then "exceeds maximum proof window"), so it is marked `helios: false`; Ankr and dRPC need their keys and their proof window was not checked. A Helios failure caused by missing proofs is reported as `helios_rpc_no_proofs` with this explanation. An optional `"helios"` block (`engine`: `"wasm"` (default) runs the official WebAssembly build of Helios (`@a16z/helios`, pinned in `web/package.json`, installed by `npm --prefix web install`) with Node through `web/scripts/helios-rpc.mjs` on `127.0.0.1`, so it works on Windows, macOS and any Linux; `"native"` runs the `helios` program instead, which has no Windows build and needs glibc 2.38+ (Ubuntu 24.04+) on Linux; `node` (default `"node"`), `binary` (native only), `consensus_rpc` per `chain_id`, optional `allow_http` boolean for `http://` beacon endpoints like Nimbus Sepolia `http://unstable.sepolia.beacon-api.nimbus.team` marked unencrypted in egress, `checkpoint` per `chain_id`, `port` default `8547`, `sync_timeout_seconds` default `300` for `wasm` (a first Sepolia sync took about 2.5 minutes in testing; Helios then stays running, so later runs do not wait) and `120` for `native`). At start-up the app checks once that Helios can run here; if not, **Verify with Helios** is greyed out with the reason on hover configures the local Helios light client used to verify remote RPC responses by default. Sepolia support covers ETH, WETH, USDC, test USDT and DAI, Uniswap V2, SushiSwap V2, Aave V3, the Uniswap Universal Router and Permit2 (checked on chain 17 and 30 Nov 2026); see the per-chain table below. Address-book and policy values are file paths. Optional `address_books` maps a chain id to its own address book file (`{"31337": "send_eth/address_book.anvil.json", "11155111": "send_eth/address_book.sepolia.json"}`); each run uses the book of the wallet's network, the Address book tab shows and saves that network's book, a listed file that does not exist yet starts empty, and other networks use `address_book`. Caps count an approve or permit once when a swap of the same token then goes through that same spender (the router): the automatic approve before a swap and the swap together cost the cap once, while an approval for another spender, or a swap above the approved amount, still counts. `llm` is required and requires `base_url` and `model`; `api_key_env` is optional, and `timeout_seconds` defaults to 180 (allowed range 5–900). Optional `cloud_llm` has the same fields and defaults its timeout to 60 seconds. When using `model_options`, each entry has `id`, `label`, `kind` (`"local"`, `"cloud"`, or `"zkapi"`), `base_url`, `model`, optional `timeout_seconds`, and either `api_key_env` (for `"local"` or `"cloud"`) or `tickets_env` (for `"zkapi"`, defaulting to `ZKAPI_TICKETS_FILE`). For `"zkapi"` entries, the app spends blind tickets from the tickets file for an unlinkable ephemeral key with `src/access_layer/app/oa_tickets.py` (standard library only; `oa-sdk` is not used); ticket tokens and derived keys are redacted from logs and egress, and failures refuse cleanly without falling back to Gemini. `cloud_threshold` defaults to 10 (minimum 1); `cloud_planner_ask` defaults to `true`; `planner_mode` is `"local"` (default: the local model plans, using the cloud model when the complexity score reaches `cloud_threshold`, or asking Approve / Deny before switching to the cloud if the local model fails, is not running, times out, returns an HTTP error, or stops at its reply limit; a model server on this computer gets `max_tokens: 4096` when the model option sets none) or `"cloud"` (every request is planned by the cloud model straight away, without the ask-before-cloud question); `receipt_source` is `"wallet"` (default: the page watches a sent transaction through the wallet's own provider, so the result shows when MetaMask shows it confirmed; it falls back to the public RPC if the wallet provider errors) or `"public"` (the network's public RPC), checked every second. Both are also set in Settings (Providers & Toolchain: Planner; Wallet & Bridge: Transaction tracking). `allow_remote_extractor` defaults to `false`; `ask_before_every_signing` defaults to `false`; and `run_record_dir` defaults to `null` and, when set, names a directory where one scrubbed JSON file per run is written for every run outcome (`done`, `error`, `denied`, `cancelled`, `preview`). Unknown settings keys are rejected. Secrets belong in the named environment variable, never in the JSON file.

Optional `search_options` (and `search_default`) configure the web search provider dropdown (`duckduckgo`, `searxng`, or `tavily`). When omitted, DuckDuckGo is used with no dropdown. Each `searxng` entry requires `url` (`http://` is allowed only for loopback hosts `127.0.0.1`, `localhost`, `::1`; otherwise `https://`), takes no key, and requires `formats: [html, json]` in SearXNG's `settings.yml`. Each `tavily` entry uses `api_key_env` (default `TAVILY_API_KEY`); the key can be pasted in Settings -> Web Search (kept in memory for this run of the app only) or set as `TAVILY_API_KEY`. If neither is set, the option is marked unavailable on the page and any run selecting it refuses with `missing_api_key` rather than failing at start-up.

Cloud providers. `examples/app_settings.json` lists Gemini, OpenAI, Grok (xAI) and Anthropic Claude as `kind: "cloud"`
entries. All four are called through the same OpenAI chat-completions client; Anthropic is reached through its
OpenAI-compatibility endpoint (`https://api.anthropic.com/v1`), which Anthropic describes as meant for testing and
comparison. Each provider reads its key from its own variable, so adding one never overwrites another:
`ACCESS_LAYER_LLM_API_KEY` (Gemini), `ACCESS_LAYER_OPENAI_API_KEY`, `ACCESS_LAYER_XAI_API_KEY`,
`ACCESS_LAYER_ANTHROPIC_API_KEY`. The page's cloud setup can also add any of them by pasting a key (saved to `.env`,
never to the settings file). The default model ids (`gpt-5.4-mini`, `grok-4.3`, `claude-opus-5-5`) can be changed on
the page or in the settings file.

Sampling. A model option may set `temperature` (0 to 2), `top_p` (0 to 1), `max_tokens` (whole number) and
`repeat_penalty` (0 to 2). Without `temperature`, the app sends 0 for determinism, except to OpenAI, xAI and
Anthropic (directly or as `openai/`, `x-ai/`, `anthropic/` models through zk-API), whose newer models reject 0;
there it is left out. The llama.cpp panel in Settings -> AI Model Engine edits these fields and the endpoint for a
`kind: "local"` model; the endpoint must stay on this computer (loopback). The context size it shows is read from
llama-server's `/props` and is set by llama-server's `-c` flag at startup.

zk-API models. Any model Open Anonymity offers (its public list at `https://org.openanonymity.ai/chat/model-tickets`)
can be added on the page by typing its OpenRouter id, for example `anthropic/claude-opus-5.5`, `openai/gpt-5.4-mini`
or `x-ai/grok-4.3`, and redeeming a ticket code. A model the list does not offer is refused with
`zkapi_model_unavailable`.

Example `model_options` entry for zk-API (Open Anonymity):
```json
{
  "id": "zkapi-gemini",
  "label": "Gemini 2.5 Flash via zkAPI (Open Anonymity)",
  "kind": "zkapi",
  "base_url": "https://openrouter.ai/api/v1",
  "model": "google/gemini-2.5-flash",
  "tickets_env": "ZKAPI_TICKETS_FILE",
  "timeout_seconds": 180
}
```

`model` must be on Open Anonymity's price list (`https://org.openanonymity.ai/chat/model-tickets`);
`google/gemini-2.5-flash` costs 1 ticket per key lease. No extra package is needed: tickets are redeemed
and spent by `src/access_layer/app/oa_tickets.py` (standard library only). Do not install `oa-sdk`'s
`[blind-signatures]` extra or `privacypass-py` (a malicious PyPI package, GHSA-45w4-c62g-5g5v).
To use a ticket code or a `https://chat.openanonymity.ai/?tickets=<code>` link, paste it in
Settings (AI Model Engine) instead of opening the link in a browser (opening it redeems the code into that
browser). The app redeems it through its own network setting (Tor by default) and stores the tickets
encrypted. (`oa_tickets.py` still has a command-line entry point for tests; it is not documented because
it does not use Tor.)

The policy loader accepts `caps` (default `{}`, each token has required positive finite `per_request` and
`per_recipient` limits), `auto_approve_limit` (default `{}`, with positive finite token limits), `slippage_default_bps` (50),
`slippage_max_bps` (100), `enabled_tools` (default `null`, meaning no allow-list restriction), and
`max_permit_deadline_seconds` (86,400; valid range 60–31,536,000), and `permit_expiry_seconds` (1,800 = 30
minutes; valid range 60–31,536,000): how long a permit, a signed Permit2 permit, or a `set_permit2_allowance`
allowance the app builds stays valid. Swaps keep their own 10-minute deadline. The app refuses to start
(`bad_settings`) if `permit_expiry_seconds` is above `max_permit_deadline_seconds`. The page's setup panel
(Settings -> AI Model Engine) edits `permit_expiry_seconds` and saves it to the policy file. Policy input rejects
unknown keys.

The caps (`per_request`, `per_recipient`) apply to one request at a time, by design: they answer "can the
model turn one request into more than the user meant?". Every request is typed by the user, so a total
over several requests is the user's own choice, not a model overreach. The no-click budget
(`auto_approve_limit`) is different: it keeps a running total per token for the whole session
(`policy/auto_approve.py`), and once a step would take the total over the limit, that step needs an
Approve click again. A daily or cross-request spending budget, if ever wanted, belongs there, not in the caps.

## Components

Existing components include Python and the `requirements.txt` libraries (`pydantic`, `pycryptodome`,
`pymupdf`, `beautifulsoup4`, `websockets`, `pyyaml`, `langdetect`, `wordfreq`, `pytest`, and
`pytest-asyncio`), llama.cpp and the selected model, Foundry Anvil, React, Vite, TypeScript, `@wagmi/core`, viem, and a browser
EIP-6963 wallet such as MetaMask. `web/package.json` also lists `@types/react`, `@types/react-dom`, and
`@vitejs/plugin-react` as development dependencies.
The team built the packages under `src/access_layer/`: `app`, `bridge`, `core`, `dag`, `front`,
`policy`, `runner`, `screening`, `tools`, `visibility`, and `webfetch`, plus the React page under `web/`.

The wallet receives only the unsigned transaction fields (`to`, `value`, `data`) or the EIP-712 typed data for the current signing step; the approval summary stays on the page and it does not receive attachment contents from Python. If the wallet or browser is disconnected or rejects the request,
signing cannot proceed. If the configured RPC is unavailable, startup or a chain-dependent tool fails; if
the search provider or site is unavailable, the web node fails closed; if the selected model is unavailable,
planning or reading fails before a signature is sent. The cloud reader is unavailable unless `cloud_llm` is
configured.

Tool inventory (one entry per registered tool):

- `get_bal`: reads a native or ERC-20 balance.
- `get_exchange_Rate`: reads an on-chain exchange quote (for 1 unit or a given amount, on the page's default exchange or a named exchange offered in settings).
- `check_registry`: resolves an exact address-book contact.
- `ens_resolve`: resolves an ENS name.
- `allowance`: reads an ERC-20 allowance.
- `get_permit2_allowance`: reads a Permit2 allowance.
- `get_permit2_expiry_time`: reads a Permit2 expiry or remaining time.
- `math`: computes one safe arithmetic or comparison operation.
- `ask_user`: asks a bounded question through the page.
- `websearch`: searches or fetches a page and validates one typed answer.
- `doc_search`: extracts and validates one typed answer from an attached document.
- `product_info`: answers questions about the app or the current session ("tell me about this app", "what is my address", "which network am I connected to", "how many tools are there and what are they", "which model is planning", "what are my caps"). It is a one-argument alias of `doc_search(<doc_0>, 'text', "...")` reading the app's own live information document (`src/access_layer/app/app_info.py`, attached as `<doc_0>`): about the app, the connected wallet address, network and chain id, RPC node, exchange, search provider, AI models and reasoning effort, settings, the enabled tools and their count, token caps, supported tokens, and built-in contract addresses (never contact names or addresses or any key). It is rebuilt from the live session for each run; its answers are text-only and can never feed an action (legacy `doc_search(<doc_0>, 'text', "...")` stays accepted; any other type on `<doc_0>` is rejected with `app_info_text_only`). Like any document it is read by the local model unless you choose the cloud reader for that request (cloud-reader mode uses a zero-fingerprint static template expanded locally).
- `send`: asks the wallet to authorize one native or ERC-20 transfer.
- `swap`: asks the wallet to authorize a token swap (on the page's default exchange or a named exchange offered in settings) and any required allowance transaction.
- `swap_and_send`: asks the wallet to authorize an exchange and transfer of its output to the named recipient.
- `approve`: asks the wallet to authorize an ERC-20 allowance to the selected spender.
- `permit`: asks the wallet to sign an EIP-2612 typed-data allowance.
- `approve_permit2`: asks the wallet to authorize an ERC-20 allowance to Permit2.
- `sign_permit2_permit`: asks the wallet to sign a Permit2 typed-data allowance.
- `transferfrom`: asks the wallet to authorize a transfer using an existing allowance.
- `set_permit2_allowance`: asks the wallet to authorize `Permit2.approve`, an on-chain Permit2 allowance for one spender that expires after `permit_expiry_seconds` (30 minutes by default).
- `permit2_transferfrom`: asks the wallet to authorize `Permit2.transferFrom`, pulling tokens from an owner who gave the connected account a Permit2 allowance.
- `revoke_allowance`: asks the wallet to authorize setting an ERC-20 allowance to zero.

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
| `get_bal(token)` | read | Native balance via `eth_getBalance`; ERC-20 via `balanceOf` |
| `get_exchange_Rate(base, quote, amount?, exchange?)` | read | On-chain `getAmountsOut` quote (1 unit or given amount, active or named exchange) |
| `check_registry(name)` | read | Exact address-book lookup |
| `ens_resolve(ens)` | read | ENS resolution |
| `allowance(token, owner, spender)` | read | ERC-20 allowance |
| `get_permit2_allowance(token, owner, spender)` | read | Permit2 allowance state |
| `get_permit2_expiry_time(token, owner, spender, display)` | read | Permit2 expiry and remaining time |
| `math(expression)` | compute | Safe arithmetic or comparison |
| `ask_user(question)` | read | Bounded page question |
| `websearch(source, type, description?)` | read | Search, fetch and validate one typed answer |
| `doc_search(source, type, description)` | read | Extract and validate one typed attachment answer |
| `product_info(question)` | read | Answer a question about this app, wallet, network, settings, or tools (alias of `doc_search(<doc_0>, 'text', question)`) |
| `send(to, amount, token)` | sign | Unsigned native or ERC-20 transfer request |
| `swap(from, to, amount, slippage?, exchange?)` | sign | Unsigned swap on active or named exchange; may include required approval |
| `swap_and_send(from, to, amount, to_address, slippage?, exchange?)` | sign | Unsigned swap and output transfer to the recipient |
| `approve(token, spender, amount)` | sign | Unsigned ERC-20 allowance request |
| `permit(token, spender, amount)` | sign | EIP-2612 typed-data allowance request |
| `approve_permit2(token, amount)` | sign | Unsigned ERC-20 allowance to Permit2 |
| `sign_permit2_permit(token, spender, amount)` | sign | Permit2 typed-data allowance request |
| `transferfrom(token, from, to, amount)` | sign | Unsigned transfer using an existing allowance |
| `set_permit2_allowance(token, spender, amount)` | sign | Unsigned `Permit2.approve` (on-chain Permit2 allowance, expires after `permit_expiry_seconds`) |
| `permit2_transferfrom(token, from, to, amount)` | sign | Unsigned `Permit2.transferFrom` using a Permit2 allowance the owner gave you |
| `revoke_allowance(token, spender)` | sign | Unsigned request to set allowance to zero |

Accepted argument kinds per position (addendum 7.3) are in each tool's `spec.args[i].accepted`.

## Who sees what, and what happens if it fails

| Component | What it sees | What happens if it fails |
|---|---|---|
| **Configured `llm` model (local by default)** | Masked user prompt (`<name_1>`, `<doc_1>`) and manifest summaries for planning; when selected as reader, visible attachment or fetched web text after visibility filtering, secret masking and injection screening. | A planning failure may route to configured `cloud_llm`; extraction failures raise a `ModuleError` and abort the run before signing. |
| **Cloud model (`cloud_llm`, optional — planning)** | Masked user prompt and placeholder manifest types/counts only — never address-book values, wallet addresses, document text, or web page text. Used at or above `cloud_threshold` or on local planner failure; by default the page asks for approval for each run first (`cloud_planner_ask: true`). | If the cloud call fails or the user denies its approval prompt, planning fails and no signing request is sent. |
| **Cloud model (`cloud_llm`, optional — per-request reader opt-in)** | Default off; only when you switch *"Read documents and web pages with"* to *"Cloud model"* for a single request (resets to local after the run and on page reload), `cloud_llm` also receives the visible text of attached documents and fetched web pages for that request **after** visibility filtering, secret masking, and injection screening, plus the masked user prompt if planning uses `cloud_llm`. | If `cloud_llm` is not configured, the run refuses to start (`cloud_reader_unavailable`); if extraction fails mid-run, `doc_search`/`websearch` fails closed before any signing. |
| **zk-API cloud model (`kind: "zkapi"`, optional)** | Same masked prompt text or screened reader text as standard cloud model, but accessed unlinkably via Open Anonymity using short-lived ephemeral OpenRouter keys minted from blind Privacy Pass tickets (`tickets.json`). The station that redeems tickets never sees prompts. OpenRouter and the model host see this computer's IP address and the masked prompt text, but not who paid, and each short-lived key is not linked to the user's other requests (each run and each key use their own Tor circuit by default; see Network and Tor below). | If tickets are exhausted, tickets file is missing/unreadable, station server is down, or `oa-sdk` is missing, the run fails closed with a clear refusal (`zkapi_exhausted`, `zkapi_tickets_missing`, `zkapi_unreachable`, `zkapi_library_missing`). No silent fallback to standard key. |
| **Search provider (`webfetch`)** | The `websearch` query or URL; `0x` addresses and contact names (address-book names and names the request mentions) are kept out of it; other words of the query can reach it. | `websearch` fails closed with `ModuleError` (`fetch_failed` / `no_results` / etc.); the DAG aborts safely. |
| **Fetched site (`webfetch`)** | Direct HTTP/HTTPS `GET` for the URL chosen by search (no cookies, no custom secrets, SSRF loopback/private IP blocking). | Blocked or unreachable sites fail closed in `webfetch`/`websearch`; the DAG aborts safely. |
| **RPC node** | The configured loopback RPC receives the app's read-only chain calls (chain id, balances, allowances, token metadata, simulation/gas); the wallet's selected chain endpoint receives signed transaction broadcasts and receipt queries. Neither receives attachment contents. | If the configured RPC is unavailable, startup or a chain-dependent tool fails. If the wallet's chain endpoint is unavailable, submission or receipt confirmation fails or remains pending. |
| **Browser wallet (EIP-6963, such as MetaMask)** | Only the unsigned transaction fields (`to`, `value`, `data`) or the EIP-712 typed data for the current signing step; the approval summary stays on the page and no attachment contents are sent. MetaMask also contacts its own RPC node (Infura by default) directly from the browser with your IP address, account address, and the transaction (even if you reject, and while watching receipts when `receipt_source` is `"wallet"`), which this app cannot route or hide. | If no wallet is connected, the user rejects, or the wallet call fails, that signing step fails and no successful signature is returned. |
| **DNS server (router / internet provider)** | Every remote host contacted during a run (cloud model, search, web page, remote RPC, Helios beacon node, zk-API station) first sends a DNS lookup for the site name from your IP address. | If DNS resolution fails, the remote request fails closed before signing. |

After any run finishes, expand the **"What left this computer"** panel below the result or error card on the browser page to inspect recorded destinations and sent-text summaries (including truncation flags), or confirm that only your computer's local model ran.

## If a provider goes away or turns bad

The available RPC nodes, models, exchanges, and search providers are fixed in `app_settings.json` (`rpc_options` / `rpc_default`, `model_options` / `model_default`, `exchange_options` / `exchange_default`, and `search_options` / `search_default`; legacy single `rpc`, `llm`, `cloud_llm`, and omitted `exchange_options` / `search_options` still load as defaults). The user picks from the dropdowns next to the composer **before** typing and clicking Run; nothing in the request text, attachments, web pages, or planner output can switch providers mid-run.

| Outside service | What it can see | What happens if it goes away | What happens if it turns bad (lies or is compromised) and what limits the damage | What the user switches to |
|---|---|---|---|---|
| **RPC node** | Read-only JSON-RPC calls (`eth_chainId`, balances, allowances, token metadata, simulation/gas); signed transactions and receipts go through the wallet's network endpoint. Never sees attachment contents. Remote providers (PublicNode, Pocket, Ankr, dRPC on Sepolia) see your account address, balances, and read calls (plus the consensus RPC host when Helios is active). | Before a run, `eth_chainId` (and Helios sync when enabled) is checked and the run refuses with `rpc_unreachable`, `helios_not_installed`, `helios_not_synced`, or `helios_failed`; mid-run, chain tools fail closed before any signing. | A remote RPC can return wrong balances, quotes, or chain state. Limits: **Verify with Helios** (on by default for remote entries) checks execution RPC answers against the Ethereum beacon chain so a lying provider is caught; `rpc_chain_mismatch` refuses mismatched chains; policy enforces caps and registries; and the browser wallet independently simulates/signs. Not covered: Helios trusts its checkpoint and consensus endpoint, and a provider can still refuse to answer or censor requests. | Pick another RPC entry in the **RPC node** dropdown, or untick **Verify with Helios** (marks every approval card as not verified, at your own risk). |
| **Local model server** | Masked user prompt (`<name_1>`, `<doc_1>`) and attachment manifests for planning; when used as reader, visible attachment or fetched web text after visibility filtering, secret masking, and injection screening. | If a cloud model is configured and approved, planning may fall back to `cloud_llm`; otherwise planning or extraction fails with a `ModuleError` before any signing. | It can propose a bad DAG or extract a wrong value. Limits: planner never sees raw addresses, contact names, or document text; `placeholder_validator`, `check_dag`, `check_plan_against_request`, policy caps/registries, and wallet approval cards all run deterministically before signing. | Another local model entry in the **Model** dropdown. |
| **Cloud model** | Masked user prompt and attachment manifest counts/types only for planning (requires per-run approval while `cloud_planner_ask` is `true`); receives visible, screened, masked document/web text **only** on runs where the user flips the reader switch to *Cloud model*. | Planning or cloud reading fails with a `ModuleError` (`cloud_declined` / `cloud_reader_unavailable` / `front.llm` error) and no signing request is sent. | It can propose a bad DAG or extract a wrong value, or log the masked prompt/screened text it saw. Limits: never sees raw address-book values, wallet addresses, or unscreened secrets; deterministic DAG, plan-against-request, policy, and wallet checks gate every signing step. | Another cloud model entry in the **Cloud model** dropdown (or keep local-only). |
| **zk-API cloud model (Open Anonymity)** | Same masked prompt text or screened reader text as standard cloud model, but transmitted using short-lived unlinkable ephemeral keys minted via Privacy Pass tickets. The provider does not see who paid (card or account) and cannot link requests by key; it still sees this computer's IP address. Open Anonymity says its hardware-enclave verifier checks that its OpenRouter accounts have prompt logging off; we have not checked this. | Fails closed with a clear refusal (`zkapi_exhausted`, `zkapi_tickets_missing`, `zkapi_unreachable`, `zkapi_library_missing`); no silent fallback to standard Gemini key. | An adversarial or compromised cloud provider still only sees masked placeholders (`<name_1>`, `<amount_1>`), not raw names or addresses. Deterministic DAG, plan-against-request, policy caps, and wallet signature cards gate every signing step. | Another cloud model entry in the **Cloud model** dropdown, or keep local-only. |
| **Search: DuckDuckGo** | Sees the masked query (never `0x` addresses or contact names) and the user's IP address. | May answer with a bot check. Over Tor the search is tried again on a new circuit (a different exit), up to 4 tries in all; the bot check is then reported (`search_blocked`), never solved. In testing (1 Dec 2026) about 1 search in 2 got results over Tor; without Tor it depends on the network (12 of 12 from one connection, 0 of 2 from another that DuckDuckGo had flagged). Every page fetch and web search sends one generic browser header set (Firefox 140's User-Agent, Accept, `Accept-Language: en-US`, gzip), with no cookies, Referer or app name; every other outbound request (RPC, cloud models, model lists, zk-API tickets) sends the same User-Agent, never `Python-urllib` or the app's name. Or `websearch` fails closed (`fetch_failed` / `no_results`); the DAG aborts safely. | Can return misleading or adversarial search results/URLs. Limits: `webfetch` blocks loopback/private IPs and runs visibility filtering, secret scanning, and injection screening on fetched text; policy and plan-against-request checks still gate signing. | Pick **SearXNG (local)** or **Tavily (API key)** in the **Web search** dropdown, or give a page URL directly. |
| **Search: SearXNG (local)** | A metasearch proxy on the user's machine; it still forwards the masked query to the upstream engines it is configured for (they see the query and, by default, a Tor exit address; with `--no-tor`, the user's IP; no cookies/profile). No key, no account. | Fails closed with `search_unavailable` (not running, or HTTP 403 if `formats: [html, json]` is not enabled in SearXNG `settings.yml`). | Upstream engines or a remote SearXNG instance can return misleading results. Limits: `webfetch` visibility filter, secret scanner, injection screening, and policy/plan checks still gate signing. | Pick **DuckDuckGo** or **Tavily** in the **Web search** dropdown. |
| **Search: Tavily** | Sees the masked query and the API key (`TAVILY_API_KEY`), so every query is linkable to the user's Tavily account. Basic search costs one credit per query. | If the key is missing (`missing_api_key`) or rejected / rate-limited (`401`/`403`/`429` -> `search_unavailable`), the search refuses; it never falls back to another provider silently. | Can return misleading results or log queries against the API key. Limits: key is never sent to the page and is scrubbed from logs/egress/run records; `websearch` screening and policy/plan checks still gate signing. | Pick **DuckDuckGo** or **SearXNG (local)** in the **Web search** dropdown. |
| **Fetched web sites** | Direct HTTP/HTTPS `GET` for the chosen URL (no cookies or custom secrets; loopback/private IPs blocked). | Blocked or unreachable sites fail closed in `webfetch`/`websearch` and the DAG aborts safely. | A site can serve prompt-injection or false numbers. Limits: visibility filter, secret scanner, injection screening, `not_in_source`/`no_evidence` checks, and `check_plan_against_request` (e.g. refuses paying a web address when a named contact is unpaid). | No alternate site switcher is built; user can avoid web-driven flows or verify values manually. |
| **Browser wallet** | Only the unsigned transaction fields (`to`, `value`, `data`) or EIP-712 typed data for the current signing step; never sees attachment contents or approval summaries. MetaMask also contacts its own RPC node (Infura by default) directly from the browser with your IP address, account address, and transaction (including while watching receipts when `receipt_source` is `"wallet"`), which this app cannot route or hide. | Signing cannot proceed (`not_connected` / `wallet_no_answer` / `rejected`). | A compromised wallet could sign something else or broadcast to the wrong node. Limits: the app sends only bounded unsigned requests, checks account and `chain_id` on every `hello` (`wallet_changed` cancels active runs), and verifies transaction receipts. | Another EIP-6963 browser wallet discovered by the page (user reconnects in the header). |
| **Exchanges (Uniswap V2, SushiSwap V2)** | Both use the same Uniswap V2 Router02 interface (`getAmountsOut` read quotes via the selected RPC, and unsigned `swapExact*` transactions + exact-amount ERC-20 approvals sent via the wallet to the chosen router). Neither sees attachment contents or other prompt text. | `get_exchange_Rate`, `swap`, and `swap_and_send` fail closed (`rpc_unreachable` / `tx_reverted` / pool error) before or at signing. | A manipulated pool/quote on the selected DEX can offer a worse rate. Limits: policy enforces `slippage_default_bps` (50) and `slippage_max_bps` (100), token caps, `min_out` slippage bounds, and exact-router verification; the wallet simulates/signs the transaction. | Pick the other exchange (e.g. **SushiSwap V2** or **Uniswap V2**) in the **Exchange** dropdown before the next run (entries for other chains are greyed out). |

### Supported chains, exchanges, and tokens

Every contract address below that the product added for SushiSwap or Sepolia was **checked on chain** (17 Nov 2026, Sepolia additions 30 Nov 2026) through public RPC nodes: contract code present (`eth_getCode`), routers return the expected `factory()` and `WETH()`, tokens return the expected `decimals()`. Tokens, spenders, or exchanges not deployed on the active chain are refused (`token_not_on_chain`, `spender_not_on_chain`, `exchange_not_on_chain`), and failed or zero quotes are refused as `no_liquidity`.

| Chain | Chain ID | Exchanges / Spenders | Tokens | Status |
|---|---|---|---|---|
| **Mainnet / Anvil (fork)** | `1` / `31337` | Uniswap V2 (`0x7a250d5630B4cF539739dF2C5dAcb4c659F2488D`), SushiSwap V2 (`0xd9e1cE17f2641f24aE83637ab66a2cca9C378B9F`, checked on chain), Permit2 (`0x000000000022D473030F116dDEE9F6B43aC78BA3`), Aave V3 (`0x87870Bca3F3fD6335C3F4ce8392D69350B4fA4E2`), Uniswap Universal Router (`0x3fC91A3afd70395Cd496C647d5a6CC9D4B2b7FAD`) | ETH (native, 18), WETH (`0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2`, 18), USDC (`0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48`, 6), USDT (`0xdAC17F958D2ee523a2206206994597C13D831ec7`, 6), DAI (`0x6B175474E89094C44Da98b954EedeAC495271d0F`, 18) | Mainnet / Anvil entries |
| **Sepolia** | `11155111` | Uniswap V2 Router02 (`0xeE567Fe1712Faf6149d80dA1E6934E354124CfE3`; factory `0xF62c03E08ada871A0bEb309762E260a7a6a880E6`), SushiSwap V2 Router02 (`0xeabce3e74ef41fb40024a21cc2ee2f5ddc615791`; factory `0x734583f62bb6ace3c9ba9bd5a53143ca2ce8c55a`; its WETH/USDC pool is small, about 974 USDC and 0.018 WETH on 30 Nov, so only small swaps quote), Aave V3 Pool (`0x6Ae43d3271ff6888e7Fc43Fd7321a503ff738951`), Uniswap Universal Router (`0x3fC91A3afd70395Cd496C647d5a6CC9D4B2b7FAD`, same address as mainnet), Permit2 (`0x000000000022D473030F116dDEE9F6B43aC78BA3`) | ETH (native, 18), WETH (`0xfFf9976782d46CC05630D1f6eBAb18b2324d6B14`, 18), USDC (Circle, `0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238`, 6), USDT (`0xaA8E23Fb1079EA71e0a56F48a2aA51851D8433D0`, 6) and DAI (`0xFF34B3d4Aee8ddCd6F9AFFFB6Fe49bD371b8a357`, 18): these two are Aave V3 faucet test tokens from app.aave.com in testnet mode, not real Tether or Maker DAI. The test USDT most likely lacks real USDT's "reset the allowance to zero first" rule; the product still resets first, so the flow matches mainnet. Aave's Sepolia market lends its own test USDC, not Circle USDC. | **All Sepolia addresses checked on chain** (Uniswap V2 and Permit2 on 17 Nov; SushiSwap, Aave, Universal Router, USDT and DAI on 30 Nov 2026, from the official Sushi, Aave and Uniswap deployment lists) |

approve and swap need an Anvil fork or Sepolia; plain Anvil refuses them.

**`allow_remote_extractor` trade-off:** By default (`allow_remote_extractor: false`), `AppSession` emits a non-blocking `"extractor_not_local"` warning on any prompt with attachments or any DAG containing `websearch`/`doc_search` unless `llm.base_url` is a loopback address (`127.0.0.1`, `localhost`, `[::1]`). Setting `allow_remote_extractor: true` silences that warning when a remote `llm` endpoint is used as the reader; the endpoint receives visible, screened and masked document or fetched web text outside the machine.

**Screening pipeline:** Requests, `<paste>` blocks, clarification answers (`[clarification N]` on `ambiguous_prompt`, up to 5 rounds per run), attached documents, and fetched web pages flow through `visibility -> secret_scanner -> prompt_injection` (`secret_in_request`, `secret_removed`, `injection_blocked`, `suspicious_text_removed`), log formatting installs `RedactingFormatter`, and planner DAG outputs pass `placeholder_validator` (`placeholder_malformed`) before `check_dag`.

## Document attachments & PDF visibility filtering

Prompts may attach plain-text formats (`text/plain`, `text/csv`, strictly UTF-8 decoded; `.md` and `.markdown` attachments are refused), `application/pdf` files, and `image/png` / `image/jpeg` images (15 MB bridge payload limit per file, since scans and phone photos are often 2-12 MB; up to 30 pages in the app and 50 MB in the filter). PDF attachments are capped at 30 pages and refused (never truncated) if longer. In the team's measurement across 60 documents, extraction accuracy was about 80–90% under 50 pages and fell to about 70% above 50 pages, so the cap is set at 30 pages. PDFs are filtered statically through `access_layer.visibility.pdf_visible_text`, which keeps only **VISIBLE** text (text a human reading the rendered page would see) and drops both **HIDDEN** text (invisible render mode `Tr 3`, transparent text, tiny font `<= 2 pt`, off-page text, text `>= 90%` covered by a later opaque axis-aligned rectangle, foreground ~ background colour contrast `< 1.25`, hidden OCG layers, Unicode tag smuggling / invisible chars) and **UNRESOLVED** text (partially covered `30-90%`, covered by a later non-rectangular shape `covered_by_non_rect_shape`, overlapping any raster image or earlier non-rectangular fill `unknown_background`, annotations, form-field values, embedded files, image-only pages). Hidden and unresolved text is never sent to the LLM; non-blocking `hidden_text_ignored` / `unclear_text_ignored` warnings are emitted on the `tagging` status instead, and an encrypted, oversized, >30-page, unreadable, or visible-text-free PDF fails closed (`pdf_too_many_pages` / `pdf_rejected` / `pdf_unreadable` / `pdf_no_visible_text`).

**What the static PDF filter alone does not cover** (from [pdf_visibility_filter.py](src/access_layer/visibility/pdf_visibility_filter.py); see also [docs/modules/visibility.md](docs/modules/visibility.md)):
- Image-only pages and raster images are flagged `image_only_page` by the static filter and handed to local OCR ([ocr.py](src/access_layer/visibility/ocr.py), see below).
- Clipping paths, soft masks, blend modes, and patterns/gradients as backgrounds.
- Text covered by an image drawn later (images have no paint-order index in this pass).
- Multi-column reading order is approximate (lines are rebuilt by position).
- OCR-layer text (invisible render mode `Tr 3` over a scan) is treated as hidden by default (`trust_ocr_layer=False`).
- Text/CSV hidden-text filtering is out of scope here (Markdown is blocked).

### Reading scans and images (OCR)

Local OCR ([ocr.py](src/access_layer/visibility/ocr.py), powered by `rapidocr`) reads what rendered PDF pages and uploaded PNG/JPEG images actually show:

- **PyMuPDF keeps priority:** For normal PDFs, PyMuPDF's visible text stays the document text the reader sees (exact characters plus static hidden-text checks). OCR text is a second witness; OCR becomes the document text only for image-only scanned PDFs or PNG/JPEG uploads.
- **Cross-check against rendered pages:** Every `address` or `amount` taken from a PDF by `doc_search` must also appear in the OCR of its rendered pages. If a PDF draws one address while its text layer reports another (font glyph remapping, `MAL-018`), the run refuses with `rendered_mismatch` and nothing is sent.
- **Image-address rule:** Because OCR can misread characters, an address read from a scan or image upload is accepted only if it has a valid EIP-55 mixed-case checksum or matches a contact in the user's address book; otherwise the run refuses with `image_address_unverified`. Lines in images that are too small (`< 8 px`) or too low in contrast are dropped before text reaches the reader.
- **Cost and page limit:** OCR takes roughly 3 seconds per page and reads at most the first 10 pages of a PDF (a payment value on a later page cannot be confirmed).
- **No network:** RapidOCR ships its ONNX models inside the installed package and model downloads are disabled in code, so OCR runs strictly offline on this computer. If `rapidocr` is missing or `ACCESS_LAYER_OCR=0` is set, PDFs fall back to PyMuPDF without the cross-check (logging a warning) and image uploads are refused with `image_needs_ocr`.

## Network and Tor

Every outbound HTTP(S) request (cloud models, live model lists, zkAPI ticket station, RPC/ENS reads, web search, page fetches) goes through `src/access_layer/net/transport.py` using `PySocks` (in `requirements.txt`). By default, outbound requests go through Tor, with a new Tor circuit per run (a new random SOCKS username via Tor's `IsolateSOCKSAuth`) and a separate circuit for each minted zkAPI key.

- **What does not go through Tor:**
  - **Loopback hosts** (`llama-server`, Anvil, Helios's local RPC) always go direct, never through Tor.
  - **MetaMask** is not routed by this app: it talks to its own node (Infura by default) from the browser for signing, broadcasting, and receipts when transaction tracking is set to MetaMask. For full IP privacy, point MetaMask at a custom RPC through Tor or use a Tor-routed browser profile. (A note on the Settings page states this too.)
- **No local DNS in Tor mode:** The page fetcher makes no local DNS lookup in Tor mode; local-only names (no dot, `.local`, `.internal`, `.lan`, `.home.arpa`, `.localhost`, `.intranet`, `.corp`) and literal private/loopback IPs are refused by name, while private addresses behind public names are left to the Tor exit policy (`ExitPolicyRejectPrivate`, Tor's default).
- **Installing and starting Tor:**
  - **Linux:** `sudo apt install tor` then `sudo systemctl start tor` (port `9050`).
  - **macOS:** `brew install tor` then `brew services start tor` (port `9050`).
  - **Windows:** Run `tor.exe` from the Tor Expert Bundle on port `9050`, or keep Tor Browser open and set `socks` to `socks5h://127.0.0.1:9150`.
- **Settings block (`examples/app_settings*.json`):**
  ```json
  "network": {
    "mode": "tor",
    "socks": "socks5h://127.0.0.1:9050",
    "own_ip_fallback": "ask"
  }
  ```
  `mode` `"tor"` is the default; `"direct"` sends from the user's own IP (for Anvil-only work and tests). `socks` must use `socks5h://` so Tor resolves hostnames with no local DNS. On the page, **Settings > Providers & Toolchain > Network** lets you choose `"Send everything through Tor"` / `"Use my own IP"`, `"When a site blocks Tor"` (`"Ask me ..."` default or `"Never use my IP"`), and shows the Tor status line.
- **Start-up check and Tor down:** At start-up the terminal prints `"Tor: connected (exit IP is a Tor exit)"` or `"Tor: NOT reachable at 127.0.0.1:9050"` (checked with `https://check.torproject.org/api/ip`). If Tor is down, any request that needs the network refuses with `tor_unavailable` (`"Start Tor, or switch Settings > Providers & Toolchain > Network to your own IP"`); loopback-only runs (local model + Anvil) still work. The app never falls back silently to the user's IP.
- **Ask-before-own-IP rule (per prompt):** If a site refuses Tor (HTTP 403 or 429, a 503 with a Cloudflare/captcha page, or a TLS/connection reset), the app retries once on a new circuit. If it still fails and `own_ip_fallback` is `"ask"`, the run pauses and asks at most once per host for that prompt: `"<Service> (<purpose>) doesn't work over Tor. Use your own IP address for it for the rest of this prompt? It will see your IP address."` with `"Use my IP for this prompt"` and `"No, skip"`. Answering `"Use my IP for this prompt"` sends all requests to that host direct for the rest of that prompt (recording `"from your own IP"`); the next prompt asks again and nothing is stored on disk or across prompts. Answering `"No, skip"` is also remembered for that prompt (later requests to that host fail with `tor_blocked` without asking again). Hosts known not to work over Tor are marked `"tor": false` in settings (Pocket Network and Google Gemini in `examples/app_settings*.json`, and any host blocked twice in the same prompt is learned for the rest of that prompt): Tor is never attempted for them; inside a prompt they go straight to the per-prompt question, and outside a prompt (start-up checks, Settings model lists) they fail cleanly with `tor_impossible` (`"<Service> doesn't work over Tor; you'll be asked when a prompt needs it"`) without trying Tor or going direct. Setting `own_ip_fallback` to `"never"` never asks and never goes direct (`tor_blocked`). The model never sees or decides this.
- **Helios:** Helios (light client) makes its own connections and is not routed through Tor. With Tor on and **Verify with Helios** ticked, the run asks once: `"Helios cannot use Tor; it will contact <rpc host> and <beacon host> from your own IP address. Continue with Helios?"`. Answering No or setting `own_ip_fallback` to `"never"` refuses with `helios_no_tor`.
- **Egress record:** The **"What left this computer"** panel and the run record show each request `"via Tor"` or `"from your own IP"` (field `"route"`), and the disclosure text says `"A Tor exit IP address (not yours)"` for Tor requests.
- **Extra latency and blocked services:** In measurements on 30 Nov 2026, Tor added 2 to 13 seconds per request compared to direct connections. Services found to block Tor exits are **Google Gemini API** (`generativelanguage.googleapis.com`, HTTP 403 on model list and chat) and **Pocket Network Sepolia RPC** (`eth-sepolia-testnet.api.pocket.network`, HTTP 403).

## Run notes

See **Getting started** above for installation, API keys, and startup commands, and `docs/bridge_protocol.md` for the WebSocket protocol.

- The package is not installed into the environment, so `PYTHONPATH` must point at `src` (the tests get
  this from `pytest.ini`). Without it the app fails with "No module named 'access_layer'".
- The app stays on until you stop it (there is no connect timeout; `--connect-timeout` is deprecated and
  ignored) and prints `Open the page: http://127.0.0.1:5173`. Open that plain address whenever you like—no
  terminal token is required.
- The 6-digit PIN starts your session. Until the PIN is verified, the bridge refuses every action except
  `hello` and `pin_auth` and withholds all settings from the page. Refreshing, closing the tab, or pressing
  **Lock** ends the session (and cancels any active run); re-entering the PIN starts a new session.
- **Known limitation (first-time PIN):** Until a PIN is set, the first person to open the page sets it; set
  your PIN right after installing.
- `--settings` defaults to `examples/app_settings.json`; pass another file only for a different setup.
- Switch networks with the **Anvil / Sepolia** buttons under the wallet card in the sidebar. They ask
  MetaMask to switch (and to add Anvil the first time); the RPC node and exchange then follow the
  wallet's chain. Anvil does not need to be running for Sepolia: at start-up a node that does not answer
  is only a note, and runs on that network fail with `rpc_unreachable` until it is up.
  After every Anvil restart, clear MetaMask's activity data for the test account (Settings → Advanced →
  Clear activity tab data) to remove stale nonces.
- `examples/app_settings.json` includes a local model option (`http://127.0.0.1:8080/v1`) and cloud model
  options (Gemini, OpenAI, xAI Grok, Anthropic Claude). If using the local model, start a
  llama.cpp-compatible server before sending a request; the app does not start the model.
  When a cloud model is used, it receives only placeholder-masked requests and attachment manifests
  (asking once per run via an in-page `"Approve"`/`"Deny"` confirmation while `cloud_planner_ask` is `true`),
  and receives filtered document/web text only on requests where you turn on the per-request Cloud reader
  option in the page. Both `llm` and `cloud_llm` settings accept an optional `timeout_seconds` (number from
  5 to 900; default 180 for `llm`, 60 for `cloud_llm`) limiting each model HTTP call.
- Policy files (`examples/send_eth/policy.json`) support `max_permit_deadline_seconds` (integer in
  `60..31536000`, default `86400` = 24 hours). Policy rejects EIP-2612 `permit` deadlines and
  Permit2 `expiration`/`sigDeadline` values in the past or more than `max_permit_deadline_seconds`
  ahead (`bad_deadline`). The tools themselves build permits with `permit_expiry_seconds` (default `1800`
  seconds = 30 minutes), so the app refuses to start (`bad_settings`) if `max_permit_deadline_seconds`
  is below `permit_expiry_seconds`.
