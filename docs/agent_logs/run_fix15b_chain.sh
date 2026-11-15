#!/usr/bin/env bash
# Orchestrator chain: waits for the FIX15 chain to finish, then FIX15B (page never stays locked),
# tests, page build, status file, and a short READ_FIRST touch-up.
cd "$(dirname "$0")/../.." || exit 1
H() { agy -p "$2" --model gemini-4-hydrogen-high --mode accept-edits --print-timeout 3000s > "docs/agent_logs/$1.log" 2>&1; }
T() { .venv/Scripts/python.exe -m pytest -q --tb=short 2>&1 | grep -v "^\s*$" > "docs/agent_logs/$1"; tail -1 "docs/agent_logs/$1"; }
PASSED() { echo "$1" | grep -q "^[0-9]* passed"; }
NOSHELL="You cannot run shell commands."

# Wait for the previous chain: its last agent writes READFIRST_update5.log, then no agy is running.
for i in $(seq 1 240); do
  if [ -s docs/agent_logs/READFIRST_update5.log ] && ! tasklist 2>/dev/null | grep -qi "agy"; then break; fi
  sleep 20
done
echo "previous chain finished; status was: $(head -2 docs/agent_logs/STATUS_latest.txt | tr '\n' ' ')"

cat >> docs/WORKLOG.md <<EOF
- Hand test, second finding: after the stuck transfer the page stayed locked (request box and all
  buttons disabled) because its wait on the wallet never settled while the app had already ended the
  run. Spec docs/specs/FIX15B_page_never_stays_locked.md: a run that has ended always unlocks the page,
  "Start over" always works, and the app waits longer than the page.
EOF

H FIX15B "You are work package FIX15B. Read docs/specs/FIX15B_page_never_stays_locked.md and do exactly what it says. If docs/agent_logs/STATUS_latest.txt shows failing tests or a failed page build from the previous package (FIX15), fix those too using docs/specs/FIX15_first_hand_test.md. $NOSHELL When finished, print the report the spec asks for."
R=$(T FIX15B_failures_1.txt); echo "after FIX15B: $R"
for n in 1 2; do
  if PASSED "$R"; then break; fi
  H "FIX15B_followup_$n" "You are follow-up run $n for FIX15B. Read docs/specs/FIX15B_page_never_stays_locked.md and docs/specs/FIX15_first_hand_test.md, then docs/agent_logs/FIX15B_failures_$n.txt (pytest output) and fix every failure. Where a test and the code disagree, decide from the specs which is wrong; never weaken a security check. $NOSHELL Print what you changed for each failure."
  R=$(T "FIX15B_failures_$((n+1)).txt"); echo "after FIX15B followup $n: $R"
done
for n in 1 2 3; do
  (cd web && npm run build > "../docs/agent_logs/FIX15B_build_$n.txt" 2>&1)
  if grep -q "built in" "docs/agent_logs/FIX15B_build_$n.txt"; then break; fi
  H "FIX15B_build_fix_$n" "The page build (npm run build in web/: tsc --noEmit then vite build) fails. The full output is docs/agent_logs/FIX15B_build_$n.txt. Specs for the recent page work: docs/specs/FIX15_first_hand_test.md and docs/specs/FIX15B_page_never_stays_locked.md. Fix every error, editing only files under web/src/, without removing behaviour the specs require. $NOSHELL Print what you changed."
done
BUILD=$(cd web && npm run build 2>&1 | tail -1)
CONCAT=$(cmp <(cat prompts/parts/one_head.txt prompts/parts/one_dag_rules.txt) prompts/one_model.txt && echo "ok" || echo "BROKEN")
FINAL=$(T FINAL_tests.txt)
{ echo "Test suite, final run: $FINAL"
  echo "Page build, last line: $BUILD"
  echo "one_model.txt concatenation: $CONCAT"
  echo "--- FIX15B agent report (tail)"; tail -c 2500 docs/agent_logs/FIX15B.log
  echo "--- FIX15 agent report (tail)"; tail -c 2000 docs/agent_logs/FIX15.log; } > docs/agent_logs/STATUS_latest.txt
H READFIRST_update6 "Update one local HTML file: ../READ_FIRST.html (one folder above this project); edit ONLY that file, never publish it, keep its structure, classes and plain style. Sources: docs/agent_logs/STATUS_latest.txt (quote its test and build results exactly), the last lines of docs/WORKLOG.md, docs/surfaced/FIX15B.md and docs/specs/FIX15B_page_never_stays_locked.md. Changes: (1) every place that gives the test result or page build result uses STATUS_latest.txt; (2) in the card 'First hand test, 15 Nov' in section 0, add the second finding (after the stuck transfer the page stayed locked until reloaded, and why) and what was changed (a run that has ended always unlocks the page; Start over always works; the app now waits longer than the page; a notice if a transaction approved late is still sent); (3) in the section 0 test list add: 'after any error, the request box and buttons must be usable again without reloading'; (4) add open questions from docs/surfaced/FIX15B.md that need a human decision, in the existing card format, and fix the counts and the last-updated line. Every href='#x' must still have a matching id. $NOSHELL Report each change by section."
.venv/Scripts/python.exe docs/agent_logs/check_readfirst.py
head -3 docs/agent_logs/STATUS_latest.txt
