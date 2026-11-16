# Documentation refresh report — 16 Nov 2026

## Files changed

- `../READ_FIRST.html`: refreshed the hand-test status, run instructions, remaining manual checks, benchmark notes, decisions, counts, and dates. Added the three open questions from 16 Nov, moved settled questions under a collapsed group, and updated the ambiguity wording outside protected section E. Section E was left untouched as directed; section 0 now identifies its clarification passage as historical.
- `README.md`: updated the request flow, settings and policy defaults, dependencies, component inventory, tool signatures and authorizations, visibility and failure behavior, resource table, and known limits.
- `../Solution breakdown.md`: retitled the decision block through 16 Nov, added the specified decisions and planted-document finding, and corrected the tool inventory and numbered defaults.
- `docs/DECISIONS_NEEDED.md`: marked supported outcomes settled, including wallet URL/contact/amount rules, page recovery and wallet changes, CSP, hello validation, request timeout, USDT zero-reset, ENS spenders, and custom-token policy context.
- `docs/modules/app.md`: documented current settings, clarification flow, attachment limits and positional labels, reader choice, and egress reporting.
- `docs/modules/bridge.md`: corrected `hello` disconnect and connected-wallet validation details.
- `docs/modules/core.md`: updated token context, origins, and permit policy fields.
- `docs/modules/dag.md`: clarified that the integration check covers rejection of removed `amount_sum`.
- `docs/modules/front.md`: corrected extractor and cloud-confirmation interface descriptions.
- `docs/modules/policy.md`: updated policy verification context and current behavior.
- `docs/modules/tools.md`: corrected expiry-marker behavior and custom-token validation details.
- `docs/modules/web.md`: corrected the attachment page cap.
- `docs/modules/runner.md`: added `max_permit_deadline_seconds` to the policy schema and its validation bounds.
- `docs/modules/webfetch.md`: corrected app/runner callback wiring and documented the `ToolContext` fields used by `websearch`.
- `docs/bridge_protocol.md`, `docs/modules/screening.md`, and `docs/modules/visibility.md` were reviewed and needed no edits.

## READ_FIRST questions moved to Settled

Questions 1, 2, 3, 6, 8–23, 25, 26, 29–31, 33, 36, 46–50, and 52–53 (34 total). Questions 54–56 were added as open; the page now reports 22 open and 34 settled.

In `docs/DECISIONS_NEEDED.md`, entries 15–21, 28, 31–34, 36, and G1 are marked Settled with outcomes.

## Checks

- Pytest final line: `799 passed in 20.58s`.
- Read-first check: `READ_FIRST parses; broken links: []`.

## Could not confirm

- The page build is carried forward from the orchestrator's verified baseline; the briefs allowed only pytest and the READ_FIRST checker, so I did not rerun the build.
- The latest remote push state is not confirmed.
- The listed PDF, live web, ENS, token-fork, cloud UI, and FIX23 hand-test cases remain unverified by hand.
- Protected section E still contains pre-FIX21 clarification wording. It was not edited under the explicit instruction to leave that section untouched; the current behavior and superseding note are stated outside it.
- No other code/document mismatch was found in the reviewed scope.
