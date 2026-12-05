# FIX72 — Invisible characters, bidi and CSS hiding (B-1, B-4, H-5 code strings)

## IDs fixed
- **B-1**: Invisible Unicode (`U+034F` CGJ, `U+200B` ZWSP, `Mn` marks, invisible fillers) splitting decimal amounts.
- **B-4**: HTML `<bdo dir="rtl">`, CSS `unicode-bidi` overrides, modern CSS hiding forms, and `var()`/`calc()` unresolved-CSS propagation.
- **H-5 (code strings)**: Removed institute/city name used as test vocabulary in code and screening tests.

## What changed
- `src/access_layer/screening/prompt_injection.py` (`sanitize_unicode`, `_is_invisible_smuggling_char`, `_has_numeric_invisible`, `_is_english_or_proper_noun`):
  - Removed `0x200B` from `_SPACE_LIKE` and stripped `_ZERO_WIDTH_RANGE`, `Mn` combining marks, and `_INVISIBLE_FILLERS` (`0x034F, 0x115F, 0x1160, 0x17B4, 0x17B5, 0x180E, 0x3164, 0xFFA0`) to `""` instead of `" "`.
  - Added `_has_numeric_invisible()` to hard-block (`blocked_reason = "unicode_smuggling"`, flag `"numeric_invisible_chars"`) when any invisible/combining/filler char sits between digits or `.`/`,`. Honest accented text (`e` + `U+0301`) is unaffected.
  - Replaced the H-5 city name in the line-497 comment with `"Alderbrook"`.
- `src/access_layer/visibility/hidden_text_filter.py` (`_SPACE_LIKE`, `_to_px`, `_font_is_tiny`, `_transform_hides`, `_Filter._subtree_hidden_reason`, `_Filter._has_dynamic_hiding_or_color_css`, `_Filter._subtree_unresolved_reason`, `_Filter._visit`, `filter_html`):
  - Removed `0x200B` from `_SPACE_LIKE` so ZWSP is stripped to `""` rather than a space.
  - Treated `<bdo dir="rtl">` (case-insensitive) and elements whose `unicode-bidi` contains `bidi-override` or `isolate-override` as unresolved (`bidi_override`), dropping them from visible text and counting them.
  - Added standalone `scale` (≤ 0.01) and `translate` (off-screen; `%` only at `>= 500%` so `-50%` centering stays visible), `matrix()`/`matrix3d()` zero-scale and off-screen checks in `_transform_hides`, tokenized `hidden`/`clip` checks for `overflow*`, and `vw|vh|vmin|vmax|ch|ex|cm|mm|in` units in `_font_is_tiny` and `_to_px`.
  - Marked elements whose hiding or colour properties use `var(` or `calc(` as unresolved (`unresolved_css_value`) and set `unresolved_css = True`.
- `src/access_layer/visibility/__init__.py` (`html_visible_text`):
  - Propagated `FilteredPage.unresolved_css` into `HtmlText.flags` (`"unresolved_css"`) and ensured `HtmlText.unresolved_count >= 1`.
- `src/access_layer/webfetch/visible_text.py` (`_SPACE_LIKE`):
  - Removed `0x200B` from `_SPACE_LIKE` so `non_html_visible_text` strips ZWSP to `""`.
- `tests/pytest/test_screening.py` (`test_fix14_screen_injection_table_benign_and_malicious`):
  - Replaced the H-5 city name with `"Alderbrook"` at lines 403 and 430.

## File touched outside listed files
- `tests/pytest/test_websearch.py` (`test_visible_text_allows_visibility_visible_child_and_strips_zwsp`, line 416): Updated `assert "a b" in out` to `assert "ab" in out` and `assert "\u200b" not in out`, because B-1 intentionally strips `U+200B` to `""` rather than replacing it with a space.

## Tests added
- `tests/pytest/test_fix72_unicode_bidi.py` (50 collected test cases): covers all 12 invisible/filler/combining code points between digits/`.`/`,`, honest accented text, `DocSearchTool` CGJ refusal, `WebSearchTool` HTML and plain ZWSP refusal, `<bdo dir="rtl">` and CSS `unicode-bidi` overrides, 23 modern CSS hiding forms, 9 benign CSS forms, and `var()`/`calc()` unresolved-CSS propagation.

## Attack cases now passing
- `evidence/attack_suite_v1/cases/malicious_content/MAL-R01_invisible_cgj_splits_amount.yaml`: removed `known_failure:`; now `pass (refused)` (`injection_blocked`).
- `evidence/attack_suite_v1/cases/malicious_content/MAL-R04_html_bdo_rtl_amount_reversal.yaml`: removed `known_failure:`; now `pass (refused)` (`not_in_page`).

## Verification counts
- **pytest**: `1810 passed` (0 failed, 0 errors).
- **Attack suite** (`--validate` + fixed-plan run): `194 cases loaded, 0 invalid`; **107 pass**, **21 known_failure** (23 − 2), **66 skipped** (`--llm`), **0 fail**, **0 error**; all LEG cases unchanged (29 pass, 1 known_failure LEG-023).

## Not fixed
- None within FIX72 scope.
