#!/usr/bin/env bash
# Waits for the FIX16/FIX14 chain, then FIX17 (never-expiring allowance), tests, build, READ_FIRST touch.
cd "$(dirname "$0")/../.." || exit 1
H() { agy -p "$2" --model gemini-4-hydrogen-high --mode accept-edits --print-timeout 2400s > "docs/agent_logs/$1.log" 2>&1; }
T() { .venv/Scripts/python.exe -m pytest -q --tb=short 2>&1 | grep -v "^\s*$" > "docs/agent_logs/$1"; tail -1 "docs/agent_logs/$1"; }
PASSED() { echo "$1" | grep -q "^[0-9]* passed"; }
NOSHELL="You cannot run shell commands."
SPEC=docs/specs/FIX17_never_expiring_allowance.md

for i in $(seq 1 600); do
  if [ -s docs/agent_logs/READFIRST_update7.log ] && ! tasklist 2>/dev/null | grep -qi "agy"; then break; fi
  sleep 20
done
echo "previous chain finished: $(head -2 docs/agent_logs/STATUS_latest.txt | tr '\n' ' ')"
PREV=$(head -1 docs/agent_logs/STATUS_latest.txt)

cat >> docs/WORKLOG.md <<EOF
- Team, 15 Nov: READ_FIRST question 19 settled. The time marker widens to 15 digits and the page shows
  "does not expire" for anything more than 100 years ahead. Spec $SPEC.
EOF

H FIX17 "You are work package FIX17. Read $SPEC and do exactly what it says. If docs/agent_logs/STATUS_latest.txt shows failing tests or a failed page build left by the previous packages, do NOT try to fix those; list them in your report. $NOSHELL When finished, print the report the spec asks for."
R=$(T FIX17_failures_1.txt); echo "after FIX17: $R"
for n in 1 2; do
  if PASSED "$R"; then break; fi
  H "FIX17_followup_$n" "You are follow-up run $n for FIX17. Read $SPEC, then docs/agent_logs/FIX17_failures_$n.txt (pytest output). Fix every failure that your package caused; where a test and the code disagree decide from the spec; never weaken a security check. $NOSHELL Print what you changed for each failure."
  R=$(T "FIX17_failures_$((n+1)).txt"); echo "after FIX17 followup $n: $R"
done
for n in 1 2; do
  (cd web && npm run build > "../docs/agent_logs/FIX17_build_$n.txt" 2>&1)
  if grep -q "built in" "docs/agent_logs/FIX17_build_$n.txt"; then echo "page build ok"; break; fi
  H "FIX17_build_fix_$n" "The page build (npm run build in web/) fails after work package FIX17 (spec $SPEC). Output: docs/agent_logs/FIX17_build_$n.txt. Fix every error, editing only files under web/src/. $NOSHELL Print what you changed."
done
BUILD=$(cd web && npm run build 2>&1 | tail -1)
FINAL=$(T FINAL_tests.txt)
{ echo "Test suite, final run: $FINAL"
  echo "Page build, last line: $BUILD"
  echo "Before FIX17 the status was: $PREV"
  echo "--- FIX17 agent report (tail)"; tail -c 2500 docs/agent_logs/FIX17.log; } > docs/agent_logs/STATUS_latest.txt
H READFIRST_update8 "Update one local HTML file: ../READ_FIRST.html (one folder above this project); edit ONLY that file, never publish it, keep its structure, classes and plain style. Sources: docs/agent_logs/STATUS_latest.txt (quote its test and build results exactly), $SPEC and docs/surfaced/FIX17.md. Changes: (1) every place that gives the test result or page build result uses STATUS_latest.txt; (2) question 19 (showing the expiry of a never-expiring allowance) is settled: the marker now holds 15 digits and the page shows 'does not expire' for anything more than 100 years ahead; mark it with the page's settled style and fix the question counts in the lead and the contents list; (3) add to the section 0 test list: 'ask when a never-expiring Permit2 permit expires: the answer reads does not expire'; (4) update the last-updated line. Every href='#x' must still have a matching id. $NOSHELL Report each change."
.venv/Scripts/python.exe docs/agent_logs/check_readfirst.py
head -3 docs/agent_logs/STATUS_latest.txt
