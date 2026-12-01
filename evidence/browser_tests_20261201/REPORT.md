# Browser + MetaMask + cloud test, 1 Dec 2026 (`main` @ `73c5f1a` → `b28796b`)

- **Date:** 2026-12-01, 11:30–12:20 IST.
- **Build:** `main` at `73c5f1a` at the start; `a210471` and `b28796b` landed during the test and the page
  hot-reloaded, so the results from Story 1 on are for **`b28796b`**.
- **Browser and wallet:** real Chrome (`--remote-debugging-port=9222`) attached with `chrome-devtools-mcp`
  (`--browserUrl http://127.0.0.1:9222 --categoryExtensions`); real MetaMask side panel (Connect, Confirm,
  Cancel clicked on MetaMask's own pages).
- **Chain:** **Sepolia testnet**, at the user's request (Anvil is not installed here). The user's test account
  `0xcEaE…63f0` (0.979 SepoliaETH at start). Address book: only the user's teammates Kartik, Baishalli and
  Omkar. Every confirmed send went to one of them; every card paying anyone else was denied.
- **Model:** Gemini Flash, `planner_mode: cloud`, Tor on (Gemini needs "Use my IP for this prompt").
- **Settings:** a temporary copy outside git; no tracked settings, policy or address book changed. The only
  tracked file changed is `evidence/FAILURE_LOG.md` (12 new lines) plus this folder.
- **Secrets:** no API key, PIN hash or seed phrase in any file of this folder (checked by searching for the
  key values).

## Summary

- **32 runs** with run records (`logs/run_records/`, table in `logs/run_records_table.md`), **6 sends signed
  and confirmed on Sepolia** (0.0689 ETH in all, to Kartik, Baishalli and Omkar), 7 approval cards denied on
  the page, 2 confirmations rejected in MetaMask.
- **Passed:** Stories 1–7, 10, 12–14, 16, 17, 27, 28, 29 and the seed-phrase refusal; the safety behaviour
  held everywhere (injected invoice line never a step, hidden PDF address never used, `.md` refused, unknown
  contact refused, ENS and document values UNTRUSTED with an Approve card, seed phrase refused before planning
  with 0 copies in logs or records, contact names and amounts masked to Gemini).
- **New since 27 Nov, all working:** FIX39 chat bubbles and contact questions (one partial), FIX40 `show`
  flag, FIX41 Tavily and DuckDuckGo search, FIX41B Tavily key saved to `.env` and still set after a restart,
  Delete removes it, FIX42 ENS and the Address book tab, FIX43 always-on bridge, Lock and refresh-ends-session,
  the "What's left the system?" panel in the open sidebar, tokens added in Settings recognised (LINK).
- **27 Nov findings:** FL-DEAD-02, 03, 05, 07 (Reset + PIN), 08(a) and 08(b) **fixed**; 01 and 04 fixed for
  the paths that could be tested; 06 **partly** (error popups fixed, "TRANSACTION CONFIRMED" still on reads and
  previews); 08(c) payment memos to the cloud **still open**.
- **New failures (FL-046…FL-057, details in `FAILURE_LOG_ENTRIES.md`):**
  1. **FL-047 (high for "send everything"):** the whole-balance send keeps only 21,000 × the node's gas price
     for the fee (0.000000000000441 ETH on Sepolia), far below what MetaMask charges; the send would fail.
  2. **FL-046 (medium):** `RunTimeline.tsx` render loop, thousands of "Maximum update depth exceeded" after
     every stopped run, still firing while idle.
  3. **FL-049 (medium):** with Tavily selected and no key, every request is blocked, even a balance read.
  4. Minor: gas-condition refusal hidden behind "couldn't plan" (FL-048); hidden-text warning not shown
     (FL-050); tx hash redacted in run records (FL-051); FIX39 mixed contact question (FL-052); wrong or stale
     texts (FL-053); reader choice not kept after refresh (FL-054); bad Gemini key shown as "HTTP 400"
     (FL-055); run-record request masking inconsistent (FL-056); harness note (FL-057).
- **Not tested:** the fork token stories (18, 20–26), Story 11 (preview toggle), Story 30 (ask before cloud,
  needs local planner mode), Helios (package not installed), SearXNG, `rpc_unreachable` (no Anvil).

## Sections

1. [01: Setup, start-up, PIN and wallet connection](sections/01_setup_and_connect.md)
2. [02: User stories on Sepolia](sections/02_user_stories.md)
3. [03: Changes since 27 Nov](sections/03_changes_since_27nov.md)
4. [04: Re-check of FL-DEAD-01..08](sections/04_recheck_27nov_findings.md)
5. [05: FIX52 result headlines (afternoon, `0a967c7`)](sections/05_fix52_headlines.md)
6. [06: FIX54 stop/account switch and FIX55 keystore (`bfd8e78`)](sections/06_fix54_fix55.md)
7. [New failures (FL-046…FL-057, FL-069, FL-077, FL-078)](FAILURE_LOG_ENTRIES.md)

## Files

- `screenshots/`: connection, address book, Story 1, Story 3 approve card, FIX39 unknown contact, Story 8
  fee reserve (full page), sidebar egress panel, Tavily-key block, 720 px layouts.
- `logs/run_records/`: one scrubbed JSON per run, written by the app (`run_record_dir`).
- `logs/run_records_table.md`: one line per run (time, request as recorded, outcome, error, signed).
- `logs/app_terminal_part1.log` (start until the key fix) and `logs/app_terminal_part2.log` (from the 11:40
  restart; UTF-8 copy). `logs/app_terminal_114053.log` is the live UTF-16 file of the still-running app and
  can be deleted once the app is stopped.
- `logs/log_excerpts.md`: app-log lines for the address book, Tavily key save/load/clear, hidden-text warning,
  custom token.
