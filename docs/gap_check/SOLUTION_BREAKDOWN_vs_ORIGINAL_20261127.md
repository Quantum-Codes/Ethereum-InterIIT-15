# Solution breakdown: local file vs the original Google Doc (27 Nov 2026)

Read the PS here: [`../project_docs/Ethereum_Foundation.pdf`](../project_docs/Ethereum_Foundation.pdf) (plain-text copy: [`problem_statement.txt`](problem_statement.txt)).

**Compared:**
- the original Google Doc "Solution breakdown" (Drive id `1VCN9Y6w…`, read 27 Nov);
- the local `Solution breakdown.md` in the project folder.

**Method:**
1. Both were normalised: Markdown escapes, list markers and whitespace removed.
2. Line by line, each original line was matched to its closest local line.
3. Every section that looked missing was confirmed with a text search.

**Overall:** about 83% of the text is identical. Of the 1,028 original lines, 183 differ.
- **57** are cosmetic: table separators, link format, `→` rendered as `$rightarrow$`.
- **66** are reworded.
- **60** are not in the local file.

## 1. Changes that come from team decisions (expected)

These match the decisions of 14 to 16 Nov. The local file adds a list at the top: "Changes decided on 14 to 16 Nov. Where the text below disagrees, this list wins." The changes:

- **Clarification replaces refusal.** One free-text question per round, two rounds at most.
  - The original's "No free-text clarification turn … radio buttons are the only in-run question" is gone.
- **Pasted text counts as typed text.** The paste dialog and the "pasted by you" label are the safeguards.
- **Attachments:** generated private names; at most two files; PDFs at most 30 pages.
- **Contacts** must match exactly. The radio-button disambiguation is gone.
- **Cloud planner** needs approval on each run. The reader is the user's choice, local by default.
- **Approval cards** show the source of each value: "from you", "calculated", "from outside (untrusted)".
- **The "What left this computer" panel** records every outbound call.
- **PDF hidden text** (2.5): changed from **[OPEN]** to **[DECIDED, 15 Nov]**, handled by `pdf_visibility_filter.py`.
- **Literals:**
  - before: "integers 2 to 20 and yes/no";
  - now: any whole number up to 30 digits plus yes/no, and a planner-written number can never be the whole amount of a signing call.
- **`amount_sum` removed:** `doc_search` returns one stated amount.
- **Raw address as spender:** before, "consider table names only"; now allowed only when typed, pasted or from the address book.
- **USDT allowance reset:** before, only a note; now the tool resets the allowance to zero itself.
- **Allowances (item 8):** before, "out of your scope"; now in scope as tasks 9 to 14.
- **Allowance tools:**
  - new specs for `allowance`, `get_permit2_allowance`, `transferfrom`, `revoke_allowance`, `approve_permit2` and `sign_permit2_permit`;
  - the tools table rows changed to match, for example the old `permit` row now reads `approve_permit2`.

## 2. Content that was removed or shortened, not from a decision

None of these need restoring for the product, but they're gone from the local file.

1. **The "CORRECTIONS" list** (the 12-item review from the Fable model, under "Required by the problem statement / Gaps in the pipeline / Contradictions still in the sheet").
   - Most items were settled later:
     - approve and permit tools are built;
     - clarification origin is decided;
     - the gas reserve is F10;
     - the cap change needs the PIN (design).
   - Two items have no trace in the local file:
     - **"What happens when each third party fails"** (cloud model, price source, RPC or ENS down). The organisers asked for it in the README.
     - **Typo-squat handling ("Uniswaps").** The decision index records the "did you mean" check as dropped (known limitation, decision 621). The organisers offered bonus credit for it (decision 1255).
2. **"TIME MARKERS"** was cut from a full spec to a short summary.
   - **Lost details:**
     - the exact regex `<:(daysuntil|datefromnow):(-?[0-9]{1,12})`;
     - "date = time the page received the message + SECONDS";
     - "output is plain text, never HTML, a link or a style";
     - the list of worked examples;
     - the rule for values that are out of range.
   - The rule "never rendered in document or web text" is kept.
3. **"LLM System prompt"**: the old DAG-generator prompt.
   - Removed; it's out of date anyway.
   - The current prompt is `code/src/access_layer/front/prompts/one_model.txt`.
4. **Headings only, content kept:**
   - "Prompt testing dataset" (a teammate's competitor review and links);
   - "Example prompts and expected DAGs";
   - "Open attacks (WIP)";
   - "Open corrections (fable)".
5. **`get_permit2_expiry_time`**: the formal "Arguments / Result values" layout was rewritten as prose. The meaning is unchanged.

## 3. Things in neither version

- **A "first time sending to this address" flag** (HC-14). Neither version has it.
- **Decision 5.4** in both versions: flags are shown inside the normal approval window, "the same click as the approval, not a second prompt".

## 4. Raw material

- Line-level output: `SOLUTION_BREAKDOWN_vs_ORIGINAL_20261127_raw_diff.txt` (next to this file).
- The Google Doc text was read through the Drive connector and wasn't saved to the project.
