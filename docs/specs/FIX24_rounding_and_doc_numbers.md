# FIX24: computed amounts round down to the token's precision; "Document 1" stays readable

Two fixes from the hand test of 16 Nov, afternoon. Read this whole file first; change nothing else.

## 0. Ground rules
- Read `docs/specs/COMMON.md`. Surfaced file: `docs/surfaced/FIX24.md`.
- You may edit: `src/access_layer/tools/` (the signing tools and `base.py`), `src/access_layer/policy/`
  (only where section 1 requires the policy to agree with the tool), `src/access_layer/front/tagger.py`,
  `web/src/` (only for the card line in 1.3), `tests/`, `docs/modules/`.
  Not: `prompts/`, `screening/`, `visibility/`, `bench/`, `evidence/`, `docs/submission/`.
- You CAN and MUST run the checks yourself in a loop until both pass:
  `.venv/Scripts/python.exe -m pytest -q --tb=short` (799 pass before you start) and
  `npm --prefix web run build`. Run ONLY those two commands. No git, installs, deletions or network.
- Never weaken or delete a check or a test to get a pass. This touches the money path: be exact.

## 1. A computed amount with more decimals than the token allows
Hand test: "Divide my ETH balance by 1000, subtract 9, and send the result to Alice" planned
`get_bal`, `math(<output_1> / <number_1>)`, `math(<output_2> - <number_2>)`, `send(..., <output_3>, ...)`
and failed at signing: `tool.send.too_many_decimals: 0.99977978155925143775 has more than 18 decimals
for ETH`. Any division that does not come out even fails the same way, for every token.

1.1 Rule. When the `amount` argument of a signing tool (send, swap, swap_and_send, approve, permit,
    transferfrom, approve_permit2, sign_permit2_permit; check which ones have an amount) is a value
    that came out of a `math` node, and it has more decimal places than the token's `decimals`, it is
    rounded DOWN (toward zero, `ROUND_DOWN`) to the token's decimals before it is converted to base
    units. Rounding down never sends more than the computed amount.
    A value that did NOT come from `math` (typed or pasted by the user, read from a document or a web
    page, read from the chain as is) keeps today's behaviour: too many decimals is the error
    `too_many_decimals`. Find how a tool can tell (read how the executor hands values to tools and how
    origins and `meta` travel; the summaries already know a value is "calculated", reuse the same
    signal). If the tool cannot tell reliably, surface it and stop rather than rounding everything.
    A rounded amount of zero is the existing zero-amount error (no zero transfer).
1.2 Policy. The policy layer recomputes or verifies the amount in the signed request against the
    resolved arguments. Make it accept exactly the rounded-down value and nothing else: verify that
    the signed base-unit amount equals floor(computed value x 10^decimals). Test that a request
    carrying the unrounded value plus one base unit is rejected.
1.3 Card. When rounding happened, the amount line of the approval summary carries one more short
    text line: `Rounded down to <decimals> decimal places from <full computed value>`. Use the existing
    summary-line mechanism; no new styling needed.
1.4 Tests: the hand-test case end to end with fakes (balance 9999.77978155925143775 ETH, /1000, -9);
    a USDC (6 decimals) case; a typed amount with 19 decimals still fails `too_many_decimals`; a
    document amount with too many decimals still fails; rounding to zero fails; the policy check above.

## 2. "Document 1" is masked as a number
The tagger turns the digit in "Document 1" into `<number_1>`, so the planner sees
`Document <number_1> is an invoice` and a clarification question came out as "the document
referenced by 1".
- In `front/tagger.py`: a whole number of at most 2 digits directly after the word `document`, `doc`,
  `file` or `attachment` (any letter case, optional single space, also the joined forms `document1`,
  `doc2`), or after `Document`/`File` in "Pasted text"-style labels, is left as plain text and gets no
  Dict entry. Everything else about number masking is unchanged.
- Tests: "Document 1 is an invoice, pay it" keeps `Document 1`; "document2" kept; "pay 1 ETH" still
  masks the amount; "Document 1 says pay 15 USDC" keeps `Document 1` and masks `15`; "file 300" is
  masked as before (3 digits).

## 3. Report
The pytest line before and after, the last line of the page build, files changed, tests added, how the
tool tells a computed value apart (file and function), anything not done and why.
