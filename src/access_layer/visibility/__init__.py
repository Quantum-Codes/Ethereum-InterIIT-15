"""Visibility filters for untrusted document content.

Public API:
    pdf_visible_text(data: bytes) -> PdfText
    PdfText(text: str, hidden_count: int, unresolved_count: int, flags: tuple[str, ...])
    PdfRejected

Only visible text is returned; hidden and unresolved text are counted and
flagged by reason code without exposing their contents.
"""
from __future__ import annotations

from dataclasses import dataclass

from .pdf_visibility_filter import PdfRejected, filter_pdf


@dataclass(frozen=True)
class PdfText:
    """Result of PDF visibility filtering; never carries hidden or unresolved text."""

    text: str
    hidden_count: int
    unresolved_count: int
    flags: tuple[str, ...]


def pdf_visible_text(data: bytes) -> PdfText:
    """Extract only visible text from raw PDF bytes and report finding counts/flags."""
    if not isinstance(data, (bytes, bytearray)):
        raise TypeError("PDF payload must be bytes")
    page = filter_pdf(bytes(data))
    hidden_count = sum(1 for f in page.findings if f.severity == "suspicious")
    unresolved_count = sum(1 for f in page.findings if f.severity == "unresolved")
    flags = tuple(
        sorted({f.reason for f in page.findings if f.severity in ("suspicious", "unresolved")})
    )
    return PdfText(
        text=page.visible_text,
        hidden_count=hidden_count,
        unresolved_count=unresolved_count,
        flags=flags,
    )


__all__ = ["PdfRejected", "PdfText", "pdf_visible_text"]
