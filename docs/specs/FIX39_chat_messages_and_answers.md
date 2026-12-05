# FIX39: chat messages for every run, and answers to questions (explain, contacts, reads)

Team lead, 29 Nov 2026. Today a run ends in a table of step rows. Questions such as "explain about
ethereum", "is Alice in my contact book", "give me Alice's address" do not work at all, and no step ever
produces a sentence like "Sent 0.01 ETH to Alice". This fix adds deterministic chat messages. There is
NO new "output" node and no model call is added: messages are built by code from the run report.

Read first: `AGENTS.md`, `docs/specs/COMMON.md`, `src/access_layer/app/session.py` (`_build_done_detail`,
`_format_node_output`, `_node_output_sources`), `src/access_layer/dag/executor.py` (`RunReport`),
`src/access_layer/front/planner.py` (around line 440: `must not call check_registry`), `prompts/one_model.txt`,
`src/access_layer/dag/static_checks.py` (the `text_output_used` rule: unchanged), `web/src/App.tsx`
(chat stream, `kibo-user-bubble`), `web/src/state.ts` (done handling, `unknown_contact` wording),
`web/src/components/ResultPanel.tsx`.

## 1. The message list (Python, part A)

New module `src/access_layer/app/messages.py` with one pure function, for example
`build_messages(nodes, report, entries, address_book) -> list[dict]`. No model, no network, no RPC.
Each message is a dict:

```
{"kind": "action" | "answer", "step": "<node id>", "text": "<plain sentence>",
 "source": "web" | "document" | null, "untrusted": bool}
```

`_build_done_detail` adds `"messages": [...]` to the done detail (the existing `rows` stay unchanged; the
page keeps the table under the messages). Order: the order the steps ran (`report.order`).

Which steps get a message:
1. **Every signing step** (send, swap, swap_and_send, approve, permit, approve_permit2,
   sign_permit2_permit, revoke_allowance, transferfrom) -> one `"action"` message:
   - done: "Sent 0.01 ETH to Alice (0x7099…79C8)." / "Approved Uniswap V2 to spend 20 USDC." /
     "Revoked …" / "Swapped 10 USDC for ETH on <exchange label>." / "Signed a permit for … to spend …" /
     "Transferred … from … to …". Add "Transaction 0xab12…cd34." when a hash is in the output.
   - preview run: same sentences in the conditional: "Would send 0.01 ETH to Alice (…)."
   - denied, failed or cancelled: "Not sent: <short reason>." (use the step's error code wording, scrubbed).
   - the `<id>.reset` / `<id>.approve.reset` / inserted `<id>.approve` sub-steps are folded into their
     parent's single message ("… (allowance reset to zero first)"), never a message of their own.
   - recipient display: the contact name from the address book when the address matches one, else the
     ENS name if it came from ens_resolve, else the shortened address `0x1234…abcd`.
2. **The end of a branch** -> one `"answer"` message for every NON-signing step that ran successfully
   and whose result nothing else uses: no node lists it as a parent and no node argument references its
   output. (This is the rule that replaces an output node: whatever no step consumes is what the user
   asked to see.) Templates:
   - get_bal: "Your ETH balance is 1.25 ETH."
   - allowance / get_permit2_allowance: "Uniswap V2 may spend 20 USDC of yours." (keep "(expired)").
   - get_permit2_expiry_time: "… expires on <readable time>" or "does not expire" (reuse markers logic).
   - check_registry: "Alice is in your address book: 0x7099…79C8" with the FULL address (the user asked
     for it; it goes only to the page).
   - ens_resolve: "vitalik.eth resolves to 0x… (looked up, not verified by you)." untrusted=true.
   - get_exchange_rate, math: "Calculated: …".
   - websearch (any type): source "web", untrusted true, text "From the web: <answer>".
   - doc_search (any type): source "document", untrusted true, "From Document 1: <answer>" (positional
     label, never the real file name).
   - ask_user and cond nodes: no message.
   Steps that feed later steps (a balance used in math, a lookup used by a send) get NO message.
3. Values: use the real values the executor produced (`report.outputs`); names from `entries`
   (`<name_k>` -> typed name). Every message text passes through the same `_scrub` as logs (secrets), is
   plain text (no HTML, no markdown), and is cut at 2,000 characters.
4. Privacy: messages go ONLY to the page. Do not put message text in logs or in the per-run record
   (`run_record_dir`): add only the count and kinds there if anything. They never reach a model.

## 2. Planner: contact questions and explanations (Python + prompt, part A)

1. `front/planner.py` currently refuses any DAG node calling `check_registry`. Allow it ONLY as a
   parentless leaf: `check_registry(<name_k>)` where `<name_k>` is a name placeholder of this request,
   no node lists it as a parent and no argument references its output. Every other use keeps the
   existing refusal. The executor's preflight already resolves such a node (checked by hand on 29 Nov:
   a one-node plan `check_registry(<name_1>)` returns Alice's address).
2. `prompts/one_model.txt` (and the matching text in `prompts/parts/one_dag_rules.txt` if that file is
   used to build or mirror it; keep both consistent): replace "The DAG never contains check_registry"
   with the rule above, and add two short examples:
   - "Is <name_1> in my address book?" / "What is <name_1>'s address?" -> lookup first, then
     `action: dag` with the single leaf `check_registry(<name_1>)`. If the lookup returns NONE, the existing
     `unknown_contact` error is the answer.
   - "Explain <topic>" / "What is <topic>?" (a general question, no wallet action) ->
     `websearch('<topic in plain words>', 'text', '<short description>')` as a single leaf node. Never
     put a name placeholder in the query (existing FIX28 rule). Do not answer from the model itself.
3. Keep every existing rule (FIX28/29/30 search-name rules, `text_output_used`, no wallet data in
   queries).
4. **Mixed requests (added by the lead, 29 Nov):** "is Alice in my address book, tell me the address,
   then send her 1 ETH". The send uses the resolved `<crypto_address_1>`, so the lookup is NOT the end of
   a branch and the leaf rule alone shows no address. The plan must contain BOTH the send (using
   `<crypto_address_1>`) AND a separate parentless leaf `check_registry(<name_1>)` for display. The
   planner validation from 2.1 must accept that (the leaf is not used by the send). Add a prompt example
   for exactly this request, and tests:
   - planner accepts `[check_registry(<name_1>) leaf, send(<crypto_address_1>, <amount_1>, <currency_1>)]`
     after the lookup turn;
   - the messages are, in order: the answer "Alice is in your address book: 0x7099…(full)" then the action
     "Sent 1 ETH to Alice (0x7099…79C8)." (1 ETH is within the 1.0 cap and over the 0.05 no-click limit,
     so it goes through the Approve card);
   - the same request with an unknown name ("Dave") ends in `unknown_contact`, nothing sent.

## 3. The page (part B, `web/` only)

1. Parse `messages` from the done detail (and from preview done) in `state.ts`; tolerate its absence
   (older app versions).
2. In the chat stream (`App.tsx`, after the user bubble and timeline), show each message as an assistant
   bubble (new class, e.g. `kibo-assistant-bubble`; match the existing look and both light/dark themes).
   - `untrusted: true`: show the source label ("From the web" / "From Document 1") with the existing red
     UNTRUSTED style used in ResultPanel's `sourced-output-block`.
   - Render text as plain text only (React text node; never `dangerouslySetInnerHTML`, no link
     auto-detection). Time markers: reuse `renderTimeMarkers` as ResultPanel does.
   - The ResultPanel table stays below the bubbles (collapsed or as now; do not delete it).
3. `unknown_contact`: show it as a neutral assistant bubble ("Bob is not in your address book."), not
   the red error card, because it is often the answer to "is Bob in my contacts". Other errors unchanged.
4. Clear Chat must clear the bubbles as it clears the rest of the run.

## 4. Tests to write FIRST (they fail today)

Part A, new file `tests/pytest/test_fix39_messages.py` (use the fakes in `tests/pytest/test_dag.py` / `tests/pytest/test_app.py`):
1. send done -> one action message naming Alice and the shortened address; with a hash -> "Transaction".
2. `get_bal` alone -> one answer "Your ETH balance is …"; `get_bal -> math -> send` -> only the send
   message (balance and math feed the send).
3. `check_registry(<name_1>)` alone -> answer with the full Alice address; the planner accepts that DAG
   (fake LLM returns lookup then the one-node dag); a DAG where check_registry feeds a send or has a parent
   is still refused.
4. websearch `'text'` leaf -> answer, source web, untrusted true; doc_search text leaf -> "Document 1".
5. preview run -> "Would send …"; approve on mainnet USDT with an existing allowance -> ONE message.
6. denied in the approval card -> "Not sent: …".
7. `_build_done_detail` contains `messages`; the run record file and the captured log output do not
   contain the message text or the full contact address.
8. prompt file contains the contact-question and explain examples (simple string checks).

## 5. Checks (both parts)

```
.venv/Scripts/python.exe -m pytest -q --tb=short        # all must pass (count today: run it first)
npm --prefix web run build                               # must end "built in"
cd evidence/attack_suite_v1 && python harness/run_suite.py --validate && python harness/run_suite.py --out results/scratch
```
Run the attack suite BEFORE you change anything (save the summary) and again at the end: every case
must keep its status. A case that changes is a regression; report it.

## 6. Rules

- Part A edits only: `src/access_layer/**`, `prompts/**`, `tests/**`, `README.md` (one short paragraph:
  chat messages, contact questions, explanations go through web search). Part B edits only `web/**`.
- Do not touch `evidence/`, `bench/`, `examples/`, `docs/` (except your report), git, installs, network,
  deletes outside your own new files.
- Write your report to `docs/surfaced/FIX39_<A|B>.md`: what changed, test count before/after, attack
  suite before/after, anything you could not do, anything you decided that the lead should know.
