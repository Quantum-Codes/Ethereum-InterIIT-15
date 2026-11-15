#!/usr/bin/env bash
# Orchestrator chain for 15 Nov (late): commit FIX11/FIX12, then FIX13 (reader switch), tests, READ_FIRST.
cd "$(dirname "$0")/../.." || exit 1
H() { agy -p "$2" --model gemini-4-hydrogen-high --mode accept-edits --print-timeout 3000s > "docs/agent_logs/$1.log" 2>&1; }
T() { .venv/Scripts/python.exe -m pytest -q --tb=short 2>&1 | grep -v "^\s*$" > "docs/agent_logs/$1"; tail -1 "docs/agent_logs/$1"; }
PASSED() { echo "$1" | grep -q "^[0-9]* passed"; }
NOSHELL="You cannot run shell commands."

cat >> docs/WORKLOG.md <<EOF

### 15 Nov (late): FIX11 and FIX12 verified; FIX13 launched
- Verified by the orchestrator: 723 passed, page builds, one-model prompt concatenation intact.
  FIX12 needed one follow-up and FIX11 three (the first FIX11 test run failed 88 tests, mostly a missing
  TokenList.all and the missing BIP-39 wordlist).
- The team supplied bip39_english.txt (2048 words). It lives in src/access_layer/screening/ and in
  reference_experiments. A fallback an agent had added to the copied secret_scanner.py was removed; the
  copy differs from the team's original only by its header comment.
- Injection screening as wired: the English-vocabulary and language checks run on documents and web
  pages only; every other stage runs on typed text and pastes too. The team module was left verbatim,
  and it can refuse short real documents as not English (details in docs/surfaced/FIX11.md).
- Benchmark zip: the first two zips were built with PowerShell Compress-Archive, which writes
  backslash separators and does not unpack correctly on Linux or macOS. Rebuilt with Python
  (shutil.make_archive), extracted to a fresh folder and validated there (0 errors, 18 seed cases).
  ALWAYS build zips with Python from now on. The user's run had started on Windows from the earlier
  zip; its files outside vendor/ are byte-identical, so no restart was needed.
- Team: placeholders stay banned in descriptions (reading A). The model that reads documents and web
  pages becomes a per-request switch on the page, local by default, cloud at the user's own risk.
  Spec docs/specs/FIX13_reader_toggle.md.
EOF
git add -A . ':!bench' ':!reference_experiments' 2>/dev/null
git commit -q -m "Name attached documents for the planner and wire in the team's screening code

Attached documents appear as a generated name with their id, and the
user must say what a document is. The team's secret scanner, injection
screening, placeholder validator and HTML hidden-text filter are part of
the flow.

Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>" && git log --oneline | head -1

H FIX13 "You are work package FIX13. Read docs/specs/FIX13_reader_toggle.md and do exactly what it says. $NOSHELL When finished, print the report the spec asks for."
R=$(T FIX13_failures_1.txt); echo "after FIX13: $R"
for n in 1 2; do
  if PASSED "$R"; then break; fi
  H "FIX13_followup_$n" "You are follow-up run $n for FIX13. Read docs/specs/FIX13_reader_toggle.md, then docs/agent_logs/FIX13_failures_$n.txt (pytest output) and fix every failure. Where a test and the code disagree, decide from the spec which is wrong; never weaken a security check. $NOSHELL Print what you changed for each failure."
  R=$(T "FIX13_failures_$((n+1)).txt"); echo "after FIX13 followup $n: $R"
done
BUILD=$(cd web && npm run build 2>&1 | tail -4)
if ! echo "$BUILD" | grep -q "built in"; then
  echo "$BUILD" > docs/agent_logs/FIX13_build_1.txt
  (cd web && npm run build > ../docs/agent_logs/FIX13_build_1.txt 2>&1)
  H FIX13_build_fix "The page build (npm run build in web/, which runs tsc --noEmit and vite build) fails after work package FIX13 (spec docs/specs/FIX13_reader_toggle.md). The full output is docs/agent_logs/FIX13_build_1.txt. Fix every error, editing only files under web/src/. $NOSHELL Print what you changed."
  BUILD=$(cd web && npm run build 2>&1 | tail -4)
fi
CONCAT=$(cmp <(cat prompts/parts/one_head.txt prompts/parts/one_dag_rules.txt) prompts/one_model.txt && echo "ok" || echo "BROKEN")
FINAL=$(T FINAL_tests.txt)
{ echo "Test suite, final run: $FINAL"
  echo "Page build, last line: $(echo "$BUILD" | tail -1)"
  echo "one_model.txt concatenation: $CONCAT"
  echo "Benchmark zip: rebuilt with portable paths, 18 seed cases, validator 0 errors on a fresh extract"
  echo "--- FIX13 agent report (tail)"; tail -c 2500 docs/agent_logs/FIX13.log; } > docs/agent_logs/STATUS_latest.txt
H READFIRST_update4 "Read docs/specs/READFIRST_update4.md and do exactly what it says. $NOSHELL"
.venv/Scripts/python.exe docs/agent_logs/check_readfirst.py
head -4 docs/agent_logs/STATUS_latest.txt
echo "--- READ_FIRST agent"; tail -c 600 docs/agent_logs/READFIRST_update4.log | cut -c1-220
