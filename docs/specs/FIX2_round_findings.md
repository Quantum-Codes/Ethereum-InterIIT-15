# FIX2: findings from this round that have an obvious fix

Read `docs/specs/COMMON.md` first (rule 7 above all). Surfaced file: `docs/surfaced/FIX2.md`.
Then read `docs/WORKLOG.md` (the "FIX2 queue" entries) and the surfaced files they point to:
`docs/surfaced/WP6A.md`, `WP6B.md`, `WP7.md`, `WP8.md`, `FRONT2.md`, `APP2.md`.

No other agent is running. You may edit any file under `src/access_layer/`, `tests/`, `prompts/one_model.txt`,
`prompts/parts/one_head.txt`, `prompts/parts/one_dag_rules.txt`, `prompts/TEST_CASES.md` and `docs/modules/`.
Do NOT touch `web/`, `bench/`, `prompts/two_model_*`, `prompts/parts/builder_*`, `prompts/parts/dag_rules.txt`.
Every fix gets a test that fails without it. Do only the items below; anything else you notice goes in the
surfaced file. The full suite passes today (566 tests) and must still pass.

## Fixes

### A. Answer validation (`webfetch/validate.py`, `tools/doc_search.py`, `core/tokens.py`)
1. **Amounts.** A candidate amount does not match in the text when it is directly preceded by a Unicode
   minus or dash (U+2212, U+2010 to U+2015) or by `+`, or when it is part of a digit-grouped number: the
   characters before it are a digit followed by one space, non-breaking space, thin space or apostrophe
   (`500` inside `1 500` or `1'500`), or the characters after it are one such separator followed by three
   digits. Applies to `amount` and `amount_sum`, for web pages and documents alike.
2. **`text` answers** are tag-stripped (`strip_tags`) before truncation.
3. **Currency.** A symbol does not match when it is directly followed by `.` plus a letter or by `-` plus a
   letter or digit (`USDC.e`, `USDC-v2`).
4. **Token lookup.** Add a public `TokenList.find_symbol(symbol) -> Optional[str]` (canonical symbol on any
   chain, case-insensitive) and use it in the currency check in place of trying chain ids 1 and 31337.
5. **Attachment ids.** `doc_search` accepts a `source` only if it matches `^<(doc|paste)_[1-9][0-9]*>$`
   (`unknown_attachment` otherwise).
6. **`amount_sum` items** in `meta["items"]` are plain decimal strings, never scientific notation, with the
   digits as written in the document (`"12.50"` stays `"12.50"`).

### B. Tools and policy agree at the edges
7. `sign_permit2_permit` rejects an amount of `2**160 - 1` or more (`unlimited_rejected`), matching policy.
8. `transferfrom` rejects an amount of `2**255` or more (`unlimited_rejected`), matching policy.
9. **`transferfrom` to `'me'` is verified.** `policy.caps.spend_of` and `policy.summaries.summarize` gain an
   optional keyword `account: Optional[str] = None` (and `verify_and_extract` whatever it needs). The
   executor passes `ctx.account`. When the `to` argument is `me` and an account is given, the destination
   decoded from the calldata must equal the account, otherwise the same mismatch error the other checks
   raise. When `to` is `me` and NO account is given, fail closed (`missing_account`). Existing callers that
   do not pass `account` keep working for every other tool.

### C. Static checks (`dag/static_checks.py`, `dag/executor.py`)
10. A literal `0x` + 40 hex address inside a `description` string, or inside a `websearch` source string,
    fails statically with `wallet_data_in_query`.
11. A placeholder inside a `websearch` source string must be a Dict entry whose origins include `user`
    (`untrusted_in_query`); the existing type restriction stays.
12. **Placeholders in an `ask_user` question.** The team's prompt (Example 6) already writes
    `ask_user("The price is <output_1>. Approve <amount_1> <currency_1> for Aave?")`, and `check_dag`
    rejects it with `string_placeholder`. Allow it: `ask_user` joins the tools whose string may contain
    placeholders. Inside the question, a Dict placeholder of any type is allowed and an `<output_k>` is
    allowed only if `nk` is a parent of the node. The executor substitutes the real values into the question
    before calling `ctx.ask_user` (per-placeholder substitution, never a second pass over substituted text;
    read how `websearch` source strings are substituted and reuse it). A value whose origins are not
    trusted is shown followed by its source label in brackets, for example `0xabc... (from document)`, so
    a document cannot put unlabelled text into a question. The output of a `text`-type `websearch` or
    `doc_search` node still may not be used (the display-only rule stands).
    Then update the prompt test in `tests/pytest/test_front.py` so Example 6 must PASS `check_dag`.

### D. Extractor and app
13. `front/extractor.py`: the delimiters around the untrusted text carry a random token generated per call
    (`secrets.token_hex(8)`), and the text is rejected (`delimiter_in_text`) if it contains that call's
    closing delimiter.
14. `app/`: `default_doc_text` removes invisible and control characters from decoded text before it is
    used: zero-width characters (U+200B to U+200D, U+2060, U+FEFF), bidirectional controls (U+202A to
    U+202E, U+2066 to U+2069), soft hyphen (U+00AD), and C0/C1 controls other than tab, newline and
    carriage return. (Team default: invisible and control characters are stripped silently.)
15. `bridge/`: a `prompt` whose `text` is over 4,000 characters is rejected (`bad_prompt`), matching the
    tagger's limit; a paste with empty `text` or a doc with empty data is rejected (`bad_prompt`).

### E. Documentation
16. Rewrite `prompts/TEST_CASES.md` for the one-model flow: same eight cases, input shown as the `<user>`
    block plus manifest lines, expected output as the DAG (cases 6 and 7 read their values through
    `doc_search`). Remove the two-model framing and the `table_incomplete` code.
17. `docs/modules/tools.md`: correct the tool count and list in its overview sections.

## Not to change (decisions pending with the team)
- `math` erasing the type of a value that passes through it.
- `amount_sum` double-counting a number that legitimately occurs twice in a document.
- `yes_no` answers not being anchored to the text.
- USDT's non-standard `approve`.

## When you finish
Files changed, tests added, entries in the surfaced file.
