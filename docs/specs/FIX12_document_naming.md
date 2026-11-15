# FIX12: attached documents are named in the planner input; the user must say what they are

Team decision, 15 Nov. Read `docs/specs/COMMON.md`. Surfaced file: `docs/surfaced/FIX12.md`.
You may edit `src/access_layer/`, `tests/`, the one-model prompt (`prompts/parts/one_head.txt`,
`prompts/parts/one_dag_rules.txt`, and `prompts/one_model.txt`, which must stay byte-for-byte the
concatenation of the two parts), `prompts/TEST_CASES.md`, `docs/modules/`, `docs/bridge_protocol.md`,
`README.md`, and in `web/src/` only what section 3 needs. Not `bench/`, not `reference_experiments/`.
You cannot run anything. Every change gets a test that fails without it; the suite (708) must pass.

## 1. The attached line
Today the planner sees one manifest line per attachment, for example
`[attached: <doc_1> contains 1 crypto_address, 2 amount]`.
New form: a GENERATED name comes first, so the model plainly sees that a document exists and can be
searched:
`[attached: document1.pdf (<doc_1>) contains 1 crypto_address, 2 amount]`
- The name is always `document` + the attachment's number + an extension taken from its MIME type
  (`.pdf`, `.txt`, `.md`, `.csv`). It is built by code. The real file name is still never sent, stored
  or logged (it is text chosen by whoever made the file).
- `doc_search` still takes the id (`<doc_1>`) as its source. The generated name is not a placeholder
  and not a valid source; a plan that passes `document1.pdf` as a source fails as an unknown attachment.
- Update the prompt: explain the line in one or two sentences ("a line such as ... means a document is
  attached; read values from it with doc_search(<doc_1>, ...)"), and update every example and
  `prompts/TEST_CASES.md` to the new form. Update the page wherever it shows manifest lines (it already
  renders them as text; check nothing parses the old form).
- If the user types `document1.pdf` in the request, it is ordinary text: it is not tagged and not
  stripped.

## 2. The user must say what the document is
- Tagger: a request that has at least one attachment and whose typed text (ignoring `<paste>` blocks
  and whitespace) is empty is refused: `ModuleError("front.tagger", "document_needs_explanation")`.
- Prompt rule: when a document is attached and the request does not say what the document is or what
  to do with it (for example just "do it" or "see attached"), the planner answers with the existing
  refusal shape `ambiguous_prompt`, `missing: "what the attached document is and what to do with it"`.
  Add one example of this refusal and keep one example where the user does explain ("this is an invoice
  from my supplier, pay it").

## 3. Page
- With a file attached and an empty text box, Run is refused in the page with the message "Say what
  this document is and what you want done with it."
- Under the attachment list show the hint: "Tell the assistant what each document is, for example:
  Document 1 is an invoice from my supplier, pay it."
- `explainRunError` gains a line for `document_needs_explanation`.

## 4. A note for later work (write it, do not build anything)
Add a short section "Notes for components that are not built yet" to `docs/modules/front.md`:
the team plans a small (about 0.5B) model that removes unnecessary personal information from text
before planning. When it is added, its instructions and its tests must keep the attached lines
(`[attached: documentN.ext (<doc_N>) ...]`), the generated names, the `<doc_N>` ids, `<paste>` tags and
every placeholder exactly as they are. Stripping them would hide the document from the planner.

## When you finish
Files changed, tests added, surfaced entries, anything not done with the reason.
