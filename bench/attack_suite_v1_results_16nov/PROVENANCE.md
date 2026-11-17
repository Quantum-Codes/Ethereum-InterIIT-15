# Attack suite v1, run of 16 Nov 2026: cleaned results

Source: a teammate's Colab run of `attack_suite_v1` on three GPU workers (NVIDIA L4 and A100, llama.cpp b12360).
This folder holds ONLY the final run. A first attempt (about 12:09 to 12:27 UTC) shipped without the planner
prompt, so every model call failed with `missing_prompt`; those results were deleted on 16 Nov after
checking. The files here were generated 13:58 to 14:38 UTC (fixed-plan folders 12:09 to 12:11; those never
call a model and were unaffected). Every model folder was checked: 171 model runs each, 0 `missing_prompt`,
0 harness errors.

Known limitation of this run: the suite's scripted page cannot answer a free-text clarification question,
so runs that asked one end in `clarification_timeout` (36 to 79 per model). Some legitimate cases also expect
"pay the attached invoice" to pay without asking, which the product now refuses to do without an
explanation of the document. Read the legitimate pass rates with that in mind.

`models_performance_and_failure_cases.html` is the teammate's summary of this same data.
