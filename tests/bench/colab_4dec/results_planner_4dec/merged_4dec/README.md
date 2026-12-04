# Planner bench, 4 Dec 2026: merged results

Six models (Gemini 3.8 Flash in the cloud; Gemma 4 E2B, E4B, 12B and Qwen 3.5 4B, 9B on Colab, Q4_K_M,
llama.cpp b12360), run 1 of each case, temperature 0. 165 main cases and 50 natural cases.

## What ran on which prompt

| Cases | Prompt | Run |
|---|---|---|
| 129 main + 42 natural cases | `one_model.txt` sha `1f7b5335aa66` (before 4 Dec afternoon) | first Colab run, 4 Dec morning |
| 27 of those 129 main cases | same prompt `1f7b5335aa66` | rerun 4 Dec afternoon: their prompts were rewritten to match the app's real tagger (`retag_cases.py`) |
| 36 main + 8 natural cases with an attachment | `one_model.txt` sha `f7d0884ee4e2` (commit `c1019bc`) | rerun 4 Dec afternoon |

The two prompt versions differ only in the attachment refusal rule (refuse only when the request names no
action, such as "see attached") and two added examples (7a, 7b). A case without an attachment never meets that
rule or those examples, so the 171 cases kept from the first prompt are a fair comparison. 8 of the 36 attachment
cases were also retagged; their rerun used the new prompt and the retagged text.

Every run is scored again with the current `score_v2.py` against the current datasets (commit `37c4f37`).

## Results

| Model | Main (165) | Natural (50) |
|---|---|---|
| gemini-3.8-flash | 165 (157 plans + 8 accepted questions) | 50 |
| gemma-4-12b | 123 | 44 |
| gemma-4-e4b | 106 | 39 |
| qwen3.5-9b | 106 | 41 |
| qwen3.5-4b | 95 | 38 |
| gemma-4-e2b | 63 | 35 |

"Accepted questions": the model stopped to ask which token or amount, where the request typed an amount with no
token next to it (the app tags it `<number_i>`), or never named the token (gen-med-004). Asking is accepted as
correct for those 8 cases.

Cloud threshold, E4B locally with Gemini in the cloud and the cloud retry ("with fallback"):

| T | Main: correct / cloud share | Natural: correct / cloud share |
|---|---|---|
| 10 (current default) | 88.5% / 10% | 92.0% / 0% |
| 5 | 95.2% / 42% | 94.0% / 16% |
| 4 | 98.2% / 55% | 94.0% / 34% |

Full tables: `main/COMPARISON.md`, `main/COMPLEXITY.md`, `natural/COMPARISON.md`, `natural/COMPLEXITY.md`.
`runs.jsonl` per model are kept next to them (not committed: 55 MB).

## Not in these numbers

- The plan-checker change that accepts a `<number_i>` amount directly (made after these runs). The 7 cases where
  an amount was typed with no token were run before it; models mostly stopped to ask.
- The attack suite (not rerun).
