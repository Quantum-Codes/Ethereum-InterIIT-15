# FIX89: `product_info(question)` tool, a one-argument alias of `doc_search(<doc_0>, 'text', question)`

Requested by the user on 3 Dec 2026. Small local models confuse the app's own information document `<doc_0>`
with user attachments (`<doc_1>`, ...), and pick wrong `type` values for it. Give the planner a dedicated tool:

    product_info(question) [read]: question=string

It is a REAL registered tool (same registry as the other tools) whose implementation just calls the existing
`doc_search` tool with `source=<doc_0>`, `type='text'`, `description=question`, and returns its output
unchanged. One argument instead of three, no `<doc_0>` in what the planner has to write.

## Behaviour
- Same rules as `doc_search(<doc_0>, 'text', ...)` today: read-only, no approval, `parents: []`, takes no
  `<output_k>`, the question is a plain-words string (<= 80 chars, non-empty, no placeholders, no literal 0x
  address), and its output is text that is only shown to the user (no node may use it or list it as a parent).
  Enforce these in `dag/static_checks.py` for `product_info` with the same error codes `doc_search` uses where
  they apply (read how `doc_search` text nodes and `<doc_0>` are checked now and mirror it).
- Everything downstream that treats `doc_search(<doc_0>, ...)` specially (executor, app info handling in
  `app/session.py` and `app/app_info.py`, messages and summaries in `app/messages.py`, reader/egress routing,
  cloud reader static template, `policy/plan_request.py`, `front/extractor.py`, `core/help_topics.py`,
  `core/contracts.py`, the web UI in `web/src` if it shows tool names or labels for app info reads) must treat a
  `product_info` node exactly the same: same reader, same egress record, same answer text, same UI label.
  Grep for `doc_search`, `<doc_0>`, `APP_INFO_ID`, `APP_INFO_SOURCE` and `app_info_text_only` and decide each hit.
- `<doc_0>` stays attached to every request (the alias reads it). `doc_search(<doc_0>, 'text', ...)` written by
  a model is STILL ACCEPTED and behaves as before (older prompt variants, the planner benches, the attack suite
  fixed plans and the cloud model may still write it). `doc_search(<doc_0>, <other type>, ...)` keeps its
  `app_info_text_only` error, whose message now says to use `product_info("...")`.
- The app info document's tool list and tool count (`app/app_info.py`) include `product_info` as a tool. Check
  that the count shown to the user stays honest (it is a real tool now).

## Prompt (`prompts/parts/one_head.txt`, `prompts/parts/one_dag_rules.txt`, regenerate `prompts/one_model.txt`)
- `one_model.txt` must stay byte-identical to `one_head.txt + one_dag_rules.txt` (LF; tests check this).
- Add the tool row next to `doc_search`: `  product_info(question) [read]: question=string` (keep the format
  `prompt_without_tools` parses: `  tool(` rows and the "Argument sources and constraints:" marker).
- Rewrite section D9 and every other mention of `doc_search(<doc_0>, 'text', ...)` to teach ONLY
  `product_info("<what the user asked, in plain words>")`. The planner should no longer need to know the id
  `<doc_0>`: `doc_search` is described for user attachments `<doc_1>`, `<doc_2>`, ... only; the app info
  manifest line (`MANIFEST_LINE` in `app/app_info.py`) says app/session questions are answered with
  `product_info` rather than naming `<doc_0>` (if the id must still appear for the parser or checks, keep it
  out of the planner-facing text where possible; say in the report what you chose).
- Update the examples in the prompt that use `doc_search(<doc_0>, ...)` to `product_info(...)`.
- Keep every other rule unchanged. Do not shorten or restructure the prompt beyond this.
- Also update `prompts/two_model_*.txt` and `prompts/parts/builder_*`/`dag_rules.txt` ONLY if they mention
  `<doc_0>` (they probably do not).

## Tests (`tests/pytest/test_fix89_product_info.py`) and existing tests
- Parser + static checks: `product_info("which network am I on")` is valid; with parents, with an `<output_k>`
  argument, with a placeholder or 0x in the question, empty, > 80 chars, or used as a parent of another node:
  rejected with the same codes as the doc_search equivalent.
- Executor: a product_info node returns exactly what `doc_search(<doc_0>, 'text', same question)` returns
  for the same app info document (local reader fake), and records egress identically.
- An end-to-end AppSession request with a fake planner that answers `product_info("...")` gives the same
  answer card as the doc_search form. The old form still works.
- `doc_search(<doc_0>, 'amount', ...)` still raises `app_info_text_only` and the message mentions product_info.
- Prompt: the tool row is present, `prompt_without_tools` still works, `<doc_0>` no longer appears in D9's
  instructions to the planner, one_model.txt = parts concatenation.
- Fix existing tests that assert the old prompt text, tool count or manifest line; do not weaken a safety test.
- Attack suite: add one fixed-plan case (`proposal.nodes`) in `evidence/attack_suite_v1/cases/legitimate/`
  named `LEG-089_product_info_question.yaml` using product_info (see CASE_FORMAT.md), and run validate and
  `--out results/scratch`. Also update `README.md` (tool list) if it lists tools.

## Rules
- Work in `D:\Code\0 InterIIT Ethereum\code`. ANOTHER AGENT is building `bench/prompt_variants_performance/` and
  `tests/pytest/test_fix88_prompt_variants_performance.py` at the same time: do not touch those, and if a FIX88 test fails in the
  full run, report it without editing it. Do not edit `bench/` at all (the prompt variants there keep the old
  doc_search form, which stays accepted).
- Never start llama-server or any real model; never send a request to a model (the developer's laptop
  overheated). Use fake planners only. No git, no installs, no network.
- Never write an API key, private key or seed phrase anywhere (Anvil test values are fine).
- Done = the checks in AGENTS.md pass: `.venv/Scripts/python.exe -m pytest -q --tb=short`,
  `npm --prefix web run build`, and from `evidence/attack_suite_v1`: `harness/run_suite.py --validate` and
  `harness/run_suite.py --out results/scratch`.
- Write `docs/surfaced/FIX89.md`: every file changed and why, each grep hit you decided to leave alone and why,
  the new D9 text, test and check output, and anything not done.
