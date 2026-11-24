"""Tests for Fix F1: zk-API (Open Anonymity) second cloud model path."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any
from unittest.mock import MagicMock

import pytest

from access_layer.app.session import (
    AppSession,
    ModelOption,
    _RecordedLlm,
    load_settings,
)
from access_layer.bridge import BridgePrompt
from access_layer.core import ModuleError, PolicyConfig
from access_layer.front import PlanResult, TaggedRequest, tag_request

REPO_ROOT = Path(__file__).resolve().parent.parent
ACCOUNT = "0x1111111111111111111111111111111111111111"
ALICE = "0x2222222222222222222222222222222222222222"


class _FakeRpc:
    def __init__(self, chain_id: int = 31337) -> None:
        self.chain_id = chain_id
        self.calls: list[tuple[str, list[Any]]] = []

    def call(self, method: str, params: list[Any]) -> Any:
        self.calls.append((method, list(params)))
        if method == "eth_chainId":
            return hex(self.chain_id)
        if method == "eth_getBalance":
            return hex(10 * 10**18)
        return "0x0"


class _FakeBridge:
    def __init__(self, prompts: list[BridgePrompt], *, answers: list[str] | None = None) -> None:
        self._prompts = list(prompts)
        self._answers = list(answers or [])
        self.statuses: list[tuple[str, str, dict[str, Any]]] = []
        self.questions: list[tuple[str, str, list[str]]] = []
        self.provider_options: dict[str, Any] | None = None
        self.cloud_reader_available: bool | None = None
        self.active_run_id: str | None = None
        self.error_record: dict[str, Any] | None = None

    def set_cloud_reader_available(self, available: bool) -> None:
        self.cloud_reader_available = available

    def set_provider_options(self, **kwargs: Any) -> None:
        self.provider_options = kwargs

    def start(self) -> None:
        pass

    def stop(self) -> None:
        pass

    def page_url(self) -> str:
        return "http://127.0.0.1:8765/test"

    def wait_connected(self, timeout: float = 300.0) -> str:
        return ACCOUNT

    @property
    def chain_id(self) -> int:
        return 31337

    def next_prompt(self, timeout: float = 86400.0) -> BridgePrompt:
        if self._prompts:
            p = self._prompts.pop(0)
            self.active_run_id = p.id
            return p
        raise TimeoutError("no more prompts")

    def cancel_reason(self, run_id: str) -> tuple[str, str] | None:
        return None

    def send_status(self, run_id: str, phase: str, detail: dict[str, Any] | None = None) -> None:
        self.statuses.append((run_id, phase, dict(detail or {})))
        if phase == "error":
            self.error_record = dict(detail or {})

    def ask_question(self, run_id: str, question: str, choices: list[str]) -> str:
        self.questions.append((run_id, question, list(choices)))
        if self._answers:
            return self._answers.pop(0)
        return choices[0]

    def begin_run(self, run_id: str, *, account: str, chain_id: int) -> None:
        pass

    def end_run(self, run_id: str) -> None:
        pass

    def forget_run(self, run_id: str) -> None:
        pass

    def submit(self, run_id: str, step_id: str, sign_request: Any) -> dict[str, Any]:
        return {"status": "success", "hash": "0x" + "ab" * 32, "receipt": {"status": "0x1"}}

    def send_run_done(self, run_id: str, report: Any) -> None:
        pass


def _write_settings(tmp_path: Path, data: dict[str, Any]) -> Path:
    p = tmp_path / "app_settings.json"
    p.write_text(json.dumps(data, indent=2), encoding="utf-8")
    return p


def _base_settings_data() -> dict[str, Any]:
    return {
        "address_book": str(REPO_ROOT / "examples" / "send_eth" / "address_book.json"),
        "policy": str(REPO_ROOT / "examples" / "send_eth" / "policy.json"),
        "rpc": "http://127.0.0.1:8545",
    }


def _install_oa(monkeypatch: pytest.MonkeyPatch) -> None:
    """Provide oa and oa_sdk.errors when the optional library is not installed.

    The seven zk-API tests that redeem a ticket import those modules. A stand-in
    keeps them green without oa-sdk; a real install is left untouched.
    """
    import sys
    import types

    need_oa = False
    need_errors = False
    try:
        import oa  # noqa: F401
    except ImportError:
        need_oa = True
    try:
        import oa_sdk.errors  # noqa: F401
    except ImportError:
        need_errors = True
    if not need_oa and not need_errors:
        return

    if need_errors:
        errors = types.ModuleType("oa_sdk.errors")

        class OAError(Exception):
            pass

        class OAHTTPError(OAError):
            def __init__(self, status: int = 0, message: str = "") -> None:
                super().__init__(message or str(status))
                self.status = status

        class InsufficientTicketsError(OAError):
            pass

        class TicketError(OAError):
            pass

        class TicketFormatError(OAError):
            pass

        class TicketUsedError(OAError):
            pass

        for cls in (
            OAError,
            OAHTTPError,
            InsufficientTicketsError,
            TicketError,
            TicketFormatError,
            TicketUsedError,
        ):
            setattr(errors, cls.__name__, cls)
        oa_sdk_mod = types.ModuleType("oa_sdk")
        oa_sdk_mod.errors = errors
        monkeypatch.setitem(sys.modules, "oa_sdk", oa_sdk_mod)
        monkeypatch.setitem(sys.modules, "oa_sdk.errors", errors)

    if need_oa:
        oa_mod = types.ModuleType("oa")

        def request_unlinkable_key(*args: Any, **kwargs: Any) -> dict[str, Any]:
            path = kwargs.get("ticket_file")
            if path is None and args:
                path = args[0]
            raw = Path(path).read_text(encoding="utf-8")
            json.loads(raw)
            return {"key": "oa-test-key", "expires_at_unix": 1795028400}

        oa_mod.request_unlinkable_key = request_unlinkable_key
        monkeypatch.setitem(sys.modules, "oa", oa_mod)


def _sample_tickets_json() -> dict[str, Any]:
    return {
        "data": {
            "tickets": {
                "active": [
                    {
                        "finalized_ticket": "tk_active_secret_001_AABBCCDDEEFF",
                        "status": "active",
                    },
                    {
                        "finalized_ticket": "tk_active_secret_002_112233445566",
                        "status": "active",
                    },
                ],
                "archived": [
                    {
                        "finalized_ticket": "tk_archived_secret_003_998877665544",
                        "status": "consumed",
                    }
                ],
            }
        }
    }


# =============================================================================
# 1. Settings validation tests
# =============================================================================


def test_zkapi_settings_valid_and_defaults(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    tickets_file = tmp_path / "tickets.json"
    tickets_file.write_text(json.dumps(_sample_tickets_json()), encoding="utf-8")
    monkeypatch.setenv("ZKAPI_TICKETS_FILE", str(tickets_file))

    data = _base_settings_data()
    data["model_options"] = [
        {
            "id": "local-gemma",
            "label": "Gemma Local",
            "kind": "local",
            "base_url": "http://127.0.0.1:8080/v1",
            "model": "local-model",
        },
        {
            "id": "zkapi-gemini",
            "label": "Gemini via zk-API",
            "kind": "zkapi",
            "base_url": "https://openrouter.ai/api/v1",
            "model": "google/gemini-2.0-flash",
        },
    ]

    settings = load_settings(_write_settings(tmp_path, data))
    assert len(settings.model_options) == 2
    zk_opt = next(o for o in settings.model_options if o.id == "zkapi-gemini")
    assert zk_opt.kind == "zkapi"
    assert zk_opt.tickets_env == "ZKAPI_TICKETS_FILE"
    assert zk_opt.timeout_seconds == 180
    assert settings.cloud_model_default == "zkapi-gemini"

    # Ticket strings must be in all_secrets and redacted from repr
    assert "tk_active_secret_001_AABBCCDDEEFF" in settings.all_secrets
    repr_str = repr(settings)
    assert "tk_active_secret_001_AABBCCDDEEFF" not in repr_str


def test_zkapi_settings_custom_tickets_env(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    tickets_file = tmp_path / "my_tickets.json"
    tickets_file.write_text(json.dumps(_sample_tickets_json()), encoding="utf-8")
    monkeypatch.setenv("CUSTOM_ZKAPI_TICKETS", str(tickets_file))

    data = _base_settings_data()
    data["model_options"] = [
        {
            "id": "local-gemma",
            "label": "Gemma Local",
            "kind": "local",
            "base_url": "http://127.0.0.1:8080/v1",
            "model": "local-model",
        },
        {
            "id": "zkapi-gemini",
            "label": "Gemini via zk-API",
            "kind": "zkapi",
            "base_url": "https://openrouter.ai/api/v1",
            "model": "google/gemini-2.0-flash",
            "tickets_env": "CUSTOM_ZKAPI_TICKETS",
            "timeout_seconds": 120,
        },
    ]

    settings = load_settings(_write_settings(tmp_path, data))
    zk_opt = next(o for o in settings.model_options if o.id == "zkapi-gemini")
    assert zk_opt.tickets_env == "CUSTOM_ZKAPI_TICKETS"
    assert zk_opt.timeout_seconds == 120
    assert "tk_active_secret_001_AABBCCDDEEFF" in settings.all_secrets


def test_zkapi_settings_rejects_unknown_fields(tmp_path: Path) -> None:
    data = _base_settings_data()
    data["model_options"] = [
        {
            "id": "local-gemma",
            "label": "Gemma Local",
            "kind": "local",
            "base_url": "http://127.0.0.1:8080/v1",
            "model": "local-model",
        },
        {
            "id": "zkapi-gemini",
            "label": "Gemini via zk-API",
            "kind": "zkapi",
            "base_url": "https://openrouter.ai/api/v1",
            "model": "google/gemini-2.0-flash",
            "unexpected_field": "disallowed",
        },
    ]
    with pytest.raises(ModuleError) as exc_info:
        load_settings(_write_settings(tmp_path, data))
    assert exc_info.value.code == "bad_settings"
    assert "unknown model_options[1] fields" in exc_info.value.message


def test_zkapi_settings_rejects_api_key_env_on_zkapi(tmp_path: Path) -> None:
    data = _base_settings_data()
    data["model_options"] = [
        {
            "id": "local-gemma",
            "label": "Gemma Local",
            "kind": "local",
            "base_url": "http://127.0.0.1:8080/v1",
            "model": "local-model",
        },
        {
            "id": "zkapi-gemini",
            "label": "Gemini via zk-API",
            "kind": "zkapi",
            "base_url": "https://openrouter.ai/api/v1",
            "model": "google/gemini-2.0-flash",
            "api_key_env": "SOME_KEY",
        },
    ]
    with pytest.raises(ModuleError) as exc_info:
        load_settings(_write_settings(tmp_path, data))
    assert exc_info.value.code == "bad_settings"


def test_zkapi_settings_rejects_tickets_env_on_local_or_cloud(tmp_path: Path) -> None:
    data = _base_settings_data()
    data["model_options"] = [
        {
            "id": "local-gemma",
            "label": "Gemma Local",
            "kind": "local",
            "base_url": "http://127.0.0.1:8080/v1",
            "model": "local-model",
            "tickets_env": "ZKAPI_TICKETS_FILE",
        }
    ]
    with pytest.raises(ModuleError) as exc_info:
        load_settings(_write_settings(tmp_path, data))
    assert exc_info.value.code == "bad_settings"


def test_zkapi_settings_rejects_secrets_or_paths_in_settings_file(tmp_path: Path) -> None:
    # 1. Secret field name like "tickets" or "ticket_file" directly in settings JSON
    data = _base_settings_data()
    data["model_options"] = [
        {
            "id": "local-gemma",
            "label": "Gemma Local",
            "kind": "local",
            "base_url": "http://127.0.0.1:8080/v1",
            "model": "local-model",
        },
        {
            "id": "zkapi-gemini",
            "label": "Gemini via zk-API",
            "kind": "zkapi",
            "base_url": "https://openrouter.ai/api/v1",
            "model": "google/gemini-2.0-flash",
            "ticket": "secret_ticket_123",
        },
    ]
    with pytest.raises(ModuleError) as exc1:
        load_settings(_write_settings(tmp_path, data))
    assert exc1.value.code == "key_in_settings_file"

    # 2. File path or raw ticket placed in tickets_env instead of env var name
    data2 = _base_settings_data()
    data2["model_options"] = [
        {
            "id": "local-gemma",
            "label": "Gemma Local",
            "kind": "local",
            "base_url": "http://127.0.0.1:8080/v1",
            "model": "local-model",
        },
        {
            "id": "zkapi-gemini",
            "label": "Gemini via zk-API",
            "kind": "zkapi",
            "base_url": "https://openrouter.ai/api/v1",
            "model": "google/gemini-2.0-flash",
            "tickets_env": "/path/to/tickets.json",
        },
    ]
    with pytest.raises(ModuleError) as exc2:
        load_settings(_write_settings(tmp_path, data2))
    assert exc2.value.code == "key_in_settings_file"


def test_zkapi_hello_message_does_not_leak_secrets(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    tickets_file = tmp_path / "tickets.json"
    tickets_file.write_text(json.dumps(_sample_tickets_json()), encoding="utf-8")
    monkeypatch.setenv("ZKAPI_TICKETS_FILE", str(tickets_file))

    data = _base_settings_data()
    data["model_options"] = [
        {
            "id": "local-gemma",
            "label": "Gemma Local",
            "kind": "local",
            "base_url": "http://127.0.0.1:8080/v1",
            "model": "local-model",
        },
        {
            "id": "zkapi-gemini",
            "label": "Gemini via zk-API",
            "kind": "zkapi",
            "base_url": "https://openrouter.ai/api/v1",
            "model": "google/gemini-2.0-flash",
        },
    ]
    settings = load_settings(_write_settings(tmp_path, data))

    bridge = _FakeBridge([])
    rpc = _FakeRpc(31337)
    session = AppSession(
        bridge=bridge,
        tagger=tag_request,
        planner=lambda *args, **kwargs: None,
        llm=lambda msgs: "",
        rpc=rpc,
        address_book={},
        policy=PolicyConfig(auto_approve_limit={}),
        model_options=settings.model_options,
        model_default=settings.model_default,
        cloud_model_default=settings.cloud_model_default,
        secret_values=settings.all_secrets,
    )

    opts = bridge.provider_options
    assert opts is not None
    assert "model_options" in opts
    model_opts = opts["model_options"]
    assert len(model_opts) == 2
    zk_entry = next(o for o in model_opts if o["id"] == "zkapi-gemini")
    assert zk_entry == {"id": "zkapi-gemini", "label": "Gemini via zk-API", "kind": "zkapi"}
    assert "tickets_env" not in zk_entry
    assert "base_url" not in zk_entry


# =============================================================================
# 2. Missing library / missing tickets / exhausted / unreachable refusal tests
# =============================================================================


def test_zkapi_missing_library_refusal(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    tickets_file = tmp_path / "tickets.json"
    tickets_file.write_text(json.dumps(_sample_tickets_json()), encoding="utf-8")
    monkeypatch.setenv("ZKAPI_TICKETS_FILE", str(tickets_file))

    # Simulate oa import failing
    import sys
    monkeypatch.setitem(sys.modules, "oa", None)

    data = _base_settings_data()
    data["model_options"] = [
        {
            "id": "local-gemma",
            "label": "Gemma Local",
            "kind": "local",
            "base_url": "http://127.0.0.1:8080/v1",
            "model": "local-model",
        },
        {
            "id": "zkapi-gemini",
            "label": "Gemini via zk-API",
            "kind": "zkapi",
            "base_url": "https://openrouter.ai/api/v1",
            "model": "google/gemini-2.0-flash",
        },
    ]
    settings = load_settings(_write_settings(tmp_path, data))

    prompt = BridgePrompt(
        id="run-zkapi-lib-err",
        text="send 1 ETH to Alice",
        account=ACCOUNT,
        chain_id=31337,
        attachments=[],
        cloud_model="zkapi-gemini",
    )
    bridge = _FakeBridge([prompt])
    rpc = _FakeRpc(31337)

    standard_llm_called = False

    def standard_llm(msgs: list[dict[str, str]]) -> str:
        nonlocal standard_llm_called
        standard_llm_called = True
        return ""

    def mock_planner(tagged: Any, book: Any, llm: Any, choose: Any, **kwargs: Any) -> Any:
        cloud_llm = kwargs.get("cloud_llm")
        assert cloud_llm is not None
        # Calling cloud_llm should trigger oa import and fail
        return cloud_llm([{"role": "user", "content": "plan"}])

    session = AppSession(
        bridge=bridge,
        tagger=tag_request,
        planner=mock_planner,
        llm=standard_llm,
        rpc=rpc,
        address_book={"Alice": ALICE},
        policy=PolicyConfig(auto_approve_limit={}),
        model_options=settings.model_options,
        model_default=settings.model_default,
        cloud_model_default=settings.cloud_model_default,
        secret_values=settings.all_secrets,
        cloud_threshold=1,
        cloud_planner_ask=False,
    )

    session.run_once()

    assert bridge.statuses[-1][1] == "error"
    err = bridge.statuses[-1][2]
    assert err["code"] == "zkapi_library_missing"
    assert "requirements-zkapi.txt" in err["message"]
    assert not standard_llm_called  # NO fallback to Gemini / standard key


def test_zkapi_missing_tickets_file_refusal(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    _install_oa(monkeypatch)
    # 1. Env var unset
    monkeypatch.delenv("ZKAPI_TICKETS_FILE", raising=False)

    data = _base_settings_data()
    data["model_options"] = [
        {
            "id": "local-gemma",
            "label": "Gemma Local",
            "kind": "local",
            "base_url": "http://127.0.0.1:8080/v1",
            "model": "local-model",
        },
        {
            "id": "zkapi-gemini",
            "label": "Gemini via zk-API",
            "kind": "zkapi",
            "base_url": "https://openrouter.ai/api/v1",
            "model": "google/gemini-2.0-flash",
        },
    ]
    settings = load_settings(_write_settings(tmp_path, data))

    prompt = BridgePrompt(
        id="run-zkapi-no-env",
        text="send 1 ETH to Alice",
        account=ACCOUNT,
        chain_id=31337,
        attachments=[],
        cloud_model="zkapi-gemini",
    )
    bridge = _FakeBridge([prompt])
    rpc = _FakeRpc(31337)

    standard_called = False

    def standard_llm(msgs: list[dict[str, str]]) -> str:
        nonlocal standard_called
        standard_called = True
        return ""

    def mock_planner(tagged: Any, book: Any, llm: Any, choose: Any, **kwargs: Any) -> Any:
        cloud_llm = kwargs.get("cloud_llm")
        return cloud_llm([{"role": "user", "content": "plan"}])

    session = AppSession(
        bridge=bridge,
        tagger=tag_request,
        planner=mock_planner,
        llm=standard_llm,
        rpc=rpc,
        address_book={"Alice": ALICE},
        policy=PolicyConfig(auto_approve_limit={}),
        model_options=settings.model_options,
        model_default=settings.model_default,
        cloud_model_default=settings.cloud_model_default,
        cloud_threshold=1,
        cloud_planner_ask=False,
    )

    session.run_once()

    assert bridge.statuses[-1][1] == "error"
    err = bridge.statuses[-1][2]
    assert err["code"] == "zkapi_tickets_missing"
    assert "ZKAPI_TICKETS_FILE" in err["message"]
    assert not standard_called  # NO fallback to Gemini / standard key


def test_zkapi_tickets_file_unreadable_refusal(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    _install_oa(monkeypatch)
    bad_file = tmp_path / "corrupt_tickets.json"
    bad_file.write_text("this is not json {{{", encoding="utf-8")
    monkeypatch.setenv("ZKAPI_TICKETS_FILE", str(bad_file))

    data = _base_settings_data()
    data["model_options"] = [
        {
            "id": "local-gemma",
            "label": "Gemma Local",
            "kind": "local",
            "base_url": "http://127.0.0.1:8080/v1",
            "model": "local-model",
        },
        {
            "id": "zkapi-gemini",
            "label": "Gemini via zk-API",
            "kind": "zkapi",
            "base_url": "https://openrouter.ai/api/v1",
            "model": "google/gemini-2.0-flash",
        },
    ]
    settings = load_settings(_write_settings(tmp_path, data))

    prompt = BridgePrompt(
        id="run-zkapi-bad-file",
        text="send 1 ETH to Alice",
        account=ACCOUNT,
        chain_id=31337,
        attachments=[],
        cloud_model="zkapi-gemini",
    )
    bridge = _FakeBridge([prompt])
    rpc = _FakeRpc(31337)

    standard_called = False

    def standard_llm(msgs: list[dict[str, str]]) -> str:
        nonlocal standard_called
        standard_called = True
        return ""

    def mock_planner(tagged: Any, book: Any, llm: Any, choose: Any, **kwargs: Any) -> Any:
        cloud_llm = kwargs.get("cloud_llm")
        return cloud_llm([{"role": "user", "content": "plan"}])

    session = AppSession(
        bridge=bridge,
        tagger=tag_request,
        planner=mock_planner,
        llm=standard_llm,
        rpc=rpc,
        address_book={"Alice": ALICE},
        policy=PolicyConfig(auto_approve_limit={}),
        model_options=settings.model_options,
        model_default=settings.model_default,
        cloud_model_default=settings.cloud_model_default,
        cloud_threshold=1,
        cloud_planner_ask=False,
    )

    session.run_once()

    assert bridge.statuses[-1][1] == "error"
    err = bridge.statuses[-1][2]
    assert err["code"] == "zkapi_tickets_unreadable"
    assert not standard_called


def test_zkapi_credits_exhausted_refusal(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    _install_oa(monkeypatch)
    tickets_file = tmp_path / "tickets.json"
    tickets_file.write_text(json.dumps(_sample_tickets_json()), encoding="utf-8")
    monkeypatch.setenv("ZKAPI_TICKETS_FILE", str(tickets_file))

    import oa
    from oa_sdk.errors import InsufficientTicketsError

    def fake_request_key(*args: Any, **kwargs: Any) -> Any:
        raise InsufficientTicketsError("Need 1 tickets, have 0 active")

    monkeypatch.setattr(oa, "request_unlinkable_key", fake_request_key)

    data = _base_settings_data()
    data["model_options"] = [
        {
            "id": "local-gemma",
            "label": "Gemma Local",
            "kind": "local",
            "base_url": "http://127.0.0.1:8080/v1",
            "model": "local-model",
        },
        {
            "id": "zkapi-gemini",
            "label": "Gemini via zk-API",
            "kind": "zkapi",
            "base_url": "https://openrouter.ai/api/v1",
            "model": "google/gemini-2.0-flash",
        },
    ]
    settings = load_settings(_write_settings(tmp_path, data))

    prompt = BridgePrompt(
        id="run-zkapi-exhausted",
        text="send 1 ETH to Alice",
        account=ACCOUNT,
        chain_id=31337,
        attachments=[],
        cloud_model="zkapi-gemini",
    )
    bridge = _FakeBridge([prompt])
    rpc = _FakeRpc(31337)

    standard_called = False

    def standard_llm(msgs: list[dict[str, str]]) -> str:
        nonlocal standard_called
        standard_called = True
        return ""

    def mock_planner(tagged: Any, book: Any, llm: Any, choose: Any, **kwargs: Any) -> Any:
        cloud_llm = kwargs.get("cloud_llm")
        return cloud_llm([{"role": "user", "content": "plan"}])

    session = AppSession(
        bridge=bridge,
        tagger=tag_request,
        planner=mock_planner,
        llm=standard_llm,
        rpc=rpc,
        address_book={"Alice": ALICE},
        policy=PolicyConfig(auto_approve_limit={}),
        model_options=settings.model_options,
        model_default=settings.model_default,
        cloud_model_default=settings.cloud_model_default,
        cloud_threshold=1,
        cloud_planner_ask=False,
    )

    session.run_once()

    assert bridge.statuses[-1][1] == "error"
    err = bridge.statuses[-1][2]
    assert err["code"] == "zkapi_exhausted"
    assert "credits exhausted" in err["message"].lower()
    assert not standard_called


def test_zkapi_server_unreachable_refusal(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    _install_oa(monkeypatch)
    tickets_file = tmp_path / "tickets.json"
    tickets_file.write_text(json.dumps(_sample_tickets_json()), encoding="utf-8")
    monkeypatch.setenv("ZKAPI_TICKETS_FILE", str(tickets_file))

    import oa
    from oa_sdk.errors import OAHTTPError

    def fake_request_key(*args: Any, **kwargs: Any) -> Any:
        raise OAHTTPError(503, "Station 503 Service Unavailable")

    monkeypatch.setattr(oa, "request_unlinkable_key", fake_request_key)

    data = _base_settings_data()
    data["model_options"] = [
        {
            "id": "local-gemma",
            "label": "Gemma Local",
            "kind": "local",
            "base_url": "http://127.0.0.1:8080/v1",
            "model": "local-model",
        },
        {
            "id": "zkapi-gemini",
            "label": "Gemini via zk-API",
            "kind": "zkapi",
            "base_url": "https://openrouter.ai/api/v1",
            "model": "google/gemini-2.0-flash",
        },
    ]
    settings = load_settings(_write_settings(tmp_path, data))

    prompt = BridgePrompt(
        id="run-zkapi-503",
        text="send 1 ETH to Alice",
        account=ACCOUNT,
        chain_id=31337,
        attachments=[],
        cloud_model="zkapi-gemini",
    )
    bridge = _FakeBridge([prompt])
    rpc = _FakeRpc(31337)

    standard_called = False

    def standard_llm(msgs: list[dict[str, str]]) -> str:
        nonlocal standard_called
        standard_called = True
        return ""

    def mock_planner(tagged: Any, book: Any, llm: Any, choose: Any, **kwargs: Any) -> Any:
        cloud_llm = kwargs.get("cloud_llm")
        return cloud_llm([{"role": "user", "content": "plan"}])

    session = AppSession(
        bridge=bridge,
        tagger=tag_request,
        planner=mock_planner,
        llm=standard_llm,
        rpc=rpc,
        address_book={"Alice": ALICE},
        policy=PolicyConfig(auto_approve_limit={}),
        model_options=settings.model_options,
        model_default=settings.model_default,
        cloud_model_default=settings.cloud_model_default,
        cloud_threshold=1,
        cloud_planner_ask=False,
    )

    session.run_once()

    assert bridge.statuses[-1][1] == "error"
    err = bridge.statuses[-1][2]
    assert err["code"] == "zkapi_unreachable"
    assert not standard_called


# =============================================================================
# 3. Successful unlinkable request, consent prompt, redaction, and egress records
# =============================================================================


def test_zkapi_planning_success_and_egress_and_redaction(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    _install_oa(monkeypatch)
    tickets_file = tmp_path / "tickets.json"
    tickets_file.write_text(json.dumps(_sample_tickets_json()), encoding="utf-8")
    monkeypatch.setenv("ZKAPI_TICKETS_FILE", str(tickets_file))

    ephemeral_key = "oa-ephemeral-key-xyz987"
    received_auth_headers: list[str] = []
    received_payloads: list[str] = []

    import oa

    def fake_request_key(*args: Any, **kwargs: Any) -> dict[str, Any]:
        return {
            "key": ephemeral_key,
            "tickets_consumed": 1,
            "station_id": "station-test-01",
            "expires_at": "2026-11-18T20:00:00Z",
            "expires_at_unix": 1795028400,
        }

    monkeypatch.setattr(oa, "request_unlinkable_key", fake_request_key)

    # Monkeypatch urllib.request in front.llm to capture outbound HTTP call
    from access_layer.front import llm as front_llm

    class _FakeHttpResponse:
        def __init__(self, body: bytes) -> None:
            self._body = body

        def read(self) -> bytes:
            return self._body

        def __enter__(self) -> _FakeHttpResponse:
            return self

        def __exit__(self, *args: Any) -> None:
            pass

    def fake_urlopen(req: Any, timeout: float = 60.0) -> Any:
        auth = req.headers.get("Authorization") or req.headers.get("authorization")
        if auth:
            received_auth_headers.append(auth)
        data = req.data.decode("utf-8") if req.data else ""
        received_payloads.append(data)
        # Return a valid empty plan response
        response_json = {
            "choices": [
                {
                    "message": {
                        "content": '{"plan": [{"tool": "send", "to": "<name_1>", "amount": "<amount_1>"}]}'
                    }
                }
            ]
        }
        return _FakeHttpResponse(json.dumps(response_json).encode("utf-8"))

    monkeypatch.setattr(front_llm._NO_REDIRECT_OPENER, "open", fake_urlopen)

    data = _base_settings_data()
    data["model_options"] = [
        {
            "id": "local-gemma",
            "label": "Gemma Local",
            "kind": "local",
            "base_url": "http://127.0.0.1:8080/v1",
            "model": "local-model",
        },
        {
            "id": "zkapi-gemini",
            "label": "Gemini 2.0 Flash via zkAPI (Open Anonymity)",
            "kind": "zkapi",
            "base_url": "https://openrouter.ai/api/v1",
            "model": "google/gemini-2.0-flash",
        },
    ]
    settings = load_settings(_write_settings(tmp_path, data))

    prompt = BridgePrompt(
        id="run-zkapi-success",
        text="send 1 ETH to Alice",
        account=ACCOUNT,
        chain_id=31337,
        attachments=[],
        cloud_model="zkapi-gemini",
    )
    # Answers "Approve" to the cloud consent prompt
    bridge = _FakeBridge([prompt], answers=["Approve"])
    rpc = _FakeRpc(31337)

    def fake_planner(
        tagged: Any, book: Any, local_llm: Any, choose: Any, **kwargs: Any
    ) -> PlanResult:
        cloud_llm = kwargs.get("cloud_llm")
        confirm_cloud = kwargs.get("confirm_cloud")
        assert confirm_cloud is not None
        assert confirm_cloud("complex request") is True
        resp = cloud_llm([{"role": "user", "content": "Please plan for <name_1>"}])
        return PlanResult(
            nodes=[],
            entries=tagged.entries,
            dag_text="",
            transcript=[],
            used="cloud",
            complexity=15,
            preview=False,
        )

    session = AppSession(
        bridge=bridge,
        tagger=tag_request,
        planner=fake_planner,
        llm=lambda msgs: "",
        rpc=rpc,
        address_book={"Alice": ALICE},
        policy=PolicyConfig(auto_approve_limit={}),
        model_options=settings.model_options,
        model_default=settings.model_default,
        cloud_model_default=settings.cloud_model_default,
        secret_values=settings.all_secrets,
        cloud_threshold=1,
        cloud_planner_ask=True,
    )

    session.run_once()

    # 1. Cloud consent prompt appeared
    assert len(bridge.questions) == 1
    assert "Use the cloud model" in bridge.questions[0][1]

    # 2. Outbound request reached openrouter with ephemeral key
    assert len(received_auth_headers) == 1
    assert received_auth_headers[0] == f"Bearer {ephemeral_key}"

    # 3. Request payload contains masked prompt, not Alice's address
    assert len(received_payloads) == 1
    assert "<name_1>" in received_payloads[0]
    assert ALICE not in received_payloads[0]

    # 4. Egress record has unlinkable=True and provider named
    egress_statuses = [
        detail["egress"]
        for _, _, detail in bridge.statuses
        if "egress" in detail and detail["egress"].get("records")
    ]
    assert len(egress_statuses) >= 1
    last_egress = egress_statuses[-1]
    records = last_egress["records"]
    cloud_rec = next(r for r in records if r["kind"] == "cloud_model")
    assert cloud_rec["unlinkable"] is True
    assert "Open Anonymity" in cloud_rec.get("provider", "")

    # 5. Secrets (tickets and derived key) NEVER appear in egress records
    sent_text = cloud_rec["sent"]
    assert ephemeral_key not in sent_text
    assert "tk_active_secret_001_AABBCCDDEEFF" not in sent_text


def test_zkapi_consent_declined_aborts_without_network_call(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    _install_oa(monkeypatch)
    tickets_file = tmp_path / "tickets.json"
    tickets_file.write_text(json.dumps(_sample_tickets_json()), encoding="utf-8")
    monkeypatch.setenv("ZKAPI_TICKETS_FILE", str(tickets_file))

    import oa

    request_key_called = False

    def fake_request_key(*args: Any, **kwargs: Any) -> Any:
        nonlocal request_key_called
        request_key_called = True
        return {"key": "test"}

    monkeypatch.setattr(oa, "request_unlinkable_key", fake_request_key)

    data = _base_settings_data()
    data["model_options"] = [
        {
            "id": "local-gemma",
            "label": "Gemma Local",
            "kind": "local",
            "base_url": "http://127.0.0.1:8080/v1",
            "model": "local-model",
        },
        {
            "id": "zkapi-gemini",
            "label": "Gemini 2.0 Flash via zkAPI",
            "kind": "zkapi",
            "base_url": "https://openrouter.ai/api/v1",
            "model": "google/gemini-2.0-flash",
        },
    ]
    settings = load_settings(_write_settings(tmp_path, data))

    prompt = BridgePrompt(
        id="run-zkapi-decline",
        text="send 1 ETH to Alice",
        account=ACCOUNT,
        chain_id=31337,
        attachments=[],
        cloud_model="zkapi-gemini",
    )
    # Answers "Deny" to the consent question
    bridge = _FakeBridge([prompt], answers=["Deny"])
    rpc = _FakeRpc(31337)

    def fake_planner(
        tagged: Any, book: Any, local_llm: Any, choose: Any, **kwargs: Any
    ) -> PlanResult:
        confirm_cloud = kwargs.get("confirm_cloud")
        assert confirm_cloud is not None
        confirmed = confirm_cloud("complex request")
        if not confirmed:
            raise ModuleError("front.planner", "cloud_declined", "User declined cloud model")
        return PlanResult(nodes=[], entries=[], dag_text="", transcript=[], used="cloud")

    session = AppSession(
        bridge=bridge,
        tagger=tag_request,
        planner=fake_planner,
        llm=lambda msgs: "",
        rpc=rpc,
        address_book={"Alice": ALICE},
        policy=PolicyConfig(auto_approve_limit={}),
        model_options=settings.model_options,
        model_default=settings.model_default,
        cloud_model_default=settings.cloud_model_default,
        cloud_threshold=1,
        cloud_planner_ask=True,
    )

    session.run_once()

    assert bridge.statuses[-1][1] == "error"
    err = bridge.statuses[-1][2]
    assert err["code"] == "cloud_declined"
    assert not request_key_called


def test_zkapi_cloud_reader_success(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    _install_oa(monkeypatch)
    tickets_file = tmp_path / "tickets.json"
    tickets_file.write_text(json.dumps(_sample_tickets_json()), encoding="utf-8")
    monkeypatch.setenv("ZKAPI_TICKETS_FILE", str(tickets_file))

    ephemeral_key = "oa-ephemeral-reader-key-123"
    import oa

    monkeypatch.setattr(
        oa,
        "request_unlinkable_key",
        lambda *args, **kwargs: {
            "key": ephemeral_key,
            "tickets_consumed": 1,
            "station_id": "station-reader",
            "expires_at_unix": 1795028400,
        },
    )

    from access_layer.front import llm as front_llm

    class _FakeHttpResponse:
        def __init__(self, body: bytes) -> None:
            self._body = body

        def read(self) -> bytes:
            return self._body

        def __enter__(self) -> _FakeHttpResponse:
            return self

        def __exit__(self, *args: Any) -> None:
            pass

    def fake_urlopen(req: Any, timeout: float = 60.0) -> Any:
        return _FakeHttpResponse(
            json.dumps({"choices": [{"message": {"content": "extracted invoice amount 50"}}]}).encode("utf-8")
        )

    monkeypatch.setattr(front_llm._NO_REDIRECT_OPENER, "open", fake_urlopen)

    data = _base_settings_data()
    data["model_options"] = [
        {
            "id": "local-gemma",
            "label": "Gemma Local",
            "kind": "local",
            "base_url": "http://127.0.0.1:8080/v1",
            "model": "local-model",
        },
        {
            "id": "zkapi-gemini",
            "label": "Gemini via zk-API",
            "kind": "zkapi",
            "base_url": "https://openrouter.ai/api/v1",
            "model": "google/gemini-2.0-flash",
        },
    ]
    settings = load_settings(_write_settings(tmp_path, data))

    from access_layer.dag import Node
    from access_layer.bridge import BridgeAttachment

    prompt = BridgePrompt(
        id="run-zkapi-reader",
        text="pay the invoice in the document",
        account=ACCOUNT,
        chain_id=31337,
        reader="cloud",
        cloud_model="zkapi-gemini",
        attachments=[BridgeAttachment(kind="doc", mime="text/plain", data=b"Invoice amount: 50 USDC to Alice")],
    )
    bridge = _FakeBridge([prompt])
    rpc = _FakeRpc(31337)

    # Planner proposes a doc_search node
    def fake_planner(tagged: Any, book: Any, local_llm: Any, choose: Any, **kwargs: Any) -> PlanResult:
        nodes = [Node(id="n1", type="tool", call='doc_search(<doc_1>, "text", "summary")', parents=[])]
        return PlanResult(nodes=nodes, entries=tagged.entries, dag_text="n1", transcript=[], used="local")

    session = AppSession(
        bridge=bridge,
        tagger=tag_request,
        planner=fake_planner,
        llm=lambda msgs: "",
        rpc=rpc,
        address_book={"Alice": ALICE},
        policy=PolicyConfig(auto_approve_limit={}),
        model_options=settings.model_options,
        model_default=settings.model_default,
        cloud_model_default=settings.cloud_model_default,
        secret_values=settings.all_secrets,
        allow_remote_extractor=True,
    )

    session.run_once()

    egress_statuses = [
        detail["egress"]
        for _, _, detail in bridge.statuses
        if "egress" in detail and detail["egress"].get("records")
    ]
    assert len(egress_statuses) >= 1
    records = egress_statuses[-1]["records"]
    cloud_rec = next(r for r in records if r["kind"] == "cloud_model")
    assert cloud_rec["unlinkable"] is True
    assert "Open Anonymity" in cloud_rec.get("provider", "")
    assert cloud_rec["purpose"] == "reading a document"
    assert ephemeral_key not in cloud_rec["sent"]


def test_app_main_leaves_zkapi_for_the_session(tmp_path: Path) -> None:
    """python -m access_layer.app must not build a keyless client for kind zkapi."""
    from access_layer.app.__main__ import build_llm_clients
    from access_layer.app.session import ZkApiLlm

    data = _base_settings_data()
    data["model_options"] = [
        {
            "id": "local-gemma",
            "label": "Gemma Local",
            "kind": "local",
            "base_url": "http://127.0.0.1:8080/v1",
            "model": "local-model",
        },
        {
            "id": "zkapi-gemini",
            "label": "Gemini via zk-API",
            "kind": "zkapi",
            "base_url": "https://openrouter.ai/api/v1",
            "model": "google/gemini-2.0-flash",
        },
    ]
    settings = load_settings(_write_settings(tmp_path, data))
    clients = build_llm_clients(settings)
    assert "zkapi-gemini" not in clients
    assert settings.model_default in clients
    session = AppSession(
        bridge=_FakeBridge([]),
        tagger=tag_request,
        planner=lambda *args, **kwargs: None,
        llm=clients[settings.model_default],
        rpc=_FakeRpc(),
        address_book={"Alice": ALICE},
        policy=PolicyConfig(auto_approve_limit={}),
        model_options=settings.model_options,
        model_default=settings.model_default,
        cloud_model_default=settings.cloud_model_default,
        llm_clients=clients,
    )
    opt = next(o for o in settings.model_options if o.kind == "zkapi")
    client = session._get_llm_client(opt)
    assert isinstance(client, ZkApiLlm)
    assert client._register_secret == session._register_secret


def test_oa_sdk_requirement_is_pinned_to_a_commit() -> None:
    text = (REPO_ROOT / "requirements-zkapi.txt").read_text(encoding="utf-8")
    assert "@" in text
    assert "git+https://github.com/OpenAnonymity/oa-sdk.git@" in text
    pin = text.strip().split("@")[-1].strip()
    assert len(pin) == 40 and all(ch in "0123456789abcdef" for ch in pin)

