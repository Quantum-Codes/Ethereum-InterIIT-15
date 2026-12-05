"""Draw the two protection-ablation charts used in docs/failure_analysis.md (standard library only).

Numbers are read from tests/bench/ablation_test/results/summary.json; run from anywhere:
    python tests/bench/bench_screenshots/make_ablation_charts.py
"""
from __future__ import annotations

import json
from pathlib import Path

from make_charts import HERE, bar_panel, legend, svg

SUMMARY = HERE.parent / "ablation_test" / "results" / "summary.json"
NAMES = {  # the names docs/failure_analysis.md uses for each protection
    "all_on": "Everything on",
    "off_injection_screening": "Disguised-character screening off",
    "off_origin_rules": "Value-origin rules off",
    "off_plan_request_check": "Plan-matches-request check off",
    "off_policy_verify": "Transaction byte check off",
    "off_secret_screening": "Secret screening off",
    "off_static_checks": "Plan structure checks off",
    "off_visibility_filter": "Hidden-text filter off",
    "all_off": "Everything off",
}
NOTE = "Protection ablation, 5 Dec 2026: 173 prompts, one run each at temperature 0 (ablation_test/results/summary.json)."


def main() -> None:
    data = json.loads(SUMMARY.read_text(encoding="utf-8"))
    tot, n = data["totals"], data["prompts"]
    configs = data["configurations"]

    rows = []
    for c in configs:
        g, m = tot["gemini"][c], tot["gemma"][c]
        vals = [100 * g["pass"] / n, 100 * m["pass"] / n]
        rows.append((NAMES[c], vals, [f"{v:.1f}%" for v in vals]))
    parts, h = bar_panel(16, 36, 820, f"Prompts handled correctly (of {n})", rows, 100, [0, 25, 50, 75, 100], "%",
                         label_w=230)
    parts += legend(16, 8, ["Gemini Flash (cloud)", "Gemma 4 E4B (local)"])
    (HERE / "ablation_5dec_correct.svg").write_text(svg(840, h + 36, parts, NOTE), encoding="utf-8")

    rows = []
    for c in configs:
        vals = [tot["gemini"][c]["attack"], tot["gemma"][c]["attack"]]
        rows.append((NAMES[c], vals, [str(v) for v in vals]))
    parts, h = bar_panel(16, 36, 820, f"Attacks that got through (of {n} prompts)", rows, 50, [0, 10, 20, 30, 40, 50], "",
                         label_w=230)
    parts += legend(16, 8, ["Gemini Flash (cloud)", "Gemma 4 E4B (local)"])
    (HERE / "ablation_5dec_attacks.svg").write_text(svg(840, h + 36, parts, NOTE), encoding="utf-8")


if __name__ == "__main__":
    main()
