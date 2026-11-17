# FIX31: choose the model and the RPC node from predefined lists; README "if a provider goes away"

Read this whole file first, then `docs/specs/COMMON.md`. Surfaced file: `docs/surfaced/FIX31.md`.

## Why (the user's words)
"We had to build alternate options for a lot of things for 'what if this provider is gone'. Ie if infura
is gone, or if uniswap is gone, or if gemini flash is gone. ... It can only switch to one on predefined
list. And that would be selectable in drop down lists. Not during prompt. Preselected."
Today the settings hold one `rpc`, one `llm` and one `cloud_llm`, and the page has no dropdown.

## 0. Ground rules
- You may edit: `src/access_layer/app/` (settings loading, session), `src/access_layer/bridge/`,
  `src/access_layer/front/llm.py` (only if building a client from an option needs it), `web/src/`,
  `examples/app_settings*.json`, `README.md`, `tests/`, `docs/modules/`.
  Not: `dag/`, `policy/`, `tools/`, `screening/`, `visibility/`, `prompts/`, `bench/`, `evidence/`.
- Run ONLY `.venv/Scripts/python.exe -m pytest -q --tb=short` (835 pass before) and
  `npm --prefix web run build`, in a loop until both pass. No git, installs, deletions or network.
- Old settings files (single `rpc`, `llm`, `cloud_llm`) must keep working unchanged: they become a list of
  one option each.

## 1. Settings
Add, all optional:
```json
"rpc_options": [
  {"id": "anvil", "label": "Local Anvil (test chain)", "url": "http://127.0.0.1:8545"},
  {"id": "local-node", "label": "Local node", "url": "http://127.0.0.1:8546"},
  {"id": "helios", "label": "Local Helios light client", "url": "http://127.0.0.1:8547"}
],
"rpc_default": "anvil",
"model_options": [
  {"id": "gemma-e4b", "label": "Gemma 4 E4B (local)", "kind": "local", "base_url": "http://127.0.0.1:8080/v1", "model": "local-model", "timeout_seconds": 180},
  {"id": "qwen-9b", "label": "Qwen 3.5 9B (local)", "kind": "local", "base_url": "http://127.0.0.1:8081/v1", "model": "local-model", "timeout_seconds": 180},
  {"id": "gemini-flash", "label": "Gemini Flash (cloud)", "kind": "cloud", "base_url": "...", "model": "gemini-flash-latest", "api_key_env": "ACCESS_LAYER_LLM_API_KEY", "timeout_seconds": 60}
],
"model_default": "gemma-e4b"
```
- Every RPC url must be loopback (`127.0.0.1`, `localhost`, `::1`); anything else refuses to start with a
  clear message. Ids unique, defaults must name a listed id.
- `kind: "cloud"` options are the cloud planner choices: picking one keeps today's consent behaviour
  (`cloud_planner_ask`) and today's egress recording; the local planner choice is the `kind: "local"` one.
  Read how `llm` and `cloud_llm` are used today (complexity routing to cloud, the reader switch) and map
  them: the selected local option replaces `llm`; the selected cloud option (if any) replaces `cloud_llm`.
  So the page has two model dropdowns only if the settings list both kinds; decide the simplest clear
  form and describe it in the report.
- `examples/app_settings.json`: keep it local only, one RPC (Anvil) and one local model, as lists, so the
  dropdowns appear with one entry each. `examples/app_settings.cloud.json`: lists with the Gemini entry.

## 2. Page and bridge
- On connect, the bridge tells the page the options and defaults (labels and ids only; never urls, keys or
  env var names). The page shows a dropdown per list next to the composer, preselected to the default;
  disabled while a run is active.
- The selection travels in the prompt message as separate fields `"rpc": "<id>"` and `"model": "<id>"`
  (and `"cloud_model"` if you need it), never inside the request text. Unknown id, wrong type: `bad_prompt`.
  Absent: the default.
- The app uses the selected options for that run only. Nothing the planner, a document, a web page or a
  pasted text says can change it; there is no other path to set it.
- RPC switch: before the run, check `eth_chainId` of the selected RPC equals the wallet's chain; if not,
  refuse the run with a plain message (code `rpc_chain_mismatch`). If the selected RPC does not answer,
  refuse with `rpc_unreachable` and a message suggesting another entry in the list.
- The "What left this computer" panel names the chosen RPC and model by label.

## 3. README
Add a section "If a provider goes away or turns bad", a table with one row per outside service: RPC node,
local model server, cloud model, search provider, fetched web sites, browser wallet, Uniswap. Columns:
what it can see; what happens to the user if it goes away; what happens if it turns bad (lies or is
compromised) and what limits the damage; what the user switches to (for RPC and model: another entry in
the dropdown; for Uniswap: no second exchange yet, swaps stop, sends still work; search: the reader
switch / no search). Base every claim on the code; mark anything not built as not built. Also say the
lists are fixed in the settings file and chosen before typing.

## 4. Tests
- Settings: old single-value files load as one-option lists; non-loopback RPC refused; bad default refused.
- Prompt with `rpc`/`model` ids uses those options; unknown id `bad_prompt`; absent uses the default.
- Request text, an attachment or a planted plan naming another RPC/model changes nothing.
- Chain mismatch and unreachable RPC refusals.
- Cloud option still asks consent; egress names the chosen labels.
- The bridge's options message carries no url, key or env name.

## 5. Report
Print and save to `docs/surfaced/FIX31.md`: pytest before and after, page build last line, files changed,
tests added, the settings shape, the bridge messages (options message and prompt fields), how local and
cloud choices map, error codes, anything not done and why.
