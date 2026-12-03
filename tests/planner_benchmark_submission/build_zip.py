"""Rebuild ../../../planner_benchmark_submission.zip (project root) from code/bench/.

Copies the benchmark without internal working files (scratch drafts, agent instructions, the unrun v2
add-on, the later benchmark packages), adds this folder's README.md and option_c_estimate.py, re-scores
every raw run with the shipped scorer so results/ matches score.py, rebuilds the HTML report, zips with
shutil.make_archive, and re-checks the zip from a fresh unzip.

    .venv/Scripts/python.exe evidence/planner_benchmark_submission/build_zip.py      (from code/)
"""
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
BENCH = HERE.parent / "bench"  # tests/bench
OUT = HERE.parent.parent.parent / "planner_benchmark_submission"
SKIP_DIRS = {"scratch", "planner_bench_v2", "remover_bench_v1", "__pycache__"}
SKIP_FILES = {"ORCHESTRATOR_INSTRUCTIONS.md", "cases_v2.jsonl", "prompt_complexity_v2.csv",
              "prompt_complexity_v2.json", "analyze_v2.py", "build_cases_v2.py"}


def run(pkg: Path, *cmd: str) -> None:
    r = subprocess.run([sys.executable, *cmd], cwd=pkg, capture_output=True, text=True)
    print("$", *cmd, "->", r.returncode)
    if r.returncode != 0:
        raise SystemExit(r.stdout[-2000:] + r.stderr[-2000:])


with tempfile.TemporaryDirectory() as tmp:
    pkg = Path(tmp) / "planner_split_benchmark"
    shutil.copytree(BENCH, pkg, ignore=lambda d, names: [n for n in names if n in SKIP_DIRS or n in SKIP_FILES
                                                         or n.endswith(".pyc")])
    (pkg / "scratch").mkdir()
    for pat in ("hh_audit_*.json", "draft_*.json", "inputs_*.json", "replies_*.json"):
        for f in (BENCH / "scratch").glob(pat):
            shutil.copy(f, pkg / "scratch" / f.name)
    shutil.copy(BENCH / "README.md", pkg / "TECHNICAL_README.md")
    shutil.copy(HERE / "README.md", pkg / "README.md")
    shutil.copy(HERE / "option_c_estimate.py", pkg / "scripts" / "option_c_estimate.py")
    for cmd in (["score.py", "--self-test"], ["scripts/test_scorer.py"], ["scripts/aggregate_results.py"],
                ["scripts/build_html_report.py"], ["scripts/option_c_estimate.py"]):
        run(pkg, *cmd)
    for p in list(pkg.rglob("__pycache__")):
        shutil.rmtree(p)
    zip_path = shutil.make_archive(str(OUT), "zip", root_dir=tmp, base_dir="planner_split_benchmark")
print("wrote", zip_path)

with tempfile.TemporaryDirectory() as tmp:
    shutil.unpack_archive(zip_path, tmp)
    pkg = Path(tmp) / "planner_split_benchmark"
    for cmd in (["score.py", "--self-test"], ["scripts/test_scorer.py"], ["scripts/option_c_estimate.py"]):
        run(pkg, *cmd)
print("zip check passed")
