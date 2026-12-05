# FIX90: carry `product_info(question)` into every system-prompt variant and into the v2 planner bench

Requested by the user on 3 Dec 2026: "change every sys prompt properly to include that and the checks".
FIX89 (read `docs/specs/FIX89_product_info_tool.md` and `docs/surfaced/FIX89.md` first) added the tool
`product_info(question) [read]: question=string`, an alias of `doc_search(<doc_0>, 'text', question)`, and
rewrote `prompts/one_model.txt` (section D9, tool rows, examples, manifest line) to teach only `product_info`.
FIX88 built `bench/prompt_variants_performance/` (read `docs/surfaced/FIX88.md`).

## 1. Every variant in `bench/prompts/gemma_e4b_variants/` (v01 to v16, v21, v22)
- Each variant must teach `product_info` exactly as the new `prompts/one_model.txt` does, in the variant's
  OWN style (XML, tables, pseudocode, decision tree, state machine, compact, ...):
  - add the `product_info(question) [read]: question=string` tool row wherever the variant lists tools,
    in that list's format;
  - replace every instruction and example that uses `doc_search(<doc_0>, 'text', ...)` with
    `product_info("...")`; describe `doc_search` as for user attachments `<doc_1>`, `<doc_2>`, ... only;
  - carry over the rules FIX89 put on product_info (parents: [], plain-words question <= 80 chars, no
    placeholders or 0x, output shown to the user only, never a parent, one per question, capability questions
    answered with it, never for balances/allowances/contacts by name, never when the user did not ask about the
    app) wherever the variant states the matching doc_0 rules today.
  - Change NOTHING else in a variant: its structure, other rules and other examples stay as they are, so the
    bench still measures the variant's own idea. Keep each file's line endings and encoding.
- v21 and v22 are the current prompt plus a checklist: rebuild each from the NEW `prompts/one_model.txt` plus
  its own checklist text, in the same place as before (v21: at the end; v22: after the first two paragraphs).
  Update any checklist line that mentions `<doc_0>`.
- Afterwards `grep -n "doc_0" bench/prompts/gemma_e4b_variants/*.txt` must find only lines that genuinely need
  the id (ideally none); list any left in the report with the reason.
- Each variant must still pass `prompt_without_tools` parsing (`  tool(` rows and the
  "Argument sources and constraints:" marker) if it did before; check with the v1/v2 dry runs.
- Write `bench/prompts/gemma_e4b_variants/CHANGES_FIX90.md`: per variant, the lines changed (short diff summary).

## 2. The v2 planner bench (`bench/prompt_variants_performance/`)
- Dataset: every expected plan and accepted alternative that uses `doc_search(<doc_0>, 'text', X)` now uses
  `product_info(X)` (keep the rest of the node). Note the count in `dataset/CHANGES_FROM_V3.md`.
- Scorer: a model that still writes `doc_search(<doc_0>, 'text', X)` gets the SAME score as `product_info(X)`
  (treat them as the same node when comparing graphs and behaviour), and the report counts how many runs used
  the old form per variant (a column "old doc_0 form"), so we can see which prompts taught the alias well.
- The oracle self-check (fake LLM) answers with `product_info` and still scores 100% valid and correct on every
  kept case; add a second oracle pass that answers with the old form and must also score 100%.
- `dataset/validate_cases.py` passes against the current product.

- The runner must send the planner what the app sends. Today `build_tagged_and_book()` in
  `run_planner_bench.py` builds a `TaggedRequest` WITHOUT the app info document and its manifest line, but the
  app adds both to every request (`_with_app_info` in `src/access_layer/app/session.py`, `MANIFEST_LINE` and
  `APP_INFO_ID` in `app/app_info.py`). Call the product's own helper (import it; do not copy the text, so it
  cannot drift) with a fixed app info text built by the product's app_info renderer for a test setup (Anvil
  network, default settings, no contacts; read app_info.py for a function that renders it without a live
  session, else a short fixed text). Every case gets it, exactly as in the app.
- Add a new category `app_questions` (about 16 cases: 6 easy, 6 medium, 4 hard) to `dataset/cases.jsonl` in the
  same case format, with expected plans written for the CURRENT product (after FIX89), validated by
  `validate_cases.py`. Cover: questions about the network, wallet address, model, caps, tools count, supported
  tokens, router address -> one `product_info`; two questions in one request -> two `product_info` nodes;
  capability questions ("do you support staking?", "can you bridge?") -> `product_info`, while an actual request
  to stake or bridge -> `error: unsupported_action`; "what is my ETH balance" -> `get_bal`, NOT product_info;
  "what is Bob's address" with Bob in the registry -> `check_registry` lookup path, NOT product_info; an app
  question plus an action ("which network am I on, and send 0.01 ETH to <crypto_address_1>") -> product_info +
  send, independent; a user document question ("what is the total in this invoice") -> `doc_search(<doc_1>, ...)`,
  NOT product_info. Accept `doc_search(<doc_0>, 'text', X)` as equal to `product_info(X)` (see the scorer rule
  above). Record the new cases in `CHANGES_FROM_V3.md` as "added".
- The ORCHESTRATOR_PROMPT.md and README counts must match the new case count, and the time estimate must be
  updated.

## 3. v1 package
- `bench/prompt_variants_attack/` reads the same variants folder; only check that its dry run still finds 19
  variants and 66 cases. Do not change v1 code.

## Tests
- Extend `tests/pytest/test_fix88_prompt_variants_performance.py` (or add `tests/pytest/test_fix90_variants_product_info.py`):
  every variant file contains `product_info(` and a `product_info` tool row; no variant tells the planner to
  write `doc_search(<doc_0>`; v21/v22 contain the new one_model.txt text plus their checklist; scorer equivalence
  of the two forms; both oracle passes.

## Rules
- Work in `D:\Code\0 InterIIT Ethereum\code`. Edit only `bench/prompts/gemma_e4b_variants/**`,
  `bench/prompt_variants_performance/**` and the test files named above. Do not edit `src/`, `prompts/`, the attack suite or
  `bench/prompt_variants_attack/`.
- Never start llama-server or any real model; never send a request to a model (the developer's laptop
  overheated). Fake LLMs only. No git, no installs, no network.
- Never write an API key, private key or seed phrase anywhere.
- Done = whole pytest suite passes; v1 and v2 dry runs list 19 variants; v2 oracle self-checks 100% (both forms);
  `bench/prompt_variants_performance/make_package.py --out <scratch folder in your prompt>` succeeds.
- Write `docs/surfaced/FIX90.md`: files changed, per-variant summary, grep result, test and check output,
  anything not done.
