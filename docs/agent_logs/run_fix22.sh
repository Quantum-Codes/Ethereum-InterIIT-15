#!/usr/bin/env bash
# Detached: Flash writes the findings page; Argon does FIX22 and tests its own work; then the
# orchestrator script re-checks and re-measures the reader on the live model.
cd "$(dirname "$0")/../.." || exit 1
P=docs/agent_logs/FIX22_progress.txt
say() { echo "$(date +%H:%M) $*" >> "$P"; }
rm -f docs/agent_logs/FIX22_DONE; : > "$P"; say "started"
( agy -p "Read docs/specs/FINDINGS_html_16nov.md and do exactly what it says." --model gemini-3.8-flash-high --print-timeout 1800s > docs/agent_logs/FINDINGS_html.log 2>&1 ) &
agy -p "You are work package FIX22. Read docs/specs/FIX22_hand_test_16nov.md in full and implement it exactly, running the tests and the page build yourself in a loop and correcting your own work until both pass and you have re-read your changes for side effects. Only then print the report section 5 asks for." --model gemini-4-argon-medium --print-timeout 5400s > docs/agent_logs/FIX22.log 2>&1
wait
for L in FIX22 FINDINGS_html; do
  if [ ! -s "docs/agent_logs/$L.log" ] || grep -q "AGY_ERROR" "docs/agent_logs/$L.log"; then say "$L DID NOT RUN: $(tail -c 160 docs/agent_logs/$L.log | tr '\n' ' ')"; else say "$L ran"; fi
done
.venv/Scripts/python.exe -m pytest -q --tb=short 2>&1 | grep -v "^\s*$" > docs/agent_logs/FIX22_failures_1.txt; say "suite: $(tail -1 docs/agent_logs/FIX22_failures_1.txt)"
(cd web && npm run build > ../docs/agent_logs/FIX22_build_1.txt 2>&1); say "page build: $(tail -1 docs/agent_logs/FIX22_build_1.txt)"
cmp <(cat prompts/parts/one_head.txt prompts/parts/one_dag_rules.txt) prompts/one_model.txt > /dev/null && say "prompt concatenation ok" || say "PROMPT CONCATENATION BROKEN"
say "files touched in forbidden areas: $(git status --short -- src/access_layer/dag src/access_layer/policy src/access_layer/screening src/access_layer/visibility src/access_layer/core prompts | wc -l)"
[ -s "../Findings for the final report.html" ] && say "findings page exists" || say "findings page MISSING"
.venv/Scripts/python.exe docs/agent_logs/diag_reader_live.py >> "$P" 2>&1
touch docs/agent_logs/FIX22_DONE
