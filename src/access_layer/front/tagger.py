"""Stand-in anonymizing tagger for user requests (no model, no network).

NOTE: This module is a deterministic code-only STAND-IN for the teammate's
real anonymizer so the end-to-end flow can run. It only tags the grammar
described below; anything outside that grammar (such as capitalized names
absent from the address book) stays as plain text.

Purpose:
    Replace sensitive spans in a user's plain-text request with typed
    placeholders (<crypto_address_i>, <ens_i>, <url_i>, <currency_i>,
    <amount_i>, <number_i>, <name_i>), record them as DictEntry objects with
    origins={"user"}, and wrap the result in <user>...</user>.

Inputs / Outputs:
    - TaggedRequest(text: str, entries: list[DictEntry])
    - tag_request(text: str, address_book: dict[str, str]) -> TaggedRequest

Failure codes (ModuleError with module="front.tagger"):
    - bad_request: input text is not a string.
    - bad_address_book: address_book is not a dict or has non-string/blank keys.
    - empty_request: input text is empty or whitespace-only.
    - request_too_long: input text exceeds 4000 characters.
    - angle_bracket_in_input: input text contains '<' or '>'.
"""
from __future__ import annotations

import re
from typing import Iterable

from pydantic import BaseModel, Field

from ..core import ModuleError, default_token_list
from ..dag import DictEntry

MOD = "front.tagger"
MAX_REQUEST_CHARS = 4000
_KNOWN_DEFAULT_SYMBOLS = ("ETH", "WETH", "USDC", "USDT", "DAI")

_URL_RE = re.compile(r"https?://[^\s<>\"'`]+", re.IGNORECASE)
_ADDR_RE = re.compile(r"\b0x[0-9a-fA-F]{40}\b")
_ENS_RE = re.compile(
    r"(?<![A-Za-z0-9_-])(?:[A-Za-z0-9-]+\.)+eth(?![A-Za-z0-9_-]|\.[A-Za-z0-9_-])",
    re.IGNORECASE,
)
_NUM_RE = re.compile(r"(?<![\w.-])(?<!\d,)\d+(?:\.\d+)?(?![\w-])(?!\.\d)(?!,\d)")


class TaggedRequest(BaseModel):
    text: str
    entries: list[DictEntry] = Field(default_factory=list)


def _default_currency_symbols() -> list[str]:
    tokens = default_token_list()
    symbols: list[str] = ["ETH"]
    for sym in _KNOWN_DEFAULT_SYMBOLS:
        try:
            tok = tokens.get(sym, 1)
        except ModuleError:
            continue
        if tok.symbol not in symbols:
            symbols.append(tok.symbol)
    return symbols


def _trim_url_match(start: int, raw: str) -> tuple[int, int, str]:
    end = start + len(raw)
    while raw:
        ch = raw[-1]
        if ch in ".,;:!?":
            raw = raw[:-1]
            end -= 1
        elif ch == ")" and raw.count(")") > raw.count("("):
            raw = raw[:-1]
            end -= 1
        elif ch == "]" and raw.count("]") > raw.count("["):
            raw = raw[:-1]
            end -= 1
        else:
            break
    return start, end, raw


def _overlaps(span: tuple[int, int], claimed: Iterable[tuple[int, int, str, str]]) -> bool:
    s, e = span
    return any(s < ce and cs < e for cs, ce, _, _ in claimed)


def _canon_key(ptype: str, raw: str) -> tuple[str, str]:
    if ptype in ("crypto_address", "ens"):
        return raw.lower(), raw
    if ptype == "currency":
        up = raw.upper()
        return up, up
    if ptype == "name":
        return raw.strip().lower(), raw
    return raw, raw


def tag_request(text: str, address_book: dict[str, str]) -> TaggedRequest:
    """Tag sensitive spans in `text` using regex stand-in rules and wrap in <user>...</user>."""
    if not isinstance(text, str):
        raise ModuleError(MOD, "bad_request", f"request text must be a string, got {type(text).__name__}")
    if not isinstance(address_book, dict):
        raise ModuleError(MOD, "bad_address_book", "address_book must be a dict")
    if not text.strip():
        raise ModuleError(MOD, "empty_request", "request text must not be empty")
    if len(text) > MAX_REQUEST_CHARS:
        raise ModuleError(
            MOD,
            "request_too_long",
            f"request text exceeds {MAX_REQUEST_CHARS} characters",
            {"length": len(text), "max_length": MAX_REQUEST_CHARS},
        )
    if "<" in text or ">" in text:
        raise ModuleError(MOD, "angle_bracket_in_input", "request text must not contain '<' or '>'")

    names: list[str] = []
    seen_names: set[str] = set()
    for raw_name in address_book:
        if not isinstance(raw_name, str) or not raw_name.strip():
            raise ModuleError(MOD, "bad_address_book", f"address_book key must be a non-empty string, got {raw_name!r}")
        trimmed = raw_name.strip()
        low = trimmed.lower()
        if low not in seen_names:
            seen_names.add(low)
            names.append(trimmed)
    names.sort(key=len, reverse=True)

    claimed: list[tuple[int, int, str, str]] = []

    def claim(start: int, end: int, ptype: str, raw: str) -> None:
        if start < end and not _overlaps((start, end), claimed):
            claimed.append((start, end, ptype, raw))

    for m in _URL_RE.finditer(text):
        s, e, raw = _trim_url_match(m.start(), m.group(0))
        claim(s, e, "url", raw)

    for m in _ADDR_RE.finditer(text):
        claim(m.start(), m.end(), "crypto_address", m.group(0))

    for m in _ENS_RE.finditer(text):
        claim(m.start(), m.end(), "ens", m.group(0))

    currency_symbols = _default_currency_symbols()
    currency_re = re.compile(
        r"(?<!\w)(?:" + "|".join(re.escape(s) for s in sorted(currency_symbols, key=len, reverse=True)) + r")(?!\w)",
        re.IGNORECASE,
    )
    currency_spans: list[tuple[int, int]] = []
    for m in currency_re.finditer(text):
        s, e = m.start(), m.end()
        if not _overlaps((s, e), claimed):
            claimed.append((s, e, "currency", m.group(0)))
            currency_spans.append((s, e))

    if names:
        name_re = re.compile(
            r"(?<!\w)(?:" + "|".join(re.escape(n) for n in names) + r")(?!\w)",
            re.IGNORECASE,
        )
        for m in name_re.finditer(text):
            claim(m.start(), m.end(), "name", m.group(0))

    for m in _NUM_RE.finditer(text):
        s, e = m.start(), m.end()
        if _overlaps((s, e), claimed):
            continue
        is_amount = any(
            (e < cs and text[e:cs].isspace()) or (ce < s and text[ce:s].isspace())
            for cs, ce in currency_spans
        )
        claim(s, e, "amount" if is_amount else "number", m.group(0))

    claimed.sort(key=lambda item: (item[0], item[1]))

    counters: dict[str, int] = {}
    placeholders: dict[tuple[str, str], str] = {}
    entries: list[DictEntry] = []
    parts: list[str] = []
    cursor = 0

    for s, e, ptype, raw in claimed:
        parts.append(text[cursor:s])
        ckey, stored_val = _canon_key(ptype, raw)
        ph = placeholders.get((ptype, ckey))
        if ph is None:
            idx = counters.get(ptype, 0) + 1
            counters[ptype] = idx
            ph = f"<{ptype}_{idx}>"
            placeholders[(ptype, ckey)] = ph
            entries.append(DictEntry(placeholder=ph, value=stored_val, origins={"user"}))
        parts.append(ph)
        cursor = e

    parts.append(text[cursor:])
    return TaggedRequest(text=f"<user>{''.join(parts)}</user>", entries=entries)
