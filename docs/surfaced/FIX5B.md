# Surfaced Design Questions & Observations: FIX5B (`web/`)

## 1. Positive `days_until` with a huge magnitude
- Where: `renderTimeMarkers` in `web/src/state.ts`
- Spec is silent: "expired (never set)" is defined only for zero or negative values over 3,650 days.
- What I did: a positive value of any size is rendered normally ("in 11574074 days (12 Aug 33715, 13:46)"). Only if the resulting date is outside the JavaScript Date range is the marker left as plain text.
- Option: also show "never set" for positive values over 3,650 days.

## 2. `date_from_now` with zero seconds
- Spec says "when it is in the past" prefix "expired on "; the intro says zero or negative means the moment has passed. I treat zero as past ("expired on ...").

## 3. `days_until` with zero or under a minute
- Zero or a magnitude under one minute: "expired less than a minute ago (date)" (negative side) and "in less than a minute (date)" (positive side). The spec gives the positive wording only.

## 4. Fixed locale for date formatting
- Spec fixes the Intl options but not the locale. I used `en-GB` with `hour12: false` so output matches the spec's example "18 Nov 2026, 14:05"; the time zone is the browser's local one.

## 5. Receive timestamp placement
- `receivedAt` (ms) is set in `bridge.ts` when the message arrives (`Date.now()`) and carried in the action payload, so the reducer stays pure. It is stored on `NodeProgress`, `DoneRow` and `QuestionState`.

## 6. Where markers are rendered
- Applied to: plain (no source badge) node output in `PlanView`, plain (no source badge) output in the `ResultPanel` table, and the `QuestionCard` text. Not applied to sourced outputs, errors, approval card text, or the activity log. Because node progress is replaced on each `running` update, `receivedAt` is that update's time.
