# FIX77 — Page honesty and demo blockers (F-1, F-2, F-3, H-3)

## Red-team IDs fixed
- **F-1**: Document/web text resembling a transaction receipt can no longer be parsed as a transaction or make the Result headline say "Transaction confirmed".
- **F-2**: Contact names are validated identically in Python and the page (max 40 chars; rejects bidi/control/zero-width chars, `0x`+hex, reserved labels, and NFKC-casefold duplicates).
- **F-3**: Turning "Ask before every signing" off is treated as a loosening and triggers the confirmation dialog on Save.
- **H-3**: `NoInternetOverlay` can be dismissed with "Continue offline" (noting local models, Anvil, and the wallet still work offline); a persistent clickable "Offline" indicator (icon + word) remains visible while offline, reopens the overlay on click, and clears/resets when the browser comes back online.

## What changed
- `web/src/state.ts` (`isSigningTool`, `normalizeDoneRows`): moved/exported `isSigningTool` here to avoid circular imports; guarded `extractTxHash`, `extractTxResult`, and `extractTxFromText` with `isSigningTool(tool) && !source`.
- `web/src/resultHeadline.ts` (`classifySigningRow`, `deriveResultHeadline`): re-exported `isSigningTool` from `./state`; filtered `signingRows` using `isSigningTool(row.tool)` only; guarded fallback `extractTxFromText` with `!row.source`.
- `web/src/dagDescribe.ts` (`describeResult`): added optional `tool?: string` parameter and gated `looksLikeTx` on `Boolean(tool && isSigningTool(tool))`.
- `web/src/components/PlanView.tsx` (`hoverResult`, `cardLiveSubtitle`): passed `extractToolName(step.call)` to `describeResult` and gated `formatSigningOutputSummary` on `isSigningTool(tool) && !step.progress?.source`.
- `web/src/components/ResultPanel.tsx`: guarded `extractTxFromText` and `hash` extraction with `isSigningTool(row.tool) && !row.source`.
- `src/access_layer/app/session.py` (`_parse_address_book_setup`): enforced max length 40, rejected `Cf`/`Cc` Unicode categories (bidi controls U+202A–202E, U+2066–2069, zero-width chars), `0x[0-9a-fA-F]+`, reserved labels (`you`, `your wallet`, `me`, `myself`, `permit2`, `uniswap`, `SPENDER_KEY_LABELS`, `BUILTIN_TOKEN_NAMES`), and NFKC-casefold duplicates.
- `web/src/components/AddressBookPanel.tsx` (`validateEntry`, inputs): mirrored the same rules (including configured `setup.tokens` symbols) and updated input `maxLength` to 40.
- `web/src/components/SetupPanel.tsx` (`SigningPanel.buildDraft`): returned `loosened: askChanged && !askEvery`.
- `web/src/App.tsx` (`gatherSettings`, offline state wiring): propagated `loosened` from `SigningPanel` into `hasLoosening`; wired `browserOffline` and `offlineDismissed` state between `NoInternetOverlay` and `HeaderBar` (resetting dismissal on `online`).
- `web/src/components/NoInternetOverlay.tsx`, `web/src/components/HeaderBar.tsx`, `web/src/components/HeaderBar.css`: added "Continue offline" button and local-mode note, persistent clickable "Offline" indicator (icon + word) in `HeaderBar` and fixed top-right pill when dismissed, using only `navigator.onLine` and `online`/`offline` events (no network probes).

## Tests added
- `tests/pytest/test_fix77_page_ui.py` (39 test cases): source-contract tests for F-1, F-2, F-3, H-3, plus Python unit tests for `_parse_address_book_setup` covering length, bidi/zero-width chars, `0x` hex, reserved labels, and NFKC duplicates.
- No existing tests edited.

## Checks & counts
- `npm --prefix web run build`: succeeded (`tsc --noEmit && vite build`).
- `pytest -q --tb=short -p no:cacheprovider`: **1799 passed** (0 failed).
- Attack suite (`run_suite.py --validate` & `--out results/fix77`): **194 cases loaded, 0 invalid**; **105 pass, 23 known_failure, 66 skipped (`--llm`), 0 fail, 0 error**; all LEG cases pass. (No attack-suite YAML cases map to F-1/F-2/F-3/H-3.) Temporary `results/fix77` deleted.

## Not fixed / Files outside list
- Nothing left unfixed from F-1, F-2, F-3, H-3.
- Files touched outside the spec list: none.
