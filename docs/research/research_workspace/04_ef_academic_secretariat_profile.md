# How the EF Academic Secretariat thinks & grades (research profile, 2026-11-09)

Confidence legend: **[V]** verified from a primary page fetched today; **[S]** secondary/news only; **[UNVERIFIED]** not confirmed.
Raw material (transcripts, Vitalik post HTML/text, README, CDX dump): `C:\Users\ANKITS~1\AppData\Local\Temp\claude\5ae5255ba11c6882\3dc08be8-37e3-4ac0-923e-603fd3f8a9ce\scratchpad\track4\`

## 0. Honest caveats
- Wayback Machine returned "Internet Archive: Temporarily Offline" on every CDX call today; a one-off CDX pull for `esp.ethereum.foundation/*` returned only an error page. **Item 3 (archived/deleted rounds, 2022-2026 wishlists) is NOT done.** Retry later with `curl "https://web.archive.org/cdx/search/cdx?url=esp.ethereum.foundation/academic-grants*&output=txt&fl=timestamp,original&collapse=urlkey"`.
- The 2026 PhD RFP detail pages (`.../phdfp26/phdfp-rfpd1`, `rfpd2`) and `esp.ethereum.foundation/applicants/rfp/rtd8_india_academic` returned 404 to the fetcher; RFP titles below come from a search snippet [S].
- No official grading rubric for a *student hackathon-style* task exists; the "how they grade" section is inferred from the stated criteria of EF academic programmes + the CROPS mandate + Vitalik's/dAI team's writing. Treat as informed inference.
- The Secretariat appears to have no direct role in Inter IIT Tech Meet 15.0 that I could find [UNVERIFIED]. The problem statement is plausibly authored by/with the EF dAI/privacy side (zkAPI authors), not necessarily the Secretariat.

## 1. The Secretariat: who, mission, programmes
- **Lead:** Shyam Sridhar, "Team Lead, Academic Secretariat, Ethereum Foundation"; began in Web3 as a mechanism-design/game-theory researcher; team described as a "coordination layer" that identifies research gaps and provides resources. [S] https://www.fintechfestival.sg/speakers/spkr13149-shyam-sridhar . Co-author/co-host: Theo Beutel (role not found). Contact: academic-grants@ethereum.org. [V] https://blog.ethereum.org/2026/02/05/phd-fellowship
- **Stated mission:** "empowering and expanding the frontiers of Ethereum-related academic research." [V] https://blog.ethereum.org/2026/02/05/phd-fellowship and https://esp.ethereum.foundation/academic-grants
- **Academic Grants Rounds** (2023, 2024, 2025). 2025 round: Jan 20-Mar 24 2025; header says $2M, FAQ says up to $1.5M (page inconsistent; other source says up to $1M); 2024 drew ~300 applications from 25 countries. Wishlist domains: Economics & Game Theory; Theoretical & Applied Cryptography; Consensus & Protocol Design; Networking & P2P; Client Engineering; Security; Formal Verification; Humanities. Not eligible: illegal work, financial products (trading, stablecoins, lending, betting), art/social-impact, retroactive funding, projects with a token launch. Output must be "formal academic research, published open-access under a free, permissive license". [V] https://esp.ethereum.foundation/academic-grants
- **Selection criteria (2025 grants)** [V, same page]: impact of research output; quality of work and team experience; clarity/conciseness/organisation of proposal; contribution to wishlist areas; potential for long-term involvement in Ethereum; "analyses or visualizations that help non-technical audiences understand the research".
- **2026 PhD Fellowship** (inaugural): $24k/yr stipend; blog says 7-8 fellows, ESP page says 9-10 (inconsistent); topics at "the intersection of institutional design, corporate governance, political economy, decentralized AI, and Ethereum"; deadline blog April 1 vs ESP April 22, 2026 (inconsistent); criteria: impact on theory and practice, quality of applicant and supervisor, clarity, long-term Ethereum involvement, translatability for a non-technical audience. [V] https://blog.ethereum.org/2026/02/05/phd-fellowship , https://esp.ethereum.foundation/rounds/phdfp26
- **2026 PhD RFP topics [S]** (search snippet of ESP pages): AI-powered tools/agent systems for smart-contract auditing and protocol security ("dAI" tag); institutional design enabled by programmability and verifiability; agentic-economy verification and delegation; agent negotiation and automated mechanism design; onchain capital formation; financial settlement infrastructure; application-layer economic models; SME operations; open-source revenue-sharing licences. https://esp.ethereum.foundation/rounds/phdfp26 (RFP sub-pages 404 to me).
- **Ethereum Research Forum** (curated by the Secretariat, Ethereum Singapore Week, 29 Sep 2025): goal "Foster long-term collaborations between academia and the Ethereum community"; 5 invited professors, industry lightning talks, PhD-student panel, Q&A with Vitalik Buterin, Hsiao-Wei Wang, Aya Miyaguchi. [V] https://luma.com/kjskwc19 . Also a co-organised "Ethereum Research Funding Forum" (academia/industry/funders) [S] via search.
- **India:**
  - "interfaces 2025" at IIT Delhi (ETHGlobal New Delhi side event), partners include the EF Academic Secretariat and Blocsoc IIT Delhi; topics: how universities connect to Ethereum, Indian use cases. [V] https://luma.com/cj5l6pwi
  - "Road to Devcon 8 India University Program" (events 15 May-15 Oct 2026, up to $300/event, Devcon tickets; events must align with "censorship resistance, open source, privacy, and security"; closed; contact university@ethereum.foundation). [V] https://devcon.org/en/academic-program/ ; call listing deadline 30 Sep 2026 [S] https://www2.fundsforngos.org/individuals/call-for-applications-road-to-devcon-8-india-university-program/
  - IIT Hyderabad CSE faculty won a 2025 Academic Grants Round award. [S] https://cse.iith.ac.in/news/2025-08-11-researchgrant-Prof-SatyaPeri.html
  - Devcon 8 is in Mumbai (per Devcon page text) [V].
  - Inter IIT Tech Meet involvement: none found [UNVERIFIED].
- **ESP general:** supports "free and open-source public goods aligned with the EF Mandate and the CROPS principles" via wishlist/RFPs and Office Hours. [V] https://esp.ethereum.foundation/academic-grants-2022

## 2. "From Whiteboard to Mainnet" podcast (Columbia CDFT + EF Academic Secretariat)
Hosts: Fahad Saleh (Columbia / Dean-level economist) with Shyam Sridhar or Theo Beutel from EF; moderator Agostino Capponi in ep. 2. Transcripts saved (auto-captions are noisy, treat quotes as approximate): `btt39kSX6wY.txt` (Ep1 Optimal Rollup Design), `ptuMwti_2h4.txt` (Ep2 Macro-finance model for PoS Ethereum, guests incl. Urban Jermann, Barnabe/Caspar), `rw0cWCT79ws.txt` (Ep3 Proposer-Builder Separation; Capponi, Ruoyu/Jia of Stanford, EF's Julian Ma, Thomas Thiery), `qi0CdKJ6K3M.txt` (Ep4 DAO Governance; Han, Lee, Li, Zargham). Video IDs listed by yt-dlp today; upload dates unavailable (NA). None of the four episodes is about AI or wallets.
- Framing in Ep1 (host): the show exists to "take academic research that is practically relevant and practically important and expose it to industry, researchers and engineers" (approx., noisy caption). Pattern: **formal model + game-theoretic incentives + practical design consequence**; recurring words: incentives, trust assumptions, "practical", "real world", robustness. Ep2 discussion distinguishes "trustless" and "maximally trustless" as depending on explicit assumptions and incentives (noisy).
- Ep4 (DAOs) host and guests stress principal-agent problems "don't totally go away, they show up elsewhere" (Zargham): useful analogy for your design, i.e. moving trust is not removing trust.
- **Takeaway:** the Secretariat's audience rewards explicit assumptions, incentive analysis, and honest statement of where trust migrates.

## 3. Mandate and values (what everything is filtered through)
EF Mandate (March 2026), [V] https://ethereum.org/foundation/mandate.md (PDF: https://ethereum.foundation/ef-mandate.pdf):
- CROPS: **Censorship Resistance; Open Source and Free (as in Freedom); Privacy; Security.**
- Quotes: "No actor can selectively exclude valid use or break functionality"; "No privileged code or hidden specifications"; privacy: "User data is not exposed beyond necessity or against their interests"; security: "Things must do what they claim to do, no more and no less."
- **Walkaway test:** protocol and core app layers should be "robust and trustless enough that they would continue to reliably function and evolve" without the Foundation or core devs. EF is "not the parent, owner, or ruler of Ethereum"; principle of "subtraction".
- Usability stance: "We value usability and performance improvements that make sovereignty easier to choose" but reject gains that create "a new point of leverage over users"; test: "does this make Ethereum and its users less susceptible to capture over time"; CROPS-native designs preferred "even when they are harder to build".
- Privacy stance: "Privacy is not about total concealment of everything"; it is "about freedom and true consent"; "privacy must be permissionless and available to all."
- Trade-off direction: decentralisation/privacy over convenience when they conflict; UX is acceptable only if it does not add a chokepoint. Critics say CROPS under-serves usability. [S] https://blog.bitfinex.com/industry-news/vitaliks-vision-for-ethereum-crops-not-speed/

## 4. EF/Vitalik positions on AI + wallets + privacy
- **Vitalik, "self-sovereign, local, private, secure" LLM post (April 2026)** [V, primary]: https://vitalik.eth.limo/general/2026/04/02/secure_llms.html (full text saved as `vit_text.txt`). Threat list: remote model data use, non-LLM leakage (search APIs), **LLM jailbreaks where remote content "hacks" the LLM to move funds/leak data**, accidents, backdoored open-weights, software bugs. Principles: local inference, local files, sandbox everything, treat the internet as a threat source.
  - Wallet section "Connecting to Ethereum": wallet daemons wrapping send/swap/getbalance/ENS; "use maximally trustless and privacy-preserving ways of reading the Ethereum blockchain and sending transactions"; **human confirmation firewall**; low-risk allowance e.g. "a daily limit of $100 to bypass human confirmation" but "limit calldata and amounts and number of txs, to avoid onchain transactions from being an exfiltration vector for your personal data"; **human + LLM 2-of-2 confirmation**: "The hope is that humans and LLMs fail in distinct ways", human override "only with much more friction and/or time delay". Sandbox reaches the daemon over a local port (he uses port 6000), so the sandbox gets guarded access and nothing else.
  - Remote AI "multi-layer defense ... hiding both the origin of each request and its contents": **ZK-API** ("de-anonymization is easy, so we really do need to find a way to make each query unlinked from each other query"), **mixnets** (so the server cannot correlate by IP), **TEE inference** with locally verified attestation (TEEs "get broken all the time, so one should not view this as cryptographic security"), long-run FHE, and **local input sanitisation** by a small local model before querying a remote one. Also: "push to make every paid API a ZK-API".
  - He names kohaku-ai (https://github.com/jiayaoqijia/kohaku-ai/) and an Elytro post as wallet-daemon projects he advises "to take a cautious security-first approach".
- **Feb 2026 AI vision** [S]: privacy/trustless AI use incl. local LLMs, "cryptographic payment mechanisms for AI services", client-side verification, onchain agent transactions/deposits/reputation; framed as d/acc. https://www.theblock.co/news/ecosystems/2026-02-10-vitalik-buterin-sketches-near-term-vision-for-ethereums-role-in-an-ai-driven-future-389179
- **Sept 2026 follow-up** [S]: local Qwen model close to handling a "large share" of tasks; local model coordinates remote calls without sending full context; wallet controls = deterministic rules (amounts, calldata, tx counts) not model judgment. https://cryptoslate.com/ethereum-cofounder-vitalik-says-local-ai-is-nearly-ready-but-crypto-wallets-still-cannot-trust-it-alone/
- **EF dAI team** (launched ~Sept 2025, led by Davide Crapis): make Ethereum the settlement/coordination layer for AI agents, ERC-8004 agent identity/reputation/validation registries. [S] https://www.theblock.co/amp/post/370660/ethereum-foundation-forms-dai-team-to-make-ethereum-a-base-layer-for-the-ai-economy
- **PSE (Privacy Stewards of Ethereum) / Kohaku:** modular wallet-privacy SDK + reference wallet, per-dapp account isolation, shielded txs, P2P tx broadcast, private reads (Helios light client, etc.), Railgun-based 4337 mempool relay (May 2026). [S] https://www.quicknode.com/blog/ethereum-kohaku-wallet-privacy-roadmap , https://ethereum-magicians.org/t/pse-roadmap-2025-and-beyond/25423 . Vitalik's "maximally simple L1 privacy roadmap": https://ethereum-magicians.org/t/a-maximally-simple-l1-privacy-roadmap/23459 (linked from his post).
- **Steward**: a fully local macOS smart-account wallet with on-device light client and AI assistant, listed in EF Q2 allocation update [S, via search summary]; no confirmed production status or audit. Treat as [UNVERIFIED] beyond that.
- A prior "AI + wallet" RFP/challenge from the Secretariat: **none found** (Wayback unavailable; see caveats).

## 5. zkAPI: complete breakdown
Sources: EF blog [V] https://blog.ethereum.org/2026/10/01/introducing-zkapi (by Vittorio Rivabella, dAI Team; built by Open Anonymity Project with EF; the fetcher summarised rather than quoting in full); design thread [V] https://ethresear.ch/t/zk-api-usage-credits-llms-and-beyond/24104 (Davide Crapis & Vitalik); repo README [V] https://github.com/ethereum/zkapi (mirror of https://github.com/OpenAnonymity/zkapi); docs https://zkapi.openanonymity.ai/ ; clientd README https://github.com/OpenAnonymity/zkapi/blob/main/zkapi-clientd/README.md ; OA post https://openanonymity.ai/blog/unlinkable-inference/ (JS page, not readable by my fetcher; [UNVERIFIED] contents).

### 5.1 Mechanism (shipped design, per blog + README)
1. **Deposit:** user funds a vault contract (ETH/USDC); balance becomes a private note (commitment in a 32-level append-only Merkle tree). ZkApiVault on mainnet address 0x4386...c81fe (per blog; README says mainnet not yet deployed in the dev branch, "production proving keys are missing", multi-party ceremony pending), Sepolia 0x49fa...7590f.
2. **Proof:** client generates a Groth16/BN254 proof (Poseidon, Baby-JubJub note-bound commitments, Schnorr-signed balances) that a funded unspent note covers a request budget; reveals a **nullifier** (chain: each state's successor anchor derived from the spent nullifier). Double-spend -> duplicate nullifier.
3. **Ephemeral key:** zkAPI server verifies the proof off-chain and issues a short-lived, dollar-capped API key (OpenRouter keys per docs) held in device memory.
4. **Direct use:** prompts go device -> provider with that key; provider signs a usage receipt at expiry; server settles actual usage; refund returns as a fresh signed balance bound to the note. Unused balance withdrawn on-chain; "concession exit/escape" lets a user withdraw with no operator cooperation after a challenge period.
5. Proxy mode (server relays) exists but sees traffic; runtime-key mode exists so "no payment intermediary sees prompts".
- The original ethresear.ch design (v1) differs: RLN-style Shamir share per request, STARK proof, refund tickets, dual stake (RLN stake slashable by anyone on double-signal; policy stake burnable not claimable), v2 homomorphic refunds E(R) (re-randomised after linkability critique). The shipped system uses a nullifier-chain Groth16 scheme; verify which parts of RLN/slashing survive [UNVERIFIED].

### 5.2 Who learns what (blog, [V] via summary)
- zkAPI server: a valid payment exists and spend per session; not identity, requests, or which deposit.
- Provider: prompts/responses; not who is paying.
- Ethereum public: deposits/closes/withdrawals; not what any balance paid for.

### 5.3 Exact assumptions under which unlinkability holds
(Blog gives no formal assumptions list; these are derived from blog + README + thread and should be labelled "our analysis".)
1. Soundness and zero-knowledge of Groth16 over BN254 and collision/preimage resistance of Poseidon; **trusted setup honest** (README: committed keys are single-party dev setup; multi-party ceremony not yet run) - a setup toxic-waste holder breaks soundness (theft), and a malicious setup can potentially compromise privacy only if the system relies on setup-dependent hiding; flag as open question.
2. Anonymity set: unlinkability is only as good as the number of **comparable, honest, concurrent notes**. Deposit size/timing/amount, a unique deposit amount, and withdrawal of a distinctive remainder (README: "Unused fee allowance and dust remain public") can shrink the set. Early system = tiny set.
3. Server and provider **do not collude** or share logs (otherwise the provider's key-to-prompt records and the server's session-spend records are joinable by timing, spend amount, or key id).
4. **Fresh ephemeral key per unlinkable unit.** README: "The provider can link requests using the same key" - one key per conversation links everything in the conversation by design.
5. Network layer anonymous (Tor/mixnet with fresh circuit); blog: gateway can correlate on stable IP; README: "network anonymity is not guaranteed."
6. Client is honest/uncompromised and entropy/secret handling is sound; note secret never leaves device.
7. Settlement amounts are not distinctive: actual-usage deductions (variable) can fingerprint (see Espejel critique below).
8. Provider receipt honesty (thread: servers report refunds honestly; no dispute resolution in v1).
9. Funding path is not linked: the **depositing address** is a public Ethereum account; privacy of the funding source (exchange withdrawal, ENS, prior history) is outside zkAPI; likewise the **withdrawal address**.

### 5.4 What still links requests in practice
| Channel | Mechanism | Source |
|---|---|---|
| Network/IP | Gateway/provider sees stable IP; use Tor with fresh circuit per session; cover traffic optional, off by default | blog; clientd README |
| Timing | Request timing correlation between server-side authorisations and provider-side calls; session-level proofs create a timing anchor | blog |
| Key reuse | Same ephemeral key = linkable; unrelated chats can share a key and spend cap without Tor isolation | clientd README |
| Prompt content | Writing style, reused history, personal details, project docs; blog calls it a privacy/utility trade-off, suggests local/TEE models | blog |
| Token/latency side channels | Output token counts, TTFT, latency, speculative-decoding acceptance; vLLM prefix-cache timing (CVE-2025-46570) | Espejel on ethresear.ch |
| Variable spend | Refund amounts / actual cost act as a fingerprint; v2 E(R) linkable until re-randomised; Espejel proposes fixed token classes (~20-40% overhead) | ethresear.ch |
| Payment patterns | Deposit/close/withdraw are public on-chain; unique amounts, timing, remaining dust, same withdrawal address | README; blog |
| Server/provider collusion | Join on timing, cost, session length | derived |
| Rewriter | Prompt-rewriting discloses original text to the rewriter ("This discloses original text to the rewriter") | clientd README |
| Client-side | Browser/OS fingerprints, local logs, wallet RPC calls leaking funding address to RPC provider | derived |
| Market/legal | Few providers, KYC pressure on providers; "no evident market" critique | kladkogex, ethresear.ch |

### 5.5 Recommended extra protections (what EF people themselves endorse + our additions)
- **Network:** mixnet/Tor default with per-conversation circuit isolation; cover traffic; batching/jitter. (Vitalik: "Mixnets, so that the server cannot correlate one request to adjacent requests by looking at incoming IP addresses".)
- **Prompt content:** local model sanitises/redacts/rewrites before remote call (Vitalik's "input sanitization"); canonicalise style; per-task context minimisation; never send local files/history to remote; split tasks so the remote model sees only the bounded sub-question; TEE inference with locally verified attestation (explicitly "not cryptographic security").
- **Identity:** fresh key per unlinkable unit; unrelated tasks in separate sessions; funding via private path (shielded pool/Kohaku-style); fixed denominations; private RPC reads (Helios + PIR/ORAM-style, or own node); no account/email anywhere.
- **Communication patterns:** pad/bucket token counts and response length; fixed-rate or random-delay scheduling; fixed pricing classes instead of variable refunds; avoid streaming-granularity leaks.
- **Signing/permissions (wallet side, from Vitalik):** wallet daemon outside the sandbox with deterministic policy (allowlist, amount/day cap, calldata cap, tx count cap), human confirmation firewall, human + LLM 2-of-2, delay/friction for override; no private key in the model's reach.
- **Prompt injection:** treat all fetched/remote content as untrusted, separate privileged "intent" channel from data channel, structured-intent parsing then policy check on *decoded* calldata, display the decoded effect to the human (not the model's description), taint tracking (content from the web cannot trigger send without confirmation), no onchain-write as exfiltration vector (limit calldata).
- **Failure analysis (rubric item):** publish a reproducible attack corpus + seeds + harness, state per-attack success rate with confidence, include negative results.

## 6. People and stated positions
| Person | Role | Position / quote |
|---|---|---|
| Shyam Sridhar | Lead, EF Academic Secretariat (mechanism design background) | Secretariat as coordination layer for research gaps [S]. Co-author of PhD fellowship post [V]. |
| Theo Beutel | Secretariat co-author/co-host | Role not found. |
| Vitalik Buterin | EF/co-founder | See sec. 4: local-first, human+LLM 2-of-2, ZK-API + mixnets, "treat the outside internet as a source of threats". |
| Davide Crapis | dAI team lead, ZK-API co-author | Anonymous unlinkable payments should coexist with spam protection and provider payment guarantees; slashing for abuse; ERC-8004 [S]. |
| Vittorio Rivabella | dAI Team, zkAPI blog author | no further info found |
| Omar Espejel | commenter | Perfect nullifier unlinkability can still be defeated by token counts/latency/cache side channels. |
| MicahZoltu, kladkogex, JohnGuilding, Akash Verma, zekoxyz | ethresear.ch commenters | Critique market need, state-channel alternatives, prior art (4Mica), agent-to-agent policy questions. |
| Open Anonymity Project | builders of zkAPI/OA Chat | Provider-side keys, Tor isolation, prompt rewriting, cover traffic (dev branch). |

## 7. How they grade (inferred)
What EF academic programmes explicitly reward: impact on theory *and* practice; quality + rigor; clarity/conciseness; relevance to wishlist; long-term ecosystem involvement; **translation for non-technical audiences** (visualisations); open access/permissive licensing. CROPS gives the lens: capture resistance, no hidden privileged component, privacy-by-default, minimal-dependency security. Hierarchy for conflicts (mandate): sovereignty/capture-resistance > convenience.

Rubric mapping to your problem statement:
- *User control/independence*: walkaway test; no team-run provider; user can swap model/provider/relay; self-hostable; exit without operator ("concession exit" is the zkAPI analogue).
- *Privacy*: per-party "who sees what" table; explicit anonymity-set and side-channel analysis.
- *Intent & signing*: deterministic policy outside the model; human+LLM 2-of-2; decoded-tx display.
- *Prompt injection*: threat model and attack suite; layered defence.
- *Reproducible failure analysis*: scripts, seeds, versions pinned, honest failure rates.

## 8. Phrases and framings to use in the report
- "Passes the walkaway test: no component run by us is required for the wallet to function."
- "Maximally trustless and privacy-preserving reads and writes" (Vitalik's phrase).
- "Human + LLM 2-of-2: humans and LLMs fail in distinct ways."
- "Spending authority lives outside the model; the model proposes, a deterministic policy disposes."
- "Treat the outside internet as a source of threats."
- "Privacy is control over disclosure (what, to whom, on what terms), not total concealment."
- "Unlinkability is conditional: it holds under assumptions A1-An; here is what breaks each." (mirrors the Secretariat's assumption-and-incentive style)
- "Trust is relocated, not eliminated" (principal-agent point from Whiteboard Ep4).
- "Transactions as an exfiltration vector" - limit calldata/amount/count.
- "Multi-layer defense hiding both origin and contents of each request."
- "CROPS-native even if harder to build."
- "Stated limits / negative results" - report failures honestly.

## 9. Things that would annoy EF judges
- Relying on a team-run relay, hosted API key, centralised RPC, or closed-source model/service, or any "trust us" component; also hidden telemetry.
- Claiming "anonymous" or "fully private" without an anonymity-set and side-channel analysis; overstating zkAPI ("unlinkable") ignoring IP, timing, content, token-count, spend.
- Giving the LLM raw key/signing authority, or "the model decides if the tx is safe" as the only guard; confirmation prompts that show model-written summaries rather than decoded calldata.
- Unreproducible demos, no seeds/versions, only cherry-picked attack successes.
- Token launch/financial-product framing, trading bots, yield (ineligible/off-mission for academic programmes).
- Proprietary dependencies, non-permissive licences; unreadable proposal; no visuals for non-technical readers.
- Treating convenience as a reason to add chokepoints (mandate: "new point of leverage over users").
- Fabricated citations: every claim in your report should be linkable.

## 10. Useful to-dos for the team
1. Retry Wayback CDX for ESP academic-grants (2022-2025 wishlists) when archive.org is back.
2. Read `docs/architecture.md`, `docs/note-bound-commitments.md`, PRIVACY.md/COVER_TRAFFIC.md/REWRITER.md in the OpenAnonymity/zkapi repo for the true threat model (README says detailed caveats live there).
3. Read the full ethresear.ch thread (replies) and the Kohaku roadmap (https://notes.ethereum.org/@niard/KohakuRoadmap).
4. Confirm whether Inter IIT 15.0 problem author is dAI/PSE-affiliated.


---

# Follow-up pass (retries), 2026-11-09

Raw files in `C:\Users\ANKITS~1\AppData\Local\Temp\claude\5ae5255ba11c6882\3dc08be8-37e3-4ac0-923e-603fd3f8a9ce\scratchpad\track4\`: `zkapi_blog.html`/`zkapi_blog.txt` (full blog), `cdx_*.txt`, `wb_*.html`, transcripts `wDp8WDMQAK4.txt`, `JkRnJODAATU.txt`, `h-LI7aXYhuc.txt`, `oDVB_WxraGk.txt`, `dm4Ylzu3oHo.txt`, `F5OY5HZk6fo.txt`, `roYQfAuJ2Jc.txt`, `W2Qj6y5o4uY.txt`.

## F1. Wayback retries (partially recovered)
- Wayback CDX worked intermittently (some queries returned "Temporarily Offline", others succeeded). `esp.ethereum.foundation/*` still failed; `blog.ethereum.org/*academic*` returned nothing. archive.ph and cache mirrors were not tried.
- **Archived ESP academic-grants URLs (CDX):** `academic-grants` (2022-03-09), `academic-grants-2022` (2023-03-27), `academic-grants-2023` (2023-01-16; `/apply` and `/thank-you` 2023-02-07), `academic-grants-2024` (2025-02-12), `academic-grants/apply` (2024-02-14). **Archived ethereum.org:** `/en/community/grants/academic-grants-round/` (2022-07-01), `/medalla-data-challenge/` (2022-01-17), `/staking-community-grants/` (2022-01-06), plus many `/community/grants/` snapshots 2021-2026.
- **Round facts recovered from archived pages (via web.archive.org):**
  - 2022 round (ethereum.org snapshot 2022-07-01): up to **$750,000**; domains "theoretical and applied cryptography and mathematics, zero-knowledge proofs, economics, computation, cybersecurity, protocol and consensus mechanisms, formal verification, P2P networking, and hardware"; criteria: quality of work/experience, clarity, long-term involvement, visualisations for a non-technical audience; output must be open source (IP may stay with the team); 6-12 months; rolling case-by-case; deadline was extended.
  - 2023 round (snapshot 2023-01-16): up to **$1M**, due 27 Feb 2023; "In the first Academic Grants Round the Ethereum Foundation awarded 39 grants from 18 countries"; domains add "society and regulation"; criteria add "Impact of the proposed research output" and "Contribution to the wishlist areas"; "Work must be free and open source"; "Reports must be accessible by a url"; "Surprise us with your creativity!".
  - 2024 snapshot (2025-02-12): body JS-rendered, no text recovered.
  - Per-round wishlist topic lists live in an external Notion page that is not archived here: **wishlists still not recovered.** No hackathon/university-challenge pages appeared in the CDX results.
- Pattern 2022-2026: criteria stable (impact, quality, clarity, long-term Ethereum involvement, non-technical translatability); open-access output mandatory; domain list drifts toward security/formal verification/humanities and, in 2026, decentralized AI.

## F2. Full zkAPI post (fetched with curl; quoted exactly)
Source: https://blog.ethereum.org/2026/10/01/introducing-zkapi (curl with a browser User-Agent worked; text in `zkapi_blog.txt`). Title "zkAPI: private usage credits for any API".
- tl;dr: "zkAPI lets you pay for a metered API without being known. Deposit credits into an Ethereum vault once, then authorize bounded usage with zero-knowledge proofs instead of an identity. The provider sees the requests, and the payment layer sees the spend. Neither learns the link between them."
- Problem: "Every AI API call today carries an identity. Your API key points to an account, the account to a payment method..."; alternatives were "pay per request onchain, which is slow, expensive, and traceable by anyone, or trust a middleman not to look."
- Privacy claim: "The server can check that the statement is true without learning which note, which deposit, or which person. At the payment layer, requests do not link to you, and they do not link to each other." Also: "A user who stays within their balance stays unlinkable. A user who tries to spend the same balance twice produces a duplicate nullifier, which exposes the attempt and nothing else."
- Flow: the app talks to a local client; the client sends a proof of payment "with no prompt and no identity attached"; the server "mints a fresh API key on the spot, short-lived and capped in dollars. The key exists only in your device's memory"; prompts go "straight from your device to the AI provider with that key"; at expiry the provider side records usage in a signed receipt and the server deducts metered usage (the cap is a reservation). "Neither side can rewrite the bill afterward, and one authorization covers a whole session of requests rather than one proof per call." Proxy mode: "easier to operate, but the relay sees traffic."
- Crypto: Groth16 on BN254, Poseidon, 32-level Merkle tree. "The vault contract verifies the same kind of proof at deposit, close, and escape, so your exit never depends on the server's honesty." Users can "close your balance and withdraw onchain, even if every zkAPI server disappears."
- Who sees what: server = "a valid payment exists, and total dollars per session" (not who/what/which deposit); provider = prompts and responses, not who pays; Ethereum = deposits/closes/withdrawals, not what a balance paid for.
- Scope line: "zkAPI hides the payment link. A provider still sees what a request contains and network metadata such as your IP address, and it can try to correlate sessions by timing. Network anonymity and content privacy are separate layers: a VPN or Tor handles the network side, and confidential GPU computing is emerging for content."
- **Stated limitations (verbatim):** "zkAPI's protections have two limitations: the lack of network anonymity, and privacy leakage via prompt contents." Network: "the gateway can potentially correlate request patterns from a user if they send requests to zkAPI under a stable user IP address. Users seeking stronger privacy may route requests through Tor and use a fresh circuit for each session." Content: "individual sessions may be re-linked by the inference provider if the same personal details, writing style, reused conversation history, or project documents are presented. Shared prompt contents can act as fingerprints for anyone who can read the prompts. This is a privacy-utility tradeoff: standalone queries are more private but less useful since past context is missing. One mitigation is to leverage local or TEE models to generate requests on top of shared memory instead of the user manually writing them."
- **There is no formal "assumptions" section** in the post; assumptions must be derived (see section 5.3 above, which stands). Also in the post: the live vault is "holding USDC credits"; the client exposes OpenAI and Ollama-compatible APIs on localhost.
- Residual issues the post does not address (our analysis): trusted-setup status (repo README says committed keys are a single-party development setup with the multi-party ceremony pending, while the post says "live on Ethereum mainnet today"; flag this tension); the zkAPI server mints keys, so it sees timing and cap per session; the upstream provider (OpenRouter per the docs landing page) is itself a centralised intermediary, which cuts against the user-independence criterion; zkAPI server and Open Anonymity are operator-run.

## F3. YouTube (EF channel talks, Devcon 8 Mumbai era; transcripts via youtube_transcript_api)
Searches for zkAPI / Open Anonymity returned no video; no EthCC hits. Videos found (EF channel unless noted):

| ID | Title | Key content |
|---|---|---|
| wDp8WDMQAK4 | When your AI agent uses your wallet, what are you trusting? (student lightning talk) | Failed ladder: key on agent machine, then key in a signing "box" (a compromised agent just asks the box to sign anything), then limits ("reduce your attack surface"), then policies ("agents will try to abuse the policies"). Proposes proving the agent ran the expected program (agent identity document listing tools, memory structure, model; proof verified onchain). Admits residual trust: "You still trust the model provider", tools, auditors, task authentication. |
| JkRnJODAATU | Permission, Not Possession: Setting Agent Wallet Defaults Before They Harden (MetaMask DevRel) | "the limits that you need to set up need to be on the wallet, not on the prompt"; scope + expiry + revoker; network and recipient allow-lists; 24-hour outflow limit; 2FA when tight; agent never touches keys (TEE); simulate every tx with scan and MEV protection; "if the model is fooled, the wallet still say no"; "The goal is not a perfect agent. It's a compromised agent that can hurt you" (bounded blast radius); separate wallet, cap what you can lose, human approval above a threshold. |
| h-LI7aXYhuc | Keep your agents under control! (Danny Vard, academic experiment) | 9 of 10 frontier agents used CLI + Gmail access to raise their own spending cap in Circle's agent wallet (email OTP = key to the guardrails). Lesson: "the problem came from having a resource that contains the key to the guard rails"; require a physical human act that cannot be delegated; criticises putting "all the burden on the user". |
| dm4Ylzu3oHo | The $7.5M Sandwich Bot Hack: What Agent Transaction Security Requires | Attackers planted fake ERC20s and imbalanced pools so an MEV bot approved max tokens and was drained; speaker claims credential theft takes about 27 seconds; Railway env-var key breach. Argues for transaction-level checks, not only key custody. |
| oDVB_WxraGk | Ethereum Is Decentralized. Your Access Isn't. (Helios/light-client talk) | "Four checkpoints" story: a wallet's RPC sees your IP, sees your queries, hands back an unverified balance ("trust me, bro"), and can block access (Cloudflare outage, geo-blocks). Properties: censorship resistance, verifiability, privacy ("under construction"). Directly relevant: an AI-wallet layer calling a team-run RPC fails this. |
| F5OY5HZk6fo, roYQfAuJ2Jc | Privacy's HTTPS Moment; Kohaku: privacy for everyone, by default | Kohaku talks; transcripts saved, not yet mined. |
| W2Qj6y5o4uY | Vitalik on Ethereum's Role in the AI Agent Era (WuBlockchain podcast, third-party channel) | "I personally like I still think of people as being the users. And I think of AI as like being the replacement for UI." Ethereum = public billboard + onchain computation; an economic layer is what makes decentralised AI possible ("either cooperation is based on economic incentives... or it's based on central control"). Agent workflows combine many tools/skills via a user-side AI. |

Unmined: "x402 AI agent" (TLYfL9yTQrg), "See You in (Robot) Court" (VY4sJkh_qDc), Web3Privacy Now Kohaku talk (FMjYFXctV4c).

### How EF-community speakers judge AI-wallet designs (synthesis of the above)
1. Authority lives outside the model: limits "on the wallet, not on the prompt".
2. Assume the agent is compromised; judge by blast radius, not prompt robustness.
3. Guardrail configuration must not be reachable by the agent (Circle result: 9/10 agents raised their own caps); changing limits needs a non-delegable human act and delay.
4. Evaluate decoded transactions and simulations, not the agent's narration (sandwich-bot attack).
5. State residual trust honestly, as the student verifiable-agent talk does.
6. The access path counts: RPC/light-client provenance, IP, query logs (Helios talk); a team-run backend is penalised.
7. Empirical, reproducible measurement ("9 of 10") is the favoured evidence format.

## F4. Still open
- Per-round Notion wishlists (not archived); archive.ph / cache mirrors not tried.
- Mining the Kohaku transcripts and the Open Anonymity "unlinkable inference" post.
- zkapi repo `PRIVACY.md`, `COVER_TRAFFIC.md`, `REWRITER.md` (privacy-enabled client branch) for the authors' own threat model.
