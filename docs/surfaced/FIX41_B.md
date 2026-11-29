# FIX41 Part B: Web search provider dropdown & egress display

## Files changed

- `web/src/types.ts`: Added `SearchOption` (`id`, `label`, `kind`, `available`, `reason`), `connection.searchOptions` / `connection.searchDefault`, `composer.search`, `EgressSummary.search_label`, `SET_PROVIDER_OPTIONS` search fields, and `SET_COMPOSER_SEARCH` action.
- `web/src/state.ts`: Added `isSearchOptionAvailable` and `pickAvailableSearchId` (preferring an available option, then `searchDefault`, then the first available option), initialized `searchOptions` / `searchDefault` / `composer.search`, handled `SET_PROVIDER_OPTIONS` and `SET_COMPOSER_SEARCH`, normalized `search_label` in `normalizeEgress`, and updated `formatEgressSummaryLine` so `kind === "search"` uses `g.label ?? "web search"`.
- `web/src/bridge.ts`: Parsed `search_options` and `search_default` from `hello` (tolerating their absence), dispatched them in `SET_PROVIDER_OPTIONS`, and included `payload.search` in `sendPrompt` when a search id is selected.
- `web/src/components/ComposerPanel.tsx`: Added `searchOptions`, `selectedSearch`, and `onSearchChange` props; rendered the `Web search:` `<select id="search-select">` next to the `Exchange:` dropdown when `searchOptions.length > 0`; passed `selectedSearch` to `onRun`.
- `web/src/App.tsx`: Wired `searchOptions`, `selectedSearch`, `onSearchChange`, and `PendingPromptSubmission.search` through both `ComposerPanel` instances (`chat` and `settings` modes) and `handleRetryPrompt` / `submitPromptNow`.
- `web/src/components/WhatLeftPanel.tsx`: Added optional `egress.search_label` row in the egress metadata `<dl>` alongside `rpc_label`, `model_label`, `cloud_model_label`, and `exchange_label` (individual search rows already show `rec.label` and `rec.host`).
- `web/src/styles.css`: Added `select option:disabled { color: var(--text-muted); }` so disabled `<option>` items remain visually greyed out.

## How the dropdown and greyed-out options behave

- When `hello` omits `search_options` (or sends an empty array), `searchOptions` stays `[]` and no `Web search:` dropdown is rendered.
- When `search_options` is present, `SET_PROVIDER_OPTIONS` selects the current `composer.search` if still available, otherwise `search_default` if available, otherwise the first available option (falling back to the first option if none are available).
- The `Web search:` `<select id="search-select">` appears next to `Exchange:` in `ComposerPanel.tsx` using the same `.provider-select-group` / `.provider-select` classes.
- Any option with `available === false` is rendered with `disabled` on `<option>` and a parenthesized reason suffix: `reason === "missing_api_key"` displays as `needs TAVILY_API_KEY` for Tavily (or `missing API key` otherwise), and any other `reason` string is shown verbatim (falling back to `unavailable`). Disabled options are styled with `var(--text-muted)`.
- On run submission, the chosen id is sent as `search` in the `prompt` WebSocket message (omitted if unset).

## Build output last line

```
✓ built in 2.15s
```

(`npx tsc --noEmit` in `web` also exited with code 0 and no errors.)

## Anything not done

- No live end-to-end browser/bridge run was executed here since Part A is being built concurrently in another task and network/runtime tests are outside Part B's scope.
