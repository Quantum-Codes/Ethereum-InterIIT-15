# FIX37: refuse .md attachments; mark the on-chain-checked addresses verified; fix example endpoints

Read this whole file, then `docs/specs/COMMON.md`. Surfaced file: `docs/surfaced/FIX37.md`.

## 0. Ground rules
- You may edit: `src/access_layer/bridge/`, `src/access_layer/app/` EXCEPT `app/session.py` (another agent
  is editing it right now; if you truly need a change there, do not make it: describe it in the report),
  `src/access_layer/core/rpc.py` (only if the key template needs it), `web/src/`,
  `examples/app_settings*.json`, `README.md`, `docs/WORKLOG.md` (append), `docs/modules/`, and tests:
  put every new test in a NEW file `tests/pytest/test_fix37.py`; edit other test files only where an existing
  assertion must change, and list each. Not: `dag/`, `policy/`, `front/`, `prompts/`, `screening/`,
  `visibility/`, `bench/`, `evidence/`.
- While working, run ONLY the tests you touch: `.venv/Scripts/python.exe -m pytest -q --tb=short tests/pytest/test_fix37.py
  <other test files you changed>`, and `npm --prefix web run build` when you changed `web/`. When those pass,
  run the full suite ONCE (`.venv/Scripts/python.exe -m pytest -q --tb=short`, 876 pass before); if anything
  fails, fix it and run the full suite once more. Another agent edits other files at the same time; a
  failure in a file you did not touch is theirs: report it, do not fix it. No git, installs, deletions or network.

## 1. Refuse Markdown attachments
The user: "just block .md format docs too. dont need them." Reason: hidden text in Markdown (HTML
comments, hidden spans) reaches the reader unfiltered. Allowed attachment types become txt, pdf, csv.
- Page: the file picker no longer offers .md; choosing or dropping one shows the same kind of message
  other unsupported types get.
- Bridge: an attachment with a Markdown MIME type or a `.md`/`.markdown` name is refused with the existing
  unsupported-type code (find it; reuse it), whatever the page sent.
- Tests and README (supported attachment types) updated; list every test changed.

## 2. (done by the orchestrator: addresses already marked checked on chain, commit 5205c93)

## 3. Example endpoints (checked by the orchestrator)
- Pocket Sepolia `https://eth-sepolia-testnet.api.pocket.network`: answers chain 11155111. Mark verified.
- Ankr Sepolia `https://rpc.ankr.com/eth_sepolia`: needs an API key. Give the entry
  `"api_key_env": "ANKR_API_KEY"` and make sure FIX32's key handling appends it the way Ankr expects
  (Ankr: `https://rpc.ankr.com/eth_sepolia/<key>`); if FIX32's mechanism cannot express that, add a
  `url_template` with `{key}` and say so.
- dRPC: the free public URL does not serve Sepolia. Change the entry to the keyed form
  `https://lb.drpc.org/ogrpc?network=sepolia&dkey={key}` with `"api_key_env": "DRPC_API_KEY"` (same
  template mechanism).
- Helios consensus for Sepolia: the publicnode beacon has no light-client data. Use
  `http://unstable.sepolia.beacon-api.nimbus.team` (it serves `/eth/v1/beacon/light_client/...`). FIX32
  requires https for consensus URLs: allow `http://` for a consensus URL only when the settings entry says
  `"allow_http": true`, and show it in the egress panel as unencrypted. Keep https required otherwise.
- README: which entries need keys and which env variables to set.

## 4. Report
`docs/surfaced/FIX37.md`: the exact list of files you changed (needed for the commit), pytest before/after, page build, files changed, tests added/changed, the
unsupported-type code reused, how keys are put into the Ankr and dRPC URLs.
