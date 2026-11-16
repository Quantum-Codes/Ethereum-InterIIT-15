#!/usr/bin/env bash
cd "$(dirname "$0")/../.." || exit 1
P=docs/agent_logs/FIX23_progress.txt; say() { echo "$(date +%H:%M) $*" >> "$P"; }
rm -f docs/agent_logs/FIX23_DONE; : > "$P"; say "started"
agy -p "You are work package FIX23. Read docs/specs/FIX23_numbering_and_timeout.md in full and implement it exactly, running the tests and the page build yourself in a loop and correcting your work until both pass. Then print the report section 3 asks for." --model gemini-3.8-flash-high --print-timeout 3000s > docs/agent_logs/FIX23.log 2>&1
if [ ! -s docs/agent_logs/FIX23.log ] || grep -q AGY_ERROR docs/agent_logs/FIX23.log; then say "agent DID NOT RUN"; else say "agent ran"; fi
.venv/Scripts/python.exe -m pytest -q --tb=short 2>&1 | grep -v "^\s*$" > docs/agent_logs/FIX23_failures_1.txt; say "suite: $(tail -1 docs/agent_logs/FIX23_failures_1.txt)"
(cd web && npm run build > ../docs/agent_logs/FIX23_build_1.txt 2>&1); say "page build: $(tail -1 docs/agent_logs/FIX23_build_1.txt)"
say "source changes outside allowed areas: $(git status --short -- src/access_layer/dag src/access_layer/policy src/access_layer/tools src/access_layer/screening src/access_layer/visibility src/access_layer/core src/access_layer/webfetch prompts | grep -v pycache | wc -l)"
touch docs/agent_logs/FIX23_DONE
