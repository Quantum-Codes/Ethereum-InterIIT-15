# Surfaced Design Questions & Observations: FIX7C (`web/`)

## 1. Domain row labels and ordering in `typed_data` preview
- Where: `buildWalletPreview` in `web/src/state.ts`
- Question: Spec asks for one row per field of `typed_data.message` (flattened one level) and the `domain` rows `name`, `verifyingContract`, and `chainId`, without specifying whether `domain` keys should be prefixed (`domain.name`) or whether missing domain keys should be shown.
- What I did for now: Prefixed the domain rows as `domain.name`, `domain.verifyingContract`, and `domain.chainId` (placed after the `message` rows), and skipped any of the three that are `undefined` or `null` in `typed_data.domain`.
- Options: Show bare names (`name`, `verifyingContract`, `chainId`) or place `domain` rows above `message` rows, or show `"(not set)"` when absent.
- Risk if left as is: Low; `domain.` avoids colliding with a `message.name` field, though a wallet popup displays domain fields in its header rather than with a `domain.` prefix.

## 2. Timestamp explanation details (`deadline`, `expiration`, `sigDeadline`)
- Where: `buildWalletPreview` and `formatUnixSecondsExplanation` in `web/src/state.ts`
- Question: Spec does not say whether nested fields like `details.expiration` (Permit2 `PermitSingle`) count as `expiration`, what anchor timestamp to compare against, how to format `< 1 minute`, or how to handle Unix seconds outside JavaScript `Date` range (`> 8.64e12` s).
- What I did for now: Matched on the leaf field name (`deadline`, `expiration`, or `sigDeadline`) so `details.expiration` is explained; anchored relative offsets to `request.receivedAt` (consistent with `renderTimeMarkers`); reused `formatMarkerDate` and `formatMarkerUnits` (`< 60s` renders `in less than a minute`, `<= 0` renders `${date} (already past)`); omitted the explanation when a positive value overflows JS `Date` range.
- Options: Re-evaluate against `Date.now()` on a timer, or display `"never / far in the future"` for values exceeding `Date` range.
- Risk if left as is: Relative minutes/hours drift slightly only if the user leaves the card open for a long time (and the absolute local date/time remains exact).

## 3. Transaction `data` selector and `"Show all"` toggle
- Where: `buildWalletPreview` in `web/src/state.ts`, `ApprovalCard` in `web/src/components/ApprovalCard.tsx`
- Question: Spec asks for the first 10 characters of `data` followed by its byte length, and also says nothing is truncated without a `"Show all"` toggle.
- What I did for now: Rendered the first 10 characters plus `(<N> bytes)` by default, and added a `"Show all"` / `"Show less"` toggle button on the `data` row whenever `data.length > 10` so the full hex payload can be inspected wrapped in monospace without opening `"Show raw request"`. When `data` is missing, defaults to `0x (0 bytes)`.
- Options: Omit `"Show all"` on `data` and rely solely on `"Show raw request"`, or show all `data` by default.
- Risk if left as is: None; satisfies both the selector+length summary and no-unexpandable-truncation rule.

## 4. Hiding the extension pointer after `sendTransaction` resolves
- Where: `handleRequest` in `web/src/bridge.ts`, `ApprovalCard` in `web/src/components/ApprovalCard.tsx`
- Question: For `kind === "transaction"`, `bridge.ts` awaits `sendTransaction` (wallet popup open) and then awaits `waitForTransactionReceipt` (wallet popup already closed, waiting for block confirmation).
- What I did for now: Added `"awaiting_receipt"` phase and `REQUEST_WALLET_SETTLED` action dispatched immediately after `sendTransaction` resolves so the wallet-extension pointer disappears as soon as the wallet promise settles while the card keeps showing `"Transaction submitted; waiting for confirmation..."` until the receipt arrives.
- Options: Keep `"Waiting for your wallet"` and the pointer visible until `waitForTransactionReceipt` finishes.
- Risk if left as is: Very low; more accurate than telling the user to look at the wallet extension after they already confirmed there.

## 5. Build and runtime verification
- Where: `web/src/`
- Question: Could not run `npm run build` or test in a browser with an extension wallet (shell commands are disabled in this package).
- What I did for now: Carefully verified TypeScript types (`strict: true`, `jsx: "react-jsx"`), CSS rules (`prefers-reduced-motion: reduce`), and hard-rule compliance by inspection.
- Options: Orchestrator runs `npm run build` and `pytest tests/pytest/test_bridge.py`, then verifies visually in a browser with a wallet extension and Anvil for both `transaction` and `typed_data` requests (including `auto_approved: true`).
- Risk if left as is: TypeScript compile error or visual layout issue would not be caught until the orchestrator runs `npm run build` and browser checks.
