# FIX46: every output in plain, friendly words, with names instead of raw values

Repository: `D:\Code\0 InterIIT Ethereum\code` (branch `main`). Read `AGENTS.md` first. Code freeze is the end of
1 Dec 2026; this must land before it. Written 30 Nov 2026 from the team lead's request.

## Context

The app turns a user's request into a plan of steps (balance reads, sends, swaps, approvals, web search,
document reading) and shows the results on the page. The users are NOT technical. Team lead, 30 Nov:

- "on every output, it should map back all the raw values and addresses to names and stuff if available so
  its more human readable"
- "all the output constructions are too robotic. it should be a bit human and conversational since
  non-technical users using this should understand"

The chat messages come from `src/access_layer/app/messages.py` (`build_messages`, `_build_signing_message`,
`_build_answer_message`; rules in `docs/specs/FIX39_chat_messages_and_answers.md` and FIX40's `show` flag).
Some name mapping already exists (`_recipient_display`, `_spender_display`, `_book_by_addr`, ENS names), but
other places still show raw addresses, raw numbers, error codes and stiff sentences ("Calculated: 12.5",
"Not sent: insufficient_balance.", "From Document 1: ...", "<spender> may spend 20 USDC of yours").

## What to build

1. **Sweep every place the user reads a value.** At least: chat messages (`app/messages.py`), the result panel
   (`web/src/components/ResultPanel.tsx`), preview cards (`PreviewCards.tsx`), the plan view and its node
   tooltips (`PlanView.tsx`), the run timeline and activity log (`RunTimeline.tsx`, `ActivityLog.tsx`),
   question cards (`QuestionCard.tsx`), the transaction tracking panel (`TxTrackingPanel.tsx`), and error
   texts sent to the page (`app/session.py`, `web/src/bridge.ts`). List what you found in the report.
2. **One name lookup, used everywhere** (Python side, e.g. `app/display_names.py`; pass the results to the page
   rather than duplicating the logic in TypeScript where possible). For an address, in this order:
   the address book contact name for the wallet's network; the user's own wallet ("your wallet"); a known
   contract from settings (exchange labels such as "Uniswap V2", Permit2, Aave V3, the Universal Router, token
   contracts -> their symbol); an ENS name that came from the user's own text or a resolve in this run; else
   the short form `0x1234…abcd`. Exact, case-insensitive match only: never a "close" match.
   Tokens: symbol ("USDC"), never the contract address. Amounts: the existing `format_amount` (no
   `1.000000000000000000`, no raw wei); large allowances ("max uint") say "unlimited". Times: readable
   local dates ("3 Dec, 14:05"), not unix seconds. Chain ids: "Sepolia test network", "local test chain
   (Anvil)". Transaction hashes: short form plus the explorer link where one already exists.
3. **Safety rule for anything that is signed or approved.** On the approval card and every preview of a
   signing step, a name is shown NEXT TO the address, never instead of it ("Alice (0x7099…79C8)"), because the
   user must be able to check where money goes and an address-book name can be wrong. Do not change what the
   approval card decodes, only how it is labelled. Untrusted text (web and document answers) keeps its
   "from the web" / "from your document" marking; do not rewrite or reword that text, only label it.
4. **Friendlier sentences.** Rewrite the templates as short, warm, plain-English sentences a non-technical
   person understands, no jargon or codes. Examples of the tone (adjust freely):
   - "Done! I sent 0.01 ETH to Alice (0x7099…79C8)." / preview: "Here's what would happen: I'd send 0.01 ETH to Alice."
   - "You have 1.25 ETH in your wallet."
   - "Uniswap V2 is allowed to spend up to 20 of your USDC." / "... any amount of your USDC (unlimited)."
   - "I swapped 10 USDC for about 0.003 ETH on Uniswap V2."
   - "That works out to 12.5." instead of "Calculated: 12.5"
   - "Here's what I found on the web: ..." / "Your document says: ..."
   - "I didn't send it because you said no." / "I stopped because there isn't enough ETH to cover this and
     the network fee." Map every error code that can reach the page to a plain sentence with what to do next
     (keep the code available in a details line for support, not in the main sentence).
   - "Alice is in your address book (0x7099…79C8)."
   Keep it one or two sentences, no emoji, no exclamation marks except an occasional "Done!", consistent
   wording across the app. Still plain text (no HTML/markdown), still passed through `_scrub`, still cut at
   2,000 characters.
5. **Do not change behaviour.** What runs, what is signed, the policy checks, the FIX39/FIX40 rule of which
   steps get a message, and privacy (messages only go to the page, never into logs or the run record) all stay
   exactly as they are. Names never leave this computer (no new data sent to any model or service).
6. Update `README.md` where it quotes old message texts, and the FIX39 spec examples if tests rely on them.

## Tests to write first

- Name lookup: contact name, own wallet, exchange label, token symbol, ENS from the run, unknown -> short
  address; case-insensitive exact match; a one-character-different address gets NO name.
- Each signing message and its preview: name AND short address present; amounts formatted; "unlimited" for
  max allowances.
- Each answer type (balance, allowance, Permit2 expiry, address book, math, web, document) produces the new
  friendly text with names, and untrusted answers keep their marking and their original wording.
- Every error code that `messages.py` / the session can send to the page has a plain sentence (a test that
  fails if a code has no mapping).
- Existing FIX39/FIX40 tests: update expected strings, keep every behaviour assertion (which steps get messages,
  `show` flag, no messages in logs).

## Checks (from `code/`), all must pass

```
.venv/Scripts/python.exe -m pytest -q --tb=short
npm --prefix web run build
cd evidence/attack_suite_v1 && python harness/run_suite.py --validate && python harness/run_suite.py --out results/scratch
```

Known failures that are not regressions: `tests/pytest/test_oa_tickets.py` (2 tests, Windows file permission check)
and attack cases MAL-006, TAM-008, TAM-009. Anything else turning red is a regression. If attack cases check
message text, update the expected text only, never the expected outcome.

## Rules

- Allowed commands: the three checks above, plus reading files. Forbidden: git, installs, network, deleting
  files. Do not edit `examples/send_eth/policy.json` (the user's uncommitted cap changes). Never put a real key,
  seed phrase or API key in a file. When reading test or source files in Python, use `encoding="utf-8"`.
- Write a short report to `docs/surfaced/FIX46.md`: every place swept, files changed, tests added, before/after
  examples of five messages, the three check results, anything not done.
