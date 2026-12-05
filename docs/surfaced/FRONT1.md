# FRONT1 Surfaced Questions, Assumptions, and Cross-Module Findings

## 1. Prompt Example 6 (`ask_user` with `<output_1>`) fails `dag/static_checks.py` (`string_placeholder`)
- Where: `prompts/two_model_2_dag_builder.txt` (Example 6, line 186) vs `src/access_layer/dag/static_checks.py` (`STRING_TOOLS`, lines 30 & 270-272)
- Question: `two_model_2_dag_builder.txt` Example 6 emits `ask_user("The price is <output_1>. Approve <amount_1> <currency_1> for Aave?")`. However, `static_checks.py` sets `STRING_TOOLS = {"websearch"}` and raises `string_placeholder` for any `<...>` placeholder inside a quoted string on any tool other than `websearch` (including `ask_user`).
- What I did for now: Left `dag/static_checks.py` untouched (Rule 5) and kept `planner.py` validating all DAGs via `check_dag(nodes, entries)` so Example 6 fails `check_dag` with `string_placeholder` (triggering retry -> `plan_failed`).
- Options:
  - Add `"ask_user"` to `STRING_TOOLS` in `dag/static_checks.py` (and ensure `executor.py` substitutes placeholders inside `ask_user` strings safely).
  - Or update `prompts/two_model_2_dag_builder.txt` Example 6 so `ask_user` does not embed placeholders inside its question string.
- Risk if left as is: Any real LLM following Example 6 to include a price or amount in an `ask_user` prompt will always fail `check_dag` and abort planning with `plan_failed`.

## 2. `check_registry` matching rule vs `MULTIPLE` disambiguation and `dag/preflight.py`
- Where: `docs/specs/FRONT1_planner.md` (lines 67-70), `src/access_layer/tools/check_registry.py` (lines 22-25), `src/access_layer/dag/preflight.py` (`_normalized_book`, `_pick_contact`), `prompts/TEST_CASES.md` (Case 2)
- Question: `FRONT1_planner.md` instructs `planner.py` to return `MULTIPLE <option_i>` on several matches and `NONE` on none, while simultaneously requiring "the SAME rule `check_registry` uses today (read its code and doc); do not invent another." However:
  1. `tools/check_registry.py` (`docs/modules/tools.md`) does exact `.strip().lower()` matching and silently collapses keys differing only in case or spacing (last one wins), so `check_registry` itself can never return `MULTIPLE`.
  2. `dag/preflight.py` does the opposite: it raises `duplicate_contact` on case/space-colliding keys and uses prefix matching (`low.startswith(q)`), which produces `MULTIPLE` when e.g. `"Alice"` matches `"Alice Work"` and `"Alice Home"`.
  3. Meanwhile `tag_request` only tags whole-word matches of keys present in `address_book`, so `"Alice"` would not even be tagged as `<name_1>` if only `"Alice Work"` and `"Alice Home"` were in `address_book`.
- What I did for now: Used `check_registry`'s exact `.strip().lower()` matching (no prefix matching), and instead of silently overwriting on case/space-colliding `address_book` keys, collected all matching `(orig_key, addr)` pairs so >1 matching keys produce `MULTIPLE <option_1> | <option_2> ...` (failing closed via `choose` rather than silently picking the last entry).
- Options:
  - Keep exact `.strip().lower()` matching (and `MULTIPLE` only on case/space collisions).
  - Switch both `planner.py` (and `tagger.py` prefix/first-name awareness, or `check_registry.py`) to `preflight.py`'s case-insensitive prefix matching (`low.startswith(q)`) so `"Alice"` matches `"Alice Work"` and `"Alice Home"`.
- Risk if left as is: Queries using a short first name when `address_book` only holds full names (`"Alice Work"`, `"Alice Home"`) will neither tag `"Alice"` in `tagger.py` nor match via `planner.py`, whereas queries with `"Alice"` and `"alice "` behave differently between `planner.py` (`MULTIPLE`) and `dag/preflight.py` (`duplicate_contact`).

## 3. `TEST_CASES.md` Case 8 `<number_3> <currency_1>` vs `tagger.py` `<amount_i>` adjacency rule
- Where: `prompts/TEST_CASES.md` (Case 8, lines 114 & 141) vs `docs/specs/FRONT1_planner.md` (line 44)
- Question: In `TEST_CASES.md` Case 8, `"above <number_3> <currency_1>"` uses `<number_3>` for a price threshold written directly before a currency. Under `FRONT1_planner.md` ("`<amount_i>` (a number directly before or after a currency), `<number_i>` (any other number)"), `tag_request` tags a number before a currency as `<amount_i>` rather than `<number_i>`. (Note: `math` accepts both `amount` and `number`, so `check_dag` passes either way, though `send`/`swap` accept only `amount`.)
- What I did for now: Implemented `tag_request` literally per `FRONT1_planner.md` (any number separated from a currency only by whitespace is `<amount_i>`).
- Options:
  - Accept `<amount_i>` in Case 8 when produced by the stand-in tagger (still valid in `cond math(<output_15> > <amount_i>)`).
  - Wait for the teammate's semantic anonymizer to distinguish payment amounts from price thresholds.
- Risk if left as is: Minor placeholder type difference (`<amount_i>` instead of `<number_i>`) on price-comparison phrases; additionally, a real payment amount separated from its currency by words (e.g. `"send 10 of USDC"`) is tagged as `<number_i>` and will fail `send`/`swap` `arg_type` checks.

## 4. `TokenList` has no public method to list default token symbols
- Where: `src/access_layer/core/tokens.py` (`TokenList`) vs `src/access_layer/front/tagger.py` (`_default_currency_symbols`)
- Question: `COMMON.md` Rule 4 forbids reaching into another module's private helpers (`TokenList._by_key`), but `TokenList` exposes only `get(symbol, chain_id)` and no public `symbols()` or iteration method.
- What I did for now: Verified the known default symbol tuple `("ETH", "WETH", "USDC", "USDT", "DAI")` through `default_token_list().get(sym, 1)` rather than accessing `_by_key`.
- Options:
  - Add a public `symbols()` method or property to `TokenList` in `core/tokens.py`.
  - Keep the explicit symbol list in `tagger.py`.
- Risk if left as is: If a new token is added to `_MAINNET` in `core/tokens.py`, `tagger.py` will not automatically recognize it until added to `_KNOWN_DEFAULT_SYMBOLS`.

## 5. Tagger boundary and normalization interpretations
- Where: `src/access_layer/front/tagger.py`
- Question: Several details were underspecified for the stand-in tagger:
  1. Whitespace-only input (`"   "`): treated as `empty_request` (conservative) rather than wrapping empty spaces in `<user>   </user>`.
  2. Trailing sentence punctuation on URLs (`https://a.com/inv.`), ENS names (`vitalik.eth.`), and numbers (`100.`): stripped trailing sentence punctuation (and unmatched `)` / `]`) so placeholders stay valid for `websearch`/`ens_resolve`/`math`.
  3. Deduplication canonicalization: case-insensitive for `crypto_address`, `ens`, `currency` (stored uppercase), and `name`; exact string match for `url`, `amount`, and `number` (so `"10"` and `"10.0"` keep distinct entries).
  4. Span overlap priority: `url` > `crypto_address` > `ens` > `currency` > `name` (longest match first) > `amount`/`number`, then numbered left-to-right by start offset.
  5. Numbers inside `1,000`, `ERC-20`, `2024-01-15`, `.5`, `100USDC`, or 64-hex hashes are excluded to avoid partial/corrupted tags.
- What I did for now: Implemented these conservative span and boundary rules and documented them here and in `docs/modules/front.md`.
- Options: Adjust any individual regex/canonicalization rule (e.g., allow `1,000` or `.5`, or keep original lowercase currency string).
- Risk if left as is: Inputs with comma-formatted numbers (`1,000`) or leading-dot decimals (`.5`) leave those numbers untagged (though `TokenList.to_base_units` rejects `1,000` anyway).

## 6. What the stand-in tagger lets through to a cloud model that a real anonymizer would not
- Where: `src/access_layer/front/tagger.py`
- Question / Gap: Because `tagger.py` is a regex/dictionary stand-in, the following sensitive items stay in plain text and would be sent to a cloud LLM:
  1. Capitalized person/entity names not present in `address_book` (explicitly noted in spec).
  2. Token symbols outside `default_token_list()` (e.g. `WBTC`, `LINK`, `UNI`, `ARB`, `PEPE`).
  3. Non-`.eth` naming systems and identifiers (`.sol`, `.cb.id`, `.lens`, email addresses, `@handles`).
  4. Non-grammar numbers: number words (`"five hundred"`), comma-grouped amounts (`"1,000"`), negative/scientific numbers (`"-5"`, `"1e6"`), currency-prefixed symbols without space (`"$500"`, `"€100"`), or numbers attached to tokens (`"100USDC"`).
  5. Non-lowercase-`0x` hex addresses (`0X...`), 64-hex transaction hashes, non-EVM addresses (BTC/Solana), and free-form memos, dates, or invoice text.
- What I did for now: Documented these limits in the `tagger.py` module docstring, `docs/modules/front.md`, and here.
- Options: Replace `tagger.py` with the teammate's local NER/anonymizer model when ready.
- Risk if left as is: Using a remote cloud LLM with the stand-in tagger can leak unlisted names, unsupported token symbols, hashes, and contextual metadata.

## 7. Prompt vs. code differences in `planner.py` (`check_registry`, task-table enforcement, `math` bounds, `<paste>`/`<doc>`/`<web>`, `choose` signature)
- Where: `src/access_layer/front/planner.py`, `prompts/two_model_1_planner.txt`, `prompts/two_model_2_dag_builder.txt`, `src/access_layer/dag/static_checks.py`, `src/access_layer/dag/preflight.py`
- Question:
  1. **Code fences**: Prompts forbid code fences, while `FRONT1_planner.md` calls `"code fence that does not parse"` a failure. I unwrapped a single clean outer ```` ```yaml ... ``` ```` fence and rejected prose or malformed fences; strict no-fence rejection is the alternative.
  2. **`check_registry` and task-table alignment in Model 2**: `two_model_2_dag_builder.txt` states the DAG never contains `check_registry` and every tool node must use a tool from Model 1's task table, whereas `check_dag` allows `check_registry` and does not inspect Model 1's task table. I explicitly rejected `check_registry` in Model 2's DAG, and left tool-vs-task-table cross-checking unenforced beyond `check_dag` so legitimate synthetic test cases are not over-constrained.
  3. **`math` literal bounds and yes/no operand order**: `two_model_2_dag_builder.txt` D2 mentions "small whole numbers that come from counting words" without stating the `2..20` bound (`check_dag` rejects `0`, `1`, `21+` with `literal_bound`), and `static_checks.py` Check 5 requires `'yes'`/`'no'` literals on the right-hand side of `==`.
  4. **Untrusted `<paste>`, `<doc>`, `<web>` segments**: Both prompts describe `<paste>`, `<doc>`, `<web>` tags, while `FRONT1` only exposes `tag_request(text, address_book)` producing `<user>...</user>`. `plan()` still accepts pre-built `TaggedRequest` objects containing those tags.
  5. **`choose` signature mismatch**: `FRONT1` passes `(question: str, options: list[str])` (contact names only), whereas `dag/preflight.py` passes `(name: str, candidates: list[tuple[str, str]])`.
  6. **Builder `action: error` and `transcript` scope**: Mapped Model 2's `action: error` (`table_incomplete`/`forbidden_flow`) directly to `planner_error` (no retry), included system prompts and retry turns in `PlanResult.transcript`, and counted `MAX_PLANNER_TURNS = 6` as logical planner turns (each allowing 1 retry).
- What I did for now: Implemented the conservative checks described above without modifying `prompts/` or `dag/`.
- Options: Align `prompts/` and `dag/` (e.g., document `2..20` in D2, decide whether `planner.py` should strictly reject all code fences or enforce `dag_tools <= task_tools`, and add `paste`/`doc`/`web` tagging helpers if APP1 needs them).
- Risk if left as is: Model 2 choosing `0`/`1`/`>20` literals or `'yes' == <output_1>` will fail `check_dag` and consume the single retry.

## 8. Tests not executed (`COMMON.md` Rule 8: no shell commands)
- Where: `tests/pytest/test_front.py`
- Question: Rule 8 prohibits running shell commands, so `pytest` could not be executed locally after updating `tests/pytest/test_front.py` to fix the failures reported in `docs/surfaced/_front_failures.txt`.
- What I did for now: Fixed the fake LLM fixture in `test_planner_multiple_choose_and_failures` (`<name_1>` instead of raw `"Alice"`), made `test_llm_request_failed_and_bad_messages` accept `{"request_failed", "timeout"}` for the closed loopback port while adding deterministic `request_failed` tests (accept-and-close loopback socket and `URLError` redaction), and separated the short timeout client in `test_llm_error_paths_omit_api_key_and_headers` so non-timeout cases do not flake under load.
- Options: Orchestrator runs `.venv/Scripts/python.exe -m pytest -q tests/pytest/test_front.py` (and the full suite) to verify all 18 tests pass.
- Risk if left as is: Test edits remain unverified at runtime until the orchestrator runs `pytest`.
