# FIX42: resolve ENS names before planning, ENS names in documents, and an Address book settings tab

Work only inside this folder (`D:\Code\0 InterIIT Ethereum\code_fix42`, a git worktree on branch
`fix42-ens-address-book`). When finished, write your report to `docs/surfaced/FIX42.md`.

## Why

Planner benchmark (first attempts, 6 local models, 150 cases): requests with an ENS name fail 86% of the time
(45% without). Typical failures: the model forgets the `ens_resolve` step (`output_not_parent`), refuses with
`unknown_contact` (treats `alice.eth` as an address-book name), or breaks the output format. Contacts do not have
this problem because code resolves them and the model only sees a plain `<crypto_address_i>`.

## Part A: resolve typed and pasted ENS names in code, before the model sees the request

Today the tagger (`src/access_layer/front/tagger.py`) turns `alice.eth` into `<ens_i>`, and the planner has to add an
`ens_resolve(<ens_i>)` node. Change this so that:

1. Before the planner model is called, code resolves every `<ens_i>` entry with the same logic as the
   `ens_resolve` tool (`src/access_layer/tools/ens_resolve.py`, reuse it, do not copy the resolver).
2. Each resolved name becomes a new `<crypto_address_j>` entry, like contact lookups do in
   `front/planner.py` `_add_resolved_address`. Its origins are the ENS entry's origins (`user` or `paste`) plus
   `ens`. Keep the link to the name (for example `meta`/a field holding `alice.eth`) so the approval card shows
   `alice.eth (0x...)` and its source label ("from you" / "pasted by you").
3. The model sees the plain address placeholder, not `<ens_i>`. Choose one way and keep it consistent: either
   replace `<ens_i>` in the `<user>` text with `<crypto_address_j>`, or keep both with a line stating
   `<ens_i> = <crypto_address_j>`. Prefer replacing (simplest for small models).
4. A name that does not resolve stops the run before the planner with a clear message: "alice.eth does not point to
   an address." (new code, for example `ens_not_found`, explained in `web/src/state.ts` `explainRunError`).
5. The lookup is an outbound call: it must appear in the "What left this computer" records like other RPC reads.
6. Update the planner prompt (`prompts/one_model.txt` and `prompts/parts/one_dag_rules.txt`) so ENS names are
   described as already resolved. Keep `ens_resolve` accepted by the DAG checker so old plans still validate, but
   the prompt no longer asks for it.
7. Auto-approve rule (`policy/auto_approve.py`): an address that came from a pasted ENS name keeps the "paste"
   origin, so it is still never auto-approved. Add a test.

## Part B: ENS names inside documents and web pages

`doc_search(..., 'address')` and `websearch(..., 'address')` only accept a literal `0x` + 40 hex address that appears
verbatim in the text (`src/access_layer/webfetch/validate.py`, `validate_answer`). Change the `address` type so:

1. If the extractor's answer is an ENS name (same pattern as the tagger's `_ENS_RE`) that appears verbatim in the
   document or page text, code resolves it with the ENS resolver and returns the address.
2. The result stays UNTRUSTED with its document/web origin, exactly like a `0x` address read from a document. The
   approval card must show it as "from document: alice.eth -> 0x..." (or the web equivalent), never as "from you".
3. A name that does not appear verbatim, or does not resolve, fails as `not_in_page` / a clear ENS error.
4. Contact names in documents stay as they are: NOT resolved (a document must not pick one of your contacts).
   Add a test that proves a contact name in a document is still refused for `address`.
5. The ENS lookup is recorded as an outbound call.

## Part C: Address book tab in Settings

1. Add a separate Settings tab "Address book" (`web/src/components/SettingsCenter.tsx`), listing contacts
   (name, address) with Add, Edit and Remove.
2. Names must be unique: trimmed and compared case-insensitively. The page blocks a duplicate with a message, and
   the backend rejects it too (reuse `_validate_address_book_no_duplicates` in `app/session.py`). Also reject an
   empty name, a name that is an ENS name or a `0x` address, and an invalid address (`check_address`).
3. Save through the existing bridge `setup` message (add an `address_book` key to `_SETUP_KEYS` in
   `bridge/server.py`) and persist it to the settings file the app already loads (`settings.address_book`). The
   save requires the PIN to have been entered, like other settings changes (already enforced for `setup`).
4. After a save, the new book takes effect on the next request (tagger name recognisers, planner lookups,
   `check_registry`, run messages). Refuse the save while a run is active (existing rule).
5. Do not remove or change any other Settings tab.

## Part D: remove the `ens_resolve` tool (team lead decision, 30 Nov)

Once Parts A and B resolve ENS names in code, the planner never needs an ENS step. So:

1. Move the resolving logic out of `src/access_layer/tools/ens_resolve.py` into a plain helper module (for example
   `src/access_layer/core/ens.py` or `src/access_layer/front/ens_lookup.py`) used by Part A and Part B. Keep every
   existing safety check of the resolver, including the non-ASCII / homoglyph rejection (attack case
   `TAM-032_non_ascii_ens_rejected`) and its error codes, and move their tests to the helper.
2. Delete the `ens_resolve` tool: its file, its `TOOLS.register`, and `output:ens_resolve` from every tool's
   accepted kinds (`send`, `swap_and_send`, `approve`, `permit`, `allowance`, `get_permit2_allowance`,
   `get_permit2_expiry_time`, `permit2_transferfrom`, `set_permit2_allowance`, `sign_permit2_permit`,
   `transferfrom`), and its handling in `policy/plan_request.py`, `app/messages.py`, the DAG checker and grammar.
   A plan that still calls `ens_resolve` is refused as an unknown tool.
3. Remove `ens_resolve` and `output:ens_resolve` from every planner prompt: `prompts/one_model.txt`,
   `prompts/parts/*.txt`, `prompts/two_model_1_planner.txt`, `prompts/two_model_2_dag_builder.txt` (tool table,
   argument rules, examples). Describe ENS names once: "ENS names are already resolved to <crypto_address_i>."
4. Page: remove `ens_resolve` labels/descriptions in `web/src/components/PlanView.tsx`, `web/src/dagDescribe.ts`,
   `web/src/state.ts`.
5. Tests: update or delete tests that only tested the tool; keep the behaviour tests (now through the helper and
   Part A/B paths).
6. Attack suite: `TAM-032` must still pass (now refused before planning). Any fixed-plan case whose plan uses
   `ens_resolve` must be rewritten to the new shape (resolved address) or, if it only tested the tool, say so in
   the report; list every changed case file in the report.
7. Do NOT touch the vendored copies under `bench/` (benchmark packages); list in the report what the benchmark
   owner must change there.

## Tests to write first, then make pass

- tagger/planner: typed `alice.eth` resolves before the model; the model input has no `<ens_` placeholder;
  unresolvable name refuses before any model call; pasted ENS keeps the paste origin and is never auto-approved.
- doc_search/websearch: ENS name in the document resolves and stays untrusted; ENS not verbatim fails; contact name in
  the document is still refused.
- settings: add/edit/remove contact; duplicate (case/space variants) rejected by backend; bad address rejected; new
  book used on the next request.
- egress: the ENS lookup appears in the outbound records.

## Commands you may run (from this folder)

```
..\code\.venv\Scripts\python.exe -m pytest -q --tb=short
npm --prefix web run build
cd evidence/attack_suite_v1 ; ..\..\..\code\.venv\Scripts\python.exe harness/run_suite.py --validate ; ..\..\..\code\.venv\Scripts\python.exe harness/run_suite.py --out results/fix42
```

Forbidden: any git command, installing packages, deleting files you did not create, network access, editing files
outside this folder, and putting any real key, seed phrase or API key in a file (Anvil keys are public test keys).

The attack suite currently has 3 known failures (MAL-006, TAM-008, TAM-009); any other case turning red is a
regression you must fix. All existing tests must still pass.

## Report (`docs/surfaced/FIX42.md`)

What changed (files), tests added, full test/build/suite results, anything not done and why, and anything the
benchmark owner must change (the planner prompt changed, so benches need a rerun).
