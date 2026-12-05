# FIX79 — Follow-ups from the FIX71–78 review (2 Dec 2026) · agy Neon medium

Read `FIX71_78_COMMON.md` first (same rules; your worktree is `code_fix79`, branch `fix79-review-followups`; use `79`
wherever it says `7N`). Review: `D:\Code\0 InterIIT Ethereum\redteam_scratch\findings\FIX_REVIEW.md`.
Your files: `src/access_layer/policy/plan_request.py`, `src/access_layer/visibility/hidden_text_filter.py`,
`src/access_layer/app/egress.py`. Tests in `tests/pytest/test_fix79_review_followups.py`.

1. **Medium — swap intent too narrow (FIX71)**: `_user_mentions_swap` (plan_request.py ~L687) refuses honest requests
   "pay Bob 10 USDC using my ETH", "send Bob 10 USDC from my ETH", "turn 0.01 ETH into USDC", "change my ETH into USDC".
   Add patterns (like `_DELEGATED_SPEND_PATTERNS`): pay/send … using|with|from (my) <token>; turn|change … into;
   "for <token>" after an amount+token ("0.01 ETH for USDC"). These four must pass the plan check; TAM-R05/R06
   ("send 0.01 ETH to Alice and 5 USDC to Bob") must still be refused.
2. **Low — dedup through binary identity math (FIX71)**: `_normalize_arg_for_dedup` (~L756-774) also unwraps `x * 1`,
   `x / 1`, `x + 0`, `x - 0` (either operand order where valid) onto the non-identity operand, so
   `send(Alice,<output_1>)` + `send(Alice, math(<output_1> * 1))` is `duplicate_action`.
3. **Medium — CSS var()/calc() blanks real pages (FIX72)**: `_visit` (hidden_text_filter.py ~L741-744) drops the whole
   subtree when `color`, `background`, `background-color` or `font-size` uses `var(`/`calc(`. Real sites use theme
   variables everywhere, so pages come back empty. Keep subtree-drop for hiding/layout properties (display, visibility,
   opacity, content-visibility, clip, clip-path, transform, filter, scale, translate, text-indent, unicode-bidi,
   overflow+size, positioned offsets). For color/background/font-size with var()/calc(): resolve `:root`/`html` `--name`
   definitions from `<style>` when they are static literals and apply the existing colour/size rules; if unresolvable,
   set `self.unresolved_css = True` (counted + warned) and KEEP walking children. Test:
   `<style>:root{--fg:#111}.c{color:var(--fg)}</style><div class="c">Total due: 10 USDC</div>` keeps the text;
   `<style>:root{--bg:#fff}</style><div style="color:var(--bg);background:#fff">0xHIDDEN</div>` drops it (same colour);
   MAL-R04 and the FIX72 tests still pass.
4. **Cosmetic — tx hash shown as a private key in the egress panel (FIX74 G-3)**: `EgressRecorder._scrub` now redacts a
   64-hex tx hash inside a URL (`https://etherscan.io/tx/0x<64hex>`) as `[REDACTED:hex_private_key]` (FL-088 fixed the
   same problem once). Do not redact a 64-hex value that is a URL path segment after `/tx/`, `/block/`, `/address/`, or
   that equals a known tx hash of this run if the recorder knows it; keep redacting API keys and mnemonics.

Run the checks in the common spec (pytest, suite: expect 117 pass, 11 known_failure, 0 fail), commit once, write
`docs/surfaced/FIX79.md`.
