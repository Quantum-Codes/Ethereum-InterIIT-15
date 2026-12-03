# What is left before submission (updated 2 Dec 2026)

## Current status and remaining list (2 Dec 2026, `main` @ `33e5244`)

Product state: **1,743 pytest passed** (0 failed), `web/` builds cleanly, and the fixed-plan attack suite has **182 cases** (0 invalid, 0 regressions). Landed on 1–2 Dec: `TESTFIX01` (10 test fixes), `FIX57`–`FIX60` (fee floor, timeline loop and wording, `list_approvals` names/times, `"1,500"` amounts), `FIX61` (DuckDuckGo free default, Firefox 140 headers, Tor retries, local SearXNG through Tor), `FIX62`/`62b` (one generic User-Agent everywhere, internet-check polling removed, SearXNG through Tor with `NO_PROXY` stripped, `FL-085`–`087`), `FIX63` ("What left this computer" one-line system prompt note, tx hash no longer redacted as private key, labels only for used services, `[UNTRUSTED]` badge fix and `FL-088`), `EVID01` (9 audit cases), and `FIX64`–`66` (OCR with PyMuPDF priority, `MAL-018`–`025`, `LEG-027`–`028`, hardening from two adversarial OCR audits, selective OCR). Team lead decisions: OCR is in before the freeze; the negation guard (`TAM-008`/`009`, `FL-080`/`081`) and `AMB-007` (`FL-084`) stay documented limitations.

### Before the freeze (end of 2 Dec, tag `freeze-2026-12-02`)

- Hand test of `FIX65`/`FIX66` in the browser.
- Push from GitHub Desktop.
- Tag the freeze commit (`freeze-2026-12-02`).

### Open minor failures that could still be fixed before the freeze

- **FL-049:** Tavily selected with no API key blocks every request, even balance checks that need no web search.
- **FL-050 / FL-090:** Hidden text dropped from a PDF or image is logged, but no warning appears on the page or in the run record.
- **FL-051:** The run record's `signed[].hash` is still redacted as `[REDACTED:hex_private_key]`.
- **FL-052:** Asking about two contacts when one is unknown shows a red STOPPED header and skips the known contact.
- **FL-055:** A rejected cloud API key shows only "LLM endpoint returned HTTP 400" instead of a key error.
- **FL-056:** Some run records store a contact name in plain text in the `request` field instead of masking it.
- **FL-091:** Fiat invoice totals (such as GBP) are tagged only as plain numbers, so the planner asks for an amount instead of reading the line.
- **FL-092:** OCR sometimes merges neighbouring lines or columns on scans and curled receipt photos (safe: no payment made).
- **FL-093:** Non-English documents are refused with an injection-override message instead of saying only English documents are read.
- **FL-094:** The PDF visibility filter drops visible text on shaded or dark boxes when the background is unknown, even though OCR reads it.

### After the freeze (3–5 Dec)

- Fix `C19` attack-suite harness false passes.
- Rebuild `C20` planner cases through `tag_request()`.
- Benchmark reruns on the frozen build: planner and attack-model reruns, the protection-switch run (`FIX38`), and the threshold-5 rerun.
- Submission docs in `code_docs/docs/submission/`, including `failure_analysis.md` "Known limitations and theoretical protections" with:
  - the negation guard (`TAM-008`/`009`, `FL-080`/`081`);
  - `AMB-007` ("don't sign" preview backstop, `FL-084`);
  - `MAL-006` (visible injection text, `FL-082`) and the missing injection-phrase classifier;
  - the OCR residuals: blend mode (`r02`), upside-down pages (`h18`), and scan with a long stamp (`s04`);
  - `FL-068` (broad approval words) and `FL-076` (no per-run signature count or calldata size cap);
  - `FL-091` (fiat invoice totals tagged only as plain numbers in manifests; user can ask for the text of the Total line);
  - `FL-092` (OCR line/column grouping on skewed photos and tight tables; mitigated for payments by FIX64 rendered-page cross-check and EIP-55 checksum);
  - `FL-094` (PDF visibility filter fails closed on `unknown_background` spans over shaded boxes / dark headers; theoretical protection: OCR-witness check on unresolved spans).
- Record the demo video.
- Build and push the fresh anonymised submission repo by the end of 5 Dec.

---

## Previous notes (30 Nov – 1 Dec, preserved)

Written by the evidence session from READ_FIRST.html, the end-term guidelines PDF, the organisers' note,
`docs/FIXES_TO_BUILD.md` and the git log up to `1e6f4aa`. Product state (30 Nov): about 1177 tests pass (2
zk-API ticket tests fail on a Windows file-permission check), page builds, attack suite has only its 3 known
failures (MAL-006, TAM-008, TAM-009).

Dates (team lead, 1 Dec): code freeze end of **2 Dec 2026** (tag `freeze-2026-12-02`); after it only benchmarks and
docs; work stops end of **4 Dec**; deadline end of 5 Dec 2026.

**New (1 Dec): outside-model audits.** `docs/external_audits/README.md` lists 20 confirmed findings (with file:line
and smallest fix), 11 claims checked and found wrong, the decisions waiting for the team lead, and the bench plan.
Full answers in `docs/external_audits/ADVICE_LOG_30nov_1dec.md`. Section 1 below predates it and is partly stale
(FIX44-47 Tor work has landed).

## 0. Submission format (end-term guidelines, 30 Nov): changes the plan

- **No separate report.** "The report" is the Markdown docs in the repo: `docs/README.md` (setup,
  dependencies, resource usage), `docs/components.md` (existing components vs what we built; each
  component's access to information and signing authority), `docs/failure_analysis.md` (reproduced
  failures, technical reasons, comparison of fixes, remaining weaknesses and trade-offs).
- **Fixed repo root:** `demo/<team_code>_demo.webm|mp4`, `diagram/<team_code>_architecture.svg|pdf` +
  `diagram/source/`, `tests/` (legitimate, ambiguity, extraction, tampering, malicious content) +
  `tests/results.json|csv|md` (failures included), `source/` (all code), `docs/` (the three files).
  Organiser on Discord: extra `.md` files and images inside `docs/`, pytest and benchmark packages inside
  `tests/`, `.gitignore`/`requirements.txt` at the root are fine; keep the required top-level folders and exact
  names. So fold `bench/` and `evidence/` into `tests/` and `docs/`. An optional PDF in `docs/` is allowed if the
  three `.md` files are complete on their own. On what is allowed or judged, Discord answers beat the written
  guidelines; on logistics, the guidelines win.
- **One PRIVATE GitHub repo** `<team_code>_endterm_submission`; company POCs + one OC member as read
  collaborators; last commit before 11:59 PM 5 Dec is graded.
- **No IIT name anywhere:** code, docs, diagram, video, commit messages and author names (strict penalty).
- Rubric reminder: "a list of limitations alone is not enough": compare alternative designs/fixes under the
  same conditions and measure gains and costs. The demo must show what the model proposed, what was
  authorised, what was signed, what reached outside services; 1-2 live attacks.

## 1. Product code before the FREEZE (end of 1 Dec)

Done: FIX37, T2 run record, `guard_egress` removed, Rule D3 removed (F9), whole-ETH gas reserve (F10),
FIX38 switches, T9 zk-API, FIX39 to FIX42, Sepolia contracts, one settings file for Anvil and Sepolia,
**FIX43** always-on bridge with PIN-started sessions (`93398b4`), deep-check fixes (`7216816`), ENS address
book, live model lists, receipts through the wallet's provider, Planner mode (Cloud or Local), zkAPI ticket
box (`6f917a8`).

Still open:
- **FIX44 Tor for every outbound call** (spec: `docs/specs/FIX44_tor_for_every_outbound_call.md`). Today
  every cloud model, search engine, RPC node and the zkAPI station sees this computer's IP. Team lead,
  30 Nov: everything goes through Tor; when a site blocks Tor, ask the user before using their own IP for
  that one request. Touches every network path, so it needs the full test list and hand-test sheet in the
  spec. Needs `PySocks` (new dependency, user's OK) and Tor installed. **If it cannot land and pass by the
  freeze, drop it and write it in `failure_analysis.md` as the top remaining weakness.**
- **Helios not installed:** the start-up check and the greyed "Verify with Helios (not installed)" box
  (proposed 30 Nov; the user reported a run that went through, cause not confirmed). Small.
- **0.5B remover wiring: decided by the bench, not wired.** Remover bench v2 verdict: no model system is
  safe (0.5B deletes something needed in 25-86% of requests; 1.5B in 45%); rules-only never harms but
  catches 28.5%. Keep the deterministic placeholders; write the comparison into `failure_analysis.md`.
- Check against Vitalik's wallet advice: limits on calldata size and number of transactions per run (not
  only amounts), so a transaction cannot carry private data out. If not enforced, log it as a limit.
- Uncommitted work in the tree (not the evidence session's): `web/src/App.tsx`,
  `web/src/components/PlannerModeSwitch.tsx`, `web/src/styles.css`, and `examples/send_eth/policy.json`
  (caps rewritten from "1.0" to "1" by the page; leave out). Untracked attack-suite result folders
  `results/after_fix39..41b`, `before_fix39`: commit or delete.
- Then: freeze = tag the commit. After the tag only fixes for hand-test bugs that break an honest request;
  the UI revamp (look only) lands right after the tag.

## 2. Benchmarks (all AFTER the freeze, on the frozen build)

| Bench | State | Needs |
|---|---|---|
| Attack suite v1 model cases (66) | invalidated by FIX39/40/42 prompt changes | rebuild prompts + `show` in `dag.gbnf`/schema, rerun |
| Planner bench v3, retry v3.1, DRY v3.2, small models | invalidated | rebuild with the new prompt, rerun |
| "What each protection stops" (FIX38 switches) | switches exist | run |
| Local/cloud threshold (5) | set to 5 for now | remake and rerun |
| Tor cost (if FIX44 lands) | new | latency with and without Tor per service, which services block Tor |
| Resource usage R2 | not reported | time, RAM/VRAM, sizes per task on the laptop (goes into `docs/README.md`) |
| Remover bench v2 | DONE | `bench/remover_bench_v2_results_20nov/` |
| Document reader bench B1 | DONE | `bench/document_reader_bench_v1/results/` |
| Injection classifier bench | dropped | DeBERTa is not in the product |
| Conversation designs | blocked (no design switch) | only design B runs |

## 3. The three docs (replace the old "end-term report")

Not started as files. Inputs: `bench/attack_suite_v1_results_16nov/CONCLUSIONS.md`, FIX27/FIX28 comparisons in
`evidence/attack_suite_v1/results/`, planner bench rescoring, remover bench v2, `evidence/FAILURE_LOG.md`
(FL-037 log encryption, FL-038 signed policy file, FL-040 first-PIN gap), D1-D4 hand-outs, and the EF
research profile (`docs/research/research_workspace/04_ef_academic_secretariat_profile.md`), which gives:
- the zkAPI "what still links requests" table (IP, timing, key reuse, prompt content, token counts, spend,
  on-chain deposits) for the remaining weaknesses;
- Vitalik's points to answer one by one: human + model 2-of-2, limits on calldata/amount/tx count, the model
  never reaching its own guardrails (the "9 of 10 agents raised their own cap" experiment), decoded
  calldata on the confirmation card, private RPC reads (Helios), Tor/mixnets;
- the "what annoys EF judges" list as a final review checklist (OpenRouter as a central intermediary,
  claiming "fully private", model-written summaries on the confirmation card, unreproducible demos).

### 3a. Vitalik's April 2026 post (read in full 30 Nov): what it says and what we do with it

Source: https://vitalik.eth.limo/general/2026/04/02/secure_llms.html ("My self-sovereign / local / private /
secure LLM setup"). The problem setters' likely reference point. Points, and our answer to each:

| His point | Our state | Action |
|---|---|---|
| Local inference first (Qwen3.5 35B-A3B via llama-server + llama-swap; under ~50 tok/s "too annoying") | local Gemma/Qwen via llama-server; cloud only above the threshold or by choice | report our tok/s in the resource table (R2) |
| "Input sanitization": a local model strips private data before a remote call. One bullet, **no method, no code**. His real wish: the local model runs on top and decides *what question to ask* the remote model to leak least | we tested the "delete private spans" version: remover bench v2, no model passes (0.5B 25-86% harmful deletions, 1.5B 45%); rules + placeholders never harm | `failure_analysis.md`: our measured comparison; "local model writes the minimal question" (our Q1/Q3/Q5 query-aware runs point this way, Q1 kept 96.7% of answers, cut 76.5% of text) as the next design. Open Anonymity's `REWRITER.md` (zkapi repo) is the only real rewriter; it shows the original text to the rewriter |
| Wallet daemon outside the sandbox; the model reaches only a guarded local port | the bridge + policy engine; the model never holds keys | say it in `components.md` |
| Human confirmation firewall; low-risk bypass like $100/day | caps and auto-approve under the cap | map our caps to it |
| "limit calldata and amounts and number of txs" so transactions cannot exfiltrate personal data | amounts capped; calldata size and tx count per run not checked | check; if missing, log as a limit (section 1) |
| Human + LLM 2-of-2; override "only with much more friction and/or time delay" | the user approves, the plan checks run; no time delay | write it as the design; time delay as a theoretical protection |
| "maximally trustless and privacy-preserving" chain reads | Helios option, user-chosen RPC | Helios-not-installed warning (section 1) |
| Remote AI: ZK-API (unlinked queries) + mixnets (no IP correlation) + TEE (attestation checked locally, "not cryptographic security") + FHE later | zkAPI built; Tor not built (FIX44); no TEE | FIX44 or limit; TEE and FHE as theoretical protections |
| A search skill through Tor "someone should do" | not built | FIX44 |
| "treat the outside internet as a source of threats"; sandbox everything (bubblewrap) | screening, reader isolation, fixed-plan attack suite; the app is not sandboxed | sandboxing as a theoretical protection |
| Warning not to copy his setup as secure; also contains a joke prompt injection aimed at AI readers | | good demo line: our reader treats such text as data |

## 4. Testing and checking README claims

- Hand-test FIX24 to FIX43 with real MetaMask: preview, under-limit signing, dropdowns, remote RPC + Helios,
  SushiSwap, Sepolia, escaped `<` `>`, search-name question, PIN screen, Lock, reconnect.
- Sepolia with MetaMask: Aave approve, small SushiSwap swap, USDT approve, ENS send, Address book tab,
  Anvil/Sepolia switch, zkAPI ticket run.
- FIX44 hand-test sheet (in the spec) if Tor lands.
- One attack case where the model tries to change caps or settings (must be impossible without the PIN page).
- R1 clean-laptop install from the README; R3 mainnet-fork hand test.
- Walk every README claim and link each to a test or result file.

## 5. Docs for hand-over

READ_FIRST sections 0-2 are stale (test counts, submission format). WORKLOG, `docs/surfaced/`, and this file
are current.

## 6. Presentation

Demo video (D6) with 1-2 live attacks and the four "proposed / authorised / signed / left this computer"
views; architecture diagram SVG + editable source (D5); `docs/README.md` (machine and OS, setup,
dependencies incl. Tor and Helios, resource usage, what is stored on disk); reproducibility (R1-R3). No licence
(user's decision).

## 7. Before submitting: clean-up pass

The working repository holds internal documents and personal details that must not go to the judges:
`docs/project_docs/` (READ_FIRST, Solution breakdown, the organisers' Q&A transcript), `docs/gap_check/`,
`docs/report_evidence/` drafts, `docs/research/`, Windows paths with team members' names (search for
`C:\Users`, `/mnt/c/Users`, `Ankit`, `Shreyansh`), the organiser's email in the Q&A transcript, and any IIT
name (search case-insensitively for "IIT", "iittp", "Tirupati", "Inter IIT" in files AND commit messages).
Submit from a FRESH private repository (new history, neutral author names), laid out as in section 0. The
organisers said GitHub is mandatory and raw zip files are not accepted.
