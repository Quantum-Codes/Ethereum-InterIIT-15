# FIX5B: the page renders time markers

Read `docs/specs/UI1_react_page.md` (hard rules still apply), everything under `web/src/`, and
`docs/modules/web.md`. Surfaced file: `docs/surfaced/FIX5B.md`.
You may edit only files under `web/src/`, `docs/modules/web.md`, and your surfaced file. No new
dependencies. You cannot run anything; the orchestrator runs `npm run build` and sends errors.
Another agent is editing the Python side at the same time. TEAM ruling of 15 Nov.

## What arrives
A tool output shown to the user may now contain a time marker, a duration in seconds counted from the
moment the tool ran (signed; zero or negative means the moment has passed):
- `<:days_until:SECONDS>`
- `<:date_from_now:SECONDS>`
Exact grammar: `<:(days_until|date_from_now):(-?[0-9]{1,12})>`. Markers can appear as a whole node output,
inside the final result table from `done`, and inside the text of a question card.

## What to do
1. One pure function in `state.ts` (or a new small module), `renderTimeMarkers(text: string, baseMs:
   number): string`, that replaces every well-formed marker and leaves all other text untouched:
   - `days_until`, positive: "in 3 days" / "in 5 hours" / "in 12 minutes" / "in less than a minute"
     (largest unit that gives at least 1, rounded down; singular forms "1 day", "1 hour", "1 minute"),
     followed by the date in brackets, for example "in 3 days (18 Nov 2026, 14:05)".
   - `days_until`, zero or negative: "expired 2 days ago (12 Nov 2026, 09:30)", same unit rule; when the
     magnitude is over 3,650 days say "expired (never set)" with no date.
   - `date_from_now`: the date and time only, "18 Nov 2026, 14:05"; when it is in the past, prefix
     "expired on ".
   - Dates are computed as `baseMs + SECONDS * 1000` and formatted in the browser's local time zone with
     `Intl.DateTimeFormat` (fixed options: day numeric, month short, year numeric, hour and minute
     2-digit). `baseMs` is the time the page RECEIVED the message that carried the text (store that
     timestamp with the node output / result / question in reducer state; do not use the time of
     rendering, or a figure would drift while the user reads it).
   - Anything that looks like a marker but does not match the grammar exactly is left as plain text.
2. Use it wherever those three kinds of text are displayed. The result is rendered as TEXT (hard rule 1):
   no HTML, no element or attribute built from the marker.
3. Do NOT apply it to text that carries a source badge ("from document", "from the web"), to approval
   summary lines, to error messages or to the activity log. Only trusted tool outputs and questions.
4. Plan view: the call text of a step may show `get_permit2_expiry_time(..., 'yes')`; nothing to do
   there beyond what exists.
5. Update `docs/modules/web.md`.

## When you finish
Files changed, entries in the surfaced file, anything not done with the reason.
