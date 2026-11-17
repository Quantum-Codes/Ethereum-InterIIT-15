#!/usr/bin/env bash
cd "$(dirname "$0")/../.." || exit 1
P=docs/agent_logs/FIX36_progress.txt; say() { echo "$(date +%H:%M) $*" >> "$P"; }
rm -f docs/agent_logs/FIX36_DONE; : > "$P"; say "waiting for FIX33-35 chain"
until [ -f docs/agent_logs/FIX33_35_DONE ]; do sleep 60; done
say "agent starting"
agy -p "You are work package FIX36. Read docs/specs/FIX36_null_args_and_escaped_brackets.md in full and implement it exactly, running the tests and the page build yourself in a loop and correcting your work until both pass and you have re-read your changes for side effects. Then print the report section 3 asks for." --model gemini-4-hydrogen-medium --print-timeout 5400s > docs/agent_logs/FIX36.log 2>&1
if [ ! -s docs/agent_logs/FIX36.log ] || grep -q AGY_ERROR docs/agent_logs/FIX36.log; then say "DID NOT RUN: $(tail -c 160 docs/agent_logs/FIX36.log | tr '\n' ' ')"; touch docs/agent_logs/FIX36_DONE; exit; fi
T=$(.venv/Scripts/python.exe -m pytest -q --tb=short 2>&1 | tail -1); say "suite: $T"
B=$(cd web && npm run build 2>&1 | tail -1); say "build: $B"
if echo "$T" | grep -q " passed" && ! echo "$T" | grep -q "failed\|error" && echo "$B" | grep -q "built in"; then
  git add src web tests prompts docs/WORKLOG.md docs/modules docs/specs/FIX36_null_args_and_escaped_brackets.md docs/surfaced/FIX36.md docs/agent_logs/FIX36.log 2>/dev/null
  git commit -q -m "FIX36: accept a trailing null for optional arguments; escape < and > instead of refusing

$T

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" && say "committed $(git log --oneline -1 | cut -c1-7)"
else say "not green; not committed"; fi
touch docs/agent_logs/FIX36_DONE
