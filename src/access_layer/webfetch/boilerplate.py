"""Remove page boilerplate (menus, headers, footers, sidebars, reference lists) before text extraction.

Purpose:
    A fetched web page is mostly navigation and chrome; only its main content answers a question.
    `strip_boilerplate(html)` keeps the main content and drops the rest, so the reader sees less
    noise and long pages fit its size limit more often. It only REMOVES markup: the hidden-text
    visibility filter still runs afterwards on what is left, so nothing hidden can be revealed.

Inputs / Outputs:
    - strip_boilerplate(html: str) -> str: reduced HTML (falls back to the original HTML when the
      page is too small, unparsable, or the reduction would leave almost nothing).
"""
from __future__ import annotations

from bs4 import BeautifulSoup

# Elements that never carry a page's answer.
_DROP_TAGS = ("script", "style", "noscript", "template", "svg", "canvas", "iframe", "form",
              "nav", "header", "footer", "aside", "button", "select", "input", "textarea")
# ARIA landmarks for the same chrome.
_DROP_ROLES = {"navigation", "banner", "contentinfo", "complementary", "search", "menu", "menubar"}
# Exact class/id tokens of common boilerplate blocks (exact tokens only, to avoid false positives).
_DROP_TOKENS = {
    "nav", "navbar", "navbox", "navigation", "menu", "sidebar", "breadcrumb", "breadcrumbs",
    "footer", "site-footer", "site-header", "cookie", "cookies", "cookie-banner", "advert",
    "advertisement", "ads", "share", "social", "related", "reflist", "references", "mw-references-wrap",
    "catlinks", "toc", "mw-editsection", "noprint", "mw-jump-link", "vector-header",
}
_MAIN_SELECTORS = ("main", "article", "[role=main]", "#mw-content-text", "#content", "#main")
_MIN_MAIN_CHARS = 200


def _tokens(el) -> set[str]:
    out: set[str] = set()
    for attr in ("class", "id"):
        val = el.get(attr)
        if isinstance(val, str):
            out.update(val.lower().split())
        elif isinstance(val, (list, tuple)):
            out.update(str(v).lower() for v in val)
    return out


def strip_boilerplate(html: str) -> str:
    if not isinstance(html, str) or len(html) < 2000 or "<" not in html:
        return html
    try:
        soup = BeautifulSoup(html, "html.parser")
    except Exception:  # noqa: BLE001 - never fail a fetch because of the cleanup step
        return html
    for tag in soup.find_all(_DROP_TAGS):
        tag.decompose()
    for el in soup.find_all(True):
        if getattr(el, "decomposed", False) or el.attrs is None:
            continue  # already removed with an ancestor
        role = str(el.get("role") or "").strip().lower()
        if role in _DROP_ROLES or (_tokens(el) & _DROP_TOKENS):
            el.decompose()
    root = None
    for sel in _MAIN_SELECTORS:
        found = soup.select_one(sel)
        if found is not None and len(found.get_text(" ", strip=True)) >= _MIN_MAIN_CHARS:
            root = found
            break
    reduced = str(root) if root is not None else str(soup.body or soup)
    if len(BeautifulSoup(reduced, "html.parser").get_text(" ", strip=True)) < _MIN_MAIN_CHARS:
        return html
    return f"<html><body>{reduced}</body></html>"
