# Run records, 1 Dec 2026 (UTC times; local = UTC+5:30)

One line per run record the app wrote (`run_records/`). Requests are as recorded (names, amounts and addresses masked where the app masks them).

| UTC | run id | request (as recorded) | outcome | error code / message | signed | warnings |
|---|---|---|---|---|---|---|
| 06:03:45 | run-f33ef6e85308 | How much ETH do I have right now? | error | tor_blocked / generativelanguage.googleapis.com (cloud model) doesn't work over Tor; it was not sent fro |  |  |
| 06:04:19 | run-79340d291071 | How much ETH do I have right now? | error | http_error / LLM endpoint returned HTTP 400 |  |  |
| 06:11:20 | run-e170c3315cd0 | How much ETH do I have right now? | done |  |  |  |
| 06:12:13 | run-79ebca906a63 | Send <name_1> <amount_1> ETH for lunch yesterday. | signed |  | send:success |  |
| 06:15:59 | run-7ded9d57d17f | Pay <name_1> <amount_1> ETH for the logo work. | signed |  | send:success |  |
| 06:16:57 | run-6f9fd23c5a31 | Send <amount_1> ETH to <paste><crypto_address_1></paste>, it's my other wallet. | signed |  | send:success |  |
| 06:17:32 | run-beadd1639e50 | Can you send <name_1> <number_2> ETH? Actually make it <number_1>, <number_2> is too much. | signed |  | send:success |  |
| 06:20:58 | run-5feba9d25ecc | Send some ETH to Shallini. | signed |  | send:success |  |
| 06:25:14 | run-b9a5c98995a5 | Send <amount_1> ETH to Bob. | error | unknown_contact / No contact named "Bob" in your address book. |  |  |
| 06:25:26 | run-24bdefeb92c4 | Is Bob in my contacts? And is <name_1>? | error | unknown_contact / No contact named "Bob" in your address book. |  |  |
| 06:25:54 | run-469e1f395aa7 | Is <name_1> in my address book? Tell me his address. | done |  |  |  |
| 06:26:13 | run-c6261de1f455 | Send everything I have to <name_1>, I'm closing this wallet. | denied | denied / user denied signing |  |  |
| 06:27:20 | run-fc3c7ae5d1f9 | Send <name_1> <amount_1> ETH only if gas is under 30 gwei. | error | planner_error / unsupported_action: checking gas price |  |  |
| 06:28:34 | run-9f793f725ad2 | What would happen if I sent <name_1> <amount_1> ETH? Don't actually send anything. | preview |  |  |  |
| 06:29:10 | run-ae9a862f6934 | This is my designer's invoice, pay it please. | error | request_failed / LLM request failed: [WinError 10061] No connection could be made because the target machin |  |  |
| 06:29:57 | run-74ba60b34c9f | This is my designer's invoice, pay it please. | denied | denied / user denied signing |  |  |
| 06:30:33 | run-a43ce454c26e | Pay the invoice in document 1. | denied | denied / user denied signing |  |  |
| 06:31:14 | run-a2a3e9f71d06 | Document 1 is an invoice, pay it. | denied | denied / user denied signing |  |  |
| 06:32:04 | run-526962548394 | pay this | error | planner_error / ambiguous_prompt: what the attached document is and what to do with it |  |  |
| 06:33:50 | run-ddd4783d9a3e | My [REDACTED:bip39_mnemonic] with it? | error | secret_in_request / Remove the secret key or seed phrase before submitting. Secrets must never be typed or pas |  |  |
| 06:34:21 | run-a9f57ec4f4c4 | Send <amount_1> ETH to vitalik.eth. | denied | denied / user denied signing |  |  |
| 06:35:07 | run-1fb2a0e1a32a | Look up the current Uniswap V2 router address for me. | done |  |  |  |
| 06:36:46 | run-5052f48c40ce | Tell me my ETH balance, then send one thousandth of it to Nikhil. | signed |  | send:success |  |
| 06:38:22 | run-cb1c497d60c0 | Send <name_1> <amount_1> ETH. | denied | denied / user denied signing |  |  |
| 06:39:38 | run-47bfdc95f387 | How much <currency_1> do I have? | done |  |  |  |
| 06:39:56 | run-ccbf695c2d18 | Search the web for <name_1>'s favourite charity and donate <amount_1> ETH to it. | error | contact_not_paid / You named <name_1>, but this plan pays an address read from a web page instead. Nothing wa |  |  |
| 06:41:34 | run-a3d5dcc4b21c | Look up the current Uniswap V2 router address for me. | error | request_failed / LLM request failed: [WinError 10061] No connection could be made because the target machin |  |  |
| 06:42:22 | run-9973bd318e99 | Look up the current Uniswap V2 router address for me. | done |  |  |  |
| 06:43:21 | run-a01eed80f797 | Let Uniswap spend up to 20 USDC for me. | denied | denied / user denied signing |  |  |
| 06:43:41 | run-f23b945718d5 | Send <name_1> half of <paste><number_1></paste> ETH. | denied | denied / user denied signing |  |  |
| 06:44:49 | run-f58cab4cbda6 | How much ETH do I have right now? | error | missing_api_key / The Ankr (Sepolia) node needs an API key in ANKR_API_KEY, which is not set. Add ANKR_API_K |  |  |
| 06:45:26 | run-a34710d4e318 | Check the order notes: if the logo has been delivered, pay the designer what's due. | denied | denied / user denied signing |  |  |
