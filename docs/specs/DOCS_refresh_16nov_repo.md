# Bring the repository documentation and the design sheet up to date (16 Nov)

You may edit ONLY: `README.md`, files under `docs/modules/`, `docs/bridge_protocol.md`,
`docs/DECISIONS_NEEDED.md`, and `../Solution breakdown.md` (one folder above this project).
Do NOT edit source code, tests, prompts, `READ_FIRST.html`, `docs/specs/`, `docs/WORKLOG.md`,
`evidence/`, `bench/`, `docs/submission/`. Never publish anything.
You may run ONLY `.venv/Scripts/python.exe -m pytest -q --tb=short` (some tests read the README and the
protocol document; it passes with 799 before you start and must still pass when you finish).

Sources of truth: the CODE under `src/access_layer/` and `web/src/` (read it; when a document and the
code disagree, the code is right), then `docs/WORKLOG.md` from the heading "Team rulings, 14 Nov" to
the end, and `docs/surfaced/FIX4A.md` to `FIX23.md`.

## 1. `README.md`
The competition requires: setup instructions, dependencies, resource usage, which components are
existing and which the team built, what each external party can see, and what each signature
authorises. Check every section against the code and fix what is stale. Make sure it covers, briefly
and correctly:
- How to run (three terminals, `PYTHONPATH`, the settings files, the printed address, MetaMask setup
  including clearing activity data after an Anvil restart, the model server).
- Every key of the settings file and the policy file with its default (`llm`, `cloud_llm`,
  `timeout_seconds`, `cloud_threshold`, `cloud_planner_ask`, `allow_remote_extractor`,
  `injection_classifier`, `max_permit_deadline_seconds`, caps and auto-approve limits, and any other
  key the loaders accept: read the loaders).
- The request flow in order, one line per stage: page (paste dialog, attachments), bridge, secret
  scan, injection screening, tagging and masking, optional clarification round, planner (local, or
  cloud after the user's approval), placeholder validation, plan check, execution, document and web
  reading through the visibility filters and the local reader, policy verification, approval card,
  wallet, result, the "What left this computer" record.
- The tool list with one line each, and for every signing tool what the signature authorises.
- "Who sees what" for: the local model, the cloud model as planner, the cloud model as reader (only if
  the user switches it on), the search provider, a fetched site, the RPC node, the wallet. And what
  happens if each is unavailable.
- Limits: 4,000 characters; 2 attachments; txt, md, csv, pdf; 30 PDF pages; 2 clarification rounds.
- Existing components used (MetaMask or any EIP-6963 wallet, llama.cpp and the model, wagmi/viem, React,
  Vite, PyMuPDF, BeautifulSoup, Foundry's Anvil, and whatever else `requirements.txt` and
  `web/package.json` list) versus what the team built (name the packages under `src/access_layer/`).
- "Resource usage": leave a clearly marked placeholder table (model, memory, seconds per plan) with
  the one measured fact available: on the user's laptop the local Gemma 4 E4B model took 33 to 42
  seconds for an ordinary plan. Mark the rest "to be measured".
- Known limits, honestly, each in one sentence (from the work log's open items).
Keep the strings that tests look for (run the tests to find out).

## 2. `docs/modules/*.md` and `docs/bridge_protocol.md`
For each module document, compare with the module's code and correct what is stale: public functions,
error codes, message fields. Add a missing document for any package under `src/access_layer/` that has
none (for example `screening`, `visibility`). Keep them short and factual.

## 3. `docs/DECISIONS_NEEDED.md`
Mark every entry that the work log shows settled as settled, with the outcome in one line. Do not
delete entries.

## 4. `../Solution breakdown.md` (the team's design sheet; be conservative)
This is the team's own document. Do NOT rewrite or reorganise it. Find the block titled "Changes
decided on 14 and 15 Nov. Where the text below disagrees, this list wins." and extend it (retitle it
"... 14 to 16 Nov ...") with the MAJOR decisions made since that it does not yet contain, each as one
bold lead-in and two or three full sentences giving the decision and the reason. Only these:
- An unclear request gets a clarification question instead of a refusal: the answer is user-typed
  text, appended to the request, and planning runs again; two rounds at most; nothing else is carried
  between rounds. Why this is safe when a chat history is not.
- Pasted text is treated like typed text everywhere, including as the explanation of an attached
  document (people often have another AI write their request). The paste dialog and the "pasted by
  you" label are the safeguards.
- Attached documents appear to the planner under a generated name ("document1.pdf") with their id; the
  real file name never leaves the page; the user must say what a document is.
- At most two attachments; PDFs at most 30 pages.
- Contact names match exactly (case-insensitive); an unknown name is refused with a plain message.
- Switching the planner to the cloud model needs the user's approval each run; which model reads
  documents is the user's switch, local by default.
- A step that runs because of a document's or web page's answer says so on the approval card, with the
  quoted sentence; such answers cannot be prevented from being planted, so they are made visible.
- A user-supplied ENS name may be the spender of a permit or approval, never auto-approved.
- Approval-card source levels: from you; calculated; from outside (untrusted).
- A "What left this computer" record for every run.
- The team's screening code (secret scanner, injection screening, placeholder validator, HTML and PDF
  visibility filters) is part of the flow.
- Finding of 16 Nov worth keeping: a planted instruction in a document was not flagged by the
  screening and was still blocked by the design, because the planner never reads documents.
Also correct, where they appear elsewhere in the sheet and are now plainly wrong, the tools table
(add nothing new unless the code has a tool the table lacks) and the numbered defaults list items for
attachments and literals. Leave everything else as it is.

## Report
Per file: what you changed. The pytest summary line at the end. Anything in the code you could not
reconcile with the documents.
