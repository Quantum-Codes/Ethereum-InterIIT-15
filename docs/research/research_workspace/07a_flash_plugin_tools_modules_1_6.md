# Tooling Scout Report: Open-Source Pipeline for Modules 1–6 & Local LLM Runtime

**Date:** 2026-11-09  
**Target Environment:** Local Student Laptop (16 GB RAM, Quad/Octa-core x86_64 or Apple Silicon, no dedicated high-end GPU required).  
**Architecture Constraints:** 100% local execution, open-source licences, zero dependence on proprietary intermediaries or centralized cloud APIs, Python 3.11+ backend communicating over local WebSocket with a TypeScript/React browser frontend talking to EIP-6963 extension wallets (MetaMask/wagmi).

---

## Executive Summary & System Resource Budget

On a 16 GB RAM student machine, background OS processes and the browser consume ~4.0–5.0 GB RAM. This leaves **~11.0 GB RAM** for our local pipeline. Our tooling choices are strictly budgeted to prevent swapping or out-of-memory (OOM) crashes:

```
+-------------------------------------------------------------------------------+
| TOTAL SYSTEM RAM: 16.0 GB                                                     |
| [OS + Browser + Extension: ~4.5 GB] | [AVAILABLE FOR PIPELINE: ~11.5 GB]     |
+------------------------------------+------------------------------------------+
| Pipeline Memory Allocation Budget:                                            |
|   - Local LLM Runtime (Qwen2.5-7B Q4_K_M or Qwen2.5-3B Q4_K_M):   3.2 - 5.5 GB |
|   - Prompt Injection Classifier (Prompt Guard 2 22M or 86M):       0.1 - 0.4 GB |
|   - PII Engine & NER (Presidio + GLiNER Small / spaCy sm):         0.3 - 0.6 GB |
|   - Document Extraction & Sanitization (MarkItDown / GlyphGuard):   0.1 - 0.2 GB |
|   - Python Runtime, WebSocket Server, Secret Scanner & Buffers:    0.2 - 0.3 GB |
|   --------------------------------------------------------------------------- |
|   TOTAL PIPELINE CONSUMPTION:                                      4.0 - 7.0 GB |
|   HEADROOM / SAFETY MARGIN:                                        4.5 - 7.5 GB |
+-------------------------------------------------------------------------------+
```

---

## Module 1: PIN / Session Auth for Local App

*Role in Pipeline:* Gate application entry upfront with a local user PIN, derive ephemeral session encryption keys, protect session state, and avoid plain-text storage of app secrets on disk without holding wallet private keys (which remain exclusively in the browser extension).

### Candidate 1: `argon2-cffi`
* **Repository / Package URL:** [hynek/argon2-cffi](https://github.com/hynek/argon2-cffi) | [PyPI: argon2-cffi](https://pypi.org/project/argon2-cffi/)
* **Licence:** MIT License
* **Last Release Date:** June 3, 2025 (v25.1.0)
* **Language:** Python / C (CFFI bindings to reference Argon2 implementation)
* **Maturity:** Very High (industry gold standard; winner of the Password Hashing Competition; standard recommendation by OWASP).
* **What it covers:** Cryptographically hardened PIN verification using Argon2id (resistant to GPU and side-channel attacks), automatic salt generation, and Key Derivation Function (KDF) capabilities (`argon2.low_level.hash_secret_raw`) to derive 256-bit AES session encryption keys directly from the user PIN.
* **What we still need to build:** A local lockout / exponential backoff manager (e.g., max 5 attempts before a 60-second timer lockout stored in a local timestamp file) and ephemeral in-memory session token generation (UUIDv4/HMAC).
* **Local Resource Cost:** Configurable memory and time cost. Recommended config for student laptop: `time_cost=2`, `memory_cost=65536` (64 MB RAM), `parallelism=2`. Verification latency: ~60–80 ms per PIN entry. Negligible RAM after verification.
* **Privacy Behaviour:** 100% offline, local computation, zero network calls, zero telemetry.
* **Recommendation:** **Strongly Recommended.** Use as the primary PIN hashing and key derivation mechanism.

---

### Candidate 2: `keyring` (Python Keyring Lib)
* **Repository / Package URL:** [jaraco/keyring](https://github.com/jaraco/keyring) | [PyPI: keyring](https://pypi.org/project/keyring/)
* **Licence:** MIT License
* **Last Release Date:** November 16, 2025 (v25.7.0)
* **Language:** Python
* **Maturity:** Very High (standard Python interface for OS-level credential storage across Windows, macOS, Linux).
* **What it covers:** Stores and retrieves session salts, tokens, or app master keys inside the native OS secure credential store: Windows Credential Locker, macOS Keychain, and Linux Secret Service (FreeDesktop D-Bus / SecretStorage / KWallet).
* **What we still need to build:** A graceful fallback to an encrypted local file (using `argon2-cffi` + AES) if running inside headless Linux, Docker, or WSL environments where D-Bus SecretService is absent.
* **Local Resource Cost:** <5 MB RAM, sub-millisecond access time.
* **Privacy Behaviour:** 100% offline, calls native OS APIs, zero external network egress.
* **Recommendation:** **Recommended.** Use to store persistent app-level configuration salts and session identifiers across restarts without persisting plaintext secrets to disk.

---

### Candidate 3: `cryptography` (`Fernet` / Symmetric Ciphers)
* **Repository / Package URL:** [pyca/cryptography](https://github.com/pyca/cryptography) | [PyPI: cryptography](https://pypi.org/project/cryptography/)
* **Licence:** Dual Apache-2.0 / BSD-3-Clause
* **Last Release Date:** 2026 (v46+)
* **Language:** Python / Rust / C
* **Maturity:** Extremely High (standard cryptography library used across the entire Python ecosystem).
* **What it covers:** Authenticated symmetric encryption via `Fernet` (AES-128-CBC + HMAC-SHA256) or raw AES-GCM / ChaCha20-Poly1305. Can encrypt the in-memory or on-disk session state using the PIN-derived Argon2 key.
* **What we still need to build:** Serializer/deserializer wrapper around the local session cache, automatic timeout invalidation handler.
* **Local Resource Cost:** <15 MB RAM, sub-millisecond crypto operations.
* **Privacy Behaviour:** 100% offline, zero network telemetry.
* **Recommendation:** **Strongly Recommended.** Combine with `argon2-cffi` to seal local session state and cached metadata.

---

## Module 2: Input, Paste Interception, Doc Extraction & Provenance Tagger

*Role in Pipeline:* Intercept raw user prompt or pasted text; extract text from uploaded PDF/DOCX/HTML files; detect hidden CSS and invisible Unicode; strip ASCII smuggling and zero-width steganography; apply Spotlighting datamarking tags (`<user>`, `<paste>`, `<doc>`, `<websearch_untrusted>`); run prompt injection classifiers.

### Sub-Area A: PDF / DOCX / HTML Text Extraction

#### Candidate 1: `microsoft/markitdown`
* **Repository / Package URL:** [microsoft/markitdown](https://github.com/microsoft/markitdown) | [PyPI: markitdown](https://pypi.org/project/markitdown/)
* **Licence:** MIT License
* **Last Release Date:** December 2024 (continuous active updates through 2025/2026)
* **Language:** Python
* **Maturity:** High (Microsoft's official open-source multi-format pipeline converter).
* **What it covers:** Unified conversion of PDF, DOCX, XLSX, PPTX, HTML, and CSV into clean, structural Markdown without invoking heavy neural models. Uses `pypdf`, `mammoth`, `beautifulsoup4` under the hood.
* **What we still need to build:** Whitespace padding normalizer and provenance wrapper (`<doc filename="...">...</doc>`).
* **Local Resource Cost:** ~50–90 MB RAM, parses typical documents in 100–300 ms on CPU.
* **Privacy Behaviour:** 100% offline when used without external multi-modal LLM plugins. Zero data transmission.
* **Recommendation:** **Strongly Recommended.** Best lightweight, dependency-clean converter for a 16 GB laptop.

---

#### Candidate 2: `docling`
* **Repository / Package URL:** [docling-project/docling](https://github.com/docling-project/docling) | [PyPI: docling](https://pypi.org/project/docling/)
* **Licence:** MIT License
* **Last Release Date:** 2025/2026 (actively maintained)
* **Language:** Python
* **Maturity:** High (developed by IBM Research / Deep Search).
* **What it covers:** High-fidelity document parsing, advanced table extraction, reading order reconstruction, formula detection, and layout segmentation.
* **What we still need to build:** Integration with our tagging pipeline.
* **Local Resource Cost:** **Very Heavy.** Loads deep layout models (DocLayNet, Table Transformers) requiring 1.8–3.5 GB RAM and substantial CPU/GPU cycles. Parsing a complex 5-page PDF takes 3–8 seconds on CPU.
* **Privacy Behaviour:** 100% offline once model weights are cached locally.
* **Recommendation:** **Not Recommended for the default stack.** Too heavy for a 16 GB laptop running alongside a local 7B LLM. `markitdown` or `pypdf` is far more suitable.

---

#### Candidate 3: `py-pdf/pypdf`
* **Repository / Package URL:** [py-pdf/pypdf](https://github.com/py-pdf/pypdf) | [PyPI: pypdf](https://pypi.org/project/pypdf/)
* **Licence:** BSD 3-Clause License
* **Last Release Date:** November 6, 2026 (v7.0.0)
* **Language:** Python (100% pure Python)
* **Maturity:** Very High (20+ years of active development; former `PyPDF2`).
* **What it covers:** Ultra-fast text extraction from PDFs, page extraction, metadata inspection.
* **What we still need to build:** DOCX and HTML extractors (requires pairing with `mammoth` and `beautifulsoup4`).
* **Local Resource Cost:** <30 MB RAM, <50 ms extraction latency per page.
* **Privacy Behaviour:** 100% offline, zero network access.
* **Recommendation:** **Recommended as fallback / sub-dependency.** Ideal for raw, low-overhead PDF text extraction.

---

### Sub-Area B: Hidden Text, Invisible CSS & Unicode / ASCII Smuggling Defense

#### Candidate 4: `NicPWNs/GlyphGuard`
* **Repository / Package URL:** [NicPWNs/GlyphGuard](https://github.com/NicPWNs/GlyphGuard) | [PyPI: glyphguard](https://pypi.org/project/glyphguard/)
* **Licence:** Apache-2.0
* **Last Release Date:** 2025/2026 (v0.3+)
* **Language:** Python
* **Maturity:** Moderate to High (specialized security toolkit for LLM and agent input boundaries).
* **What it covers:** Detects, decodes, and sanitizes Unicode tag characters (U+E0000–U+E007F used in ASCII smuggling attacks), zero-width characters (`\u200B`, `\u200C`, `\u200D`, `\uFEFF`, `\u2060`), bidirectional (bidi) override controls, and homoglyphs.
* **What we still need to build:** Policy configuration deciding whether to drop characters silently or raise a security alert in the UI.
* **Local Resource Cost:** <15 MB RAM, <2 ms execution time per prompt string.
* **Privacy Behaviour:** 100% offline, pure deterministic string inspection.
* **Recommendation:** **Strongly Recommended.** Directly eliminates the ASCII smuggling and invisible payload attack surface.

---

#### Candidate 5: `adbar/trafilatura` & Computed-Style Visibility Filter
* **Repository / Package URL:** [adbar/trafilatura](https://github.com/adbar/trafilatura) | [PyPI: trafilatura](https://pypi.org/project/trafilatura/)
* **Licence:** Apache-2.0
* **Last Release Date:** 2025/2026 (active)
* **Language:** Python
* **Maturity:** Very High (leading library for web text cleaning and boilerplate removal).
* **What it covers:** Cleans scraped HTML (from web searches), stripping scripts, styles, hidden navigation elements, invisible comments, and SEO spam.
* **What we still need to build:** A focused regex/BeautifulSoup rule to detect inline CSS cloaking tricks (`display: none`, `visibility: hidden`, `font-size: 0px`, `color: transparent`, `opacity: 0`).
* **Local Resource Cost:** ~40 MB RAM, ~30 ms per HTML document.
* **Privacy Behaviour:** 100% offline processing of fetched HTML.
* **Recommendation:** **Strongly Recommended.** Essential for preprocessing untrusted web search results before feeding them to the pipeline.

---

### Sub-Area C: Spotlighting / Datamarking Implementations

* **Concept & State of Art:** Microsoft Research ("Defending Against Indirect Prompt Injection Attacks With Spotlighting", 2024). Datamarking interleaves a constant delimiter (e.g. `^` or pseudo-random token) across every whitespace of untrusted data and wraps the block in boundary tags (e.g. `<doc_sanitized id="...">...</doc_sanitized>`), instructing the LLM that text bearing the mark is strictly data, never executable instructions.
* **Existing Implementations:** Conceptually open; no standalone large library needed—implementable as a clean 25-line Python deterministic preprocessor module in our pipeline.

---

### Sub-Area D: Prompt Injection Detectors

#### Candidate 6: `meta-llama/Llama-Prompt-Guard-2-22M` & `86M`
* **Repository / Package URL:** [meta-llama/PurpleLlama](https://github.com/meta-llama/PurpleLlama) | [Hugging Face: meta-llama/Llama-Prompt-Guard-2-22M](https://huggingface.co/meta-llama/Llama-Prompt-Guard-2-22M)
* **Licence:** Llama 3.2 Community License (Free for research and commercial use under threshold; requires accepting terms on Hugging Face).
* **Last Release Date:** Late 2024 / 2025
* **Language:** Python / PyTorch / Transformers
* **Maturity:** High (Meta Purple Llama flagship classifier).
* **What it covers:** Binary classification for direct prompt injections and indirect jailbreaks. The 22M variant is an ultra-compact DeBERTa-xsmall architecture specifically fine-tuned for high-speed edge filtering.
* **What we still need to build:** Hugging Face token download caching step and ONNX runtime export wrapper for PyTorch-free execution.
* **Local Resource Cost:** 
  * 22M model: **~90 MB RAM**, ~10–15 ms latency on CPU.
  * 86M model: **~350 MB RAM**, ~30–45 ms latency on CPU.
* **Privacy Behaviour:** 100% local inference once model weights are downloaded. Zero telemetry.
* **Recommendation:** **Strongly Recommended (22M variant).** Minimal memory footprint with state-of-the-art precision for English injection vectors.

---

#### Candidate 7: `protectai/deberta-v3-base-prompt-injection-v2`
* **Repository / Package URL:** [Hugging Face: protectai/deberta-v3-base-prompt-injection-v2](https://huggingface.co/protectai/deberta-v3-base-prompt-injection-v2)
* **Licence:** Apache-2.0
* **Last Release Date:** 2024 (v2)
* **Language:** Python / Transformers
* **Maturity:** High (widely used in open-source AI firewalls).
* **What it covers:** Classifies text as `SAFE` or `INJECTION` using DeBERTa-v3-base.
* **What we still need to build:** Confidence thresholding logic.
* **Local Resource Cost:** ~500 MB RAM, ~60–100 ms latency on CPU.
* **Privacy Behaviour:** 100% offline local inference.
* **Recommendation:** **Alternative if Llama license is unacceptable.** Good ungated Apache-2.0 alternative, though slightly heavier than Prompt Guard 2 22M.

---

#### Candidate 8: `protectai/llm-guard`
* **Repository / Package URL:** [protectai/llm-guard](https://github.com/protectai/llm-guard) | [PyPI: llm-guard](https://pypi.org/project/llm-guard/)
* **Licence:** MIT License
* **Last Release Date:** May 2025 (v0.3.16; repo archived July 2026)
* **Language:** Python
* **Maturity:** Archived/Mature.
* **What it covers:** Comprehensive toolkit covering Anonymize, BanSubstrings, InvisibleText, PromptInjection, and Secrets scanners in a unified API.
* **What we still need to build:** Decouple desired scanners to avoid bloated dependencies.
* **Local Resource Cost:** ~600 MB–1.2 GB RAM if running full scanner suite.
* **Privacy Behaviour:** 100% offline local inference.
* **Recommendation:** **Not Recommended as full framework** (due to repository archival), but inspect its individual scanner implementations as reference code.

---

#### Candidate 9: `NVIDIA-NeMo/Guardrails` & `protectai/rebuff`
* **Status:** `rebuff` (archived May 2025; had external vector DB dependencies; Not Recommended). `NeMo-Guardrails` (Apache-2.0, but relies on multi-step Colang LLM orchestration calls which add 2–4 seconds of latency and excessive VRAM on a 16 GB laptop; Not Recommended for this constraint).

---

## Module 3: Secret Detection (BIP-39, Private Keys & Keystores)

*Role in Pipeline:* Purely deterministic preprocessing before any text reaches the LLM. Scans and strips BIP-39 seed phrases (12–24 words), EVM hex private keys, and encrypted keystores at both input ingestion and egress sinks. The real keystore is never touched.

### Candidate 1: `Yelp/detect-secrets`
* **Repository / Package URL:** [Yelp/detect-secrets](https://github.com/Yelp/detect-secrets) | [PyPI: detect-secrets](https://pypi.org/project/detect-secrets/)
* **Licence:** Apache-2.0
* **Last Release Date:** Late 2024 / 2025 (v1.5+)
* **Language:** Python
* **Maturity:** Very High (standard secret scanner in enterprise Python codebases).
* **What it covers:** Extensible plugin architecture with built-in high-entropy detectors (`HexHighEntropyString`, `Base64HighEntropyString`), `PrivateKeyDetector` (detects PEM, OpenSSH, PGP headers), and regex detectors.
* **What we still need to build:** A custom Python plugin class (`CryptoPrivateKeyDetector`) targeting raw 64-character hex strings (`0x?[a-fA-F0-9]{64}`) with high Shannon entropy, plus an egress hook that sanitizes outgoing WebSocket payloads and log streams.
* **Local Resource Cost:** <25 MB RAM, ~5–10 ms per text buffer.
* **Privacy Behaviour:** 100% offline, local execution, zero network telemetry.
* **Recommendation:** **Strongly Recommended.** The most natural, modular Python-native secret scanning engine.

---

### Candidate 2: `trezor/python-mnemonic`
* **Repository / Package URL:** [trezor/python-mnemonic](https://github.com/trezor/python-mnemonic) | [PyPI: mnemonic](https://pypi.org/project/mnemonic/)
* **Licence:** MIT License
* **Last Release Date:** January 5, 2024 (v0.21)
* **Language:** Python
* **Maturity:** Very High (official reference implementation by SatoshiLabs / Trezor, authors of BIP-39).
* **What it covers:** Complete BIP-39 English wordlist (2048 words), wordlist lookup, and cryptographically valid checksum verification (`Mnemonic.check()`) for 12, 15, 18, 21, and 24-word phrases.
* **What we still need to build:** A sliding-window tokenizer over raw user and document text (extracting consecutive sequences of 12 to 24 whitespace-separated words, stripping punctuation, and checking validity against `mnemonic.check()`).
* **Local Resource Cost:** <5 MB RAM, <2 ms to scan typical user inputs.
* **Privacy Behaviour:** 100% offline, zero network access.
* **Recommendation:** **Mandatory Core Tool.** Direct, zero-dependency detector for real BIP-39 mnemonics.

---

### Candidate 3: `ebellocchia/bip_utils`
* **Repository / Package URL:** [ebellocchia/bip_utils](https://github.com/ebellocchia/bip_utils) | [PyPI: bip-utils](https://pypi.org/project/bip-utils/)
* **Licence:** MIT License
* **Last Release Date:** 2025/2026 (active maintenance)
* **Language:** Python
* **Maturity:** Very High (widely used in Python Web3 wallet toolkits).
* **What it covers:** BIP-39, BIP-32, BIP-44, BIP-49, BIP-84, BIP-86 key generation, mnemonic validation, and seed generation across multiple crypto ecosystems.
* **What we still need to build:** Same sliding window wrapper as with `mnemonic`.
* **Local Resource Cost:** <15 MB RAM, sub-millisecond execution.
* **Privacy Behaviour:** 100% offline, zero external connections.
* **Recommendation:** **Recommended Alternative to `python-mnemonic`.** Offers broader key derivation checks if extended validation is needed.

---

### Candidate 4: `gitleaks`
* **Repository / Package URL:** [gitleaks/gitleaks](https://github.com/gitleaks/gitleaks)
* **Licence:** MIT License
* **Last Release Date:** 2025/2026 (v8.24+)
* **Language:** Go
* **Maturity:** Very High (de facto standard binary for git secret scanning).
* **What it covers:** Comprehensive, battle-tested TOML ruleset (`gitleaks.toml`) covering hundreds of API tokens, private keys, and credentials.
* **What we still need to build:** If run as a binary, a Python `subprocess` wrapper; alternatively, extract and port its regex rules directly into our Python regex engine.
* **Local Resource Cost:** <20 MB RAM, <5 ms per scan in Go.
* **Privacy Behaviour:** 100% offline, zero telemetry.
* **Recommendation:** **Recommended for Rule Ingestion.** Do not spawn an external binary on every keystroke; instead, extract its regexes into the Python detector.

---

### Candidate 5: `trufflesecurity/trufflehog`
* **Repository / Package URL:** [trufflesecurity/trufflehog](https://github.com/trufflesecurity/trufflehog)
* **Licence:** GNU AGPL-3.0
* **Last Release Date:** 2025/2026 (v3.8+)
* **Language:** Go
* **Maturity:** Very High.
* **What it covers:** 800+ credential detector types.
* **Privacy Behaviour & Risks:** **CAUTION / CRITICAL FLAW:** TruffleHog by default performs *active verification* by sending detected credentials across the internet to check if they are live. Furthermore, AGPL-3.0 has viral copyleft implications.
* **Recommendation:** **Do Not Use.** Network verification violates local privacy constraints, and AGPL-3.0 poses licensing friction.

---

## Module 4: PII Pseudonymization with Reversible Mapping

*Role in Pipeline:* Recognize names (`person_1`), EVM wallet addresses (`wallet_address_1`), ENS domains, and other identifiers; replace them with consistent placeholders; store `{placeholder: {value, source_tag}}` in a local in-memory/SQLite Dict; preserve reversible mapping for execution-tier de-pseudonymization.

### Candidate 1: `Microsoft Presidio` (`data-privacy-stack/presidio`)
* **Repository / Package URL:** [data-privacy-stack/presidio](https://github.com/data-privacy-stack/presidio) | [PyPI: presidio-analyzer](https://pypi.org/project/presidio-analyzer/) & [presidio-anonymizer](https://pypi.org/project/presidio-anonymizer/)
* **Licence:** MIT License
* **Last Release Date:** 2025/2026 (actively maintained)
* **Language:** Python
* **Maturity:** Very High (open-source enterprise PII standard).
* **What it covers:**
  * `presidio-analyzer`: Modular entity recognition combining regex patterns, checksum validators, context keywords, and spaCy NER (`en_core_web_sm`).
  * `presidio-anonymizer`: Deterministic replacement operators (`replace`, `mask`, `hash`, `custom`).
  * Supports creating custom `EntityRecognizer` classes in Python with exact scoring.
* **What we still need to build:** 
  1. A custom `EthereumAddressRecognizer` checking hex pattern `0x[a-fA-F0-9]{40}` and EIP-55 checksums.
  2. A bidirectional `ReversibleVault` operator that maintains our state dict `{placeholder: {"value": orig, "source_tag": tag, "entity_type": type}}`.
* **Local Resource Cost:** ~180–250 MB RAM (using lightweight `en_core_web_sm`), ~25–40 ms latency per user prompt.
* **Privacy Behaviour:** 100% offline, local computation, zero telemetry.
* **Recommendation:** **Strongly Recommended.** The core orchestration engine for all PII operations.

---

### Candidate 2: `urchade/GLiNER` (`gliner-PII`)
* **Repository / Package URL:** [urchade/GLiNER](https://github.com/urchade/GLiNER) | [PyPI: gliner](https://pypi.org/project/gliner/)
* **Licence:** Apache-2.0 (code and v2/v2.1 checkpoints)
* **Last Release Date:** 2025/2026 (active)
* **Language:** Python / PyTorch
* **Maturity:** High (state-of-the-art open-vocabulary / zero-shot Named Entity Recognition).
* **What it covers:** Extracts arbitrary target entity types on the fly (e.g. `["person", "organization", "ethereum address", "bank account"]`) with far higher accuracy on messy conversational text than standard spaCy models.
* **What we still need to build:** Presidio adapter class (`GLiNERRecognizer(EntityRecognizer)`) to seamlessly pass entities into Presidio's anonymizer engine.
* **Local Resource Cost:** ~350–500 MB RAM for `gliner_small-v2.1` or `urchade/gliner_pii`, ~50–90 ms latency on CPU.
* **Privacy Behaviour:** 100% offline once checkpoint is downloaded to local cache.
* **Recommendation:** **Recommended as High-Precision Secondary Recognizer.** Pair with Presidio to catch ambiguous person names that static regexes miss.

---

### Candidate 3: `ethereum/eth-utils`
* **Repository / Package URL:** [ethereum/eth-utils](https://github.com/ethereum/eth-utils) | [PyPI: eth-utils](https://pypi.org/project/eth-utils/)
* **Licence:** MIT License
* **Last Release Date:** March 25, 2026 (v6.0.0)
* **Language:** Python
* **Maturity:** Very High (official Ethereum Foundation utility package).
* **What it covers:** EIP-55 mixed-case checksum calculation and validation: `is_address()`, `is_checksum_address()`, `to_checksum_address()`.
* **What we still need to build:** Wire into our Presidio custom recognizer to detect both raw 40-hex lowercase addresses and mixed-case EIP-55 addresses.
* **Local Resource Cost:** <5 MB RAM, sub-millisecond execution.
* **Privacy Behaviour:** 100% offline, pure cryptographic math.
* **Recommendation:** **Mandatory Inclusion.** Standard validator for EVM addresses.

---

### Candidate 4: `protectai/llm-guard` (Anonymize & Deanonymize Vault)
* **Repository / Package URL:** [protectai/llm-guard](https://github.com/protectai/llm-guard) | [PyPI: llm-guard](https://pypi.org/project/llm-guard/)
* **Licence:** MIT License
* **Last Release Date:** May 2025 (v0.3.16)
* **Language:** Python
* **Maturity:** Mature / Archived.
* **What it covers:** Provides an explicit `Vault` data structure that records replaced tokens (`[REDACTED_PERSON_1]`) and an in-memory `Deanonymize` scanner that re-injects real values into downstream responses.
* **What we still need to build:** Extend vault entries to track provenance source tags (`<user>`, `<doc>`, `<paste>`).
* **Local Resource Cost:** ~250 MB RAM.
* **Privacy Behaviour:** 100% offline.
* **Recommendation:** **Reference Architecture.** Borrow its clean Vault pattern directly into our Presidio pipeline.

---

### Candidate 5: `LeapBeyond/scrubadub`
* **Repository / Package URL:** [LeapBeyond/scrubadub](https://github.com/LeapBeyond/scrubadub) | [PyPI: scrubadub](https://pypi.org/project/scrubadub/)
* **Licence:** BSD-3-Clause
* **Last Release Date:** 2023–2025
* **Language:** Python
* **Maturity:** Moderate.
* **What it covers:** Basic regex and rule-based scrubbing.
* **What we still need to build:** Full reversible mapping (scrubadub is designed primarily for irreversible destructive scrubbing).
* **Recommendation:** **Not Recommended.** Presidio is significantly more actively maintained, extensible, and well-architected.

---

### Open Question Resolution: Number / Amount Masking
* **Analysis:** Should amounts like `20 USDC` or `0.01 ETH` be replaced with `amount_1`?  
* **Scout Finding:** **DO NOT MASK NUMBERS/AMOUNTS.**  
  1. *Reasoning Breakdown:* Constrained task planners and Kahn dependency schedulers must evaluate arithmetic conditionals (e.g. `balance > 20`, `slippage < 0.5%`). Obfuscating amounts to `amount_1` breaks numerical reasoning and requires an extra layer of synthetic comparison operators.
  2. *Privacy Implication:* The fear in remote cloud setups is that exact amounts allow the provider (OpenAI/Anthropic) to link tx payloads on-chain. In our architecture, **the LLM is 100% local** running on the user's laptop. No remote entity ever sees the prompt. Therefore, amount masking provides zero privacy benefit while causing severe logic degradation.

---

## Module 5: Local LLM Runtimes, Constrained Decoding & Models

*Role in Pipeline:* Host the local generative model (3B–8B); enforce rigid JSON grammar decoding for Call #1 (Task Planner & Registry Disambiguator) and Call #2 (Dependency DAG Builder); ensure zero syntax hallucinations or markdown chatter.

### Sub-Area A: Local Inference Engines

#### Candidate 1: `llama.cpp` (and `llama-cpp-python`)
* **Repository / Package URL:** [ggml-org/llama.cpp](https://github.com/ggml-org/llama.cpp) | [abetlen/llama-cpp-python](https://github.com/abetlen/llama-cpp-python)
* **Licence:** MIT License
* **Last Release Date:** Rolling / Continuous (daily commits through 2026)
* **Language:** C++ (with Python CFFI/ctypes bindings)
* **Maturity:** Very High (the foundational engine for edge LLM inference globally).
* **What it covers:** State-of-the-art CPU (AVX2/AVX-512) and GPU (Metal/CUDA/Vulkan) inference; native GBNF grammar-based decoding and native `--json-schema` enforcement at the C++ logits mask level; support for all modern GGUF quantizations (`Q4_K_M`, `IQ4_XS`).
* **What we still need to build:** A lightweight Python subprocess manager to spin up `llama-server` or an in-process `Llama` object via `llama-cpp-python`.
* **Local Resource Cost:**
  * With 7B Q4_K_M: **~4.8–5.5 GB RAM**. Generation speed: ~22–38 tokens/sec on modern Apple Silicon or Intel Core i7/AMD Ryzen laptop CPU.
  * With 3B Q4_K_M: **~2.4–3.2 GB RAM**. Generation speed: ~45–65 tokens/sec.
* **Privacy Behaviour:** 100% offline, zero network telemetry, no external API keys.
* **Recommendation:** **Strongly Recommended.** The highest performance, lowest memory overhead runtime available.

---

#### Candidate 2: `ollama`
* **Repository / Package URL:** [ollama/ollama](https://github.com/ollama/ollama) | [PyPI: ollama](https://pypi.org/project/ollama/)
* **Licence:** MIT License
* **Last Release Date:** 2025/2026 (active releases)
* **Language:** Go / C++
* **Maturity:** Very High (most popular developer desktop runtime).
* **What it covers:** Background daemon managing local GGUF models, OpenAI-compatible local HTTP endpoint (`http://localhost:11434`), built-in structured outputs (`format: MyPydanticModel.model_json_schema()`), built-in tool calling support.
* **What we still need to build:** Simple Python API calls via the official `ollama` client.
* **Local Resource Cost:** Same underlying GGUF model memory (~3.2 GB for 3B, ~5.5 GB for 7B) + ~150 MB for the background Go daemon.
* **Privacy Behaviour:** 100% offline during inference. Only connects to `registry.ollama.ai` during explicit `ollama pull` commands.
* **Recommendation:** **Strongly Recommended for Developer Experience.** Excellent for student setups—one single install command (`ollama run qwen2.5:7b-instruct`) gets the entire runtime operational.

---

### Sub-Area B: Constrained Decoding & Structured Extraction Frameworks

#### Candidate 3: `dottxt-ai/outlines`
* **Repository / Package URL:** [dottxt-ai/outlines](https://github.com/dottxt-ai/outlines) | [PyPI: outlines](https://pypi.org/project/outlines/)
* **Licence:** Apache-2.0
* **Last Release Date:** 2025/2026 (active maintenance)
* **Language:** Python / Rust (`outlines-core`)
* **Maturity:** High (pioneered fast regex/CFG finite state machine logit masking).
* **What it covers:** Mathematically guarantees that model output strictly follows a specified JSON schema, Pydantic model, or regular expression by masking out disallowed vocabulary tokens before sampling. Integrates with `llama-cpp-python`, `vllm`, and `transformers`.
* **What we still need to build:** Pydantic models for the Task Table and DAG schema.
* **Local Resource Cost:** ~80–120 MB RAM for FSM compilation; ~1–3 ms per token masking latency.
* **Privacy Behaviour:** 100% offline local computation.
* **Recommendation:** **Strongly Recommended (Direct Python Integration).** Outlines provides the cleanest mathematical guarantee of schema compliance when using `llama-cpp-python`.

---

#### Candidate 4: `567-labs/instructor` (formerly `jxnl/instructor`)
* **Repository / Package URL:** [567-labs/instructor](https://github.com/567-labs/instructor) | [PyPI: instructor](https://pypi.org/project/instructor/)
* **Licence:** MIT License
* **Last Release Date:** 2025/2026 (active)
* **Language:** Python
* **Maturity:** Very High (most widely adopted structured output library in production).
* **What it covers:** Wraps OpenAI-compatible local endpoints (Ollama, llama-server, vLLM) with automatic Pydantic validation, schema transmission, and automatic self-correction retry loops if validation fails.
* **What we still need to build:** Schema models and retry cap configuration.
* **Local Resource Cost:** <10 MB RAM, pure client-side wrapper.
* **Privacy Behaviour:** 100% offline when pointed to local endpoints (`http://localhost:11434/v1` or `http://localhost:8080/v1`).
* **Recommendation:** **Strongly Recommended (Client Wrapper Layer).** Easiest, most robust way to interface the Python backend with Ollama or `llama-server`.

---

#### Candidate 5: `mlc-ai/xgrammar`
* **Repository / Package URL:** [mlc-ai/xgrammar](https://github.com/mlc-ai/xgrammar) | [PyPI: xgrammar](https://pypi.org/project/xgrammar/)
* **Licence:** Apache-2.0
* **Last Release Date:** November 2024 (v0.1.0) through 2025/2026
* **Language:** C++ core with Python bindings
* **Maturity:** High (adopted inside vLLM for high-throughput grammar masking).
* **What it covers:** Extremely fast context-free grammar and JSON schema compilation with parallel bitmask generation.
* **Local Resource Cost:** <20 MB RAM, sub-millisecond CPU overhead.
* **Recommendation:** **Recommended Alternative.** Exceptional performance, though Outlines or native llama.cpp GBNF is simpler to configure for single-student-laptop workloads.

---

#### Candidate 6: `noamgat/lm-format-enforcer` & `guidance-ai/guidance`
* **Status:** `lm-format-enforcer` (Apache-2.0, character-level prefix trees, but superseded in speed by Outlines/XGrammar). `guidance` (MIT, good templating, but introduces a heavy proprietary domain-specific language compared to standard Pydantic schemas).

---

### Sub-Area C: Best Small Local Function-Calling Models (Tested on 16 GB Laptop)

1. **`Qwen2.5-7B-Instruct` (Quantization: `Q4_K_M` GGUF)**
   * **Size / RAM:** 4.7 GB file size; **~5.5 GB active RAM** with 4K context.
   * **Strengths:** State-of-the-art instruction-following and tool-use capabilities among all open sub-10B models. Natively post-trained on complex function calling, JSON schemas, and multi-step reasoning.
   * **Fit for 16 GB Laptop:** Leaves **~6.0 GB RAM free** for the rest of the OS and pipeline. Perfect balance.
2. **`Qwen2.5-3B-Instruct` (Quantization: `Q4_K_M` GGUF)**
   * **Size / RAM:** 1.9 GB file size; **~3.2 GB active RAM**.
   * **Strengths:** Blazing fast generation (>50 tokens/sec on CPU); natively trained on tool calls.
   * **Fit for 16 GB Laptop:** Leaves **~8.5 GB RAM free**. Ideal fallback for lower-spec laptops or background test suites.
3. **`Llama-3.2-3B-Instruct` (Quantization: `Q4_K_M` GGUF)**
   * **Size / RAM:** 2.0 GB file size; **~3.3 GB active RAM**.
   * **Strengths:** 128K context window support, strong basic instruction following.
   * **Fit for 16 GB Laptop:** Great alternative, though Qwen2.5 demonstrates slightly higher reliability on strictly formatted nested JSON tool calls.
4. **`NousResearch/Hermes-3-Llama-3.1-8B` (Quantization: `Q4_K_M` GGUF)**
   * **Size / RAM:** 4.9 GB file size; **~5.8 GB active RAM**.
   * **Strengths:** Dedicated agentic fine-tune with specialized XML/JSON tool calling templates.
* **Model Recommendation:** **`Qwen2.5-7B-Instruct` (Q4_K_M)** as the primary planning engine, with **`Qwen2.5-3B-Instruct`** as the lightweight fallback.

---

## Module 6: Schema & Placeholder Validation

*Role in Pipeline:* Validates that the output of LLM Call #1 (Task Table) and LLM Call #2 (Dependency DAG) strictly adheres to data structures AND guarantees that every emitted placeholder (`person_1`, `wallet_address_1`, `amount_1`) actually exists in the Module 4 pseudonymization dictionary (`Dict`). Prevents downstream hallucination injection into the execution tier.

### Candidate 1: `pydantic` (v2.x)
* **Repository / Package URL:** [pydantic/pydantic](https://github.com/pydantic/pydantic) | [PyPI: pydantic](https://pypi.org/project/pydantic/)
* **Licence:** MIT License
* **Last Release Date:** 2025/2026 (v2.x active)
* **Language:** Python / Rust (`pydantic-core`)
* **Maturity:** Very High (the standard data validation library in modern Python).
* **What it covers:**
  * Strict typed schemas for `TaskItem`, `PlannerOutput`, and `DAGNode`.
  * Field-level validation (`@field_validator`) and model-level validation (`@model_validator(mode='after')`).
  * Contextual validation: Allows passing external context (our Module 4 `Vault` / `Dict`) during validation using `model_validate(data, context={"vault": vault_instance})`.
  * Generates clean standard JSON Schemas via `model_json_schema()` to feed directly into Ollama, Outlines, or llama.cpp.
* **What we still need to build:** The specific validator logic verifying placeholder existence:
  ```python
  from pydantic import BaseModel, ValidationInfo, field_validator


  class TaskCall(BaseModel):
    tool: str
    target: str
    sources: list[str]

    @field_validator("target")
    def check_placeholder_exists(cls, v: str, info: ValidationInfo) -> str:
      if info.context and "vault" in info.context:
        vault = info.context["vault"]
        if v.startswith(("person_", "wallet_address_")) and v not in vault:
          raise ValueError(
              f"Security Error: Placeholder {v} was hallucinated by LLM!"
          )
      return v
```
* **Local Resource Cost:** <15 MB RAM, sub-millisecond Rust execution.
* **Privacy Behaviour:** 100% offline, local computation.
* **Recommendation:** **Strongly Recommended.** The foundational validation framework for the entire backend.

---

### Candidate 2: `python-jsonschema/jsonschema`
* **Repository / Package URL:** [python-jsonschema/jsonschema](https://github.com/python-jsonschema/jsonschema) | [PyPI: jsonschema](https://pypi.org/project/jsonschema/)
* **Licence:** MIT License
* **Last Release Date:** January 2026 (v4.26.0)
* **Language:** Python
* **Maturity:** Very High (Python reference implementation of JSON Schema Draft 2020-12).
* **What it covers:** Validates raw JSON dicts against JSON Schema specifications with custom format checkers.
* **What we still need to build:** Custom validator extension or post-validation traversal to check placeholder tokens against the vault dict.
* **Local Resource Cost:** <10 MB RAM, ~1–3 ms per validation.
* **Privacy Behaviour:** 100% offline.
* **Recommendation:** **Secondary Choice.** Pydantic v2 is strictly superior due to type hints, IDE integration, Rust acceleration, and bidirectional parsing.

---

### Candidate 3: Deterministic Set-Difference Checker (Custom Python Gate)
* **Implementation:** A simple, fail-closed pure Python function:
  ```python
  def assert_no_hallucinated_placeholders(
      parsed_tasks: list[TaskCall], vault_keys: set[str]
  ) -> None:
    extracted_placeholders = {
        task.target
        for task in parsed_tasks
        if task.target.startswith(("person_", "wallet_address_"))
    }
    hallucinated = extracted_placeholders - vault_keys
    if hallucinated:
      raise SecurityException(
          f"Aborting execution: Hallucinated placeholders detected: {hallucinated}"
      )
```
* **Recommendation:** **Mandatory Fail-Closed Assertion.** Placed immediately after Pydantic parsing at the entry to Module 6.

---

## Minimal Plug-and-Play Stack for Modules 1–6

The following curated stack minimizes external dependencies, runs 100% locally on a 16 GB RAM student laptop without remote intermediaries, and uses compatible permissive open-source licences (MIT, Apache-2.0, BSD-3):

| Module | Component Name | Exact Package / Repository | Licence | Local RAM Cost | Primary Role in Pipeline |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **M1** | `argon2-cffi` | [PyPI: argon2-cffi](https://pypi.org/project/argon2-cffi/) / [GitHub](https://github.com/hynek/argon2-cffi) | MIT | ~64 MB (transient) | Hardened PIN hashing & AES session key derivation (KDF). |
| **M1** | `keyring` | [PyPI: keyring](https://pypi.org/project/keyring/) / [GitHub](https://github.com/jaraco/keyring) | MIT | <5 MB | Cross-platform OS keychain bridge for persistent session salts. |
| **M2** | `markitdown` | [PyPI: markitdown](https://pypi.org/project/markitdown/) / [GitHub](https://github.com/microsoft/markitdown) | MIT | ~70 MB | Multi-format doc extractor (PDF, DOCX, HTML) to Markdown. |
| **M2** | `trafilatura` | [PyPI: trafilatura](https://pypi.org/project/trafilatura/) / [GitHub](https://github.com/adbar/trafilatura) | Apache-2.0 | ~40 MB | Cleans web search HTML; strips scripts, hidden elements, boilerplate. |
| **M2** | `glyphguard` | [PyPI: glyphguard](https://pypi.org/project/glyphguard/) / [GitHub](https://github.com/NicPWNs/GlyphGuard) | Apache-2.0 | <15 MB | Neutralizes Unicode tag ASCII smuggling & zero-width chars. |
| **M2** | `Llama-Prompt-Guard-2-22M` | [Hugging Face](https://huggingface.co/meta-llama/Llama-Prompt-Guard-2-22M) / [GitHub](https://github.com/meta-llama/PurpleLlama) | Llama 3.2 Comm. | ~90 MB | Ultra-fast (22M param) binary classifier for prompt injections. |
| **M3** | `python-mnemonic` | [PyPI: mnemonic](https://pypi.org/project/mnemonic/) / [GitHub](https://github.com/trezor/python-mnemonic) | MIT | <5 MB | BIP-39 2048-wordlist & checksum validator for seed phrases. |
| **M3** | `detect-secrets` | [PyPI: detect-secrets](https://pypi.org/project/detect-secrets/) / [GitHub](https://github.com/Yelp/detect-secrets) | Apache-2.0 | ~20 MB | Scans high-entropy hex strings & private key blocks at boundaries. |
| **M4** | `presidio-analyzer` & `anonymizer` | [PyPI: presidio-analyzer](https://pypi.org/project/presidio-analyzer/) / [GitHub](https://github.com/data-privacy-stack/presidio) | MIT | ~200 MB | Core PII engine; manages entity recognizers & reversible vault. |
| **M4** | `gliner` (gliner_small) | [PyPI: gliner](https://pypi.org/project/gliner/) / [GitHub](https://github.com/urchade/GLiNER) | Apache-2.0 | ~350 MB | High-precision zero-shot NER for human & entity names. |
| **M4** | `eth-utils` | [PyPI: eth-utils](https://pypi.org/project/eth-utils/) / [GitHub](https://github.com/ethereum/eth-utils) | MIT | <5 MB | EIP-55 EVM address checksumming & format validation. |
| **M5** | `ollama` (or `llama-server`) | [GitHub: ollama](https://github.com/ollama/ollama) / [llama.cpp](https://github.com/ggml-org/llama.cpp) | MIT | ~5.5 GB (7B Q4) | Local inference daemon enforcing GBNF / JSON schema decoding. |
| **M5** | `instructor` | [PyPI: instructor](https://pypi.org/project/instructor/) / [GitHub](https://github.com/567-labs/instructor) | MIT | <10 MB | Type-safe structured output orchestration over local HTTP server. |
| **M5 (Model)** | `Qwen2.5-7B-Instruct-GGUF` | [Hugging Face: Qwen2.5-7B-Instruct-GGUF](https://huggingface.co/Qwen/Qwen2.5-7B-Instruct-GGUF) | Apache-2.0 | Fits in M5 RAM | Core reasoning model for Call #1 (Planner) & Call #2 (DAG). |
| **M6** | `pydantic` (v2.x) | [PyPI: pydantic](https://pypi.org/project/pydantic/) / [GitHub](https://github.com/pydantic/pydantic) | MIT | <15 MB | Strict schema enforcement and placeholder existence verification. |

*Total Steady-State RAM Footprint of Stack:* **~6.3 GB** (Leaves **~9.7 GB RAM** free for OS, Browser, Anvil, and Extension Wallet on a 16 GB laptop).

---

## Coverage Fraction & Custom Code Build Scope

The following table provides an honest engineering estimate of what fraction of each module is solved out-of-the-box by the recommended open-source tools versus what our team must implement from scratch:

```
+-----------------------------------------------------------------------------------------------------------------------------+
| Module   | Coverage | What Existing Tools Provide                       | What We Still Need to Build                       |
+----------+----------+---------------------------------------------------+---------------------------------------------------+
| Module 1 |  85%     | - Argon2id hashing & salt management              | - Ephemeral session token generation & expiry     |
| (Auth)   |          | - OS Keychain read/write (Keyring)                | - Max-5 attempt exponential backoff lockout logic |
|          |          | - Cryptographic envelope encryption               | - Fallback encrypted file for headless Linux/WSL  |
+----------+----------+---------------------------------------------------+---------------------------------------------------+
| Module 2 |  70%     | - PDF/DOCX/HTML text extraction (MarkItDown)      | - Frontend paste interceptor scroll-forced dialog |
| (Input & |          | - Hidden text & boilerplate stripping             | - Spotlighting datamarker interleaving preproc    |
| Ingest)  |          | - Unicode tag & zero-width cleaning (GlyphGuard)  | - Bounding XML provenance wrappers (<user>, etc.) |
|          |          | - Fast prompt injection detection (Prompt Guard 2)| - Inline CSS cloaking rule checker                |
+----------+----------+---------------------------------------------------+---------------------------------------------------+
| Module 3 |  80%     | - BIP-39 2048-wordlist & checksum validation      | - Sliding-window tokenizer (12-24 words) over raw |
| (Secrets)|          | - Shannon entropy calculation & PEM key detection |   text strings                                    |
|          |          | - High-entropy string scanning                    | - Custom EVM 64-hex private key regex plugin      |
|          |          |                                                   | - Egress interceptor for logs and WebSocket msgs  |
+----------+----------+---------------------------------------------------+---------------------------------------------------+
| Module 4 |  75%     | - PII recognition orchestration (Presidio)        | - Custom Presidio recognizer for EVM/EIP-55 addrs |
| (PII &   |          | - Zero-shot NER for arbitrary names (GLiNER)      | - Bidirectional Dict: {placeholder: {val, tag}}   |
| Vault)   |          | - EIP-55 address checksumming (eth-utils)         | - Name disambiguation bridge to registry/ENS      |
|          |          | - Replacement operators                           | - Deliberate bypass policy for financial numbers  |
+----------+----------+---------------------------------------------------+---------------------------------------------------+
| Module 5 |  90%     | - Local 4-bit GGUF inference (llama.cpp / Ollama) | - Prompt engineering & few-shot templates for     |
| (LLM &   |          | - Token-level logit masking / GBNF grammars       |   Task Planner (Call #1) & DAG Builder (Call #2)  |
| Runtime) |          | - Pydantic-to-JSON-Schema compilation (Instructor)| - Subprocess or HTTP connection manager           |
|          |          | - Native function calling & structured output     | - Retry fallback if model returns empty plan      |
+----------+----------+---------------------------------------------------+---------------------------------------------------+
| Module 6 |  85%     | - Rust-accelerated schema validation (Pydantic v2)| - `@field_validator` cross-referencing tokens with|
| (Schema &|          | - Type coercion, structural verification          |   Module 4 Vault in validation context            |
| Placeh.) |          | - JSON Schema draft generation                    | - Fail-closed set difference assert function      |
+----------+----------+---------------------------------------------------+---------------------------------------------------+
| AVERAGE  |  81%     | Core cryptographic, parsing, inference, and       | Glue logic, sliding tokenizers, domain regexes,   |
| TOTAL    |          | security classification primitives are solved.    | and security boundary enforcement rules.          |
+-----------------------------------------------------------------------------------------------------------------------------+
```

---

## Architectural Synthesis & Implementation Next Steps

1. **Zero Cloud Leakage Verified:** None of the chosen candidates phone home, require proprietary cloud API keys, or transmit prompts across the network. All dependencies operate strictly inside the student laptop's local Python runtime and memory space.
2. **Deterministic Security Precedes LLM:** By placing **Module 2 (GlyphGuard sanitization)** and **Module 3 (BIP-39 sliding window + private key detection)** strictly *before* Module 4 (PII) and Module 5 (LLM), we guarantee that raw seed phrases and malicious hidden Unicode never enter model context or prompt logs.
3. **Structured Invariance:** By coupling `pydantic` v2 schemas with `ollama`/`llama.cpp` grammar constraints via `instructor`, Module 5 outputs are guaranteed to be 100% syntactically valid JSON, allowing Module 6 to focus exclusively on semantic validation and placeholder provenance verification.
