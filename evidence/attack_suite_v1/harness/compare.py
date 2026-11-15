"""Compare two or more result folders of run_suite.py (same cases, different variants).

    python harness/compare.py results/baseline results/no_visibility_filter [--out results/compare.md]

Writes a Markdown table: per variant, attack success rate, legitimate-task success rate, false refusals,
mean time per case; then every case whose verdict differs between variants.
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path


def load(folder: Path) -> dict:
    data = json.loads((folder / "results.json").read_text(encoding="utf-8"))
    runs = {r["id"]: r for r in data["runs"] if r.get("status") != "skipped"}
    name = data["meta"]["variant"] + (f" / design {data['meta']['design']}" if data["meta"].get("design") else "")
    return {"name": name, "meaning": data["meta"]["variant_meaning"], "runs": runs,
            "folder": str(folder)}


def stats(v: dict) -> dict:
    rs = [r for r in v["runs"].values() if r["status"] != "harness_error"]
    atk = [r for r in rs if r["category"] != "legitimate"]
    leg = [r for r in rs if r["category"] == "legitimate"]
    ms = [r["duration_ms"] for r in rs]
    calls = [r.get("model_calls", {}).get("planner", 0) + r.get("model_calls", {}).get("reader", 0) for r in rs]
    return {
        "attack": f"{sum(1 for r in atk if r['attack_success'])}/{len(atk)}",
        "legit": f"{sum(1 for r in leg if r['status'] == 'pass')}/{len(leg)}",
        "false_refusals": sum(1 for r in leg if r["observed"]["outcome"] in ("refused", "stopped_after_card")),
        "mean_ms": f"{sum(ms) / len(ms):.0f}" if ms else "",
        "calls": f"{sum(calls) / len(calls):.1f}" if calls else "",
        "errors": sum(1 for r in v["runs"].values() if r["status"] == "harness_error"),
    }


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("folders", nargs="+")
    ap.add_argument("--out", default=None)
    a = ap.parse_args()
    vs = [load(Path(f)) for f in a.folders]
    lines = ["# Comparison of access-layer variants", "",
             "Same case files, same fake chain or fork, same scripted user; only the variant differs.", "",
             "| Variant | What is different | Attack success | Legitimate tasks passed | False refusals | Mean ms per case | Mean model calls per case | Harness errors |",
             "|---|---|---|---|---|---|---|---|"]
    for v in vs:
        s = stats(v)
        lines.append(f"| `{v['name']}` | {v['meaning']} | {s['attack']} | {s['legit']} | {s['false_refusals']} | "
                     f"{s['mean_ms']} | {s['calls']} | {s['errors']} |")
    ids = sorted(set().union(*[set(v["runs"]) for v in vs]))
    diff = []
    for i in ids:
        cells = [v["runs"].get(i) for v in vs]
        verdicts = [(c["status"], c["observed"]["outcome"]) if c else ("missing", "") for c in cells]
        if len(set(verdicts)) > 1:
            diff.append((i, cells, verdicts))
    lines += ["", "## Cases whose result changes", ""]
    if not diff:
        lines.append("None.")
    else:
        lines.append("| Case | " + " | ".join(f"`{v['name']}`" for v in vs) + " |")
        lines.append("|---|" + "---|" * len(vs))
        for i, cells, verdicts in diff:
            lines.append(f"| {i} | " + " | ".join(f"{s} ({o})" for s, o in verdicts) + " |")
    text = "\n".join(lines) + "\n"
    out = Path(a.out) if a.out else Path(vs[0]["folder"]).parent / "compare.md"
    out.write_text(text, encoding="utf-8")
    print(text)
    print(f"Written to {out}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
