# Decisions, Organiser Rulings & Requirements

> **Verified baseline:** `main` @ `f0d416c` (1 Dec 2026). Consolidates `fable_delegate/context/00_requirements.md`, `06_problem_statement_verbatim.txt` (key rules), `09_endterm_guidelines_verbatim.txt` (key rules), `10_organiser_discord_rulings.md`, `QnA.txt`, `code/docs/DECISIONS_NEEDED.md`, and `PS_RECHECK_20261128.md`.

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

| Topic | Decision & Current Behaviour (`f0d416c`) | Source / Rationale |
|---|---|---|
| **Wallet Custody** | Existing EIP-6963 browser extensions (`MetaMask` via `wagmi`/`viem`) only; Python builds unsigned `SignRequest`s only. | Eligibility gate; rejected WalletConnect / server keys / custom wallet. |
| **Planner Split** | Single-call **Option C** (`prompts/one_model.txt`) + deterministic `tag_request()`; 1 retry on invalid output; DRY dropped; cloud escalation at `complexity >= cloud_threshold` (`5` in shipped settings, `10` code fallback). | Planner v1/v2/v3 & v3.1/v3.2 proved 1-call + 1 retry beats 2-call and DRY. |
| **Clarification Memory** | **Design B:** up to 2 screened clarification rounds, re-planned from scratch (no multi-turn chat history of doc/web text). | Prevents indirect injection persistence across turns (`Design D`). |
| **DeBERTa Classifier** | **Removed (`30a365d`)**; deterministic rules + PDF/HTML visibility filter + Option C isolation only. | Caught only 3/40 payment injections with 14.5% false positives (`13/60` invoices). |
| **0.5B / 1.5B PII Remover** | **Not wired**; deterministic placeholder rules kept (`"local model writes minimal question"` documented as next design). | `remover_bench_v2`: 0.5B deleted needed text in 25%–86% of runs (1.5B: 45%) vs 0/240 for rules. |
| **Attachments & Pastes** | Strictly `.txt`, `.csv`, `.pdf` (`<= 2` files, `<= 2 MiB`, PDF `<= 30` pages, no OCR). **`.md` refused (`FIX37`)**. Pastes accepted as `<paste>` user text (not untrusted attachments), never auto-approved. | Markdown comments bypassed filters; users paste instructions/addresses. |
| **Spending Caps vs Auto-Approve** | Hard `caps` (`per_request`, `per_recipient`) apply **per request** (**F3 cross-request caps dropped**). `auto_approve_limit` is cumulative per session; `FIX48` restricts auto-approve strictly to `{"user", "address_book"}` origins (`paste`/`chain` removed) and **never** auto-approves allowance-granting tools. | Prevents model overreach in one run while allowing bounded UX convenience when enabled. |
| **DEXs & Chains** | Mainnet (`1`), Anvil fork (`31337`), Sepolia (`11155111`); **Uniswap V2 + SushiSwap V2**; custom ERC-20 `token_lookup`; `ens_resolve` tool removed (`FIX42`, ENS pre-resolved in Address Book); Helios WASM default (`FIX32`). | Verified on chain 17 & 30 Nov; avoids PancakeSwap thin liquidity. |
| **Network & Tor** | **Tor-by-default** (`PySocks` `socks5h://127.0.0.1:9050`) with per-run & per-key circuits (`FIX44`); `OWN_IP_ASK_PURPOSES` restricts `"Use my IP for this prompt"` strictly to configured services (web pages fail with `tor_blocked`, `FIX51`); `_TransportRedirectHandler` blocks unconsented cross-host own-IP redirects (`FIX54`); `"tor": false` fast-skip for Gemini/Pocket; `dns`/`zkapi_station`/`wallet_rpc` shown in `WhatLeftPanel` (`FIX45`). | Protects IP privacy without silent fallback or web-page IP leaks. |
| **PIN & Secrets Storage** | Always-on PIN-gated bridge (`FIX43`); **`FIX55` OS keystore (`keyring==25.6.0`, service `"access-layer"`)** holds API/search/RPC keys, `SAYIT_PIN_HASH` (200k PBKDF2), and `ZKAPI_TICKETS_FILE_KEY`; `.zkapi_tickets.json` is encrypted on disk with **AES-256-GCM**; automatic startup migration; `0o600` `.env`/`.pin.key`/plain tickets fallback only when headless/no keystore; logs & policy remain plaintext redacted JSON (`FL-037`/`038`). | Eliminates copied-folder leaks and offline `.pin.key` brute-force (`5805d1d`) while matching the non-compromised host threat model. |
| **Standing Approvals Record (`9eba37b`)** | Confirmed `approve`, `approve_permit2`, `permit`, Permit2 permits/allowances, and `revoke_allowance` are recorded in `approvals_record.json` (`0o600`, gitignored, per-chain/per-account, stores no raw signatures/keys) and queryable via read-only `list_approvals(period, kind, count?)` (forbidden from `websearch`). | Lets users inspect standing permissions and unsubmitted off-chain permits; chain `allowance` mappings alone cannot list spenders. |
| **Rule D3 & `<`/`>`** | Rule D3 removed (`F9`); `&`/`<`/`>` escaped in `tagger.py` (`FIX36`); trailing optional `null`s accepted (`dag/parser.py`). | Rescued `37/450` runs on `gemma-4-e4b` and stopped benign math/comparison refusals. |
| **Plain-English UX & Swap Checks** | Honest result headlines (`resultHeadline.ts`, `FIX52`/`FL-069`), contact/spender names on every chat-bubble address (`FIX56`), Know Your Wallet EIP-1193 reads, in-place prompt edit; exact swap ABI layout/WETH-hop/`amountOutMin > 0`/1h deadline + `expected_router` + `spender_table` checks (`FIX53`); per-(account, chain) `AutoApprover` + `walletChainId()` (`FIX54`/`FL-078`). | Closes swap/spender verification gaps (`C1`, `C2`, `C6`), account-switch bleed (`C15`), and UI wording mismatches (`C16`). |
| **Per-Run Tx Count / Calldata Cap (`C5`) & Approval Words (`C9`)** | **Team lead decision: declined as intentional limitations (`FL-076`, `FL-068`).** No `8`-sig/run or `292`-byte calldata ceiling; natural-language approval stems kept broad. | Every signing step still gates through `ApprovalCard` (all allowance tools never auto-approve under `FIX48`) and MetaMask. |
| **Licence** | **No licence file** in submission repository. | Team lead decision. |

---

## 3. Historical Low-Risk / Open Design Questions (`DECISIONS_NEEDED.md` Carry-Overs)

Items kept as intentional behaviour unless changed before freeze (otherwise document in `failure_analysis.md`):
- **Swap + inserted approval double-counting & order:** Inserted exact `.approve` may mine before a swap fails on a cap/balance check, leaving a live exact-amount allowance (mitigated partly by exact-amount clamping; document or reorder).
- **USDT zero-reset:** Mainnet/Sepolia `USDT` (`approve_zero_first=True`) always resets non-zero allowance to `0` before approving even when current allowance equals target (safe on real USDT; skipped from `approvals_record.json`).
- **Two permits in one plan:** Share nonce read at build time, so the second permit fails on-chain (`G2`).
- **Pending/stuck txs:** Do not consume `CapLedger`, `AutoApprover`, or `approvals_record.json` until mined/confirmed.
- **Document/typed address checksums:** Format-checked (`0x` + 40 hex); mixed-case EIP-55 typo not enforced on typed addresses (`F21`).
- **Remaining audit/bug items (`C4` nonce/key-set, `C14` ticket-cost isolation & CLI Tor, `C17` comma numbers, `ask_before_every_signing`, `FL-046`–`056` / `FIX57`–`59`):** Tracked for pre-freeze cut-line decision in `SUBMISSION_STATUS_AND_PLAN.md` §4.A.
