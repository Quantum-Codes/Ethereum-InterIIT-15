# FIX17 Surfaced Notes — Never-Expiring Allowance

## Decisions
1. **`expiry_out_of_range` in `get_permit2_expiry_time`**:
   - Permit2 stores expirations as `uint48` (`0 .. 2**48 - 1 = 281474976710655`, 15 digits). With the marker format widened from `{1,12}` to `{1,15}`, any `uint48` expiry succeeds with `display='yes'` under normal wall-clock timestamps (`now_ts >= 0` up to normal Unix epoch ranges).
   - `expiry_out_of_range` is **kept** rather than deleted because `ctx.config["now_ts"]` is an arbitrary `int`; an extreme `now_ts` override (e.g., `-(10**15)` or `10**15`) can still push `left = int(expiration) - now_ts` past 15 digits, causing `build_marker` to reject it.
2. **`webfetch/validate.py` untouched**:
   - Verified `_MARKER_FORM` is `re.compile(r"<:[A-Za-z0-9_]+:[^>]*>")`, which does not constrain digit count, so no change was needed.
3. **Verification constraints**:
   - Shell execution is disabled in FIX17, so `pytest` and the `web/` build were not run directly; unit tests were added/updated in Python and `renderTimeMarkers` edge cases were verified by code inspection.
