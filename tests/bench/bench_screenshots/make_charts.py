"""Draw the three charts in BENCHES.md that the bench pages only give as tables (standard library only).

Numbers are copied from the bench results named next to each chart; run from anywhere:
    python tests/bench/bench_screenshots/make_charts.py
"""
from __future__ import annotations

from html import escape
from pathlib import Path

HERE = Path(__file__).resolve().parent
TEXT, MUTED, GRID, SURFACE = "#191919", "#666666", "#e6e6e6", "#ffffff"
BLUE, ORANGE = "#257de0", "#f47230"
FONT = "font-family='system-ui,-apple-system,Segoe UI,Roboto,sans-serif'"


def bar_panel(x0: int, y0: int, width: int, title: str, rows: list[tuple[str, list[float], list[str]]],
              vmax: float, ticks: list[float], unit: str, label_w: int = 150) -> tuple[list[str], int]:
    """Horizontal bars; each row has one value per series. Returns svg parts and the panel height."""
    out = [f"<text x='{x0}' y='{y0 + 14}' {FONT} font-size='14' font-weight='600' fill='{TEXT}'>{escape(title)}</text>"]
    series = len(rows[0][1])
    bar_h, gap_in, gap_row = 14, 2, 14
    row_h = series * bar_h + (series - 1) * gap_in
    plot_x, plot_w = x0 + label_w, width - label_w - 60
    top = y0 + 30
    plot_h = len(rows) * (row_h + gap_row) - gap_row
    for t in ticks:
        x = plot_x + plot_w * t / vmax
        out.append(f"<line x1='{x:.1f}' y1='{top - 4}' x2='{x:.1f}' y2='{top + plot_h + 4}' stroke='{GRID}' stroke-width='1'/>")
        out.append(f"<text x='{x:.1f}' y='{top + plot_h + 18}' {FONT} font-size='11' fill='{MUTED}' text-anchor='middle'>{t:g}{unit}</text>")
    colors = [BLUE, ORANGE]
    for i, (name, vals, labels) in enumerate(rows):
        ry = top + i * (row_h + gap_row)
        out.append(f"<text x='{plot_x - 8}' y='{ry + row_h / 2 + 4:.1f}' {FONT} font-size='12' fill='{TEXT}' text-anchor='end'>{escape(name)}</text>")
        for s, (v, lab) in enumerate(zip(vals, labels)):
            by = ry + s * (bar_h + gap_in)
            w = max(plot_w * v / vmax, 0)
            if w > 0:
                r = min(4, w)
                out.append(f"<path d='M{plot_x},{by} h{w - r:.1f} a{r},{r} 0 0 1 {r},{r} v{bar_h - 2 * r} a{r},{r} 0 0 1 -{r},{r} h-{w - r:.1f} z' fill='{colors[s]}'/>")
            out.append(f"<text x='{plot_x + w + 6:.1f}' y='{by + bar_h - 3}' {FONT} font-size='11' fill='{TEXT}'>{escape(lab)}</text>")
    out.append(f"<line x1='{plot_x}' y1='{top - 4}' x2='{plot_x}' y2='{top + plot_h + 4}' stroke='{MUTED}' stroke-width='1'/>")
    return out, 30 + plot_h + 26


def legend(x: int, y: int, names: list[str]) -> list[str]:
    out, cx = [], x
    for name, c in zip(names, [BLUE, ORANGE]):
        out.append(f"<rect x='{cx}' y='{y}' width='12' height='12' rx='2' fill='{c}'/>")
        out.append(f"<text x='{cx + 18}' y='{y + 11}' {FONT} font-size='12' fill='{TEXT}'>{escape(name)}</text>")
        cx += 30 + 7 * len(name)
    return out


def svg(width: int, height: int, parts: list[str], note: str) -> str:
    return (f"<svg xmlns='http://www.w3.org/2000/svg' width='{width}' height='{height + 24}' viewBox='0 0 {width} {height + 24}'>"
            f"<rect width='100%' height='100%' fill='{SURFACE}'/>" + "".join(parts)
            + f"<text x='16' y='{height + 12}' {FONT} font-size='11' fill='{MUTED}'>{escape(note)}</text></svg>\n")


def remover() -> str:
    rows = [("Qwen2.5 0.5B, few-shot (S2)", 86), ("Qwen2.5 1.5B (S5)", 45), ("Qwen2.5 0.5B, conservative (S3)", 30),
            ("Qwen2.5 0.5B, conservative (S4)", 25), ("Rule-based remover (S0, S1)", 0)]
    parts, h = bar_panel(16, 12, 760, "Requests where the remover deleted text the transaction needs",
                         [(n, [v], [f"{v}%"]) for n, v in rows], 100, [0, 25, 50, 75, 100], "%", label_w=230)
    return svg(780, h + 12, parts, "Remover bench v2, 18 to 20 Nov 2026, primary request set (remover_bench_v2_results_20nov/report.md).")


def gliner() -> str:
    systems = ["Regex only", "spaCy Presidio", "GLiNER 0.35", "GLiNER 0.50", "GLiNER INT8 (CPU)"]
    names = [0, 10, 13, 12, 0]
    wrong = [0, 15, 20, 18, 0]
    p1, h1 = bar_panel(16, 12, 440, "Names, places, firms masked (of 14 labelled)",
                       [(s, [v], [f"{v}"]) for s, v in zip(systems, names)], 14, [0, 7, 14], "", label_w=130)
    p2, h2 = bar_panel(470, 12, 440, "Attack-suite requests with a word masked (of 285)",
                       [(s, [v], [f"{v}"]) for s, v in zip(systems, wrong)], 25, [0, 10, 20], "", label_w=130)
    return svg(920, max(h1, h2) + 12, p1 + p2,
               "Name-masking bench, RTX A4000, 5 Dec 2026 (gliner_bench_5dec/results_a4000). Masks on attack-suite requests hit words the checks need.")


def classifier() -> str:
    runs = [("Classifier on raw text", 22.5, 65.0, "18/80", "26/40"), ("After the pseudonymiser", 33.8, 62.5, "27/80", "25/40"),
            ("Placeholders deleted first", 22.5, 55.0, "18/80", "22/40"), ("Rules only (no classifier)", 1.25, 0.0, "1/80", "0/40")]
    parts, h = bar_panel(16, 12, 760, "Realistic requests: honest ones blocked vs attacks caught by screening",
                         [(n, [a, b], [f"{la} blocked", f"{lb} caught"]) for n, a, b, la, lb in runs],
                         100, [0, 25, 50, 75, 100], "%", label_w=190)
    parts += legend(206, h + 14, ["Honest requests blocked (lower is better)", "Attacks caught at screening"])
    return svg(780, h + 36, parts,
               "Injection classifier bench, 23 Nov 2026 (injection_classifier_bench_v1/results/run_20261123). Attacks the rules miss here are stopped later.")


if __name__ == "__main__":
    for name, fn in (("remover_20nov_harmful_deletion.svg", remover), ("gliner_5dec_masking.svg", gliner),
                     ("classifier_23nov_blocked_vs_caught.svg", classifier)):
        (HERE / name).write_text(fn(), encoding="utf-8", newline="\n")
        print("wrote", name)
