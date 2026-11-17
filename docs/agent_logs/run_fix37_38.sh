#!/usr/bin/env bash
cd "$(dirname "$0")/../.." || exit 1
P=docs/agent_logs/FIX37_38_progress.txt; say() { echo "$(date +%H:%M) $*" >> "$P"; }
rm -f docs/agent_logs/FIX37_38_DONE; : > "$P"; say "started"
( while [ ! -f docs/agent_logs/FIX37_38_DONE ]; do
    powershell.exe -NoProfile -Command "Get-CimInstance Win32_Process -Filter \"Name='python.exe'\" | Where-Object { \$_.CommandLine -like '*pytest*' -and ((Get-Date) - \$_.CreationDate).TotalMinutes -gt 6 } | ForEach-Object { Stop-Process -Id \$_.ProcessId -Force; 'killed' }" >> docs/agent_logs/FIX37_38_watchdog.txt 2>/dev/null
    sleep 60; done ) &
for spec in FIX37_block_md_and_verified_addresses FIX38_more_protection_switches; do
  W=${spec%%_*}; say "$W agent starting"
  agy -p "You are work package $W. Read docs/specs/$spec.md in full and implement it exactly, running the tests and the page build yourself in a loop and correcting your work until both pass and you have re-read your changes for side effects. Then print the report the spec asks for." --model gemini-4-hydrogen-medium --print-timeout 5400s > docs/agent_logs/$W.log 2>&1
  if [ ! -s docs/agent_logs/$W.log ] || grep -q AGY_ERROR docs/agent_logs/$W.log; then say "$W DID NOT RUN: $(tail -c 160 docs/agent_logs/$W.log | tr '\n' ' ')"; break; fi
  T=$(.venv/Scripts/python.exe -m pytest -q --tb=short 2>&1 | tail -1); say "$W suite: $T"
  B=$(cd web && npm run build 2>&1 | tail -1); say "$W build: $B"
  if ! echo "$T" | grep -q " passed" || echo "$T" | grep -q "failed\|error" || ! echo "$B" | grep -q "built in"; then say "$W not green; stopping"; break; fi
  for p in src web tests examples prompts README.md docs/WORKLOG.md docs/modules "docs/specs/$spec.md" "docs/surfaced/$W.md" "docs/agent_logs/$W.log"; do [ -e "$p" ] && git add "$p"; done
  git commit -q -m "$W: $(head -1 docs/specs/$spec.md | sed 's/^# [A-Z0-9]*: //')

Built by a Hydrogen-medium agent from docs/specs/$spec.md; report in docs/surfaced/$W.md.
$T

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" && say "$W committed $(git log --oneline -1 | cut -c1-7)" || say "$W commit failed"
done
touch docs/agent_logs/FIX37_38_DONE
