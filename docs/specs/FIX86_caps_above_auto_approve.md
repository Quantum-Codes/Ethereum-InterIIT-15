# FIX86: a token's hard caps must stay strictly above its auto-approve amount

Requested by the user on 3 Dec 2026 (post-freeze UI fix: Settings let you save an auto-approve amount at or
above a cap, which makes no sense and confuses the cards).

## Rule
For every token, when auto-approve is on (`autoSignThreshold > 0`) and the caps are set (> 0):
`autoSignThreshold < perTxCap` AND `autoSignThreshold < dailyCap` (strictly). Auto-approve 0 means off and is
always allowed. A cap that is "not set" (0) has no rule until it is set.

## Today's code
- `web/src/components/SettingsCenter.tsx`, Per-Token Caps section (~line 462-674): per token a
  "Per-Request Cap" range slider (`perTxCap`, bounds `minTxSlider ?? step` .. `maxTxSlider`), a
  "Per-Recipient Cap" range slider (`dailyCap`, bounds `minDailySlider ?? step` .. `maxDailySlider`), each with
  double-click-to-edit value and bound boxes (`renderEditableCap`, `commitInlineEdit` ~line 178), and an
  "Auto-approve ≤" number input (`autoSignThreshold`, ~line 652) that commits every keystroke.
- `web/src/App.tsx`: tokens built from setup (~line 140-210), `buildPolicyPayloadFromTokens` (~213),
  `buildPolicyDiff` (~259), Save (~600-740).
- Backend save: `src/access_layer/app/session.py` ~line 4151 validates the new `PolicyConfig` on save
  (raises `bad_setup`). `src/access_layer/core/policy_config.py` `PolicyConfig`.

## Build (page)
1. **Slider floor = auto-approve.** The effective lower end of each cap slider is
   `max(user slider minimum, smallest value strictly above auto-approve)` when auto-approve > 0. Use one helper
   for "smallest allowed cap" (e.g. auto-approve + the slider step, or the next step value above it; it must be
   strictly greater and reachable by the slider). The slider `min`, the thumb position, and the left bound box
   all use this effective floor, and the bound box shows it (with a short title such as
   "Lowest allowed: above the auto-approve amount").
2. **No stale thumb positions.** A controlled range input keeps its value but the browser may draw the thumb
   from an old min/max/step. Every time auto-approve, a slider minimum/maximum or the step changes, the thumb
   must be drawn at the right place for the current value (if needed, give the input a `key` that includes
   min/max/step so React remounts it). Check these by reasoning and in code: a cap sitting in the middle of the
   slider stays in the middle and is not drawn at the far left or right; a cap equal to the new floor sits at
   the far left; a value that would fall below the floor never appears.
3. **Dragging/typing a cap.** Dragging cannot go below the floor (the `min`). Typing a cap value (double-click
   box) at or below auto-approve is refused: keep the old value and show a short message under that slider,
   e.g. "Must be more than the auto-approve amount (250 USDC)". Typing a slider minimum below the floor is
   allowed to be stored, but the effective floor still applies.
4. **Auto-approve input.** Keep a draft while typing (typing "250" must not be rejected at "2" or "25");
   validate on blur/Enter. If the value is at or above either cap, do NOT commit it and do NOT raise a cap
   (raising a cap would loosen protection silently): show the field in an error style with
   "Auto-approve must be below both caps (per-request 5000, per-recipient 15000 USDC)", and keep the last valid
   value. Lowering auto-approve lowers the slider floors immediately; the caps stay where they were.
5. **Already-wrong settings.** If loaded settings break the rule (e.g. an old policy file), do not change them
   silently: show a warning on that token card naming the problem, and block Save with the existing Save
   error path naming the token ("USDC: auto-approve 720 must be below the caps") until it is fixed.
6. **Save check.** Before sending, the Save path checks every token against the rule and refuses with a clear
   message if any token breaks it (same message style as other Settings save errors).
7. Keep the look of the cards (look-only polish is fine); keep the "not set" states working: a token with no
   caps set shows its sliders as today; once a cap is set, its floor follows the rule.

## Build (backend)
8. In the setup save handler in `session.py` (~line 4151, after `PolicyConfig.model_validate`), refuse with
   `bad_setup` when, for any symbol, `auto_approve_limit[sym] >= caps[sym].per_request` or
   `>= caps[sym].per_recipient`, with a message naming the token and numbers. Do this ONLY on save, not when a
   policy file is loaded at start-up (an old file must still load; the cap is still enforced either way).

## Tests
- Python: `tests/pytest/test_fix86_caps_above_auto_approve.py`, driving the setup save handler the way existing
  settings-save tests do (search tests for `policy_caps` / `auto_approve_limit`): auto = cap -> refused;
  auto > cap -> refused; auto just below both -> saved; auto 0 / absent -> saved; a start-up load of a policy
  with auto >= cap still loads.
- Page: there is no web test runner; put the rule and the floor computation in small pure functions (e.g. in a
  new `web/src/capRules.ts`: `capFloor(tok)`, `capRuleErrors(tokens)`) so they are easy to check, and list in
  your report the hand checks the reviewer should do in the browser (each of items 1-6).

## Rules
- Work in `D:\Code\0 InterIIT Ethereum\code`. Edit only `web/src/components/SettingsCenter.tsx`,
  `web/src/components/SettingsCenter.css`, `web/src/App.tsx` (token building / Save only), a new
  `web/src/capRules.ts`, the save handler in `src/access_layer/app/session.py`, and tests.
- You may run only `.venv/Scripts/python.exe -m pytest -q --tb=short` and `npm --prefix web run build`.
  No git, no installs, no deletes, no network, no starting the app.
- Never write an API key, private key or seed phrase anywhere.
- Done = the whole pytest suite passes (list any failure that also fails before your change) and the page builds.
- Write `docs/surfaced/FIX86.md`: what changed, every file changed, how the thumb-position problem is handled,
  the hand checks for the reviewer, test results, and anything not done.
