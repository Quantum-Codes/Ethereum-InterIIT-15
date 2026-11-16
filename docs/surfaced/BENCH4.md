# BENCH4 planner benchmark v3: open points

- The package and self-checks are complete; no model or GPU calls were made during assembly. The teammate must record the GPU from `nvidia-smi`, complete the 3-case smoke run for each model, and report exactly what was and was not run.
- The Gemini driver now sends the full common messages array, guards the system message, and supports dry-run inspection, 20 cloud requests/minute by default, and 429/503 backoff. Confirm the endpoint's schema support and remaining quota in the teammate run.
- Routing threshold results remain open until both local and Gemini per-complexity accuracy are available; the report computes the T=2..10 comparison from paired case/repetition results.
- No reference changes were required; all 150 cases and 18 seeds pass current checker and grammar validation.
