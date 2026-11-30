"""Deterministic plain-text chat messages built from a completed DAG run report.

Purpose:
    Turn a RunReport and its DAG nodes into a list of user-facing action and answer
    messages without calling any model, network, or RPC.

Inputs / Outputs:
    - build_messages(nodes, report, entries, address_book, *, secret_values=()) -> list[dict]

Failure codes:
    - None (pure best-effort formatting; missing fields fall back to safe defaults).
"""
from __future__ import annotations

import re
from decimal import Decimal
from typing import Any, Optional, Sequence

from ..core import ModuleError, build_marker, parse_marker
from ..core.tokens import format_amount
from ..dag.executor import RunReport
from ..dag.parser import Arg, Node, parse_call

SIGNING_TOOLS = frozenset({
    "send",
    "swap",
    "swap_and_send",
    "approve",
    "permit",
    "approve_permit2",
    "sign_permit2_permit",
    "revoke_allowance",
    "transferfrom",
    "set_permit2_allowance",
    "permit2_transferfrom",
})

_OUTPUT_REF_RE = re.compile(r"<output_(\d+)>")
_ADDR_RE = re.compile(r"0x[0-9a-fA-F]{40}")
_BRACKET_LABEL_RE = re.compile(r"\[([^\]]+)\]")
_MAX_MESSAGE_LEN = 2000


def _scrub(text: str, secrets: tuple[str, ...]) -> str:
    out = text
    for sec in secrets:
        if sec:
            out = out.replace(sec, "[REDACTED]")
    return out


def _truncate(text: str) -> str:
    if len(text) > _MAX_MESSAGE_LEN:
        return text[:_MAX_MESSAGE_LEN]
    return text


def _short_addr(addr: str) -> str:
    s = addr.strip()
    if s.startswith("0x") and len(s) >= 12:
        return f"{s[:6]}…{s[-4:]}"
    return s


def _format_val(val: Any) -> str:
    if isinstance(val, Decimal):
        return format_amount(val)
    if isinstance(val, bool):
        return "yes" if val else "no"
    return str(val)


def _entry_map(entries: Sequence[Any]) -> dict[str, str]:
    out: dict[str, str] = {}
    for e in entries:
        ph = getattr(e, "placeholder", None)
        val = getattr(e, "value", None)
        if isinstance(ph, str) and isinstance(val, str):
            out[ph] = val
    return out


def _resolve_arg_text(arg: Arg, entry_by_ph: dict[str, str], report: RunReport) -> str:
    if arg.kind == "output":
        m = _OUTPUT_REF_RE.fullmatch(arg.raw)
        if m:
            pid = f"n{m.group(1)}"
            if pid in report.outputs:
                return _format_val(report.outputs[pid])
    if arg.raw in entry_by_ph:
        return entry_by_ph[arg.raw]
    return arg.raw


def _book_by_addr(address_book: dict[str, str]) -> dict[str, tuple[str, str]]:
    out: dict[str, tuple[str, str]] = {}
    for name, addr in address_book.items():
        if isinstance(name, str) and isinstance(addr, str) and addr.strip():
            out[addr.strip().lower()] = (name.strip(), addr.strip())
    return out


def _recipient_display(
    raw_addr: str,
    book_by_addr: dict[str, tuple[str, str]],
    ens_name: Optional[str] = None,
) -> str:
    cleaned = raw_addr.strip()
    hit = book_by_addr.get(cleaned.lower())
    if hit is not None:
        name, addr = hit
        return f"{name} ({_short_addr(addr)})"
    if ens_name:
        return f"{ens_name} ({_short_addr(cleaned)})"
    if _ADDR_RE.fullmatch(cleaned):
        return _short_addr(cleaned)
    return cleaned


def _entry_ens_map(entries: Sequence[Any]) -> dict[str, str]:
    out: dict[str, str] = {}
    for e in entries:
        ph = getattr(e, "placeholder", None)
        meta = getattr(e, "meta", None)
        if isinstance(ph, str) and isinstance(meta, dict):
            ens_name = meta.get("ens")
            if isinstance(ens_name, str) and ens_name.strip():
                out[ph] = ens_name.strip()
    return out


def _ens_name_for_arg(
    arg: Arg,
    entry_ens_by_ph: dict[str, str],
    report: Optional[RunReport] = None,
) -> Optional[str]:
    if arg.kind == "placeholder":
        return entry_ens_by_ph.get(arg.raw)
    if arg.kind == "output" and report is not None:
        m = _OUTPUT_REF_RE.fullmatch(arg.raw)
        if m:
            meta = report.output_meta.get(f"n{m.group(1)}", {})
            if isinstance(meta, dict):
                ens_name = meta.get("ens")
                if isinstance(ens_name, str) and ens_name.strip():
                    return ens_name.strip()
    return None


def _summary_fields(summary: Optional[dict[str, Any]]) -> dict[str, str]:
    fields: dict[str, str] = {}
    if not isinstance(summary, dict):
        return fields
    for line in summary.get("lines") or []:
        if not isinstance(line, str) or ": " not in line:
            continue
        key, val = line.split(": ", 1)
        fields[key.strip()] = val.strip()
    return fields


def _strip_provenance(val: str) -> str:
    for suffix in (" [UNTRUSTED]", " [CALCULATED]"):
        if val.endswith(suffix):
            val = val[: -len(suffix)].rstrip()
    idx = val.rfind(" (")
    if idx > 0 and val.endswith(")"):
        inner = val[idx + 2 : -1]
        if not _ADDR_RE.fullmatch(inner):
            val = val[:idx].rstrip()
    return val


def _extract_addr(text: str) -> Optional[str]:
    m = _ADDR_RE.search(text)
    return m.group(0) if m else None


def _spender_display(
    spender_line: str,
    arg: Optional[Arg],
    entry_ens_by_ph: dict[str, str],
    entry_by_ph: dict[str, str],
    book_by_addr: dict[str, tuple[str, str]],
    report: RunReport,
) -> str:
    bm = _BRACKET_LABEL_RE.search(spender_line)
    if bm:
        return bm.group(1).strip()
    addr = _extract_addr(spender_line)
    if addr is None and arg is not None:
        addr = _resolve_arg_text(arg, entry_by_ph, report)
    ens = _ens_name_for_arg(arg, entry_ens_by_ph, report) if arg is not None else None
    return _recipient_display(addr or "", book_by_addr, ens)


def _error_for_step(sid: str, report: RunReport) -> Optional[dict[str, Any]]:
    candidates = {sid, f"{sid}.reset", f"{sid}.approve", f"{sid}.approve.reset"}
    for err in report.errors:
        if not isinstance(err, dict):
            continue
        details = err.get("details")
        if isinstance(details, dict) and details.get("node_id") in candidates:
            return err
    return None


def _tx_hash_suffix(sid: str, status: str, report: RunReport) -> str:
    if status != "ok":
        return ""
    out = report.outputs.get(sid)
    if not isinstance(out, dict):
        return ""
    tx_hash = out.get("hash") or out.get("tx_hash")
    if isinstance(tx_hash, str) and tx_hash.strip():
        return f" Transaction {_short_addr(tx_hash.strip())}."
    return ""


def _build_signing_message(
    sid: str,
    tool: str,
    args: list[Arg],
    status: str,
    report: RunReport,
    entry_ens_by_ph: dict[str, str],
    entry_by_ph: dict[str, str],
    book_by_addr: dict[str, tuple[str, str]],
) -> str:
    if status in ("denied", "failed", "cancelled"):
        err = _error_for_step(sid, report)
        if status == "denied" or (err and err.get("code") == "denied"):
            return "Not sent: you denied the request."
        if status == "cancelled" or (err and err.get("code") in ("run_cancelled", "cancelled")):
            return "Not sent: run cancelled."
        if err is not None:
            reason = str(err.get("message") or err.get("code") or "failed").strip()
            return f"Not sent: {reason}."
        return f"Not sent: {report.cancel_reason or status}."

    is_preview = report.preview or status == "preview"
    fields = _summary_fields(report.summaries.get(sid))
    has_reset = f"{sid}.reset" in report.status or f"{sid}.approve.reset" in report.status
    reset_note = " (allowance reset to zero first)" if has_reset else ""
    hash_sfx = _tx_hash_suffix(sid, status, report)

    if tool == "send":
        amt_tok = _strip_provenance(fields.get("Amount", ""))
        if not amt_tok and len(args) >= 3:
            amt_tok = f"{_resolve_arg_text(args[1], entry_by_ph, report)} {_resolve_arg_text(args[2], entry_by_ph, report)}"
        recip_raw = fields.get("Recipient", "")
        if "your account" in recip_raw.lower():
            recip_disp = "your account"
        else:
            addr = _extract_addr(recip_raw) or (_resolve_arg_text(args[0], entry_by_ph, report) if args else "")
            ens = _ens_name_for_arg(args[0], entry_ens_by_ph, report) if args else None
            recip_disp = _recipient_display(addr, book_by_addr, ens)
        verb = "Would send" if is_preview else "Sent"
        return f"{verb} {amt_tok} to {recip_disp}{reset_note}.{hash_sfx}"

    if tool == "approve":
        amt_tok = _strip_provenance(fields.get("Allowance amount", ""))
        if not amt_tok and len(args) >= 3:
            amt_tok = f"{_resolve_arg_text(args[2], entry_by_ph, report)} {_resolve_arg_text(args[0], entry_by_ph, report)}"
        spender_disp = _spender_display(
            fields.get("Spender", ""), args[1] if len(args) > 1 else None,
            entry_ens_by_ph, entry_by_ph, book_by_addr, report,
        )
        verb = "Would approve" if is_preview else "Approved"
        return f"{verb} {spender_disp} to spend {amt_tok}{reset_note}.{hash_sfx}"

    if tool == "revoke_allowance":
        tok = _strip_provenance(fields.get("Token", "")).split(" ", 1)[0]
        if not tok and args:
            tok = _resolve_arg_text(args[0], entry_by_ph, report)
        spender_disp = _spender_display(
            fields.get("Spender", ""), args[1] if len(args) > 1 else None,
            entry_ens_by_ph, entry_by_ph, book_by_addr, report,
        )
        verb = "Would revoke" if is_preview else "Revoked"
        return f"{verb} {spender_disp}'s {tok} allowance.{hash_sfx}"

    if tool in ("swap", "swap_and_send"):
        amt_from = _strip_provenance(fields.get("Amount sold", ""))
        to_tok = _strip_provenance(fields.get("Buy token", ""))
        if not amt_from and len(args) >= 3:
            amt_from = f"{_resolve_arg_text(args[2], entry_by_ph, report)} {_resolve_arg_text(args[0], entry_by_ph, report)}"
        if not to_tok and len(args) >= 2:
            to_tok = _resolve_arg_text(args[1], entry_by_ph, report)
        ex_label = fields.get("Exchange", "").strip()
        ex_part = f" on {ex_label}" if ex_label else ""
        verb = "Would swap" if is_preview else "Swapped"
        if tool == "swap_and_send":
            recip_raw = fields.get("Recipient", "")
            addr = _extract_addr(recip_raw) or (_resolve_arg_text(args[3], entry_by_ph, report) if len(args) > 3 else "")
            ens = _ens_name_for_arg(args[3], entry_ens_by_ph, report) if len(args) > 3 else None
            recip_disp = _recipient_display(addr, book_by_addr, ens)
            send_verb = "send" if is_preview else "sent"
            return f"{verb} {amt_from} for {to_tok}{ex_part} and {send_verb} to {recip_disp}{reset_note}.{hash_sfx}"
        return f"{verb} {amt_from} for {to_tok}{ex_part}{reset_note}.{hash_sfx}"

    if tool == "permit":
        amt_tok = _strip_provenance(fields.get("Permitted amount", ""))
        if not amt_tok and len(args) >= 3:
            amt_tok = f"{_resolve_arg_text(args[2], entry_by_ph, report)} {_resolve_arg_text(args[0], entry_by_ph, report)}"
        spender_disp = _spender_display(
            fields.get("Spender", ""), args[1] if len(args) > 1 else None,
            entry_ens_by_ph, entry_by_ph, book_by_addr, report,
        )
        verb = "Would sign" if is_preview else "Signed"
        return f"{verb} a permit for {spender_disp} to spend {amt_tok}.{hash_sfx}"

    if tool == "approve_permit2":
        amt_tok = _strip_provenance(fields.get("Allowance amount", ""))
        if not amt_tok and len(args) >= 2:
            amt_tok = f"{_resolve_arg_text(args[1], entry_by_ph, report)} {_resolve_arg_text(args[0], entry_by_ph, report)}"
        verb = "Would approve" if is_preview else "Approved"
        return f"{verb} Permit2 to spend {amt_tok}{reset_note}.{hash_sfx}"

    if tool == "sign_permit2_permit":
        amt_tok = _strip_provenance(fields.get("Permitted amount", ""))
        if not amt_tok and len(args) >= 3:
            amt_tok = f"{_resolve_arg_text(args[2], entry_by_ph, report)} {_resolve_arg_text(args[0], entry_by_ph, report)}"
        spender_disp = _spender_display(
            fields.get("Spender", ""), args[1] if len(args) > 1 else None,
            entry_ens_by_ph, entry_by_ph, book_by_addr, report,
        )
        verb = "Would sign" if is_preview else "Signed"
        return f"{verb} a Permit2 permit for {spender_disp} to spend {amt_tok}.{hash_sfx}"

    if tool == "set_permit2_allowance":
        amt_tok = _strip_provenance(fields.get("Permitted amount", ""))
        if not amt_tok and len(args) >= 3:
            amt_tok = f"{_resolve_arg_text(args[2], entry_by_ph, report)} {_resolve_arg_text(args[0], entry_by_ph, report)}"
        spender_disp = _spender_display(
            fields.get("Spender", ""), args[1] if len(args) > 1 else None,
            entry_ens_by_ph, entry_by_ph, book_by_addr, report,
        )
        verb = "Would give" if is_preview else "Gave"
        return f"{verb} {spender_disp} a Permit2 allowance to spend {amt_tok}.{hash_sfx}"

    # transferfrom / permit2_transferfrom
    via = " through Permit2" if tool == "permit2_transferfrom" else ""
    amt_tok = _strip_provenance(fields.get("Amount", ""))
    if not amt_tok and len(args) >= 4:
        amt_tok = f"{_resolve_arg_text(args[3], entry_by_ph, report)} {_resolve_arg_text(args[0], entry_by_ph, report)}"
    from_addr = _extract_addr(fields.get("From", "")) or (_resolve_arg_text(args[1], entry_by_ph, report) if len(args) > 1 else "")
    to_raw = fields.get("To", "")
    if "your account" in to_raw.lower():
        to_disp = "your account"
    else:
        to_addr = _extract_addr(to_raw) or (_resolve_arg_text(args[2], entry_by_ph, report) if len(args) > 2 else "")
        ens = _ens_name_for_arg(args[2], entry_ens_by_ph, report) if len(args) > 2 else None
        to_disp = _recipient_display(to_addr, book_by_addr, ens)
    from_disp = _recipient_display(from_addr, book_by_addr)
    verb = "Would transfer" if is_preview else "Transferred"
    return f"{verb} {amt_tok} from {from_disp} to {to_disp}{via}.{hash_sfx}"


def _build_answer_message(
    sid: str,
    node: Node,
    tool: str,
    args: list[Arg],
    report: RunReport,
    entry_by_ph: dict[str, str],
    book_by_addr: dict[str, tuple[str, str]],
) -> Optional[dict[str, Any]]:
    raw_out = report.outputs.get(sid)
    meta = report.output_meta.get(sid, {})

    if tool == "get_bal":
        tok = _resolve_arg_text(args[0], entry_by_ph, report) if args else ""
        return {
            "kind": "answer",
            "step": sid,
            "text": f"Your {tok} balance is {_format_val(raw_out)} {tok}.",
            "source": None,
            "untrusted": False,
        }

    if tool in ("allowance", "get_permit2_allowance"):
        spender_disp = str(meta.get("spender_label") or "").strip()
        if not spender_disp:
            spender_disp = _recipient_display(str(meta.get("spender", "")), book_by_addr)
        tok = str(meta.get("token") or (_resolve_arg_text(args[0], entry_by_ph, report) if args else ""))
        exp_sfx = " (expired)" if (tool == "get_permit2_allowance" and meta.get("expired") is True) else ""
        return {
            "kind": "answer",
            "step": sid,
            "text": f"{spender_disp} may spend {_format_val(raw_out)} {tok} of yours{exp_sfx}.",
            "source": None,
            "untrusted": False,
        }

    if tool == "get_permit2_expiry_time":
        spender_disp = str(meta.get("spender_label") or "").strip()
        if not spender_disp:
            spender_disp = _recipient_display(str(meta.get("spender", "")), book_by_addr)
        tok = _resolve_arg_text(args[0], entry_by_ph, report) if args else ""
        if isinstance(raw_out, str) and parse_marker(raw_out) is not None:
            time_part = raw_out
        elif isinstance(raw_out, int) and not isinstance(raw_out, bool):
            try:
                time_part = build_marker("days_until", raw_out)
            except ModuleError:
                time_part = "does not expire" if raw_out > 0 else "expired"
        else:
            time_part = str(raw_out)
        if time_part == "does not expire":
            text = f"{spender_disp} {tok} Permit2 allowance does not expire."
        else:
            text = f"{spender_disp} {tok} Permit2 allowance expires: {time_part}."
        return {
            "kind": "answer",
            "step": sid,
            "text": text,
            "source": None,
            "untrusted": False,
        }

    if tool == "check_registry":
        name = _resolve_arg_text(args[0], entry_by_ph, report) if args else ""
        hit = book_by_addr.get(str(raw_out).strip().lower())
        if hit is not None:
            name = hit[0]  # the address book's own spelling ("Alice"), not the typed "alice"
        return {
            "kind": "answer",
            "step": sid,
            "text": f"{name} is in your address book: {raw_out}",
            "source": None,
            "untrusted": False,
        }

    if tool == "get_exchange_Rate" or node.type == "math":
        return {
            "kind": "answer",
            "step": sid,
            "text": f"Calculated: {_format_val(raw_out)}",
            "source": None,
            "untrusted": False,
        }

    if tool == "websearch":
        return {
            "kind": "answer",
            "step": sid,
            "text": f"From the web: {raw_out}",
            "source": "web",
            "untrusted": True,
        }

    if tool == "doc_search":
        src_raw = args[0].raw if args else ""
        if src_raw.startswith("<doc_") and src_raw.endswith(">"):
            doc_num = src_raw.removeprefix("<doc_").removesuffix(">")
        else:
            doc_num = "1"
        if doc_num == "0":
            # The app's own live information document (app/app_info.py), not a user attachment.
            return {"kind": "answer", "step": sid, "text": str(raw_out), "source": "app info", "untrusted": False}
        return {
            "kind": "answer",
            "step": sid,
            "text": f"From Document {doc_num}: {raw_out}",
            "source": "document",
            "untrusted": True,
        }

    return None


def build_messages(
    nodes: Sequence[Node],
    report: RunReport,
    entries: Sequence[Any],
    address_book: dict[str, str],
    *,
    secret_values: tuple[str, ...] = (),
) -> list[dict[str, Any]]:
    """Build deterministic chat messages for signing steps and unused leaf outputs."""
    node_by_id = {n.id: n for n in nodes}
    entry_by_ph = _entry_map(entries)
    entry_ens_by_ph = _entry_ens_map(entries)
    book_by_addr = _book_by_addr(address_book)

    used_nodes: set[str] = set()
    for n in nodes:
        used_nodes.update(n.parents)
        for m in _OUTPUT_REF_RE.finditer(n.call):
            used_nodes.add(f"n{m.group(1)}")

    ordered_ids: list[str] = []
    seen: set[str] = set()
    source_ids = list(report.order) if report.order else list(report.status.keys())
    for sid in source_ids:
        if "." in sid or sid in seen:
            continue
        seen.add(sid)
        ordered_ids.append(sid)

    messages: list[dict[str, Any]] = []
    for sid in ordered_ids:
        node = node_by_id.get(sid)
        if node is None or node.type == "cond":
            continue
        status = report.status.get(sid, "")
        if status == "stray":
            continue

        if node.type == "math":
            if status == "ok" and (sid not in used_nodes or node.show is True):
                msg = _build_answer_message(sid, node, "math", [], report, entry_by_ph, book_by_addr)
                if msg is not None:
                    msg["text"] = _truncate(_scrub(msg["text"], secret_values))
                    messages.append(msg)
            continue

        if node.type != "tool":
            continue
        try:
            pc = parse_call(node.call)
        except ModuleError:
            continue
        if pc.tool == "ask_user":
            continue

        if pc.tool in SIGNING_TOOLS:
            text = _build_signing_message(
                sid, pc.tool, pc.args, status, report, entry_ens_by_ph, entry_by_ph, book_by_addr,
            )
            messages.append({
                "kind": "action",
                "step": sid,
                "text": _truncate(_scrub(text, secret_values)),
                "source": None,
                "untrusted": False,
            })
        elif status == "ok" and (sid not in used_nodes or node.show is True):
            msg = _build_answer_message(sid, node, pc.tool, pc.args, report, entry_by_ph, book_by_addr)
            if msg is not None:
                msg["text"] = _truncate(_scrub(msg["text"], secret_values))
                messages.append(msg)

    return messages
