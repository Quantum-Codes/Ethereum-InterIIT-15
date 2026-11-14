"""Validate untrusted extractor answers against fetched page or attachment text in Python code.

Purpose:
    Strip delimiter tags to a fixed point (`strip_tags`) and enforce deterministic format
    and verbatim-presence checks on the local extractor model's answer before it can become
    the output of `websearch` or `doc_search`.

Inputs / Outputs:
    - strip_tags(text: str) -> str
    - validate_answer(answer: Any, qtype: str, page_text: str, tokens: TokenList | None = None)
      -> str | Decimal | dict[str, Any]

Failure codes:
    - ModuleError("webfetch.validate", "bad_type", ...): unsupported extraction type.
    - ModuleError("webfetch.validate", "not_in_page", ...): address, amount, amount_sum item/count,
      or currency missing or invalid relative to page_text.
    - ModuleError("webfetch.validate", "bad_answer", ...): answer is not a string, yes_no is not
      yes/no, currency is not in tokens, or amount_sum line count is outside 1..50.
"""
from __future__ import annotations
from collections import Counter
from decimal import Decimal, InvalidOperation
import re
from typing import Any, Optional

from ..core import ModuleError, TokenList, default_token_list

MODULE = "webfetch.validate"
MAX_TEXT_CHARS = 2000
MAX_AMOUNT_SUM_LINES = 50
_ADDRESS_RE = re.compile(r"^0x[0-9a-fA-F]{40}$")
_AMOUNT_RE = re.compile(r"^[0-9]+(?:\.[0-9]+)?$")
_TAG = re.compile(r"</?\s*(?:user|paste|doc|web)\s*>", re.IGNORECASE)
_VALID_TYPES = ("address", "amount", "amount_sum", "currency", "yes_no", "text")
_GROUP_SEPS = " \u00a0\u2009'"
_UNICODE_DASHES = "\u2212\u2010\u2011\u2012\u2013\u2014\u2015"


def strip_tags(text: str) -> str:
    """Strip delimiter tags repeatedly until a fixed point is reached."""
    prev = None
    while prev != text:
        prev, text = text, _TAG.sub("", text)
    return text


def _amount_pattern(cand: str) -> re.Pattern[str]:
    """Standalone-number match. A candidate is treated as part of a digit-grouped number
    ("500" in "1 500", "1" in "1 500") only when the shapes fit thousands grouping: a group
    after a separator has exactly three integer digits, and a leading group has one to three.
    """
    int_part = cand.split(".", 1)[0]
    before = rf"(?<!\d[{_GROUP_SEPS}])" if len(int_part) == 3 else ""
    after = rf"(?![{_GROUP_SEPS}]\d{{3}}(?!\d))" if len(int_part) <= 3 and "." not in cand else ""
    return re.compile(
        rf"(?<![\w.,+\-{_UNICODE_DASHES}]){before}{re.escape(cand)}"
        rf"(?![\w-])(?!\.\w)(?!,\w){after}"
    )


def _validate_amount(cand: str, page_text: str) -> Decimal:
    if not _AMOUNT_RE.fullmatch(cand):
        raise ModuleError(MODULE, "not_in_page", f"answer is not a plain positive decimal: {cand!r}")
    try:
        dec = Decimal(cand)
    except InvalidOperation as e:
        raise ModuleError(MODULE, "not_in_page", f"invalid decimal {cand!r}: {e}") from e
    if not dec.is_finite() or dec <= 0:
        raise ModuleError(MODULE, "not_in_page", f"amount must be positive, got {cand!r}")
    if not _amount_pattern(cand).search(page_text):
        raise ModuleError(MODULE, "not_in_page", f"amount {cand} does not appear verbatim in page text")
    return dec


def _validate_currency(cand: str, page_text: str, tokens: Optional[TokenList]) -> str:
    if not cand:
        raise ModuleError(MODULE, "bad_answer", "currency answer must not be empty")
    tlist = tokens if tokens is not None else default_token_list()
    canonical = tlist.find_symbol(cand)
    if canonical is None:
        raise ModuleError(MODULE, "bad_answer", f"currency {cand!r} is not in the token list")
    pat = re.compile(rf"(?<!\w){re.escape(canonical)}(?!\w)(?!\.[A-Za-z])(?!-[A-Za-z0-9])", re.IGNORECASE)
    if not pat.search(page_text):
        raise ModuleError(MODULE, "not_in_page", f"currency {canonical} does not appear verbatim in page text")
    return canonical


def _validate_amount_sum(answer: str, page_text: str) -> dict[str, Any]:
    lines = [ln.strip() for ln in answer.splitlines() if ln.strip()]
    if not (1 <= len(lines) <= MAX_AMOUNT_SUM_LINES):
        raise ModuleError(
            MODULE,
            "bad_answer",
            f"amount_sum requires 1 to {MAX_AMOUNT_SUM_LINES} non-blank lines, got {len(lines)}",
        )
    items = [_validate_amount(ln, page_text) for ln in lines]
    for cand, needed in Counter(lines).items():
        if needed > 1:
            found = len(_amount_pattern(cand).findall(page_text))
            if found < needed:
                raise ModuleError(
                    MODULE,
                    "not_in_page",
                    f"amount {cand} appears {found} times in page text, fewer than {needed}",
                )
    return {"total": sum(items, Decimal(0)), "items": items}


def validate_answer(
    answer: Any,
    qtype: str,
    page_text: str,
    tokens: Optional[TokenList] = None,
) -> str | Decimal | dict[str, Any]:
    """Validate `answer` for `qtype` against `page_text` and return the typed value."""
    if qtype not in _VALID_TYPES:
        raise ModuleError(MODULE, "bad_type", f"unsupported extraction type {qtype!r}", {"type": qtype})
    if not isinstance(answer, str):
        code = "not_in_page" if qtype in ("address", "amount") else "bad_answer"
        raise ModuleError(MODULE, code, f"extractor answer must be a string, got {type(answer).__name__}")

    if qtype == "address":
        cand = answer.strip()
        if not _ADDRESS_RE.fullmatch(cand):
            raise ModuleError(MODULE, "not_in_page", f"answer is not a 0x+40-hex address: {answer!r}")
        pat = re.compile(rf"(?<![0-9A-Za-z]){re.escape(cand)}(?![0-9A-Za-z])", re.IGNORECASE)
        if not pat.search(page_text):
            raise ModuleError(MODULE, "not_in_page", f"address {cand} does not appear verbatim in page text")
        return cand

    if qtype == "amount":
        return _validate_amount(answer.strip(), page_text)

    if qtype == "amount_sum":
        return _validate_amount_sum(answer, page_text)

    if qtype == "currency":
        return _validate_currency(answer.strip(), page_text, tokens)

    if qtype == "yes_no":
        norm = answer.strip().lower()
        if norm not in ("yes", "no"):
            raise ModuleError(MODULE, "bad_answer", f"yes_no answer must be 'yes' or 'no', got {answer!r}")
        return norm

    return strip_tags(answer)[:MAX_TEXT_CHARS]
