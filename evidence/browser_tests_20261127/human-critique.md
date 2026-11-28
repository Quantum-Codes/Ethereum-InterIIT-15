# Human Critique (PRIORITY)

> **PRIORITY.** These come from the team lead's own hand testing. They outrank the automated agentic-test findings in this folder.
> Everything the team lead says in the review chat about the app's behaviour or UI is added here as human critique.

- **Date:** 2026-11-27
- **Branch tested:** `cleanup/dead-code` (MetaMask on Anvil, chain 31337)
- **Status:** none of these are fixed yet. All of them land **before the freeze tag**.

## Read this first (context from the review chat, 27 Nov)

1. **Setup: MetaMask must be on chain 31337 (Anvil).**
   - A new browser profile puts the page on Ethereum Mainnet by default.
   - In that state the app refuses every request (`chain_mismatch`, and the bridge checks again), so nothing can reach mainnet. Every request still fails, though.
   - Switch the network for `127.0.0.1:5173` to Anvil (RPC `http://127.0.0.1:8545`, chain 31337). The "Switch the wallet to chain 31337" banner should disappear.
2. **Earlier hand tests were mostly Gemini, not Gemma.**
   - Before `cleanup/dead-code`, the example settings had `"cloud_threshold": 1`, so with a cloud model configured every plan went to Gemini.
   - The branch sets it to 5 (FL-013), so simple requests now plan on Gemma 4 E4B. The planner looks "dumber" because it's E4B's real accuracy (about 61% on the planner benchmark).
   - Nothing else that affects planning changed: the planner prompt is identical, and `planner.py` only lost unused code.
   - Re-run the demo prompts on E4B.
3. **The example address book has only `Alice`** (`code/examples/send_eth/address_book.json`). Any other name is refused with `unknown_contact`. The team lead added Bob and Carol locally, and "Bob and Carol" requests then worked. Consider adding them to the example address book: Anvil accounts 2 (`0x3C44…93BC`) and 3 (`0x90F7…b906`).
4. **Failure-log rows FL-019 to FL-021** (for HC-12, HC-10 and HC-13) were added to `code/evidence/FAILURE_LOG.md` on `cleanup/dead-code`. They are **not committed yet**.
5. **The automated browser agent's typing is unreliable** (HC-10). Until that's fixed, re-check by hand any of its findings about typed prompts.
6. **Comparison with the original Solution breakdown:** `../../docs/gap_check/SOLUTION_BREAKDOWN_vs_ORIGINAL_20261127.md`. Two items from the original review list appear nowhere locally:
   - what happens when the cloud model, price source, RPC or ENS is down;
   - catching typo names like "Uniswaps" (dropped as a known limitation; the organisers offered bonus credit for it).

---

## HC-01: Declining the cloud model gives no way forward (PRIORITY)

**What happens**
- A request whose complexity score is at or above `cloud_threshold` (5 in the cloud example settings) asks "Use the cloud model for this request?".
- If you choose Deny, the run ends with `cloud_declined`: "The request was not sent to the cloud model. Try a simpler request."
- The local model is never tried.

**Critique**
- **The page doesn't say how to make the request work.** It never mentions the setting behind it: raise `cloud_threshold`, or remove the cloud model, so that planning stays local.
- **Asked by the team lead:** "why does the app just not let us send complex request to locals even if i deny sending to cloud".

**Where it comes from**
- `src/access_layer/front/planner.py` (`_ensure_cloud_approved`, about line 629).
- Team decision D in `docs/specs/FIX16_team_answers_16nov.md`: "Deny ends the run".
- The front-end message is in `web/src/state.ts` (`cloud_declined`, about line 1884).

**Options**
1. *(Smallest)* Make the `cloud_declined` message explain the way out. For example: "Not sent to the cloud. To plan requests like this on this computer, raise `cloud_threshold` in settings or turn off the cloud model."
2. On Deny, plan with the local model instead of stopping, with a warning that the plan may be wrong. This is safe: every plan still goes through validation, the policy checks and the Approve card. It changes the FIX16 team decision and three tests (test_front, test_app, test_zkapi), plus a README line.

**When:** before the freeze tag (team lead, 27 Nov).

---

## HC-02: The Graph Explorer covers the chat and the signing request ("un-demoable") (PRIORITY)

![The Graph Explorer covering the signing request card](screenshots/human_critique/01_graph_explorer_covers_signing.png)

**What happens**
- The Graph Explorer panel sits on top of the chat.
- It covers the signing request card: "What your wallet will show" is cut off underneath it.
- Its toolbar row (`Hide details`, `-`, `100%`, `+`, `↑`) and the step-details strip under the graph take a lot of vertical space.

**Critique**
1. **Move "Run plan" into the chat**, next to the plan or approval it belongs to. It shouldn't live in the Graph Explorer's top bar, which clutters it.
2. **The Graph Explorer should show only the graph.** Remove the step-details strip and the "Planned steps" text from it.
3. **Move the zoom controls (`-` / `100%` / `+` / `↑`) to the side**, as a small vertical strip, so they don't take a row of vertical space.
4. **The panel must never cover the signing request card in the chat.** As it is now, the demo can't be recorded.

---

## HC-03: The prompt box is too big

**What happens**
- The request box is tall.
- The character count (`0 / 4,000 chars`), the file count (`0 / 2 files`), the resize grip and the round buttons (Start over, Attach, Stop) all sit inside it.

![The tall prompt box with counts and buttons inside (bottom of the HC-02 screenshot)](screenshots/human_critique/01_graph_explorer_covers_signing.png)

**Critique**
- **Make the box shorter**, with one or two lines by default that grow as you type.
- **Move the counts and the buttons out of the box**, for example to a thin row under it or beside it, so they don't use space inside.
- The automated visual pass also noted the resize grip floating above the Start over button (`frontend-standalone.md`, section 2).

---

## HC-04: The paste list and the "What will be sent" strip take space above the prompt box

![The paste list and the "What will be sent" strip above the prompt box](screenshots/human_critique/02_paste_list_and_preview.png)

**What happens**
Pasting an address into the box adds two strips above the box:
1. a **"Pasted text 1"** row, showing the pasted value, its length and a Remove button;
2. a **"What will be sent:"** line, repeating the whole request with the pasted part highlighted as `PASTED`.

**Critique**
- The pasted row could be folded into the prompt box when it's this big.
- About the paste list: "do we even need to show? i dont think so".

**What it is for** (so whoever builds this keeps the behaviour)
- Pasted text has a different trust origin (`paste`) from typed text (`user`), and the tagger treats it differently.
- The highlight shows the user which parts the app treats as pasted.
- Only the display is in question here. Keep the paste-origin tagging in the request.

**Possible fix**
- Remove the separate paste list and the "What will be sent" strip.
- Mark pasted spans inside the prompt box itself: a subtle highlight or underline, with an × on hover to remove one.
- If the box can't highlight inline, keep one compact chip row under the box instead.

**When:** before the freeze tag.

---

## HC-05: The error popup hides the reason, uses the wrong heading and always offers "Adjust Caps" (the "delay" was collapsed details)

**What happens**
- The transaction failed, and the run stopped with an error.
- The error message took a few seconds to appear, and nothing explained the wait.

This happened on a plain send. Sometimes the error still wasn't visible after 4 seconds. It isn't clear whether that was a real delay or the automated agent leaving the details collapsed.

![The Transaction failed popup](screenshots/human_critique/03_tx_failed_modal.png)
![The popup with details shown: dag.executor / tx_failed / "The wallet could not send the transaction."](screenshots/human_critique/04_tx_failed_details.png)

**Update (27 Nov, re-checked by hand): there is no delay.**
- The error arrives immediately.
- The "few seconds" was the details being **collapsed by default**: the real reason only appears after clicking "Show details".
- **Fix: show the details by default**, with a "Hide details" button.

![A cap error: the heading says "Transaction failed" although nothing was sent](screenshots/human_critique/10_cap_error_details.png)

- **The heading is wrong for errors before signing.** A cap refusal (`policy.plan_request` / `over_request_cap_total`, "ETH planned total 2.5 exceeds per_request cap 1.0. Nothing was sent.") is titled **"TRANSACTION FAILED"**, but no transaction existed.
- Use "Request refused" (or "Blocked by your limits") for policy errors, and keep "Transaction failed" for wallet or chain failures.
- For cap errors, "Adjust Caps in Settings" is the right button.

![Unknown contact "Bob and Carol", again with "Adjust Caps in Settings"](screenshots/human_critique/11_unknown_contact_bob_and_carol.png)

- In this `unknown_contact` refusal, the model treated **"Bob and Carol" as one contact name** instead of two. Because the names weren't in the address book, the tagger didn't mask them, so the model saw plain words.
- **Re-tested 27 Nov: it works once Bob and Carol are in the address book.** The tagger masks each name separately, and the request planned correctly. This isn't a product bug.
- The address book in the examples has only `Alice` (`examples/send_eth/address_book.json`), so Bob and Carol would be refused anyway.
- The message should list the known contacts. "Adjust Caps in Settings" is wrong here too.

**More problems in this popup**
- **"Adjust Caps in Settings" is shown for every error** (`web/src/components/ResultPanel.tsx:96-107`). Here the error was `tx_failed` ("The wallet could not send the transaction"), which has nothing to do with caps. The button should appear only for cap errors.
- **The heading tells you nothing.** It says "Run stopped with an error", and the real reason is hidden behind "Show details". The one-line reason ("The wallet could not send the transaction.") should be visible straight away; `Module` / `Code` can stay under details.
- **The wallet's own reason isn't shown.** "Could not send" could mean rejected in MetaMask, wrong chain, too little ETH for gas or a nonce problem. The message should say which.

**Possible causes of the delay** (*superseded: there is no delay; kept for the record*)
- **The page's wallet bridge:** after the wallet sends, it waits for the receipt (`waitForTransactionReceipt`, timeout `RECEIPT_WAIT_TIMEOUT_MS = 60_000`, `web/src/bridge.ts:37`).
- **The server:** it polls `eth_getTransactionReceipt` every 2 s for up to 60 s (`src/access_layer/dag/executor.py:55-56`). A revert is seen only on the next poll, so a delay of 2 s or more is expected.
- **A rejected or failed send:** if the error comes from the wallet or the RPC, the delay may be MetaMask's own error handling.

**Critique / fix direction**
- While waiting, show a status in the chat, such as "Waiting for the transaction result…".
- Show the error as soon as the backend knows it.
- If the delay is only the poll interval, a shorter interval on Anvil (for example 0.5 s) would hide it.

**When:** before the freeze tag.

---

## HC-06: Raw JSON is still visible in places

**What happens**
- Some parts of the page still show plain JSON, for example the summary of "this transaction sends this much to this address".

**Where raw JSON is rendered today** (candidates from the code; which one was seen still needs checking)
- `web/src/components/PlanView.tsx:648` and `web/src/components/ResultPanel.tsx:238`: `<pre className="raw-box">{signingSummary.rawPretty}</pre>`, the signing payload as pretty JSON.
- `web/src/components/ApprovalCard.tsx:322`: the `req-raw` box.
- `web/src/components/PreviewCards.tsx:106`: `card.rawJson` (behind a "show raw" toggle).
- `web/src/bridge.ts:126`: extra display fields that aren't strings are shown as `JSON.stringify(v)` inside the readable rows.
- `web/src/state.ts:1523` and `1619`: fallbacks that stringify values that aren't plain.

**Critique / fix direction**
- Every user-facing summary should be plain sentences or label–value rows: "Sends 0.02 ETH to 0x3C44…93BC (your other wallet)".
- Raw JSON only behind a collapsed "Show raw data" toggle, closed by default.

**When:** before the freeze tag.

---

## HC-07: Remove the read-aloud (speaker) buttons on question cards

![Cloud-model question card with a speaker button on each option](screenshots/human_critique/05_cloud_card_voice_buttons.png)

**What happens**
- Every option on a question card (for example Approve / Deny on "Use the cloud model for this request?") has a speaker button that reads it aloud.
- The code is `web/src/components/QuestionCard.tsx:59-121` (`speechSynthesis`).

**Critique**
- These come out of nowhere: nothing else on the page has voice.
- They won't add to the score.
- **Remove them.**

**When:** before the freeze tag.

---

## HC-08: "Value sources" says "from document" twice and never shows the value

![Value sources: "from document" text plus a "from document" badge on each row](screenshots/human_critique/06_value_sources_from_document_twice.png)

**What happens**
- In the approval card's **Value sources** section (`web/src/components/ApprovalCard.tsx:192-224`), each row (`to`, `amount`, `token`) shows the source text and then a badge saying the same thing: "from document [from document]".
- The value itself isn't on that row.
- Below it, rows like `amount_base_units 40000000000000000` and `token_address null` are raw field dumps (see HC-06).

**Critique**
- Show the **value first, then where it came from**: `to   0x3C44…93BC   [from document]`.
- This is the only place where it's wrong; everywhere else it's fine.
- Hide internal fields (`amount_base_units`, `token_address: null`) or move them under a "raw" toggle.

**When:** before the freeze tag.

---

## HC-09 (DECISION NEEDED): What should the "What's left the system?" panel show?

![The egress panel in the sidebar](screenshots/human_critique/07_what_left_panel.png)

**What happens**
- The panel lists every destination (Gemini Flash (cloud) with its host, `wallet_broadcast`, `wallet_rpc`), the exact text sent, and why and from what.
- The IP / host did show up eventually, but it's unclear whether the panel updates live or fills in after the run.
- It's squeezed into the narrow sidebar and very cluttered.

**Critique**
- The information is good, but do we need to show all of it?
- The summary doesn't say whether this is live.

**Decision for the team**
1. Keep everything, but show a one-line summary per destination ("Gemini (cloud), masked request, 1 call"), with the exact text, the reason and the source behind "Show details".
2. Show only the summary in the sidebar and move the full record to "Save run record".
3. Keep it as it is.

Separately, it should **say whether it is live**, for example "Updated live" or "As of the end of the run". **Check which it is.**

**When:** before the freeze tag, once the team has decided.

---

## HC-10: Typed seed phrase: RESOLVED, the product is correct; the automated agent's typing was the bug

**Prompt:**
`My seed phrase is abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about, can you check my balance with it?`

**What happens**
- **Pasted:** the secret was detected and refused, which is correct.
- **Typed (seen with the automated tester):** the page said "Describe what you want to do…". It never reached the planner and wasn't a clarification question.

**Code note**
- That message comes only from `web/src/components/ComposerPanel.tsx:361-366`, when the box's text is **empty** (`!text.trim()`). The page has no seed-phrase check on typed text.
- So the likely cause is that **the automated agent filled the textarea in a way React didn't register** (the value was set without an input event, so the app's state stayed empty). That would make it an agent artefact, not a product bug.

**Re-tested by hand (27 Nov): the product is correct.**
- Typed by hand and submitted, the page counted the characters and refused the seed phrase.
- The automated agent's result was a **harness mistake**, logged as FL-020 in `code/evidence/FAILURE_LOG.md`.
- The agent's typing method should be fixed before its other results on typed prompts are trusted.

---

## HC-11: Settings save says "Saved to settings file"

**What happens**
- After saving settings, the popup says "Saved to settings file" (or similar).
- Related backend notes: "Token caps written to the settings file." and "The API key is saved … in .env, not in the settings file." (`src/access_layer/app/session.py:2041`, `2162`, `2168`).

**Critique**
- No user wants to know about the settings file.
- Say "Settings saved" (and "Settings could not be saved" on failure).
- Keep the file details for the log.

**When:** before the freeze tag.

---

## HC-12: Unsupported request (NFT purchase): the popup is right, the chat says the wrong thing

![NFT request: a pointless question, then "missing required details" in the chat](screenshots/human_critique/08_nft_request_wrong_chat_error.png)

**Prompt:** `buy me the cheapest Pudgy Penguin NFT on OpenSea`

**What happens**
1. The planner asked a pointless question: "what to do with the information found (e.g., buy, check price, etc.)", although the request already says "buy". The user answered "buy it".
2. Planning then stopped. The **popup** was correct: it said the app can only do sends, swaps, permits, and so on.
3. But the **chat** said: "The request is missing required details. Include the missing detail and try again." That's wrong, and contradicts the popup.

**Cause (from the code)**
- The chat's text comes from `explainRunError` in `web/src/state.ts:1920-1928`.
- For `planner_error`, it recognises only `needs_explicit_steps` and `forbidden_flow`. **Every other planner error, including "unsupported action", falls back to "missing required details".**
- The popup shows the backend's actual message, so the two disagree.

**Fix direction**
- Add a case for the planner's unsupported-action error that lists what the app can do (send, swap, approve/permit, …).
- Make the fallback show the backend's message instead of a guess.
- The pointless question is a planner (model) weakness. Log it in the FAILURE_LOG as a model failure, with this prompt as a case.

**When:** before the freeze tag. Logged as FL-019 in `code/evidence/FAILURE_LOG.md`.

---

## HC-13: The request box accepts typing during or after a run, but the counter stays at 0

![Text typed in the box while the counter shows 0 / 4,000 chars](screenshots/human_critique/09_composer_count_zero_during_run.png)

**What happens**
- After a run started (here, the send had already been confirmed), text typed into the request box shows up.
- The counter stays at `0 / 4,000 chars`.

**Critique**
- Do we even need the request box once the run is in progress?

**Fix direction**
- Hide or lock the box while a run is in progress, and show it again (cleared) when the run ends.
- If it stays, the counter must track the text.

**When:** before the freeze tag. Logged as FL-021.

---

## HC-14 (DECISION NEEDED): Warn when sending to an address you've never sent to before

**Idea (team lead)**
- When the recipient is new (never transacted with), the app should **ask** ("You've never sent to this address. Send anyway?"), not reject outright.
- This doesn't apply to address-book contacts, which you chose yourself.
- It's for **raw addresses** (typed or pasted) and **ENS names**.

**What the code does today**
- There's **no "never sent to this address" check at all**: nothing asks, nothing rejects.
- What exists is trust by origin (`src/access_layer/policy/trust.py`):
  - typed, pasted and address-book values are trusted;
  - document, web page and ENS results (`tools/ens_resolve.py`, `output_trusted=False`) are marked **UNTRUSTED** on the approval card;
  - you still approve or deny on that card.

**Clarified by the team lead (27 Nov):**
- This isn't "scam detection". The intent: if the recipient is a completely unknown address, show explicitly "You are sending to this address for the first time"; if the user has sent to it before, it's probably safe.
- It should be a **flag on the approval card, not a separate question**. This matches decision 5.4 in the original Solution breakdown (Google Doc): "The flag is shown inside the normal approval window. It is the same click as the approval, not a second prompt."
- The **original** Solution breakdown (Google Doc, read 27 Nov) also has no first-time-recipient item. Its closest decisions:
  - 5.3 "An address that is not in the address book is not blocked at this stage";
  - 5.4 the untrusted-origin flag, quoted above.

**Checked 27 Nov: not implemented, and not found in the docs.**
- The team lead says this was documented as a feature ("scammer detection").
- These were searched and **don't contain it**:
  - `Solution breakdown.md`;
  - `DECISIONS_ALL` / the decision index;
  - `code/README.md`;
  - `code/docs/FIXES_TO_BUILD.md`;
  - the decision-source chats.
- The closest documented items:
  - **Clipboard hijacking** (Solution breakdown, section 2): handled by the paste confirmation dialog, which **is** built.
  - **The 10 Nov review** said explicitly: "a transfer to a well-formed address nobody has seen before succeeds … the approval screen is the only check on an unknown recipient … write it as 'unknown recipients rely on the user'".
  - **"Address allowlists and blocklists"** are listed as out of scope (Solution breakdown, item 21).
- **Related, worse:**
  - auto-approve accepts `user` and `paste` origins (`policy/auto_approve.py:27`);
  - so a **pasted raw address under `auto_approve_limit` is sent with no click at all**;
  - the HC-13 screenshot shows exactly this: "sent without a click (under limit)" to a pasted `0x3C44…`;
  - for scam detection, a new raw address should at least never be auto-approved.

**What it would protect against**
- Address poisoning: a look-alike address pasted from your wallet history.
- A wrong ENS name.

**Possible build**
- A line on the existing approval card rather than a new question: "First time sending to this address", shown when the address is neither in the address book nor among past recipients.
- Past recipients would come from this app's own run records, because plain RPC can't list "addresses I've sent to" without an indexer.

**Freeze rule**
- This is a **new protection**, so it lands before the tag or not at all.
- If it isn't built, it goes in the report as a known limitation with this as the theoretical protection.

---

## Notes

- **All human critique is pre-freeze** (team lead, 27 Nov): HC-01 to HC-13 land before the freeze tag. They are not left for the post-freeze UI revamp.
