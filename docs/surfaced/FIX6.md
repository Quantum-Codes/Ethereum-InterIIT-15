# Surfaced: FIX6 (literals in `math` unbounded, `planner` origin)

## Evidence: `<amount_1> / 2` feeding `send` is unchanged
- Where: DAG `n1 = math(<amount_1> / 2)`, `n2 = send(<crypto_address_1>, <output_1>, <currency_1>)`, run with the real
  `math`, real `send`, policy caps 1000 USDC, auto-approve limit 3 USDC, `<amount_1>` = 5. The script ran before and after
  the change and the output was byte-identical (`diff` empty). Scenarios and results (same before and after):
  - recipient `address_book`, amount `user`: status ok, auto-approved `['n2']`, no approve callback; title `Send 2.5 USDC`;
    lines `Amount: 2.5 USDC (typed by you)`, `Token: USDC (0xA0b8...eB48) (typed by you)`,
    `Recipient: 0x3C44...93BC (from your address book)`, `Chain ID: 31337`; sources `{to: from your address book, amount: typed by you, token: typed by you}`.
  - recipient `user`: not auto-approved, approve callback called once, recipient label `typed by you`.
  - amount origin `doc`: not auto-approved, line `Amount: 2.5 USDC (from document) [UNTRUSTED]`.
  - limit 2 (2.5 > 2): not auto-approved.
  - half of `get_bal` (chain): not auto-approved, line `Amount: 50 USDC (typed by you, read from the chain) [UNTRUSTED]`.
  - `approve(<currency_1>, 'uniswap_v2_router', <amount_1>)`: spender label `literal` (string literal path).
  The new origin of the math output is `{user, planner}`; `planner` is dropped from labels and from every trust check.
  Pinned by `test_fix6_half_of_amount_behaves_as_before` and `test_fix6_string_literal_arguments_keep_their_trust`.

## `from_literal` is used for quoted strings too, not only math numbers
- Where: `dag/executor.py:_resolve_arg` (a quoted string with no placeholder is `from_literal(text)`), `executor` approve step (`from_literal(needed["spender"])`), `policy/trust.py`.
- Question: the spec says "a literal Value gets the origin planner". Quoted strings ('USDC' style names, spender names, 'me', 'yes', 'no', descriptions) go through the same function.
- What I did for now: every `from_literal` Value gets `{planner}` and keeps `trusted=True`. To keep today's behaviour for strings,
  `planner` is ignored where origins are judged: `_check_trusted_spender` (policy/_verify.py), `source_label` (label stays `literal`
  when only planner is left), and `executor._is_chain_marker`. Auto-approve rule 2 (`to` origins must equal `{address_book}`) already
  excluded a literal. Tool results computed from literal string arguments now also carry `planner` in their origins (for example the
  expiry marker is `{chain, planner}`); all readers of origins were checked, only `_is_chain_marker` needed the change.
- Options: give strings no origin and only numbers `planner` (needs a second constructor); keep as is.
- Risk if left as is: any new code that compares origins with `<=`/`==` against a trusted set must remember to drop `planner`.

## Dict entries cannot carry `planner`
- Where: `dag/models.py:DictEntry` validator, `policy/trust.py:from_dict_entry`; `core/contracts.py:ALLOWED_ORIGINS`.
- Question: "planner" must be a known origin (ToolResult, Value), but a user Dict entry labelled `planner` makes no sense.
- What I did for now: `ALLOWED_ORIGINS` includes `planner`; `DictEntry` and `from_dict_entry` raise `bad_origin` for it.
- Options: allow it (harmless: it is untrusted).
- Risk if left as is: none known.

## Where `planner_only_amount` is checked
- Where: static: `dag/static_checks.py` (arg-type loop, `output:math` branch); run time: `policy/_verify.py:verify_and_extract`
  (used by `spend_of` and `summarize`, so it runs before the cap check, balance check, approval prompt and submit).
- What I did for now: statically, when the argument named `amount` of a `sign` tool is an `output:math` whose leaves (following
  math parents) are all literals. At run time, when the resolved `amount` Value has origins exactly `{planner}`; applies to every
  sign tool that has an `amount` (send, swap, swap_and_send, approve, permit, transferfrom, approve_permit2, sign_permit2_permit, and
  the auto `<nid>.approve` step). A value with empty origins (hand-built in tests) is not refused.
- Risk if left as is: none known for the pure-literal case.

## A planner can still invent an amount that mixes in another origin (not changed)
- Where: spec section 2, "an amount with planner mixed with other origins is treated exactly as without planner".
- Question: `math(<output_bal> - <output_bal>)` gives 0 with origin `chain`; `+ 5000` then gives an amount nobody typed with
  origins `{chain, planner}`. The same works with `<amount_1> * 1000` (origins `{user, planner}`, TRUSTED, summary label `typed by you`).
- What I did for now: nothing, as the spec rules. Caps (`per_request`, `per_recipient`), the balance pre-check, the approval summary
  and the wallet prompt remain the bound. With `{user, planner}` the amount is trusted and can be auto-approved (limits apply).
- Options: treat `planner` mixed with a non-`user` value as untrusted (already true for chain); track "a literal other than 2 was
  added or multiplied" (design change); require approval whenever `planner` is present.
- Risk if left as is: a planner can scale a user's amount by any whole number; it was already possible with 2..20 (`* 20`) and is now unbounded (`* 10^30`), limited by caps and the balance check.

## Other signing arguments a literal-only value can reach
- Where: `tools/*.py` accepted lists.
- Finding: `output:math` is accepted only for the argument named `amount` (send, swap, swap_and_send, approve, permit, approve_permit2,
  sign_permit2_permit, transferfrom). `slippage` accepts only the `<number_i>` placeholder (a user value), so a literal cannot reach it.
  Recipients, tokens, spenders and `from` accept no math output and no bare literal (`arg_type`). Quoted strings reach `spender`
  (known protocol names only, `unknown_spender` otherwise) and `owner`/`to` ('me' only). So no signing argument other than `amount` can
  receive a literal-only number. Nothing changed.
- Conditions can now compare against any whole number (for example `<output_1> <= 0` on a balance), which only gates which branch runs.

## Prompt: where the zero example went
- Where: `prompts/parts/one_dag_rules.txt`, `prompts/one_model.txt` (head + rules, bytes), `tests/pytest/test_front.py`.
- Question: the spec says the expiry example that used `math(<output_1> - <output_1>)` becomes a direct comparison with 0. No prompt
  example used that trick (Example 10 uses a user-typed `<number_1>`).
- What I did for now: left Example 10 as it is and added Example 11 ("already expired", `<output_1> <= 0` / `> 0`). The examples test now
  expects 1..11. The D2 rule was rewritten as the spec says. The tool table line is unchanged.
- Options: replace Example 10 instead of adding one.
- Risk if left as is: none known; the prompt is one example longer.

## Other points
- Tokenizer: `1e3` fails as `grammar` (`bad_token`), `-1` fails as `grammar` (no unary minus), `1.5` and `007` and 31 digits fail as `literal_bound`;
  the spec only says "rejected". `\d` in the parser also matches non-ASCII digits; `literal_ok` accepts ASCII digits only.
- A quoted digit string such as `math('5' + '5')` is still turned into a literal by the parser and so is accepted as 5 (it was for 2..20 before).
- `Decimal` arithmetic uses the default 28-digit context, so `10^30 * 10^30` is rounded, not exact. Not changed.
- Division by a literal 0 already raised `division_by_zero` in `tools/math.py:evaluate`; no change. Tests cover `<amount_1> / 0`, `5 / 0`, `0 / 0`.
- `tests/pytest/test_dag.py::test_check8_literals` used `/ 1000` as the "out of bound" example; it now uses `/ 1.5`.
- Not tested: a real local model against the new prompt; the web page (untouched).
- `docs/CODE_DOCUMENTATION.html`, `docs/review/*`, older specs and surfaced files still mention 2..20 as history; not edited.
