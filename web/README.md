# Wallet Bridge Frontend (`web/`) — `SAYit.` Conversational Web3 UI

Persistent reference for the `SAYit.` frontend implementation so design rules, exact hex colors, animations, component architecture, and test contracts are never forgotten across turns.

---

## 1. Mandatory User Visual & UX Rules (23 Nov 2026)
1. **Brand Green (`#00bf63`) — NO Neon / NO Glow**:
   - Use **`#00bf63`** everywhere for primary green (sidebar `#00bf63`, borders `#00bf63`, completed nodes `#00bf63`, buttons `#00bf63` with `#00a857` hover).
   - **Zero glow / neon halos**: No neon greens (`#00e599`, `#00e676`, `#39ff14`, `#4ade80`), no glowing `box-shadow`, and no `text-shadow` glow anywhere.
   - Remove the left gradient border from the sidebar (`App.tsx` / `styles.css`); the sidebar is solid **`#00bf63`** with white text/icons and a `#292929` `SETTINGS` strip.
2. **Rough-Textured `#292929` Chat Window**:
   - The main chat window background (`.sayit-workspace`, `.sayit-main`, `.sayit-chat-stream`) is **`#292929`** (not black).
   - Overlaid with a non-interactive rough grain texture: an inline SVG `<filter id="sayit-rough-texture">` (`feTurbulence` fractalNoise) layer + CSS micro-grain `repeating-radial-gradient` / `repeating-linear-gradient` over `#292929` (zero external URLs).
3. **White Prompt Box with Black-on-White Circle Buttons (`ComposerPanel.tsx`)**:
   - The prompt input box (`.sayit-composer-dock`) is solid **`#ffffff`** with `#111827` text and flat `3px solid #00bf63` border.
   - Upload (paperclip) and Send (`↑`, `#run-btn`) / Stop (`■`, `#stop-btn`) buttons are **solid `#000000` circles with `#ffffff` icons** inside the white prompt box.
   - `"Providers & Run Options"` lives above the white prompt box (keeping `reader-cloud-warning` strictly before `id="run-btn"`); the RAG Search / `EVM Sim` / `MEV Shield` sub-bar is hidden (`{false ? ...}`) and to be built.
4. **Proper Mechanical Settings Gear Logo**:
   - All Settings icons across `App.tsx`, `LoginGate.tsx`, and `SettingsCenter.tsx` use a true 8-tooth mechanical cogwheel SVG path (not the sun-ray icon).
5. **Auto-Playing Hero Animation Without User Button (`LoginGate.tsx`)**:
   - `HeroTypographyLockup` (`SAY / CHECK / SIGN` block-wipe + `"it."` with `EthDiamond`) **auto-plays on mount and auto-loops every 4.5s** via `setInterval` (`cycleKey`). No `"Replay Block-Wipe Animation"` button exists.
6. **Pannable & Vertically Resizable Graph Explorer (`PlanView.tsx`)**:
   - 2D pointer-drag panning (`pan.x`, `pan.y`, `"Drag to pan"` hint, `"Reset view"` when moved/zoomed).
   - Vertically resizable canvas (`graphHeight` default `150px`, range `110px–560px`) via both header `+ Height` / `- Height` buttons and a bottom `.sayit-graph-resizer` drag handle.
   - Circular DAG nodes (white waiting -> `#00bf63` done).
7. **Temporary 6-Digit Pincode Gate (`LoginGate.tsx`)**:
   - Accepts **any 6-digit numeric pincode** (`/^\d{6}$/`) in the 6 segmented single-digit boxes (memory only).

---

## 2. File Ownership & Component Map
- `web/src/components/EthDiamond.tsx`: Inline 2-polygon Ethereum diamond SVG.
- `web/src/components/LoginGate.tsx`: Auto-playing & auto-looping `SAY / CHECK / SIGN it.` hero (`#00bf63` accents, zero glow, enlarged left-side animation, sharp 90-degree `"it."` bars with thicker white strokes and no left vertical border, thick white center divider, right side with the white heading `"Speak your intent. Inspect the DAG. Sign with confidence."` and left-aligned Oswald black-text `LOGIN` button with reduced border radius), clean `SAYit.` brand-only header (no `"Conversational Web3 Wallet"` subtitle), 6-box PIN modal, 4-dot wave bounce wallet modal after PIN entry.
- `web/src/components/SettingsCenter.tsx`: 6 interactive policy/security modules (`Per-Token Caps`, `AI Model Engine`, `RPC Providers`, `Web Search Tool`, `Feature Flags`), live `<SetupPanel />`, live `<HeaderBar />`, JSON config modal (`#00bf63` palette, cogwheel SVG, zero glow).
- `web/src/App.tsx`: Solid `#00bf63` collapsible sidebar (no left gradient border, `Clear Chat`, active session button, `"What's left the system?"` toggle opening `.sayit-sidebar-egress-box`, footer cogwheel `SETTINGS` button opening the `SettingsCenter` overlay, direct `Disconnect wallet` button when connected), `#292929` rough-textured main workspace (`<svg>` `feTurbulence` filter layer), `SettingsCenter` overlay modal, and chat column (`PlanView` Graph Explorer + chat stream + `ComposerPanel`). (The earlier sticky telemetry bar, `.sayit-chat-left-rail`, `+ New Chat`, and sidebar `SETTINGS` accordion are gone.)
- `web/src/bridge.ts`: WebSocket and `@wagmi/core` controller including `disconnectWallet()` (`@wagmi/core` `disconnect`, clears wallet state and sends `{ type: "hello", address: null }`).
- `web/src/components/HeaderBar.tsx` & `LoginGate.tsx`: Accept optional `onDisconnectWallet` to disconnect directly from Settings/Permissions or the connecting modal.
- `web/src/components/WhatLeftPanel.tsx`: Renders inside `.sayit-sidebar-egress-box` in the sidebar in idle and active/finished states (`useState(false)` default) with `"Save run record"` and egress disclosure records.
- `web/src/components/PlanView.tsx`: `"The Graph Explorer"` with 2D pointer panning, vertical height controls + bottom `.sayit-graph-resizer` handle, circular DAG nodes, zoom (`50%–150%`), and `#run-dag` step details.
- `web/src/components/ComposerPanel.tsx`: White prompt box (`#ffffff`, `3px solid #00bf63`) with black circle / white icon attach & Run/Stop buttons, `"Providers & Run Options"` drawer above the white box, and the hidden/to-be-built RAG/EVM/MEV sub-bar (`{false ? ...}`).
- `web/src/components/RunTimeline.tsx`, `QuestionCard.tsx`, `ResultPanel.tsx`: Dark cards (`#1f1f1f`/`#242424`) with `#00bf63` highlights, zero glow, and all pytest DOM/string contracts intact.
- `web/src/styles.css`: `#00bf63` + `#292929` rough-textured flat theme, zero glow, auto-play keyframes, and all pytest CSS selectors preserved.

---

## 3. Hard Security & Pytest Contracts (DO NOT BREAK)
- Zero `dangerouslySetInnerHTML`, `innerHTML`, `localStorage`, `sessionStorage`, or `https://` URLs/imports.
- Preserve all exact DOM IDs, component strings, `reader-cloud-warning` BEFORE `id="run-btn"` in `ComposerPanel.tsx`, and CSS rules (`.provenance-badge-neutral`, `.result-table` with `overflow-wrap: anywhere`, `.math-node-trigger`, `.math-node-popover`, `.composer-label-row` with `justify-content: space-between`).

---

## 4. Progress Log
- **2026-11-23 19:56**: Phase 2 (`SAYit.`) completed & verified (build passed, 138 + 5 pytest passed, 151 attack cases valid).
- **2026-11-23 20:10**: Documented user refinements (`#00bf63` green, `#292929` rough-textured chat, white prompt box with black-on-white circle buttons, cogwheel gear icon, no left gradient border, pannable & vertically resizable Graph Explorer, auto-looping hero animation without button, zero glow). Launched Hydrogen v2 workers.
- **2026-11-23 20:18**: v2 refinements verified (`tsc --noEmit && vite build` passed in 3.90s; 138 + 5 pytest passed; zero neon/glow/replay button confirmed).
- **2026-11-23 20:23**: Added `disconnectWallet()` across `bridge.ts`, `HeaderBar.tsx`, `LoginGate.tsx`, and `App.tsx`, and moved `"What left this computer"` + `ActivityLog` into a collapsible left rail (`.sayit-chat-left-rail`) on the left side of the chat window (later replaced by `.sayit-sidebar-egress-box` inside the sidebar).
  - `npm --prefix web run build` (`tsc --noEmit && vite build`): passed (`✓ built in 3.64s`).
  - `pytest` on frontend contract suites (`test_bridge.py`, `test_egress.py`, `test_fix31..35.py`, `test_fix37.py`, `test_run_record.py`, `test_screening.py`): **138 passed in 6.87s**.
  - `pytest tests/test_app.py -k "web"`: **5 passed, 53 deselected in 0.97s**.
  - `cd evidence/attack_suite_v1 && ../../.venv/bin/python harness/run_suite.py --validate`: **151 cases loaded, 0 invalid**.
