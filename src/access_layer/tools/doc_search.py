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
from ..core.tokens import to_checksum_address
from ..visibility import ocr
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

        view = ctx.attachment_views.get(source) if isinstance(ctx.attachment_views, dict) else None
        if view and qtype in ("address", "amount") and resolved_ens is None:
            self._check_against_rendered_page(ctx, view, qtype, validated, raw_answer)

        source_name = ctx.attachment_names.get(source)
        if not source_name and source == APP_INFO_SOURCE:
            source_name = "app info"
        if not source_name:
            doc_num = source.removeprefix("<doc_").removesuffix(">")
            source_name = f"document{doc_num}"
        meta: dict[str, Any] = {
            "source": source,
            "source_name": source_name,
            "type": qtype,
            "description": desc,
        }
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


    def _check_against_rendered_page(
        self, ctx: ToolContext, view: dict[str, Any], qtype: str, validated: Any, raw_answer: str
    ) -> None:
        """FIX64: a payment value from a document must be what its pages actually SHOW.

        PyMuPDF's text layer (what the reader saw) stays the source; the OCR of the rendered pages is
        the second witness. A PDF can draw one address and report another in its text layer
        (MAL-018); then the two disagree and nothing is paid. Values read from an image (a scan or a
        PNG/JPEG) come from OCR itself, which can misread characters, so an address from an image is
        used only with a valid EIP-55 checksum or when it is one of the user's contacts.
        """
        rendered = view.get("rendered_text")
        if view.get("from_image") and qtype == "address":
            written = str(raw_answer).strip()
            addr = str(validated)
            is_contact = addr.lower() in {str(a).lower() for a in (ctx.address_book or {}).values()}
            has_checksum = written[2:] != written[2:].lower() and written[2:] != written[2:].upper()
            try:
                checksum_ok = has_checksum and to_checksum_address(written) == written
            except ModuleError:
                checksum_ok = False
            if not is_contact and not checksum_ok:
                raise self.error(
                    "image_address_unverified",
                    "This address was read from an image, and OCR can misread characters. It is used only "
                    "when it has a valid checksum (mixed upper and lower case) or is one of your contacts. "
                    "Type or paste the address instead.",
                    type=qtype,
                    reason="image_address_unverified",
                )
        if not isinstance(rendered, str):
            if view.get("is_pdf"):
                log.warning("doc_search %s: PDF value not cross-checked against the rendered page (no OCR)", qtype)
            return
        if ocr.value_shown(validated, qtype, rendered):
            return
        unread = "" if view.get("rendered_complete", True) else (
            f" Only the first {ocr.MAX_OCR_PAGES} pages were read, so a value on a later page cannot be confirmed."
        )
        raise self.error(
            "rendered_mismatch",
            f"The document's text says {validated} for the {qtype}, but its page does not show that.{unread} "
            "A PDF can show one value and contain another, so nothing was paid. Check the document, "
            "or type the value yourself.",
            type=qtype,
            reason="rendered_mismatch",
        )


TOOLS.register("doc_search")(DocSearchTool())
