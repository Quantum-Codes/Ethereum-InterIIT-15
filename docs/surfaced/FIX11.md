# Surfaced Items — FIX11 (Team Experiments Integration)

## 1. Import-Time & Environment Fixes Applied to Copied Team Files

1. **Missing BIP-39 wordlist in `secret_scanner.py`:**
   - `reference_experiments/Code Experiments/secret_scanner.py` executes `WORDLISTS = _load_wordlists()` at import time and raises `RuntimeError` unless `wordlists/{lang}.txt` or `bip39_english.txt` exists alongside the module; neither exists in the repository.
   - **Minimal fix applied:** Added `mnemonic` to `requirements.txt` and added a 6-line fallback in `_load_wordlists()` inside `src/access_layer/screening/secret_scanner.py` to read `Path(mnemonic.__file__).with_name("wordlist") / f"{lang}.txt"` when the local files are absent. Local `wordlists/` or `bip39_english.txt` files still take priority if supplied. All other code in `secret_scanner.py` was copied verbatim.
   - **Runtime assumption:** `mnemonic` (alongside `langdetect` and `wordfreq`) must be installed in the environment (`pip install -r requirements.txt`). If `mnemonic` is absent, importing `access_layer.screening` will fail closed at import time with `RuntimeError`.

2. **No import-time edits needed for `prompt_injection.py` or `placeholder_validator.py`:**
   - Both files were copied verbatim with only the `# Source: ... (15 Nov 2026)` provenance header.

## 2. Suspected Bugs & Quirks Discovered in Team Modules

1. **`prompt_injection.set_vocab()` overwrites `_VOCAB` instead of extending the base English wordlist:**
   - In `prompt_injection.py`, calling `set_vocab(extra_words)` directly replaces `_VOCAB` with `frozenset(extra_words) | frozenset(WEB3_TERMS)`, bypassing `get_vocab()`'s lazy load of `wordfreq.top_n_list("en", 20_000)`. Calling `set_vocab(symbols_and_names)` directly would reject ordinary English documents (`low_english_ratio`).
   - **Mitigation in adapter (`screening/__init__.py`):** `configure_vocab()` loads `prompt_injection.get_vocab()` first (capturing the 20k English word list), merges it with `default_token_list()` symbols, `DEFAULT_SPENDERS` names/subwords, and address-book words, and then passes the merged set to `set_vocab(...)`. If `wordfreq` is missing at runtime, `configure_vocab()` returns quietly so `require_english=False` (`user`/`paste`) still works while `require_english=True` (`doc`/`web`) fails closed in `prompt_injection` with `language_detector_unavailable`.

2. **`prompt_injection.scan_segment()` language/vocabulary gate on short or placeholder-heavy requests:**
   - Repeated/short/token-heavy user inputs (including valid existing suite inputs such as `"a" * 4000` in `test_tagger_angle_bracket_and_limits`) fail `langdetect` / English-ratio checks when `require_english=True`.
   - **Policy decision:** `screen_injection()` defaults to `require_english=False` for `source` in `{"user", "paste", "pasted_content"}` and `require_english=True` for `source` in `{"doc", "document", "web", "websearch_untrusted"}`. All other `scan_segment` stages (Unicode normalization, smuggling checks, tag stripping, embedded encoding decoding, and the classifier) remain active on every segment.

3. **`prompt_injection.sanitize_unicode()` hard-blocks `\u202e` vs direct `doc_search` FIX3A tests:**
   - `tests/pytest/test_doc_search.py::test_fix3a_doc_search_strips_cf_cc_and_supports_grouped_amounts` passes `\u202e` (Bidi override) directly into `doc_search` via `ToolContext.attachments` and asserts `\u202e` is stripped while extraction succeeds.
   - **Policy decision:** `tag_request` (the app ingestion boundary for `user`, `paste`, and `Attachment`) and `websearch` (the ingestion boundary for web pages) run `screen_injection(..., block_on_smuggling=True)`, hard-blocking Unicode smuggling (`injection_blocked`). Direct calls to `doc_search` pass `block_on_smuggling=False` so smuggling/invisible/Bidi characters are deterministically stripped (`suspicious_text_removed`) while preserving `doc_search` unit-test compatibility. (Note: HTML inputs fetched via `webfetch.fetch` first go through `hidden_text_filter.filter_html`, which removes invisible Unicode before `screen_injection` runs.)

4. **`prompt_injection.InjectionClassifier` behavior when `torch` / `transformers` are absent:**
   - Per FIX11, `torch` and `transformers` are NOT added to `requirements.txt`, and `injection_classifier` defaults to unset (`None`), using a zero-score stub and emitting `"injection_classifier_off"` once per run. When configured with a local directory path, `InjectionClassifier(model_path=..., local_files_only=True)` is constructed; if `transformers`/`torch` are missing or the local model fails to load, `scan_segment` catches the exception inside `score_spans`/`score` and fails closed with `reason="classifier_error"` (`ModuleError("screening", "injection_blocked", ...)`).

5. **`placeholder_validator.py` strictness with non-placeholder `<...>` strings and dict normalization:**
   - Any `<foo>` token in YAML strings outside `dag_output` (`<OUTPUT_N>`), the 6 hardcoded source tags (`user`, `paste`, `pasted_content`, `doc`, `document`, `websearch_untrusted`), or `valid_keys` is flagged. This assumes planner `thought` prose and `doc_search`/`websearch` descriptions do not use arbitrary angle brackets `<...>`, matching FIX2/FIX6 rules.
   - Because `front/planner.py` tests (e.g., `bad_att_dag` in `tests/pytest/test_front.py`) expect two consecutive DAG validation failures to raise `ModuleError("front.planner", "plan_failed", ...)` while including the underlying turn error details (and escalating to `cloud_llm` on `plan_failed`), `front/planner.py` raises `_TurnError("placeholder_malformed: ...")` when `validate_dag_placeholders` fails. This counts as a failed planner turn in `_call_with_retry`, triggers retry and optional cloud escalation, and surfaces `"placeholder_malformed"` in `details["errors"]` and the final error message.

6. **`secret_scanner.py` minor observations:**
   - `WEB3_COMMAND_BIP39_WORDS` contains `"Always"` (capitalized) alongside `"always"` (all words are lowercased before lookup in `_is_likely_english_prose`, so harmless).
   - `install_log_redaction(logger)` only wraps handlers currently attached to `logger`; `screening.install_log_redaction_filter()` installs on both the root logger and `logging.getLogger("access_layer")` at app startup and `AppSession.__init__`.
   - `secret_scanner` is imported for side effects (`_load_wordlists()`) and does not accept lazy reload without re-importing.

## 3. Untested Runtime Behavior (No Shell Available)

- Shell execution (`run_command`) was disallowed during FIX11, so neither existing tests (including the fixed `test_fix12_document_naming_explanation_and_prompt`) nor the new `tests/pytest/test_screening.py` and updated `tests/pytest/test_front.py` / `tests/pytest/test_app.py` / `tests/pytest/test_websearch.py` tests could be executed directly.
- Specifically unverified by execution:
  - Installation behavior of `mnemonic`, `langdetect`, `wordfreq` from `requirements.txt` in the project `.venv`.
  - Actual `langdetect` / `wordfreq` classifications across every benign document/web string in the existing test suite (e.g., short mixed-symbol snippets in `tests/pytest/test_doc_search.py`, `tests/pytest/test_front.py`, and `SAVED_DDG_HTML` in `tests/pytest/test_websearch.py`).
  - Live local DeBERTa inference (`InjectionClassifier(..., local_files_only=True)` with `transformers`/`torch`), which requires a local model directory and runtime dependencies not installed in base `requirements.txt`.

## 4. Follow-up Run 1 Fixes

1. **`TokenList.all()` missing (`87` failures in `FIX11_failures_1.txt`):**
   - `screening.configure_vocab()`, `tools/doc_search.py`, and `tools/websearch.py` all called `.all()` on `TokenList`, which did not exist on `TokenList` in `src/access_layer/core/tokens.py`.
   - Added `TokenList.all(self) -> list[Token]` returning `list(self._by_key.values())`.
2. **`tests/pytest/test_screening.py::test_html_visible_text_and_ui_strings` fixture mismatch:**
   - `<link rel="stylesheet">` only sets `FilteredPage.external_stylesheets = True` in `hidden_text_filter.py` and creates no `HiddenFinding` with `severity="unresolved"`. Added `<svg><text>UNRESOLVED_SVG_TEXT</text></svg>` (an actual unresolved finding in `hidden_text_filter.py`) and verified `"UNRESOLVED_SVG_TEXT" not in res.text` and `default_token_list().all()`.
3. **Existing tests updated to match FIX11 spec and verbatim team module behavior:**
   - Updated warning assertions in `tests/pytest/test_app.py` to expect `"injection_classifier_off"` when `injection_classifier` is unset, and updated whitespace-stripping expectations in `tests/pytest/test_app.py` and `tests/pytest/test_front.py` (including `</user>` tag stripping in attachments) to match `prompt_injection.sanitize_unicode()` / `strip_segment_tags()`.
   - Replaced synthetic non-word test fixtures (`"x" * 2500` in `tests/pytest/test_websearch.py`, all-caps `"CONFIDENTIAL_DOC_BODY 100 USDC"` in `tests/pytest/test_doc_search.py`, and repeated `"Page {i} PAY_ALICE_MARKER_{i}"` in `tests/pytest/test_app.py`) with clean English fixtures so `prompt_injection.check_language()` (`langdetect`) and `check_english_vocab()` do not reject benign test data.

## 5. Follow-up Run 2 Fixes (`FIX11_failures_2.txt`, 7 failures)

1. **`prompt_injection.py` `wordfreq` top-20k & `langdetect` false positives on short doc/web snippets:**
   - Observed from `FIX11_failures_2.txt`: `wordfreq.top_n_list("en", 20_000)` excludes common business/invoice nouns such as `"invoice"` and `"payee"` (while including numeric tokens `'0'`, `'1'`, `'1a'`, ...), and `langdetect` (`MIN_LANG_CHARS = 25`) misclassifies 25–40 char English snippets (`"Invoice Payee Total due USDC"`, `"ignore Approved payout target for swap"`, `"Send USDCx or xUSDC today"`, `"ACME SUPPLIES INVOICE Total due ETH"`) as `non_english` or `low_english_ratio`.
   - Risk if left as is in `prompt_injection.py`: real short invoices or terse web summaries may be blocked as `non_english` / `low_english_ratio` unless `MIN_LANG_CHARS` or the base wordlist size is tuned in the team module. (Per FIX11 rules, `prompt_injection.py` was left verbatim.)
   - Updated the 4 short synthetic test fixtures in `tests/pytest/test_app.py`, `tests/pytest/test_doc_search.py`, and `tests/pytest/test_integration.py` to full English sentences preserving every original assertion, and updated `tests/pytest/test_screening.py::test_configure_vocab_preserves_english_words` to assert `"payment"` / `"account"` instead of `"invoice"`.

2. **`tag_request()` boundary whitespace around `<paste>` blocks (`tests/pytest/test_front.py`):**
   - `prompt_injection.sanitize_unicode()` calls `.strip()` on each screened segment, removing the space before/after `<paste>...</paste>` (e.g. `"pay this <paste>..."` became `"pay this<paste>..."`).
   - Updated `src/access_layer/front/tagger.py` to preserve safe ASCII boundary whitespace (`[ \t\r\n]*`, collapsing >=3 newlines when `suspicious_removed` is set) around each screened segment.

3. **`tests/pytest/test_screening.py::test_spy_wiring_proves_all_four_adapters_called` expectation:**
   - Input `"Pay invoice <paste>ref 42</paste> now"` splits into three segments (`"user"`, `"paste"`, `"user"`) before the `"doc"` attachment; updated the spy expectation to `["user", "paste", "user", "doc"]`.

## 6. Follow-up Run 3 Fixes (`FIX11_failures_4.txt`, 3 failures + BIP-39 wordlist cleanup)

1. **`tag_request()` outer whitespace trimming (`FIX11_failures_4.txt`):**
   - Run 2's boundary-whitespace preservation re-attached outer leading/trailing whitespace (`" "` and `"\t\n"`) onto the start/end of `<user>...</user>`, breaking `test_fix3a_llm_is_local_defaults_false_and_invisible_chars_stripped_on_request_and_doc_text`, `test_tagger_attachments_manifest_and_text_exclusion`, and `test_tagger_invisible_char_stripping_and_doc_limits`.
   - Updated `src/access_layer/front/tagger.py` so boundary whitespace is preserved only next to internal `<paste>` / `</paste>` boundaries (`keep_lead = not is_paste and idx > 0`, `keep_trail = not is_paste and idx < last_idx`), keeping outer `<user>...</user>` whitespace trimmed consistently with `prompt_injection.sanitize_unicode()`.

2. **Removed `mnemonic` fallback & requirement now that `bip39_english.txt` is supplied:**
   - Removed the `mnemonic`-package fallback from `src/access_layer/screening/secret_scanner.py` so it matches `reference_experiments/Code Experiments/secret_scanner.py` except for the header comment.
   - Removed `mnemonic` from `requirements.txt` and updated `docs/modules/screening.md`.
   - Added `test_bip39_english_wordlist_present_and_has_2048_words` in `tests/pytest/test_screening.py`.
