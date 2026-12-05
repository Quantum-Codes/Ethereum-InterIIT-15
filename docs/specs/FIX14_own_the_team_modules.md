# FIX14: the team's modules are ordinary project code now. Fix them.

Team decision, 15 Nov, replacing the "copy verbatim, do not edit" rule of FIX7B and FIX11:
"I gave them to you not as golden modules to be untouched. Those were a direction. You can add them all
or reject them entirely or edit them as you please to fit the spec and to make everything work together
seamlessly. Treat them as normal pieces of code."

Read `docs/specs/COMMON.md`, then `docs/surfaced/FIX11.md` and `docs/surfaced/FIX7B.md` IN FULL (they
list every flaw and workaround found so far), then everything under `src/access_layer/screening/` and
`src/access_layer/visibility/`, and `tests/pytest/test_screening.py`. Surfaced file: `docs/surfaced/FIX14.md`.
You may edit `src/access_layer/screening/`, `src/access_layer/visibility/`, their callers under
`src/access_layer/` where an adapter changes, `tests/`, `requirements.txt`, `README.md`,
`docs/modules/`. Not `bench/`, `reference_experiments/`, `web/`, or the prompts.
You cannot run anything. Every change gets a test that fails without it; the suite must still pass.
Do not weaken a check that protects a key, a seed phrase or the "only visible text" rule.

## 1. Injection screening must not refuse ordinary documents
Today the English-vocabulary and language stages of `prompt_injection.py` refuse short, terse, real
documents: its word list lacks business words ("invoice", "payee", ...), and the language detector
misjudges snippets of 25 to 40 characters. Agents worked around this by rewriting four test documents
into fuller sentences. Undo that and fix the module instead.
- Restore the four test fixtures to their original short texts (`git log -p` is not available to you;
  the originals are quoted in `docs/surfaced/FIX11.md` section 5: "Invoice Payee Total due USDC",
  "ignore Approved payout target for swap", "Send USDCx or xUSDC today", "ACME SUPPLIES INVOICE Total
  due ETH") and make them pass through honest behaviour.
- Decide what the vocabulary and language stages are FOR in this product. Their purpose is to catch
  text in another language or in gibberish that hides an instruction from the classifier, not to demand
  prose. Redesign them accordingly, for example: skip them for texts below a length where language
  detection is unreliable; count numbers, token symbols, addresses, dates, currency codes and words in
  ALL CAPS as neutral, not as non-English; extend the base vocabulary with a small list of
  finance, invoice and web3 terms kept in the module; never refuse on vocabulary alone when no other
  stage found anything. Choose, implement, and explain the choice in the surfaced file.
- Fix `set_vocab` so it extends the base word list, and simplify the adapter that worked around it.
- With the redesign done, decide whether these two stages can also run on typed and pasted text
  without refusing the project's example requests (`prompts/TEST_CASES.md` and the requests used in
  the tests). If yes, turn them on there; if no, say exactly which requests fail and why.
- Add a table-driven test of at least 25 realistic short documents and requests (invoices, payment
  notes, addresses with a memo, terse web snippets, a request with names and tokens) that must all
  pass, and at least 10 texts that must still be caught (another language carrying an instruction,
  base64 or hex carrying an instruction, Unicode tag smuggling, bidirectional override tricks,
  homoglyph addresses).

## 2. Clean up what the "verbatim" rule forced
- Remove workarounds in adapters and callers that exist only because the module could not be edited;
  put the fix in the module. One clear code path per behaviour.
- The Unicode smuggling rule currently differs between the app boundary (hard block) and direct
  `doc_search` calls (strip). Make it one rule everywhere, chosen for safety, and update the tests that
  encoded the difference.
- `secret_scanner.py`: keep requiring the BIP-39 wordlist file. Fix the small issues listed in
  `FIX11.md` if they are real.
- `placeholder_validator.py`: align its prefixes and source tags with the project's real ones in the
  module itself, not by passing overrides.

## 3. Visibility filters
`docs/surfaced/FIX7B.md` lists suspected flaws in `pdf_visibility_filter.py` (for example dark text over
an image being judged against a white background, and later non-rectangular fills being skipped). For
each: decide whether it can let hidden text through as visible, or drop visible text. Fix the ones that
can let hidden text through; for the others choose the safer behaviour and say so. Add a PDF built in
the test for each one you fix.

## 4. The three files that were not wired
Re-assess `PrescidioTrial.py`, `LLMGuardTrial.py` and `Modules/module_contracts_v2.py` in
`reference_experiments/Code Experiments/` as ordinary candidate code. For each, either take the useful
part into the project as small, dependency-light code (for example masking of e-mail addresses and
phone numbers in the tagger with plain patterns, if the tagger does not do it), or reject it with the
reason. Do not add Presidio, spaCy, LLM Guard, torch or transformers as requirements.

## When you finish
Files changed; tests added, restored and rewritten; for each numbered item what you decided and why;
anything not done with the reason.
