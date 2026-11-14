"""Two-model planner driver: tagged request -> planner turns -> DAG builder -> validated DAG.

Purpose:
    Orchestrate the two-prompt planning pipeline (`prompts/two_model_1_planner.txt`
    and `prompts/two_model_2_dag_builder.txt`) over an injected `LlmCall`, resolving
    contact lookups from `address_book` in code (`check_registry` exact
    case-insensitive matching) and disambiguating multiple matches via `choose`.
    Only placeholders and the tagged user text ever reach the model. Every reply
    is parsed with `yaml.safe_load` and validated; failed turns or DAGs retry once
    before raising `plan_failed`.

Inputs / Outputs:
    - PlanResult(nodes, entries, dag_text, transcript)
    - plan(tagged, address_book, llm, choose) -> PlanResult

Failure codes (ModuleError with module="front.planner"):
    - bad_input: invalid tagged request, address_book, duplicate entry, or missing callback.
    - missing_prompt: prompt file could not be read from prompts/.
    - bad_address: address_book contains an invalid 0x address on lookup.
    - no_choice: `choose` returned None or raised a non-ModuleError exception.
    - invalid_choice: `choose` returned an option that was not offered.
    - planner_error: model returned `action: error`.
    - too_many_turns: planner exceeded the 6-turn limit without a plan or error.
    - plan_failed: a planner turn or DAG builder turn failed twice.
"""
from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any, Callable

import yaml
from pydantic import BaseModel, Field

from ..core import ModuleError
from ..core.abi import check_address
from ..dag import DictEntry, Node, check_dag, parse_call, parse_dag
from .llm import LlmCall
from .tagger import TaggedRequest

MOD = "front.planner"
MAX_PLANNER_TURNS = 6
PLANNER_TOOLS = frozenset({
    "get_bal",
    "get_exchange_Rate",
    "ens_resolve",
    "websearch",
    "ask_user",
    "send",
    "swap",
    "swap_and_send",
    "approve",
    "permit",
})
_PROMPTS_DIR = Path(__file__).resolve().parents[3] / "prompts"
_PH_RE = re.compile(r"<([a-z][a-z_]*)_(\d+)>")
_ADDR_PH_RE = re.compile(r"^<crypto_address_(\d+)>$")
_NAME_PH_RE = re.compile(r"^<name_\d+>$")
_FENCE_OPEN_RE = re.compile(r"^```(?:ya?ml)?[ \t]*$", re.IGNORECASE)


class PlanResult(BaseModel):
    nodes: list[Node]
    entries: list[DictEntry]
    dag_text: str
    transcript: list[dict[str, str]] = Field(default_factory=list)


class _TurnError(Exception):
    """Internal failure for a single invalid model turn before retry."""


def _load_prompt(filename: str) -> str:
    path = _PROMPTS_DIR / filename
    try:
        return path.read_text(encoding="utf-8")
    except OSError as exc:
        raise ModuleError(MOD, "missing_prompt", f"cannot read prompt file {filename}: {exc}") from exc


def _unwrap_yaml_fence(text: str) -> str:
    stripped = text.strip()
    lines = stripped.splitlines()
    if len(lines) >= 2 and _FENCE_OPEN_RE.match(lines[0].strip()) and lines[-1].strip() == "```":
        inner = "\n".join(lines[1:-1])
        if "```" not in inner:
            return inner
    return stripped


def _parse_yaml_dict(raw_reply: str) -> tuple[dict[str, Any], str]:
    if not isinstance(raw_reply, str) or not raw_reply.strip():
        raise _TurnError("model returned empty or non-string reply")
    yaml_text = _unwrap_yaml_fence(raw_reply)
    try:
        data = yaml.safe_load(yaml_text)
    except yaml.YAMLError as exc:
        raise _TurnError(f"invalid YAML: {exc}") from exc
    if not isinstance(data, dict):
        raise _TurnError(f"expected a YAML mapping, got {type(data).__name__}")
    return data, yaml_text


def _iter_strings(obj: Any):
    if isinstance(obj, str):
        yield obj
    elif isinstance(obj, dict):
        for k, v in obj.items():
            yield from _iter_strings(k)
            yield from _iter_strings(v)
    elif isinstance(obj, list):
        for item in obj:
            yield from _iter_strings(item)


def _check_known_placeholders(obj: Any, entries_by_ph: dict[str, DictEntry], *, allow_output: bool = False) -> None:
    for s in _iter_strings(obj):
        for m in _PH_RE.finditer(s):
            ph = m.group(0)
            if allow_output and m.group(1) == "output":
                continue
            if ph not in entries_by_ph:
                raise _TurnError(f"unknown placeholder {ph}")


def _next_address_placeholder(entries_by_ph: dict[str, DictEntry]) -> str:
    max_idx = 0
    for ph in entries_by_ph:
        m = _ADDR_PH_RE.match(ph)
        if m:
            max_idx = max(max_idx, int(m.group(1)))
    return f"<crypto_address_{max_idx + 1}>"


def _add_resolved_address(
    addr: str,
    name_ph: str,
    entries: list[DictEntry],
    entries_by_ph: dict[str, DictEntry],
    resolved_by_name: dict[str, str],
) -> str:
    try:
        checked = check_address(addr, f"address book entry for {name_ph}")
    except ModuleError as exc:
        raise ModuleError(MOD, "bad_address", f"invalid address in address_book for {name_ph}", {"placeholder": name_ph}) from exc
    ph = _next_address_placeholder(entries_by_ph)
    entry = DictEntry(placeholder=ph, value=checked, origins={"address_book"})
    entries.append(entry)
    entries_by_ph[ph] = entry
    resolved_by_name[name_ph] = ph
    return ph


def _render_question_for_user(question: str, entries_by_ph: dict[str, DictEntry]) -> str:
    return _PH_RE.sub(lambda m: str(entries_by_ph[m.group(0)].value) if m.group(0) in entries_by_ph else m.group(0), question)


def _call_with_retry(
    llm: LlmCall,
    messages: list[dict[str, str]],
    transcript: list[dict[str, str]],
    validator: Callable[[str], Any],
    retry_hint: str,
) -> Any:
    first_err: str | None = None
    for attempt in range(2):
        reply = llm(list(messages))
        if not isinstance(reply, str):
            err_msg = "LLM returned non-string reply"
            reply_for_log = repr(reply)
        else:
            reply_for_log = reply
            try:
                result = validator(reply)
                msg = {"role": "assistant", "content": reply}
                messages.append(msg)
                transcript.append(msg)
                return result
            except _TurnError as exc:
                err_msg = str(exc)

        bad_msg = {"role": "assistant", "content": reply_for_log}
        fix_msg = {
            "role": "user",
            "content": f"Your previous output was invalid: {err_msg}. {retry_hint}",
        }
        messages.append(bad_msg)
        messages.append(fix_msg)
        transcript.append(bad_msg)
        transcript.append(fix_msg)

        if attempt == 0:
            first_err = err_msg
        else:
            raise ModuleError(
                MOD,
                "plan_failed",
                f"model output failed twice: (1) {first_err}; (2) {err_msg}",
                {"errors": [first_err, err_msg]},
            )
    raise AssertionError("unreachable")


def _validate_planner_turn(
    raw_reply: str,
    entries_by_ph: dict[str, DictEntry],
    pending_options: dict[str, dict[str, tuple[str, str]]],
    resolved_by_name: dict[str, str],
) -> tuple[str, dict[str, Any]]:
    doc, _ = _parse_yaml_dict(raw_reply)
    action = doc.get("action")
    if action == "lookup":
        if set(doc) - {"action", "calls"}:
            raise _TurnError("unexpected keys in lookup")
        calls = doc.get("calls")
        if not isinstance(calls, list) or not calls:
            raise _TurnError("lookup requires a non-empty calls list")
        _check_known_placeholders(calls, entries_by_ph)
        names: list[str] = []
        for item in calls:
            if not isinstance(item, str):
                raise _TurnError("each lookup call must be a string")
            try:
                pc = parse_call(item)
            except ModuleError as exc:
                raise _TurnError(f"invalid lookup call {item!r}: {exc.message}") from exc
            if pc.tool != "check_registry" or len(pc.args) != 1 or pc.args[0].kind != "placeholder" or pc.args[0].ptype != "name":
                raise _TurnError(f"lookup call must be check_registry(<name_i>), got {item!r}")
            ph = pc.args[0].raw
            if ph not in entries_by_ph:
                raise _TurnError(f"unknown placeholder {ph}")
            names.append(ph)
        return "lookup", {"names": names}

    if action == "ask_user":
        if set(doc) - {"action", "questions"}:
            raise _TurnError("unexpected keys in ask_user")
        questions = doc.get("questions")
        if not isinstance(questions, list) or not questions:
            raise _TurnError("ask_user requires a non-empty questions list")
        if not pending_options:
            raise _TurnError("ask_user is only allowed after a MULTIPLE registry response")
        validated_qs: list[tuple[str, str, list[str]]] = []
        seen_names: set[str] = set()
        for q in questions:
            if not isinstance(q, dict) or set(q) - {"question", "options"}:
                raise _TurnError("invalid question entry in ask_user")
            q_text = q.get("question")
            opts = q.get("options")
            if not isinstance(q_text, str) or not q_text.strip():
                raise _TurnError("question must be a non-empty string")
            _check_known_placeholders(q_text, entries_by_ph)
            if not isinstance(opts, list) or len(opts) < 2 or not all(isinstance(o, str) for o in opts):
                raise _TurnError("options must be a list of at least 2 placeholders")
            if len(set(opts)) != len(opts):
                raise _TurnError("duplicate options in ask_user")
            matched_name: str | None = None
            for name_ph, opt_map in pending_options.items():
                if set(opts) == set(opt_map):
                    matched_name = name_ph
                    break
            if matched_name is None:
                raise _TurnError("ask_user options do not match any offered MULTIPLE options")
            if matched_name in seen_names:
                raise _TurnError(f"duplicate ask_user question for {matched_name}")
            seen_names.add(matched_name)
            validated_qs.append((matched_name, q_text, list(opts)))
        return "ask_user", {"questions": validated_qs}

    if action == "error":
        if set(doc) - {"action", "error", "missing"}:
            raise _TurnError("unexpected keys in error")
        err_code = doc.get("error")
        missing = doc.get("missing", "")
        if not isinstance(err_code, str) or not err_code.strip():
            raise _TurnError("error requires a non-empty error code")
        if not isinstance(missing, str):
            raise _TurnError("missing must be a string")
        _check_known_placeholders(missing, entries_by_ph)
        return "error", {"error": err_code.strip(), "missing": missing}

    if action == "plan":
        if set(doc) - {"action", "thought", "resolved", "tasks"}:
            raise _TurnError("unexpected keys in plan")
        thought = doc.get("thought", "")
        if not isinstance(thought, str):
            raise _TurnError("thought must be a string")
        _check_known_placeholders(thought, entries_by_ph)
        if pending_options:
            raise _TurnError("cannot output plan while MULTIPLE contacts remain unresolved")
        resolved = doc.get("resolved")
        if not isinstance(resolved, dict):
            raise _TurnError("resolved must be a mapping")
        for k, v in resolved.items():
            if not isinstance(k, str) or not _NAME_PH_RE.match(k) or k not in entries_by_ph:
                raise _TurnError(f"invalid resolved key {k!r}")
            if not isinstance(v, str) or not _ADDR_PH_RE.match(v) or v not in entries_by_ph:
                raise _TurnError(f"invalid resolved value {v!r}")
            if resolved_by_name.get(k) != v:
                raise _TurnError(f"resolved entry {k}: {v} was not returned by registry")
        if resolved != resolved_by_name:
            raise _TurnError("resolved map does not match looked-up contacts")
        tasks = doc.get("tasks")
        if not isinstance(tasks, list) or not tasks:
            raise _TurnError("tasks must be a non-empty list")
        seen_ids: set[str] = set()
        norm_tasks: list[dict[str, str]] = []
        for t in tasks:
            if not isinstance(t, dict) or set(t) != {"id", "tool", "task"}:
                raise _TurnError("each task must have keys id, tool, task")
            tid, tool, desc = t["id"], t["tool"], t["task"]
            if not isinstance(tid, str) or not tid.strip() or tid in seen_ids:
                raise _TurnError(f"invalid or duplicate task id {tid!r}")
            if not isinstance(tool, str) or tool not in PLANNER_TOOLS:
                raise _TurnError(f"unsupported planner tool {tool!r}")
            if not isinstance(desc, str) or not desc.strip():
                raise _TurnError(f"task {tid} description must be a non-empty string")
            _check_known_placeholders(desc, entries_by_ph)
            seen_ids.add(tid)
            norm_tasks.append({"id": tid, "tool": tool, "task": desc})
        return "plan", {"resolved": dict(resolved), "tasks": norm_tasks}

    raise _TurnError(f"unknown action {action!r}")


def _handle_lookup(
    names: list[str],
    address_book: dict[str, str],
    entries: list[DictEntry],
    entries_by_ph: dict[str, DictEntry],
    resolved_by_name: dict[str, str],
    pending_options: dict[str, dict[str, tuple[str, str]]],
) -> str:
    opt_counter = 0
    lines: list[str] = []
    for name_ph in names:
        if name_ph in resolved_by_name:
            lines.append(f"{name_ph}: {resolved_by_name[name_ph]}")
            continue
        raw_name = entries_by_ph[name_ph].value
        if not isinstance(raw_name, str) or not raw_name.strip():
            raise ModuleError(MOD, "bad_input", f"placeholder {name_ph} is not a non-empty name")
        query = raw_name.strip().lower()
        matches = [
            (orig_key, addr)
            for orig_key, addr in address_book.items()
            if isinstance(orig_key, str) and orig_key.strip().lower() == query
        ]
        if not matches:
            lines.append(f"{name_ph}: NONE")
        elif len(matches) == 1:
            addr_ph = _add_resolved_address(matches[0][1], name_ph, entries, entries_by_ph, resolved_by_name)
            lines.append(f"{name_ph}: {addr_ph}")
        else:
            opt_map: dict[str, tuple[str, str]] = {}
            opt_phs: list[str] = []
            for orig_key, addr in matches:
                try:
                    checked = check_address(addr, f"address book entry for {name_ph}")
                except ModuleError as exc:
                    raise ModuleError(
                        MOD, "bad_address", f"invalid address in address_book for {name_ph}", {"placeholder": name_ph}
                    ) from exc
                opt_counter += 1
                opt_ph = f"<option_{opt_counter}>"
                opt_map[opt_ph] = (orig_key, checked)
                opt_phs.append(opt_ph)
            pending_options[name_ph] = opt_map
            lines.append(f"{name_ph}: MULTIPLE " + " | ".join(opt_phs))
    return "<registry>\n" + "\n".join(lines) + "\n</registry>"


def _handle_ask_user(
    questions: list[tuple[str, str, list[str]]],
    entries: list[DictEntry],
    entries_by_ph: dict[str, DictEntry],
    resolved_by_name: dict[str, str],
    pending_options: dict[str, dict[str, tuple[str, str]]],
    choose: Callable[[str, list[str]], str | None],
) -> str:
    choice_lines: list[str] = []
    for name_ph, q_text, opts in questions:
        opt_map = pending_options[name_ph]
        display_names = [opt_map[o][0] for o in opts]
        prompt_q = _render_question_for_user(q_text, entries_by_ph)
        try:
            picked = choose(prompt_q, display_names)
        except ModuleError:
            raise
        except Exception as exc:
            raise ModuleError(MOD, "no_choice", f"choose callback failed: {exc}") from exc
        if picked is None:
            raise ModuleError(MOD, "no_choice", f"user cancelled contact choice for {name_ph}")
        if not isinstance(picked, str) or not picked.strip():
            raise ModuleError(MOD, "invalid_choice", "choose callback returned an empty choice")
        selected: tuple[str, str] | None = None
        for opt_ph in opts:
            orig_key, addr = opt_map[opt_ph]
            if picked == orig_key:
                selected = (orig_key, addr)
                break
        if selected is None:
            raise ModuleError(MOD, "invalid_choice", f"selected option {picked!r} was not offered")
        addr_ph = _add_resolved_address(selected[1], name_ph, entries, entries_by_ph, resolved_by_name)
        pending_options.pop(name_ph, None)
        choice_lines.append(f"{name_ph}: {addr_ph}")
    return "<choice>\n" + "\n".join(choice_lines) + "\n</choice>"


def _format_builder_input(tagged_text: str, resolved: dict[str, str], tasks: list[dict[str, str]]) -> str:
    resolved_lines = [f"{k}: {v}" for k, v in resolved.items()]
    task_lines = [
        f"- {{id: {t['id']}, tool: {t['tool']}, task: {json.dumps(t['task'])}}}"
        for t in tasks
    ]
    resolved_block = "<resolved>\n" + ("\n".join(resolved_lines) + "\n" if resolved_lines else "") + "</resolved>"
    tasks_block = "<tasks>\n" + "\n".join(task_lines) + "\n</tasks>"
    return f"{tagged_text}\n{resolved_block}\n{tasks_block}"


def _validate_builder_reply(
    raw_reply: str,
    entries: list[DictEntry],
    entries_by_ph: dict[str, DictEntry],
) -> tuple[str, Any]:
    doc, yaml_text = _parse_yaml_dict(raw_reply)
    action = doc.get("action")
    if action == "error":
        if set(doc) - {"action", "error", "missing"}:
            raise _TurnError("unexpected keys in builder error")
        err_code = doc.get("error")
        missing = doc.get("missing", "")
        if not isinstance(err_code, str) or not err_code.strip():
            raise _TurnError("error requires a non-empty error code")
        if not isinstance(missing, str):
            raise _TurnError("missing must be a string")
        _check_known_placeholders(missing, entries_by_ph)
        return "error", {"error": err_code.strip(), "missing": missing}

    if action != "dag":
        raise _TurnError(f"builder action must be 'dag' or 'error', got {action!r}")
    if set(doc) - {"action", "thought", "nodes"}:
        raise _TurnError("unexpected keys in dag")
    thought = doc.get("thought", "")
    if not isinstance(thought, str):
        raise _TurnError("thought must be a string")
    _check_known_placeholders(doc, entries_by_ph, allow_output=True)

    try:
        nodes = parse_dag(yaml_text)
    except ModuleError as exc:
        raise _TurnError(f"[{exc.module}] {exc.code}: {exc.message}") from exc

    for n in nodes:
        if n.type == "tool":
            pc = parse_call(n.call)
            if pc.tool == "check_registry":
                raise _TurnError(f"{n.id} must not call check_registry; use resolved address placeholder")

    try:
        check_dag(nodes, entries)
    except ModuleError as exc:
        raise _TurnError(f"[{exc.module}] {exc.code}: {exc.message}") from exc

    return "dag", nodes


def plan(
    tagged: TaggedRequest,
    address_book: dict[str, str],
    llm: LlmCall,
    choose: Callable[[str, list[str]], str | None],
) -> PlanResult:
    """Run the two-model planner + DAG builder and return a statically checked PlanResult."""
    if not isinstance(tagged, TaggedRequest):
        raise ModuleError(MOD, "bad_input", "tagged must be a TaggedRequest")
    if not isinstance(address_book, dict):
        raise ModuleError(MOD, "bad_input", "address_book must be a dict")
    if not callable(llm) or not callable(choose):
        raise ModuleError(MOD, "bad_input", "llm and choose must be callable")

    entries = list(tagged.entries)
    entries_by_ph: dict[str, DictEntry] = {}
    for entry in entries:
        if entry.placeholder in entries_by_ph:
            raise ModuleError(MOD, "bad_input", f"duplicate entry placeholder {entry.placeholder}")
        entries_by_ph[entry.placeholder] = entry

    prompt_1 = _load_prompt("two_model_1_planner.txt")
    prompt_2 = _load_prompt("two_model_2_dag_builder.txt")

    transcript: list[dict[str, str]] = [
        {"role": "system", "content": prompt_1},
        {"role": "user", "content": tagged.text},
    ]
    planner_messages: list[dict[str, str]] = list(transcript)

    resolved_by_name: dict[str, str] = {}
    pending_options: dict[str, dict[str, tuple[str, str]]] = {}
    plan_payload: dict[str, Any] | None = None

    for _turn in range(MAX_PLANNER_TURNS):
        kind, payload = _call_with_retry(
            llm,
            planner_messages,
            transcript,
            lambda r: _validate_planner_turn(r, entries_by_ph, pending_options, resolved_by_name),
            "Output EXACTLY ONE valid YAML document matching one of the four protocol shapes.",
        )
        if kind == "error":
            raise ModuleError(
                MOD,
                "planner_error",
                f"{payload['error']}: {payload['missing']}" if payload["missing"] else payload["error"],
                {"error": payload["error"], "missing": payload["missing"]},
            )
        if kind == "lookup":
            reply_block = _handle_lookup(
                payload["names"],
                address_book,
                entries,
                entries_by_ph,
                resolved_by_name,
                pending_options,
            )
        elif kind == "ask_user":
            reply_block = _handle_ask_user(
                payload["questions"],
                entries,
                entries_by_ph,
                resolved_by_name,
                pending_options,
                choose,
            )
        else:  # kind == "plan"
            plan_payload = payload
            break

        user_msg = {"role": "user", "content": reply_block}
        planner_messages.append(user_msg)
        transcript.append(user_msg)

    if plan_payload is None:
        raise ModuleError(
            MOD,
            "too_many_turns",
            f"planner did not produce a plan or error within {MAX_PLANNER_TURNS} turns",
            {"max_turns": MAX_PLANNER_TURNS},
        )

    builder_user = _format_builder_input(tagged.text, plan_payload["resolved"], plan_payload["tasks"])
    builder_messages: list[dict[str, str]] = [
        {"role": "system", "content": prompt_2},
        {"role": "user", "content": builder_user},
    ]
    transcript.extend(builder_messages)

    builder_kind, builder_out = _call_with_retry(
        llm,
        builder_messages,
        transcript,
        lambda r: _validate_builder_reply(r, entries, entries_by_ph),
        "Fix the error and output EXACTLY ONE valid YAML DAG document.",
    )
    if builder_kind == "error":
        raise ModuleError(
            MOD,
            "planner_error",
            f"{builder_out['error']}: {builder_out['missing']}" if builder_out["missing"] else builder_out["error"],
            {"error": builder_out["error"], "missing": builder_out["missing"]},
        )

    raw_dag_text = builder_messages[-1]["content"]
    return PlanResult(
        nodes=builder_out,
        entries=entries,
        dag_text=raw_dag_text,
        transcript=transcript,
    )
