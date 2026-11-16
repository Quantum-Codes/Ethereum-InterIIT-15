#!/usr/bin/env bash
cd "$(dirname "$0")/../.." || exit 1
P=docs/agent_logs/FIX24_progress.txt; say() { echo "$(date +%H:%M) $*" >> "$P"; }
rm -f docs/agent_logs/FIX24_DONE; : > "$P"; say "started"
agy -p "You are work package FIX24. Read docs/specs/FIX24_rounding_and_doc_numbers.md in full and implement it exactly, running the tests and the page build yourself in a loop and correcting your work until both pass and you have re-read your changes for side effects. Then print the report section 3 asks for." --model gemini-4-argon-medium --print-timeout 5400s > docs/agent_logs/FIX24.log 2>&1
if [ ! -s docs/agent_logs/FIX24.log ] || grep -q AGY_ERROR docs/agent_logs/FIX24.log; then say "agent DID NOT RUN: $(tail -c 160 docs/agent_logs/FIX24.log | tr '\n' ' ')"; else say "agent ran"; fi
.venv/Scripts/python.exe -m pytest -q --tb=short 2>&1 | grep -v "^\s*$" > docs/agent_logs/FIX24_failures_1.txt; say "suite: $(tail -1 docs/agent_logs/FIX24_failures_1.txt)"
(cd web && npm run build > ../docs/agent_logs/FIX24_build_1.txt 2>&1); say "page build: $(tail -1 docs/agent_logs/FIX24_build_1.txt)"
say "changes outside allowed areas: $(git status --short -- src/access_layer/dag src/access_layer/screening src/access_layer/visibility src/access_layer/app src/access_layer/bridge src/access_layer/webfetch src/access_layer/core prompts | grep -v pycache | wc -l)"
touch docs/agent_logs/FIX24_DONE
