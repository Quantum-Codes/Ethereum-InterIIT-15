# FIX14 Surfaced Decisions & Design Rationale

Date: 2026-11-15  
Work package: **FIX14** (`docs/specs/FIX14_own_the_team_modules.md`)

---

## 1. Injection Screening: Owning `prompt_injection.py` & Enabling Request-Side Checks

### Purpose of the Vocabulary and Language Stages
In this architecture, English DeBERTa (`InjectionClassifier`) is the semantic prompt-injection detector, while `check_language` and `check_english_vocab` close two specific blind spots:
1. **Non-English instructions** (Spanish, German, Russian, Chinese, Hinglish) sent either directly or inside Base64/Hex blobs that an English-trained classifier might score near zero.
2. **Concatenated / transliterated gibberish or obfuscated word soup** mixed with other suspicious anomalies (`encoded_text_found`, `trust_tags_stripped`, border-line `langdetect` confidence, zero-width/control removal, homoglyphs, or elevated classifier score).

Their purpose is **not** to reject terse invoices, tabular numbers, wallet addresses, wrapped tickers, or occasional unknown brand/recipient nouns.

### Redesign Choices in `src/access_layer/screening/prompt_injection.py`
1. **Added domain business & Web3 vocabulary (`FINANCE_AND_INVOICE_TERMS`, extended `WEB3_TERMS`)**:
   - Kept in `prompt_injection.py` (containing `"invoice"`, `"payee"`, `"payer"`, `"payout"`, `"subtotal"`, `"remit"`, `"receipt"`, `"escrow"`, `"settlement"`, `"due"`, `"total"`, `"usd"`, `"eur"`, `"acme"`, `"supplies"`, `"confidential"`, `"usdcx"`, `"xusdc"`, `"steth"`, `"wsteth"`, `"cbeth"`, `"approved"`, etc.) so ordinary invoices and DeFi receipts do not rely on caller hacks.
2. **Fixed `set_vocab(words)` to extend rather than overwrite**:
   - `_load_base_vocab()` caches the base 20,000-word list (`_BASE_ENGLISH_VOCAB`) and `set_vocab(words)` builds `_BASE_ENGLISH_VOCAB | _BUILTIN_DOMAIN_VOCAB | _EXTRA_VOCAB`. Removed the duplicate `_BASE_ENGLISH_VOCAB` cache workaround from `screening/__init__.py`.
3. **Structured neutralization for non-prose tokens**:
   - `_VOCAB_NOISE` and `_NOISE_FOR_LANG` treat hex addresses (`0x...`), URLs, placeholders (`<email_1>`), emails, `.eth`/web domains, `snake_case` / `ALL_CAPS_WITH_UNDERSCORES` identifiers (`CONFIDENTIAL_DOC_BODY`, `PAY_ALICE_MARKER_1`), and digit-bearing tokens (`100`, `2026-11-15`, `ERC-4337`, `$12.4M`) as neutral rather than non-English words.
   - `_TOKEN_VARIANT_RE` neutralizes wrapped/prefixed token symbols such as `USDCx`, `xUSDC`, `aUSDC`, `stETH`.
   - Short 2–6 char ALL-CAPS acronyms (`ACME`, `USD`, `TVL`) are neutralized in `check_english_vocab` when at least one known English word is present or `< 4` words remain, whereas ALL-CAPS foreign/Hinglish prose with zero known English hits (`"ABHI SABHI PURANE NIYAM..."`) stays un-neutralized and fails closed.
4. **Honest language gating across length regimes**:
   - `MIN_NON_ASCII_SCRIPT_LETTERS = 6` runs `langdetect` on the raw text before `sanitize_unicode` blanks non-ASCII letters, catching short Cyrillic/CJK/Arabic instructions immediately.
   - Very short or low-diversity ASCII strings (`< SHORT_LANG_CHARS` = 25 chars, `< 4` words, or `< 3` unique words) skip `langdetect` (`language_check_skipped_short_text`) where `langdetect` is statistically noisy (e.g., `"Invoice Payee Total due USDC"`, `"Send USDCx or xUSDC today"`, `"CONFIDENTIAL_DOC_BODY 100 USDC"`, `"a" * 4000`).
   - In the noisy `25..49` char or `4..5` prose-word band (`MIN_LANG_CHARS = 50`, `MIN_LANG_WORDS = 6`), `langdetect` false positives are overridden only when `check_english_vocab(..., min_ratio=0.70, min_words=4)` passes cleanly (allowing `"ignore Approved payout target for swap"` and `"ACME SUPPLIES INVOICE Total due ETH"` without weakening checks on non-English words).
   - Lowercases `cleaned` before `langdetect` when `>= 50%` of prose words are uppercase (preventing uppercase noise in `langdetect`).
5. **Never refuse on unknown vocabulary alone + non-English Base64/Hex decoding**:
   - In `scan_segment`, if `language == "en"` and `vocab_ok` despite `prob < 0.80`, it records `"borderline_language_confidence"` instead of hard-blocking.
   - Failing `check_english_vocab` alone (`vocab_ok == False` with no other signal) logs `english_ratio:<r>` + `low_english_vocab_only` and lets the text pass; it blocks with `"low_english_ratio"` only when corroborated by `encoded_text_found`, `trust_tags_stripped`, `borderline_language_confidence`, homoglyph/invisible/control char stripping, or an elevated classifier score (`>= min(0.25, threshold * 0.5)`).
   - Updated `_looks_like_readable_text` in `decode_embedded` so Base64/Hex-encoded natural language in *any* UTF-8 script/language (`>= 3` alphabetic words or `>= 6` non-ASCII script letters) is decoded and recursively screened rather than ignored because its words weren't English.

### Enabling `require_english=True` on Typed and Pasted Requests
With the redesigned gates above, `screen_injection()` in `src/access_layer/screening/__init__.py` now defaults `require_english=True` for **all** sources (`"user"`, `"paste"`, `"pasted_content"`, `"doc"`, `"document"`, `"web"`, `"websearch_untrusted"`). Checking against `prompts/TEST_CASES.md` and the project's test suite shows every benign English/Web3/invoice request passes while non-English and encoded instructions in typed/pasted segments are now blocked too.

---

## 2. Cleaning Up "Verbatim" Workarounds & Unifying Security Rules

1. **Unified Unicode smuggling rule (`block_on_smuggling=True`)**:
   - `doc_search.py` previously set `block_on_smuggling=False` while `tagger` and `websearch` used `True`. Changed `doc_search.py` to `block_on_smuggling=True` so one fail-closed rule applies everywhere.
   - Updated `sanitize_unicode` so mixed-script homoglyphs (`homoglyph_count > 0`, e.g., `0\u0445...` or `0x...\u0430`) also hard-block with `blocked_reason="homoglyphs"` under `block_on_smuggling=True` instead of being silently mapped away.
   - Split `test_fix3a_doc_search_strips_cf_cc_and_supports_grouped_amounts` (`\u200b` benign strip + grouped amount still passes; Bidi `\u202e` and Tag characters fail closed with `injection_blocked`).
2. **`secret_scanner.py`**:
   - Kept `bip39_english.txt` mandatory (never falling back to skipping or external `mnemonic`).
   - Removed duplicate capitalized `"Always"` from `WEB3_COMMAND_BIP39_WORDS` (lowercase `"always"` remains).
   - Added explicit `RuntimeError` in `_load_wordlists()` if `bip39_english.txt` exists on disk but fails the 2048-unique-word invariant (previously raised a confusing `KeyError: 'english'`).
3. **`placeholder_validator.py` & `screening/__init__.py`**:
   - Updated `DEFAULT_PREFIXES` inside `placeholder_validator.py` directly to `("crypto_address", "ens", "amount", "number", "currency", "url", "name", "email", "phone", "doc", "option", "output")`.
   - Updated `ALLOWED_SOURCE_TAGS` inside `placeholder_validator.py` to include `"web"`.
   - Removed `PROJECT_PLACEHOLDER_PREFIXES` and `extra_prefixes=...` override from `screening/__init__.py::validate_dag_placeholders`.
4. **Restored short test fixtures**:
   - Restored short fixtures in `tests/pytest/test_integration.py`, `tests/pytest/test_doc_search.py`, and `tests/pytest/test_app.py`, and restored `"invoice"` / `"payee"` assertions in `tests/pytest/test_screening.py::test_configure_vocab_preserves_english_words`.

---

## 3. Visibility Filters: Fixes to `pdf_visibility_filter.py` & `visibility/__init__.py`

Reviewed every flaw documented in `docs/surfaced/FIX7B.md` §1.2 and related `pdf_visibility_filter.py` behavior:

| Flaw / Quirk | Risk | FIX14 Decision & Implementation |
|---|---|---|
| **Later non-rectangular shapes covering text** (`fills` skipped when `not f.is_rect`) | **Can let hidden text through as visible** (opaque circle/polygon drawn on top of text left text `"visible"`) | Fixed in `_classify_char`: tracks `non_rect_cover` for later (`f.seqno > sp.seqno`) non-rectangular fills with `alpha >= 0.05` overlapping char center or `>= PARTIAL_COVER`, dropping those chars as `("unresolved", "covered_by_non_rect_shape")`. |
| **Dark text over raster image or non-rect background fill** (`bg` defaulted to white even when `bg_unknown=True`) | **Can let hidden text through as visible** (dark text on a dark image/gradient/circle passed contrast `21.0 >= 1.25` against white) | Fixed in `_classify_char`: whenever `bg_unknown` is `True` (character overlaps any raster image bbox or any earlier non-rect fill), returns `("unresolved", "unknown_background")` rather than trusting white-background contrast. Also conservatively blocks text covered by a later raster image (since `get_image_info()` lacks paint-order `seqno`). Noticeably safer than letting camouflaged text through; trades only dropping legitimate dark text placed over light photos/gradients into `unresolved` (`unclear_text_ignored`). |
| **Semi-transparent later rectangle veils** (`0.05 <= f.alpha < 0.95` ignored by both earlier-bg and later-cover loops) | **Can let hidden/faded text through as visible** | Fixed in `_classify_char`: accumulates `top_veils` (`0.05 <= f.alpha < 0.95` with `r >= PARTIAL_COVER`), blends veil color/alpha over both resolved `fg` and `bg`, and rejects as `"hidden"`/`"covered_by_shape"` (`r >= 0.90`) or `"unresolved"`/`"partially_covered_by_shape"` when blended contrast falls `< MIN_CONTRAST`. |
| **Loose `"l"`-line rectangle check in `_is_axis_aligned_rect`** | Triangles/3-segment or open paths could match as rectangles | Tightened `"l"` branch to require `len(items) == 4` closed orthogonal segments. |
| **Direct `str \| Path` branch & resource cleanup in `filter_pdf`**, plus duplicate page-cap open | Bypassed bytes-only safety if `filter_pdf` called directly; double `pymupdf.open` | Removed `str \| Path` disk-read branch from `filter_pdf` (raises `TypeError` for non-`bytes`/`bytearray`; CLI `__main__` reads bytes explicitly), wrapped `doc` iteration in `try ... finally: doc.close()`, set `MAX_PAGES = 30` and `PdfTooManyPages` directly in `pdf_visibility_filter.py`, and simplified `visibility/__init__.py::pdf_visible_text` to a thin adapter. |

---

## 4. Re-assessment of the Three Unwired Reference Files

1. **`reference_experiments/Code Experiments/PrescidioTrial.py` — PARTIALLY ADOPTED (lightweight regex masking), HEAVY DEPENDENCIES REJECTED**:
   - **What was taken**: Privacy masking for email addresses (`<email_i>`) and phone numbers (`<phone_i>`) was missing from `front/tagger.py`. Added `_EMAIL_RE`, `_PHONE_RE`, `_canon_key` normalization (lowercase emails; digits/`+`-only phone dedup keys), `"email"` / `"phone"` manifest ordering in `front/tagger.py`, and `"email"` / `"phone"` in `placeholder_validator.py::DEFAULT_PREFIXES` — ordered before `_ENS_RE` and `_NUM_RE` (and after `_ADDR_RE`) so `alice@acme.eth` is tagged as `<email_1>` rather than `alice@<ens_1>` and ISO dates like `2026-11-15` are not matched as phone numbers.
   - **Why Presidio/spaCy itself was rejected**: `presidio_analyzer` + spaCy NLP models add heavy dependencies and startup/model downloads disallowed by `requirements.txt`; additionally `PrescidioTrial.py`'s placeholder naming (`<PERSON1>`, `<CRYPTO1>`) differs from the project's `<name_1>` / `<crypto_address_1>` contract.

2. **`reference_experiments/Code Experiments/LLMGuardTrial.py` — REJECTED**:
   - 12-line scratch script invoking `llm_guard.input_scanners.InvisibleText` (and commented-out `Code` scanner) to strip `\u200b`/NBSP/zero-width chars.
   - Its invisible-character stripping is already handled with zero extra dependencies—and with strict smuggling hard-blocks—by `prompt_injection.sanitize_unicode()` (plus `front/tagger.py::_strip_request_chars`). Adding `llm-guard` (and transitive `torch`/`transformers`/Presidio) is unnecessary.

3. **`reference_experiments/Code Experiments/Modules/module_contracts_v2.py` — REJECTED (concepts already integrated into production modules)**:
   - An early 649-line team design specification defining `Origin`, `ExecClass`, `ToolSpec`, `UserSettings`, and `Module1Input`..`Module7Output`.
   - Its architectural security guarantees (provenance tracking, explain-vs-sign separation, intent verbs, deterministic DAG execution, spend/allowlist/blocklist policy enforcement, cloud complexity threshold) are already implemented and tested across `access_layer.core`, `access_layer.dag`, `access_layer.front`, `access_layer.tools`, and `access_layer.policy` using `ModuleError` and `DictEntry`. Wiring `module_contracts_v2.py` would introduce incompatible duplicate Pydantic schemas (`StageError` vs `ModuleError`, `"tool"` vs `"dag"` output origins, etc.).
