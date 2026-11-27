"""Search provider contract, registry, and keyless default provider.

Purpose:
    Define the `SearchProvider` protocol, a `Registry[SearchProvider]` (`SEARCH_PROVIDERS`),
    and a keyless default provider (`DuckDuckGoHtmlProvider`) isolated in one small class.

Inputs / Outputs:
    - SearchProvider: Protocol with `name: str` and `search(query: str) -> str`.
    - SEARCH_PROVIDERS: Registry of search providers, pre-populated with `duckduckgo`.
    - DuckDuckGoHtmlProvider: Keyless default using DuckDuckGo's HTML endpoint via `make_fetcher`.

Failure codes:
    - ModuleError("webfetch.search", "bad_query", ...): empty or non-string search query.
    - ModuleError("webfetch.search", "search_blocked", ...): the search engine answered with a
      bot check instead of results. It is reported, never solved or bypassed.
"""
from __future__ import annotations
from typing import Callable, Optional, Protocol
import re
import urllib.parse

from ..core import ModuleError, Registry
from .fetch import _HtmlVisibleText, make_fetcher

MODULE = "webfetch.search"

# Phrases of DuckDuckGo's bot-check page ("anomaly" challenge). Both must appear, so an ordinary
# results page that happens to mention bots is not mistaken for it.
_DDG_BOT_CHECK_RES = (
    re.compile(r"bots\s+use\s+duckduckgo\s+too", re.IGNORECASE),
    re.compile(r"confirm\s+this\s+search\s+was\s+made\s+by\s+a\s+human", re.IGNORECASE),
)


class SearchProvider(Protocol):
    name: str

    def search(self, query: str) -> str: ...


SEARCH_PROVIDERS: Registry[SearchProvider] = Registry("search_provider")


class DuckDuckGoHtmlProvider:
    """Keyless search provider backed by DuckDuckGo's HTML endpoint (no API key required)."""

    name = "duckduckgo"
    endpoint = "https://html.duckduckgo.com/html/"

    def __init__(self, fetcher: Optional[Callable[[str], str]] = None, proxy: Optional[str] = None) -> None:
        self._fetcher = fetcher
        self._proxy = proxy

    def build_url(self, query: str) -> str:
        return f"{self.endpoint}?q={urllib.parse.quote_plus(query)}"

    def parse_response(self, text: str) -> str:
        stripped = text.strip()
        hidden_count = int(getattr(text, "hidden_count", 0) or 0)
        unresolved_count = int(getattr(text, "unresolved_count", 0) or 0)
        flags = tuple(getattr(text, "flags", ()) or ())
        if hidden_count or unresolved_count or flags or isinstance(text, _HtmlVisibleText):
            return _HtmlVisibleText(
                stripped,
                hidden_count=hidden_count,
                unresolved_count=unresolved_count,
                flags=flags,
            )
        return stripped

    def search(self, query: str) -> str:
        if not isinstance(query, str) or not query.strip():
            raise ModuleError(MODULE, "bad_query", "search query must be a non-empty string")
        fetcher = self._fetcher if self._fetcher is not None else make_fetcher(proxy=self._proxy)
        raw = fetcher(self.build_url(query.strip()))
        if all(p.search(str(raw)) for p in _DDG_BOT_CHECK_RES):
            raise ModuleError(
                MODULE,
                "search_blocked",
                "DuckDuckGo answered with a bot check instead of search results. "
                "Try again later, or give the page URL instead of a search.",
            )
        return self.parse_response(raw)


SEARCH_PROVIDERS.register(DuckDuckGoHtmlProvider.name)(DuckDuckGoHtmlProvider())
