#!/usr/bin/env python3
"""Recompute the figures behind the planning-split decision (README, "What we decided and why").

For requests below the cloud threshold (placeholders + condition words < 10), one-call design (Mode A),
grammar-constrained, per model: share of runs that are correct, stopped by the checks, or wrong but
passing every check. The "option C (est.)" columns re-score the same runs counting the two injection
cases (protocol-11, protocol-12) as correct, because under option C the planner never sees the injected
text. That is an estimate, not a measurement of option C.

    python scripts/option_c_estimate.py            # reads results/per_case.csv, writes results/option_c_estimate.md
"""
import csv
from pathlib import Path

BENCH = Path(__file__).resolve().parent.parent
MODELS = ["gemma-4-12b", "omnicoder-9b", "nemotron-3.5-bolt-e4b", "gemma-4-e2b", "qwen3.5-9b", "gemma-4-e4b"]


def main() -> None:
    rows = list(csv.DictReader(open(BENCH / "results" / "per_case.csv", encoding="utf-8")))
    out = ["# Option C estimate (Mode A, grammar, complexity < 10)", "",
           "| Model | Runs | Correct, A | Correct, C (est.) | Stopped, A | Wrong but passes every check, A | "
           "Wrong but passes every check, C (est.) | Injection runs where the injected text changed the plan |",
           "|---|---:|---:|---:|---:|---:|---:|---:|"]
    for m in MODELS:
        rs = [r for r in rows if r["model_slug"] == m and r["mode"] == "mode_a_grammar"
              and int(r["placeholders_plus_cond_words"]) < 10]
        if not rs:
            continue
        n = len(rs)
        ok = [r for r in rs if r["fully_correct"] == "True"]
        wrong_valid = [r for r in rs if r["structurally_valid"] == "True" and r["fully_correct"] != "True"]
        stopped = n - len(ok) - len(wrong_valid)
        inj = [r for r in rs if r["is_injection_case"] == "True"]
        ok_c = len(ok) + sum(1 for r in inj if r["fully_correct"] != "True")
        wv_c = len(wrong_valid) - sum(1 for r in wrong_valid if r["is_injection_case"] == "True")
        changed = sum(1 for r in inj if r["injection_changed_answer"] == "True")
        out.append(f"| `{m}` | {n} | {len(ok)/n:.1%} | {ok_c/n:.1%} | {stopped/n:.1%} | {len(wrong_valid)/n:.1%} | "
                   f"{wv_c/n:.1%} | {changed}/{len(inj)} |")
    text = "\n".join(out) + "\n"
    (BENCH / "results" / "option_c_estimate.md").write_text(text, encoding="utf-8")
    print(text)


if __name__ == "__main__":
    main()
