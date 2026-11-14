# FIX5A: `get_permit2_expiry_time` returns time left, with a math mode and a display mode

Read `docs/specs/COMMON.md` (rule 7 above all) and `docs/specs/FIX4A_team_rulings_python.md` section R4
(the tool as it exists now). Surfaced file: `docs/surfaced/FIX5A.md`. This is a TEAM ruling of 15 Nov and
replaces the value definition in FIX4A R4.

Another agent (FIX5B) is editing `web/` at the same time. Do not touch `web/`, `bench/`,
`prompts/two_model_*`, `prompts/parts/builder_*`, `prompts/parts/dag_rules.txt`.
You may edit anything under `src/access_layer/`, `tests/`, `prompts/one_model.txt`,
`prompts/parts/one_head.txt`, `prompts/parts/one_dag_rules.txt`, `prompts/TEST_CASES.md`, `docs/modules/`,
`docs/bridge_protocol.md`. Every change gets a test that fails without it; the suite passes today and must
still pass. `prompts/one_model.txt` stays the exact concatenation the prompt test expects.
You cannot run anything; the orchestrator runs the suite and sends failures.

## The tool
`get_permit2_expiry_time(token, owner, spender, display)`

- `token`, `owner`, `spender`: unchanged.
- `display`: required fourth argument, the literal `'no'` or `'yes'` only (the literal forms the static
  checks already allow; a placeholder or an `<output_k>` here is `arg_type`).
- Let `left = expiration - now`, in whole seconds, where `now` is the same clock the tool uses today
  (`ctx.config["now_ts"]` or the wall clock). `left` is signed: negative or zero means expired. An
  allowance that was never set (expiration 0) gives a large negative number; keep it, do not clamp.
- `display = 'no'` (for arithmetic and conditions): the value is the integer `left`.
  Output kind `output:get_permit2_expiry_time`. Accepted by `math`, by conditions and inside an `ask_user`
  question; by no amount, address or token argument of any tool (as today).
- `display = 'yes'` (for showing to the user): the value is the string `<:days_until:LEFT>` where LEFT is
  the same signed integer in plain decimal digits (for example `<:days_until:259200>`, `<:days_until:-45>`).
  The page turns this into readable text. Output kind `output:get_permit2_expiry_time:display` (follow the
  way `doc_search` derives its kind from its `type` argument). Accepted ONLY inside an `ask_user` question
  and as a final node output; `math`, conditions and every tool argument reject it (`arg_type`).
- A second marker form, `<:date_from_now:LEFT>`, is reserved with the same meaning of LEFT (the page shows
  a calendar date). No tool emits it yet; put the two marker formats and one shared builder/regex in ONE
  place (`core/` is fine) so another tool can use either later:
  `^<:(days_until|date_from_now):(-?[0-9]{1,12})>$`.
- `meta`: keep `expiration`, `expired`, `seconds_left` (now signed, equal to `left`), `nonce`.
- Untrusted text can never forge a marker: `strip_tags` / `clean_untrusted_text` in
  `webfetch/validate.py` must also remove anything of the form `<:word:anything>` from document and web
  text (test with a document containing `<:days_until:99999>`).
- When a marker value is substituted into an `ask_user` question it is inserted as is (it is a trusted
  tool output; no source label), and the question otherwise keeps today's rules.

## Prompt
Update the tool table line and add or adjust one example each: a condition
(`get_permit2_expiry_time(..., 'no')`, "if it has already expired / expires in less than <number_1>
seconds then ...") and a display (`get_permit2_expiry_time(..., 'yes')` as a final output or inside an
`ask_user` question). State the rule in one line: `'no'` for math and conditions, `'yes'` only to show
the user. Keep the table in the regular one-line-per-tool form the prompt test parses.

## Surface in `docs/surfaced/FIX5A.md`
- How a condition can express "already expired" (comparison with zero): say exactly which literals and
  operand kinds a condition accepts today and whether `<output_k> <= 0` or an equivalent can be written.
  If it cannot, do NOT change the condition grammar; report it.
- Anything else you had to interpret.

## When you finish
Files changed, tests added and rewritten, entries in the surfaced file, anything not done with the reason.
