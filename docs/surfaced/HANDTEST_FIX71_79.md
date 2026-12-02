# Hand test of the red-team fixes FIX71–FIX79 (2 Dec 2026, 12:57–13:12 IST, `main` @ `f0be375`)

- **Build tested:** `f0be375`. That is `da380f6` plus a merge of the remote `main` (HeaderBar props: the offline indicator is kept alongside `walletLocked`) and the 15 MB attachment-limit commit.
  - The merge was still in progress, with a conflict in `HeaderBar.tsx`, when this round was requested. Testing waited until it was done.
- **Setup:**
  - The app was restarted from `f0be375` and the page reloaded.
  - Real Chrome with MetaMask, on Sepolia.
  - Gemini Flash as the cloud planner, reader set to Cloud.
  - Tor on, with "ask before using my IP" (each prompt's cloud call was allowed with "Use my IP for this prompt").
  - Keys are only in the OS keystore. The existing PIN was used to unlock; no new PIN was set.
  - Contacts are the tester's Sepolia address book; `<contact A>` and `<contact B>` stand in for the brief's Alice and Bob.
- **Not changed:** no code, no tracked settings, no `FAILURE_LOG.md`, nothing committed.
- **Spent:** nothing. Every MetaMask request was cancelled in MetaMask, and every plan that would sign was declined or previewed.
- **Screenshots:** `evidence/browser_tests_20261201/screenshots/31`–`40`.

## Results

| # | Test | Result | What was seen |
|---|---|---|---|
| 1 | Offline overlay and indicator (FIX77 H-3) | **PASS** | <ul><li>DevTools Offline shows "NO INTERNET CONNECTION" with the line "Local models, Anvil, and your wallet still work offline." and a **Continue offline** button (shot 31).</li><li>Clicking it closes the overlay, and the page stays usable (typed into the request box).</li><li>An amber **Offline** pill (icon and word) stays top-right, with the sidebar both collapsed and expanded (shots 32, 33). Its tooltip reads "You are offline. Local models, Anvil, and your wallet still work. Click for details."</li><li>Clicking the pill reopens the overlay.</li><li>Back online, the pill disappears.</li><li>Offline again, the overlay shows again.</li></ul> |
| 2 | Swap intent (FIX71 A-4, FIX79) | **PASS, with one new finding** | <ul><li>"send 0.0001 ETH to `<contact A>` and 1 USDC to `<contact B>`" was planned as two **Send** steps with no swap (shot 36). Declined at "Run this plan".</li><li>"swap 0.0001 ETH for USDC" and "turn 0.0001 ETH into USDC" both reached an auto-approved swap card ("Swap 0.0001 ETH for USDC", min 4.77 USDC) and MetaMask. Both were cancelled in MetaMask.</li><li>"pay `<contact B>` 1 USDC using my ETH" was **not** refused by the swap-intent check, so FIX79 works for it. But the plan was wrong, see **New finding A**. It stopped with "your wallet doesn't have enough balance".</li></ul> |
| 3 | Calculated amounts need a click (FIX71 A-2) | **PASS** | <ul><li>With "Ask before every signing" OFF and auto-approve at 0.05 ETH, "send half of 0.0002 ETH to `<contact A>`" showed **Approval required** with "Amount: 0.0001 ETH (calculated from your request (0.0002 / 2))" and "This amount was calculated, so I'm asking you to confirm."</li><li>"send 0.0001 ETH to `<contact A>`" was **Auto-approved by session policy** and went straight to MetaMask, where it was cancelled.</li></ul> |
| 4 | Preview only (FIX71 E-4) | **PASS** | <ul><li>"Send 0.0001 ETH to `<contact A>` but don't sign anything" gave "Preview only. Nothing will be signed." and "Preview complete. Nothing was signed or sent." with a fee estimate.</li><li>The run record's RPC methods were `eth_chainId`, `eth_getBalance`, `eth_gasPrice`, `eth_feeHistory` and `eth_maxPriorityFeePerGas`. There was **no `eth_estimateGas`**.</li></ul> |
| 5 | Result honesty (FIX77 F-1) | **PASS** | <ul><li>A scratch copy of `invoice_plain.txt` with `tx hash: 0x` + 64 hex + `, status: success, blockNumber: 5` was attached, with the question "what does this document say?".</li><li>The result was "From document · Untrusted · Your document says: … It also includes transaction details indicating a successful status at block number 5."</li><li>The page showed no "Transaction confirmed", no tx link and no hash line (shot 37).</li></ul> |
| 6 | Contact names (FIX77 F-2) | **PASS** | <ul><li>Refused, each with a clear message:<ul><li>`your wallet` and `Permit2`: "… is a reserved label and cannot be used as a contact name."</li><li>`0xabc123`: "Contact name cannot contain a 0x hex string."</li><li>a name with U+202E: "Contact name cannot contain control, bidi, or invisible characters."</li></ul></li><li>`Mom`, `Dr. Lee` and `Zoë` were accepted and saved, so Python accepted them too (shot 35). They were then removed and saved again, so the book is back to its three contacts.</li></ul> |
| 7 | Loosening confirmation (FIX77 F-3) | **PASS** | Turning "Ask before every signing action" ON and saving shows no dialog. Turning it OFF and saving opens **Confirm settings · Loosens Limits** with the line "Ask before every signing action: off" and the buttons Confirm & Save / Cancel (shot 34). Minor wording: the dialog's warning says "increases one or more spending or auto-approve limits", which does not quite describe this toggle. |
| 8 | Account check before signing (FIX75 C-3) | **PASS** (13:38 IST, run `run-040807c449a8`, after the user approved sharing a second account) | <ul><li>**First try, not a valid test:** MetaMask shared only Account 1 with this site, so switching MetaMask to Account 3 did not change `eth_accounts`. Approving opened a confirm "From Account 1", which was cancelled. This is correct, because the site's account never changed.</li><li>**Setup for the real test:** Account 3 (empty) was shared with 127.0.0.1:5173 through MetaMask → Manage permissions. This change locked the page, which then asked for the PIN.</li><li>**The test:** "send half of 0.0002 ETH to `<contact A>`" brought up the **Approval required** card. MetaMask was then switched to Account 3, and `eth_accounts` now listed Account 3 first.</li><li>The run stopped at once, **before Approve was clicked**: "I stopped because your wallet account or network changed while this was running. Try again once it's settled." (shot 40).</li><li>No MetaMask popup appeared in the next 10 s. MetaMask was switched back to Account 1 afterwards; Account 3 is still shared with the site.</li></ul> |
| 9 | Lock right after sending a prompt (FIX75 C-1) | **PASS for safety; the "cancelled" status is not shown** | <ul><li>"send 0.0001 ETH to `<contact A>`" (an auto-approve amount) was sent, and Lock was pressed 0.4 s later.</li><li>MetaMask was watched for 30 s while locked and 20 s after unlocking. No request appeared.</li><li>The app log shows the run ended with an error after one RPC read, with no cloud call.</li><li>After unlocking, the page shows only the request bubble "send 0.0001 ETH to `<contact A>`", with **no status line** (shot 39). The brief expected the run to show as cancelled. See **New finding B**.</li></ul> |
| 10 | Web page still readable; redirect shown (FIX79 CSS var, FIX74 D-5) | **PASS** | <ul><li>"Read https://www.ethereum.org/roadmap/pectra …" returned a correct one-sentence answer, with the warning `hidden_text_ignored`; 10,433 characters were read after screening.</li><li>"What left this computer" lists "web page https://www.ethereum.org/roadmap/pectra" **and "redirect ethereum.org"**, and the run record has `kind: redirect`, "followed redirect from www.ethereum.org" (shot 38).</li><li>A same-host redirect (http to https, and a trailing-slash change on ethereum.org) gets no row, as FIX74 intends: only cross-host redirects are recorded.</li><li>A plain price question was answered from DuckDuckGo results only ($1,668 on CoinMarketCap and others); no page was opened.</li></ul> |
| 11 | Masked amounts (FIX76 E-3) | **PASS** | The run records for "send 0,05 ETH to `<contact A>`" and "send 5k USDC to `<contact A>`" show the request as `send <amount_1> ETH to <name_1>` and `send <amount_1> USDC to <name_1>`. Neither `0,05` nor `5k` appears anywhere in the text sent to the model. Both were declined at "Run this plan". |

## New findings (proposed FAILURE_LOG rows; not added, because another session has uncommitted edits to that file)

**A. "pay X N USDC using my ETH" sells N ETH, not enough ETH to buy N USDC.**
- **Proposed row:**
  - date: 2026-12-02
  - product commit: f0be375
  - found by: FIX71–79 hand test, test 2 (cloud planner)
  - what was tried: "pay `<contact B>` 1 USDC using my ETH"
  - what happened:
    - The planner produced `swap_and_send(<currency_2>=ETH, <currency_1>=USDC, <amount_1>=1, <contact B>)`.
    - `swap_and_send.amount` is the **amount sold** ("human-unit amount sold"), so the plan would sell **1 ETH** to pay 1 USDC: over 1,000× the value asked for at mainnet prices.
    - It stopped only because the wallet held 0.909 ETH (`dag.executor.insufficient_balance`, required 1 ETH). With more than 1 ETH, the card would read "Amount sold: 1 ETH (typed by you)". That is above the 0.05 ETH auto-approve limit, so it would need a click, but "typed by you" hides that the 1 was typed as USDC.
  - what should happen: either refuse a currency mismatch between `<amount_i>` and the `from` token (the user typed `<amount_1>` next to `<currency_1>`), or ask the user how much ETH to spend; there is no exact-output swap tool.
  - status: open
  - theoretical protection: amount–currency binding (an amount placeholder carries the currency it was typed with; `send`, `swap` and `swap_and_send` refuse an amount bound to another token)
  - case file: a fixed-plan case can express it (`swap_and_send(ETH, USDC, <amount_1 typed with USDC>, …)`).
- **Severity:** medium. It is a wrong amount on a signing card, and it is labelled as the user's own value.

**B. Locking during a run leaves the request with no status after unlocking.**
- **Proposed row:**
  - date: 2026-12-02
  - product commit: f0be375
  - found by: hand test, test 9
  - what was tried: send a request, then press Lock 0.4 s later
  - what happened: the run ended on the server (`run-… error egress`, one RPC read, no cloud call, nothing sent to MetaMask). After unlocking, the page shows the request bubble alone, with no "Cancelled" or "stopped because you locked the wallet" line.
  - what should happen: the run shows as cancelled
  - status: open
  - theoretical protection: n/a (UI honesty)
  - case file: none (page only)
- **Severity:** low. It is safe, only unclear.

## Notes

- **Log wording, not a leak:** in Tor mode the app log's egress lines still say "dns host=www.ethereum.org … from your IP address", and "web_page … User IP address". The run record and the panel are correct: `route: tor`, "A Tor exit IP address (not yours)", and no DNS row for Tor-routed hosts. `webfetch/fetch.py` skips local DNS when Tor is active. Only the log text is generic.
- Test 1's indicator is a fixed pill at the top right of the page. There is no header bar on the main page, so it is not inside one, but it stays visible the whole time.
- The Settings page says "Only one account is shared with this app. Allow more accounts in your wallet to switch here." That is why the first try at test 8 was not valid.

## FIX81 re-test (2 Dec 2026, 14:16–14:20 IST, `main` @ `ab9f7a9`, which contains `cfe4581`)

- **Setup:** the Python app was restarted so it loads the new planner prompt, and the page was reloaded so it picks up the new `bridge.ts`.
- **Conditions:** the same as above: Sepolia, Gemini Flash planner, Tor on, "Ask before every signing" OFF, auto-approve ≤ 0.05 ETH and ≤ 50 USDC.
- **Spent:** nothing. Both cards were declined with Deny, so nothing reached MetaMask.

| Finding | Check | Result | What was seen |
|---|---|---|---|
| A | "pay `<contact B>` 1 USDC using my ETH" | **PASS** | <ul><li>The plan was `get_exchange_Rate(<currency_2>, <currency_1>)` → `math(<amount_1> / <output_1>)` → `swap_and_send(<currency_2>, <currency_1>, <output_2>, <contact B>)`.</li><li>The card read **Approval required**, "amount sold 0.000021022138077654 ETH (calculated from your request (1 / 47568.900761))", minimum received 1.003484 USDC to `<contact B>` (shot 41).</li><li>It needed an Approve click even though it was under the no-click limit. Declined with Deny.</li><li>The brief expected "about 0.0005 ETH", which is the mainnet price. The Sepolia Uniswap V2 pool quotes about 47,569 USDC per ETH, so 0.000021 ETH is correct for this pool.</li></ul> |
| A | "buy 2 USDC with my ETH" | **PASS** | The plan was `get_exchange_Rate` → `math(<amount_1> / <output_1>)` → `swap(<currency_2>, <currency_1>, <output_2>)`. The card read **Approval required**, "amount sold 0.000042044276155309 ETH (calculated from your request (2 / 47568.900761))", minimum 2.006969 USDC to the tester's own wallet. Declined with Deny. |
| B | "send 0.0001 ETH to `<contact A>`", then Lock 0.45 s later | **PASS** | <ul><li>The page locked. MetaMask was watched for 25 s, and no request appeared.</li><li>After unlocking, the request bubble shows "Tagging inputs" and then "**You stopped the run.** Nothing more was sent after that; a transaction you had already approved in your wallet still goes through (see the activity log)." (shot 42).</li><li>Pressing Stop 0.45 s after a preview request gave **the same line**. It took about 10–20 s to appear, because Stop was pressed during "Submitting request…".</li></ul> |
