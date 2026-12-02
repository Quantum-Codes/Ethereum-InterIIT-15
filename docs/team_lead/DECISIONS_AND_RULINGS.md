# Decisions, Organiser Rulings & Requirements

> **Verified baseline:** `main` @ `50812cb` (2 Dec 2026). Consolidates `fable_delegate/context/00_requirements.md`, `06_problem_statement_verbatim.txt` (key rules), `09_endterm_guidelines_verbatim.txt` (key rules), `10_organiser_discord_rulings.md`, `QnA.txt`, `code/docs/DECISIONS_NEEDED.md`, `REDTEAM_2DEC.md`, `HANDTEST_FIX71_79.md`, `HANDTEST_FIX65_66_80_82.md`, and `PS_RECHECK_20261128.md`.

---

## 1. Authoritative Precedence & Organiser Rulings

1. **Source precedence (Organiser ruling on Discord):**
   - On **what is allowed or judged** (open/closed models, mainnet/testnet, third-party services, PDF/extra files): **Discord answers > End-Term Guidelines > 11 Nov Q&A Transcript**.
   - On **submission logistics** (private GitHub repo, collaborator invites, folder layout, deadline): **End-Term Guidelines win**.
2. **Third-party & Cloud Intermediaries (5/20 Cap Rescinded):**
   - The 5/20 score cap in the original PDF is **officially removed**. Any local or cloud model (open or closed), RPC, or relayer is allowed.
   - Scoring evaluates: *(a) what each third party can see*, *(b) what happens if it fails or turns malicious*, and *(c) user ability to swap/remove intermediaries*.
   - **Eligibility Gate (strict Pass/Fail):** No team-held user private keys/seed phrases; no unchecked server signing authority.
3. **Submission Format Rulings (30 Nov Discord):**
   - **No separate mandatory report** — "the report" is `docs/README.md`, `docs/components.md`, and `docs/failure_analysis.md` inside the repo (each complete on its own).
   - **Extra `.md` files, images, and an optional storytelling PDF inside `docs/` are allowed**, provided the 3 required `.md` files contain all required content themselves (do not use them merely as links to the PDF).
   - **Benchmark packages & tests fold into `tests/`**; `.gitignore` and `requirements.txt` sit at repo root; keep the required top-level folders (`demo/`, `diagram/`, `tests/`, `source/`, `docs/`).
   - **Strict anonymity:** Zero IIT / institute / city names anywhere (code, docs, PDF, diagram, video, commit messages, author names).
4. **Threat Model Boundary (11 Nov Q&A):**
   - Process/model/external-input compromise is in scope; **full root/kernel compromise of the user's own OS is out of scope** for core evaluation (hence plaintext redacted logs & JSON policy on disk with `.pin.key` session auth, `FL-037`/`FL-038`).
5. **Testnet vs Anvil & zk-API:**
   - Local Anvil and Sepolia testnet receive equal credit if EVM execution is genuine (no mock cheats).
   - zk-API is optional/reference (not required by the rubric), so having it built is a strong privacy differentiator provided residual correlation limits are stated honestly.
   - Phishing/typosquatting detection (`"uniswaps"`, `TAM-022`) and privacy-preserving RPCs (Tor + Helios) earn bonus credit.

---

## 2. Settled Architectural & Product Decisions

| Topic | Decision & Current Behaviour (`50812cb`) | Source / Rationale |
|---|---|---|
| **Wallet Custody** | Existing EIP-6963 browser extensions (`MetaMask` via `wagmi`/`viem`) only; Python builds unsigned `SignRequest`s only. Bridge verifies exact run `account` immediately before signing (`FIX75` `C-3`). | Eligibility gate + account-switch race prevention. |
| **Planner Split** | Single-call **Option C** (`prompts/one_model.txt`) + deterministic `tag_request()`; 1 retry on invalid output; DRY dropped; shipped `"planner_mode": "local"` (`FIX78`), cloud escalation at `complexity >= cloud_threshold` (`5` shipped, `10` code fallback). Target-currency swaps scaled via `get_exchange_Rate` (`FIX81`). | Planner v1/v2/v3 & v3.1/v3.2 proved 1-call + 1 retry beats 2-call and DRY. |
| **Clarification Memory** | **Design B:** up to 5 screened clarification rounds (`c5a4c6c`) (`timeout=None`, `9039aae`), re-planned from scratch (no multi-turn chat history of doc/web text). | Prevents indirect injection persistence across turns (`Design D`). |
| **DeBERTa Classifier** | **Removed (`30a365d`)**; deterministic rules + PDF/HTML visibility filter + fail-closed **RapidOCR** (`FIX64`–`66`/`73`/`80`) + Unicode/CSS hardening (`FIX72`) + Option C isolation only. | Caught only 3/40 payment injections with 14.5% false positives (`13/60` invoices). |
| **0.5B / 1.5B PII Remover** | **Not wired**; deterministic placeholder rules kept (expanded in `FIX76` for decimal-comma/`5k`/`$9,800` amounts & API-key patterns; `"local model writes minimal question"` next design). | `remover_bench_v2`: 0.5B deleted needed text in 25%–86% of runs (1.5B: 45%) vs 0/240 for rules. |
| **Attachments, OCR & Pastes** | Up to 2 files (`<= 15 MiB` each, `f0be375`): `.txt`, `.csv`, `.pdf` (`<= 30` pages), **`.png`, `.jpg`/`.jpeg`** (`FIX64`). **`.md` refused (`FIX37`)**. PyMuPDF keeps priority + glyph-remap/stroke checks + fail-closed `RapidOCR` (`rendered_unavailable`). Pastes stay `<paste>` user text, never auto-approved. | Catches forged/scanned/image invoices (`MAL-018`–`025`) while keeping visible benign scans (`LEG-027`–`028`). |
| **Spending Caps, Fee Reserve & Auto-Approve** | Hard per-request `caps` (**F3 dropped**). `ask_before_every_signing: false` stays shipped (`2 Dec` decision): `AutoApprover` (`(account, chain_id)`) commits budget before broadcast (`FIX71` `A-1`), rejects `math` calculated values (`A-2`), and never auto-approves allowance tools (`FIX48`). Whole-ETH reserve & preview gas use `2x baseFee + tip` (`3 gwei` floor, `FIX57`) with fixed `21k`/`120k` gas constants (`FIX71` `E-4`). | Bounds no-click convenience safely while preventing Sepolia low-gas rejections (`FL-047`). |
| **DEXs & Chains** | Mainnet (`1`), Anvil fork (`31337`), Sepolia (`11155111`); **Uniswap V2 + SushiSwap V2**; custom ERC-20 `token_lookup`; `ens_resolve` removed (`FIX42`); Helios WASM default (`FIX32`, stops on Tor switch `FIX75` `D-4`). | Verified on chain 17 & 30 Nov; avoids PancakeSwap thin liquidity. |
| **Network, Search & Tor** | **DuckDuckGo default search** (`FIX61`/`78`, Tavily checked only if searching `FIX67`); **`internet_check` removed (`FIX62b`)**; single **Firefox 140 ESR User-Agent** (`FIX62`); Tor-by-default (`PySocks`) with per-host circuits (`hmac(run_credential, host)[:32]`, `FIX74`); FTP/File/Data & cross-host/loopback redirects blocked (`FIX74`); `OWN_IP_ASK_PURPOSES` (`FIX51`). | Protects IP privacy without outside connectivity polling, redirect/scheme leaks, or Tavily startup blocks. |
| **PIN & Secrets Storage** | Always-on PIN-gated bridge (`FIX43`, gap cancel `FIX75` `C-1`, `lockedPromptId` `FIX81`, `FIX82` immediate `"Stopping…"` UI + post-`eth_chainId` cancel check); **`FIX55`/`FIX75` OS keystore (`keyring==25.6.0`, `"access-layer"`)** with fail-closed `get_checked()`, AES-256-GCM `.zkapi_tickets.json`, atomic `0o600` `.env`/run records (`FIX76`), and headless fallback; logs/policy plaintext redacted JSON (`FL-037`/`038`). | Eliminates copied-folder leaks, silent keystore corruption, and offline `.pin.key` brute-force. |
| **Standing Approvals Record (`9eba37b`)** | Confirmed `approve`, `approve_permit2`, `permit`, Permit2 permits/allowances, and `revoke_allowance` are recorded in `approvals_record.json` (`0o600`, gitignored) with names + relative times (`FIX59`), queryable via `list_approvals` (forbidden from `websearch`). | Lets users inspect standing permissions and unsubmitted off-chain permits; chain `allowance` alone cannot list spenders. |
| **Plain-English UX, Honesty & Red-Team Polish** | Gated `resultHeadline.ts` (`FIX52`/`69`/`77`), `"Your wallet changed"` overlay title (`0f3eaee`), readable yes/no sentences + leaf `not_found` -> `'no'` (`b871a16`/`a9aa9aa`), loopback `llama-server` hint (`FIX84`), `ApprovalCard`/`PreviewCards` unified per-line provenance badges (`FL-096`/`50812cb`), `PlannerModeSwitch` complexity threshold (`148cb52`), `ResultPanel` node table (`8c8cd0c`), `ComposerPanel` progress ring & popover (`0d27a32`), `<doc_0>` + Help tab. | Closes swap/spender (`C1/2/6`), comma (`C17`/`FIX60`), Unicode/CSS (`FIX72`), `FIX83` (`FL-048`/`093`), and UI honesty gaps. |
| **Decided Intentional Limitations** | `C5` signature/calldata cap (`FL-076`), `C9` broad approval stems (`FL-068`), negation guard (`TAM-008`/`009`, `FL-080`/`081`), `MAL-006` (`FL-082`), preview backstop `AMB-007` (`FL-084`), OCR residuals (`r02`/`h18`/`s04`, `FL-092`/`094`), fiat totals (`FL-091`), `FIX82` unchanged `10–20 s` in-flight Tor socket timeout, TLS FP (`E-6`), Windows ACLs (`C-4`), `C4` permit nonce, `C14` ticket-cost isolation & CLI Tor. (`H-6` lockfile closed in `FIX84`.) | Documented in `submission/failure_analysis.md` per 2 Dec team lead review & `FIX83`. |
| **Licence** | **No licence file** in submission repository. | Team lead decision. |

---

## 3. Historical Low-Risk / Open Design Questions & Remaining Minor Bugs

- **Swap + inserted approval order / USDT zero-reset / two permits / pending txs / typed address EIP-55 (`F21`):** Unchanged from earlier carry-overs (`approvals_record.json` excludes USDT auto-resets and only logs confirmed actions; image OCR addresses *do* enforce exact-case EIP-55 checksum `FIX73`).
- **Remaining open rows at `50812cb` (4 total after `FIX83` / `DOC02`):** `FL-031(a)` (needs live 720px browser check) plus documented limitations `FL-091` (fiat invoice totals), `FL-092` (curled-photo OCR line grouping), and `FL-094` (dark shaded PDF box text). (`FL-019`/`027`/`048`, `FL-051`, `FL-056`, `FL-093`, `FL-095` all closed in `FIX83` / `DOC02`.)
