# FIX77 — Page honesty and demo blockers (red-team F-1, F-2, F-3, H-3) · agy Neon medium

Read `FIX71_78_COMMON.md` first. Worktree `code_fix77`, branch `fix77-page-ui`.
Your files: `web/src/state.ts`, `web/src/resultHeadline.ts`, `web/src/dagDescribe.ts`, `web/src/components/PlanView.tsx`,
`ResultPanel.tsx`, `AddressBookPanel.tsx`, `SetupPanel.tsx`, `NoInternetOverlay.tsx`, `HeaderBar.tsx` (+ its CSS, only for the
offline indicator), `web/src/App.tsx` (only to wire the overlay/indicator state), and in `app/session.py` ONLY
`_parse_address_book_setup`. NOT `web/src/bridge.ts` (FIX75 owns it). Details: `redteam_scratch\findings\F.md`, `H_verified.md` (H-3).

1. **F-1**: only signing-tool rows with no `source` (not document/web) may be parsed as a transaction: guard
   `extractTxResult`/`extractTxFromText` in `normalizeDoneRows` (state.ts ~L2302-2330) and `ResultPanel.tsx` ~L492 with
   `isSigningTool(tool) && !source`; `deriveResultHeadline` `signingRows` (resultHeadline.ts ~L182-189) uses
   `isSigningTool(row.tool)` only; `describeResult` (dagDescribe.ts ~L256-278) takes the tool and runs the tx branch only for
   signing tools (pass it from PlanView). Add a source-contract test (the repo has Python tests that read TS source; follow
   that pattern).
2. **F-2**: contact names: refuse (Python `_parse_address_book_setup` and the page's `validateEntry`) names containing bidi
   controls (U+202A-202E, U+2066-2069), zero-width chars, `0x` followed by hex, or equal (case-insensitive) to a reserved
   label: `you`, `your wallet`, `me`, `myself`, `permit2`, `uniswap`, token symbols. Max length 40.
3. **F-3**: in `SetupPanel.tsx` `SigningPanel.buildDraft` (~L771-796), turning "Ask before every signing" OFF counts as a
   loosening, so the existing confirmation dialog shows.
4. **H-3 (user's requirement)**: `NoInternetOverlay.tsx` gets a "Continue offline" button that dismisses the overlay for the
   session, with one line saying local models, Anvil and the wallet still work offline. **After it is dismissed, a small
   persistent "Offline" indicator (icon + word) must stay visible in the header (HeaderBar) for as long as the browser is
   offline**, and clicking it reopens the overlay's explanation. When the connection comes back, the indicator disappears and
   the dismissal resets (so a later offline period shows the overlay again). Use `navigator.onLine` and the existing
   `online`/`offline` listeners; no network probes.

Run `npm --prefix web run build`. Python tests in `tests/pytest/test_fix77_page_ui.py`.
