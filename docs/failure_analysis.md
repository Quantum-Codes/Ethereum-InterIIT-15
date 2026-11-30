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
- **Costs:** Extra latency (2 to 13 seconds per request in the measurements above), and services that block Tor exits require a one-request own-IP answer (`"Use my IP once"` when `own_ip_fallback` is `"ask"`) or fail with `tor_blocked`.
