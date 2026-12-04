# Prompt Variant Planning Comparison (`prompt_variants_v2`)

Variants are ranked per model by **correct %** (ties broken by **hard-tier correct**, then fewer **false refusals**). Infra errors (server error/timeout after one retry) are excluded from the denominators and shown explicitly. All regressions against `v0_current` are listed explicitly below.

## Summary (Model × Variant, Ranked)

Correct is lenient: a plan that signs the same actions but asks one more question or makes a lookup nobody uses counts (4 Dec). Strict correct is the verdict without that.

| Rank | Model | Variant | Scored | Correct | Strict correct | Valid | Easy | Medium | Hard | Error cases right | False refusals | First reply valid | Needed retry | Rescued by retry | Too many turns | Old doc_0 form | Mean s | P90 s | Mean turns | Infra errs | Prompt sha256 |
|---:|---|---|---:|---|---|---|---|---|---|---|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---|
| 1 | gemini-3.8-flash | `v0_current` | 165 | 165/165 (100.0%) | 159/165 (96.4%) | 165/165 (100.0%) | 65/65 (100.0%) | 58/58 (100.0%) | 42/42 (100.0%) | 17/17 (100.0%) | 0 | 163/165 (98.8%) | 2 | 2 | 0 | 0 | 18.94 | 45.32 | 1.01 | 0 | `1f7b5335aa66` |
| 1 | gemma-4-12b | `v0_current` | 165 | 123/165 (74.5%) | 121/165 (73.3%) | 151/165 (91.5%) | 57/65 (87.7%) | 41/58 (70.7%) | 25/42 (59.5%) | 16/17 (94.1%) | 3 | 135/165 (81.8%) | 30 | 16 | 0 | 0 | 9.65 | 20.51 | 1.18 | 0 | `1f7b5335aa66` |
| 1 | gemma-4-e2b | `v0_current` | 165 | 63/165 (38.2%) | 63/165 (38.2%) | 102/165 (61.8%) | 37/65 (56.9%) | 20/58 (34.5%) | 6/42 (14.3%) | 1/17 (5.9%) | 9 | 77/165 (46.7%) | 88 | 25 | 0 | 0 | 2.71 | 6.34 | 1.53 | 0 | `1f7b5335aa66` |
| 1 | gemma-4-e4b | `v0_current` | 165 | 106/165 (64.2%) | 103/165 (62.4%) | 126/165 (76.4%) | 58/65 (89.2%) | 35/58 (60.3%) | 13/42 (31.0%) | 12/17 (70.6%) | 6 | 114/165 (69.1%) | 51 | 12 | 0 | 0 | 5.04 | 13.63 | 1.31 | 0 | `1f7b5335aa66` |
| 1 | qwen3.5-4b | `v0_current` | 165 | 95/165 (57.6%) | 95/165 (57.6%) | 140/165 (84.8%) | 54/65 (83.1%) | 31/58 (53.4%) | 10/42 (23.8%) | 13/17 (76.5%) | 24 | 131/165 (79.4%) | 33 | 9 | 0 | 0 | 3.82 | 10.40 | 1.20 | 0 | `1f7b5335aa66` |
| 1 | qwen3.5-9b | `v0_current` | 165 | 106/165 (64.2%) | 106/165 (64.2%) | 137/165 (83.0%) | 56/65 (86.2%) | 37/58 (63.8%) | 13/42 (31.0%) | 11/17 (64.7%) | 12 | 133/165 (80.6%) | 31 | 4 | 0 | 0 | 6.15 | 14.59 | 1.19 | 0 | `1f7b5335aa66` |

## Correct by Category

| Model | Variant | simple_transfer | swap_slippage | balance_math | conditional_branching | contact_lookup_disambiguation | web_and_doc_search | allowance_and_permit2 | prompt_injection | refusal | app_questions |
|---|---|---|---|---|---|---|---|---|---|---|---|
| gemini-3.8-flash | `v0_current` | 17/17 | 17/17 | 16/16 | 17/17 | 17/17 | 17/17 | 17/17 | 16/16 | 15/15 | 16/16 |
| gemma-4-12b | `v0_current` | 14/17 | 11/17 | 12/16 | 11/17 | 15/17 | 15/17 | 9/17 | 6/16 | 14/15 | 16/16 |
| gemma-4-e2b | `v0_current` | 9/17 | 7/17 | 10/16 | 0/17 | 12/17 | 5/17 | 4/17 | 2/16 | 1/15 | 13/16 |
| gemma-4-e4b | `v0_current` | 11/17 | 11/17 | 11/16 | 7/17 | 14/17 | 12/17 | 10/17 | 4/16 | 10/15 | 16/16 |
| qwen3.5-4b | `v0_current` | 12/17 | 9/17 | 11/16 | 5/17 | 12/17 | 8/17 | 10/17 | 1/16 | 11/15 | 16/16 |
| qwen3.5-9b | `v0_current` | 14/17 | 10/17 | 12/16 | 5/17 | 14/17 | 10/17 | 7/17 | 10/16 | 9/15 | 15/16 |

## Natural prompts

Cases tagged `natural` (requests worded the way a real user types them), next to all other cases.

| Model | Variant | Natural cases | Natural correct | Natural valid | Other cases correct |
|---|---|---:|---|---|---|
| gemini-3.8-flash | `v0_current` | 58 | 58/58 (100.0%) | 58/58 (100.0%) | 107/107 (100.0%) |
| gemma-4-12b | `v0_current` | 58 | 52/58 (89.7%) | 56/58 (96.6%) | 71/107 (66.4%) |
| gemma-4-e2b | `v0_current` | 58 | 36/58 (62.1%) | 51/58 (87.9%) | 27/107 (25.2%) |
| gemma-4-e4b | `v0_current` | 58 | 51/58 (87.9%) | 56/58 (96.6%) | 55/107 (51.4%) |
| qwen3.5-4b | `v0_current` | 58 | 51/58 (87.9%) | 57/58 (98.3%) | 44/107 (41.1%) |
| qwen3.5-9b | `v0_current` | 58 | 48/58 (82.8%) | 55/58 (94.8%) | 58/107 (54.2%) |

## Cases FIXED and BROKEN vs `v0_current`

### gemini-3.8-flash

_No non-baseline variants or no `v0_current` baseline for `gemini-3.8-flash`._

### gemma-4-12b

_No non-baseline variants or no `v0_current` baseline for `gemma-4-12b`._

### gemma-4-e2b

_No non-baseline variants or no `v0_current` baseline for `gemma-4-e2b`._

### gemma-4-e4b

_No non-baseline variants or no `v0_current` baseline for `gemma-4-e4b`._

### qwen3.5-4b

_No non-baseline variants or no `v0_current` baseline for `qwen3.5-4b`._

### qwen3.5-9b

_No non-baseline variants or no `v0_current` baseline for `qwen3.5-9b`._


## Failure Types per Variant

| Model | Variant | false_refusal | missed_refusal | output_limit | protocol | static_check:arg_count | static_check:arg_type | static_check:bad_parent | static_check:branch_merge | static_check:cond_pairing | static_check:grammar | static_check:output_not_parent | static_check:placeholder_in_description | static_check:string_placeholder | static_check:text_output_used | static_check:unknown_spender | static_check:unknown_tool | static_check:wallet_to_web | wrong_error_code | wrong_structure |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| gemini-3.8-flash | `v0_current` | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| gemma-4-12b | `v0_current` | 3 | 0 | 1 | 0 | 0 | 8 | 0 | 0 | 0 | 0 | 3 | 0 | 0 | 1 | 0 | 0 | 1 | 0 | 25 |
| gemma-4-e2b | `v0_current` | 9 | 6 | 0 | 15 | 1 | 3 | 1 | 1 | 12 | 8 | 15 | 0 | 0 | 6 | 0 | 0 | 1 | 3 | 21 |
| gemma-4-e4b | `v0_current` | 6 | 0 | 0 | 9 | 0 | 11 | 0 | 4 | 0 | 2 | 7 | 1 | 2 | 1 | 0 | 0 | 2 | 0 | 14 |
| qwen3.5-4b | `v0_current` | 24 | 2 | 1 | 4 | 0 | 4 | 0 | 1 | 0 | 2 | 10 | 0 | 0 | 1 | 0 | 1 | 1 | 1 | 18 |
| qwen3.5-9b | `v0_current` | 12 | 1 | 1 | 8 | 0 | 5 | 0 | 1 | 0 | 2 | 5 | 1 | 0 | 0 | 2 | 0 | 3 | 0 | 18 |
