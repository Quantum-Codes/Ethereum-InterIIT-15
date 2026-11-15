# FIX17: showing the expiry of an allowance that never expires

Team decision, 15 Nov (READ_FIRST question 19). Read `docs/specs/FIX5A_expiry_time_modes.md` and
`docs/specs/FIX5B_time_markers_page.md` first. Surfaced file: `docs/surfaced/FIX17.md`.
You may edit `src/access_layer/core/markers.py`, `src/access_layer/tools/get_permit2_expiry_time.py`,
`src/access_layer/webfetch/validate.py` only if its marker-stripping pattern depends on the digit count,
`tests/`, `web/src/` (the time-marker rendering only), `docs/modules/`, `docs/bridge_protocol.md`.
You cannot run anything. Every Python change gets a test that fails without it; the suite must pass;
the page must build.

## The problem
Permit2 stores an expiry as a uint48. An allowance that "never expires" holds the largest uint48
(281474976710655). The seconds left then have 15 digits, the marker format allows 12, and
`get_permit2_expiry_time(..., 'yes')` fails with `expiry_out_of_range`.

## The change
1. The shared marker format allows up to 15 digits: `^<:(days_until|date_from_now):(-?[0-9]{1,15})>$`,
   in the one shared place in `core/markers.py`, and the same in the page's pattern. `'yes'` no longer
   raises `expiry_out_of_range` for any uint48 expiry; remove that error code if nothing else can
   raise it, otherwise keep it for values that still do not fit.
2. Page rendering, in `renderTimeMarkers`: when the moment is more than 36,500 days (100 years) in the
   FUTURE, both marker kinds render as the plain text `does not expire`, with no date. Compute this
   from the seconds value alone, before building a `Date`, so an out-of-range date is never created.
   Everything else is unchanged ("expired (never set)" for more than 3,650 days in the past stays).
3. `display = 'no'` is unchanged: it already returns the large integer.
4. Tests: the tool returns a 15-digit marker for the largest uint48 and for a normal 30-day expiry; the
   marker builder and parser accept 15 digits and reject 16. For the page there is no test runner:
   state in your report the exact inputs and expected outputs you reasoned through for
   `<:days_until:281474975000000>`, `<:date_from_now:281474975000000>`, a value of exactly 36,500 days,
   36,500 days plus one second, and a normal 3-day value.
5. Update the docs that state the 12-digit limit.

## When you finish
Files changed, tests added, the page cases you reasoned through, anything not done with the reason.
