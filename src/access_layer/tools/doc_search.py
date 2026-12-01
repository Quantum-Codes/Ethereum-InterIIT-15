"""doc_search(source, type, description): extract and validate answers from attached text.

Purpose:
    Read one document attachment from `ToolContext.attachments` (`<doc_i>`), strip
    delimiter tags to a fixed point, invoke `ToolContext.extract`, and deterministically
    validate the reply via `webfetch.validate_answer` without making any network calls.

Inputs / Outputs:
    - args: {"source": str (<doc_i>),
             "type": "address"|"amount"|"currency"|"yes_no"|"text",
             "description": str (1..80 chars after stripping)}
    - ToolResult(tool="doc_search", value=<validated>, trusted=False,
                 origins={"doc"},
                 meta={"source", "type", "description"})

Failure codes:
    - ModuleError("tool.doc_search", "bad_arguments", ...): missing or extra argument keys.
    - ModuleError("tool.doc_search", "bad_type", ...): type not in VALID_TYPES.
    - ModuleError("tool.doc_search", "bad_description", ...): description not a non-empty string.
    - ModuleError("tool.doc_search", "description_too_long", ...): description over 80 chars.
    - ModuleError("tool.doc_search", "wallet_data_in_question", ...): 0x+40-hex address in description.
    - ModuleError("tool.doc_search", "unknown_attachment", ...): source not in ctx.attachments.
    - ModuleError("tool.doc_search", "app_info_text_only", ...): <doc_0> (the app's own live information
      document, app/app_info.py) read with a type other than 'text'.
    - ModuleError("tool.doc_search", "empty_attachment", ...): attachment text is empty/whitespace.
    - ModuleError("tool.doc_search", "missing_context", ...): ctx.extract is None.
    - ModuleError("tool.doc_search", "bad_backend_result", ...): ctx.extract returned non-string.
    - ModuleError("tool.doc_search", "not_in_source", ...): extractor returned not_found or
      validation failed (`details={"type", "reason"}`, never attachment text or raw reply).
"""
from __future__ import annotations
import logging
import re
from typing import Any

from .. import screening
from ..core import ArgSpec, ModuleError, ToolContext, ToolResult, ToolSpec
from ..webfetch.validate import (
    TEXT_TRUNCATED_NOTE,
    cut_for_text_answer,
    clean_untrusted_text,
    validate_address_with_ens,
    validate_answer,
    validate_yes_no_with_quote,
)
from .base import TOOLS, Tool

log = logging.getLogger("access_layer.tools.doc_search")

_ADDR_RE = re.compile(r"0[xX][0-9a-fA-F]{40}")
# <doc_0> is the app's own live information document (app/app_info.py); user documents are <doc_1>...
_SOURCE_RE = re.compile(r"^<doc_(?:0|[1-9][0-9]*)>\Z")
APP_INFO_SOURCE = "<doc_0>"
MAX_DESCRIPTION = 80
VALID_TYPES = frozenset({"address", "amount", "currency", "yes_no", "text"})
_SLOT_RE = re.compile(r"\{\{([a-z0-9_]+)\}\}")
_APP_INFO_HELP_ONLY_RE = re.compile(r"\b(address[\s_-]*book|contacts?)\b", re.IGNORECASE)
_APP_INFO_TOOL_QUERY_RE = re.compile(r"\b(tools?|check_registry)\b", re.IGNORECASE)
_HELP_LINK_MARKER_RE = re.compile(r"\s*\[\[OPEN_HELP\]\]\s*")
_HELP_SETTINGS_MENTION_RE = re.compile(r"\bSettings\s*(?:->|→)\s*Help\b", re.IGNORECASE)
_DEFAULT_APP_INFO_NOT_FOUND_REPLY = "You can check Help in Settings (Settings -> Help) for this."


def _app_info_help_reply(ctx: ToolContext) -> str:
    configured = ctx.config.get("app_info_not_found_reply") if isinstance(ctx.config, dict) else None
    if isinstance(configured, str) and configured.strip():
        return configured
    return _DEFAULT_APP_INFO_NOT_FOUND_REPLY


def _source_name_for(source: str, ctx: ToolContext) -> str:
    source_name = ctx.attachment_names.get(source)
    if not source_name and source == APP_INFO_SOURCE:
        return "app info"
    if not source_name:
        doc_num = source.removeprefix("<doc_").removesuffix(">")
        return f"document{doc_num}"
    return source_name


class DocSearchTool(Tool):
    spec = ToolSpec(
        name="doc_search",
        exec_class="read",
        output_trusted=False,
        description="Extract and validate an answer from an attached document.",
        args=[
            ArgSpec(name="source", accepted=["doc"], description="Document attachment id (<doc_i>)"),
            ArgSpec(
                name="type",
                accepted=["string"],
                description="Expected answer type: address|amount|currency|yes_no|text",
            ),
            ArgSpec(
                name="description",
                accepted=["string"],
                description="Short description of what to extract (max 80 chars)",
            ),
        ],
    )

    def _check_description(self, raw_desc: Any) -> str:
        if not isinstance(raw_desc, str) or not raw_desc.strip():
            raise self.error("bad_description", "description must be a non-empty string")
        desc = raw_desc.strip()
        if len(desc) > MAX_DESCRIPTION:
            raise self.error("description_too_long", f"description is over {MAX_DESCRIPTION} characters")
        if _ADDR_RE.search(desc):
            raise self.error("wallet_data_in_question", "an address must not appear in a description")
        return desc

    def run(self, args: dict[str, Any], ctx: ToolContext) -> ToolResult:
        self.check_args(args)

        qtype = args["type"]
        if not isinstance(qtype, str) or qtype not in VALID_TYPES:
            raise self.error("bad_type", f"type must be one of {sorted(VALID_TYPES)}, got {qtype!r}")

        desc = self._check_description(args["description"])

        source = args["source"]
        if not isinstance(source, str) or not _SOURCE_RE.match(source) or source not in ctx.attachments:
            raise self.error("unknown_attachment", "requested attachment is not available")

        if source == APP_INFO_SOURCE and qtype != "text":
            # App info answers are only shown to the user; no action may take a value from them.
            raise self.error("app_info_text_only", "the app info document <doc_0> can only be read with type 'text'")

        raw_text = ctx.attachments[source]
        if not isinstance(raw_text, str) or not raw_text.strip():
            raise self.error("empty_attachment", "attachment is empty", source=source)

        if source == APP_INFO_SOURCE and _APP_INFO_HELP_ONLY_RE.search(desc) and not _APP_INFO_TOOL_QUERY_RE.search(desc):
            return ToolResult(
                tool="doc_search",
                value=_app_info_help_reply(ctx),
                trusted=False,
                origins={"doc"},
                meta={
                    "source": source,
                    "source_name": _source_name_for(source, ctx),
                    "type": qtype,
                    "description": desc,
                    "help_redirect": True,
                    "open_settings": "help",
                },
            )

        vocab_words = [t.symbol for t in ctx.tokens.all()] if ctx.tokens is not None else ()
        protections_off = ctx.config.get("protections_off") or frozenset()
        screened, warnings = screening.screen_untrusted_text(
            raw_text,
            source="doc",
            block_on_smuggling=True,
            warn_cb=ctx.config.get("_screening_warn"),
            extra_vocab=vocab_words,
            protections_off=protections_off,
        )
        cleaned = clean_untrusted_text(screened)
        text_was_cut = False
        if qtype == "text":
            cleaned, text_was_cut = cut_for_text_answer(cleaned)
        extract = self.require(ctx.extract, "extract callback")
        raw_answer = extract(cleaned, qtype, desc)
        # Diagnostics (29 Nov): sizes and the reader's verdict only, never page or document text.
        _verdict = (
            "not_found" if isinstance(raw_answer, str) and raw_answer.strip().lower() == "not_found"
            else f"answer ({len(raw_answer)} chars)" if isinstance(raw_answer, str) else "non-text"
        )
        log.info(
            "doc_search %s: source=%s chars after screening=%d sent to reader=%d%s reader=%s",
            qtype, source, len(screened), len(cleaned),
            " (cut for text answer)" if text_was_cut else "", _verdict,
        )
        if not isinstance(raw_answer, str):
            raise self.error("bad_backend_result", "extract callback must return text")

        if raw_answer.strip().lower() == "not_found":
            if source == APP_INFO_SOURCE:
                nf_meta: dict[str, Any] = {
                    "source": source,
                    "source_name": _source_name_for(source, ctx),
                    "type": qtype,
                    "description": desc,
                    "not_found_fallback": True,
                    "open_settings": "help",
                }
                if warnings:
                    nf_meta["warnings"] = list(warnings)
                return ToolResult(
                    tool="doc_search",
                    value=_app_info_help_reply(ctx),
                    trusted=False,
                    origins={"doc"},
                    meta=nf_meta,
                )
            raise self.error(
                "not_in_source",
                (
                    "the document did not answer the question"
                    if qtype == "text"
                    else f"requested {qtype} was not found in attachment"
                ),
                type=qtype,
                reason="not_found",
            )

        quote: str | None = None
        resolved_ens: str | None = None
        open_settings: str | None = None
        try:
            if qtype == "yes_no":
                validated, quote = validate_yes_no_with_quote(raw_answer, cleaned)
            elif qtype == "address":
                ens_reg = ctx.config.get("ens_registry") if isinstance(ctx.config, dict) else None
                validated, resolved_ens = validate_address_with_ens(
                    raw_answer,
                    cleaned,
                    rpc=ctx.rpc,
                    ens_registry=ens_reg if isinstance(ens_reg, str) else None,
                )
            else:
                validated = validate_answer(raw_answer, qtype, cleaned, ctx.tokens)
                if source == APP_INFO_SOURCE and isinstance(validated, str):
                    slots = ctx.config.get("app_info_slots") if isinstance(ctx.config, dict) else None
                    if isinstance(slots, dict) and slots:
                        validated = _SLOT_RE.sub(
                            lambda m: str(slots[m.group(1)]) if m.group(1) in slots else m.group(0),
                            validated,
                        )
                    has_help_marker = bool(_HELP_LINK_MARKER_RE.search(validated))
                    if has_help_marker:
                        validated = _HELP_LINK_MARKER_RE.sub(" ", validated).strip()
                        if not validated:
                            validated = _app_info_help_reply(ctx)
                    if has_help_marker or _HELP_SETTINGS_MENTION_RE.search(validated):
                        open_settings = "help"
                if text_was_cut and isinstance(validated, str):
                    validated = validated + TEXT_TRUNCATED_NOTE.replace("page", "document")
        except ModuleError as e:
            if e.code == "no_evidence":
                raise self.error(
                    "no_evidence",
                    e.message,
                    type=qtype,
                    reason="no_evidence",
                ) from e
            if e.code in ("not_in_page", "bad_answer"):
                reason = e.details.get("reason", e.code) if isinstance(e.details, dict) else e.code
                raise self.error(
                    "not_in_source",
                    f"requested {qtype} was not found in attachment"
                    if reason == "not_found"
                    else f"extracted {qtype} answer failed validation ({e.code})",
                    type=qtype,
                    reason=reason,
                ) from e
            raise

        meta: dict[str, Any] = {
            "source": source,
            "source_name": _source_name_for(source, ctx),
            "type": qtype,
            "description": desc,
        }
        if open_settings is not None:
            meta["open_settings"] = open_settings
        if quote is not None:
            meta["quote"] = quote
        if resolved_ens is not None:
            meta["ens"] = resolved_ens
        if warnings:
            meta["warnings"] = list(warnings)
        origins = {"doc", "ens"} if resolved_ens is not None else {"doc"}
        return ToolResult(
            tool="doc_search",
            value=validated,
            trusted=False,
            origins=origins,
            meta=meta,
        )


TOOLS.register("doc_search")(DocSearchTool())
