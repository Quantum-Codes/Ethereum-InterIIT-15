#!/usr/bin/env bash
cd "$(dirname "$0")/../.." || exit 1
P=docs/agent_logs/FIX26_27_progress.txt; say() { echo "$(date +%H:%M) $*" >> "$P"; }
rm -f docs/agent_logs/FIX26_27_DONE; : > "$P"; say "waiting for FIX25 to be reviewed and committed"
until [ -f docs/agent_logs/FIX25_COMMITTED ]; do sleep 60; done
say "FIX25 done; starting FIX26 and FIX27 in parallel"
run() { agy -p "You are work package $1. Read docs/specs/$2 in full and implement it exactly, running the tests and the page build yourself in a loop and correcting your work until both pass and you have re-read your changes for side effects. Another agent is editing other files at the same time; edit only the files your spec allows. Then print the report your spec asks for." --model gemini-4-hydrogen-medium --print-timeout 5400s > docs/agent_logs/$1.log 2>&1
  if [ ! -s docs/agent_logs/$1.log ] || grep -q AGY_ERROR docs/agent_logs/$1.log; then say "$1 DID NOT RUN: $(tail -c 160 docs/agent_logs/$1.log | tr '\n' ' ')"; else say "$1 ran"; fi; }
run FIX26 FIX26_example_caps_and_wording.md &
run FIX27 FIX27_plan_request_check_and_switches.md &
wait
.venv/Scripts/python.exe -m pytest -q --tb=short 2>&1 | grep -v "^\s*$" > docs/agent_logs/FIX26_27_failures_1.txt; say "suite: $(tail -1 docs/agent_logs/FIX26_27_failures_1.txt)"
(cd web && npm run build > ../docs/agent_logs/FIX26_27_build_1.txt 2>&1); say "page build: $(tail -1 docs/agent_logs/FIX26_27_build_1.txt)"
say "changes in forbidden areas: $(git status --short -- src/access_layer/screening src/access_layer/visibility src/access_layer/webfetch src/access_layer/front src/access_layer/tools bench evidence docs/submission | grep -v pycache | wc -l)"
touch docs/agent_logs/FIX26_27_DONE
