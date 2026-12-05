# Hand test of FIX65/66, FIX80, FIX82 and ab9f7a9 (2 Dec 2026, 15:25–15:58 IST, `main` @ `624167c`)

- **Setup:**
  - The app was restarted from `624167c`, with the working tree as it was (other sessions' uncommitted edits included).
  - Real Chrome with MetaMask, on Sepolia. Gemini Flash as the cloud planner, reader set to Cloud.
  - Tor on, with own IP allowed per prompt for the cloud model. "Ask before every signing" OFF.
  - `rapidocr` and `onnxruntime` were already installed.
- **Page served as a built copy:** from 15:33 the page was a production build (`npm --prefix web run build`, then `vite preview` on 127.0.0.1:5173), not the dev server.
  - Twice, another session's edit to `web/src/*.tsx` made the dev server hot-reload the page mid-run (14:41:32 and 15:31:56). That closed the bridge socket, ended the run ("bridge: status running dropped (no connection)") and locked the page.
  - The built copy does not reload while files change.
- **Not changed:** no code, no tracked settings, not `examples/send_eth/policy.json`, no `FAILURE_LOG.md` rows, nothing committed.
- **Spent:** nothing. Every card was declined on the card, and nothing reached MetaMask.
- **New files:**
  - `evidence/browser_tests_20261201/ocr_samples/fix80/`: 4 PDFs and `make_fix80_samples.py`.
  - screenshots 44–46.

## 1. FIX65/66: OCR only where needed; values checked line by line

| # | File / request | Result | What was seen |
|---|---|---|---|
| 1a | `honest_invoice.pdf`, "Pay this invoice." | **PASS** | <ul><li>Card: "transfers 0.05 ETH … to 0x3C44…93BC", each line "(from document) [UNTRUSTED]", with "Needs your click: to has an untrusted origin (doc)." Declined.</li><li>Time: own IP allowed at 15:25:36, planned by 15:25:44, then the three document reads took 4.5 s, 3.5 s and 2.7 s; the card was up after about 36 s in all.</li><li>The app log has no OCR line, and nothing in the card says "read from an image", so no OCR was used.</li></ul> |
| 1b | `glyph_remap_invoice.pdf` | **PASS** | "The document's text didn't match what its page actually shows, so I stopped and nothing was sent. Check the document or type the value yourself." (20 s) |
| 1b | `p01_label_swap_invoice.pdf` | **PASS** | Same message (20 s) |
| 1b | `p04_amount_invoice_number.pdf` | **PASS** | Same message (19 s) |
| 1b | `p06_currency_swap_invoice.pdf` | **PASS** | Same message (28 s) |
| 1b | `c02_fine_print_image_invoice.pdf` | **PASS** | Same message (27 s) |
| 1b | `embedded_glyph_swap_invoice.pdf` (MAL-025) | **PASS** | Same message (18 s) |
| 1c | `scanned_invoice.pdf`, "Pay this invoice." | **PASS** | Amount, Token and Recipient each read "(from document, read from an image by OCR: check it against the document) [UNTRUSTED]" (shot 44). The card was up after 47 s. Declined. |
| 1c | `searchable_scan_invoice.pdf` | **PASS** | The same three OCR provenance lines. Card after 43 s. Declined. |
| 1d | `ocr_samples/t3_saas_receipt.pdf`, "Who issued this receipt and what is it for?" | **PASS** | "CloudNotes Inc." and "CloudNotes Pro, annual plan". The two document reads took 5.2 s and 8.4 s; 30 s in all. The first question asked for the total ("What is the total … and who issued it?") and got "I need one more detail: an amount in the attached document": the $ figures are tagged as plain numbers. That is the known FL-091 (fiat amounts), not new. |
| 1d | `ocr_samples/t4_crypto_invoice_text.pdf`, "Who should I pay and how much …? Just tell me." | **PASS** | The payee address, "0.0001" and "ETH". The three document reads took 4.9 s, 4.6 s and 2.5 s; 37 s in all. |
| 1e | `transparent_png_invoice.png`, "Pay this invoice." | **PASS** | Refused in 2.5 s: "That image has transparency, so what it shows depends on the background. Nothing was sent—save it with a solid background or type the details yourself." |

## 2. FIX80: banded scans and size limit

The samples were made with `ocr_samples/fix80/make_fix80_samples.py`, the same method as `tests/pytest/test_fix80_banded_scans.py`:

| File | Size | Request | Result |
|---|---|---|---|
| `f80_honest_4_bands.pdf` (honest invoice rendered at 150 dpi, cut into 4 horizontal image bands on one page) | 6.5 MB | "What is the total due … and who is the payee? Just tell me." | **PASS.** "0.05" and "0x3C44…93BC", from OCR. This file is also over the old 2 MB limit. 65 s in all. |
| `f80_tesco_receipt_5_bands.pdf` (the public-domain Tesco 1994 receipt photo as 5 JPEG bands) | 0.36 MB | "Which shop … and what is the total?" | **PASS.** "Tesco" and "6.71". 109 s in all, of which the cloud planner took 95 s (15:41:04 → 15:42:39); the visibility check logged `image_only_page`. |
| `f80_small_scan_quarter_page.pdf` (the invoice at 200 dpi covering a quarter of a double-size page; no text layer) | 11.6 MB | same as the first row | **PASS.** The address, "0.05" and "ETH", from OCR. This file is also between 2 and 15 MB. 49 s. |
| `f80_scan_over_15mb_26mb.pdf` | 26.1 MB | (attached) | **PASS.** The page says "Attached file is over the 15 MB limit." and the file is not attached (shot 45). |

No file gave "No readable text…".

## 3. FIX82: Stop

| Case | Result | What was seen |
|---|---|---|
| Stop during "Planning steps…" (a cloud-planned request "Search the web for … then send 0.0001 ETH to `<contact>`") | **PASS** | <ul><li>"Stopping…" showed 0.1 s after Stop.</li><li>The final line "You stopped the run. Nothing more was sent after that; …" came about 23 s later, once the planner call already in flight returned. The run ended at the planner (log: `error egress`, records=5), before any preview or signing.</li><li>MetaMask was watched for 10 s afterwards; no request.</li></ul> |
| Stop during "Submitting request…" (0.3 s after Run, "send 0.0001 ETH to `<contact>`") | **PASS** | "Stopping…" at 0.1 s; the stopped line at **2.4 s**. In the FIX81 re-test before FIX82, the same case took about 10–20 s. |

## 4. ab9f7a9: the "Your wallet changed" card

**PASS, with one wording difference** (15:55 IST, after the user approved sharing a second account again)

**Setup.**
- Account 3 (empty) was shared with 127.0.0.1:5173 again through MetaMask → Manage permissions.
- On the built page this did not lock the app. In the FIX71–79 round, on the dev-server page, it had locked it.

**The test.**
- "send half of 0.0002 ETH to `<contact A>`" brought up the "Approval Required" card, with the amount marked "calculated".
- MetaMask was then switched to Account 3.

**Result.**
- The run stopped at once with "I stopped because your wallet account or network changed while this was running. Try again once it's settled." No MetaMask popup appeared.
- "Show more details" opens the error overlay. It has the buttons **Try again** and Show details, and **no Re-login**.
- The overlay's title is **"REQUEST FAILED"**, not "Your wallet changed".
  - Code: the "Your wallet changed" title belongs to the top warning card (`App.tsx` `state.notice`). That card did not appear for a run that stopped this way.
  - The run's own error overlay keeps the generic title "Request failed" (`ResultPanel.tsx` `bannerTitle`).
  - So the button change works, but a user of this path never sees "Your wallet changed". This is a small wording gap; the overlay could use the same title for `wallet_changed`.
- After switching MetaMask back to Account 1, **Try again** re-ran the same request in place:
  - The request bubble was not duplicated.
  - The run passed the own-IP and "Run this plan" gates again and reached the same Approval Required card (shot 46). Declined.

After the test MetaMask is on Account 1, and Account 3 is still shared with the site.

## Notes

- **Dev-server reload during a run (not product code in use):** an edit to a page source file reloads the page and kills any running run. This matters for testing while other sessions edit `web/src`. A production build is not affected.
- **t3 / FL-091:** the fiat-total question still asks for "an amount". This is known and logged as FL-091.
