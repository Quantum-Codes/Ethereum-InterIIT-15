#!/usr/bin/env bash
# Waits for the FIX17 chain, then FIX18 (ENS spender) with a Gemini 3.8 Flash (High) agent that runs
# the tests itself. The orchestrator script re-tests afterwards and loops if needed.
cd "$(dirname "$0")/../.." || exit 1
# Default agy mode: the agent can edit files AND run commands (found 15 Nov; --mode accept-edits could not).
F() { agy -p "$2" --model gemini-3.8-flash-high --print-timeout 3000s > "docs/agent_logs/$1.log" 2>&1; }
H() { agy -p "$2" --model gemini-4-hydrogen-high --print-timeout 3000s > "docs/agent_logs/$1.log" 2>&1; }
T() { .venv/Scripts/python.exe -m pytest -q --tb=short 2>&1 | grep -v "^\s*$" > "docs/agent_logs/$1"; tail -1 "docs/agent_logs/$1"; }
PASSED() { echo "$1" | grep -q "^[0-9]* passed"; }
SPEC=docs/specs/FIX18_ens_spender.md

for i in $(seq 1 700); do
  if [ -s docs/agent_logs/READFIRST_update8.log ] && ! tasklist 2>/dev/null | grep -qi "agy"; then break; fi
  sleep 20
done
PREV=$(head -1 docs/agent_logs/STATUS_latest.txt); echo "previous chain finished: $PREV"
git add -A . ':!bench' ':!reference_experiments' 2>/dev/null
git commit -q -m "Clean up the team's modules; show a never-expiring allowance as such

Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>" && echo "committed: $(git log --oneline | head -1)"

cat >> docs/WORKLOG.md <<EOF

### 15 Nov: more team answers; first Gemini 3.8 Flash package (FIX18)
- Question 20 settled: expiry and deadline checks use the host clock. No chain call is added (the team:
  no security cost here and no marks to gain).
- Question 22 settled: an address resolved from an ENS name the user supplied may be the spender of a
  permit or approval, never auto-approved. Spec $SPEC.
- The team asked to use Gemini 3.8 Flash agents as well (never on low except trivial edits), and to
  have them do the whole write, test, edit, test loop. Found on the same day: agy agents CAN run
  commands in the default mode; the earlier "--mode accept-edits" runs could not, which is why every
  Hydrogen package needed orchestrator-driven fix-up rounds. From now on launch without --mode and
  tell the agent to run the tests itself. FIX18 is the first Flash (High) package and the first run in
  that style.
EOF

F FIX18 "You are work package FIX18. Read $SPEC and do exactly what it says, including running the tests yourself in a loop until the suite passes. When finished, print the report the spec asks for."
R=$(T FIX18_failures_1.txt); echo "after FIX18 (flash): $R"
if ! PASSED "$R"; then
  F FIX18_followup_1 "You are the follow-up run for FIX18. Read $SPEC. The orchestrator ran the suite after your work: the output is docs/agent_logs/FIX18_failures_1.txt. Fix every failure, running the tests yourself until the whole suite passes. Never weaken a check to pass. Print what you changed."
  R=$(T FIX18_failures_2.txt); echo "after FIX18 flash followup: $R"
fi
if ! PASSED "$R"; then
  H FIX18_followup_2 "A Gemini Flash agent implemented $SPEC but the suite still fails: the output is docs/agent_logs/FIX18_failures_2.txt. Read the spec, review what was changed (git diff is not available to you; read the files the failures point at), and fix every failure, running .venv/Scripts/python.exe -m pytest -q --tb=short yourself until the whole suite passes. Run no other command. Never weaken a check to pass. Print what you changed."
  R=$(T FIX18_failures_3.txt); echo "after FIX18 hydrogen followup: $R"
fi
CONCAT=$(cmp <(cat prompts/parts/one_head.txt prompts/parts/one_dag_rules.txt) prompts/one_model.txt && echo "ok" || echo "BROKEN")
BUILD=$(cd web && npm run build 2>&1 | tail -1)
FINAL=$(T FINAL_tests.txt)
{ echo "Test suite, final run: $FINAL"
  echo "Page build, last line: $BUILD"
  echo "one_model.txt concatenation: $CONCAT"
  echo "Before FIX18 the status was: $PREV"
  echo "--- FIX18 agent report (tail)"; tail -c 2500 docs/agent_logs/FIX18.log; } > docs/agent_logs/STATUS_latest.txt
F READFIRST_update9 "Update one local HTML file: ../READ_FIRST.html (one folder above this project); edit ONLY that file, never publish it, keep its structure, classes and plain style, full sentences. Run no commands. Sources: docs/agent_logs/STATUS_latest.txt (quote its test and build results exactly), the last section of docs/WORKLOG.md (heading '15 Nov: more team answers'), docs/specs/FIX18_ens_spender.md and docs/surfaced/FIX18.md. Changes: (1) every place that gives the test or build result uses STATUS_latest.txt; (2) question 20 (host clock or block time) is settled: host clock, no chain call; (3) question 22 (ENS name as spender) is settled: allowed when the user supplied the name, never auto-approved, shown with the name and the address; say what FIX18.md reports was built; (4) in the status section add one sentence: agents from now on run the tests themselves, and Gemini 3.8 Flash is used for smaller packages; (5) fix the question counts in the lead and the contents list and the last-updated line. Every href='#x' must still have a matching id. Report each change."
.venv/Scripts/python.exe docs/agent_logs/check_readfirst.py
head -3 docs/agent_logs/STATUS_latest.txt
