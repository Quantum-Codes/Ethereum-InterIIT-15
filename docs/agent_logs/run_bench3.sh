#!/usr/bin/env bash
# Detached: build the remover benchmark package (bench/remover_bench_v1) with a Hydrogen agent, then
# validate and zip it with Python (portable paths). Done marker: docs/agent_logs/BENCH3_DONE.
cd "$(dirname "$0")/../.." || exit 1
rm -f docs/agent_logs/BENCH3_DONE
agy -p "You are work package BENCH3. Read docs/specs/BENCH3_remover_package.md and do exactly what it says, including running your own validator and selftest until they pass. When finished, print the report the spec asks for." --model gemini-4-hydrogen-high --print-timeout 3300s > docs/agent_logs/BENCH3.log 2>&1
B=bench/remover_bench_v1
{
  echo "== validator"; (cd $B && ../../.venv/Scripts/python.exe -I harness/validate_cases.py 2>&1 | tail -8)
  echo "== selftest";  (cd $B && ../../.venv/Scripts/python.exe -I harness/selftest.py 2>&1 | tail -12)
  echo "== compile";   (cd $B && ../../.venv/Scripts/python.exe -I -m py_compile harness/*.py && echo ok)
  echo "== outside references"; grep -rn "D:\\\\\|/d/Code\|InterIIT\|reference_experiments\|docs/specs" $B --include="*.md" --include="*.py" --include="*.json" --include="*.jsonl" --include="*.txt" | head -8
} > docs/agent_logs/BENCH3_checks.txt 2>&1
.venv/Scripts/python.exe - <<'EOF' >> docs/agent_logs/BENCH3_checks.txt 2>&1
import pathlib, shutil, zipfile
root = pathlib.Path.cwd().parent
pkg_parent = pathlib.Path.cwd() / "bench"
for p in (pkg_parent / "remover_bench_v1").rglob("__pycache__"):
    shutil.rmtree(p)
out = shutil.make_archive(str(root / "remover_bench_v1"), "zip", root_dir=str(pkg_parent), base_dir="remover_bench_v1")
names = zipfile.ZipFile(out).namelist()
print("== zip", out, "files:", len(names), "backslash names:", sum("\\" in n for n in names))
EOF
touch docs/agent_logs/BENCH3_DONE
