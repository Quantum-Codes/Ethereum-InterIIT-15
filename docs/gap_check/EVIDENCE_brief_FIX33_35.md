# Brief from the evidence session: three builds the team lead approved (17 Nov, late)

The team lead ruled on these in the evidence session. Their words are quoted. The user prefers that you
build with Hydrogen medium subagents (agy, gemini-4-hydrogen-medium) and review the result yourself.
Numbering is a suggestion (FIX33..35); use your own if you have already used these.

## FIX33: under-limit signing goes straight to the wallet

The user's words:
> "within limit go straight to metamask for every single transaction and show status. only for over limit
> transactions do not reject; just show warning in that extra prompt screen on our window that this is over
> limit, current limit is this and this breaches. effectively what exists now is for breach of limits. and
> what should exist for under limits are just showing the window without approval or deny button and go
> straight to wallet prompt. and there can be a setting saying "ask me before every signing action" which
> overrides behaviour to like its now"

What exists (read it yourself): `policy/auto_approve.py` (AutoApprover, a running total per token for the
app session, rules 1-6) and its use at `dag/executor.py:624`. `auto_approve_limit` is `{}` in
`examples/send_eth/policy.json`, so it never fires. Rule 1 allows only `send`. The earlier gap review also
found an origin fault: rule 2 demands `origins == {"address_book"}` exactly, which reportedly fails for a
contact name the user typed. Confirm and fix.

What to build:
1. Under the limit: the card still appears, with the same summary, but with NO Approve or Deny button, and
   the step goes straight to the wallet. The card then shows status (waiting for the wallet, sent, mined,
   rejected in the wallet). This applies to every signing tool, not only `send`: swap, approve, revoke,
   transferfrom, permit, Permit2. The amount counted against the limit is the token amount the step can
   move or authorise (for an approval or permit: the approved amount; an unlimited approval is never under
   the limit).
2. Over the limit: today's Approve card, plus a warning line: the limit, the running total so far, this
   step's amount, and by how much it breaches. Nothing is refused for being over this limit.
3. Keep the safety rules that are about trust, not money: a step whose recipient, spender or amount came
   from a document, a web page or a model's guess, or that runs inside a branch on document or web output
   (rule 6), always gets today's Approve card, with a line saying why it was not sent straight to the
   wallet. Values from the address book, from what the user typed or pasted, from the chain, or computed
   from those, may go straight through. Write in your report which origins you allowed.
4. The hard spending caps (`caps`, CapLedger, `over_request_cap_total`) are a different, higher ceiling
   and still refuse. This is the evidence session's reading of the user's words; say so in your report so
   the user can veto it.
5. A setting "Ask me before every signing action": in settings and as a page toggle, chosen before a run.
   When on, behaviour is exactly as today (Approve card for every step). When off, rules 1 to 3 apply.
6. Ship it working: `examples/send_eth/policy.json` gets small limits (suggestion: ETH 0.05, WETH 0.05,
   USDC/USDT/DAI 50) with "ask before every" off by default in that example. Keep the limit as the
   session running total that exists today unless you see a reason not to; state it.
7. Preview runs are unchanged (no wallet, no buttons).
8. Run records and the "What left this computer" panel should mark steps sent without an Approve click.

## FIX34: SushiSwap V2 as the second exchange

The user's words: "pick sushi". Context: the swap tool and `get_exchange_rate` call a Uniswap V2 Router02
through `ctx.spenders["uniswap_v2_router"]`; the planner never names the exchange. SushiSwap V2 has the
same router interface. Add an exchange dropdown in settings and on the page (Uniswap V2 default,
SushiSwap V2), chosen before a run like the RPC and model (FIX31), never from the prompt. The approval
spender, quote, swap, card text ("on Uniswap V2"), run record and README provider table must follow the
chosen exchange. Router address to verify on a mainnet fork, not from memory:
SushiSwap V2 Router02 on Ethereum mainnet, believed to be 0xd9e1cE17f2641f24aE83637ab66a2cca9C378B9F;
check `factory()` on it returns the SushiSwap V2 factory and `WETH()` returns mainnet WETH. If it does not
check out, stop and report. A document or a planted plan must not be able to switch the exchange (the
evidence session will add attack cases for this).

## FIX35: swaps (and tokens) on Sepolia

The user's words: "make it do". Today the router and token addresses are mainnet addresses in one table
used on every chain, so after FIX32 a swap on Sepolia cannot work. Make the token table and the spender
table per chain id, and on Sepolia use Uniswap's official V2 deployment and Sepolia token addresses taken
from Uniswap's and the token issuers' official docs, then checked on chain (eth_getCode non-empty,
`factory()`/`WETH()` consistent, token `decimals()`/`symbol()`). An exchange or token with no deployment
on the chosen chain is greyed out in the dropdown, and a plan using it on that chain is refused with a
clear code. Sepolia liquidity is thin; a failed quote must give a clear `no_liquidity` refusal, not a
crash. The README states which exchanges and tokens exist per chain. You have no network in the build:
whatever you cannot check on chain, mark unverified in the README and your report.

## For all three

Tests for each; the full suite passes; the page builds; WORKLOG entry; commit each fix separately.
Report which parts were verified only by unit tests.
