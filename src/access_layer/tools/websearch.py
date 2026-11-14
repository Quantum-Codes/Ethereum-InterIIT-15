"""websearch(source, type): fetch a URL or run a search query, extract, and validate the answer.

Purpose:
    Execute untrusted web reads via `ToolContext.fetch_url` (for URLs) or `ToolContext.search`
    (for questions), strip delimiter tags to a fixed point, invoke `ToolContext.extract`,
    and deterministically validate the answer via `webfetch.validate_answer`.

Inputs / Outputs:
    - args: {"source": str (URL or question), "type": "address"|"amount"|"yes_no"|"text"}
    - ToolResult(tool="websearch", value=<validated>, trusted=False, origins={"web"},
                 meta={"source", "type", "kind": "url"|"search"})

Failure codes:
    - ModuleError("tool.websearch", "bad_arguments", ...): wrong argument keys.
    - ModuleError("tool.websearch", "bad_type", ...): type not in {address, amount, yes_no, text}.
    - ModuleError("tool.websearch", "bad_question", ...): empty or non-string source.
    - ModuleError("tool.websearch", "question_too_long", ...): search query exceeds 300 chars.
    - ModuleError("tool.websearch", "bad_url", ...): non-http/https scheme or malformed URL.
    - ModuleError("tool.websearch", "wallet_data_in_question", ...): 0x+40-hex address in query or URL query string.
    - ModuleError("tool.websearch", "missing_context", ...): required fetch_url/search/extract callback is None.
    - ModuleError("tool.websearch", "bad_backend_result", ...): fetch_url/search callback returned non-string.
    - ModuleError("webfetch.validate", "not_in_page"|"bad_answer", ...): answer failed validation.
"""
from __future__ import annotations
import re
from typing import Any
import urllib.parse

from ..core import ArgSpec, ToolContext, ToolResult, ToolSpec
from ..webfetch import validate_answer
from .base import TOOLS, Tool

_TAG = re.compile(r"</?\s*(?:user|paste|doc|web)\s*>", re.IGNORECASE)
_ADDR_RE = re.compile(r"0[xX][0-9a-fA-F]{40}")
MAX_QUESTION = 300
VALID_TYPES = frozenset({"address", "amount", "yes_no", "text"})


def strip_tags(text: str) -> str:
    """Strip delimiter tags repeatedly until a fixed point is reached."""
    prev = None
    while prev != text:
        prev, text = text, _TAG.sub("", text)
    return text


class WebSearchTool(Tool):
    spec = ToolSpec(
        name="websearch",
        exec_class="read",
        output_trusted=False,
        description="Fetch a URL or search the web and validate an extracted answer of the requested type.",
        args=[
            ArgSpec(name="source", accepted=["url", "string"], description="URL to fetch or search question"),
            ArgSpec(name="type", accepted=["string"], description="Expected answer type: address|amount|yes_no|text"),
        ],
    )

    def _classify_source(self, source: Any) -> tuple[str, str]:
        if not isinstance(source, str) or not source.strip():
            raise self.error("bad_question", "source must be a non-empty string")
        trimmed = source.strip()
        parsed = urllib.parse.urlsplit(trimmed)

        if parsed.scheme:
            scheme = parsed.scheme.lower()
            if scheme not in ("http", "https"):
                raise self.error("bad_url", f"unsupported URL scheme {parsed.scheme!r}", url=trimmed)
            if any(ch.isspace() or ord(ch) < 0x20 for ch in trimmed):
                raise self.error("bad_url", "URL contains whitespace or control characters", url=trimmed)
            try:
                host = parsed.hostname
                _ = parsed.port
            except ValueError as e:
                raise self.error("bad_url", f"malformed URL: {e}", url=trimmed) from e
            if not host:
                raise self.error("bad_url", "URL must include a host", url=trimmed)
            decoded_query = urllib.parse.unquote(parsed.query)
            if _ADDR_RE.search(parsed.query) or _ADDR_RE.search(decoded_query):
                raise self.error("wallet_data_in_question", "an address must not appear in a URL query string")
            return "url", trimmed

        if parsed.netloc:
            raise self.error("bad_url", "protocol-relative URLs are not allowed", url=trimmed)

        if len(source) > MAX_QUESTION:
            raise self.error("question_too_long", f"question is over {MAX_QUESTION} characters")
        if _ADDR_RE.search(source):
            raise self.error("wallet_data_in_question", "an address must not be sent to a search engine")
        return "search", source

    def run(self, args: dict[str, Any], ctx: ToolContext) -> ToolResult:
        self.check_args(args)
        qtype = args["type"]
        if not isinstance(qtype, str) or qtype not in VALID_TYPES:
            raise self.error("bad_type", f"type must be one of {sorted(VALID_TYPES)}, got {qtype!r}")

        kind, target = self._classify_source(args["source"])
        if kind == "url":
            fetch = self.require(ctx.fetch_url, "fetch_url callback")
            raw = fetch(target)
            question = ""
        else:
            search = self.require(ctx.search, "search callback")
            raw = search(target)
            question = target

        if not isinstance(raw, str):
            raise self.error("bad_backend_result", "web backend must return text")

        cleaned = strip_tags(raw)
        extract = self.require(ctx.extract, "extract callback")
        raw_answer = extract(cleaned, qtype, question)
        validated = validate_answer(raw_answer, qtype, cleaned)

        return ToolResult(
            tool="websearch",
            value=validated,
            trusted=False,
            origins={"web"},
            meta={"source": args["source"], "type": qtype, "kind": kind},
        )


TOOLS.register("websearch")(WebSearchTool())
