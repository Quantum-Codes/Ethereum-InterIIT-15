#!/usr/bin/env bash
# Detached: FIX21 (clarification round) with a Gemini 4 Argon (Medium) agent that tests its own work.
# The orchestrator script then re-runs the checks. Done marker: docs/agent_logs/FIX21_DONE.
cd "$(dirname "$0")/../.." || exit 1
P=docs/agent_logs/FIX21_progress.txt
say() { echo "$(date +%H:%M) $*" >> "$P"; }
rm -f docs/agent_logs/FIX21_DONE; : > "$P"; say "started"
BEFORE=$(.venv/Scripts/python.exe -m pytest -q 2>&1 | tail -1); say "suite before: $BEFORE"
agy -p "You are work package FIX21. Read docs/specs/FIX21_clarification_round.md in full and implement it exactly, including section 0's rule that you run the tests and the page build yourself, in a loop, and correct your own work until both pass and you have re-read your own changes for side effects. Only then print the report section 6 asks for." --model gemini-4-argon-medium --print-timeout 5400s > docs/agent_logs/FIX21.log 2>&1
if grep -q "AGY_ERROR" docs/agent_logs/FIX21.log || [ ! -s docs/agent_logs/FIX21.log ]; then say "AGENT DID NOT RUN: $(tail -c 200 docs/agent_logs/FIX21.log | tr '\n' ' ')"; touch docs/agent_logs/FIX21_DONE; exit 0; fi
say "agent finished"
.venv/Scripts/python.exe -m pytest -q --tb=short 2>&1 | grep -v "^\s*$" > docs/agent_logs/FIX21_failures_1.txt; say "suite after: $(tail -1 docs/agent_logs/FIX21_failures_1.txt)"
(cd web && npm run build > ../docs/agent_logs/FIX21_build_1.txt 2>&1); say "page build: $(tail -1 docs/agent_logs/FIX21_build_1.txt)"
cmp <(cat prompts/parts/one_head.txt prompts/parts/one_dag_rules.txt) prompts/one_model.txt > /dev/null && say "prompt concatenation ok" || say "PROMPT CONCATENATION BROKEN"
say "files changed outside the allowed areas: $(git status --short -- src/access_layer/dag src/access_layer/policy src/access_layer/tools src/access_layer/screening src/access_layer/visibility src/access_layer/webfetch bench evidence docs/submission | wc -l)"
touch docs/agent_logs/FIX21_DONE
