"""Interactive app session loop, settings loader, and bridge-backed callbacks.

Purpose:
    Load and validate app_settings.json (reusing access_layer.runner's RPC,
    address-book, and policy loaders), enforce API-key environment variable
    rules without leaking secrets, and run an infinite prompt-by-prompt loop
    bridging user prompts, planner turns, DAG checks, and wallet approvals
    entirely on the browser page.

Inputs / Outputs:
    - load_settings(path) -> AppSettings
    - AppSession(bridge=..., tagger=..., planner=..., llm=..., rpc=...,
      address_book=..., policy=...) -> run_once() / run_forever()

Failure codes (ModuleError with module="app"):
    - bad_settings: missing, unreadable, malformed, or schema-invalid settings JSON.
    - key_in_settings_file: an API key or secret field was placed inside settings JSON.
    - missing_api_key: non-loopback LLM base_url without a populated API key env var.
    - chain_mismatch: wallet chain_id does not match local RPC eth_chainId.
    - stopped: user abandoned the active run via stop message.
    - wallet_changed: wallet account or chain_id changed during an active run.
    - run_cancelled: run cancelled without a detailed error record.
    - internal_error: unexpected non-ModuleError exception during a run.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from decimal import Decimal
import json
import logging
import os
from pathlib import Path
import re
from typing import Any, Callable, Optional
from urllib.parse import urlsplit
import uuid

from ..core import ModuleError, PolicyConfig, RpcClient, SignRequest, ToolContext, default_token_list
from ..core.abi import check_address
from ..core.tokens import format_amount
from ..dag import Node, RunReport, check_dag, parse_call, run_dag
from ..policy import AutoApprover
from ..runner import (
    check_rpc_chain_id,
    load_address_book_file,
    load_policy_file,
    validate_local_rpc_url,
)

MOD = "app"
log = logging.getLogger("access_layer.app")

_LOOPBACK_HOSTS = frozenset({"127.0.0.1", "localhost", "::1"})
_SETTINGS_KEYS = frozenset({"rpc", "address_book", "policy", "llm"})
_LLM_KEYS = frozenset({"base_url", "model", "api_key_env"})
_FORBIDDEN_KEY_NAMES = frozenset(
    {
        "api_key",
        "apikey",
        "key",
        "secret",
        "secret_key",
        "openai_api_key",
        "llm_api_key",
        "token",
        "access_token",
        "auth_token",
        "password",
    }
)
_ENV_NAME_RE = re.compile(r"^[A-Za-z_][A-Za-z0-9_]*$")
_SIGN_TOOLS = frozenset({"send", "swap", "swap_and_send", "approve", "permit"})


def _err(code: str, message: str, **details: Any) -> ModuleError:
    return ModuleError(MOD, code, message, details)


def _scrub(text: str, secrets: tuple[str, ...]) -> str:
    out = text
    for secret in secrets:
        if secret:
            out = out.replace(secret, "[REDACTED]")
    return out


def _is_loopback_url(url: str) -> bool:
    try:
        parsed = urlsplit(url)
    except ValueError:
        return False
    host = (parsed.hostname or "").lower()
    return host in _LOOPBACK_HOSTS


def _scan_for_secret_keys(obj: Any) -> None:
    if isinstance(obj, dict):
        for k, v in obj.items():
            if isinstance(k, str) and k.strip().lower() in _FORBIDDEN_KEY_NAMES:
                raise _err(
                    "key_in_settings_file",
                    f"forbidden secret key {k!r} found in settings file; use api_key_env instead",
                    field=k,
                )
            _scan_for_secret_keys(v)
    elif isinstance(obj, list):
        for item in obj:
            _scan_for_secret_keys(item)


def _resolve_rel_path(settings_dir: Path, raw: str) -> Path:
    p = Path(raw)
    if p.is_absolute():
        return p
    rel_to_settings = settings_dir / p
    if rel_to_settings.exists():
        return rel_to_settings
    if p.exists():
        return p
    return rel_to_settings


def _json_safe(value: Any) -> Any:
    if isinstance(value, Decimal):
        return format_amount(value)
    if isinstance(value, dict):
        return {str(k): _json_safe(v) for k, v in value.items()}
    if isinstance(value, (list, tuple)):
        return [_json_safe(v) for v in value]
    if value is None or isinstance(value, (str, int, float, bool)):
        return value
    return str(value)


@dataclass(frozen=True)
class LlmSettings:
    """Validated LLM endpoint settings (excluding the secret key itself)."""

    base_url: str
    model: str
    api_key_env: Optional[str] = None


@dataclass(frozen=True)
class AppSettings:
    """Validated application settings loaded from app_settings.json."""

    rpc: str
    address_book: dict[str, str]
    policy: PolicyConfig
    llm: LlmSettings
    api_key: Optional[str] = field(default=None, repr=False)

    def __repr__(self) -> str:
        key_state = "<set>" if self.api_key else "<unset>"
        return (
            f"AppSettings(rpc={self.rpc!r}, address_book_count={len(self.address_book)}, "
            f"llm={self.llm!r}, api_key={key_state})"
        )


def load_settings(path: str | Path) -> AppSettings:
    """Load and validate app_settings.json, reading any API key strictly from os.environ."""
    p = Path(path)
    try:
        raw_text = p.read_text(encoding="utf-8")
    except (OSError, UnicodeError) as exc:
        raise _err("bad_settings", f"cannot read settings file {p}: {exc}", file=str(p)) from exc
    try:
        data = json.loads(raw_text)
    except json.JSONDecodeError as exc:
        raise _err("bad_settings", f"invalid JSON in settings file {p}: {exc}", file=str(p)) from exc
    if not isinstance(data, dict):
        raise _err("bad_settings", f"settings file {p} must contain a JSON object", file=str(p))

    _scan_for_secret_keys(data)

    extra = set(data) - _SETTINGS_KEYS
    if extra:
        raise _err("bad_settings", f"unknown settings fields: {sorted(extra)}", unknown_fields=sorted(extra))
    missing = _SETTINGS_KEYS - set(data)
    if missing:
        raise _err("bad_settings", f"missing required settings fields: {sorted(missing)}", missing=sorted(missing))

    rpc_url = validate_local_rpc_url(data["rpc"])

    ab_raw = data["address_book"]
    pol_raw = data["policy"]
    if not isinstance(ab_raw, str) or not ab_raw.strip():
        raise _err("bad_settings", "address_book must be a non-empty path string")
    if not isinstance(pol_raw, str) or not pol_raw.strip():
        raise _err("bad_settings", "policy must be a non-empty path string")

    settings_dir = p.resolve().parent
    address_book = load_address_book_file(_resolve_rel_path(settings_dir, ab_raw))
    policy = load_policy_file(_resolve_rel_path(settings_dir, pol_raw))

    llm_raw = data["llm"]
    if not isinstance(llm_raw, dict):
        raise _err("bad_settings", "llm settings must be a JSON object")
    llm_extra = set(llm_raw) - _LLM_KEYS
    if llm_extra:
        raise _err("bad_settings", f"unknown llm fields: {sorted(llm_extra)}", unknown_fields=sorted(llm_extra))

    base_url = llm_raw.get("base_url")
    model = llm_raw.get("model")
    if not isinstance(base_url, str) or not base_url.strip():
        raise _err("bad_settings", "llm.base_url must be a non-empty string")
    if not isinstance(model, str) or not model.strip():
        raise _err("bad_settings", "llm.model must be a non-empty string")

    raw_env = llm_raw.get("api_key_env")
    env_name: Optional[str] = None
    if raw_env is not None:
        if not isinstance(raw_env, str):
            raise _err("bad_settings", "llm.api_key_env must be a string")
        stripped_env = raw_env.strip()
        if stripped_env:
            if not _ENV_NAME_RE.fullmatch(stripped_env):
                raise _err(
                    "key_in_settings_file",
                    "llm.api_key_env must be an environment variable name, not a secret key",
                )
            env_name = stripped_env

    api_key: Optional[str] = None
    if env_name is not None:
        val = os.environ.get(env_name, "").strip()
        api_key = val or None

    if not _is_loopback_url(base_url) and api_key is None:
        raise _err(
            "missing_api_key",
            f"API key environment variable {env_name or '<unset>'!r} is not set for non-loopback LLM URL",
            api_key_env=env_name or "",
        )

    return AppSettings(
        rpc=rpc_url,
        address_book=address_book,
        policy=policy,
        llm=LlmSettings(base_url=base_url.strip(), model=model.strip(), api_key_env=env_name),
        api_key=api_key,
    )


def _node_tools(nodes: list[Node]) -> dict[str, str]:
    out: dict[str, str] = {}
    for node in nodes:
        try:
            out[node.id] = parse_call(node.call).tool
        except ModuleError:
            out[node.id] = node.type
    return out


def _map_errors_by_step(report: RunReport) -> dict[str, dict[str, Any]]:
    by_step: dict[str, dict[str, Any]] = {}
    unassigned: list[dict[str, Any]] = []
    for err in report.errors:
        details = err.get("details")
        nid = details.get("node_id") if isinstance(details, dict) else None
        if isinstance(nid, str) and nid:
            by_step[nid] = err
        else:
            unassigned.append(err)
    if unassigned:
        failed_steps = [
            sid for sid in report.order if report.status.get(sid) in ("failed", "denied") and sid not in by_step
        ]
        for err, sid in zip(unassigned, failed_steps):
            by_step[sid] = err
    return by_step


class AppSession:
    """Runs the interactive prompt -> plan -> check -> execute loop over the bridge."""

    def __init__(
        self,
        *,
        bridge: Any,
        tagger: Callable[[str, dict[str, str]], Any],
        planner: Callable[[Any, dict[str, str], Any, Callable[[str, list[str]], Optional[str]]], Any],
        llm: Any,
        rpc: RpcClient,
        address_book: dict[str, str],
        policy: PolicyConfig,
        connect_timeout: float = 300.0,
        run_id_factory: Optional[Callable[[], str]] = None,
        write_line: Optional[Callable[[str], None]] = None,
        secret_values: tuple[str, ...] = (),
    ) -> None:
        self.bridge = bridge
        self.tagger = tagger
        self.planner = planner
        self.llm = llm
        self.rpc = rpc
        self.address_book = dict(address_book)
        self.policy = policy
        self.connect_timeout = connect_timeout
        self._run_id_factory = run_id_factory or (lambda: f"run-{uuid.uuid4().hex[:12]}")
        self._write = write_line or print
        self._secret_values = tuple(s for s in secret_values if s)
        self._auto_approver = AutoApprover(policy)

    def start(self) -> str:
        """Verify local RPC, start the bridge, print the page URL, and wait for hello."""
        rpc_chain_id = check_rpc_chain_id(self.rpc)
        self.bridge.start()
        url = self.bridge.page_url()
        self._write(f"Open wallet bridge page: {url}")
        self._write(f"Waiting up to {self.connect_timeout:g}s for wallet hello (RPC chain_id={rpc_chain_id})...")
        account = self.bridge.wait_connected(timeout=self.connect_timeout)
        self._write(f"Wallet connected: {account} (chain_id={self.bridge.chain_id})")
        return account

    def stop(self) -> None:
        self.bridge.stop()

    def _check_cancelled(self, run_id: str) -> None:
        reason = self.bridge.cancel_reason(run_id)
        if reason is not None:
            code, message = reason
            raise _err(code, message, run_id=run_id)

    def _log_transcript(self, run_id: str, transcript: Any) -> None:
        if not isinstance(transcript, list):
            return
        log.info("Run %s planner transcript (%d messages):", run_id, len(transcript))
        for idx, msg in enumerate(transcript, 1):
            if isinstance(msg, dict):
                role = str(msg.get("role", "?"))
                content = _scrub(str(msg.get("content", "")), self._secret_values)
                log.info("  [%s #%d %s] %s", run_id, idx, role, content)
            else:
                log.info("  [%s #%d] %s", run_id, idx, _scrub(str(msg), self._secret_values))

    def _emit_report_nodes(self, run_id: str, report: RunReport) -> None:
        errors_by_step = _map_errors_by_step(report)
        ordered = list(report.order) + [sid for sid in report.status if sid not in report.order]
        for sid in ordered:
            status = report.status.get(sid, "unknown")
            err = errors_by_step.get(sid)
            if err is not None:
                detail: dict[str, Any] = {
                    "id": sid,
                    "status": status,
                    "error": _scrub(f"{err['module']}.{err['code']}: {err['message']}", self._secret_values),
                }
            elif status == "stray":
                detail = {"id": sid, "status": status, "output": None}
            else:
                detail = {
                    "id": sid,
                    "status": status,
                    "output": _json_safe(report.outputs.get(sid)),
                }
            self.bridge.send_status(run_id, "running", detail)

    def _build_done_detail(self, run_id: str, nodes: list[Node], report: RunReport) -> dict[str, Any]:
        tool_by_id = _node_tools(nodes)
        errors_by_step = _map_errors_by_step(report)
        rows: list[dict[str, Any]] = []
        for sid, status in report.status.items():
            tname = "approve" if sid.endswith(".approve") else tool_by_id.get(sid, "?")
            err = errors_by_step.get(sid)
            row: dict[str, Any] = {
                "id": sid,
                "tool": tname,
                "status": status,
                "auto_approved": sid in report.auto_approved,
            }
            if err is not None:
                row["error"] = _scrub(f"{err['module']}.{err['code']}: {err['message']}", self._secret_values)
            elif sid in report.outputs:
                row["output"] = _json_safe(report.outputs[sid])
            rows.append(row)
        return {"run_id": run_id, "rows": rows}

    def run_once(self, timeout: Optional[float] = None) -> str:
        """Wait for one prompt from the page and execute it end-to-end."""
        prompt = self.bridge.next_prompt(timeout=timeout)
        run_id = self._run_id_factory()
        self.bridge.begin_run(run_id, account=prompt.account, chain_id=prompt.chain_id)
        try:
            self._execute_prompt(run_id, prompt)
        except ModuleError as exc:
            reason = self.bridge.cancel_reason(run_id)
            if reason is not None:
                code, msg = reason
                detail = {"module": MOD, "code": code, "message": _scrub(msg, self._secret_values)}
            else:
                detail = {
                    "module": exc.module,
                    "code": exc.code,
                    "message": _scrub(exc.message, self._secret_values),
                }
            self.bridge.send_status(run_id, "error", detail)
        except Exception as exc:  # noqa: BLE001
            reason = self.bridge.cancel_reason(run_id)
            if reason is not None:
                code, msg = reason
                detail = {"module": MOD, "code": code, "message": _scrub(msg, self._secret_values)}
            else:
                detail = {
                    "module": MOD,
                    "code": "internal_error",
                    "message": _scrub(str(exc), self._secret_values),
                }
            self.bridge.send_status(run_id, "error", detail)
        finally:
            try:
                self.bridge.forget_run(run_id)
            finally:
                self.bridge.end_run(run_id)
        return run_id

    def _execute_prompt(self, run_id: str, prompt: Any) -> None:
        self._check_cancelled(run_id)
        account = check_address(prompt.account, "wallet account")
        rpc_chain_id = check_rpc_chain_id(self.rpc)
        if prompt.chain_id != rpc_chain_id:
            raise _err(
                "chain_mismatch",
                f"wallet chain_id {prompt.chain_id} does not match RPC chain_id {rpc_chain_id}",
                wallet_chain_id=prompt.chain_id,
                rpc_chain_id=rpc_chain_id,
            )

        self.bridge.send_status(run_id, "tagging", {})
        tagged = self.tagger(prompt.text, self.address_book)
        self._check_cancelled(run_id)

        self.bridge.send_status(run_id, "planning", {})

        def _plan_choose(question: str, options: list[str]) -> Optional[str]:
            self._check_cancelled(run_id)
            ans = self.bridge.ask_question(run_id, question, options)
            self._check_cancelled(run_id)
            return ans

        plan_res = self.planner(tagged, self.address_book, self.llm, _plan_choose)
        self._log_transcript(run_id, getattr(plan_res, "transcript", []))
        self._check_cancelled(run_id)

        dag_nodes = [
            {"id": n.id, "type": n.type, "call": n.call, "parents": list(n.parents)}
            for n in plan_res.nodes
        ]
        self.bridge.send_status(run_id, "planning", {"nodes": dag_nodes})

        self.bridge.send_status(run_id, "checking", {})
        check_dag(plan_res.nodes, plan_res.entries, enabled_tools=self.policy.enabled_tools)
        self._check_cancelled(run_id)

        self.bridge.send_status(run_id, "running", {})

        def _ask_user(question: str) -> str:
            self._check_cancelled(run_id)
            ans = self.bridge.ask_question(run_id, question, ["yes", "no"])
            self._check_cancelled(run_id)
            return ans if ans is not None else ""

        def _preflight_choose(name: str, candidates: list[tuple[str, str]]) -> Optional[str]:
            self._check_cancelled(run_id)
            pool = candidates if candidates else list(self.address_book.items())
            if not pool:
                return None
            options = [f"{label} ({addr})" for label, addr in pool]
            opt_map = {f"{label} ({addr})": label for label, addr in pool}
            prompt_text = (
                f"Select contact for {name!r}:" if candidates else f"No match for {name!r}; choose a contact:"
            )
            picked = self.bridge.ask_question(run_id, prompt_text, options)
            self._check_cancelled(run_id)
            return opt_map.get(picked) if picked is not None else None

        def _approve_noop(node: Node, summary: dict[str, Any], sign_request: SignRequest) -> bool:
            return True

        def _submit(step_id: str, sign_request: SignRequest) -> dict[str, Any]:
            self._check_cancelled(run_id)
            receipt = self.bridge.submit(run_id, step_id, sign_request)
            self._check_cancelled(run_id)
            st = receipt.get("status") if isinstance(receipt, dict) else "error"
            if st == "success":
                self.bridge.send_status(
                    run_id,
                    "running",
                    {"id": step_id, "status": "submitted", "output": {"hash": receipt.get("hash"), "status": st}},
                )
            else:
                err_msg = receipt.get("error") if isinstance(receipt, dict) else None
                self.bridge.send_status(
                    run_id,
                    "running",
                    {"id": step_id, "status": str(st or "error"), "error": str(err_msg or f"status={st}")},
                )
            return receipt

        ctx = ToolContext(
            rpc=self.rpc,
            chain_id=prompt.chain_id,
            account=account,
            tokens=default_token_list(),
            address_book=self.address_book,
            ask_user=_ask_user,
            run_id=run_id,
            policy=self.policy,
            config={"auto_approver": self._auto_approver},
        )
        report = run_dag(
            plan_res.nodes,
            plan_res.entries,
            ctx,
            approve=_approve_noop,
            submit=_submit,
            choose=_preflight_choose,
            verify_receipt=True,
            check=True,
        )
        self._check_cancelled(run_id)
        self._emit_report_nodes(run_id, report)

        if report.cancelled or report.errors:
            if report.errors:
                first = report.errors[0]
                raise ModuleError(
                    str(first.get("module", MOD)),
                    str(first.get("code", "run_cancelled")),
                    str(first.get("message", "run cancelled")),
                    first.get("details") if isinstance(first.get("details"), dict) else None,
                )
            raise _err(report.cancel_reason or "run_cancelled", "run cancelled", run_id=run_id)

        self.bridge.send_status(run_id, "done", self._build_done_detail(run_id, plan_res.nodes, report))

    def run_forever(self) -> None:
        """Process incoming prompts one at a time until stopped."""
        try:
            while True:
                try:
                    self.run_once()
                except ModuleError as exc:
                    if exc.module == "bridge" and exc.code == "stopped":
                        break
                    raise
        finally:
            self.stop()
