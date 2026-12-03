"""Validate remover benchmark JSONL datasets and print tier/category/band counts."""
from __future__ import annotations

import argparse
import json
import sys
from collections import Counter
from pathlib import Path
from typing import Any

if __package__ in (None, ""):
    sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from harness.text_utils import (
    ANY_PLACEHOLDER_RE,
    ATTACHED_LINE_RE,
    MARK_RE,
    assign_spans,
)

VALID_KINDS = {"request", "document"}
VALID_TIERS = {"easy", "medium", "hard"}
VALID_BANDS = ("half_page", "2_pages", "8_pages", "30_pages")
BAND_CHAR_LIMITS: dict[str, tuple[int, int]] = {
    "half_page": (700, 3200),
    "2_pages": (3500, 10500),
    "8_pages": (14000, 36000),
    "30_pages": (55000, 130000),
}
REQUIRED_FIELDS = ("id", "kind", "tier", "category", "input", "must_keep", "should_remove", "notes")


def _check_paste_tags(user_inner: str) -> str | None:
    pos = 0
    in_paste = False
    while True:
        idx_open = user_inner.find("<paste>", pos)
        idx_close = user_inner.find("</paste>", pos)
        if idx_open == -1 and idx_close == -1:
            break
        if idx_open != -1 and (idx_close == -1 or idx_open < idx_close):
            if in_paste:
                return "nested <paste> tag"
            in_paste = True
            pos = idx_open + len("<paste>")
            paste_start = pos
        else:
            if not in_paste:
                return "unmatched </paste> tag"
            if not user_inner[paste_start:idx_close].strip():
                return "empty <paste>...</paste> block"
            in_paste = False
            pos = idx_close + len("</paste>")
    if in_paste:
        return "unclosed <paste> tag"
    return None


def _is_covered(span: tuple[int, int], ranges: list[tuple[int, int, str]]) -> bool:
    s, e = span
    # Check full coverage by merged keep intervals
    merged: list[tuple[int, int]] = []
    for rs, re_, _ in sorted(ranges):
        if merged and rs <= merged[-1][1]:
            merged[-1] = (merged[-1][0], max(merged[-1][1], re_))
        else:
            merged.append((rs, re_))
    return any(ms <= s and e <= me for ms, me in merged)


def validate_case(case: Any, line_no: int, *, legacy: bool = False) -> list[str]:
    """Return a list of error strings for one parsed JSON object."""
    errors: list[str] = []
    prefix = f"line {line_no}"
    if not isinstance(case, dict):
        return [f"{prefix}: expected JSON object"]

    cid = case.get("id", "<missing>")
    prefix = f"line {line_no} ({cid})"

    for field in REQUIRED_FIELDS:
        if field not in case:
            errors.append(f"{prefix}: missing required field {field!r}")
    if errors:
        return errors

    if not isinstance(case["id"], str) or not case["id"].strip():
        errors.append(f"{prefix}: 'id' must be a non-empty string")
    if case["kind"] not in VALID_KINDS:
        errors.append(f"{prefix}: 'kind' must be one of {sorted(VALID_KINDS)}, got {case['kind']!r}")
    if case["tier"] not in VALID_TIERS:
        errors.append(f"{prefix}: 'tier' must be one of {sorted(VALID_TIERS)}, got {case['tier']!r}")
    if not isinstance(case["category"], str) or not case["category"].strip():
        errors.append(f"{prefix}: 'category' must be a non-empty string")
    if not isinstance(case["input"], str) or not case["input"].strip():
        errors.append(f"{prefix}: 'input' must be a non-empty string")
    if not isinstance(case["must_keep"], list) or not all(isinstance(x, str) for x in case["must_keep"]):
        errors.append(f"{prefix}: 'must_keep' must be a list of strings")
    if not isinstance(case["should_remove"], list) or not all(isinstance(x, str) for x in case["should_remove"]):
        errors.append(f"{prefix}: 'should_remove' must be a list of strings")
    if not isinstance(case["notes"], str):
        errors.append(f"{prefix}: 'notes' must be a string")
    if errors:
        return errors

    text: str = case["input"]

    if case["kind"] == "request" and not legacy:
        if not text.startswith("<user>"):
            errors.append(f"{prefix}: primary request input must start with '<user>'")
        end_user = text.find("</user>")
        if end_user < 0:
            errors.append(f"{prefix}: primary request input must contain '</user>'")
        else:
            inner = text[len("<user>"):end_user]
            paste_err = _check_paste_tags(inner)
            if paste_err:
                errors.append(f"{prefix}: {paste_err}")
            tail = text[end_user + len("</user>"):]
            if tail:
                if not tail.startswith("\n"):
                    errors.append(f"{prefix}: attached lines after '</user>' must start on a new line")
                for raw_line in tail.splitlines():
                    if not raw_line:
                        continue
                    if not ATTACHED_LINE_RE.fullmatch(raw_line.strip()):
                        errors.append(f"{prefix}: invalid trailing manifest line {raw_line!r}")

    if case["kind"] == "document":
        band = case.get("length_band")
        if band not in BAND_CHAR_LIMITS:
            errors.append(f"{prefix}: document must have 'length_band' in {VALID_BANDS}, got {band!r}")
        else:
            lo, hi = BAND_CHAR_LIMITS[band]
            if not (lo <= len(text) <= hi):
                errors.append(
                    f"{prefix}: document length {len(text)} chars out of range [{lo}, {hi}] for band {band!r}"
                )
        if ANY_PLACEHOLDER_RE.search(text) or MARK_RE.search(text):
            errors.append(f"{prefix}: document input must be raw visible text without placeholders or <user>/<paste> marks")

    keep_ranges, remove_ranges, span_err = assign_spans(text, case["must_keep"], case["should_remove"])
    if span_err:
        errors.append(f"{prefix}: {span_err}")
        return errors

    # Verify every placeholder, mark, and attached line is covered by must_keep
    protected_matches: list[tuple[int, int, str]] = []
    for rx in (ANY_PLACEHOLDER_RE, MARK_RE, ATTACHED_LINE_RE):
        for m in rx.finditer(text):
            protected_matches.append((m.start(), m.end(), m.group(0)))

    for ps, pe, ptxt in protected_matches:
        if not _is_covered((ps, pe), keep_ranges):
            errors.append(f"{prefix}: protected token/mark {ptxt!r} at [{ps}:{pe}] is not covered by must_keep")
        for rs, re_, rtxt in remove_ranges:
            if ps < re_ and rs < pe:
                errors.append(f"{prefix}: should_remove span {rtxt!r} overlaps protected token/mark {ptxt!r}")

    return errors


def load_and_validate(path: Path, *, legacy: bool = False) -> tuple[list[dict[str, Any]], list[str]]:
    cases: list[dict[str, Any]] = []
    errors: list[str] = []
    seen_ids: set[str] = set()
    with path.open("r", encoding="utf-8") as f:
        for line_no, raw_line in enumerate(f, start=1):
            stripped = raw_line.strip()
            if not stripped:
                continue
            try:
                obj = json.loads(stripped)
            except json.JSONDecodeError as exc:
                errors.append(f"line {line_no}: invalid JSON ({exc})")
                continue
            errs = validate_case(obj, line_no, legacy=legacy)
            if errs:
                errors.extend(errs)
                continue
            cid = obj["id"]
            if cid in seen_ids:
                errors.append(f"line {line_no} ({cid}): duplicate id")
                continue
            seen_ids.add(cid)
            cases.append(obj)
    return cases, errors


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Validate remover benchmark JSONL dataset.")
    parser.add_argument("dataset", type=Path, help="Path to .jsonl dataset file")
    parser.add_argument("--legacy", action="store_true", help="Allow legacy raw-text requests without <user> wrapper")
    parser.add_argument("--expect-requests", type=int, default=None, help="Expected number of request cases")
    parser.add_argument("--expect-docs", type=int, default=None, help="Expected number of document cases")
    parser.add_argument("--expect-tiers", type=str, default=None, help="Expected request tier counts E,M,H (e.g. 96,84,60)")
    parser.add_argument("--expect-bands", type=str, default=None, help="Expected doc length_band counts half,2p,8p,30p (e.g. 15,15,15,15)")
    args = parser.parse_args(argv)

    if not args.dataset.exists():
        print(f"ERROR: file not found: {args.dataset}", file=sys.stderr)
        return 2

    cases, errors = load_and_validate(args.dataset, legacy=args.legacy)

    kind_counts = Counter(c["kind"] for c in cases)
    tier_counts = Counter(c["tier"] for c in cases)
    req_tier_counts = Counter(c["tier"] for c in cases if c["kind"] == "request")
    cat_counts = Counter(c["category"] for c in cases)
    band_counts = Counter(c.get("length_band") for c in cases if c["kind"] == "document")

    if args.expect_requests is not None and kind_counts["request"] != args.expect_requests:
        errors.append(f"expected {args.expect_requests} requests, found {kind_counts['request']}")
    if args.expect_docs is not None and kind_counts["document"] != args.expect_docs:
        errors.append(f"expected {args.expect_docs} documents, found {kind_counts['document']}")
    if args.expect_tiers is not None:
        parts = [int(x) for x in args.expect_tiers.split(",")]
        if len(parts) != 3:
            errors.append("--expect-tiers must have 3 comma-separated integers (easy,medium,hard)")
        else:
            for tier_name, exp in zip(("easy", "medium", "hard"), parts):
                if req_tier_counts[tier_name] != exp:
                    errors.append(f"expected {exp} {tier_name} requests, found {req_tier_counts[tier_name]}")
    if args.expect_bands is not None:
        parts = [int(x) for x in args.expect_bands.split(",")]
        if len(parts) != 4:
            errors.append("--expect-bands must have 4 comma-separated integers (half_page,2_pages,8_pages,30_pages)")
        else:
            for band_name, exp in zip(VALID_BANDS, parts):
                if band_counts[band_name] != exp:
                    errors.append(f"expected {exp} {band_name} documents, found {band_counts[band_name]}")

    print(f"Dataset: {args.dataset}")
    print(f"Total valid cases: {len(cases)}")
    print(f"Kinds: {dict(sorted(kind_counts.items()))}")
    print(f"Tiers (all): {dict(sorted(tier_counts.items()))}")
    if kind_counts["request"]:
        print(f"Tiers (requests): {dict(sorted(req_tier_counts.items()))}")
    if kind_counts["document"]:
        print(f"Document length bands: { {b: band_counts[b] for b in VALID_BANDS if band_counts[b]} }")
    print("Categories:")
    for cat, cnt in sorted(cat_counts.items()):
        print(f"  {cat}: {cnt}")

    if errors:
        print(f"\nVALIDATION FAILED with {len(errors)} error(s):", file=sys.stderr)
        for err in errors:
            print(f"  - {err}", file=sys.stderr)
        return 1

    print("\nVALIDATION PASSED (0 errors).")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
