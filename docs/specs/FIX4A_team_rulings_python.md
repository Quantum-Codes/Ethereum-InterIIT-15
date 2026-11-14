# FIX4A: team rulings of 14 Nov, Python side

Read `docs/specs/COMMON.md` (rule 7 above all). Surfaced file: `docs/surfaced/FIX4A.md`.
Then read the section "Team rulings, 14 Nov" at the end of `docs/WORKLOG.md`.
The team has ruled on five orchestrator decisions. This file implements four of them. These are TEAM
decisions: implement them as written even where an earlier spec or review says the opposite.

Another agent (FIX4B) is editing `web/` at the same time. Do not touch `web/`, `bench/`,
`prompts/two_model_*`, `prompts/parts/builder_*`, `prompts/parts/dag_rules.txt`.
You may edit anything under `src/access_layer/`, `tests/`, `prompts/one_model.txt`,
`prompts/parts/one_head.txt`, `prompts/parts/one_dag_rules.txt`, `prompts/TEST_CASES.md`, `docs/modules/`,
`docs/bridge_protocol.md`, `README.md`, `examples/app_settings.json`.
Every change gets a test that fails without it. The suite passes today (595 tests) and must still pass
(tests that assert the OLD behaviour are rewritten to assert the new one, not deleted without replacement).
`prompts/one_model.txt` must stay the exact concatenation of `parts/one_head.txt` and
`parts/one_dag_rules.txt`. You cannot run anything; the orchestrator runs the suite and sends failures.

## R1. Raw spender addresses are accepted when the user supplied them (veto of decision 3)
- `approve`, `permit` and `sign_permit2_permit` accept, as `spender`, either a name from the spender table
  (as today) or an address whose origin is trusted: typed by the user in the request (a Dict entry with
  origin `user`) or resolved from the address book. `raw_spender_rejected` is no longer raised for these.
- Rule D17 stays: an address whose origins include a document, a paste, the web or any other untrusted
  source is still refused as a spender, statically where the kind is known and in policy at run time
  (keep the existing error code used for an untrusted spender; if none exists, `untrusted_spender`).
  An ENS result as spender: keep whatever the code does today and surface what that is.
- The approval summary for a raw-address spender shows the full address and the line
  "Spender is not in the known-contract list". A table name still shows its name and address as today.
- Policy verification (`policy/_verify.py`, caps, summaries) must accept the raw spender and still check
  that the calldata or typed data names exactly that address.
- Prompt: update the tool table and rules so the planner may pass an address placeholder as spender.
  The prompt test that parses the tool table against `ArgSpec.accepted` must still pass.

## R2. A remote extractor warns and does not block (change to decision 12)
- Remove the `extractor_not_local` refusal in `app/session.py` (both places).
- Instead, when the local-model setting is not loopback (or `llm_is_local` is False) and
  `allow_remote_extractor` is false, and the prompt has attachments or the DAG has a `websearch` or
  `doc_search` node, the app sends a warning and continues. Wire format: the `status` message of the phase
  where it is first known (`tagging` for attachments, `checking` for web/doc nodes) carries
  `detail.warnings: ["extractor_not_local"]` (array of code strings; send it once per run).
- With `allow_remote_extractor` true no warning is sent. The setting keeps its name.
- The warning is also written to the local log (code only, no attachment text).
- Update `docs/bridge_protocol.md`, `docs/modules/app.md` and the README table (the README must say
  plainly that with a non-local model, document and web text leaves the machine and the user is warned).

## R3. A paste is ordinary request text (veto of decision 9)
The page now shows the user a confirmation dialog before any pasted text enters the box, and after "Yes"
the text is plain typed text. So on the server:
- Remove the `paste` attachment kind everywhere: the bridge rejects `{"kind":"paste"}` with `bad_prompt`
  like any unknown kind; `front.Attachment` kinds are `doc` only; the tagger no longer treats U+FFFC
  specially (it is stripped like other invisible characters; no `paste_marker_mismatch`); no `<paste_k>`
  ids, manifest lines or source labels are produced; `doc_search` accepts only `^<doc_[1-9][0-9]*>$`.
- Keep the defensive pieces that cost nothing: tag stripping still removes `<paste_N>` forms from
  untrusted text, and the request text still goes through invisible-character stripping and the 4,000
  character limit.
- Trust labels: remove "pasted text" as a source label (`policy/trust.py`, executor, node `source` field:
  now `"document"` or `"web"` only).
- Prompt and `prompts/TEST_CASES.md`: remove every mention of pastes and `<paste_k>`; an address or amount
  the user pasted is now an ordinary `<address_k>` / `<amount_k>` placeholder from the tagger.
- Update `docs/bridge_protocol.md` and module docs.

## R4. `get_permit2_allowance` returns the amount again; new tool `get_permit2_expiry_time` (veto of decision 10)
- `get_permit2_allowance` value is the stored amount whether or not it has expired (as before FIX3A M8).
  `meta["expired"]` and `meta["expiration"]` stay; remove `meta["stored_amount"]`. Its line in the run
  report says "(expired)" after the amount when expired.
- New read tool `get_permit2_expiry_time(token, owner, spender)`: same arguments, same accepted kinds and
  same resolution helpers as `get_permit2_allowance` (reuse `read_permit2_allowance`). Value: the expiry
  as Unix seconds (integer). `meta["expired"]` (bool, compared with the latest block timestamp, the same
  clock `get_permit2_allowance` uses) and `meta["seconds_left"]` (0 when expired). An allowance that was
  never set has expiry 0 and `expired` True.
- Output kind `output:get_permit2_expiry_time`. It is accepted by `math`, by conditions and inside an
  `ask_user` question, and by NO amount, address or token argument of any tool (static check `arg_type`).
- Register it everywhere `get_permit2_allowance` is registered (tool table, static checks, policy read
  list, complexity scoring, prompt tool table with one example, `docs/modules/tools.md`).
- Surface in your file: whether a DAG can today compare this value with the current time (is there any
  "now" value available to `math` or a condition?). Do NOT invent one; just report it.

## When you finish
Files changed, tests added and rewritten, entries in the surfaced file, anything not done with the reason.
