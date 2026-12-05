# FRONT1: prompt -> tagged request -> two-model planner -> DAG

Read `docs/specs/COMMON.md` first; every rule applies, above all rule 7 (surface, do not decide). Then read
`prompts/two_model_1_planner.txt`, `prompts/two_model_2_dag_builder.txt`, `prompts/TEST_CASES.md`,
`docs/modules/dag.md`, `docs/modules/tools.md`, `docs/modules/core.md`.

A second agent (APP1) builds the page and the app loop in parallel and calls the interface below. Do not
touch its files (`bridge/`, `web/`, `app/`).

## Files you own (create; touch nothing else)
- `src/access_layer/front/__init__.py`, `front/tagger.py`, `front/llm.py`, `front/planner.py`
- `tests/pytest/test_front.py`
- `docs/modules/front.md` (nine-section structure of the other module docs), `docs/surfaced/FRONT1.md`

## Fixed interface (APP1 codes against exactly this)
```python
# access_layer.front
class TaggedRequest(BaseModel):
    text: str                       # "<user>send <amount_1> <currency_1> to <name_1></user>"
    entries: list[DictEntry]        # the existing DictEntry model; origins = {"user"} for typed text

def tag_request(text: str, address_book: dict[str, str]) -> TaggedRequest

LlmCall = Callable[[list[dict[str, str]]], str]     # [{"role": "system"|"user"|"assistant", "content": str}] -> reply text
def make_llm(base_url: str, model: str, api_key: str | None, timeout: float = 60) -> LlmCall

class PlanResult(BaseModel):
    nodes: list[Node]               # parsed by the existing DAG parser
    entries: list[DictEntry]        # tagger entries plus any added by lookups
    dag_text: str                   # the builder's raw output, for display
    transcript: list[dict[str, str]]  # every message sent and received, placeholders only

def plan(tagged: TaggedRequest, address_book: dict[str, str], llm: LlmCall,
         choose: Callable[[str, list[str]], str | None]) -> PlanResult
```
`choose(question, options)` asks the user to pick one option (APP1 shows it on the page); `None` = no answer.

## tagger.py: a STAND-IN for the anonymizer
The real anonymizer belongs to a teammate. This is a code-only substitute so the flow can run. Say so in the
module docstring and in `front.md`. No model, no network.
- Tags, numbered from 1 per type in order of appearance, the same value always getting the same placeholder:
  `<crypto_address_i>` (0x + 40 hex), `<ens_i>` (labels ending `.eth`), `<url_i>` (http/https),
  `<currency_i>` (symbols in the default token list plus `ETH`, case-insensitive, whole word),
  `<amount_i>` (a number directly before or after a currency), `<number_i>` (any other number),
  `<name_i>` (a whole-word, case-insensitive match of an address-book name).
- Anything the grammar does not cover stays as plain text. A capitalised word that is not in the address
  book is NOT tagged (known limit; list it).
- The whole text is wrapped in `<user>...</user>`. A `<` or `>` typed by the user is rejected:
  `ModuleError("front.tagger", "angle_bracket_in_input")` (it could forge a tag or a placeholder).
- Empty text -> `empty_request`. Text over 4000 characters -> `request_too_long`.

## llm.py
- One client for any OpenAI-compatible chat-completions endpoint: `POST {base_url}/chat/completions` with
  `{"model", "messages", "temperature": 0}`; reply text = `choices[0].message.content`. Standard library
  only (`urllib`). `base_url` must be `https://` unless the host is loopback; else `insecure_llm_url`.
- `api_key`, if given, goes ONLY in the `Authorization: Bearer` header. It is never placed in a URL, an
  error message, `details`, a log line, the transcript or a `repr`. Test this.
- HTTP error, timeout, malformed body -> `ModuleError("front.llm", <own code each>)` with the status code
  but not the response headers.
- No call at import. `make_llm` makes no request until the returned function is called.

## planner.py: drives the two prompts
1. System prompt 1 = `prompts/two_model_1_planner.txt`, system prompt 2 = `prompts/two_model_2_dag_builder.txt`,
   loaded from disk at call time. If a prompt contains a tool-list or other fill-in marker, fill it exactly
   as `TEST_CASES.md` describes; if that is unclear, surface it.
2. Planner turns follow the protocol in the prompt and `TEST_CASES.md` exactly:
   - `action: lookup` -> answer from `address_book` in code with a `<registry>` block. A resolved name gets a
     new `<crypto_address_i>` entry whose value is the address and whose origins are `{"address_book"}`.
     Several matches -> `MULTIPLE` with `<option_i>` placeholders; none -> `NONE`. Matching rule: use the
     SAME rule `check_registry` uses today (read its code and doc); do not invent another.
   - `action: ask_user` -> call `choose` once per question with the options shown as contact names (never
     raw placeholders) and answer with a `<choice>` block. `None` -> `ModuleError("front.planner", "no_choice")`.
   - `action: error` -> `ModuleError("front.planner", "planner_error")` carrying the model's code and message.
   - the final plan shape -> pass to the builder call as the prompt describes.
3. Only placeholders and the user's tagged text ever reach the model. Never a Dict value, an address, the
   account or a balance. Test: no entry value appears in any transcript message.
4. Every model reply must be one YAML document of a known shape. Anything else (prose, code fence that does
   not parse, unknown action, a placeholder that is not in the entries, an option that was not offered) is
   a failure of that turn.
5. Limits: at most 6 planner turns (`too_many_turns`). On a failed turn or a DAG that fails the existing
   parser or `check_dag`, re-ask the SAME model call once, appending the error text; a second failure ->
   `ModuleError("front.planner", "plan_failed")` with both errors. Never repair a DAG in code.
6. The returned `nodes` have passed the existing parser and `check_dag` against `entries`.
7. YAML is read with a safe loader only.

## Tests (`tests/pytest/test_front.py`, fake `LlmCall` only, no network)
Tagger: each tag type, repeated value reuses its placeholder, name match is whole-word, unknown name
untagged, angle bracket rejected, limits. Llm: request shape, key only in the header and absent from every
error path, non-https remote rejected, loopback http allowed (use a local `http.server` on 127.0.0.1).
Planner: straight plan; lookup resolved; MULTIPLE -> choose -> choice; NONE -> error; model prose -> one
retry then success; two failures -> `plan_failed`; invented placeholder rejected; turn limit; no entry value
in the transcript; the eight cases in `TEST_CASES.md` scripted with a fake model where they fit.

## Surface in `docs/surfaced/FRONT1.md`
Every place the prompts and the code disagree (tool names, argument order, shapes), every tagger rule you
had to interpret, and what the stand-in tagger lets through to a cloud model that a real anonymizer would not.
