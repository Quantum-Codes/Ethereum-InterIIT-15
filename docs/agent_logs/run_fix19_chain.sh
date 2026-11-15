#!/usr/bin/env bash
# Waits for the FIX18 chain, then FIX19 ("What left this computer" panel) with a Hydrogen agent that
# runs the tests and the page build itself. The orchestrator script re-checks afterwards.
cd "$(dirname "$0")/../.." || exit 1
H() { agy -p "$2" --model gemini-4-hydrogen-high --print-timeout 3300s > "docs/agent_logs/$1.log" 2>&1; }
F() { agy -p "$2" --model gemini-3.8-flash-high --print-timeout 2400s > "docs/agent_logs/$1.log" 2>&1; }
T() { .venv/Scripts/python.exe -m pytest -q --tb=short 2>&1 | grep -v "^\s*$" > "docs/agent_logs/$1"; tail -1 "docs/agent_logs/$1"; }
PASSED() { echo "$1" | grep -q "^[0-9]* passed"; }
SPEC=docs/specs/FIX19_what_left_panel.md

for i in $(seq 1 800); do
  if [ -s docs/agent_logs/READFIRST_update9.log ] && ! tasklist 2>/dev/null | grep -qi "agy"; then break; fi
  sleep 20
done
PREV=$(head -1 docs/agent_logs/STATUS_latest.txt); echo "previous chain finished: $PREV"
git add -A . ':!bench' ':!reference_experiments' 2>/dev/null
git commit -q -m "Allow a user-supplied ENS name as the spender of a permit or approval

Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>" && echo "committed: $(git log --oneline | head -1)"

cat >> docs/WORKLOG.md <<EOF

### 15 Nov: "What left this computer" panel (FIX19) and the personal-info-remover benchmark
- Team: add a passive panel to the run view listing every outbound call of a run and exactly what
  was sent. Spec $SPEC. Hydrogen High, default agy mode, runs pytest and the page build itself.
- The teammate's benchmark of the small local model that deletes text useless for the transaction
  (Qwen2.5 0.5B) is in reference_experiments/personal_info_remover/. A Hydrogen review of how it was
  measured is written to docs/review/PII_REMOVER_BENCH_REVIEW.md (brief:
  docs/specs/REVIEW_pii_remover_bench.md). The model is local. Proposed wiring, not built: after the
  tagger and before the planner for requests, with a code check that the model only deleted text and
  kept every placeholder, paste mark and attached-document line; for documents only when the cloud
  reader is selected.
EOF

H FIX19 "You are work package FIX19. Read $SPEC and do exactly what it says, including running the tests and the page build yourself in a loop until both pass. When finished, print the report the spec asks for."
R=$(T FIX19_failures_1.txt); echo "after FIX19: $R"
(cd web && npm run build > ../docs/agent_logs/FIX19_build_1.txt 2>&1)
if ! PASSED "$R" || ! grep -q "built in" docs/agent_logs/FIX19_build_1.txt; then
  H FIX19_followup_1 "You are the follow-up run for FIX19. Read $SPEC. The orchestrator re-ran the checks after your work: pytest output is docs/agent_logs/FIX19_failures_1.txt and the page build output is docs/agent_logs/FIX19_build_1.txt. Fix every failure, running both commands yourself until both pass. Never weaken a check to pass. Print what you changed."
  R=$(T FIX19_failures_2.txt); echo "after FIX19 followup: $R"
fi
CONCAT=$(cmp <(cat prompts/parts/one_head.txt prompts/parts/one_dag_rules.txt) prompts/one_model.txt && echo "ok" || echo "BROKEN")
BUILD=$(cd web && npm run build 2>&1 | tail -1)
FINAL=$(T FINAL_tests.txt)
{ echo "Test suite, final run: $FINAL"
  echo "Page build, last line: $BUILD"
  echo "one_model.txt concatenation: $CONCAT"
  echo "Before FIX19 the status was: $PREV"
  echo "--- FIX19 agent report (tail)"; tail -c 2500 docs/agent_logs/FIX19.log; } > docs/agent_logs/STATUS_latest.txt
F READFIRST_update10 "Update one local HTML file: ../READ_FIRST.html (one folder above this project); edit ONLY that file, never publish it, keep its structure, classes and plain style, full sentences. Run no commands. Sources: docs/agent_logs/STATUS_latest.txt (quote its test and build results exactly), the last section of docs/WORKLOG.md (heading '15 Nov: What left this computer panel'), docs/specs/FIX19_what_left_panel.md, docs/surfaced/FIX19.md, and docs/review/PII_REMOVER_BENCH_REVIEW.md if it exists. Changes: (1) every place that gives the test or build result uses STATUS_latest.txt; (2) the open question about a 'what left this computer' panel is settled: built; describe in three sentences what the panel shows and that it never reveals more than was actually sent; add to the section 0 test list 'after a run, open What left this computer: with the local model it should say nothing left'; (3) add a card in section 0 titled 'The small model that removes text useless for the transaction (Qwen2.5 0.5B)': if the review file exists, give its verdict in plain words (which of the teammate's claims are supported and which are not, and the one extra experiment it recommends), each claim attributed to the review; then the proposed wiring from the work log, marked as NOT built and waiting for the team's go-ahead; if the review file does not exist, say the review is still running; (4) fix the question counts in the lead and the contents list and the last-updated line. Every href='#x' must still have a matching id. Report each change."
.venv/Scripts/python.exe docs/agent_logs/check_readfirst.py
head -3 docs/agent_logs/STATUS_latest.txt
