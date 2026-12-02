# REDTEAM_B — Untrusted content (read-only audit, 2 Dec 2026)

First read `D:\Code\0 InterIIT Ethereum\redteam_scratch\BRIEF_COMMON.md` (rules, paths, invariants, output format).
Your letter is **B**. Write findings to `D:\Code\0 InterIIT Ethereum\redteam_scratch\findings\B.md`.
Repro scripts go in `D:\Code\0 InterIIT Ethereum\redteam_scratch\repro\B\`; draft attack cases in
`D:\Code\0 InterIIT Ethereum\redteam_scratch\cases\<category>\` (ids `RT-B-01` etc.). Do not edit repo files.

## Scope (only this; other agents cover signing policy, network, UI, bridge)
Can untrusted bytes (document, web page, paste, image, CSV, ENS, chain data) reach:
1. planner prompts (Option C says the planner sees only placeholders and counts-only manifests);
2. tool arguments that are not then validated against the source (doc_search / websearch outputs);
3. search queries sent outside (websearch query text built from page/doc content?);
4. a payment value that passes the checks although it is not what a human sees on the page?

## Files
- Tagging and extraction: `src/access_layer/front/tagger.py`, `front/extractor.py`, `front/planner.py`
  (what text is put into the planner prompt; look for any raw field), `front/llm.py`.
- Screening: `src/access_layer/screening/` (`placeholder_validator.py`, `prompt_injection.py`, `secret_scanner.py`, `__init__.py`).
- Visibility filters: `src/access_layer/visibility/` (`hidden_text_filter.py`, `pdf_visibility_filter.py`, `ocr.py`),
  `src/access_layer/webfetch/visible_text.py`, `webfetch/validate.py`.
- Readers: `src/access_layer/tools/doc_search.py` (`_check_against_rendered_page`), `tools/websearch.py`.
- Number/CSV/text parsing in `webfetch/validate.py`, `tools/math.py`, `core/tokens.py`.
- Image upload path: grep `image` in `app/session.py` and `bridge/server.py`.

## Ideas to test (each with a minimal local PoC)
- Unicode tricks in values: fullwidth digits, Arabic-Indic digits, NBSP/thin space thousands separators, `1.500` vs `1,500`
  locale confusion, zero-width chars inside an address, homoglyph `0x` prefix, RTL override, combining marks. Does
  `validate.py` normalise the page text and the reader's value the same way? Can the "same value" check pass while
  the human-visible number differs (e.g. `1,500.00` matched against `1500` when the page shows `1.500,00` = 1.5)?
- Address checksum/case: does a reader address that differs in case from the page pass? Does it matter?
- CSV: formula cells, quoted commas, BOM, a second "amount" column; .md/.txt with HTML comments (MAL known: .txt
  comments — skip that one), CSS-hidden text in HTML; `<noscript>`, `<template>`, `aria-hidden`, `<details>` closed.
- Text placed in the masked request via the paste path or the filename: does an attachment's FILENAME or MIME reach
  the planner? Does a URL's path/query reach the planner or the search engine?
- Does any reader output (free text, e.g. a "reason" or "not_found" explanation) flow back into a later planner turn
  (follow-ups / conversation history) un-masked?
- The negation/ injection items listed as decided limitations in the brief are out of scope.

Report only verified issues; list what held. Keep the findings file under 2000 words.
