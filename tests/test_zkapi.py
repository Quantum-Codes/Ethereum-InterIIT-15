"""zkAPI: the zkAPI client on this computer (zkapi-clientd), a local OpenAI-compatible server that pays
each request from a private on-chain deposit with a zero-knowledge proof.

A fake client runs on a real loopback port, so settings, the model list, Settings saves, a planning run,
the "What left this computer" row, error explanations and the keyed-cloud fallback are tested end to end.
"""
from __future__ import annotations

import json
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any, Callable, Iterator

import pytest

from access_layer.app.egress import EgressRecorder
from access_layer.app.model_catalog import list_zkapi_models
from access_layer.app.session import (
    ZKAPI_API_KEY_ENV,
    ZKAPI_DEFAULT_BASE_URL,
    AppSession,
    ModelOption,
    ZkApiLlm,
    load_settings,
)
from access_layer.bridge import BridgePrompt
from access_layer.core import ModuleError, PolicyConfig
from access_layer.front import PlanResult, tag_request

from test_oa_chat import ACCOUNT, ALICE, _FakeBridge, _FakeRpc, _base_settings_data, _write_settings

REPO = Path(__file__).resolve().parents[1]
WEB = REPO / "source" / "web" / "src"
PLAN_REPLY = '{"plan": []}'


class _FakeClientd:
    """A stand-in for zkapi-clientd on 127.0.0.1: GET /v1/models and POST /v1/chat/completions."""

    def __init__(self) -> None:
        self.requests: list[dict[str, Any]] = []
        self.models: Any = {"object": "list", "data": [{"id": "google/gemini-2.5-flash"}, {"id": "anthropic/claude-haiku-5.5"}]}
        self.chat_status = 200
        self.chat_body: Any = {"choices": [{"message": {"content": PLAN_REPLY}, "finish_reason": "stop"}]}
        self.require_key: str | None = None
        owner = self

        class Handler(BaseHTTPRequestHandler):
            def log_message(self, *args: Any) -> None:  # keep test output clean
                pass

            def _reply(self, status: int, body: Any) -> None:
                raw = json.dumps(body).encode("utf-8")
                self.send_response(status)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(raw)))
                self.end_headers()
                self.wfile.write(raw)

            def _authorised(self) -> bool:
                if owner.require_key is None:
                    return True
                return self.headers.get("Authorization") == f"Bearer {owner.require_key}"

            def do_GET(self) -> None:  # noqa: N802
                owner.requests.append({"method": "GET", "path": self.path, "auth": self.headers.get("Authorization")})
                if not self._authorised():
                    self._reply(401, {"error": {"message": "local api key required"}})
                elif self.path == "/v1/models":
                    self._reply(200, owner.models)
                else:
                    self._reply(404, {"error": {"message": "not found"}})

            def do_POST(self) -> None:  # noqa: N802
                length = int(self.headers.get("Content-Length") or 0)
                body = json.loads(self.rfile.read(length) or b"{}")
                owner.requests.append({"method": "POST", "path": self.path, "auth": self.headers.get("Authorization"), "body": body})
                if not self._authorised():
                    self._reply(401, {"error": {"message": "local api key required"}})
                else:
                    self._reply(owner.chat_status, owner.chat_body)

        self.server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        self.base_url = f"http://127.0.0.1:{self.server.server_address[1]}/v1"
        self._thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self._thread.start()

    def close(self) -> None:
        self.server.shutdown()
        self.server.server_close()


@pytest.fixture()
def clientd() -> Iterator[_FakeClientd]:
    fake = _FakeClientd()
    try:
        yield fake
    finally:
        fake.close()


def _free_loopback_url() -> str:
    import socket

    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        port = s.getsockname()[1]
    return f"http://127.0.0.1:{port}/v1"  # closed again: nothing answers there


def _zk_option(base_url: str, **extra: Any) -> ModelOption:
    return ModelOption(
        id="zkapi-client-gemini",
        label="google/gemini-2.5-flash via zkAPI",
        kind="zkapi",
        base_url=base_url,
        model="google/gemini-2.5-flash",
        api_key_env=ZKAPI_API_KEY_ENV,
        timeout_seconds=10,
        **extra,
    )


def _settings(tmp_path: Path, *cloud: dict[str, Any]):
    data = _base_settings_data()
    data["model_options"] = [
        {"id": "gemma", "label": "Gemma (local)", "kind": "local", "base_url": "http://127.0.0.1:8080/v1", "model": "m"},
        *cloud,
    ]
    return load_settings(_write_settings(tmp_path, data))


def _session(settings: Any, bridge: Any, planner: Callable[..., Any], **kwargs: Any) -> AppSession:
    return AppSession(
        bridge=bridge,
        tagger=tag_request,
        planner=planner,
        llm=lambda msgs: "",
        rpc=_FakeRpc(31337),
        address_book={"Alice": ALICE},
        policy=PolicyConfig(auto_approve_limit={}),
        model_options=settings.model_options,
        model_default=settings.model_default,
        cloud_model_default=kwargs.pop("cloud_model_default", settings.cloud_model_default),
        cloud_threshold=1,
        cloud_planner_ask=False,
        **kwargs,
    )


# --- settings ------------------------------------------------------------------------------------


def test_zkapi_option_loads_with_its_defaults(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv(ZKAPI_API_KEY_ENV, raising=False)
    s = _settings(tmp_path, {"id": "zk", "label": "zk", "kind": "zkapi", "model": "google/gemini-2.5-flash"})
    opt = next(o for o in s.model_options if o.id == "zk")
    assert (opt.kind, opt.base_url, opt.api_key_env) == ("zkapi", ZKAPI_DEFAULT_BASE_URL, ZKAPI_API_KEY_ENV)
    # Loopback never goes through Tor; "tor": false would wrongly list 127.0.0.1 as a host that blocks Tor.
    assert opt.tor is True
    assert opt.api_key is None  # the local key is optional
    assert s.cloud_model_default == "zk"


@pytest.mark.parametrize(
    "extra,needle",
    [
        ({"base_url": "https://zkapi.example/v1"}, None),  # a remote address is old OA chat, not zkAPI
        ({"reasoning_effort": "low"}, "reasoning_effort"),
        ({"tickets_env": "OA_TICKETS_FILE", "base_url": "https://openrouter.ai/api/v1"}, None),  # old OA chat entry
    ],
)
def test_zkapi_settings_checks(tmp_path: Path, extra: dict[str, Any], needle: str | None) -> None:
    item = {"id": "zk", "label": "zk", "kind": "zkapi", "model": "google/gemini-2.5-flash", **extra}
    if needle is None:
        opt = next(o for o in _settings(tmp_path, item).model_options if o.id == "zk")
        assert opt.kind == "oa"
    else:
        with pytest.raises(ModuleError) as exc:
            _settings(tmp_path, item)
        assert needle in exc.value.message


# --- model list ----------------------------------------------------------------------------------


def test_model_list_comes_from_the_client(clientd: _FakeClientd) -> None:
    models = list_zkapi_models(clientd.base_url)
    assert [m["id"] for m in models] == sorted(m["id"] for m in models) or len(models) == 2
    assert {m["vendor"] for m in models} == {"google", "anthropic"}
    clientd.require_key = "local-secret"
    with pytest.raises(ModuleError):
        list_zkapi_models(clientd.base_url)
    assert len(list_zkapi_models(clientd.base_url, "local-secret")) == 2
    assert clientd.requests[-1]["auth"] == "Bearer local-secret"


def test_model_list_says_when_the_client_is_not_running() -> None:
    with pytest.raises(ModuleError) as exc:
        list_zkapi_models(_free_loopback_url(), timeout=2)
    assert exc.value.code == "client_not_running" and "zkapi-clientd serve" in exc.value.message


def test_page_model_list_uses_the_saved_client(tmp_path: Path, clientd: _FakeClientd) -> None:
    s = _settings(tmp_path, {"id": "zk", "label": "zk", "kind": "zkapi", "model": "google/gemini-2.5-flash", "base_url": clientd.base_url})
    session = _session(s, _FakeBridge([]), lambda *a, **k: None)
    assert len(session.list_models_for_page({"target": "zkapi"})) == 2
    with pytest.raises(ModuleError):
        session.list_models_for_page({"target": "zkapi", "base_url": "https://evil.example/v1"})


# --- the client: requests and errors -------------------------------------------------------------


def test_client_sends_the_request_with_a_reply_limit(clientd: _FakeClientd) -> None:
    llm = ZkApiLlm(_zk_option(clientd.base_url, api_key="local-secret"))
    assert llm([{"role": "user", "content": "plan for <name_1>"}]) == PLAN_REPLY
    sent = clientd.requests[-1]
    assert sent["path"] == "/v1/chat/completions" and sent["auth"] == "Bearer local-secret"
    assert sent["body"]["model"] == "google/gemini-2.5-flash" and sent["body"]["max_tokens"] >= 2048


@pytest.mark.parametrize(
    "status,body,code",
    [
        (402, {"error": {"message": "insufficient private balance"}}, "zkapi_no_balance"),
        (409, {"error": {"code": "pending_settlement", "message": "pending_settlement"}}, "zkapi_busy"),
        (401, {"error": {"message": "local api key required"}}, "zkapi_key_rejected"),
        (404, {"error": {"message": "unknown model"}}, "zkapi_model_unavailable"),
        (500, {"error": {"message": "proof generation failed"}}, "zkapi_failed"),
    ],
)
def test_client_errors_become_zkapi_codes(clientd: _FakeClientd, status: int, body: Any, code: str) -> None:
    clientd.chat_status, clientd.chat_body = status, body
    with pytest.raises(ModuleError) as exc:
        ZkApiLlm(_zk_option(clientd.base_url))([{"role": "user", "content": "x"}])
    assert exc.value.code == code


def test_client_not_running() -> None:
    with pytest.raises(ModuleError) as exc:
        ZkApiLlm(_zk_option(_free_loopback_url()))([{"role": "user", "content": "x"}])
    assert exc.value.code == "zkapi_not_running"


# --- Settings: add, key, switch ------------------------------------------------------------------


def test_settings_add_a_zkapi_model_without_any_secret(tmp_path: Path, monkeypatch: pytest.MonkeyPatch, clientd: _FakeClientd) -> None:
    monkeypatch.setattr(AppSession, "_save_api_key_secret", lambda self, name, value: "env")
    s = _settings(tmp_path)
    session = _session(s, _FakeBridge([]), lambda *a, **k: None, env_path=tmp_path / ".env")
    assert session.apply_page_setup(
        {"cloud_model": "zkapi-client-google-gemini-2-5-flash", "model": "google/gemini-2.5-flash", "base_url": clientd.base_url}
    ).startswith("Settings saved")
    entry = next(m for m in session._cloud_setup_models() if m["kind"] == "zkapi")
    assert entry["key_set"] is True and entry["local_key_set"] is False and entry["base_url"] == clientd.base_url
    assert session._cloud_model_default == entry["id"]
    # The optional local key is saved like an API key and sent with each call.
    session.apply_page_setup({"cloud_model": entry["id"], "api_key": "local-secret"})
    assert next(m for m in session._cloud_setup_models() if m["kind"] == "zkapi")["local_key_set"] is True
    clientd.require_key = "local-secret"
    llm = session._get_llm_client(session._model_by_id[entry["id"]])
    assert llm([{"role": "user", "content": "x"}]) == PLAN_REPLY


@pytest.mark.parametrize(
    "msg,needle",
    [
        ({"base_url": "https://zk.example/v1"}, "this computer"),
        ({"ticket_code": "ABCDEF"}, "ticket_code"),
        ({"provider": "gemini"}, "provider"),
    ],
)
def test_settings_refuse_wrong_zkapi_fields(tmp_path: Path, msg: dict[str, Any], needle: str) -> None:
    session = _session(_settings(tmp_path), _FakeBridge([]), lambda *a, **k: None)
    base = {"cloud_model": "zkapi-client-x", "model": "google/gemini-2.5-flash", "base_url": ZKAPI_DEFAULT_BASE_URL}
    with pytest.raises(ModuleError) as exc:
        session.apply_page_setup({**base, **msg})
    assert needle in exc.value.message


def test_old_oa_chat_ids_stay_oa_chat_next_to_zkapi(tmp_path: Path) -> None:
    # OA chat saved as "zkapi-<model>" before 4 Dec 2026 and a new zkAPI model for the same model id.
    s = _settings(
        tmp_path,
        {"id": "zkapi-google-gemini-2-5-flash", "label": "OA", "kind": "zkapi", "base_url": "https://openrouter.ai/api/v1",
         "model": "google/gemini-2.5-flash", "tickets_env": "ZKAPI_TICKETS_FILE"},
        {"id": "zkapi-client-google-gemini-2-5-flash", "label": "ZK", "kind": "zkapi", "model": "google/gemini-2.5-flash"},
    )
    kinds = {o.id: o.kind for o in s.model_options}
    assert kinds["zkapi-google-gemini-2-5-flash"] == "oa"
    assert kinds["zkapi-client-google-gemini-2-5-flash"] == "zkapi"


# --- a whole run ---------------------------------------------------------------------------------


def _planner_calling_cloud(seen: list[str]) -> Callable[..., PlanResult]:
    def planner(tagged: Any, book: Any, llm: Any, choose: Any, **kwargs: Any) -> PlanResult:
        seen.append(kwargs["cloud_llm"]([{"role": "user", "content": "plan for <name_1>"}]))
        return PlanResult(nodes=[], entries=tagged.entries, dag_text="", transcript=[], used="cloud")

    return planner


def test_run_plans_through_the_zkapi_client_and_shows_it_left(tmp_path: Path, clientd: _FakeClientd) -> None:
    s = _settings(tmp_path, {"id": "zk", "label": "Gemini via zkAPI", "kind": "zkapi", "model": "google/gemini-2.5-flash", "base_url": clientd.base_url})
    prompt = BridgePrompt(id="run-zk", text="send 1 ETH to Alice", account=ACCOUNT, chain_id=31337, attachments=[], cloud_model="zk")
    bridge = _FakeBridge([prompt])
    seen: list[str] = []
    _session(s, bridge, _planner_calling_cloud(seen)).run_once()
    assert seen == [PLAN_REPLY]
    sent = json.dumps(clientd.requests[-1]["body"])
    assert "<name_1>" in sent and ALICE not in sent
    records = [d["egress"] for _, _, d in bridge.statuses if "egress" in d and d["egress"].get("records")][-1]["records"]
    row = next(r for r in records if r["kind"] == "cloud_model")
    assert row["unlinkable"] is True and row["provider"].startswith("zkAPI")
    assert "zkAPI client on this computer" in row["host"] and "Tor" in row["disclosed"]


def test_failed_zkapi_asks_before_using_the_keyed_model(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("ACCESS_LAYER_LLM_API_KEY", "sk-fallback")
    s = _settings(
        tmp_path,
        {"id": "zk", "label": "Gemini via zkAPI", "kind": "zkapi", "model": "google/gemini-2.5-flash", "base_url": _free_loopback_url()},
        {"id": "gemini-flash", "label": "Gemini Flash (cloud)", "kind": "cloud",
         "base_url": "https://generativelanguage.googleapis.com/v1beta/openai", "model": "gemini-flash-latest",
         "api_key_env": "ACCESS_LAYER_LLM_API_KEY"},
    )
    for answers, expect_fallback in ((["Deny"], False), (["Use my key"], True)):
        used: list[str] = []
        prompt = BridgePrompt(id="run-zk-fb", text="send 1 ETH to Alice", account=ACCOUNT, chain_id=31337, attachments=[], cloud_model="zk")
        bridge = _FakeBridge([prompt], answers=answers)
        session = _session(
            s, bridge, _planner_calling_cloud([]), cloud_model_default="zk",
            llm_clients={"gemini-flash": lambda msgs: used.append("keyed") or PLAN_REPLY},
        )
        session.run_once()
        assert any("zkAPI (anonymous) model failed (zkapi_not_running)" in q[1] for q in bridge.questions)
        assert (used == ["keyed"]) is expect_fallback


# --- What left this computer ---------------------------------------------------------------------


def test_egress_row_for_a_forwarding_local_client() -> None:
    rec = EgressRecorder()
    rec.record_model(url="http://127.0.0.1:8080/v1", purpose="planning", messages=[{"role": "user", "content": "x"}])
    rec.record_model(
        url="http://127.0.0.1:8787/v1", is_local=False, purpose="planning", messages=[{"role": "user", "content": "x"}],
        unlinkable=True, provider="zkAPI (zkapi-clientd on this computer)", forwarded=True,
    )
    rec.record_model(url="http://127.0.0.1:8080/v1", is_local=False, purpose="planning", messages=[{"role": "user", "content": "x"}])
    rows = [r for r in rec.records if r["kind"] == "cloud_model"]
    assert len(rows) == 1 and "-> AI provider" in rows[0]["host"]
    assert not any(r["kind"] == "dns" and "127.0.0.1" in r.get("host", "") for r in rec.records)


# --- the page ------------------------------------------------------------------------------------


def test_page_has_three_api_types_in_one_line() -> None:
    panel = (WEB / "components" / "SetupPanel.tsx").read_text(encoding="utf-8")
    assert '["normal", "Normal API"]' in panel and '["oa", "OA chat"]' in panel and '["zkapi", "zkAPI"]' in panel
    assert "planner-mode-switch planner-mode-switch-3" in panel
    assert "coming soon" not in panel
    assert 'onListModels("zkapi"' in panel and "zkapiIdFor" in panel and "zkapi-client-" in panel
    css = (WEB / "styles.css").read_text(encoding="utf-8")
    assert ".planner-mode-switch-3 {" in css and "grid-template-columns: 1fr 1fr 1fr" in css
    for name in ("ComposerPanel.tsx", "PlannerModeSwitch.tsx"):
        assert '"zkapi"' in (WEB / "components" / name).read_text(encoding="utf-8")
    bridge = (WEB / "bridge.ts").read_text(encoding="utf-8")
    assert 'item.kind !== "zkapi"' in bridge and "base_url: baseUrl.trim()" in bridge
    help_ts = (WEB / "helpContent.ts").read_text(encoding="utf-8")
    assert "zkapi-clientd serve" in help_ts and "coming soon" not in help_ts
