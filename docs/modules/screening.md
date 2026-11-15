Reflects the code as of FIX11 (15 Nov 2026)

# Module Documentation: `screening` (`src/access_layer/screening`)

## 1. Purpose
`access_layer.screening` integrates the team's deterministic and classifier-assisted screening primitives across requests, attached documents, fetched web pages, logs, and planner YAML outputs without allowing callers to import the vendored team files directly.

## 2. Files
- `src/access_layer/screening/__init__.py`: Thin adapters and data types (`SecretScreenResult`, `InjectionScreenResult`, `PlaceholderCheckResult`, `install_log_redaction_filter`, `screen_secrets`, `configure_vocab`, `make_injection_classifier`, `screen_injection`, `screen_untrusted_text`, `validate_dag_placeholders`).
- `src/access_layer/screening/secret_scanner.py`: Secret/seed detector, log redaction formatter, and egress scanner (copied verbatim from `reference_experiments/Code Experiments/secret_scanner.py` with provenance header, backed by `src/access_layer/screening/bip39_english.txt`).
- `src/access_layer/screening/bip39_english.txt`: 2048-word English BIP-39 wordlist used by `secret_scanner.py`.
- `src/access_layer/screening/prompt_injection.py`: Unicode hygiene, segment tag stripping, embedded payload decoding, language/vocab gating, and windowed DeBERTa classifier wrapper (`InjectionClassifier`, `scan_segment`, `set_vocab`).
- `src/access_layer/screening/placeholder_validator.py`: Deterministic planner YAML placeholder validator (`validate_placeholders`).

## 3. Public Interface
- `install_log_redaction_filter(logger: Optional[logging.Logger] = None) -> None`: Installs `RedactingFormatter` on the target logger (or root and `access_layer` loggers when `None`).
- `screen_secrets(text: str, *, source: str) -> SecretScreenResult`:
  - For `source` in `{"user", "paste", "pasted_content"}`: raises `ModuleError("screening", "secret_in_request", ...)` containing only finding kinds and character offsets (never secret or input text).
  - For `source` in `{"doc", "document", "web", "websearch_untrusted"}`: masks secrets with `[REDACTED:{kind}]` and sets `redacted=True`.
- `configure_vocab(extra_words: Iterable[str] = ()) -> None`: Extends `prompt_injection`'s English word list (`wordfreq` top 20,000 + `WEB3_TERMS`) with token symbols from `default_token_list()`, spender names from `DEFAULT_SPENDERS`, and caller-supplied words (e.g., address book keys), without overwriting the base English word list.
- `make_injection_classifier(model_dir: Optional[str] = None) -> tuple[Any, bool]`: Returns `(InjectionClassifier(model_dir, local_files_only=True), True)` when a non-empty local path is provided, otherwise a zero-score stub `(_NoopInjectionClassifier(), False)` (never downloads models over the network).
- `screen_injection(text: str, *, source: str, classifier=None, block_on_smuggling=True, require_english=None) -> InjectionScreenResult`:
  - Runs `prompt_injection.scan_segment`. Defaults `require_english` to `False` for `"user"` / `"paste"` and `True` for `"doc"` / `"web"` (see [`docs/surfaced/FIX11.md`](../surfaced/FIX11.md)).
  - Hard blocks raise `ModuleError("screening", "injection_blocked", ...)` with reason/counts/offsets only.
  - Soft-sanitized findings set `suspicious_removed=True`.
- `screen_untrusted_text(raw_text, *, source, classifier=None, block_on_smuggling=True, warn_cb=None, extra_vocab=()) -> tuple[str, tuple[str, ...]]`: Shared helper enforcing visibility warning checks -> `screen_secrets` -> `screen_injection`, emitting non-blocking warning codes (`hidden_text_ignored`, `unclear_text_ignored`, `secret_removed`, `suspicious_text_removed`).
- `validate_dag_placeholders(yaml_doc, valid_keys, *, allow_dag_outputs=True) -> PlaceholderCheckResult`: Runs `validate_placeholders` with `PROJECT_PLACEHOLDER_PREFIXES = ("crypto_address", "ens", "amount", "number", "currency", "url", "name", "doc", "option", "output")`.

## 4. Dependencies & Depended-On-By
- **Depends on**: `access_layer.core`, `access_layer.tools.base` (`DEFAULT_SPENDERS`), `langdetect`, `wordfreq`, `pyyaml`, and optional local `transformers`/`torch` only when `injection_classifier` is configured.
- **Depended on by**: `access_layer.front.tagger`, `access_layer.front.planner`, `access_layer.tools.doc_search`, `access_layer.tools.websearch`, and `access_layer.app`.

## 5. Non-Wired Prototypes Kept in Reference Only
- `reference_experiments/Code Experiments/Modules/module_contracts_v2.py`: Not imported by screening modules.
- `reference_experiments/Code Experiments/PrescidioTrial.py`, `LLMGuardTrial.py`: Not wired.
