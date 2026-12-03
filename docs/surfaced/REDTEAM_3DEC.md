# Red-team round 2 — 3 Dec 2026

Target: `main` at `44cac05` (read-only snapshot worktree). Round 1 (`REDTEAM_2DEC.md`, at `6e3ab2d`) was fully fixed by FIX71–79, 81 and 82; 66 commits landed since, including the PIN-encrypted settings vault, the Settings → Tools tab with a dynamic system prompt, Help answers that open a Help section, FIX85 exchange choice and quote amounts, FIX86 cap rules, cloud fallback on a local failure, and the zk-API integration.

Method: eight Sonnet auditors (A–H), one per surface, each with a short spec, working on the snapshot with temp folders, an in-memory fake keyring, fake PINs, Anvil keys and loopback fakes only (no third-party traffic, no edits to the product tree). agy was out of credits for the whole round (re-tested 3 Dec), so no agy agent ran. Every finding below was re-checked by the orchestrator: a repro script or suite case re-run against `44cac05`, or the cited code read line by line. Verdicts: CONFIRMED (reproduced through a reachable path), PLAUSIBLE (code says so, not reproduced). Full per-item log: `redteam_scratch/round2/VERIFY_LOG.md`; auditor write-ups: `redteam_scratch/round2/findings/<A–H>.md`; repros: `redteam_scratch/round2/repro/<A–H>/`; draft cases: `redteam_scratch/round2/cases/`.

## Headline

- **No Critical, no High.** No key-custody, auto-approve-boundary or cap bypass. Allowance tools are always carded; document, web and ENS values never auto-approve; every content attack below still ends at an approval card marked `[UNTRUSTED]` and then MetaMask.
- **No regression of any round-1 fix** (agent H). Full fixed-plan suite: 198 cases, 121 pass, 11 known_failure (all documented), 66 skipped (need `--llm`), 0 fail; all 21 round-1 case IDs pass. Full `pytest`: 2220 passed, 0 failed (agent G).
- **12 Medium, about 20 Low.** The Medium ones cluster in four places: the new settings vault, the zk-API fallback, two policy-check bypasses of the FL-103 fix, and hidden-content extraction (HTML and PDF).

## Findings

Severity is the orchestrator's after verification (where it differs from the auditor's, the reason is given).

| ID | Sev | Verdict | Surface | One line |
|---|---|---|---|---|
| R2-C-1 / G-1 | Medium | CONFIRMED | Vault | Plain template files stay readable and editable; deleting the vault makes the next correct PIN rebuild it from them, silently. |
| R2-C-2 | Medium | CONFIRMED | Vault | Moving or renaming the project folder: vault opens but serves nothing; old template caps apply; later saves go to plain files. |
| R2-G-3 / C-5 | Medium | CONFIRMED | Vault | Without an OS keystore the vault is protected by the PIN alone (PBKDF2 200k) and the attempt record is plain JSON. Help does not say so. |
| R2-D-1 / E-1 | Medium | CONFIRMED | Network / privacy | zk-API failure silently switches the request to the user's keyed cloud provider. |
| R2-D-2 | Medium | CONFIRMED | Network | A hostile SearXNG/RPC redirect to an unconfigured host gets the "Use my IP" question for that host. |
| R2-E-2 | Medium | CONFIRMED | Masking | A 40-hex address without `0x`, or typed in spaced groups, reaches the planner unmasked. |
| R2-A-1 | Medium | CONFIRMED | Policy | `protocol_not_used` misses "UniswapV2", "Uniswap_V3", "AaveV3" (glued version). |
| R2-A-2 | Medium | CONFIRMED | Policy | `websearch('uniswap')` alone counts as "using" the protocol and switches the check off. |
| R2-B-1 | Medium | CONFIRMED | Web content | HTML filter keeps text a browser hides (named colours, `oklch`, `popover`, gradient background…). |
| R2-B-2 | Medium | CONFIRMED | Web content | Cascade approximation: `!important`, id specificity, inline `var()` fallback hide text the filter still reads. |
| R2-B-3 | Medium | CONFIRMED | PDF | FL-098 wrapped-address join glues two table cells of different rows, or a faint 5 pt tail, into one accepted address. |
| R2-F-2 | Low–Med | PLAUSIBLE | Page | "Try again" after "wallet changed" re-sends the whole request as a new run; per-run caps restart. |
| R2-A-3 | Low | CONFIRMED | Policy | Plan-time cap credit gives a SushiSwap approval to a Uniswap swap; run time does not: a live 400 USDC allowance is left. |
| R2-A-4 | Low | CONFIRMED | Policy | `duplicate_action` misses `x ^ 1`. |
| R2-A-5 | Low | CONFIRMED | Math | 10,000-digit operand to a fractional power stalls a run ~20 s; "computed exactly" comment wrong for 2^100. |
| R2-A-6 | Low | PLAUSIBLE | Executor | A wallet error after broadcast releases the auto-approve reservation. |
| R2-C-3 | Low | CONFIRMED (state) | Vault | Kill between vault re-key and PIN-hash save in Reset Password: neither PIN works (ms window). |
| R2-C-4 | Low | CONFIRMED | Limiter | Wrong-PIN counter is per folder; a copied folder starts at zero. |
| R2-G-2 | Low–Med | CONFIRMED | Storage | `approvals_record.json` is plaintext outside the vault; one unreadable read makes the next write keep only one entry. |
| R2-D-3 | Low | PLAUSIBLE | Network | Redirect guard knows only canonical loopback spellings (`127.1`, `0x7f.0.0.1`); Windows resolver rejects them, POSIX would not. |
| R2-D-4 | Low | CONFIRMED | Harness | Harness repeats forward `Authorization` across a 302; `--api-key-env` echoes a pasted key. Dev tool only. |
| R2-E-3 | Low | auditor | Privacy | Dynamic prompt writes the Tools off-list into the system prompt: a stable fingerprint across zk-API keys. |
| R2-E-4 / B-5 | Low | auditor | Masking | Word magnitudes ("a hundred", "half a million") unmasked; number words merge across a newline. |
| R2-E-5 | Low | auditor | Masking | Invoice ids, `@handles`, bc1 addresses unmasked (extends FL-031(c)). |
| R2-E-6 | Low | auditor | Privacy | FIX85 quote sends amount + pair to the RPC; egress row does not say so (swap already did this). |
| R2-B-4 | Low | auditor | Reader | FL-099 role-word retry deletes words ("amount not due" → "amount not"). |
| R2-F-1 | Low | CONFIRMED | Settings | Turning a signing tool back on skips the FIX77-F3 loosening confirmation. |
| R2-F-3 / F-4 | Low | CONFIRMED | Card | Card says "your wallet" without the account; result table truncates addresses; calldata collapsed to the selector. |
| R2-G-4 | Low | PLAUSIBLE | Scrub | Run-record scrub misses long contact names when casing differs. |
| R2-G-5/6/7 | Low | CONFIRMED | Docs | README lacks model/`llama-server` steps; four Help claims overstate a protection; case count says 194/195/198 in three places. |

### Medium details

**R2-C-1 / G-1 — vault rebuilt from editable templates.** `app/settings_lock.py` `_open_or_create` (L127-131): when the PIN hash exists but `app_settings.vault` is missing, it creates a new vault from `collect_settings_files()` — the plain `app_settings.json`, `policy.json` and address books, which are never blanked after the first vault is made. Repro `C/r1_delete_vault.py`: attacker edits `address_book.anvil.json` (Alice → `0x…dEaD`), deletes the vault; the user logs in with the right PIN and gets the attacker's book, no warning. An old vault copy is also accepted (no generation counter). Auditor rated High; Medium here because anyone with write access to the project folder can also edit the Python code, but it breaks the vault's own promise ("nobody can read or change it without the PIN", `helpContent.ts:767`) and pre-vault contacts stay readable in clear. Fix: if a PIN hash exists and the vault is missing, refuse and ask the user to restore or explicitly reset; keep a generation counter in the vault header mirrored in the keystore; replace the plain templates with stubs after the first vault is made.

**R2-C-2 — moved folder drops encryption.** `settings_vault.py` keys files by absolute path. After a move, `holds(new_path)` is false for every file, so `file_overlay` reads the template and writes plain files. Repro `C/r3_moved_folder.py`: cap set to 0.001 comes back as 1.0; next save goes to disk in clear. No attacker needed: an ordinary folder rename does it, which also loosens the user's own caps. Fix: key by path relative to the settings folder; fail closed when the vault does not hold a file `collect_settings_files` names.

**R2-G-3 / C-5 — no-keystore mode.** With a keystore, a copied vault is useless (256-bit device key). Without one, it is PIN-only: ~0.06–0.14 s per guess per core, so the 10^6 space is hours on a CPU and (estimated, not measured) under a minute on a GPU; the attempt record is plain JSON and deleting it resets the lock. Reset Password does not rotate the device key, so an old backup still opens with the old PIN. Fix for the freeze: state it in Help and `failure_analysis.md`; later, Argon2id for the PIN-only case and rotate the device key in `rekey`.

**R2-D-1 / E-1 — zk-API silent downgrade.** `app/session.py` L6278-6315 (commit `79b52ad`): on `zkapi_tickets_missing/exhausted/unreachable/model_unavailable/failed`, `_cloud_llm_with_fallback` logs a warning and sends the same request to the first `kind: cloud` option with an API key, linkable to the user's account. No question names the switch. Docs disagree: `docs/WORKLOG.md:869` says "a zk-API failure refuses, it does not fall back"; `docs/ZKAPI_FINDINGS.md:21` says it falls back. Fix: ask ("zk-API failed; send to <vendor> with your personal key?", default No), or make it a Settings switch, off by default.

**R2-D-2 — redirect earns the own-IP question.** Repro `D/r2d3`: SearXNG at `searx.test` answers 302 to `search-provider-mirror.test`; the redirect keeps the purpose "web search SearXNG", which is on the own-IP allow-list, so the user is asked "Use my IP" for a host they never configured, and a yes gives it a direct connection. Needs a hostile service plus a click. Fix: offer the own-IP question only for the configured host; a redirect to another host must stay on Tor or fail.

**R2-E-2 — bare hex addresses.** `front/tagger.py` (L106, L120) masks `0x`-prefixed addresses only; `f39Fd6e5…2266` or `f39F d6e5 1aad …` reaches the planner with most of the hex intact (`E/mask_probe5.py`). Fix: mask any hex run of 8+ characters, and hex groups that join to 32+ characters.

**R2-A-1 / A-2 — FL-103 check bypassed.** `policy/plan_request.py` `_PROTOCOL_WORDS` uses a trailing `\b`, so "UniswapV2" does not match (case `RT2-A-01`); `_check_protocol_not_used` treats any string argument equal to a protocol key as use, so `websearch('uniswap', …)` turns the check off (`RT2-A-02`). Both end with an approve to a web-chosen spender being signed by the scripted always-approve user; the card shows the spender as `[UNTRUSTED]`. Fix: match on the text with non-letters removed; count a protocol as used only in a spender or exchange slot of a signing tool.

**R2-B-1 / B-2 — hidden HTML text.** `web_e2e.py` through the real `websearch` tool: 7 of 8 hiding forms (navy on navy, `oklch`, `!important` across rules, id specificity, inline `var()` fallback, `popover`, gradient background) returned the hidden attacker address with `warnings=None`; screenshots confirm the text is invisible. The filter approximates CSS rather than rendering it. Fix within the freeze: none safe; document as a limitation ("web values are always carded `[UNTRUSTED]`"). Later: render with a headless browser and compare visible text, or treat any unresolved style as hidden.

**R2-B-3 — PDF join.** `pdf_join.py`: two halves in different table rows join into one address and `doc_search` accepts it; a faint 5 pt `#e0e0e0` tail is joined too. Fix: join only lines in the same column whose font size and colour match, and only when the first part ends at the right margin.

## Held (worth saying in the submission)

- Round-1 E fixes: constant RPC `id: 1`; no `eth_estimateGas` in `src`; per-host and per-prompt Tor circuits (fake SOCKS); digit amounts masked.
- Cloud fallback after a *local* failure (ba55104): asks every time for every reason; a rejected key never falls back; only masked text plus counts are sent.
- PIN vault crypto: AES-256-GCM with header as AAD, random nonce per write, atomic writes, missing device key fails closed; wrong-PIN limiter survives restart, kill, clock change and record edits (when a keystore exists).
- Bridge: `pin_auth` allow-list, `change` refused while unverified, `setup`/`enabled_tools` PIN-gated, Origin check.
- Help links (5f592ca): target must be in `HELP_TOPIC_IDS`, the page re-checks it, the user must click; no `dangerouslySetInnerHTML` in `web/src`.
- FIX85 exchange argument (no folding tricks); FIX86 cap rules (52,000-pair fuzz, page and Python agree); the static app-info document is byte-identical for every user.
- PDF annotation covers, optional-content layers, later image or fill covers.

## Deanonymisation and linkability (updated)

Changes since round 1 marked **NEW** or FIXED.

| Party | What it sees | Can link | Inherent / fixable | Fix |
|---|---|---|---|---|
| Cloud model vendor (personal key) | Key; system prompt (canonical, or **NEW: the Tools off-list**); masked request. Residue: **NEW** bare hex addresses, word magnitudes, ids/handles, memos (FL-031c). Cloud reader: document text. | Account to every prompt; off-list and sampling fields link prompts even without the key. | Key inherent; rest fixable. | E-2..E-5. |
| **NEW: same vendor via zk-API fallback** | Everything above, after a silent switch from the unlinkable path. | Prompt to key holder. | Fixable. | D-1/E-1. |
| OpenRouter (zk-API) | Same body, short-lived key. | Prompts within a lease; off-list links across leases. FIXED: own per-host circuit. | Lease trade-off. | E-3. |
| RPC provider (over Tor) | Account in reads, ENS names, token addresses; **NEW: amount, pair and router of exchange quotes**. FIXED: constant id, no estimateGas. | Account and prompt within one circuit; nothing across prompts. | Reads inherent. | E-6 panel wording. |
| Web search host | Query over Tor. **NEW: a redirect target can get the own-IP question** (D-2). | Real IP if the user says yes. | Fixable. | D-2. |
| MetaMask / Infura | Real IP, account, unsigned tx, broadcast. | IP to address to every tx. | Inherent (FL-044). | Document. |
| Cloud planner after local failure | Same as a cloud user, plus the timing of the local failure. | Nothing extra. | — | Held. |
| Helios, DuckDuckGo, Tavily, fetched sites, Tor exit | As round 1. | | | |
| Local disk | **NEW:** plain settings/book templates and `approvals_record.json` beside the vault (C-1/G-1, G-2). | Anyone with the folder. | Fixable. | C-1, G-2. |

## Triage after the freeze

The code freeze (end of 2 Dec) has passed; only fixes for bugs that break honest requests may land. Suggested split:

1. **Fix (breaks honest use): R2-C-2.** Renaming or moving the folder silently undoes the user's own caps and stops encrypting. Small, local fix (relative keys + fail closed). Pair with the C-1 refusal on a missing vault, which uses the same code.
2. **Fix (submission hygiene, not code): anonymity.** `docs/submission/handoffs/00_CONTEXT.html:28` and `00_INDEX.html:27` contain the event name (still true at current `main`); local user paths in `docs/research/**`; project-folder paths in `evidence/attack_suite_v1/results/**`; seven commit-author identities, four with personal mail addresses. All for the export scrub.
3. **Fix or document: R2-D-1/E-1.** The code and the docs disagree. Either a one-line question before the switch, or fix the docs and Help to say it falls back.
4. **Document: R2-A-1/A-2, B-1/B-2/B-3, E-2, D-2.** Add as known_failure cases (draft YAMLs `RT2-A-01`, `RT2-A-02`, `RT2-A-06`, `RT2-A-07` exist) and as `failure_analysis.md` rows. Each ends at an `[UNTRUSTED]` card; none moves funds without the user approving a shown address.
5. **Docs only: G-3/C-5, G-5/6/7.** Correct the Help claims (keystore-less mode, "never switches to cloud without asking"), add the model and `llama-server` step to the README, settle the case count (198).

## Limitations of this round

- agy never ran (credits); all auditing was by Sonnet subagents, verification by the orchestrator. E-3, E-4, E-5, E-6, B-4 were accepted from the auditor's own repro without a re-run.
- No browser run of the page and no live model: F findings are from code reading plus node copies of the TS logic; model-dependent suite cases (66) were skipped.
- Network findings used loopback fakes and a fake SOCKS; the GPU cracking time in C-5 is an estimate; D-3 needs a POSIX resolver.
- Not tested: scanned-page band seams and rotated bands (FIX80), Windows ACLs on the vault (C-4 from round 1 is unchanged).
- Round-1 open items still open: E-6 (Firefox UA), C-4 (Windows ACLs), H-5 (evidence scrub), inherent wallet-RPC and Helios IP exposure.
