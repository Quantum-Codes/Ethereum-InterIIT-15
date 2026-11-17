#!/usr/bin/env bash
cd "$(dirname "$0")/../.." || exit 1
P=docs/agent_logs/BENCH5_progress.txt; say() { echo "$(date +%H:%M) $*" >> "$P"; }
rm -f docs/agent_logs/BENCH5_DONE; : > "$P"; say "starting now (vendor refreshed after FIX36)"
true
say "agent starting"
agy -p "You are work package BENCH5. Read docs/specs/BENCH5_planner_retry_package.md in full and do exactly what it says, running its self-checks yourself in a loop until they pass. Then print the report section 6 asks for." --model gemini-4-hydrogen-medium --print-timeout 5400s > docs/agent_logs/BENCH5.log 2>&1
if [ ! -s docs/agent_logs/BENCH5.log ] || grep -q AGY_ERROR docs/agent_logs/BENCH5.log; then say "DID NOT RUN: $(tail -c 160 docs/agent_logs/BENCH5.log | tr '\n' ' ')"; else say "agent ran"; fi
touch docs/agent_logs/BENCH5_DONE
