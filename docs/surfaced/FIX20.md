# FIX20 Surfaced Notes & Design Choices

## 1. Verify FIX14 claim 4a: English vocab & language checks on typed and pasted text
- Where: `src/access_layer/screening/__init__.py` (`screen_injection`), `src/access_layer/screening/prompt_injection.py` (`scan_segment`), `src/access_layer/front/tagger.py` (`tag_request`)
- Question: Is the claim true that English vocabulary and language checks run on typed requests and pasted text (not only docs and web pages), without refusing example requests?
- What I did for now: Verified and left unchanged (**TRUE**). `screen_injection` defaults to `require_english=True` for all sources and delegates to `prompt_injection.scan_segment`. `front/tagger.py:tag_request` invokes `screen_injection(..., source="user")` on typed text and `screen_injection(..., source="paste")` on `<paste>` segments, while `screening.screen_untrusted_text` runs for `"doc"` and `"web"`. Verified by `tests/pytest/test_screening.py::test_fix14_screen_injection_table_benign_and_malicious`, `test_injection_screening_blocks_strips_and_preserves_short_requests`, and `test_spy_wiring_proves_all_four_adapters_called`.
- Options: Leave current unified `screen_injection` path (`require_english=True` across all four sources), or differentiate vocab thresholds per source later if non-English contact/token names increase false positives.
- Risk if left as is: Minimal; short requests and example inputs already pass cleanly under the current rules.

## 2. Verify FIX14 claim 4b: Homoglyphs in address-shaped strings cause hard block on all inputs
- Where: `src/access_layer/screening/prompt_injection.py` (`sanitize_unicode`), `src/access_layer/front/tagger.py` (`tag_request`), `src/access_layer/screening/__init__.py` (`screen_untrusted_text`), `src/access_layer/tools/doc_search.py`, `src/access_layer/tools/websearch.py`
- Question: Is the claim true that homoglyphs in address-shaped strings cause a hard block across typed text, pastes, docs, and web pages?
- What I did for now: Verified (**TRUE**) and extended `tests/pytest/test_screening.py::test_fix14_homoglyph_blocking_unified_with_tagger_and_doc_search` to cover `<paste>` via `tag_request` and `"web"` via `websearch` in addition to typed text and `doc_search`. `sanitize_unicode` sets `blocked_reason = "homoglyphs"` whenever `block_on_smuggling and homoglyph_count`, and all four entry paths enforce `block_on_smuggling=True`.
- Options: Keep hard-blocking homoglyphs uniformly at screening time, or add per-surface diagnostics in UI error copy later.
- Risk if left as is: None; fail-closed blocking works identically across typed text, pastes, documents, and web pages.

## 3. Verify FIX14 claim 4c: Unknown person name unmasked in tagger and rejected with unknown_contact
- Where: `src/access_layer/front/tagger.py` (`_compile_recognisers`, `_scan_spans`), `src/access_layer/front/planner.py` (`_validate_turn`, `_unknown_contact_from_lookup`)
- Question: Is the claim true that an unknown person name not in the address book is not masked by `tagger` (so the planner sees the bare word) and causes a lookup turn to answer `unknown_contact`?
- What I did for now: Verified and left unchanged (**TRUE**). `_compile_recognisers` / `_scan_spans` mask only keys present in `address_book` as `<name_i>`, leaving unknown names as bare words; `_validate_turn` calls `_unknown_contact_from_lookup`, which catches `check_registry(<bare_name>)` matching typed text and raises `ModuleError("front.planner", "unknown_contact", f'No contact named "{unknown_name}" in your address book.')`. Verified by `tests/pytest/test_front.py::test_fix16_untagged_name_check_registry_unknown_contact_and_prompt_shape3`.
- Options: Keep planner validation catching bare-name lookups against the address book, or also hint the user with closest known aliases in UI copy.
- Risk if left as is: None; unknown contacts fail safely before any registry/transfer action proceeds.

## 4. PDF visibility filter check against FIX7B suspected flaws
- Where: `src/access_layer/visibility/pdf_visibility_filter.py` (`_classify_char`), `tests/pytest/test_visibility.py` (`test_fix20_pdf_non_rect_polygon_cover_and_dark_text_over_light_image_or_non_rect_bg`)
- Question: Were the two FIX7B suspected flaws (later non-rectangular fills skipped; dark text over an image or non-rectangular background judged against white) still open or already fixed?
- What I did for now: Confirmed **already fixed in FIX14** and kept FIX14's `unknown_background` rule intact. `_classify_char` sets `non_rect_cover = True` -> `("unresolved", "covered_by_non_rect_shape")` for later fills with `not f.is_rect`, and sets `bg_unknown = True` -> `("unresolved", "unknown_background")` for raster images and earlier non-rectangular fills before any contrast check against white. Updated the stale module docstring comment and added `test_fix20_pdf_non_rect_polygon_cover_and_dark_text_over_light_image_or_non_rect_bg` with in-memory PDFs.
- Options: Keep strict conservative `UNRESOLVED` classification over images and non-rectangular fills, or compute pixel-level rendered backgrounds in a future sandboxed rasterizer.
- Risk if left as is: Conservative false-unresolved warnings on stylized PDFs, which is the intended safe behavior.

## 5. HTML visibility filter wiring in webfetch and removal of pdf_extractor_missing
- Where: `src/access_layer/webfetch/visible_text.py` (`visible_text`, `non_html_visible_text`, `_HtmlVisibleText`), `src/access_layer/webfetch/fetch.py` (`make_fetcher`), `src/access_layer/webfetch/search.py` (`DuckDuckGoHtmlProvider.parse_response`), `src/access_layer/visibility/hidden_text_filter.py`, `web/src/state.ts`
- Question: Had FIX11 wired `visibility.hidden_text_filter.filter_html` everywhere HTML is parsed, and did any `pdf_extractor_missing` handling remain?
- What I did for now: Established that FIX11 had wired `webfetch/fetch.py` for `_HTML_MIME_TYPES`, but two gaps remained: (1) `webfetch/visible_text.py:visible_text` still used the old `_VisibleTextParser(HTMLParser)`, and (2) `DuckDuckGoHtmlProvider.parse_response` stripped `_HtmlVisibleText` warning metadata via `.strip()`. Fixed both by switching `webfetch.visible_text` to `visibility.html_visible_text` (`filter_html`), renaming the legacy parser entrypoint to `non_html_visible_text` for non-HTML MIME types only, adding deadline checks around `html_visible_text` inside `fetch.py` alongside `max_bytes`, preserving `_HtmlVisibleText` metadata in `parse_response`, and fixing CSS/HTML hiding gaps surfaced in `hidden_text_filter.py` (CSS escapes, `!important`, positive offscreen transforms `px >= 5000.0`, duplicate attrs / non-void `/>` / scope barriers via `_HtmlPreNormalizer`). Removed `pdf_extractor_missing` handling from `web/src/state.ts`.
- Options: Keep `non_html_visible_text` as a plain-text fallback for non-HTML MIME types, or simplify it further if non-HTML responses never contain markup.
- Risk if left as is: Low; `filter_html` is now the single HTML parser and enforces visibility filtering consistently.

## 6. Multi-step math provenance in display.summary and ApprovalCard
- Where: `src/access_layer/dag/executor.py` (`_with_calc_provenance`, `_merge_math_trace`, `_run_signing_step`), `src/access_layer/policy/summaries.py` (`MAX_MATH_TRACE_STEPS = 12`, `_format_math_trace`, `_append_arg_line`), `web/src/types.ts`, `web/src/bridge.ts`, `web/src/components/ApprovalCard.tsx` (`MathNodeControl`), `web/src/styles.css`, `docs/bridge_protocol.md`, `docs/modules/policy.md`, `docs/modules/dag.md`
- Question: How should multi-step calculated amounts be carried from DAG execution to the approval card without cluttering single-step math lines or unboundedly growing the payload?
- What I did for now: Kept single-step math inline as `(<expr>)`, and added optional `"line_math": dict[str, list[str]]` to `display.summary` (keyed by stringified 0-based `lines` index) emitted only when a line depends on `> 1` math nodes. `_merge_math_trace` deduplicates and sorts node steps in DAG node order (`"n2: ..."`), `_format_math_trace` caps each line's trace at `MAX_MATH_TRACE_STEPS = 12` entries (keeping the first 11 and putting `"... (<N> more math steps left out)"` as the 12th entry), and `ApprovalCard.tsx` renders an accessible `<MathNodeControl>` (`math node` button with hover, keyboard focus, and click/Escape toggle) from React elements.
- Options: Keep `line_math` keyed by line index (minimal additive schema in `display.summary`), or move to structured line objects in a future v2 summary schema.
- Risk if left as is: Low; non-math or single-step lines omit `line_math` completely, preserving full backwards compatibility.

## 7. Confirmation of recorded FIX16 Q53 and MIME mismatch choices
- Where: `docs/DECISIONS_NEEDED.md`, `docs/surfaced/FIX16.md`
- Question: Do any open TODOs remain presenting FIX16 Q53 choices or MIME mismatch fail-closed handling as unresolved?
- What I did for now: Confirmed no open TODOs remain for either item; left recorded choices untouched.
- Options: N/A (already closed in documentation and implementation).
- Risk if left as is: None.
