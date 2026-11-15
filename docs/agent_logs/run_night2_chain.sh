#!/usr/bin/env bash
# Orchestrator chain, 15 Nov night, second attempt (credits are back). Detached.
# FIX20 (team answers) and the rest of BENCH3 (remover benchmark package) in parallel, then READ_FIRST.
# Progress: docs/agent_logs/NIGHT2_progress.txt. Done marker: docs/agent_logs/NIGHT2_DONE.
cd "$(dirname "$0")/../.." || exit 1
P=docs/agent_logs/NIGHT2_progress.txt
say() { echo "$(date +%H:%M) $*" >> "$P"; }
H() { agy -p "$2" --model gemini-4-hydrogen-high --print-timeout 3300s > "docs/agent_logs/$1.log" 2>&1; }
RAN() { [ -s "docs/agent_logs/$1.log" ] && ! grep -q "AGY_ERROR" "docs/agent_logs/$1.log"; }   # the agent really ran
T() { .venv/Scripts/python.exe -m pytest -q --tb=short 2>&1 | grep -v "^\s*$" > "docs/agent_logs/$1"; tail -1 "docs/agent_logs/$1"; }
B() { (cd web && npm run build > "../docs/agent_logs/$1" 2>&1); grep -q "built in" "docs/agent_logs/$1"; }
PASSED() { echo "$1" | grep -q "^[0-9]* passed"; }
RUNRULE="Run the tests (.venv/Scripts/python.exe -m pytest -q --tb=short) and the page build (npm --prefix web run build) yourself, in a loop, until both pass. Run only those two commands. Never weaken or delete a check or a test to get a pass."

rm -f docs/agent_logs/NIGHT2_DONE; : > "$P"; say "chain started"
if tasklist 2>/dev/null | grep -qi "agy"; then say "another agent is running; waiting"; for i in $(seq 1 90); do tasklist 2>/dev/null | grep -qi "agy" || break; sleep 20; done; fi

# --- BENCH3 remainder, in parallel (touches only bench/remover_bench_v1) ---
(
  H BENCH3b "You are finishing work package BENCH3. Read docs/specs/BENCH3_remover_package.md in full. A previous agent was cut off partway: read everything already under bench/remover_bench_v1/ first and keep what is correct. Still missing at least: README.md, ORCHESTRATOR_PROMPT.md, MODELS.md, dataset/GENERATOR_INSTRUCTIONS.md, harness/selftest.py, results/.gitkeep; check every other item of the spec as well (the six systems S0 to S5, the proof-of-real-run checks in verify_run.py, the per-length-band report, the decision rule) and complete or correct whatever falls short. Then do the spec's 'Check your own work' section, running the validator (it takes the dataset path as an argument) and selftest until they pass. When finished, print the report the spec asks for."
  if RAN BENCH3b; then echo "ran" > docs/agent_logs/BENCH3b_state.txt; else echo "FAILED TO RUN" > docs/agent_logs/BENCH3b_state.txt; fi
) &

# --- FIX20 ---
H FIX20 "You are work package FIX20. Read docs/specs/FIX20_team_answers_15nov_night.md and do exactly what it says. $RUNRULE When finished, print the report the spec asks for."
if RAN FIX20; then
  R=$(T FIX20_failures_1.txt); B FIX20_build_1.txt; BOK=$?; say "FIX20: $R; build exit $BOK"
  for n in 1 2; do
    if PASSED "$R" && [ "$BOK" = 0 ]; then break; fi
    H "FIX20_followup_$n" "You are follow-up run $n for work package FIX20 (spec docs/specs/FIX20_team_answers_15nov_night.md; read it). The orchestrator re-ran the checks: pytest output is docs/agent_logs/FIX20_failures_$n.txt and the page build output is docs/agent_logs/FIX20_build_$n.txt. Fix every failure. $RUNRULE Print what you changed."
    R=$(T "FIX20_failures_$((n+1)).txt"); B "FIX20_build_$((n+1)).txt"; BOK=$?; say "FIX20 follow-up $n: $R; build exit $BOK"
  done
  if PASSED "$R" && [ "$BOK" = 0 ] && [ -n "$(git status --short -- src web/src tests | head -1)" ]; then
    git add -A . ':!bench' ':!reference_experiments' 2>/dev/null
    git commit -q -m "Fix the PDF filter quirks, filter web pages, show chained math steps (FIX20, this time with code)

Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>" && say "committed: $(git log --oneline | head -1)"
  else say "FIX20 NOT committed (checks failing or no code change)"; fi
else say "FIX20 DID NOT RUN: $(tail -c 160 docs/agent_logs/FIX20.log | tr '\n' ' ')"; fi

wait
say "BENCH3b: $(cat docs/agent_logs/BENCH3b_state.txt 2>/dev/null)"
BR=bench/remover_bench_v1
{
  echo "== validator"; (cd $BR && ../../.venv/Scripts/python.exe -I harness/validate_cases.py dataset/seed_cases.jsonl 2>&1 | tail -3)
  echo "== selftest";  (cd $BR && ../../.venv/Scripts/python.exe -I harness/selftest.py 2>&1 | tail -10)
  echo "== compile";   (cd $BR && ../../.venv/Scripts/python.exe -I -m py_compile harness/*.py && echo ok)
  echo "== required files"; for f in README.md ORCHESTRATOR_PROMPT.md MODELS.md dataset/GENERATOR_INSTRUCTIONS.md harness/selftest.py; do [ -s "$BR/$f" ] && echo "present $f" || echo "MISSING $f"; done
  echo "== outside references"; grep -rn "D:\\\\\|/d/Code\|InterIIT\|reference_experiments\|docs/specs\|docs/review" $BR --include="*.md" --include="*.py" --include="*.json" --include="*.jsonl" --include="*.txt" | head -8
} > docs/agent_logs/BENCH3_checks.txt 2>&1
.venv/Scripts/python.exe - <<'EOF' >> docs/agent_logs/BENCH3_checks.txt 2>&1
import pathlib, shutil, subprocess, sys, tempfile, zipfile
root = pathlib.Path.cwd().parent; pkg_parent = pathlib.Path.cwd() / "bench"
for p in (pkg_parent / "remover_bench_v1").rglob("__pycache__"): shutil.rmtree(p)
out = shutil.make_archive(str(root / "remover_bench_v1"), "zip", root_dir=str(pkg_parent), base_dir="remover_bench_v1")
z = zipfile.ZipFile(out); names = z.namelist()
print("== zip", out, "files:", len(names), "backslash names:", sum("\\" in n for n in names))
tmp = pathlib.Path(tempfile.mkdtemp(prefix="removerzip_")); z.extractall(tmp); ext = tmp / "remover_bench_v1"
for cmd in (["harness/validate_cases.py", "dataset/seed_cases.jsonl"], ["harness/selftest.py"]):
    r = subprocess.run([sys.executable, "-I", *cmd], cwd=ext, capture_output=True, text=True)
    last = ((r.stdout + r.stderr).strip().splitlines() or ["(no output)"])[-1]
    print("== fresh extract:", " ".join(cmd), "-> exit", r.returncode, "|", last[:160])
EOF
say "bench package checked and zipped"

CONCAT=$(cmp <(cat prompts/parts/one_head.txt prompts/parts/one_dag_rules.txt) prompts/one_model.txt && echo "ok" || echo "BROKEN")
BUILD=$(cd web && npm run build 2>&1 | tail -1); FINAL=$(T FINAL_tests.txt)
{ echo "Test suite, final run: $FINAL"; echo "Page build, last line: $BUILD"; echo "one_model.txt concatenation: $CONCAT"
  echo "--- chain progress"; cat "$P"
  echo "--- remover benchmark package checks"; cat docs/agent_logs/BENCH3_checks.txt
  echo "--- FIX20 agent report (tail)"; tail -c 3000 docs/agent_logs/FIX20.log
  echo "--- BENCH3b agent report (tail)"; tail -c 1500 docs/agent_logs/BENCH3b.log; } > docs/agent_logs/STATUS_latest.txt
say "status written: $FINAL"
H READFIRST_update11 "Read docs/specs/READFIRST_update11.md and do exactly what it says. Additional instructions: (a) the page has a card with id 'state2040' at the top of section 0 written by the orchestrator at 20:40; REPLACE its content with the current state taken from docs/agent_logs/STATUS_latest.txt and the end of docs/WORKLOG.md: what is now done, what is still not done, and keep its paragraph about the benchmark review; rename it to say the current time from STATUS_latest.txt's chain progress. (b) If STATUS_latest.txt says FIX20 did not run or was not committed, say so plainly and do NOT mark its questions settled. (c) Add a card for the remover benchmark package: remover_bench_v1.zip in the project root, what it measures in five plain sentences (from docs/specs/BENCH3_remover_package.md), which of its own checks passed according to STATUS_latest.txt, that nothing in it has been run against a real model, and that the prompt to give the benchmark agent is the file ORCHESTRATOR_PROMPT.md inside the zip."
RAN READFIRST_update11 && say "READ_FIRST updated" || say "READ_FIRST update DID NOT RUN"
.venv/Scripts/python.exe docs/agent_logs/check_readfirst.py >> "$P" 2>&1
git add -A . ':!bench' ':!reference_experiments' 2>/dev/null; git commit -q -m "Log the second night chain

Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>"
say "chain finished"; touch docs/agent_logs/NIGHT2_DONE
