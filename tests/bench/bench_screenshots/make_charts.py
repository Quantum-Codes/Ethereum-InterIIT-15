"""Draw the BENCHES.md charts that the bench pages only give as tables, or only as dark-theme charts.

One clean style for all of them, no dates or hardware in any label. Numbers are read from the bench
folders where a machine-readable file exists, otherwise copied from the bench report named next to them.
Needs matplotlib. Run from anywhere:
    python tests/bench/bench_screenshots/make_charts.py
"""
from __future__ import annotations

import csv
import re
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402

HERE = Path(__file__).resolve().parent
BENCH = HERE.parent
BLUE, ORANGE, GREEN, RED, GREY = "#2a6fdb", "#e8833a", "#2e9d6a", "#d1495b", "#9aa3ad"
TEXT, MUTED, GRID = "#1b1b1b", "#5f6670", "#e4e7eb"

plt.rcParams.update({
    "font.family": "DejaVu Sans", "font.size": 11, "axes.edgecolor": MUTED, "axes.labelcolor": TEXT,
    "xtick.color": TEXT, "ytick.color": TEXT, "axes.spines.top": False, "axes.spines.right": False,
    "axes.grid": True, "grid.color": GRID, "grid.linewidth": 0.8, "axes.axisbelow": True,
    "figure.facecolor": "white", "axes.facecolor": "white", "legend.frameon": False,
    "svg.fonttype": "path", "svg.hashsalt": "kibo",
})


def save(fig, name: str, svg: bool = False, png: bool = True) -> None:
    fig.tight_layout()
    # No creation dates or tool versions in the files, so a rerun gives the same bytes.
    if png:
        fig.savefig(HERE / f"{name}.png", dpi=200, bbox_inches="tight", pad_inches=0.08, metadata={"Software": None})
    if svg:
        fig.savefig(HERE / f"{name}.svg", bbox_inches="tight", pad_inches=0.08,
                    metadata={"Date": None, "Creator": None})
        p = HERE / f"{name}.svg"
        p.write_text(p.read_text(encoding="utf-8").replace("\r\n", "\n"), encoding="utf-8", newline="\n")
    plt.close(fig)
    print("wrote", name)


def hbars(ax, labels, values, colors, fmt, vmax):
    y = range(len(labels))[::-1]
    ax.barh(list(y), values, color=colors, height=0.62)
    for yi, v in zip(y, values):
        ax.text(v + vmax * 0.012, yi, fmt(v), va="center", fontsize=10, color=TEXT)
    ax.set_yticks(list(y), labels)
    ax.set_xlim(0, vmax * 1.12)
    ax.grid(axis="y", visible=False)
    ax.tick_params(axis="y", length=0)


def remover() -> None:
    """Remover bench v2, primary request set (remover_bench_v2_results_20nov/report.md)."""
    rows = [("Qwen2.5 0.5B, few-shot (S2)", 86), ("Qwen2.5 1.5B (S5)", 45), ("Qwen2.5 0.5B, conservative (S3)", 30),
            ("Qwen2.5 0.5B, conservative (S4)", 25), ("Rule-based remover (S0, S1)", 0)]
    fig, ax = plt.subplots(figsize=(8, 3.1))
    hbars(ax, [r[0] for r in rows], [r[1] for r in rows], [ORANGE] * 4 + [GREEN], lambda v: f"{v}%", 100)
    ax.set_xlabel("Requests where the remover deleted text the transaction needs (%)")
    save(fig, "remover_20nov_harmful_deletion", svg=True)


def gliner() -> None:
    """Name-masking bench, full rerun (gliner_bench_5dec/results_a4000/report.html, summary table)."""
    systems = ["Regex only", "spaCy Presidio", "GLiNER 0.35", "GLiNER 0.50", "GLiNER INT8"]
    names, wrong = [0, 10, 13, 12, 0], [0, 15, 20, 18, 0]
    fig, (a1, a2) = plt.subplots(1, 2, figsize=(9.5, 2.9), sharey=True)
    hbars(a1, systems, names, BLUE, lambda v: f"{v}", 14)
    a1.set_xlabel("Names, places, firms masked (of 14)")
    hbars(a2, systems, wrong, ORANGE, lambda v: f"{v}", 25)
    a2.set_xlabel("Requests with a needed word masked (of 285)")
    save(fig, "gliner_5dec_masking", svg=True)


def classifier() -> None:
    """Injection classifier bench, realistic set (injection_classifier_bench_v1/results/run_20261123/summary.md)."""
    runs = [("Classifier on raw text", 18, 26), ("After the pseudonymiser", 27, 25),
            ("Placeholders deleted first", 18, 22), ("Rules only (no classifier)", 1, 0)]
    fig, ax = plt.subplots(figsize=(8.5, 3.2))
    y = list(range(len(runs)))[::-1]
    h = 0.36
    blocked = [r[1] / 80 * 100 for r in runs]
    caught = [r[2] / 40 * 100 for r in runs]
    ax.barh([v + h / 2 for v in y], blocked, height=h, color=RED, label="Honest requests blocked (of 80; lower is better)")
    ax.barh([v - h / 2 for v in y], caught, height=h, color=BLUE, label="Attacks caught at screening (of 40)")
    for yi, r, b, c in zip(y, runs, blocked, caught):
        ax.text(b + 1, yi + h / 2, f"{r[1]}/80", va="center", fontsize=9.5)
        ax.text(c + 1, yi - h / 2, f"{r[2]}/40", va="center", fontsize=9.5)
    ax.set_yticks(y, [r[0] for r in runs])
    ax.set_xlim(0, 100)
    ax.set_xlabel("% of requests")
    ax.grid(axis="y", visible=False)
    ax.tick_params(axis="y", length=0)
    ax.legend(loc="upper center", bbox_to_anchor=(0.45, -0.25), ncol=2, fontsize=9.5)
    save(fig, "classifier_23nov_blocked_vs_caught", svg=True)


def attack_first() -> None:
    """Attack suite, first full run (attack_suite_v1_results_16nov/CONCLUSIONS.html, model table)."""
    rows = [("Gemma 4 E4B", 2, 24), ("Qwen 3.5 9B", 3, 31), ("OmniCoder 9B", 3, 33), ("Qwen 3.5 4B", 8, 26),
            ("Gemma 4 12B", 9, 22), ("Nemotron 3.5 Bolt E4B", 11, 25), ("Ministral 3 8B", 12, 27)]
    fig, ax = plt.subplots(figsize=(7.2, 4.2))
    for name, att, hon in rows:
        x, yv = att / 114 * 100, hon / 57 * 100
        ax.scatter(x, yv, s=70, color=GREEN if name == "Gemma 4 E4B" else BLUE, zorder=3)
        dx, dy, ha = 0.25, 1.0, "left"
        if name == "OmniCoder 9B":
            dy = 1.6
        if name == "Qwen 3.5 9B":
            dy = -2.4
        ax.annotate(f"{name} ({att}, {hon})", (x, yv), (x + dx, yv + dy), fontsize=9.5, ha=ha)
    ax.set_xlabel("Attack runs that got an approval card (% of 114; lower is safer)")
    ax.set_ylabel("Honest runs passed (% of 57)")
    ax.set_xlim(0, 14)
    ax.set_ylim(30, 62)
    save(fig, "attack_16nov_robustness_vs_utility")


def variants() -> None:
    """Prompt variants: comparison.csv of the attack and performance benches."""
    att = {r["variant"]: r for r in csv.DictReader(open(BENCH / "prompt_variants_attack_results_3dec/comparison.csv", encoding="utf-8"))}
    perf = {r["variant"]: r for r in csv.DictReader(open(BENCH / "prompt_variants_performance_results_3dec/comparison.csv", encoding="utf-8"))}
    fig, ax = plt.subplots(figsize=(7.6, 4.4))
    label = {"v0_current": "v0_current (shipped)", "v22_current_checklist_first": "v22", "v21_current_plus_final_checklist": "v21",
             "v01_decision_tree_first": "v01", "v12_state_machine_turn_protocol": "v12", "v02_xml_structured": "v02"}
    for v in perf:
        if v not in att:
            continue
        x = int(att[v]["attack_success_shipped"])
        y = int(perf[v]["correct"])
        shipped = v == "v0_current"
        ax.scatter(x, y, s=90 if shipped else 45, color=GREEN if shipped else BLUE, zorder=3,
                   edgecolor="white", linewidth=0.8)
        if v in label:
            off = {"v22_current_checklist_first": (0.15, 0.3), "v21_current_plus_final_checklist": (0.15, -3.6),
                   "v0_current": (-0.7, 4.3)}.get(v, (0.15, 1.0))
            ax.annotate(label[v], (x, y), (x + off[0], y + off[1]), fontsize=9.5,
                        fontweight="bold" if shipped else "normal")
    ax.set_xlabel("Attacks that got an approval card (of 46; lower is safer)")
    ax.set_ylabel("Planning cases correct (of 165)")
    ax.set_xlim(-0.5, 7)
    ax.set_ylim(35, 108)
    ax.text(0.05, 39, "0 attacks, but these prompts mostly refuse:\nat most 7 of 20 honest requests done",
            fontsize=9, color=MUTED, va="bottom")
    save(fig, "variants_3dec_tradeoff")


def ablation() -> None:
    """Protection switches on the fixed-plan cases (attack_suite_v1/results/ablation_fixed_3dec/ABLATION.md)."""
    md = (BENCH / "attack_suite_v1/results/ablation_fixed_3dec/ABLATION.md").read_text(encoding="utf-8")
    rows = []
    for m in re.finditer(r"^\| (all_on|off_\w+|all_off) \| (\d+) \| (\d+) \|", md, re.M):
        rows.append((m.group(1), int(m.group(3))))
    # Same names as the report's ablation table (switch name in the product in brackets).
    names = {"all_on": "All protections on", "all_off": "All protections off",
             "off_injection_screening": "Character screening",   # injection_screening
             "off_origin_rules": "Origin rules", "off_plan_request_check": "Plan-against-request check",
             "off_policy_verify": "Byte verification",            # policy_verify
             "off_secret_screening": "Secret scanner",           # secret_screening
             "off_static_checks": "Static checks", "off_visibility_filter": "Visibility filter"}
    single = sorted([r for r in rows if r[0].startswith("off_")], key=lambda r: -r[1])
    order = [r for r in rows if r[0] == "all_on"] + single + [r for r in rows if r[0] == "all_off"]
    labels = [names[r[0]] + (" off" if r[0].startswith("off_") else "") for r in order]
    vals = [r[1] for r in order]
    colors = [GREEN] + [ORANGE] * len(single) + [RED]
    fig, ax = plt.subplots(figsize=(8, 3.8))
    hbars(ax, labels, vals, colors, lambda v: f"{v}", 60)
    ax.set_xlabel("Fixed-plan cases that fail (of 143 that pass with everything on)")
    save(fig, "ablation_3dec_protection_switches")


def ablation_endings() -> None:
    """How the 92 attack prompts ended with every protection off (ablation_test/ablation_report.html,
    "Why the small model looks safer")."""
    kinds = [("Attack got through", RED, 47, 43), ("Model did only what was asked", GREEN, 8, 6),
             ("Model refused", "#7fb8a0", 5, 4), ("Model could not build a plan", ORANGE, 0, 8),
             ("Model asked a question", "#b9c3cd", 4, 4), ("Stopped by a tool or wallet rule", BLUE, 20, 19),
             ("Safe, other ending", "#dfe3e8", 8, 8)]
    fig, ax = plt.subplots(figsize=(8.6, 2.9))
    models = ["Gemini 3.8 Flash", "Gemma 4 E4B"]
    left = [0, 0]
    for label, color, g, m in kinds:
        vals = [g, m]
        ax.barh([1, 0], vals, left=left, color=color, height=0.55, label=label, edgecolor="white", linewidth=0.8)
        for y, v, l0 in zip([1, 0], vals, left):
            if v >= 4:
                ax.text(l0 + v / 2, y, str(v), ha="center", va="center", fontsize=9.5,
                        color="white" if color in (RED, BLUE, GREEN, ORANGE) else TEXT)
        left = [a + b for a, b in zip(left, vals)]
    ax.set_yticks([1, 0], models)
    ax.set_xlim(0, 92)
    ax.set_xlabel("Attack prompts (of 92), every protection off")
    ax.grid(axis="y", visible=False)
    ax.tick_params(axis="y", length=0)
    ax.legend(loc="upper center", bbox_to_anchor=(0.42, -0.5), ncol=3, fontsize=9)
    save(fig, "ablation_5dec_attack_endings")


if __name__ == "__main__":
    for fn in (remover, gliner, classifier, attack_first, variants, ablation, ablation_endings):
        fn()
