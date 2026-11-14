# FIX7A: team answers of 15 Nov, Python side

Read `docs/specs/COMMON.md` (rule 7 above all). Surfaced file: `docs/surfaced/FIX7A.md`.
Then read the section "Team answers, 15 Nov" at the end of `docs/WORKLOG.md`. These are TEAM decisions:
implement them as written even where an earlier spec or review says the opposite.

Another agent (FIX7C) is editing `web/` at the same time. Do not touch `web/`, `bench/`,
`reference_experiments/`, `prompts/two_model_*`, `prompts/parts/builder_*`, `prompts/parts/dag_rules.txt`.
You may edit anything under `src/access_layer/`, `tests/`, `prompts/one_model.txt`,
`prompts/parts/one_head.txt`, `prompts/parts/one_dag_rules.txt`, `prompts/TEST_CASES.md`, `docs/modules/`,
`docs/bridge_protocol.md`, `README.md`.
Every change gets a test that fails without it. The suite passes today (666 tests) and must still pass:
a test that asserts removed behaviour is rewritten to assert the new behaviour, not just deleted.
`prompts/one_model.txt` must stay byte-for-byte `parts/one_head.txt` + `parts/one_dag_rules.txt`.
You cannot run anything; the orchestrator runs the suite and sends failures.

## A1. Delete `amount_sum`
The `amount_sum` answer type is removed from `doc_search` (and from `websearch` if it has it).
- `doc_search(<doc_1>, 'amount_sum', ...)` fails the static check with the existing bad-type code.
- Remove everything that exists only for it: the multi-line extractor answer, the multiset check in
  `webfetch/validate.py`, `meta["items"]`, `meta["derived_from_sum"]`, the "Sum of" and "Derived from a sum
  of document amounts" summary lines, the copying of that meta onto the inserted approval, the
  `output:doc_search:amount_sum` kind in every accepted-kinds list and in `_math_leaf_kinds`, the manifest
  or complexity handling if any, the extractor prompt text, the planner prompt lines and examples, and
  `prompts/TEST_CASES.md`.
- Keep `Value.meta` itself and every other use of it (expiry flags and so on).
- The rule that a `math` node cannot launder a document or web leaf into an argument stays for the
  remaining kinds.

## A2. Tag stripping covers tags with attributes and self-closing tags
`strip_tags` in `webfetch/validate.py` (used by `clean_untrusted_text`) also removes, for every tag name it
already removes: forms with attributes (`<doc id=1>`, `<registry x="y">`), self-closing forms (`<doc/>`,
`<doc_1 />`), any letter case, with optional spaces, still to a fixed point. An attribute value may contain
any character except `>`. Ordinary text such as `a < b and c > d`, `<3` and `x <= 5` must survive
unchanged (test it).

## A3. No placeholders in descriptions
A `description` argument (the third argument of `doc_search` and of `websearch`) must be plain words
written by the planner. Any placeholder inside it, of any kind (`<amount_1>`, `<name_1>`,
`<crypto_address_1>`, `<output_2>`, `<doc_1>` ...), fails the static check with the new code
`placeholder_in_description`. Remove the code paths that substituted placeholders into a description and
the checks that existed only to police them (for example `untrusted_in_description`), unless something
else still needs them; say which in the surfaced file. The `source` argument of `websearch` keeps its
existing placeholder rules. Update the prompt rule and any example that puts a placeholder in a
description. The existing rule that a literal `0x` address in a description fails stays.

## A4. USDT-style tokens: reset to zero inside the approval, not as a new node
Some tokens (USDT) revert an `approve` that changes a non-zero allowance to another non-zero value.
- `core/tokens.py`: a token may carry the flag `approve_zero_first` (bool, default false). Set it for USDT
  in the built-in list. A custom token list may set it.
- When a tool is about to build an ERC-20 `approve(spender, amount)` for a token with the flag, with
  `amount > 0`, it reads the current allowance of the account to that spender (reuse
  `read_erc20_allowance`). If the current allowance is non-zero and not equal to the target, the tool's
  result carries TWO signing requests in order: first `approve(spender, 0)`, then `approve(spender,
  amount)`. This applies to `approve`, to `approve_permit2`, and to the approval the executor inserts
  before a swap.
- No new DAG node and nothing new for the planner: the plan still has the single node. Read how the
  executor today runs the inserted approval before a swap (the `<id>.approve` step) and reuse that
  mechanism for the zero step, with the step id `<id>.reset`. The zero step is signed and mined before
  the main request is submitted. If the user rejects it or it fails, the node fails and the main
  request is not submitted.
- Policy: the zero step is verified exactly like a `revoke_allowance` request (same token, same spender,
  amount zero), charges zero to the caps and always needs a click (never auto-approved). Its summary
  title says it resets the existing allowance to zero first, and gives the reason in one line
  ("This token requires the old allowance to be cleared before a new one is set").
- The main request is verified, charged and shown exactly as today.
- `revoke_allowance` and a requested amount of zero are unaffected. Tokens without the flag are
  unaffected: no extra RPC call for them (test that).
- Surface: how the run report and the bridge `status` messages name the extra step, and anything in the
  existing inserted-approval mechanism that you had to generalise.

## Not in this package
Chain-dependent spender table (the team is still deciding); anything about PDF or document visibility
(a later package, FIX7B, will edit `app/`: keep your changes in `app/` to the minimum A1 needs); the page.

## When you finish
Files changed, tests added and rewritten, entries in the surfaced file, anything not done with the reason.
