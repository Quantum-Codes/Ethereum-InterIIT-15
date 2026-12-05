# FIX86 Report: a token's hard caps must stay strictly above its auto-approve amount

## What changed

1. **Pure cap/auto-approve rule helpers (`web/src/capRules.ts`)**
   - `smallestCapAboveAutoApprove(autoSignThreshold, step)`: computes the smallest slider-reachable multiple of `step` strictly greater than `autoSignThreshold` (with floating-point rounding cleanup so values like `0.3` with step `0.1` step cleanly to `0.4`). Returns `0` when auto-approve is off (`<= 0`).
   - `capFloor(tok, which)`: computes the effective slider floor `max(userSliderMin, smallestCapAboveAutoApprove(autoSignThreshold, step))` when `autoSignThreshold > 0`, returning `{ floor, clampedByAutoApprove, step }`. If the user explicitly entered a valid cap strictly above auto-approve that sits between `autoSignThreshold` and the next step grid line, `floor` matches that cap so the current value never falls below the slider `min`.
   - `validateAutoApprove(tok, proposed)`: validates a proposed auto-approve value against any set caps (`> 0`), returning a clear message naming the cap(s) if `proposed >= perTxCap` or `proposed >= dailyCap`. `0` is always allowed; unset caps (`0`) impose no rule until set.
   - `capRuleError(tok)` and `capRuleErrors(tokens)`: check whether any token currently violates `autoSignThreshold < perTxCap` and `autoSignThreshold < dailyCap` (when `autoSignThreshold > 0` and caps are set).

2. **Per-Token Caps UI (`web/src/components/SettingsCenter.tsx`, `web/src/components/SettingsCenter.css`)**
   - **Slider floor & left bound**: When a cap is set (`> 0`), its slider `min` and left bound box use `capFloor(tok, which).floor`. When auto-approve raises the floor above the stored slider minimum, the left bound box tooltip reads `"Lowest allowed: above the auto-approve amount (double-click to edit slider minimum)"`. Unset caps (`0`) continue to render with `min={0}` and `value={0}` as before; dragging an unset slider snaps any non-zero value below auto-approve up to the effective floor.
   - **Dragging & inline cap editing**: Dragging cannot go below the effective floor. Double-clicking a cap and typing a value `<= autoSignThreshold` (when auto-approve is on) is refused: the old value is kept and a short error message appears under that slider (e.g., `"Must be more than the auto-approve amount (250 USDC)"`). Typing a slider minimum below the floor is still stored, while the effective floor continues to govern the slider. Editing `maxTxSlider` / `maxDailySlider` cannot clamp a set cap down to or below the effective floor.
   - **Draft-based Auto-approve input**: `Auto-approve ≤` keeps an in-progress text draft while typing (`autoDrafts`) and validates on blur or Enter (Escape cancels). If the submitted value is at or above any set cap, it is not committed and caps are never raised; the input shows an error style (`kibo-auto-input-error`) and message (`"Auto-approve must be below both caps (per-request 5000, per-recipient 15000 USDC)"`) while keeping the last valid value. Lowering auto-approve (including to `0`) updates the slider floors immediately without changing the caps.
   - **Already-wrong loaded settings**: If loaded settings violate the rule (e.g. from an older policy file), they are not mutated silently; a warning banner (`kibo-token-rule-warn`) appears on that token's card naming the token and numbers, and the auto-approve field is highlighted.

3. **Save validation (`web/src/App.tsx`)**
   - `gatherSettings()` checks `capRuleErrors(tokens)` and appends any violations to `errors`.
   - `handleSaveSettings()` checks `if (error)` before `if (bundle.changes.length === 0)`, so Save is blocked with the existing Settings save-error banner and dialog status even if the user loaded already-wrong settings and clicked Save without making other edits. Closing Settings without changes still closes normally.

4. **Backend save check (`src/access_layer/app/session.py`)**
   - In `apply_page_setup()` (immediately after `PolicyConfig.model_validate` and the `permit_expiry_seconds` check), refuses with `bad_setup` if for any symbol in `new_policy.auto_approve_limit` that has a cap in `new_policy.caps`, `auto_lim >= cap.per_request` or `auto_lim >= cap.per_recipient`, with a message naming the token and both cap numbers.
   - `PolicyConfig` itself is unchanged, so loading a legacy policy file with `auto >= cap` at start-up continues to succeed.

## Files changed

- `web/src/capRules.ts` *(new)*: pure helpers (`smallestCapAboveAutoApprove`, `capFloor`, `validateAutoApprove`, `capRuleError`, `capRuleErrors`).
- `web/src/components/SettingsCenter.tsx`: effective slider floor, remounting range inputs on bound/step changes, inline cap refusal messages, draft/blur/Enter auto-approve input, and loaded-violation warning banner.
- `web/src/components/SettingsCenter.css`: styles for `.kibo-token-rule-warn`, `.kibo-cap-field-error`, `.kibo-auto-input-error`, and column layout for `.kibo-token-footer`.
- `web/src/App.tsx`: `capRuleErrors(tokens)` check in `gatherSettings()` and error-first check in `handleSaveSettings()`.
- `src/access_layer/app/session.py`: `bad_setup` guard on save in `apply_page_setup()`.
- `tests/pytest/test_fix86_caps_above_auto_approve.py` *(new)*: 11 pytest tests/pytest covering `auto == cap`, `auto > cap`, partial updates, `auto` just below both caps, `auto` off/absent, unset caps, and legacy start-up policy load.
- `docs/surfaced/FIX86.md` *(new)*: this report.

## How the thumb-position problem is handled

Each cap `<input type="range">` receives a React `key` incorporating its effective `min`, `max`, and `step`:
- Per-request: `key={`${slug}-tx-${txSliderMin}-${txSliderMax}-${txSliderStep}`}`
- Per-recipient: `key={`${slug}-daily-${dailySliderMin}-${dailySliderMax}-${dailySliderStep}`}`

Whenever auto-approve, a slider minimum/maximum, or the step changes (or a cap transitions between unset and set), React remounts the `<input type="range">` DOM element with the fresh `min`, `max`, `step`, and `value` attributes so the browser never draws the thumb from stale bounds. During normal dragging, only `value` changes while `min`, `max`, and `step` stay constant, so the element is not remounted mid-drag. `sliderMax` is guarded with `Math.max(tok.max*Slider, sliderMin)` and `value` is clamped within `[sliderMin, sliderMax]`, ensuring:
- a cap in the middle of the range renders in the middle,
- a cap equal to the floor sits at the far left,
- no slider ever renders with `min > max` or a thumb below `min`.

## Hand checks for the reviewer (browser)

1. **Slider floor = auto-approve (item 1):**
   - Open Settings → Per-Token Caps on `USDC` (`perTxCap = 5000`, `dailyCap = 15000`, `autoSignThreshold = 250`, `step = 250`).
   - Confirm the left bound box on both sliders shows `500 USDC` (next step strictly above `250`) and hovering shows `"Lowest allowed: above the auto-approve amount (double-click to edit slider minimum)"`.
   - Raise `Auto-approve ≤` to `1000` and press Enter; confirm both left bound boxes immediately update to `1250 USDC`.
2. **No stale thumb positions (item 2):**
   - Set `USDC` Per-Request Cap to `25000` (roughly middle of `500..50000`), then change `Auto-approve ≤` from `250` to `2000`, then back to `0`. Confirm the thumb stays near the middle and does not jump to the far left or right.
   - Set Per-Request Cap to `1250` while `Auto-approve ≤` is `1000`; confirm the thumb sits cleanly at the far left.
   - Double-click `maxTxSlider` and change it from `50000` to `10000`; confirm the thumb redraws at the updated relative position.
3. **Dragging / typing a cap (item 3):**
   - With `USDC` `Auto-approve ≤` at `250`, drag the Per-Request slider all the way left; confirm it stops at `500 USDC` (never `250` or below).
   - Double-click the Per-Request Cap value, type `250` (and try `100`), press Enter; confirm the old cap is kept and `"Must be more than the auto-approve amount (250 USDC)"` appears under that slider.
   - Double-click the left bound box (`minTxSlider`), type `50`, press Enter; confirm the effective floor remains `500 USDC` while `Auto-approve ≤` is `250`, and drops to `50 USDC` when `Auto-approve ≤` is lowered to `0`.
4. **Auto-approve input (item 4):**
   - On `USDC` (`perTxCap = 5000`, `dailyCap = 15000`), clear `Auto-approve ≤` and type `250` character by character (`2`, `25`, `250`); confirm it is not rejected mid-typing.
   - Type `5000` (equal to per-request cap) or `20000` (above both caps) and press Enter or blur; confirm the input shows the red error style and `"Auto-approve must be below both caps (per-request 5000, per-recipient 15000 USDC)"`, neither cap is raised, and the last valid auto-approve value is kept.
   - Lower `Auto-approve ≤` to `0` and press Enter; confirm the slider floors drop immediately while both caps stay unchanged.
5. **Already-wrong settings (item 5):**
   - Load a policy file containing e.g. `USDC` with `per_request: "500"`, `per_recipient: "1500"`, `auto_approve_limit: "720"`.
   - Confirm the app starts and loads the policy without silently changing the numbers, the `USDC` card shows the red warning (`"USDC: auto-approve 720 must be below the caps (per-request 500, per-recipient 1500 USDC)"`), and clicking Save is blocked with the Save error banner naming `USDC`.
   - Lower `Auto-approve ≤` below `500` (or raise Per-Request Cap above `720`); confirm the warning disappears and Save succeeds.
6. **Save check & unset tokens (items 6 & 7):**
   - Add or inspect a token with no caps set (`0`); confirm its sliders render as before (`not set`, thumb at far left). Once a cap is set, confirm its floor follows the auto-approve rule.
   - Verify Save sends cleanly when all set caps are strictly above their auto-approve amounts (or when auto-approve is `0`).

## Test results

- **Full pytest suite** (`.venv/Scripts/python.exe -m pytest -q --tb=short`): **2193 passed, 0 failed** in 125.39s (up from 2182 baseline + 11 new tests in `tests/pytest/test_fix86_caps_above_auto_approve.py`).
- **Web frontend build** (`npm --prefix web run build`): **passed** (`tsc --noEmit && vite build`, built in 2.66s).

## Anything not done

- None; all items in `docs/specs/FIX86_caps_above_auto_approve.md` are implemented and verified.
