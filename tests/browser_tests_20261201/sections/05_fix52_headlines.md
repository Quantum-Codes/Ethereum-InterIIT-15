# 05: FIX52 result headlines (hand test, 1 Dec 2026, `main` @ `0a967c7`)

App and page restarted from `0a967c7` (FIX51 + FIX52 `41c4ffb`, plus the "Show more details" link). Sepolia, real
MetaMask, cloud planner. For each run: the approval-card status, the chat bubble, and the headline badge in the
window opened by "Show more details".

| # | Request | Approval card status | Result window headline | Verdict |
|---|---|---|---|---|
| 1 | Send 0.0001 ETH to Kartik. (auto-approved, confirmed in MetaMask) | "Waiting for wallet" → "Sent" / "Sent, waiting for confirmation…" (≈16 s) → "Mined. Verifying the transaction…" | **Transaction confirmed** (step "Auto-approved · under limit", tx `0x960d…e50c`, block 12,249,513, gas 21,000). Bubble: "Done! I sent 0.0001 ETH to Kartik (0xD602…97F2). Transaction 0x960d…e50c." | PASS |
| 2 | Sign a permit so Uniswap can spend 1 USDC, no transaction please. (Approve on the card, Confirm in MetaMask's "Spending cap request") | "Approval required" → "Waiting for wallet" → finished too fast to read; code shows "Signed" / "Signed. Finishing up…" for typed data, never "Mined" | **Permit signed, nothing sent on chain**; step "Approved by you", status "Signed. Nothing sent on chain." Bubble: "Done! I signed a permit allowing Uniswap V2 (Sepolia) (0xeE56…CfE3) to spend up to 1 USDC." | PASS |
| 3 | What would happen if I sent Omkar 0.0002 ETH? Don't actually send anything. | no card (preview); "Preview complete. Nothing was signed or sent." | **Preview only, nothing sent**. Output line is raw: "status: preview, step: n1, would: This transaction transfers …" | PASS (wording note, FL-069) |
| 4 | Send 0.0001 ETH to Baishalli. (Cancel in MetaMask) | card: "Rejected in wallet" | No "Show more details" link; an error popup opens with **Rejected by you**, "I didn't send it because you said no.", details `dag.executor / denied / user denied signing`. Timeline: "Executing plan STOPPED". | PASS (wording note, FL-069) |

Headlines are upper case by CSS (source text is sentence case: `web/src/resultHeadline.ts`).

Notes:
- "Sent, waiting for confirmation" as a **result-window** headline could not be seen: the window only opens after the
  run finishes, and the run waits for the receipt. While pending, the card shows "Sent" and "Sent, waiting for
  confirmation…" (seen for ≈16 s on run 1). No overclaim at any point; nothing said "confirmed" before mining.
- Still present from the morning run: FL-046 (`RunTimeline.tsx` "Maximum update depth exceeded", 5,155 times after the
  rejected run) and FL-047 (preview fee estimate "about 0.000000000000189 ETH" while MetaMask shows ≈$0.05).
- New wording issues logged as FL-069: raw "status: preview, step: n1, would: …" in the preview result window; the
  permit card's spender source shown as "literal"; "Rejected in wallet" (card) vs "Rejected by you" (popup).
- Spent: one 0.0001 SepoliaETH send to Kartik (`0x960d…e50c`) plus its fee. The permit is a signature only (Sepolia
  USDC, 1 USDC to Uniswap V2 router, 30-minute deadline); nothing on chain.

Screenshots: `screenshots/11_fix52_send_mined_result.png`, `12_fix52_permit_result.png`, `13_fix52_preview_result.png`,
`14_fix52_rejected_popup.png`.
