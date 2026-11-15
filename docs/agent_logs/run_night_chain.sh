#!/usr/bin/env bash
# Orchestrator chain, 15 Nov night. Started DETACHED so it survives the end of the orchestrator's
# session. Finishes FIX18 (ENS spender), then FIX19 (panel), FIX20 (team answers), READ_FIRST update.
# Progress: docs/agent_logs/NIGHT_CHAIN_progress.txt. Done marker: docs/agent_logs/NIGHT_CHAIN_DONE.
cd "$(dirname "$0")/../.." || exit 1
P=docs/agent_logs/NIGHT_CHAIN_progress.txt
say() { echo "$(date +%H:%M) $*" >> "$P"; }
H() { agy -p "$2" --model gemini-4-hydrogen-high --print-timeout 3300s > "docs/agent_logs/$1.log" 2>&1; }
F() { agy -p "$2" --model gemini-3.8-flash-high --print-timeout 2400s > "docs/agent_logs/$1.log" 2>&1; }
T() { .venv/Scripts/python.exe -m pytest -q --tb=short 2>&1 | grep -v "^\s*$" > "docs/agent_logs/$1"; tail -1 "docs/agent_logs/$1"; }
B() { (cd web && npm run build > "../docs/agent_logs/$1" 2>&1); grep -q "built in" "docs/agent_logs/$1"; }
PASSED() { echo "$1" | grep -q "^[0-9]* passed"; }
COMMIT() { git add -A . ':!bench' ':!reference_experiments' 2>/dev/null; git commit -q -m "$1

Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>" && say "committed: $(git log --oneline | head -1)"; }
RUNRULE="Run the tests (.venv/Scripts/python.exe -m pytest -q --tb=short) and the page build (npm --prefix web run build) yourself, in a loop, until both pass. Run only those two commands. Never weaken or delete a check or a test to get a pass."

rm -f docs/agent_logs/NIGHT_CHAIN_DONE; : > "$P"; say "chain started"
# wait for any agent left over from the interrupted session
for i in $(seq 1 90); do tasklist 2>/dev/null | grep -qi "agy" || break; sleep 20; done

cat >> docs/WORKLOG.md <<EOF

### 15 Nov, night: session restart, relaunch (chain docs/agent_logs/run_night_chain.sh, detached)
- The orchestrator's session ended while the FIX18 and FIX19 chains were running; both were killed.
  State found: FIX18 (ENS spender, first Gemini 3.8 Flash package) had finished its first run leaving
  2 failing tests; FIX19 had not started. The benchmark review had finished.
- Lesson: background jobs die with the session. Long chains are now started detached and write a
  progress file and a done marker.
- Review of the teammate's benchmark of the personal-information remover (Qwen2.5 0.5B):
  docs/review/PII_REMOVER_BENCH_REVIEW.md. Main findings, spot-checked by the orchestrator against
  the raw files: the summary itself labels the small-model latency "0.019 ms (sim)", so the 100-prompt
  results are not evidence of a real model run; the documents in the document run are 367 to 1,684
  characters, not 30 to 50 pages; the inputs are raw text, not our placeholder form. The model is NOT
  wired in.
- Team answers to READ_FIRST questions 25, 26, 47, 48, 49, 50, 52, 53: spec
  docs/specs/FIX20_team_answers_15nov_night.md.
EOF

# --- FIX18: finish ---
R=$(T FIX18_failures_2.txt); say "FIX18 state at restart: $R"
if ! PASSED "$R"; then
  F FIX18_followup_2 "You are the follow-up run for work package FIX18 (spec docs/specs/FIX18_ens_spender.md; read it). The suite has failures: docs/agent_logs/FIX18_failures_2.txt. Two existing tests still assert the OLD accepted kinds for the spender argument or depend on them. Decide from the spec which side is wrong and fix it. $RUNRULE Print what you changed."
  R=$(T FIX18_failures_3.txt); say "FIX18 after flash follow-up: $R"
fi
if ! PASSED "$R"; then
  H FIX18_followup_3 "A Gemini Flash agent implemented docs/specs/FIX18_ens_spender.md but the suite still fails: docs/agent_logs/FIX18_failures_3.txt. Read the spec and the files the failures point at, and fix every failure. $RUNRULE Print what you changed."
  R=$(T FIX18_failures_4.txt); say "FIX18 after hydrogen follow-up: $R"
fi
PASSED "$R" && COMMIT "Allow a user-supplied ENS name as the spender of a permit or approval"

# --- FIX19 and FIX20 ---
for PKG in "FIX19 docs/specs/FIX19_what_left_panel.md Add a panel showing what left this computer in each run" "FIX20 docs/specs/FIX20_team_answers_15nov_night.md Fix the PDF filter quirks, filter web pages, show chained math steps"; do
  set -- $PKG; NAME=$1; SPEC=$2; shift 2; MSG="$*"
  H "$NAME" "You are work package $NAME. Read $SPEC and do exactly what it says. $RUNRULE When finished, print the report the spec asks for."
  R=$(T "${NAME}_failures_1.txt"); B "${NAME}_build_1.txt"; BOK=$?; say "$NAME: $R; build exit $BOK"
  for n in 1 2; do
    if PASSED "$R" && [ "$BOK" = 0 ]; then break; fi
    H "${NAME}_followup_$n" "You are follow-up run $n for work package $NAME (spec $SPEC; read it). The orchestrator re-ran the checks: pytest output is docs/agent_logs/${NAME}_failures_$n.txt and the page build output is docs/agent_logs/${NAME}_build_$n.txt. Fix every failure. $RUNRULE Print what you changed."
    R=$(T "${NAME}_failures_$((n+1)).txt"); B "${NAME}_build_$((n+1)).txt"; BOK=$?; say "$NAME follow-up $n: $R; build exit $BOK"
  done
  if PASSED "$R" && [ "$BOK" = 0 ]; then COMMIT "$MSG"; else say "$NAME NOT committed (checks failing)"; fi
done

# --- status and READ_FIRST ---
CONCAT=$(cmp <(cat prompts/parts/one_head.txt prompts/parts/one_dag_rules.txt) prompts/one_model.txt && echo "ok" || echo "BROKEN")
BUILD=$(cd web && npm run build 2>&1 | tail -1)
FINAL=$(T FINAL_tests.txt)
{ echo "Test suite, final run: $FINAL"
  echo "Page build, last line: $BUILD"
  echo "one_model.txt concatenation: $CONCAT"
  echo "--- chain progress"; cat "$P"
  for L in FIX18 FIX19 FIX20; do echo "--- $L agent report (tail)"; tail -c 2200 "docs/agent_logs/$L.log"; done; } > docs/agent_logs/STATUS_latest.txt
say "status written: $FINAL"
H READFIRST_update11 "Read docs/specs/READFIRST_update11.md and do exactly what it says."
.venv/Scripts/python.exe docs/agent_logs/check_readfirst.py >> "$P" 2>&1
git add -A . ':!bench' ':!reference_experiments' 2>/dev/null; git commit -q -m "Log the night chain

Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>"
say "chain finished"; touch docs/agent_logs/NIGHT_CHAIN_DONE
