# Failure analysis: measured costs

## FIX44: Tor for every outbound request

Measured on 30 Nov 2026 on a Linux machine (system `tor` service on `127.0.0.1:9050`), running the same requests over Tor vs direct (times in seconds):

| Request | Tor time (s) | Tor result | Direct time (s) | Direct result |
|---|---|---|---|---|
| Tor check (`check.torproject.org/api/ip`) | 1.7 | PASS | n/a | n/a |
| Model list zkAPI (Open Anonymity + OpenRouter) | 13.7 | PASS (347 models) | 5.8 | PASS |
| Model list Gemini (Google API) | 12.6 | BLOCKED (HTTP 403, retried on a new circuit) | 0.3 | PASS (20 models) |
| Cloud model call Gemini Flash | 8.2 | BLOCKED (HTTP 403) | 2.5 | PASS |
| zkAPI station `/chat/model-tickets` | 5.3 | PASS | 0.9 | PASS |
| RPC PublicNode (Sepolia) `eth_blockNumber` | 2.2 | PASS | 0.2 | PASS |
| RPC Pocket (Sepolia) `eth_blockNumber` | 6.8 | BLOCKED (HTTP 403) | 6.0 | PASS |
| Web search DuckDuckGo | 4.2 | PASS | 0.7 | FAIL (DuckDuckGo bot check on the home IP) |
| Page fetch `ethereum.org` | 8.5 | PASS | 0.7 | PASS |

When Tor was stopped (simulated with a closed port), start-up printed `Tor: NOT reachable at 127.0.0.1:9050`, network requests refused with `tor_unavailable`, and `llama-server` and Anvil (loopback) were not affected.

### Services that block Tor

- **Google Gemini API** (`generativelanguage.googleapis.com`): HTTP 403 on model list and chat.
- **Pocket Network Sepolia RPC** (`eth-sepolia-testnet.api.pocket.network`): HTTP 403.

### Helios

Helios (light client) makes its own connections and is not routed through Tor. With Tor on and **Verify with Helios** ticked, the run asks once: `"Helios cannot use Tor; it will contact <rpc host> and <beacon host> from your own IP address. Continue with Helios?"`. Answering No (or setting `own_ip_fallback` to `"never"`) refuses with `helios_no_tor`.

Helios was not tested with a running Helios process on the test machine (the Helios binary needs glibc 2.38, and that machine has 2.35).

### What was not tested

The following need API keys or a browser (or a newer glibc for Helios) and were not tested in this pass: OpenAI, Grok (xAI), Anthropic, Tavily, Ankr, dRPC, a zkAPI run with tickets, a MetaMask-signed send, and Helios.

### Gains and costs

- **Gains:** The cloud model, search engines, RPC nodes, and the zkAPI station see a Tor exit IP address, not this computer's IP. Each run gets a new Tor circuit (new random SOCKS username via Tor's `IsolateSOCKSAuth`) and each minted zkAPI key gets its own circuit, so requests of different runs and keys are not linked by IP.
- **Costs:** Extra latency (2 to 13 seconds per request in the measurements above), and services that block Tor exits require a per-prompt own-IP answer (`"Use my IP for this prompt"` when `own_ip_fallback` is `"ask"`) or fail with `tor_blocked`. Hosts known not to work with Tor (`"tor": false` in settings, such as Pocket Network and Google Gemini) skip Tor attempts and ask at most once per prompt.

## Wallet / RPC node block sync (`rpc_behind_wallet`)

MetaMask broadcasts signed transactions through its own RPC node (typically Infura), and the page watches for the receipt through the wallet provider (or a public RPC). The Python access layer reads chain state (receipt verification, balances, allowances, nonces, permit nonces, quotes, and gas estimates) through the app's configured RPC node. When those two nodes are several blocks apart, reads right after a mined transaction can see stale state (`transaction or receipt not found`, stale balance/allowance, or stale nonce).

- **Protection:** When the page reports a mined receipt, it sends the receipt's `block_number` (and `block_hash` when available) on the bridge `result` message. `dag.executor` wraps the run's RPC client in a per-run `SyncedRpcClient` that tracks the highest wallet-reported block (`min_block`). Before any subsequent chain read or receipt check, it polls `eth_blockNumber` every 1 s (up to 60 s, cancellable) until `eth_blockNumber >= min_block`, then reads at `"latest"`.
- **Failure (`core.rpc.rpc_behind_wallet`):** Raised when the app's RPC node still reports a block below the wallet's block after the 60 s wait. The error names both block numbers and advises selecting another RPC node in Settings or pointing the app at the same RPC node MetaMask uses.

## Red team round 2 (3 Dec 2026): limits left

| Finding | What is left | What would stop it |
|---|---|---|
| Settings vault | The plain template files stay on disk after the encrypted vault is made. The app stops reading them, refuses a missing vault and refuses an older vault copy, but anyone with file access can still read the template values. | Replace the templates with empty stubs after the first vault is made. |
| Vault without a keystore | Without an operating-system keystore the vault is protected by the PIN alone (PBKDF2, 200,000 rounds), the wrong-PIN record is plain JSON, and changing the PIN does not rotate the device key. A copied vault with a 6-digit PIN can be guessed offline. | A longer passphrase, or refusing to run without a keystore. |
| CSS hiding | Hiding through `!important` across rules, id specificity and inline `var()` fallbacks is not evaluated. Colours the filter cannot compute (`color()`, `color-mix()`, system colours, masks) are withheld with a warning; unknown theme variables keep the text with a warning. | Render the page in a headless browser and read only what is painted. |
| Masking | Word amounts ("a hundred", "half a million"), invoice ids, @handles and bc1 addresses reach the model unmasked. | Mask these shapes like numbers and addresses. |
| Tools list in the prompt | Tools turned off in Settings are named in the system prompt, which can tell one user's requests apart across zk-API keys. | Send the standard prompt to cloud hosts and filter tools only on this computer. |
| Other small gaps | Approval record outside the vault; quote details sent to the RPC not named in the egress list; preview vs live differences for swap allowance and Permit2; card wording without the account; contact lookup still works with the registry check off; slippage not in the strict no-click checks (bounded at 1%). | Listed in the failure log (FL-137 to FL-150). |
