# FIX7C: the page is the readable view of what the wallet is about to show

Read `docs/specs/UI1_react_page.md` (hard rules still apply), the section "Team answers, 15 Nov" at the end
of `docs/WORKLOG.md`, everything under `web/src/`, `docs/modules/web.md` and `docs/bridge_protocol.md`.
Surfaced file: `docs/surfaced/FIX7C.md`.
You may edit only files under `web/src/`, `docs/modules/web.md`, and your surfaced file. No new
dependencies. You cannot run anything; the orchestrator runs `npm run build` and sends errors.
Another agent is editing the Python side at the same time. TEAM decision.

## Background
When the user signs typed data (an EIP-2612 permit or a Permit2 permit), the browser wallet popup shows
raw fields: the token as a hex address, the amount in base units (15250000 instead of 15.25 USDC), times
as Unix seconds, the spender as hex. The popup cannot be changed. The team's decision: OUR page is the
readable part, and it points the user to the wallet extension to approve.

## 1. "What your wallet will show" on the approval card
For every signing request, the approval card (before the Approve click, and while it says "Waiting for
your wallet") shows, under the verified summary, a block titled "What your wallet will show":
- For a typed-data request: one row per field of the typed-data `message` (flatten one level of nesting,
  for example `details.token`, `details.amount`), with the field name and the raw value exactly as the
  wallet will display it, rendered as text in a monospace font. Also the `domain` rows `name`,
  `verifyingContract` and `chainId`.
- For a transaction request: `to`, `value` and the first 10 characters of `data` (the function selector)
  followed by the data length in bytes.
- One sentence above the rows: "Your wallet shows these raw values. They mean the same as the summary
  above. If any of them differs from what you see in the wallet, reject it there."
- For fields the page can explain from the request itself WITHOUT any network call and without trusting
  attachment text, add a short plain explanation after the raw value, as text:
  - a field named `deadline`, `expiration` or `sigDeadline` holding a whole number of seconds: the local
    date and time, and "in N minutes/hours/days" (reuse the date helpers behind `renderTimeMarkers`);
    if it is in the past say "already past";
  - nothing else is interpreted (no token symbol or decimal conversion in the page: the verified summary
    above already carries those, computed by the server).
- All of it is plain text built from the raw request. Hard rule 1 applies: no HTML, no links, no
  attribute or style built from these values. Long hex values wrap; nothing is truncated without a
  "Show all" toggle.
- The existing "Show raw request" toggle stays as it is.

## 2. A pointer to the wallet extension
While a request has been handed to the wallet and its promise is unresolved:
- The card shows a clearly visible pointer block: an arrow drawn in CSS pointing up and to the right
  (where browser extension popups open), with the text "Approve or reject in your wallet extension. If no
  window opened, click the wallet's icon in the browser toolbar."
- The arrow has a gentle CSS animation that is disabled under `prefers-reduced-motion` (it stays visible).
- It is text plus shape, never colour alone. It disappears when the wallet promise settles.
- For an auto-approved request the same pointer shows while the wallet is open.

## 3. Nothing else changes
The Approve / Deny flow, the chain-id check, cancel handling and the rule that the page never signs by
itself are unchanged. If a summary line still mentions "Sum of", render it as any other line (the server
is removing that feature in parallel; do not special-case it).

Update `docs/modules/web.md`.

## When you finish
Files changed, entries in the surfaced file, anything not done with the reason.
