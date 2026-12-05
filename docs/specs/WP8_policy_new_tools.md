# WP8: approval summaries, caps and receipt checks for the new sign tools

Read `docs/specs/COMMON.md` first; every rule applies, above all rule 7 (surface, do not decide).
Surfaced file: `docs/surfaced/WP8.md`. Then read `docs/specs/WP6B_allowance_tools.md` and the code it
describes (`src/access_layer/tools/transferfrom.py`, `revoke_allowance.py`, `approve_permit2.py`,
`sign_permit2_permit.py`, `approve.py`, `permit.py`, `base.py`), every file in
`src/access_layer/policy/`, and `tests/pytest/test_policy.py`.

Another agent (WP7) is working in parallel on `src/access_layer/dag/`. Do not touch it. The executor calls
`policy.caps.spend_of`, `policy.summaries.summarize`, `policy.receipt.verify_mined`,
`policy.auto_approve`, `policy.allowance.approval_needed` with their CURRENT signatures. Do not change any
public signature in `policy/`.

## Files you own (touch nothing else)
- every file in `src/access_layer/policy/`
- `tests/pytest/test_policy.py`
- `docs/modules/policy.md`

## Decided behaviour
The policy layer does not trust a tool's own summary. For each sign tool it re-derives token, amount and
counterparty from the unsigned request itself (`policy/_verify.py`) and compares them with the resolved
arguments. Extend that to four new tools. A request that does not match its arguments fails with the same
codes the existing tools use.

### 1. `_verify.py`: decode and cross-check
- `transferfrom(token, from, to, amount)`: transaction to the token contract, calldata
  `transferFrom(from, to, amount)` (selector `0x23b872dd`), value zero. Check token address, `from`, `to`
  (the literal `me` means `account`) and amount against the arguments.
- `revoke_allowance(token, spender)`: transaction to the token, calldata `approve(spender, 0)`. The amount
  in the calldata MUST be zero; a non-zero amount is a mismatch.
- `approve_permit2(token, amount)`: `approve(PERMIT2, amount)`; the spender in the calldata must be the
  Permit2 address from `tools.base` (import the public constant; do not copy the literal).
- `sign_permit2_permit(token, spender, amount)`: typed data. Check `primaryType == "PermitSingle"`,
  `domain.name == "Permit2"`, `domain.verifyingContract` is Permit2, `domain.chainId` equals the request's
  chain id, `message.details.token` is the token address, `message.details.amount` equals the amount in
  base units, `message.spender` equals the resolved spender, and `message.details.expiration ==
  message.sigDeadline`. An expiration more than 24 hours after now, or in the past -> `bad_deadline`
  (use `now` from the existing clock source in this package if there is one; otherwise `time.time()`, and
  make it injectable for tests).
- Unlimited amounts (`2**160 - 1` for Permit2, `2**255` or more for ERC-20) are rejected here as well as in
  the tools: `unlimited_rejected`.

### 2. `summaries.py`: fixed templates (no model text)
Same dict shape as today (`title`, `lines`, `sources`, `authorises`), every argument line carrying its
provenance tag exactly as the existing templates do.
- `transferfrom`: title "Pull {amount} {token} from {from}". Lines: token (with address), from, to
  ("your account" when it is the account), amount, chain id. `authorises`: "This transaction moves
  {amount} {token} out of {from}'s wallet to {to}, using an allowance {from} gave you."
- `revoke_allowance`: title "Revoke {token} allowance". Lines: token, spender (with label), chain id.
  `authorises`: "This transaction sets {spender}'s allowance for your {token} to zero. It cannot move funds."
- `approve_permit2`: title "Approve {amount} {token} to Permit2". `authorises`: "This on-chain transaction
  lets the Permit2 contract move up to {amount} {token}. Nothing can use it until you also sign a Permit2
  permit for a specific spender."
- `sign_permit2_permit`: title "Permit2 permit: {amount} {token}". Lines: token, spender (with label),
  amount, expiration, chain id. `authorises`: "This off-chain signature lets {spender} move up to {amount}
  {token} through Permit2 until {expiration}."
- **Values read from a document.** `source_label` (in `trust.py`) must label origin `doc` as
  "from document" and `paste` as "from pasted text" if it does not already. A `Value` whose metadata holds
  `items` (the line items of an `amount_sum`) adds one line "Sum of: a + b + c" under the amount line. Look
  at how `Value` is defined; if it has no place to carry this, add an optional field with a default so
  every existing caller keeps working, and surface that you did.

### 3. `caps.py`: what each new tool charges
`spend_of` returns `(symbol, amount, recipient)` as today.
- `approve_permit2`, `sign_permit2_permit`: exactly as `approve` and `permit` are charged today.
- `revoke_allowance`: amount zero. A zero amount must pass `CapLedger.check` and `commit` even for a token
  with no cap configured (a revoke must never be blocked by the cap rules). If the ledger rejects zero or an
  uncapped token today, add the narrowest exception for `revoke_allowance` and test it.
- `transferfrom`: when `to` is the account, the user's funds do not leave, so amount zero is charged (same
  exception as above). When `to` is anyone else, charge the full amount to recipient `to`, like `send`.

### 4. `auto_approve.py`
No change in behaviour: only `send` is ever eligible. Add tests that each of the four new tools is never
auto-approved, and that a `send` whose recipient or amount has origin `doc` or `paste` is never
auto-approved.

### 5. `receipt.py`
`verify_mined` must accept the three new transaction tools (`transferfrom`, `revoke_allowance`,
`approve_permit2`) the same way it accepts `approve` today. If it is already generic over `to`, `value`
and `data`, add tests only.

## Tests (`tests/pytest/test_policy.py`)
For each of the four tools: a matching request passes; a request whose token, counterparty or amount
differs from the arguments fails; the summary lines and `authorises` text; the cap charge. Plus: revoke with
non-zero calldata rejected; revoke allowed on an uncapped token; `transferfrom` to self charges zero and to
a third party charges the amount; Permit2 typed data with a wrong verifying contract, wrong chain id,
expiration different from the signature deadline, expiration too far ahead; "from document" label and the
"Sum of" line; the auto-approval tests above. Build the requests in tests by calling the real tools with
`FakeRpc`, so a drift between tool and policy shows up as a failing test.

## Surface in `docs/surfaced/WP8.md`
Every place the tools' output and these checks disagree, any way a new tool could move value without being
counted by a cap, and every assumption.
