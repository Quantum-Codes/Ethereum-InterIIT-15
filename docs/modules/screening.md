Reflects the code as of FIX14 (15 Nov 2026)

# Module Documentation: `screening` (`src/access_layer/screening`)

## 1. Purpose
`access_layer.screening` integrates deterministic and classifier-assisted screening primitives across requests, attached documents, fetched web pages, logs, and planner YAML outputs without allowing other packages to import the underlying screening modules directly.

## 2. Files
- `src/access_layer/screening/__init__.py`: Thin adapters and data types (`SecretScreenResult`, `InjectionScreenResult`, `PlaceholderCheckResult`, `install_log_redaction_filter`, `screen_secrets`, `configure_vocab`, `make_injection_classifier`, `screen_injection`, `screen_untrusted_text`, `validate_dag_placeholders`).
- `src/access_layer/screening/secret_scanner.py`: Secret/seed detector, log redaction formatter, and egress scanner, backed by the required `src/access_layer/screening/bip39_english.txt`. Raises `RuntimeError` during wordlist load if `bip39_english.txt` is missing or invalid (`!= 2048` unique words), and deduplicates `WEB3_COMMAND_BIP39_WORDS` (`"always"` lowercase only).
- `src/access_layer/screening/bip39_english.txt`: 2048-word English BIP-39 wordlist used by `secret_scanner.py`.
- `src/access_layer/screening/prompt_injection.py`: Unicode hygiene (`sanitize_unicode`, hard-blocking tag smuggling, bidi overrides, zero-width/control clusters, and mixed-script homoglyphs when `block_on_smuggling=True`), segment tag stripping, embedded payload decoding (`_looks_like_readable_text` supporting non-English encoded text), redesigned language/vocab gating (`FINANCE_AND_INVOICE_TERMS`, extended `WEB3_TERMS`, `SHORT_LANG_CHARS = 25`, `MIN_LANG_CHARS = 50`, `MIN_LANG_WORDS = 6`, additive `set_vocab`), and windowed DeBERTa classifier wrapper (`InjectionClassifier`, `scan_segment`).
- `src/access_layer/screening/placeholder_validator.py`: Deterministic planner YAML placeholder validator (`validate_placeholders`) with aligned project `DEFAULT_PREFIXES` (`crypto_address`, `ens`, `amount`, `number`, `currency`, `url`, `name`, `email`, `phone`, `doc`, `option`, `output`) and `ALLOWED_SOURCE_TAGS` (including `"web"`).

## 3. Public Interface
- `install_log_redaction_filter(logger: Optional[logging.Logger] = None) -> None`: Installs `RedactingFormatter` on the target logger (or root and `access_layer` loggers when `None`).
- `screen_secrets(text: str, *, source: str) -> SecretScreenResult`:
  - For `source` in `{"user", "paste", "pasted_content"}`: raises `ModuleError("screening", "secret_in_request", ...)` containing only finding kinds and character offsets (never secret or input text).
  - For `source` in `{"doc", "document", "web", "websearch_untrusted"}`: masks secrets with `[REDACTED:{kind}]` and sets `redacted=True`.
- `configure_vocab(extra_words: Iterable[str] = ()) -> None`: Collects token symbols from `default_token_list()`, spender names from `DEFAULT_SPENDERS`, and caller-supplied words (e.g., address book keys), passing them to `prompt_injection.set_vocab`, which extends the cached base English + domain word list.
- `make_injection_classifier(model_dir: Optional[str] = None) -> tuple[Any, bool]`: Returns `(InjectionClassifier(model_dir, local_files_only=True), True)` when a non-empty local path is provided, otherwise a zero-score stub `(_NoopInjectionClassifier(), False)` (never downloads models over the network).
- `screen_injection(text: str, *, source: str, classifier=None, block_on_smuggling=True, require_english=None) -> InjectionScreenResult`:
  - Runs `prompt_injection.scan_segment`. Defaults `require_english` to `True` for all sources (`"user"`, `"paste"`, `"pasted_content"`, `"doc"`, `"document"`, `"web"`, `"websearch_untrusted"`).
  - Refuses non-English instructions, encoded payloads, Unicode smuggling/homoglyphs, classifier detections, or low English vocab ratios when corroborated by another signal (`low_english_ratio`), raising `ModuleError("screening", "injection_blocked", ...)` with reason/counts/offsets only. Never refuses purely on unknown English brand/jargon words alone (`low_english_vocab_only` flag only).
  - Soft-sanitized findings set `suspicious_removed=True`.
- `screen_untrusted_text(raw_text, *, source, classifier=None, block_on_smuggling=True, warn_cb=None, extra_vocab=()) -> tuple[str, tuple[str, ...]]`: Shared helper enforcing visibility warning checks -> `screen_secrets` -> `screen_injection`, emitting non-blocking warning codes (`hidden_text_ignored`, `unclear_text_ignored`, `secret_removed`, `suspicious_text_removed`). Used with `block_on_smuggling=True` across `tagger`, `websearch`, and `doc_search`.
- `validate_dag_placeholders(yaml_doc, valid_keys, *, allow_dag_outputs=True) -> PlaceholderCheckResult`: Calls `placeholder_validator.validate_placeholders` directly using the module's aligned `DEFAULT_PREFIXES` and `ALLOWED_SOURCE_TAGS`.

## 4. Dependencies & Depended-On-By
- **Depends on**: `access_layer.core`, `access_layer.tools.base` (`DEFAULT_SPENDERS`), `langdetect`, `wordfreq`, `pyyaml`, and optional local `transformers`/`torch` only when `injection_classifier` is configured.
- **Depended on by**: `access_layer.front.tagger`, `access_layer.front.planner`, `access_layer.tools.doc_search`, `access_layer.tools.websearch`, and `access_layer.app`.

## 5. Reference Prototypes Assessed in FIX14 (Not Wired As Dependencies)
- `reference_experiments/Code Experiments/Modules/module_contracts_v2.py`: Rejected in favor of existing `access_layer.core` / `access_layer.dag` / `access_layer.policy` contracts (see [`docs/surfaced/FIX14.md`](../surfaced/FIX14.md)).
- `reference_experiments/Code Experiments/PrescidioTrial.py`: Rejected Presidio/spaCy dependency; lightweight `<email_i>` and `<phone_i>` regex masking added directly in `front/tagger.py`.
- `reference_experiments/Code Experiments/LLMGuardTrial.py`: Rejected `llm-guard` dependency; superseded by `prompt_injection.sanitize_unicode`.
