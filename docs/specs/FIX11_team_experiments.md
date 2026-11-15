# FIX11: the team's experiment code becomes part of the flow

The team wrote working code in `reference_experiments/Code Experiments/` and expects it to be USED, not
kept as reference. `hidden_text_filter.py` and `pdf_visibility_filter.py` are already in
`src/access_layer/visibility/` (FIX7B: read `docs/specs/FIX7B_visibility_filter.md` for how that was
done; follow the same rules). This package wires in the rest.

Read `docs/specs/COMMON.md` (rule 7 above all). Surfaced file: `docs/surfaced/FIX11.md`.
Read IN FULL: `secret_scanner.py`, `prompt_injection.py`, `placeholder_validator.py`,
`Modules/module_contracts_v2.py`, `PrescidioTrial.py`, `LLMGuardTrial.py` in that folder, and the
existing `src/access_layer/visibility/hidden_text_filter.py`.
You may edit `src/access_layer/`, `tests/`, `requirements.txt`, `README.md`, `docs/modules/`,
`docs/bridge_protocol.md`, `examples/`, and in `web/src/state.ts` only `formatRunWarning` and
`explainRunError`. Not `reference_experiments/`, not `bench/`, not the prompts.
You cannot run anything; the orchestrator installs what you add to `requirements.txt`, runs the suite
and sends failures. Every change gets a test that fails without it; the suite must still pass.

## Rules for the team's files
- Copy each file you wire in VERBATIM into a new package `src/access_layer/screening/` (keep the file
  names). Allowed edits only: relative imports, a header comment naming the source path and the date
  (15 Nov 2026), and a fix that is strictly needed for the file to import (say which, in the surfaced
  file). Do not refactor or "improve" them. Suspected bugs go in the surfaced file.
- Write thin adapters in `screening/__init__.py`; the rest of the code calls only the adapters.
- Heavy optional parts stay optional. `prompt_injection.py` has a model-based classifier (DeBERTa).
  Do NOT add torch or transformers to `requirements.txt`, and never download a model at run time. The
  classifier runs only when a new app setting names a local model directory (`injection_classifier`);
  without it the deterministic stages run and a warning code `injection_classifier_off` is sent once
  per run. Any other optional import the team's files already guard must keep degrading the same way.
- No text from the user, a paste, a document or a web page may appear in a log line, a status message
  or an error (codes, counts and character offsets only). Test this.

## 1. Secret scanner (the team's Module 3)
Run it on the typed request text (including paste blocks) BEFORE tagging, on every document's visible
text and on every fetched web page's text BEFORE the extractor sees it.
- Use the module's own behaviour for a finding (read what it returns: findings and a masked text).
  A private key or seed phrase must never reach a model, a log or the page.
- Typed or pasted secret: the request is refused with `ModuleError("screening", "secret_in_request")`
  and a message telling the user to remove it and that a key or seed phrase must never be typed here.
- Secret inside a document or web page: the masked text is used and the warning `secret_removed` is
  sent on the status of that phase.
- If the module offers a logging filter or sink, install it on the app's logger.

## 2. Injection screening (the team's Module 12)
Call `scan_segment` once per segment with the source kind the module expects, on: the typed text, each
paste block, each document's visible text, each web page's text. Order per segment, as the module's
docstring says: visibility filter, then secret scanner, then `scan_segment`.
- Follow the module's own verdict. A hard block on typed or pasted text refuses the request
  (`injection_blocked`, with the module's reason code). A hard block on a document refuses that
  attachment at the tagging phase; on a web page it fails that `websearch` node. Where the module
  returns redacted text with soft findings, use the redacted text and send the warning
  `suspicious_text_removed`.
- The module has an English-vocabulary and a language check. Typed requests in this product are short
  and full of token names, addresses, ENS names and contact names. Before wiring, read how the module
  exempts such words; feed it the project's token symbols, spender names and the address-book names as
  extra vocabulary if it has a hook for that (`set_vocab` or similar). If the existing prompts in
  `prompts/TEST_CASES.md` and in the tests would be blocked by the module as written, do NOT loosen the
  module: apply the vocabulary and language stages only to documents and web pages, keep the Unicode,
  decode and classifier stages for all segments, and surface exactly what you did and why.

## 3. Placeholder validator (the team's Module 6)
Run it on the planner's YAML output before `check_dag`, with the Dict's keys and the project's
placeholder prefixes (read the tagger for the real list; the module's defaults are older names). It
catches dropped brackets and dropped indices that `check_dag` reads as plain words. A violation fails
planning with `placeholder_malformed` and counts as a failed planner attempt in the existing retry or
escalation logic (read `front/planner.py`).

## 4. HTML pages
`webfetch` turns a fetched HTML page into text itself today. Use the team's
`hidden_text_filter.filter_html` (through the visibility package) as the visible-text step for HTML
pages, keeping `webfetch`'s own size and time limits around it. Hidden and unresolved text never
reaches the extractor; warnings `hidden_text_ignored` / `unclear_text_ignored` as for PDFs. Keep the
old path only as the handler for non-HTML content types.

## 5. The other three files: decide and report, do not force them in
- `Modules/module_contracts_v2.py`: compare with `src/access_layer/core/contracts.py`. If it defines
  contracts the screening modules above need at import time, bring in what they need. Otherwise say in
  two or three sentences what it has that the project lacks.
- `PrescidioTrial.py` (Presidio anonymiser) and `LLMGuardTrial.py`: both are trials that need large
  third-party packages, and the project's tagger and invisible-character stripping already do their
  job. Do not wire them. Say what each would add (for example PERSON, EMAIL and PHONE masking).

## Tests
For each of 1 to 4: the adapter is called at the stated point (spy), a positive case, a negative case,
and the no-leak scan. A valid seed phrase in a typed request is refused and appears nowhere. A private
key inside a document never reaches the extractor fake. Every existing example request still plans.

## When you finish
Files changed, new requirements, tests added, surfaced entries (including every deviation and every
suspected bug in the team's files), anything not done with the reason.
