#!/usr/bin/env bash
cd "$(dirname "$0")/../.." || exit 1
P=docs/agent_logs/FIX25_progress.txt; say() { echo "$(date +%H:%M) $*" >> "$P"; }
rm -f docs/agent_logs/FIX25_DONE; : > "$P"; say "started"
agy -p "You are work package FIX25. Read docs/specs/FIX25_preview_runs.md in full and implement it exactly, running the tests and the page build yourself in a loop and correcting your work until both pass and you have re-read your changes for side effects. Then print the report section 7 asks for." --model gemini-4-hydrogen-medium --print-timeout 5400s > docs/agent_logs/FIX25.log 2>&1
if [ ! -s docs/agent_logs/FIX25.log ] || grep -q AGY_ERROR docs/agent_logs/FIX25.log; then say "agent DID NOT RUN: $(tail -c 160 docs/agent_logs/FIX25.log | tr '\n' ' ')"; else say "agent ran"; fi
.venv/Scripts/python.exe -m pytest -q --tb=short 2>&1 | grep -v "^\s*$" > docs/agent_logs/FIX25_failures_1.txt; say "suite: $(tail -1 docs/agent_logs/FIX25_failures_1.txt)"
(cd web && npm run build > ../docs/agent_logs/FIX25_build_1.txt 2>&1); say "page build: $(tail -1 docs/agent_logs/FIX25_build_1.txt)"
say "changes outside allowed areas: $(git status --short -- src/access_layer/screening src/access_layer/screening src/access_layer/visibility src/access_layer/webfetch src/access_layer/core prompts/two_model_1_planner.txt prompts/two_model_2_dag_builder.txt bench | grep -v pycache | wc -l)"
touch docs/agent_logs/FIX25_DONE
