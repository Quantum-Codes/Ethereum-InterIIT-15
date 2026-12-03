"""Build ../../attack_suite_v1.zip (project root): copy the access layer into vendor/, add the todo list,
zip with shutil.make_archive (forward-slash paths), then unpack into a fresh folder and validate there.

    .venv/Scripts/python.exe evidence/build_attack_suite_zip.py      (from code/)
"""
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
PKG = HERE / "attack_suite_v1"
CODE = HERE.parent
OUT = CODE.parent / "attack_suite_v1"   # -> attack_suite_v1.zip in the project root

ignore = shutil.ignore_patterns("__pycache__", "*.pyc")
with tempfile.TemporaryDirectory() as tmp:
    stage = Path(tmp) / "attack_suite_v1"
    shutil.copytree(PKG, stage, ignore=shutil.ignore_patterns("__pycache__", "*.pyc", "vendor"))
    for p in (stage / "results").iterdir():
        if p.name != ".keep":
            shutil.rmtree(p) if p.is_dir() else p.unlink()
    shutil.copytree(CODE / "source" / "src" / "access_layer", stage / "vendor" / "access_layer", ignore=ignore)
    # the planner reads <package>/prompts/one_model.txt (front/planner.py: parents[3] / "prompts")
    shutil.copytree(CODE / "source" / "prompts", stage / "prompts", ignore=ignore)
    todo = CODE / "docs" / "TODO_FOR_CODE.md"  # gone since the docs were centralized; copied only if present
    if todo.is_file():
        shutil.copy(todo, stage / "TODO_FOR_CODE.md")
    zip_path = shutil.make_archive(str(OUT), "zip", root_dir=tmp, base_dir="attack_suite_v1")
print("wrote", zip_path)

with tempfile.TemporaryDirectory() as tmp:
    shutil.unpack_archive(zip_path, tmp)
    pkg = Path(tmp) / "attack_suite_v1"
    for cmd in (["harness/make_files.py"], ["harness/run_suite.py", "--validate"],
                ["harness/run_suite.py", "--out", str(Path(tmp) / "check")],
                ["-c", "import sys; sys.path.insert(0, 'vendor'); from access_layer.front import planner; "
                       "t = planner._load_prompt('one_model.txt'); assert len(t) > 1000; print('planner prompt ok', len(t))"]):
        r = subprocess.run([sys.executable, *cmd], cwd=pkg, capture_output=True, text=True)
        print("$", " ".join(cmd), "->", r.returncode)
        print(r.stdout[-1500:], r.stderr[-1500:])
        if r.returncode != 0:
            raise SystemExit("package check failed")
    names = shutil.os.listdir(pkg)
print("package check passed")
