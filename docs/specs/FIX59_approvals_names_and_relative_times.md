# FIX59: names in the "list approvals" answer, and relative times ("3 hours ago") on the page

Repository: `D:\Code\0 InterIIT Ethereum\code` (branch `main`). Read `AGENTS.md` first. Code freeze is end of
**2 Dec 2026**; this must land before it.

**Other work in the same folder at the same time:**
- FIX57 edits `src/access_layer/dag/executor.py` and `dag/preview_state.py` (gas fee). Do not touch them.
- FIX58 edits `web/src/` (run timeline, banners, reader setting) and small parts of `app/session.py` /
  `bridge/server.py`. You will need `web/src/state.ts` and maybe `web/src/components/ActivityLog.tsx`: make small,
  local edits only, re-read each file right before each edit, and never rewrite large blocks. Do not edit
  `RunTimeline.tsx`.

## 1. "List approvals" still shows raw addresses (team lead, after FIX56)

Team lead: "list approvals name tool still didn't work. It showed raw addresses still and no name anywhere."

Path: `tools/list_approvals.py` → `core/approval_record.py` `describe_entries` (one line per entry:
`"<UTC time>: <kind> to <label> (<spender>), <amount> <token>, ..."`) → `app/messages.py`
`_format_list_approvals_text` (FIX56: replaces `label (0x…)` and bare addresses through `DisplayNames`) → chat bubble;
the result window (`web/src/components/ResultPanel.tsx`, the "Output" row) shows `row.output`, the RAW tool output,
through `annotateAddressesWithNames` with the page's `displayNames` map.

Find out, by reproducing with a test (a record with an approval to Uniswap V2 router, to an address-book contact and
to an unknown address), exactly where the raw addresses come through: the chat bubble, the result window, the
activity log, or the plan/answer text. Likely causes to check: the regexes in `messages.py` not matching the
`describe_entries` format (e.g. the label is an internal key like `uniswap_v2_router`, or the address case), known
contracts (Uniswap, SushiSwap, Aave, Permit2) not being in the `DisplayNames` lookup or in the page's `displayNames`
map, and the result window using raw output. Fix it so that **everywhere** the approvals list is shown:
- a known contract shows its name next to the short address: "Uniswap V2 (0x7a25…488D)";
- an address-book contact shows "Alice (0x7099…79C8)";
- an unknown address shows the short address only;
- exact, case-insensitive match only (FIX48/FIX56 house rule); the address is always kept next to the name.

## 2. Relative times on the page

Team lead: "the timestamps on the frontend should be converted to 'x days/hours ago' tags."

- The approvals list prints absolute UTC times (`describe_entries`, `"%Y-%m-%d %H:%M UTC"`). Emit a time marker
  instead and let the page render it relative to now, like the existing expiry markers: the page already renders
  `<:days_until:SECONDS>` and `<:date_from_now:SECONDS>` (`web/src/state.ts` `TIME_MARKER_RE`, `renderTimeMarkers`;
  backend `core/markers.py`). Add a marker kind for a past moment (e.g. `<:ago:SECONDS>` with seconds since the event,
  or an absolute timestamp marker), rendered as "just now" / "5 minutes ago" / "3 hours ago" / "2 days ago", with the
  exact local date and time in a tooltip or in brackets (keep it readable). Keep the marker parsing strict (digits
  only) like the existing ones.
- Other user-facing timestamps on the page (activity log "Date & Time" column in `ActivityLog.tsx`, approvals list,
  any "at 14:22" style time in chat bubbles): show the relative form, with the exact time available on hover
  (`title=`). Do not change timestamps inside the raw/technical details views (transaction raw JSON, run records).
- Relative labels must refresh while the page is open (e.g. re-render every 30-60 s) or be computed at render time
  from a stored absolute time; do not freeze "just now".

## Tests

- Python: `describe_entries` emits the marker; `_format_list_approvals_text` (or wherever the fix lands) turns the
  three kinds of spender into the right names; unknown and one-character-different addresses get no name.
- Web: no unit-test runner; keep the relative-time formatting in a small pure function in `state.ts` and describe the
  cases you checked (0 s, 59 s, 2 min, 3 h, 26 h, 5 days, future value).

## Checks (from `code/`), all must pass

```
.venv/Scripts/python.exe -m pytest -q --tb=short
npm --prefix web run build
```

Known failures that are not regressions: `tests/pytest/test_oa_tickets.py` (2), 2 Helios tests. A failing test about gas
fees (FIX57) or the timeline / banners / reader setting (FIX58) may be theirs: say so instead of fixing it.

## Rules

- **Allowed commands:** the checks above and reading files. **Forbidden:** git, installs, network, deleting files.
- Do not edit `examples/send_eth/policy.json`, `docs/report_evidence/`, `docs/external_audits/`,
  `docs/SUBMISSION_REMAINING.md`, `dag/executor.py`, `dag/preview_state.py`, `RunTimeline.tsx`.
- **Failure log:** append one line to `evidence/FAILURE_LOG.md` for the approvals-names bug (next free FL id after the
  highest in the file; re-read right before appending; others edit it too), fixed by FIX59.
- **Report:** `docs/surfaced/FIX59.md`: where the raw addresses came from (each path), the fix, the marker format,
  every place now showing relative time, tests, check results, anything not done.
