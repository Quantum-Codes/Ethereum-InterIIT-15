#!/usr/bin/env bash
cd "$(dirname "$0")/../.." || exit 1
P=docs/agent_logs/BENCH4_progress.txt; say() { echo "$(date +%H:%M) $*" >> "$P"; }
rm -f docs/agent_logs/BENCH4_DONE; : > "$P"; say "started"
agy -p "You are work package BENCH4. Read docs/specs/BENCH4_planner_v3_package.md in full and do exactly what it says, running your own checks in a loop until they pass. Then print the report section 8 asks for." --model gemini-4-argon-medium --print-timeout 5400s > docs/agent_logs/BENCH4.log 2>&1
if [ ! -s docs/agent_logs/BENCH4.log ] || grep -q AGY_ERROR docs/agent_logs/BENCH4.log; then say "agent DID NOT RUN: $(tail -c 160 docs/agent_logs/BENCH4.log | tr '\n' ' ')"; touch docs/agent_logs/BENCH4_DONE; exit 0; fi
say "agent ran"
B=bench/planner_bench_v3
( cd $B && ../../.venv/Scripts/python.exe -I dataset/validate_cases.py --cases dataset/cases.jsonl 2>&1 | tail -2 ) >> "$P" 2>&1
( cd $B && ../../.venv/Scripts/python.exe -I harness/run_bench.py --help > /dev/null 2>&1 && echo "run_bench --help ok" || echo "run_bench --help FAILED" ) >> "$P"
cmp -s $B/prompts/v0_baseline.txt prompts/one_model.txt && say "v0 == current prompt" || say "v0 DIFFERS from current prompt"
say "outside references: $(grep -rln 'D:\\\|/d/Code\|InterIIT\|docs/specs' $B --include='*.md' --include='*.py' --include='*.json' --include='*.txt' | wc -l)"
say "source files changed: $(git status --short -- src tests prompts web/src | grep -v pycache | wc -l)"
.venv/Scripts/python.exe - <<'PY' >> "$P" 2>&1
import pathlib, shutil, subprocess, sys, tempfile, zipfile
root = pathlib.Path.cwd().parent; par = pathlib.Path.cwd() / "bench"
for p in (par / "planner_bench_v3").rglob("__pycache__"): shutil.rmtree(p)
out = shutil.make_archive(str(root / "planner_bench_v3"), "zip", root_dir=str(par), base_dir="planner_bench_v3")
z = zipfile.ZipFile(out); names = z.namelist()
print("zip:", out, "files:", len(names), "backslash names:", sum("\\" in n for n in names))
tmp = pathlib.Path(tempfile.mkdtemp(prefix="v3zip_")); z.extractall(tmp)
r = subprocess.run([sys.executable, "-I", "dataset/validate_cases.py", "--cases", "dataset/cases.jsonl"], cwd=tmp / "planner_bench_v3", capture_output=True, text=True)
print("validator on fresh extract: exit", r.returncode, "|", ((r.stdout + r.stderr).strip().splitlines() or ["(none)"])[-1][:160])
PY
touch docs/agent_logs/BENCH4_DONE
