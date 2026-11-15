#!/usr/bin/env bash
# Orchestrator chain for 15 Nov (night): FIX12 (document naming), FIX11 (team experiment code),
# benchmark sync, tests, rebuilt zip, READ_FIRST update. Run from anywhere; briefs live in docs/specs/.
cd "$(dirname "$0")/../.." || exit 1
H() { agy -p "$2" --model gemini-4-hydrogen-high --mode accept-edits --print-timeout 3300s > "docs/agent_logs/$1.log" 2>&1; }
T() { .venv/Scripts/python.exe -m pytest -q --tb=short 2>&1 | grep -v "^\s*$" > "docs/agent_logs/$1"; tail -1 "docs/agent_logs/$1"; }
PASSED() { echo "$1" | grep -q "^[0-9]* passed"; }
DEPS() { uv pip install --python .venv/Scripts/python.exe -r requirements.txt 2>&1 | tail -3; }
NOSHELL="You cannot run shell commands."

cat >> docs/WORKLOG.md <<EOF

### 15 Nov (night): FIX12 and FIX11 launched (Hydrogen High), chain docs/agent_logs/run_fix11_chain.sh
- Team: attached documents are shown to the planner as a generated name ("document1.pdf attached"
  style line with the id), never the real file name, and the user must say what the document is.
  Spec docs/specs/FIX12_document_naming.md. This settles READ_FIRST question 29.
- Team: the code in reference_experiments is to be USED. Spec docs/specs/FIX11_team_experiments.md
  wires in secret_scanner.py, prompt_injection.py, placeholder_validator.py (new package
  src/access_layer/screening/) and hidden_text_filter.filter_html for web pages. The model-based
  injection classifier stays off unless a local model directory is configured. PrescidioTrial.py,
  LLMGuardTrial.py and module_contracts_v2.py: assessed and reported, not forced in.
- Note for later: the planned small (about 0.5B) personal-information model must keep the attached
  lines, generated names, <doc_N> ids, <paste> tags and placeholders intact.
- The benchmark package is synced to the new planner input (docs/specs/BENCH2_sync_manifest.md) and
  the prompt for the benchmark orchestrator is docs/specs/BENCH_ORCHESTRATOR_PROMPT.md.
EOF

# --- FIX12 ---
H FIX12 "You are work package FIX12. Read docs/specs/FIX12_document_naming.md and do exactly what it says. $NOSHELL When finished, print the report the spec asks for."
R=$(T FIX12_failures_1.txt); echo "after FIX12: $R"
if ! PASSED "$R"; then
  H FIX12_followup_1 "You are the follow-up run for FIX12. Read docs/specs/FIX12_document_naming.md, then docs/agent_logs/FIX12_failures_1.txt (pytest output) and fix every failure. Where a test and the code disagree, decide from the spec which is wrong; never weaken a security check. prompts/one_model.txt must stay byte-for-byte parts/one_head.txt + parts/one_dag_rules.txt. $NOSHELL Print what you changed for each failure."
  R=$(T FIX12_failures_2.txt); echo "after FIX12 followup: $R"
fi

# --- FIX11 ---
H FIX11 "You are work package FIX11. Read docs/specs/FIX11_team_experiments.md and do exactly what it says. If docs/agent_logs/FIX12_failures_2.txt exists and shows failures, fix those too (spec docs/specs/FIX12_document_naming.md). $NOSHELL When finished, print the report the spec asks for."
DEPS
R=$(T FIX11_failures_1.txt); echo "after FIX11: $R"
for n in 1 2; do
  if PASSED "$R"; then break; fi
  H "FIX11_followup_$n" "You are follow-up run $n for FIX11. Read docs/specs/FIX11_team_experiments.md, then docs/agent_logs/FIX11_failures_$n.txt (pytest output after the orchestrator installed requirements.txt) and fix every failure. If an import fails because a package is missing, either add it to requirements.txt (never torch or transformers) or make that optional part degrade as the spec says. Where a test and the code disagree, decide from the spec which is wrong; never weaken a security check and do not edit the team's copied files beyond what the spec allows. $NOSHELL Print what you changed for each failure."
  DEPS
  R=$(T "FIX11_failures_$((n+1)).txt"); echo "after FIX11 followup $n: $R"
done

# --- benchmark package ---
H BENCH2_sync "Read docs/specs/BENCH2_sync_manifest.md and do exactly what it says. $NOSHELL"
B=bench/planner_bench_v2
cp prompts/one_model.txt $B/prompts/v0_baseline.txt
rm -rf $B/vendor/access_layer; cp -r src/access_layer $B/vendor/access_layer
find $B -name "__pycache__" -type d -exec rm -rf {} + 2>/dev/null
V=$(cd $B && ../../.venv/Scripts/python.exe dataset/validate_cases.py 2>&1 | tee ../../docs/agent_logs/BENCH2_validate_2.txt | tail -1); echo "bench validator: $V"
if ! echo "$V" | grep -q "ALL CHECKS PASSED"; then
  H BENCH2_sync_followup "You maintain bench/planner_bench_v2 (see docs/specs/BENCH2_sync_manifest.md). The orchestrator ran dataset/validate_cases.py from inside the package; its output is docs/agent_logs/BENCH2_validate_2.txt. Fix every error by correcting the package's cases or variant prompts (never vendor/ or prompts/v0_baseline.txt, and never by making the validator skip a check). $NOSHELL Print what you changed."
  V=$(cd $B && ../../.venv/Scripts/python.exe dataset/validate_cases.py 2>&1 | tee ../../docs/agent_logs/BENCH2_validate_3.txt | tail -1); echo "bench validator after followup: $V"
fi
( cd $B && ../../.venv/Scripts/python.exe -m py_compile harness/*.py dataset/*.py && echo "bench compile ok"; find . -name "__pycache__" -type d -exec rm -rf {} + 2>/dev/null )
cp docs/specs/BENCH_ORCHESTRATOR_PROMPT.md $B/ORCHESTRATOR_PROMPT.md
( cd bench && rm -f ../../planner_bench_v2.zip && powershell -NoProfile -Command "Compress-Archive -Path 'planner_bench_v2' -DestinationPath '..\..\planner_bench_v2.zip' -Force" && ls -la ../../planner_bench_v2.zip )

# --- final checks and status file ---
CONCAT=$(cmp <(cat prompts/parts/one_head.txt prompts/parts/one_dag_rules.txt) prompts/one_model.txt && echo "ok" || echo "BROKEN")
BUILD=$(cd web && npm run build 2>&1 | tail -1)
FINAL=$(T FINAL_tests.txt)
{ echo "Test suite, final run: $FINAL"
  echo "Page build, last line: $BUILD"
  echo "one_model.txt concatenation: $CONCAT"
  echo "Benchmark validator: $V"
  echo "--- FIX12 agent report (tail)"; tail -c 1800 docs/agent_logs/FIX12.log
  echo "--- FIX11 agent report (tail)"; tail -c 3500 docs/agent_logs/FIX11.log
  echo "--- benchmark sync report (tail)"; tail -c 900 docs/agent_logs/BENCH2_sync.log; } > docs/agent_logs/STATUS_latest.txt

H READFIRST_update3 "Read docs/specs/READFIRST_update3.md and do exactly what it says. $NOSHELL"
.venv/Scripts/python.exe docs/agent_logs/check_readfirst.py
head -c 600 docs/agent_logs/STATUS_latest.txt
echo "--- READ_FIRST agent"; tail -c 700 docs/agent_logs/READFIRST_update3.log | cut -c1-220
