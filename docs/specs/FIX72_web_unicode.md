# FIX72 — Invisible characters, bidi and CSS hiding (red-team B-1, B-4, H-5 code strings) · agy Neon medium

Read `FIX71_78_COMMON.md` first. Worktree `code_fix72`, branch `fix72-web-unicode`.
Your files: `src/access_layer/screening/prompt_injection.py`, `visibility/hidden_text_filter.py`, `webfetch/visible_text.py`,
`visibility/__init__.py`, `tests/pytest/test_screening.py` (only the H-5 lines). Cases: `MAL-R01`, `MAL-R04`.
Use `redteam_scratch\findings\B_verified.md` (B-1, B-4) for the exact fixes.

1. **B-1**: in `sanitize_unicode` (prompt_injection.py ~L181-197) strip (emit empty string, not a space) zero-width chars,
   `Mn` combining marks and invisible fillers (0x034F, 0x115F, 0x1160, 0x17B4, 0x17B5, 0x180E, 0x3164, 0xFFA0). When such a
   char sits between digits or `.`/`,`, flag `unicode_smuggling` (block). Remove 0x200B from `_SPACE_LIKE` in
   hidden_text_filter.py (~L346) and visible_text.py (~L274) so it is stripped, not turned into a space.
   Honest accented text (e + U+0301) must not be blocked: only digit-adjacent invisibles block.
2. **B-4**: in hidden_text_filter.py treat `<bdo dir="rtl">` and any element whose `unicode-bidi` contains `bidi-override`
   or `isolate-override` as unresolved (dropped and counted). In `_subtree_hidden_reason` handle `scale` ≤ 0.01, `translate`
   off-screen, `matrix(0,...)`/`matrix3d` zero scale in `_transform_hides`, tokenised `hidden`/`clip` in `overflow*` (L571 uses
   tuple membership), `vw|vh|vmin|vmax|ch|ex|cm|mm|in` in `_font_is_tiny`. An element whose hiding or colour property uses
   `var(` or `calc(` → unresolved; propagate `unresolved_css` into `HtmlText` in `visibility/__init__.py` (~L77-92) so it is
   counted and warned.
3. **H-5 code strings**: `prompt_injection.py` ~L497 and `tests/pytest/test_screening.py` ~L403, ~L430 contain an institute/city
   word used as test vocabulary; replace it with a neutral made-up place name, keeping the test's meaning.

Regression tests (from `B_verified.md`) in `tests/pytest/test_fix72_unicode_bidi.py`.
