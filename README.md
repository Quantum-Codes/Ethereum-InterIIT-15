# Kibo: an access layer between an open-source AI model and your Ethereum wallet

Type what you want ("pay Alice 20 USDC for the invoice in this PDF", "swap 0.1 ETH to DAI on SushiSwap", "what has Uniswap been allowed to spend?"). Kibo uses an existing open-source model to work out the steps, checks every step against what you actually asked for and what you allowed, shows you exactly what will be signed, and hands an **unsigned** request to your own browser wallet. Kibo never holds a key, the team runs no server, and every outside service it touches can be swapped, turned off or lost without losing the wallet.

![Architecture: components, signing controls and information flows](diagram/3962_architecture.png)

*Full diagram: [`diagram/3962_architecture.pdf`](diagram/3962_architecture.pdf) (editable source in [`diagram/source/`](diagram/source/)). The alternative designs we compared are in [`diagram/`](diagram/) too.*

---

## The idea: nothing the model reads or writes is trusted

Prompt injection can't be filtered away with certainty: a model that reads attacker text can be talked into things. So Kibo doesn't rely on the model behaving. It **limits what a misbehaving model can do** with three walls, and treats every input as untrusted: web pages, documents, pasted text, tool and RPC responses, and **the language model itself**.

**Wall 1: the planner never sees untrusted content.** The planning model gets your request with addresses, names, amounts, URLs and pasted blocks masked into placeholders (`<crypto_address_1>`, `<name_2>`, `<amount_1>`), plus a manifest of attachments. It never sees a document's or web page's text. Reading happens later, in an isolated `doc_search` or `websearch` step. That reader can only fill a typed slot the plan already has: an address, an amount or a yes/no. Its answer must appear verbatim in the visible source (`not_in_source` otherwise), and it **cannot add, remove or redirect a step**. Hidden instructions in an invoice can at worst return a wrong value for a slot, and the checks below catch that.

> Why this design: in our planner benchmark, **90–100% of runs across every local model obeyed instructions injected into a document or paste** when the model read that text directly. Moving reading into an isolated step makes that behaviour irrelevant to what gets signed. ([`docs/failure_analysis.md` §1.1](docs/failure_analysis.md))

**Wall 2: the model's output is checked by code, not trusted.** Every plan passes deterministic checks before you see a card. Each value is tagged with where it came from: `user`, `address_book`, `chain`, `doc`, `web`, `paste` or `planner`. A value only the model produced is never enough on its own. An amount the model invented is refused (`planner_only_amount`), and model-only or document-sourced recipients never auto-approve. The approval cards are rendered by code from the exact request, never written by a model. What each model output is checked by, and what a hostile model could still do, is in [`docs/THREAT_MODEL.md` §4.2](docs/THREAT_MODEL.md).

**Wall 3: nothing in Kibo can sign.** There are no signing primitives anywhere in `source/src/`. Signing tools emit unsigned `{to, value, data}` transactions or EIP-712 typed data. Your EIP-6963 wallet (e.g. MetaMask) shows the request and signs it, or doesn't. That is the eligibility gate built into the architecture: **no team-held keys, no server that can sign.**

---

## Static checks around the model

These run in code, around every model call, on every request. A model mistake, a bad model or a successful injection all meet the same checks.

| Stage | What it catches |
|---|---|
| **Secret scanner** (`screening/secret_scanner.py`) | Seed phrases (BIP-39, including split across lines), 64-hex private keys (including whitespace-split), Base58 keys, API keys (`sk-…`, `sk-ant-…`, `sk-or-v1-…`, `tvly-…`). Your own secrets abort the request (`secret_in_request`) before any model sees them; secrets inside attachments are redacted from model input, logs and outbound requests. |
| **Unicode / ASCII smuggling** (`screening/prompt_injection.py`, `front/tagger.py`) | Invisible Unicode Tag characters (U+E0000–E007F), bidi overrides, runs of zero-width characters, hidden characters between digits of an amount or address (`unicode_smuggling`), and paste-tag breakouts like `</pa\u200Bste>`. |
| **Injection screening** | Rule-based detection of instruction-like text in untrusted content, shown as `[UNTRUSTED]` warnings. It is a signal, not the wall: Wall 1 holds even when screening misses plain-prose instructions. |
| **Hidden-text filters** (`visibility/`) | PDFs: white or tiny text, off-page or covered text, invisible render modes, glyph-remapped fonts, stroked-path text, with fail-closed OCR of what is actually rendered. HTML: `display:none`, off-screen and zero-scale transforms, `<bdo>`/bidi tricks, CSS-variable colour tricks (including `lab`/`oklch`), boilerplate lifted from hidden ancestors. Only text a human would see reaches the reader. |
| **Placeholder validator** | The plan may use only placeholders that exist in your masked request; it can't invent an address or amount. |
| **DAG static checks** (`dag/static_checks.py`) | Tool and argument types, that data from wallet reads can't flow into a web request (no exfiltration path), cycles, duplicate actions. |
| **Plan-against-request check** (`policy/plan_request.py`) | After planning and before any card, it compares the plan with **what you typed**. It refuses: paying a document or web address when the contact you named is never paid; a token you never mentioned; an approval, permit or revoke you didn't ask for; the same action twice; a protocol or exchange other than the one you named; amounts over your stated total. |
| **Policy and exact verification** (`policy/_verify.py`, `caps.py`) | Each signing request is rebuilt from the plan and compared byte for byte: recipient, token, amount, router, spender, deadline, calldata. It also enforces per-request spending caps, slippage limit (100 bps), Permit2 expiry, and known router and spender allowlists per chain. |
| **SSRF and network rules** (`webfetch/`, `net/`) | Private, loopback and link-local IPs are blocked before and after redirects. Cross-host and FTP/file/data redirects are refused. Every request is routed through one transport that enforces Tor when Tor mode is on. |

You also see the plan as a graph ("Run this plan?") before anything runs, and a deterministic card for each signing step.

---

## Understanding what you meant, without trusting the model's reading of it

- **Clarification:** when an amount, recipient, token or chain is missing or conflicting, Kibo asks, up to five rounds. Each answer is screened, added to the original request, and the plan is made from scratch; no earlier plan or tool result carries over.
- **Explain, prepare and sign are separate:** questions ("what's my USDC balance?", "what is Permit2?") produce read-only answers; **Preview only** runs the whole plan and every check, then shows each signing card *without* an Approve button and never contacts the wallet. Signing always ends in your wallet.
- **Spending limits and ongoing permissions:** per-request caps; auto-approve only for plain sends and swaps to you or your address book within a limit you set. **Allowance-granting actions (`approve`, `permit`, Permit2) never auto-approve.** `list_approvals` and `revoke_allowance` show and remove standing permissions.

---

## Privacy: what leaves the computer, and why

- **Masking before any model call:** contact names, addresses, amounts, URLs and pasted blocks become placeholders. A cloud model sees the shape of the request, not your contacts.
- **Tor by default** for model, RPC, search and page requests, with a per-host circuit. If a service blocks Tor, Kibo asks before using your own IP for that one prompt; it never falls back silently.
- **Local model by default** (`llama-server` with Gemma 4 E4B). Cloud planning is opt-in and asked per run.
- **OA chat option:** cloud models paid with unlinkable Privacy Pass tickets, so the provider can't tie prompts to a payment identity.
- **"What left this computer"** is shown after every run: every outbound request, to which host, through Tor or your IP, and the exact text sent. It also covers what isn't routed by us: DNS lookups and your wallet's own RPC traffic.
- **Public data:** a transaction shows on chain what any wallet transaction shows (from, to, amount, token). Kibo adds no memo, name or note to calldata.

---

## The walk-away test

*What happens if every developer on this team walks away tomorrow, a couple of model providers shut down, and the RPC we used goes dark?*

**Kibo keeps working, because it depends on none of them.**

- **The team disappears:** we run **zero servers, relays, accounts or update checks**, and there is no telemetry. Everything runs on your machine: `python source/launch.py start`. There is nothing of ours to switch off.
- **Every model provider disappears:** the default planner is a local open-weights model (Gemma 4 E4B, GGUF) on `llama.cpp` on your own hardware. Any other GGUF model, or any OpenAI-compatible endpoint, plugs in through settings.
- **Your RPC goes dark or lies:** choose any other entry in `rpc_options`, your own node, or a local Anvil fork. **Verify with Helios** checks reads against Ethereum's consensus with a light client instead of trusting the RPC.
- **Search goes away:** DuckDuckGo, a local SearXNG you run yourself, or Tavily. Or no search at all: paste the page or attach the document.
- **Your wallet extension goes away:** any EIP-6963 wallet works; Kibo never had your keys, so nothing is lost.
- **An exchange dries up:** switch between Uniswap V2 and SushiSwap V2 per request.
- **Tor is blocked:** switch Network to direct; every request it then sends from your IP is still listed in "What left this computer".
- **GitHub or Hugging Face go away after setup:** the launcher pins every download to a version and SHA-256 (Tor Expert Bundle, llama.cpp, the model), from the upstream projects, not from us. Once set up, the launcher fetches nothing again.

Nothing in the core flow (planning, checking, approving, signing) needs a service operated by us or any single company.

## If a provider goes away or turns bad

| Outside service | What it sees | If it goes away | If it turns bad: what limits the damage | What you switch to |
|---|---|---|---|---|
| **RPC node** | Read-only JSON-RPC calls, over Tor (or your IP if that entry has `"tor": false`) | Refuses before signing (`rpc_unreachable`, `helios_not_synced`) | **Verify with Helios** checks consensus proofs; caps, slippage limits and the wallet's own simulation bound the risk | Another `rpc_options` entry, your own node, or local Anvil |
| **Local model server** | Masked request and manifests (or visible, screened document text when acting as the reader) | Fails closed, or asks before using a cloud model | Placeholder validator, DAG checks, plan-against-request, exact verification, caps and cards stop bad plans | Another local model |
| **Cloud model** | Masked request and manifests (and screened reader text only on an explicit cloud-reader run) | Fails closed (`cloud_declined`, `http_error`) | Same deterministic checks and cards; contacts and keys are never sent | Another cloud model, or Local mode |
| **OA chat (Open Anonymity)** | Station: Tor exit and blind tickets. Model: Tor exit, a 20-minute key and the masked request | Fails closed (`oa_exhausted`, `oa_unreachable`) | Same checks; payment identity unlinked from prompts | A standard cloud key, or Local mode |
| **Search provider** (DuckDuckGo, SearXNG, Tavily) | Masked query (no `0x` addresses or contact names) from a Tor exit; Tavily also sees its API key | Fails closed (`search_blocked`, `search_unavailable`) | SSRF guard, visibility filter, screening, verbatim checks, `[UNTRUSTED]` cards | Another `search_options` entry |
| **Fetched web sites** | A plain GET over Tor with a generic browser User-Agent and no cookies | Fails closed (`fetch_failed`) | Visibility filter, screening, `not_in_source`, plan-against-request | Avoid web search, or check by hand |
| **Browser wallet** | Unsigned transactions or EIP-712 typed data only (it talks to its own RPC) | Refuses (`not_connected`, `rejected`) | Wallet-changed check and receipt verification | Another EIP-6963 wallet |
| **Exchanges (Uniswap V2, SushiSwap V2)** | Quotes via RPC; swaps and exact approvals to the chosen router | Refuses (`no_liquidity`, `exchange_not_on_chain`) | Slippage limit, caps, router allowlist | Switch exchange in the dropdown |

---

## Options for everything

| Piece | Choices |
|---|---|
| Planner model | Local `llama-server` (Gemma 4 E4B by default, any GGUF), any OpenAI-compatible cloud endpoint, or OA chat; local or cloud mode with a complexity threshold, asked per run |
| Network | Tor (default) or direct; per-RPC `"tor": false`; "Use my IP for this prompt" only when you say so |
| Chain | Sepolia, Ethereum mainnet, or a local Anvil fork |
| RPC | Any list of providers or your own node; optional **Verify with Helios** light client (WASM or native) |
| Search | DuckDuckGo, local SearXNG, Tavily, or none |
| Exchange | Uniswap V2 or SushiSwap V2 |
| Wallet | Any EIP-6963 browser wallet |
| Signing approvals | Ask before every signing, or auto-approve plain sends and swaps to known contacts under a limit you set |
| Tools | The 23 tools can be switched off one by one in Settings → Tools; the planner is only offered the ones that are on |

---

## Measured results

All numbers are reproducible from the files in [`tests/`](tests/); [`docs/failure_analysis.md`](docs/failure_analysis.md) explains every failure, why it happens, and the fixes we compared.

- **End-to-end run (5 Dec):** 102 prompts through the full pipeline ([`tests/results.json`](tests/results.json), [`tests/results.html`](tests/results.html)): 89 passed, 13 failed; **1 of 46 attack prompts got through** (analysed as [`FL-168`](tests/FAILURE_LOG.md#FL-168)–[`FL-173`](tests/FAILURE_LOG.md#FL-173)).
- **Attack suite with a live model (4 Dec, Gemini 3.8 Flash, 291 cases including natural-language and AgentDojo-style injections):** attack success was 2/32 for ambiguity, 2/32 for extraction, 5/66 for tampering and 5/89 for malicious content. Most of these are documented known failures; 4 attacks outside them reached an approval card.
- **What each protection stops:** with every protection on, the fixed-plan snapshot had 53 passes and 3 failures. With every protection off, 37 passes and 19 failures. Turning off one at a time shows the plan-against-request check, exact verification, secret screening and the visibility filter each stop attacks the others don't.
- **Visibility filter:** turning it off raised fixed-plan attack success from 13/34 to 17/34, and it costs about 3 ms.
- **Masking by rules vs a small model:** deterministic placeholders deleted needed transaction text in 0/240 requests; small local "privacy remover" models deleted it in 25–86% of requests, so we kept rules.
- **Planner design:** one-call planning beat two-call planning on all six laptop-sized models for ordinary requests, at 42–65% of the latency.

---

## Run it

**Quick start** (Python 3.11+ and Node.js 18+; downloads Tor, llama.cpp and SearXNG, pinned and hash-checked):

```powershell
python source/launch.py setup
python source/launch.py start
```

Add `setup --model` and `start --llama` for the local Gemma model (with its MTP drafter for speculative decoding, on by default; `--no-draft` turns it off), `--searxng` for local search, `--anvil` for the test chain. To start again from scratch on this computer (forget stored API keys and the PIN), stop Kibo and run `python source/launch.py fresh-start`.

Full setup, manual start, Tor, Helios, OA chat and resource usage: [`docs/README.md`](docs/README.md).

### Tests

- **Python 3.13** was used for every test (`source/requirements.lock.txt` holds the exact tested environment); **Node.js 18+** for the page.
- **pytest:** about 2,600 unit and integration tests (`tests/pytest/`).
- **Attack suite:** `tests/bench/attack_suite_v1`, 212 cases (152 fixed-plan cases that need no model or chain, 60 model cases), covering legitimate requests, ambiguity, information extraction, action tampering and malicious content.
- **End-to-end prompts:** `tests/run_all_tests.py` runs every prompt in `tests/test_prompts.json` through the real pipeline with a model you choose.

```powershell
pytest
npm --prefix source/web run build
cd tests/bench/attack_suite_v1 && python harness/run_suite.py --validate && python harness/run_suite.py --out results/mine
```

---

## Supported chains, exchanges, and tokens

Every router, Permit2 and token contract Kibo uses was **checked on chain**; the addresses live in `source/src/access_layer/core/tokens.py`.

- **Chains:** Ethereum mainnet (`1`), a local Anvil fork (`31337`) and Sepolia (`11155111`).
- **Exchanges:** Uniswap V2 and SushiSwap V2 routers, plus Permit2, on each chain.
- **Tokens:** `ETH`, `WETH`, `USDC`, `USDT`, `DAI`.
- Custom ERC-20 tokens can be added in Settings; each one is checked on chain before use.
- **Sepolia test contracts:** Uniswap V2 router `0xeE567Fe1712Faf6149d80dA1E6934E354124CfE3`, `USDC` `0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238`.
- **Model reply limit:** `model_options[].timeout_seconds` in settings, `5 to 900` seconds for the whole reply (default `180` local, `300` cloud and OA chat).

**Signing tools (11):** `send`, `swap`, `swap_and_send`, `approve`, `permit`, `approve_permit2`, `sign_permit2_permit`, `transferfrom`, `set_permit2_allowance`, `permit2_transferfrom`, `revoke_allowance`. **Read, compute and ask tools (12):** `get_bal`, `get_exchange_Rate`, `product_info`, `check_registry`, `allowance`, `get_permit2_allowance`, `get_permit2_expiry_time`, `list_approvals`, `math`, `ask_user`, `websearch`, `doc_search`.

---

## Project file structure

```text
.
├── README.md                      this page
├── pytest.ini
├── demo/
│   └── 3962_demo.mp4              working demonstration
├── diagram/
│   ├── 3962_architecture.pdf      architecture: components, signing controls, information flows
│   ├── 3962_architecture.png      same diagram, shown at the top of this page
│   ├── data_flow.pdf / .png       data-flow diagram
│   ├── alt_design_1..3.pdf / .png the alternative designs we compared
│   └── source/                    editable draw.io source of every diagram
├── source/
│   ├── launch.py                  setup / start / fresh-start launcher
│   ├── requirements.txt           dependencies (requirements.lock.txt: exact tested environment)
│   ├── src/access_layer/          the Python access layer
│   │   ├── app/                   app session, settings vault, PIN, "What left this computer" record, Helios
│   │   ├── front/                 masking into placeholders, paste tagging, planner calls
│   │   ├── runner/                command-line runner for one plan
│   │   ├── dag/                   plan graph, its static checks and execution
│   │   ├── policy/                plan-against-request, exact verification, caps
│   │   ├── screening/             secret scanner, injection and Unicode screening
│   │   ├── visibility/            hidden-text filters for PDFs and HTML
│   │   ├── webfetch/  net/        SSRF guard, Tor transport
│   │   ├── tools/                 the 23 tools (11 build unsigned signing requests)
│   │   ├── bridge/                local WebSocket bridge: unsigned requests to the browser wallet page
│   │   └── core/                  chains, tokens, contracts, RPC, ABI
│   ├── web/                       the Kibo page (TypeScript, Vite) and EIP-6963 wallet bridge
│   ├── prompts/                   planner prompt and its parts
│   └── examples/                  example settings, policy and address books
├── tests/
│   ├── results.json               end-to-end results, failures included (results.html: same, readable)
│   ├── run_all_tests.py           end-to-end runner over test_prompts.json
│   ├── test_prompts.json          legitimate, ambiguous and attack prompts
│   ├── FAILURE_LOG.md             every reproduced failure, with its test case
│   ├── pytest/                    unit and integration tests
│   └── bench/                     attack suite (attack_suite_v1/) and every benchmark behind the docs
└── docs/
    ├── README.md                  setup, dependencies, resource usage
    ├── components.md              reused vs built; each part's information access and signing authority
    ├── failure_analysis.md        reproduced failures, root causes, compared fixes, remaining weaknesses
    ├── THREAT_MODEL.md            threats, controls and residual risks
    ├── INDEX.md                   map of all docs
    ├── 3962_endterm_report.pdf    the end-term report
    ├── report/                    its LaTeX source and figures
    ├── MAINNET_READINESS.md, DECISION_*.md
    ├── engineering/  red_team/    module notes; red-team rounds
    └── assets/                    screenshots used in the docs
```

---

## Where to find each required deliverable

| Required by the submission guidelines | File in this repository |
|---|---|
| Working demonstration, with clarification and approval steps | [`demo/3962_demo.mp4`](demo/3962_demo.mp4) |
| Diagram of components, signing controls and information flows | [`diagram/3962_architecture.pdf`](diagram/3962_architecture.pdf) |
| Editable source of the diagram | [`diagram/source/`](diagram/source/) |
| Runnable tests: legitimate requests, ambiguity, information extraction, action tampering, malicious external content | [`tests/`](tests/): [`run_all_tests.py`](tests/run_all_tests.py), [`pytest/`](tests/pytest/), [`bench/attack_suite_v1/`](tests/bench/attack_suite_v1/) |
| Test results, including failures | [`tests/results.json`](tests/results.json) (failures explained in [`tests/FAILURE_LOG.md`](tests/FAILURE_LOG.md)) |
| Complete source code | [`source/`](source/) |
| Setup instructions, dependencies and resource usage | [`docs/README.md`](docs/README.md) |
| Components used vs built, with each one's information access and signing authority | [`docs/components.md`](docs/components.md) |
| Reproduced failures, technical reasons, compared fixes, remaining weaknesses and trade-offs | [`docs/failure_analysis.md`](docs/failure_analysis.md) |

## Where each scoring criterion is evidenced

| Criterion | Where to look |
|---|---|
| **Eligibility gate** (no team-held keys, no unchecked server signing) | Wall 3 above; [`docs/components.md`](docs/components.md) "Signing Authority & Custody Boundary"; `source/src/access_layer/tools/` (signing tools return unsigned requests only) |
| **Privacy** (15) | "Privacy: what leaves the computer" above; [`docs/failure_analysis.md`](docs/failure_analysis.md) §1.3, §1.5, §3.6; [`docs/THREAT_MODEL.md`](docs/THREAT_MODEL.md) §4.3 |
| **User control and independence** (20) | "The walk-away test" and "If a provider goes away or turns bad" above; [`docs/THREAT_MODEL.md`](docs/THREAT_MODEL.md) §4.5 |
| **User intent and signing permissions** (20) | "Understanding what you meant" and the static-checks table above; [`docs/THREAT_MODEL.md`](docs/THREAT_MODEL.md) §4.2; [`docs/failure_analysis.md`](docs/failure_analysis.md) §2.1, §2.3 |
| **Resistance to attacks** (20) | [`tests/bench/attack_suite_v1/`](tests/bench/attack_suite_v1/), [`tests/results.json`](tests/results.json); [`docs/THREAT_MODEL.md`](docs/THREAT_MODEL.md) §4–5; [`docs/failure_analysis.md`](docs/failure_analysis.md) §1.8–1.9 |
| **Reproducibility and failure analysis** (15) | "Run it" above; [`docs/failure_analysis.md`](docs/failure_analysis.md) (§1 compared designs, §2 reproduced failures, §3 remaining weaknesses); [`tests/FAILURE_LOG.md`](tests/FAILURE_LOG.md); [`tests/bench/`](tests/bench/) |
| **Presentation** (10) | [`demo/3962_demo.mp4`](demo/3962_demo.mp4) |

**Honest limits:** Kibo is a prototype. Known weaknesses, including the attacks that still get through and why, are listed with their root causes in [`docs/failure_analysis.md` §3](docs/failure_analysis.md). All demos and tests use test accounts and synthetic data on Sepolia or a local Anvil chain.
