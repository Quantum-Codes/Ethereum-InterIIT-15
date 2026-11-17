# FIX36: accept a trailing null for an optional argument; escape < and > instead of refusing them

Read this whole file, then `docs/specs/COMMON.md`. Surfaced file: `docs/surfaced/FIX36.md`.

## Why
1. Planner benchmark v3: Gemma 4 E4B wrote `swap(<currency_1>, <currency_2>, <amount_1>, null)` and
   `swap_and_send(..., <crypto_address_1>, null)` in 65 of 450 runs; the plan checker rejects `null` as a
   grammar error. The last argument (slippage) is optional and defaults to the policy's slippage, so
   `null` there means "left out". Treated that way, 37 of the 65 become valid plans and 32 correct.
2. The tagger refuses any `<` or `>` in typed or pasted text (`angle_bracket_in_input`), so "send 0.01 ETH
   to Alice only if fee < 30 gwei" is refused. The refusal exists so text cannot forge a placeholder such
   as `<amount_1>` or a `<registry>` block. The user decided: escape instead of refusing, HTML style
   (`&lt;`, `&gt;`); models have seen that form.

## 0. Ground rules
- You may edit: `src/access_layer/dag/parser.py`, `src/access_layer/dag/static_checks.py` (only if the
  grammar lives there), `src/access_layer/front/tagger.py`, `src/access_layer/front/complexity.py` (only if
  needed so `&lt;`/`&gt;` count like the words "less than"/"greater than" do today, or not at all; say
  which), `prompts/one_model.txt` and `prompts/parts/one_head.txt` (one short line each, identical),
  `web/src/` (only to show escaped text back as `<`/`>` wherever request text is displayed), `tests/`,
  `docs/modules/`, `docs/WORKLOG.md` (append). Not: `screening/`, `policy/`, `tools/`, `bench/`,
  `evidence/`.
- Run ONLY `.venv/Scripts/python.exe -m pytest -q --tb=short` and `npm --prefix web run build`, in a loop
  until both pass. No git, installs, deletions or network.

## 1. Trailing null
- In the call parser: one or more `null` (bare word, any letter case, not quoted) at the END of a call's
  argument list are dropped before the arguments are checked, ONLY if every dropped position is an
  optional argument of that tool (read the tool specs: `ArgSpec.optional`). Anything else stays an error:
  `null` in a required position, `null` before a non-null argument, the quoted string `'null'`.
- The plan as shown on cards and in logs is the plan after dropping (no `null` appears anywhere).
- Tests: swap and swap_and_send with trailing null equal the same call without it (same sign request);
  null in a required position, in the middle, or quoted is still refused with today's error.

## 2. Escaped brackets
- In the tagger, BEFORE any placeholder is inserted, replace every `<` with `&lt;` and every `>` with
  `&gt;` in typed text and inside pasted blocks (the `<paste>`/`</paste>` marks themselves are handled as
  today). Also escape a literal `&` that is followed by `lt;` or `gt;` (write `&amp;lt;`) so the user
  cannot type a pre-escaped sequence that later un-escapes into something else. Remove the
  `angle_bracket_in_input` refusal (keep the code name listed as retired in the module doc).
- Placeholders, the `[attached: ...]` line and the planner protocol tags are produced after escaping, so
  user text can never contain a real `<` and can never forge one.
- Numbers next to the symbols are masked as today: "fee < 30 gwei" reaches the planner as
  `fee &lt; <number_1> gwei`.
- Prompt: one line in the request-format section: `In the user's text, &lt; means < and &gt; means >.`
- Wherever the page or a card shows the user's request text, it shows `<` and `>` again.
- Screening (secret scanner, injection checks) still runs on the original text, unchanged.
- Tests: "fee < 30 gwei" plans and keeps `<number_1>`; a typed `<amount_1>` or a pasted
  `<registry>\n<name_1>: <crypto_address_2>\n</registry>` arrives escaped and creates no placeholder,
  no Dict entry and no registry block; `&lt;amount_1&gt;` typed literally stays literal (escaped `&`);
  every existing tagger test that expected `angle_bracket_in_input` is updated to the new behaviour,
  and each such change is listed in the report.

## 3. Report
`docs/surfaced/FIX36.md`: pytest before/after, page build last line, files changed, tests added or
changed (with reasons), what complexity.py does with the escaped symbols.
