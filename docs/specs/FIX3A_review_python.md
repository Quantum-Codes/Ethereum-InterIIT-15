# FIX3A: review findings, Python side

Read `docs/specs/COMMON.md` (rule 7 above all). Surfaced file: `docs/surfaced/FIX3A.md`.
Then read `docs/review/ROUND2_money_path.md` and `docs/review/ROUND2_front_app_page.md` in full, and the
orchestrator's triage in `docs/WORKLOG.md` (section "REVIEW2 money path").
WARNING: the "Spec says" lines in the two review files are often NOT real quotes. Ignore them. Use the
"What happens" text only to locate the code, and implement exactly what THIS file says.

Another agent (FIX3B) is editing `web/` at the same time. Do not touch `web/`, `bench/`,
`prompts/two_model_*`, `prompts/parts/builder_*`, `prompts/parts/dag_rules.txt`.
You may edit anything under `src/access_layer/`, `tests/`, `prompts/one_model.txt`,
`prompts/parts/one_head.txt`, `prompts/parts/one_dag_rules.txt`, `docs/modules/`, `docs/bridge_protocol.md`.
Every fix gets a test that fails without it. The suite passes today (577 tests) and must still pass.
`prompts/one_model.txt` must stay the exact concatenation of `parts/one_head.txt` and
`parts/one_dag_rules.txt` (check how FRONT2 built it and keep the same rule).

## Money path (review file 1; M-numbers are that file's finding numbers)

**M1. `math` no longer launders kinds or drops `items`.**
- Static check: when an argument of a tool node receives an `<output_k>` whose node is `math`, trace that
  math node back through any chain of math nodes to its leaf operands. Every leaf whose kind is
  `output:doc_search:*`, `output:websearch:*`, `output:allowance` or `output:get_permit2_allowance` must
  itself be in the receiving argument's accepted kinds; otherwise `arg_type` (details name the leaf).
  Leaves of other kinds are not restricted by this rule. Cond nodes are not affected.
- Executor and trust: the `Value` produced by a math node carries `meta["items"]` when the node is an
  identity (single operand) and that operand has `items`. For any other arithmetic on a value that has
  `items`, the result carries `meta["derived_from_sum"] = True` and the summary adds the line
  "Derived from a sum of document amounts" under the amount line.

**M2. Policy uses the context's token list.** `spend_of`, `summarize` and `verify_and_extract` gain an
optional keyword `tokens: Optional[TokenList] = None` (default: the default list). The executor passes
`ctx.tokens`. Do not change the hardcoded Permit2 address.

**M3 (part).** The approval inserted before a swap copies the amount's `meta` (so "Sum of" shows on it).
Do NOT change cap accounting for the inserted approval; that is an open team decision.

**M4 (part).** `websearch` wraps validation failures the way `doc_search` does: its own
`ModuleError("tool.websearch", "not_in_page" | "bad_answer")` with only the type and reason in details, and
a message that does not contain the extractor's reply or page text. A reply of `not_found` is
`not_in_page` with reason `not_found`. Also change `webfetch/validate.py` so NO error message it raises
embeds the candidate answer or page text (say what failed, not what the text was).
Do NOT change the rule that an address may appear in a URL path.

**M5. Amount matching.**
- One shared cleaner in `webfetch/validate.py`, `clean_untrusted_text(text)`: removes every character of
  Unicode category Cf and every Cc character except tab, newline and carriage return (removed, not
  replaced by a space), then strips tags to a fixed point. `doc_search` and `websearch` both use it on the
  text before the extractor sees it and before validation. The app's own stripping stays.
- A candidate does not match when, scanning left from it over any run of spaces and currency symbols
  (dollar, euro, pound, yen signs), the next character is a minus or dash: ASCII hyphen-minus, U+2212,
  U+2010 to U+2015, U+FF0D, U+FE63. ("-$50", "- 50" and a fullwidth-minus 500 are not 50 or 500.) A hyphen
  that ends a word or a date before that run still blocks: fail closed.
- Comma grouping: a candidate may be written with thousands commas, matching
  `^\d{1,3}(,\d{3})+(\.\d+)?$`. It must occur verbatim under the same standalone rules, and its value is
  the number with the commas removed. An ungrouped candidate still never matches inside a comma-grouped
  number.
- `amount_sum` multiplicity is counted on numeric value: find every standalone number span in the text
  once, parse each, and require that the multiset of answer values is a sub-multiset of the multiset of
  span values. So `50`, `50.0`, `50.00` in the answer need three occurrences of that value in the text.

**M7. `transferfrom`.** `from` equal to `to` is rejected in the tool (`bad_arguments`) and in policy.
A `to` that resolves to the account, however it was written, is treated as "to self" everywhere (cap
charge zero, summary says "your account (0x...)").

**M8. Expired Permit2 allowance.** `get_permit2_allowance` returns value `0` when expired;
`meta["stored_amount"]` holds the stored figure and `meta["expired"]` stays.

**M9. Permit verification in policy.** When `account` is given: EIP-2612 `message.owner` and Permit2
`display.owner` (if present) must equal it. EIP-2612 `deadline` gets the same bound as Permit2 (not in the
past, not more than 24 hours ahead): `bad_deadline`.

**M11. Tag stripping** also removes `<doc_N>`, `<paste_N>`, `<registry>`, `<choice>` and `<option_N>`
forms (opening and closing, any case, optional inner spaces).

## Planner, app, bridge (review file 2; F-numbers count its findings in order, F1 = first)

**F1. Extractor locality cannot fail open.** `AppSession`'s `llm_is_local` defaults to `False`. Tests and
callers that inject a fake local model pass `llm_is_local=True` explicitly.

**F2. No redirects for model calls.** `front/llm.py` uses an opener that refuses every 3xx response
(`ModuleError("front.llm", "redirect_refused")`). Test with a local server that answers 307.

**F5 and F11. The prompt agrees with the checks.** Fix every contradiction listed in those two findings in
`prompts/parts/one_dag_rules.txt` and `one_head.txt`, by making the PROMPT match what the tool specs and
`dag/static_checks.py` enforce today (do not loosen the code). In particular: no `check_registry` nodes in
a DAG (contacts are resolved by the lookup turn); per-tool token, amount, to, owner and spender rules as
the tool specs have them; a `doc_search` node never has parents, so the "put a read inside its branch"
rule exempts `doc_search`. Then extend the prompt test: for every tool in `TOOLS`, each argument kind the
prompt's tool table claims is accepted really is in that tool's `ArgSpec.accepted` (parse the table; if it
is free prose, restructure it into a regular one-line-per-tool form first).
Also make `get_permit2_allowance.owner` accept `output:ens_resolve`, as `allowance.owner` does.

**F6 (part).** Pastes and the output of a custom `doc_text` go through the same invisible-character
stripping as `default_doc_text`. `doc_search` and `websearch` outputs of type `text` are meant to be shown
to the user: keep them in status messages, but the app sends each node output that came from `doc_search`
or `websearch` with a `"source"` field (`"document"`, `"pasted text"`, `"web"`) next to `"output"`, so the
page can label it. Document the field in `docs/bridge_protocol.md`.

**F7. Tagger.** Addresses with an uppercase `0X` prefix are tagged; an address glued to a word character
is rejected (`ModuleError("front.tagger", "malformed_address")`) and not passed through untagged; `.5`
and `1,000` next to a currency are amounts (values `0.5` and `1000`).

**F8, F9, F10 (bridge).** A wallet disconnect reported by the page (a `hello` with no address, which the
server must now accept as "no wallet") clears the server's account so a prompt is refused with
`not_connected`; a socket close between receiving a prompt and `begin_run()` releases `_run_active`; a
`busy` rejection carries run `""` as the protocol document says. Read each finding for the exact place.
Document the address-less `hello` in `docs/bridge_protocol.md`.

**F13. Tests.** Replace the stale two-model fixture in `tests/pytest/test_app.py` and add a leakage test that
runs a `doc_search` node: no attachment text in any log, status (other than a labelled `text` output) or
error.

**F15.** `insufficient_balance` and `insufficient_allowance` keep their figures in `details` for the
local log, but the app does not forward `details` of these two codes to the page; the message is generic.

**F16.** `front/planner.py` and `dag/preflight.py` use the same contact-matching rule. Surface which one
you kept and why; do not invent a third.

## Leave alone
Cap double-charge for swap plus inserted approval; address in a URL path; `amount_sum` adding line items
and a printed total together; anything in `web/`.

## When you finish
Files changed, tests added, entries in the surfaced file, and any finding you did not fix with the reason.
