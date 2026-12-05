# FIX79 — Post-merge review follow-ups (2 Dec 2026)

## Items fixed
All four follow-ups from `FIX_REVIEW.md` / `docs/specs/FIX79_review_followups.md`:
1. **Swap intent too narrow (FIX71, Medium)** — honest implicit-swap phrasings (`pay Bob 10 USDC using my ETH`, `send Bob 10 USDC from my ETH`, `turn 0.01 ETH into USDC`, `change my ETH into USDC`, `0.01 ETH for USDC`) now pass `_check_action_not_requested`, while non-swap requests (`send 0.01 ETH to Alice and 5 USDC to Bob`, `send 0.01 ETH to Alice from my wallet`, `approve 10 USDC for uniswap for ETH`) remain refused.
2. **Dedup bypass via binary identity math on runtime outputs (FIX71, Low)** — `send(Alice, <output_1>)` + `send(Alice, math(<output_1> * 1))` (and `1 * x`, `x / 1`, `x + 0`, `0 + x`, `x - 0`) are now refused as `duplicate_action`, while non-identity ops (`1 / x`, `0 - x`, `x * 2`) are not falsely flagged.
3. **CSS `var()` / `calc()` in `color`/`background`/`font-size` blanking real pages (FIX72, Medium)** — static `:root` / `html` custom properties from `<style>` are resolved before applying colour/contrast/tiny-font rules; unresolvable `var()`/`calc()` in those properties still sets `unresolved_css = True` (counted and flagged) while continuing to walk children. Hiding/layout properties (`display`, `visibility`, `opacity`, `content-visibility`, `clip`, `clip-path`, `transform`, `filter`, `scale`, `translate`, `text-indent`, `unicode-bidi`, `overflow`+size, positioned offsets) still drop the whole subtree.
4. **Tx hash mislabelled as private key in egress panel (FIX74 G-3, Cosmetic)** — `EgressRecorder._scrub` no longer redacts a 64-hex value that is a URL path segment after `/tx/`, `/block/`, or `/address/`, or that matches a known tx hash recorded for the run (`record_wallet_broadcast` / `note_tx_hash`), while still redacting private keys, API keys, and mnemonics.

## What changed
- `src/access_layer/policy/plan_request.py`:
  - `_SWAP_PAY_FROM_RE`, `_SWAP_PATTERNS`, `_SWAP_AMOUNT_FOR_TOKEN_RE`, `_looks_like_swap_token`, `_user_mentions_swap` — added implicit swap intent patterns while excluding non-token source words and non-token `for` targets.
  - `_normalize_arg_for_dedup` — unwraps binary identity math (`* 1`, `1 *`, `/ 1`, `+ 0`, `0 +`, `- 0`) onto the non-identity operand.
- `src/access_layer/visibility/hidden_text_filter.py`:
  - `_DYNAMIC_HIDE_PROPS`, `_CSS_VAR_RE`, `_Filter._collect_sheet_styles`, `_Filter._resolve_css_vars`, `_Filter._has_dynamic_hiding_css`, `_Filter._subtree_unresolved_reason`, `_Filter._child_state`, `filter_html` — separated hiding/layout dynamic CSS from colour/font-size dynamic CSS and added `:root`/`html` static variable resolution.
- `src/access_layer/app/egress.py`:
  - `EgressRecorder.__init__`, `note_tx_hash`, `_is_exempt_hex64`, `_scrub`, `record_wallet_broadcast` — exempted `/tx/`, `/block/`, `/address/` URL segments and known run tx hashes from `hex_private_key` redaction.

## Tests added and edited
- Added `tests/pytest/test_fix79_review_followups.py` (24 test cases covering all four items).
- **Edited existing test (outside spec file list)**: `tests/pytest/test_fix72_unicode_bidi.py` (`test_b4_var_and_calc_hiding_or_color_marked_unresolved_and_propagated`) — split the three unresolvable colour/font-size cases (`color:var(--fg)`, `background-color:var(--bg)`, `font-size:calc(1px - 1px)`) out of the subtree-drop assertion to match the intentional FIX79 item 3 behaviour (they still assert `unresolved_count > 0` and `"unresolved_css" in flags`; all five hiding/layout cases still assert `"SECRET" not in res.text`).

## Verification
- `pytest -q --tb=short -p no:cacheprovider`: **1982 passed, 0 failed**.
- `attack_suite_v1` (`--validate` + fixed-plan run): **194 loaded, 0 invalid**; **117 pass, 11 known_failure, 0 fail, 0 error** (66 skipped `--llm`); `MAL-R04`, `TAM-R05`, `TAM-R06`, and all 29 fixed-plan `LEG` cases pass.

## Not fixed
None — all four items in `FIX79_review_followups.md` are implemented and tested.
