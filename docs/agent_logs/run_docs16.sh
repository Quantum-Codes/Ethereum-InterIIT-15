#!/usr/bin/env bash
cd "$(dirname "$0")/../.." || exit 1
P=docs/agent_logs/DOCS16_progress.txt; say() { echo "$(date +%H:%M) $*" >> "$P"; }
rm -f docs/agent_logs/DOCS16_DONE; : > "$P"; say "started"
cp "../READ_FIRST.html" "docs/agent_logs/READ_FIRST_before_16nov_refresh.html"
cp "../Solution breakdown.md" "docs/agent_logs/Solution_breakdown_before_16nov_refresh.md"
( agy -p "Read docs/specs/DOCS_refresh_16nov_readfirst.md in full and do exactly what it says." --model gemini-4-hydrogen-high --print-timeout 3300s > docs/agent_logs/DOCS16_readfirst.log 2>&1 ) &
agy -p "Read docs/specs/DOCS_refresh_16nov_repo.md in full and do exactly what it says." --model gemini-4-hydrogen-high --print-timeout 3300s > docs/agent_logs/DOCS16_repo.log 2>&1
wait
for L in DOCS16_readfirst DOCS16_repo; do if [ ! -s "docs/agent_logs/$L.log" ] || grep -q AGY_ERROR "docs/agent_logs/$L.log"; then say "$L DID NOT RUN"; else say "$L ran"; fi; done
say "suite: $(.venv/Scripts/python.exe -m pytest -q 2>&1 | tail -1)"
say "$(.venv/Scripts/python.exe docs/agent_logs/check_readfirst.py 2>&1 | tail -1)"
say "source or test files changed: $(git status --short -- src web/src tests prompts | grep -v pycache | wc -l)"
say "section E still present: $(grep -c 'E. Evidence and submission' ../READ_FIRST.html)"
touch docs/agent_logs/DOCS16_DONE
