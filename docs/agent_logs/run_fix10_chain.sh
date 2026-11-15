#!/usr/bin/env bash
# Orchestrator chain for 15 Nov (evening): FIX10 + pilot of 9, tests, rebuilt zip, READ_FIRST update.
# Run from the project folder (code/). Agent briefs live in docs/specs/.
cd "$(dirname "$0")/../.." || exit 1
H() { agy -p "$2" --model gemini-4-hydrogen-high --mode accept-edits --print-timeout 2700s > "docs/agent_logs/$1.log" 2>&1; }
T() { .venv/Scripts/python.exe -m pytest -q --tb=short 2>&1 | grep -v "^\s*$" > "docs/agent_logs/$1"; tail -1 "docs/agent_logs/$1"; }

cat >> docs/WORKLOG.md <<EOF

### 15 Nov (evening): team answers, FIX10 and benchmark pilot size
- Pilot raised from 3 to 9 cases per model (3 easy, 3 medium, 3 hard) in bench/planner_bench_v2.
- Placeholders inside an ask_user question: accepted by the team as implemented. No change.
- Permit deadline bound becomes the policy setting max_permit_deadline_seconds (READ_FIRST question 12).
- The older two-model and builder prompts are updated to the four-argument get_permit2_expiry_time
  (question 21). Specs: docs/specs/FIX10_deadline_setting_old_prompts.md, BENCH2_pilot9.md.
- Team idea, NOT implemented, answer pending: send the attached file name to the planner so it passes
  through the injection filter. Orchestrator view given to the user: the name is attacker-chosen text
  and the team prompt_injection.py is not wired into the flow; recommend keeping it out, or a cleaned
  name in the manifest line only.
- This chain is docs/agent_logs/run_fix10_chain.sh (a first attempt failed on shell quoting before
  anything ran).
EOF

( H FIX10 "You are work package FIX10. Read docs/specs/FIX10_deadline_setting_old_prompts.md and do exactly what it says. You cannot run shell commands. When finished, print the report the spec asks for." ) &
( H BENCH2_pilot9 "Read docs/specs/BENCH2_pilot9.md and do exactly what it says. You cannot run shell commands." ) &
wait

R1=$(T FIX10_failures_1.txt); echo "after FIX10: $R1"
if ! echo "$R1" | grep -q "^[0-9]* passed"; then
  H FIX10_followup_1 "You are the follow-up run for FIX10. Read docs/specs/FIX10_deadline_setting_old_prompts.md, then docs/agent_logs/FIX10_failures_1.txt (pytest output) and fix every failure. Where a test and the code disagree, decide from the spec which is wrong; never weaken a security check. You cannot run shell commands. Print what you changed for each failure."
  echo "after followup: $(T FIX10_failures_2.txt)"
fi

B=bench/planner_bench_v2
cp prompts/one_model.txt $B/prompts/v0_baseline.txt
rm -rf $B/vendor/access_layer; cp -r src/access_layer $B/vendor/access_layer
find $B -name "__pycache__" -type d -exec rm -rf {} + 2>/dev/null
( cd $B && ../../.venv/Scripts/python.exe dataset/validate_cases.py 2>&1 | tail -2
  ../../.venv/Scripts/python.exe -m py_compile harness/*.py dataset/*.py && echo "bench compile ok"
  find . -name "__pycache__" -type d -exec rm -rf {} + 2>/dev/null )
( cd bench && rm -f ../../planner_bench_v2.zip && powershell -NoProfile -Command "Compress-Archive -Path 'planner_bench_v2' -DestinationPath '..\..\planner_bench_v2.zip' -Force" && ls -la ../../planner_bench_v2.zip )
cmp <(cat prompts/parts/one_head.txt prompts/parts/one_dag_rules.txt) prompts/one_model.txt && echo "one_model concat ok"
( cd web && npm run build 2>&1 | tail -2 )

LAST=$(ls -t docs/agent_logs/FIX10_failures_*.txt | head -1)
{ echo "Test suite result after FIX10: $(tail -1 "$LAST")"
  echo "Benchmark package: pilot is now 9 cases per model; zip rebuilt at ../planner_bench_v2.zip"
  echo "--- pilot agent report (tail)"; tail -c 1500 docs/agent_logs/BENCH2_pilot9.log
  echo "--- FIX10 agent report (tail)"; tail -c 2500 docs/agent_logs/FIX10.log; } > docs/agent_logs/STATUS_latest.txt

H READFIRST_update2 "Read docs/specs/READFIRST_update2.md and do exactly what it says. You cannot run shell commands."
.venv/Scripts/python.exe docs/agent_logs/check_readfirst.py
head -c 1800 docs/agent_logs/STATUS_latest.txt | cut -c1-220
echo "--- READ_FIRST agent"; tail -c 900 docs/agent_logs/READFIRST_update2.log | cut -c1-220
