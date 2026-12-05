# Surfaced: FIX5A (expiry time modes)

## Can a condition say "already expired" with today's grammar?
- Where: `dag/static_checks.py` (checks 4 and 8), `dag/parser.py`, `tools/math.py`; spec section "Surface".
- Question: which literals and operand kinds does a condition accept, and can `<output_k> <= 0` be written?
- What I did for now: nothing; the grammar is unchanged. Facts, each pinned by a test in `tests/pytest/test_dag.py`
  (`test_fix5a_condition_grammar_facts_for_already_expired`, `test_fix5a_expired_condition_runs_with_signed_seconds`):
  - A condition is `math(<operand> <op> <operand>)`, op in `> >= < <= == !=`, exactly two operands, and it
    needs its complementary partner node (cond_pairing).
  - Operand kinds accepted: `<amount_i>`, `<number_i>` placeholders, the literals `'yes'`/`'no'` and integer
    literals 2..20 only (`literal_ok`), and outputs of `get_bal`, `get_exchange_Rate`, `math`, `ask_user`,
    `websearch:yes_no|amount`, `doc_search:amount|amount_sum|yes_no`, `allowance`, `get_permit2_allowance`
    and `get_permit2_expiry_time` (display `'no'` only).
  - So `<output_1> <= 0` CANNOT be written: `0` and `1` fail `literal_bound`, `-1` fails `grammar`
    (no unary minus). `<output_1> < 2` is accepted but means "1 second or less left", not "expired" (differs
    only when exactly 1 second is left). `<output_1> <= <number_1>` works only when the user typed a number.
  - An exact "already expired" CAN be written with a zero made by a math node: n2 = `math(<output_1> - <output_1>)`,
    then the pair `math(<output_1> <= <output_2>)` / `math(<output_1> > <output_2>)` with parents `[n1, n2]`.
    Tested at runtime with expiration before, equal to, after now and 0: true, true, false, true.
- Options: (a) leave as is and teach the planner the n2 trick (one more prompt example); (b) allow the literal
  `0` (and maybe 1) in `literal_ok`; (c) provide a "now" or a `0` Dict entry. Each (b)/(c) changes the grammar.
- Risk if left as is: a small local model will not find the zero trick; "already expired" requests may fail
  `literal_bound` and be rejected. The prompt example 10 uses a user-typed `<number_1>` instead.

## Marker is inserted into a question without a source label: how it is recognised
- Where: `dag/executor.py:_resolve_arg` (`_is_chain_marker`); spec "inserted as is (it is a trusted tool output)".
- Question: `get_permit2_expiry_time` is declared `output_trusted=False` (FIX4A R4), so by default `ask_user`
  adds a source label to it. The spec says no label, and calls it trusted. Which rule decides?
- What I did for now: tool stays `output_trusted=False` (so it still cannot feed any amount/address/token and
  `math` still lowers trust). In the executor, a substituted value gets no label only when the whole value is
  one marker (`core.parse_marker`) AND its origins contain `chain` AND are a subset of
  `{chain, user, address_book}`. A marker-shaped string from a document, web page, ens or paste origin keeps its
  label (test `test_fix5a_forged_marker_from_untrusted_source_keeps_its_label`). Origins can include `user`
  because the tool's literal arguments are user-origin.
- Options: make the tool `output_trusted=True` (would make `display='no'` seconds trusted and drop labels
  everywhere; not done); or carry the tool name on `Value` (larger change).
- Risk if left as is: the `display='no'` seconds in a question still show a label such as "(typed by you, read
  from the chain)"; harmless.

## A marker longer than 12 digits
- Where: `tools/get_permit2_expiry_time.py`, spec regex `-?[0-9]{1,12}`.
- Question: Permit2 expirations are uint48; a "never expires" value (2^48-1, 15 digits) minus now has 15 digits,
  which the shared regex cannot hold. The spec says do not clamp.
- What I did for now: `display='yes'` raises `expiry_out_of_range` (fail closed). `display='no'` still returns the
  big integer. Test `test_fix5a_expiry_time_display_yes_returns_marker`.
- Options: widen the regex to 15 digits (page must agree, FIX5B); clamp (spec forbids); return a text.
- Risk if left as is: the run fails (error) when a user asks to DISPLAY the expiry of an allowance set to the
  uint48 maximum.

## Where the `display` value is checked
- Where: `dag/static_checks.py` (string branch of check 4), `tools/get_permit2_expiry_time.py:run`.
- Question: spec gives no error code for a wrong literal.
- What I did for now: new code `bad_display` (static and at run time) for any string other than exactly
  `'no'`/`'yes'` (case-sensitive; `'YES'` is rejected). A placeholder or `<output_k>` is `arg_type` (as the spec
  says); a missing fourth argument is `arg_count`. A string containing a placeholder is `string_placeholder`.
- Options: a different code name; case-insensitive match.
- Risk if left as is: none known.

## The display output as a parent
- Where: `dag/static_checks.py:kind_of`.
- Question: "accepted only inside an ask_user question and as a final node output": may a display node have
  children that do not use its output?
- What I did for now: only the reading of its value is restricted (by kind). A node that lists the display node as
  parent without referencing it is allowed (same as an ordinary read tool). Unlike `text` outputs of
  `doc_search`, no `text_output_used` rule was added.
- Options: reuse the `text_output_used` rule for display nodes (no children at all except `ask_user` readers).
- Risk if left as is: a display value could be passed to an `ask_user` of an unrelated branch; harmless.

## Untrusted-text stripping rule
- Where: `webfetch/validate.py:_MARKER_FORM`.
- Question: "anything of the form `<:word:anything>`": what is `word` and `anything`?
- What I did for now: `<:[A-Za-z0-9_]+:[^>]*>`, applied inside the existing fixed-point loop of `strip_tags`
  (so it also runs from `clean_untrusted_text`, doc_search, websearch and `text` answers). Invisible characters
  are removed before it. A stray `<:x:` with no closing `>` is not stripped (it cannot match the marker regex either).
- Options: stricter or looser `word` set.
- Risk if left as is: text such as `<:smile:>` in a document disappears from what the extractor sees.

## Prompt changes beyond the table
- Where: `prompts/parts/one_dag_rules.txt`, `prompts/one_model.txt` (regenerated as head + rules, bytes).
- What I did: table line with `display=string`; one rule line; Example 9 now uses `'yes'` in an `ask_user`
  question (and its wording says "time left"); new Example 10 (condition with `'no'`, `< <number_1>` pair, user
  typed number). `tests/pytest/test_front.py` expects examples 1..10. `two_model_*` and `builder_*` prompts were not touched
  (out of scope), so they do not mention the fourth argument yet.
- Risk if left as is: the two-model prompts still teach the three-argument form and would fail `arg_count`.

## Other points
- `meta["expired"]` is now `left <= 0` (same as before). `meta["seconds_left"]` is signed.
- `app/session.py` and `runner/run.py` only special-case `get_permit2_allowance` for "(expired)"; the expiry tool
  needs nothing there (runner test `test_fix5a_runner_shows_display_marker_as_final_output`).
- Not tested: rendering of the marker by the page (FIX5B), a real chain, a real local model reading the prompt.
- Existing leftovers of pastes in `dag/executor.py` (`("doc", "paste")` check) and `webfetch/validate.py:_TAG` are
  the defensive pieces FIX4A R3 kept; not changed.
