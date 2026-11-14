"""Validate untrusted extractor answers against fetched page text in Python code.

Purpose:
    Enforce deterministic format and verbatim-presence checks on the local extractor model's
    answer before it can become the output of `websearch`.

Inputs / Outputs:
    - validate_answer(answer: Any, qtype: str, page_text: str) -> str | Decimal

Failure codes:
    - ModuleError("webfetch.validate", "bad_type", ...): unsupported extraction type.
    - ModuleError("webfetch.validate", "not_in_page", ...): address or amount invalid or not verbatim in page_text.
    - ModuleError("webfetch.validate", "bad_answer", ...): answer is not a string or yes_no is not yes/no.
"""
from __future__ import annotations
from decimal import Decimal, InvalidOperation
import re
from typing import Any

from ..core import ModuleError

MODULE = "webfetch.validate"
MAX_TEXT_CHARS = 2000
_ADDRESS_RE = re.compile(r"^0x[0-9a-fA-F]{40}$")
_AMOUNT_RE = re.compile(r"^[0-9]+(?:\.[0-9]+)?$")


def validate_answer(answer: Any, qtype: str, page_text: str) -> str | Decimal:
    """Validate `answer` for `qtype` against `page_text` and return the typed value."""
    if qtype not in ("address", "amount", "yes_no", "text"):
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
        cand = answer.strip()
        if not _AMOUNT_RE.fullmatch(cand):
            raise ModuleError(MODULE, "not_in_page", f"answer is not a plain positive decimal: {answer!r}")
        try:
            dec = Decimal(cand)
        except InvalidOperation as e:
            raise ModuleError(MODULE, "not_in_page", f"invalid decimal {cand!r}: {e}") from e
        if not dec.is_finite() or dec <= 0:
            raise ModuleError(MODULE, "not_in_page", f"amount must be positive, got {cand!r}")
        pat = re.compile(rf"(?<![\w.,-]){re.escape(cand)}(?![\w-])(?!\.\w)(?!,\w)")
        if not pat.search(page_text):
            raise ModuleError(MODULE, "not_in_page", f"amount {cand} does not appear verbatim in page text")
        return dec

    if qtype == "yes_no":
        norm = answer.strip().lower()
        if norm not in ("yes", "no"):
            raise ModuleError(MODULE, "bad_answer", f"yes_no answer must be 'yes' or 'no', got {answer!r}")
        return norm

    return answer[:MAX_TEXT_CHARS]
