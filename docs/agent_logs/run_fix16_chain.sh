#!/usr/bin/env bash
# Orchestrator chain after the second hand test: FIX16 (team answers + findings), FIX14 (team modules
# clean-up), tests and build after each, status file, READ_FIRST update.
cd "$(dirname "$0")/../.." || exit 1
H() { agy -p "$2" --model gemini-4-hydrogen-high --mode accept-edits --print-timeout 3300s > "docs/agent_logs/$1.log" 2>&1; }
T() { .venv/Scripts/python.exe -m pytest -q --tb=short 2>&1 | grep -v "^\s*$" > "docs/agent_logs/$1"; tail -1 "docs/agent_logs/$1"; }
PASSED() { echo "$1" | grep -q "^[0-9]* passed"; }
NOSHELL="You cannot run shell commands."
RULE="Where a test and the code disagree, decide from the spec which is wrong; never weaken a security check. prompts/one_model.txt must stay byte-for-byte parts/one_head.txt + parts/one_dag_rules.txt."

PKG() {  # $1 = package name, $2 = spec path
  H "$1" "You are work package $1. Read $2 and do exactly what it says. $NOSHELL When finished, print the report the spec asks for."
  uv pip install --python .venv/Scripts/python.exe -r requirements.txt 2>&1 | tail -1
  R=$(T "$1_failures_1.txt"); echo "after $1: $R"
  for n in 1 2 3; do
    if PASSED "$R"; then break; fi
    H "$1_followup_$n" "You are follow-up run $n for $1. Read $2, then docs/agent_logs/$1_failures_$n.txt (pytest output) and fix every failure. $RULE $NOSHELL Print what you changed for each failure."
    R=$(T "$1_failures_$((n+1)).txt"); echo "after $1 followup $n: $R"
  done
  for n in 1 2 3; do
    (cd web && npm run build > "../docs/agent_logs/$1_build_$n.txt" 2>&1)
    if grep -q "built in" "docs/agent_logs/$1_build_$n.txt"; then echo "$1 page build ok"; break; fi
    H "$1_build_fix_$n" "The page build (npm run build in web/: tsc --noEmit then vite build) fails after work package $1 (spec $2). The full output is docs/agent_logs/$1_build_$n.txt. Fix every error, editing only files under web/src/, without removing behaviour the spec requires. $NOSHELL Print what you changed."
  done
}

cat >> docs/WORKLOG.md <<EOF

### 15 Nov: second hand test, then FIX16 and FIX14 launched (chain docs/agent_logs/run_fix16_chain.sh)
- SECOND HAND TEST, after clearing MetaMask's activity data. "send 0.01 ETH to <pasted address>"
  COMPLETED END TO END: tagging, local planning, check, approval, MetaMask, mined in block 1, shown as
  done with the hash. This is the first verified full run with a real wallet and a real local model.
  The hidden paste marks, the paste chip and the "What will be sent" preview worked.
- "Send one hundred-thousandth of my balance for ETH to <pasted address>" planned get_bal, then
  math(<output_1> / 100000), then send: the unbounded literal works with a real model. The amount line
  read "(typed by you, read from the chain) [UNTRUSTED]", which the user found wrong and alarming for
  their own balance.
- The user left that approval card unanswered: the run ended with wallet_no_answer, although the
  wallet had not been opened. The page stayed usable afterwards.
- "Send to bob" (address book: only Alice) ended with plan_failed and a raw parser message, because the
  model wrote check_registry(bob) with the bare word.
- Results were shown as raw JSON, and the Result table's first columns wrapped letter by letter.
- All four are section G of docs/specs/FIX16_team_answers_16nov.md, with the team's answers (sections
  A to F). After it, the module clean-up docs/specs/FIX14_own_the_team_modules.md runs (released from
  hold: the team said code edits may resume after this test).
- Still open with the team: a passive "What left this computer" panel in the run view (orchestrator
  recommends it; not in FIX16).
EOF

PKG FIX16 docs/specs/FIX16_team_answers_16nov.md
git add -A . ':!bench' ':!reference_experiments' 2>/dev/null
git commit -q -m "Apply the team's answers and the findings of the second hand test

Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>" && echo "committed FIX16: $(git log --oneline | head -1)"

PKG FIX14 docs/specs/FIX14_own_the_team_modules.md

BUILD=$(cd web && npm run build 2>&1 | tail -1)
CONCAT=$(cmp <(cat prompts/parts/one_head.txt prompts/parts/one_dag_rules.txt) prompts/one_model.txt && echo "ok" || echo "BROKEN")
FINAL=$(T FINAL_tests.txt)
{ echo "Test suite, final run: $FINAL"
  echo "Page build, last line: $BUILD"
  echo "one_model.txt concatenation: $CONCAT"
  echo "--- FIX16 agent report (tail)"; tail -c 3000 docs/agent_logs/FIX16.log
  echo "--- FIX14 agent report (tail)"; tail -c 3000 docs/agent_logs/FIX14.log; } > docs/agent_logs/STATUS_latest.txt
H READFIRST_update7 "Read docs/specs/READFIRST_update7.md and do exactly what it says. $NOSHELL"
.venv/Scripts/python.exe docs/agent_logs/check_readfirst.py
head -3 docs/agent_logs/STATUS_latest.txt
