"""FIX44 in the app: the own-IP question in a run, Helios with Tor, network settings, egress routes."""
from __future__ import annotations

import json
import urllib.request
from pathlib import Path
from types import SimpleNamespace
from typing import Any, Iterator

import pytest

from access_layer.app.egress import EgressRecorder
from access_layer.app.session import OWN_IP_NO, OWN_IP_YES, AppSession, load_settings
from access_layer.bridge import BridgePrompt
from access_layer.core import FakeRpc, ModuleError
from access_layer.front import plan as real_plan
from access_layer.front.llm import make_llm
from access_layer.front.tagger import tag_request
from access_layer.net import transport as t

from fake_socks import FakeSocks, http_response
from test_app import ACCOUNT, ALICE, _FakeAppBridge, _make_rpc, _record_success_submit, _send_policy

CLOUD_DAG = (
    'action: dag\nthought: "send"\nnodes:\n'
    '  - {id: n1, type: tool, call: "send(<crypto_address_1>, <amount_1>, <currency_1>)", parents: []}\n'
)
BLOCK = http_response(403, b"<title>Attention Required! | Cloudflare</title>", {"Server": "cloudflare"})


@pytest.fixture
def socks_srv() -> Iterator[FakeSocks]:
    srv = FakeSocks(responses=[BLOCK])
    yield srv
    srv.close()
    t.configure(t.NetworkSettings(mode="direct"))


class _ChatResp:
    def __init__(self, content: str) -> None:
        self.status = 200
        self._body = json.dumps({"choices": [{"message": {"content": content}}]}).encode()

    def read(self, *a: Any) -> bytes:
        return self._body

    def __enter__(self) -> "_ChatResp":
        return self

    def __exit__(self, *a: Any) -> None:
        return None


def _run(socks_srv: FakeSocks, monkeypatch: pytest.MonkeyPatch, answer: str, fallback: str = "ask") -> tuple[_FakeAppBridge, list[str]]:
    direct: list[str] = []

    class _Direct:
        def open(self, req: urllib.request.Request, timeout: Any = None) -> Any:
            direct.append(req.full_url)
            return _ChatResp(CLOUD_DAG)

    monkeypatch.setattr(t, "_direct_opener", lambda handlers: _Direct())
    txs: dict[str, dict[str, Any]] = {}
    bridge = _FakeAppBridge(
        [BridgePrompt(id="p", text=f"Send 1 ETH to {ALICE}", account=ACCOUNT, chain_id=31337)],
        on_question=lambda rid, txt, opts: answer if "blocks Tor" in txt else opts[0],
        on_submit=_record_success_submit(txs),
    )
    session = AppSession(
        bridge=bridge,
        tagger=tag_request,
        planner=real_plan,
        llm=lambda m: "unused",
        cloud_llm=make_llm("https://cloud.example.test/v1", "m", "sk-test", temperature=None),
        rpc=_make_rpc(txs),
        address_book={},
        policy=_send_policy(),
        planner_mode="cloud",
        network=t.parse_network_settings({"mode": "tor", "socks": socks_srv.url, "own_ip_fallback": fallback}),
        run_id_factory=lambda: "run-tor",
    )
    session.run_once(timeout=5.0)
    return bridge, direct


def test_blocked_cloud_model_asks_and_yes_sends_one_request_from_own_ip(socks_srv: FakeSocks, monkeypatch: pytest.MonkeyPatch) -> None:
    bridge, direct = _run(socks_srv, monkeypatch, OWN_IP_YES)
    tor_q = [q for q in bridge.questions if "blocks Tor" in q[1]]
    assert len(tor_q) == 1
    assert tor_q[0][1].startswith("cloud.example.test (cloud model) blocks Tor.")
    assert tor_q[0][2] == [OWN_IP_YES, OWN_IP_NO]
    assert direct == ["https://cloud.example.test/v1/chat/completions"]
    assert len(socks_srv.connects) == 2 and socks_srv.connects[0].username != socks_srv.connects[1].username
    done = bridge.statuses[-1]
    assert done[1] == "done", done
    cloud = [r for r in done[2]["egress"]["records"] if r["kind"] == "cloud_model"]
    assert cloud and cloud[0]["route"] == "own_ip" and cloud[0]["disclosed"].startswith("User IP address")


def test_blocked_cloud_model_answer_no_fails_the_run(socks_srv: FakeSocks, monkeypatch: pytest.MonkeyPatch) -> None:
    bridge, direct = _run(socks_srv, monkeypatch, OWN_IP_NO)
    assert direct == []
    assert bridge.statuses[-1][1] == "error" and bridge.statuses[-1][2]["code"] == "tor_blocked"


def test_never_fallback_fails_without_asking(socks_srv: FakeSocks, monkeypatch: pytest.MonkeyPatch) -> None:
    bridge, direct = _run(socks_srv, monkeypatch, OWN_IP_YES, fallback="never")
    assert [q for q in bridge.questions if "blocks Tor" in q[1]] == [] and direct == []
    assert bridge.statuses[-1][2]["code"] == "tor_blocked"


class _B:
    def __init__(self, answer: str | None = None) -> None:
        self.runtime: dict[str, Any] = {}
        self.answer = answer
        self.questions: list[str] = []

    def set_cloud_reader_available(self, a: bool) -> None: ...
    def set_ask_before_every_signing(self, v: bool) -> None: ...
    def set_provider_options(self, **k: Any) -> None: ...

    def set_runtime_setup(self, **k: Any) -> None:
        self.runtime = k

    def ask_question(self, run_id: str, text: str, options: list[str]) -> Any:
        self.questions.append(text)
        return self.answer

    def cancel_reason(self, run_id: str) -> None:
        return None


def _session(bridge: _B, mode: str = "tor", fallback: str = "ask", **kw: Any) -> AppSession:
    return AppSession(
        bridge=bridge, tagger=tag_request, planner=real_plan, llm=make_llm("http://127.0.0.1:8080/v1", "m", None),
        rpc=FakeRpc(lambda m, p: "0x1"), address_book={}, policy=_send_policy(),
        network=t.parse_network_settings({"mode": mode, "own_ip_fallback": fallback}), **kw,
    )


@pytest.mark.parametrize("answer, fallback, ok", [(OWN_IP_YES, "ask", True), (OWN_IP_NO, "ask", False), (None, "ask", False), (OWN_IP_YES, "never", False)])
def test_helios_with_tor_asks_or_refuses(answer: Any, fallback: str, ok: bool) -> None:
    bridge = _B(answer)
    session = _session(bridge, fallback=fallback)
    try:
        opt = SimpleNamespace(url="https://ethereum-sepolia-rpc.publicnode.com", label="PublicNode", chain_id=11155111)
        if ok:
            session._helios_own_ip_consent("run-h", opt)
        else:
            with pytest.raises(ModuleError) as e:
                session._helios_own_ip_consent("run-h", opt)
            assert e.value.code == "helios_no_tor"
        if fallback == "never":
            assert bridge.questions == []
        else:
            assert "Helios cannot use Tor" in bridge.questions[0] and "ethereum-sepolia-rpc.publicnode.com" in bridge.questions[0]
    finally:
        t.configure(t.NetworkSettings(mode="direct"))


def test_network_settings_load_save_and_reach_the_page(tmp_path: Path) -> None:
    (tmp_path / "ab.json").write_text(json.dumps({"Alice": ALICE}))
    (tmp_path / "policy.json").write_text(json.dumps({"caps": {"ETH": {"per_request": "1", "per_recipient": "1"}}}))
    sp = tmp_path / "app_settings.json"
    base = {"rpc": "http://127.0.0.1:8545", "address_book": "ab.json", "policy": "policy.json",
            "llm": {"base_url": "http://127.0.0.1:8080/v1", "model": "m"}}
    sp.write_text(json.dumps(base))
    assert load_settings(sp).network.mode == "tor"  # default
    sp.write_text(json.dumps({**base, "network": {"mode": "proxy"}}))
    with pytest.raises(ModuleError) as e:
        load_settings(sp)
    assert e.value.code == "bad_settings"
    sp.write_text(json.dumps(base))
    settings = load_settings(sp)
    bridge = _B()
    session = AppSession(
        bridge=bridge, tagger=tag_request, planner=real_plan, llm=make_llm("http://127.0.0.1:8080/v1", "m", None),
        rpc=FakeRpc(lambda m, p: "0x1"), address_book=settings.address_book, policy=settings.policy,
        network=t.parse_network_settings({"mode": "direct"}), settings_path=str(sp), env_path=str(tmp_path / ".env"),
    )
    try:
        session.apply_page_setup({"cloud_threshold": 10, "own_ip_fallback": "never"})
        saved = json.loads(sp.read_text(encoding="utf-8"))["network"]
        assert saved == {"mode": "direct", "socks": "socks5h://127.0.0.1:9050", "own_ip_fallback": "never"}
        assert t.current_settings().own_ip_fallback == "never"
        assert bridge.runtime["network"]["mode"] == "direct"
        for bad in ({"network_mode": "proxy"}, {"own_ip_fallback": "always"}):
            with pytest.raises(ModuleError):
                session.apply_page_setup({"cloud_threshold": 10, **bad})
    finally:
        t.configure(t.NetworkSettings(mode="direct"))


def test_egress_records_say_which_route() -> None:
    rec = EgressRecorder()
    rec.record_model(url="https://api.openai.com/v1", purpose="planning", messages=[{"role": "user", "content": "x"}])
    rec.record_search(url="https://api.tavily.com/search", query="q")
    rec.note_route("api.openai.com", "tor")
    rec.note_route("api.tavily.com", "tor")
    rec.note_route("api.tavily.com", "own_ip")  # any own-IP request to a host is shown
    rec.note_route("api.tavily.com", "tor")
    by_host = {r["host"]: r for r in rec.to_dict()["records"]}
    assert by_host["api.openai.com"]["route"] == "tor"
    assert by_host["api.openai.com"]["disclosed"].startswith("A Tor exit IP address (not yours)")
    assert by_host["api.tavily.com"]["route"] == "own_ip"


def test_no_module_opens_connections_outside_the_network_layer() -> None:
    """Grep guard: only net/transport.py (and loopback-only code) may open sockets or urllib requests."""
    import re

    root = Path(__file__).resolve().parents[1] / "src" / "access_layer"
    pattern = re.compile(r"urllib\.request\.urlopen\(|urllib\.request\.build_opener\(|HTTPS?Connection\(|socket\.create_connection\(|\.urlopen\(")
    allowed = {
        "net/transport.py",
        # Loopback only: llama-server /props (checked loopback before the call).
        "app/session.py",
    }
    offenders = []
    for path in root.rglob("*.py"):
        rel = path.relative_to(root).as_posix()
        if rel in allowed:
            continue
        for i, line in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
            code = line.split("#", 1)[0]
            if pattern.search(code) and "transport.urlopen(" not in code:
                offenders.append(f"{rel}:{i}: {line.strip()}")
    assert offenders == [], offenders
    session = (root / "app" / "session.py").read_text(encoding="utf-8")
    assert session.count("urllib.request.urlopen(") == 1  # the loopback llama-server /props read only


def test_page_has_the_network_switch_and_route_badges() -> None:
    web = Path(__file__).resolve().parents[1] / "web" / "src"
    panel = (web / "components" / "NetworkPanel.tsx").read_text(encoding="utf-8")
    assert "Send everything through Tor" in panel and "Use my own IP" in panel
    assert "When a site blocks Tor" in panel and "MetaMask is not routed by this app" in panel
    app = (web / "App.tsx").read_text(encoding="utf-8")
    assert app.index("<PlannerModeSwitch") < app.index("<NetworkPanel")  # Providers & Toolchain
    bridge = (web / "bridge.ts").read_text(encoding="utf-8")
    assert "body.network_mode = payload.networkMode" in bridge and "body.own_ip_fallback = payload.ownIpFallback" in bridge
    assert '"via Tor"' in (web / "components" / "WhatLeftPanel.tsx").read_text(encoding="utf-8") or "via Tor" in (web / "components" / "WhatLeftPanel.tsx").read_text(encoding="utf-8")
    state = (web / "state.ts").read_text(encoding="utf-8")
    for code in ("pysocks_missing", "tor_unavailable", "tor_blocked", "helios_no_tor"):
        assert f'code === "{code}"' in state


def test_tor_mode_opens_the_bridge_before_the_slow_checks(monkeypatch: pytest.MonkeyPatch) -> None:
    import threading as _th

    order: list[str] = []
    gate = _th.Event()

    class _Bridge(_B):
        def start(self) -> None:
            order.append("bridge")

        def page_url(self) -> str:
            return "http://127.0.0.1:5173"

    def slow_check(timeout: float = 20.0) -> tuple[bool, str]:
        gate.wait(5)
        order.append("tor check")
        return True, "connected (exit IP is a Tor exit)"

    monkeypatch.setattr(t, "probe_socks", lambda timeout=2.0: (True, "running at 127.0.0.1:9050"))
    monkeypatch.setattr(t, "check_tor", slow_check)
    lines: list[str] = []
    bridge = _Bridge()
    session = _session(bridge, write_line=lines.append)
    try:
        session.start()  # returns without waiting for the Tor check
        assert order == ["bridge"] and any("Open the page" in l for l in lines)
        for _ in range(50):
            if bridge.runtime.get("network", {}).get("tor_ok") is True:
                break
            _th.Event().wait(0.02)
        assert bridge.runtime["network"]["tor_ok"] is True
        assert bridge.runtime["network"]["tor_detail"] == "running at 127.0.0.1:9050"
        gate.set()
        for _ in range(50):
            if any(l.startswith("Tor:") for l in lines):
                break
            _th.Event().wait(0.05)
        assert "Tor: connected (exit IP is a Tor exit)" in lines
        assert bridge.runtime["network"]["tor_ok"] is True
        assert bridge.runtime["network"]["tor_detail"] == "connected (exit IP is a Tor exit)"
    finally:
        t.configure(t.NetworkSettings(mode="direct"))


def test_probe_failure_skips_online_check_and_publishes_to_page(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(t, "probe_socks", lambda timeout=2.0: (False, "NOT reachable at 127.0.0.1:9050"))
    monkeypatch.setattr(
        t,
        "check_tor",
        lambda timeout=20.0: (_ for _ in ()).throw(AssertionError("online check should be skipped")),
    )
    bridge = _B()
    lines: list[str] = []
    session = _session(bridge, write_line=lines.append)
    try:
        session._startup_checks_through_tor()
        assert bridge.runtime["network"]["tor_ok"] is False
        assert bridge.runtime["network"]["tor_detail"] == "NOT reachable at 127.0.0.1:9050"
        assert "Tor: NOT reachable at 127.0.0.1:9050" in lines
    finally:
        t.configure(t.NetworkSettings(mode="direct"))


def test_startup_prints_pysocks_missing_and_publishes_to_page(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(t, "socks", None)
    bridge = _B()
    lines: list[str] = []
    session = _session(bridge, write_line=lines.append)
    try:
        session._startup_checks_through_tor()
        assert bridge.runtime["network"]["tor_ok"] is False
        assert bridge.runtime["network"]["tor_detail"] == t.PYSOCKS_MISSING_MESSAGE
        assert f"Tor: {t.PYSOCKS_MISSING_MESSAGE}" in lines
    finally:
        t.configure(t.NetworkSettings(mode="direct"))


def test_saving_settings_without_changing_network_mode_preserves_tor_status(tmp_path: Path) -> None:
    (tmp_path / "ab.json").write_text(json.dumps({"Alice": ALICE}))
    (tmp_path / "policy.json").write_text(json.dumps({"caps": {"ETH": {"per_request": "1", "per_recipient": "1"}}}))
    sp = tmp_path / "app_settings.json"
    sp.write_text(
        json.dumps(
            {
                "rpc": "http://127.0.0.1:8545",
                "address_book": "ab.json",
                "policy": "policy.json",
                "llm": {"base_url": "http://127.0.0.1:8080/v1", "model": "m"},
            }
        )
    )
    bridge = _B()
    session = _session(bridge, mode="tor", settings_path=str(sp), env_path=str(tmp_path / ".env"))
    try:
        session.tor_status = (True, "connected (exit IP is a Tor exit)")
        session._publish_page_setup()
        session.apply_page_setup({"cloud_threshold": 12})
        assert bridge.runtime["network"]["tor_ok"] is True
        assert bridge.runtime["network"]["tor_detail"] == "connected (exit IP is a Tor exit)"
        session.apply_page_setup({"cloud_threshold": 12, "own_ip_fallback": "never"})
        assert bridge.runtime["network"]["own_ip_fallback"] == "never"
        assert bridge.runtime["network"]["tor_ok"] is True
        assert bridge.runtime["network"]["tor_detail"] == "connected (exit IP is a Tor exit)"
    finally:
        t.configure(t.NetworkSettings(mode="direct"))


def test_tor_status_reaches_bridge_hello_reply_after_pin_unlock() -> None:
    from access_layer.bridge import BridgeServer

    server = BridgeServer(pin_required=True)
    session = _session(server, mode="tor")
    try:
        session.tor_status = (True, "connected (exit IP is a Tor exit)")
        session._publish_page_setup()
        locked_payload = server._hello_reply_payload()
        assert locked_payload is not None and locked_payload.get("locked") is True
        assert "cloud_setup" not in locked_payload
        server._pin_verified = True
        unlocked_payload = server._hello_reply_payload()
        assert unlocked_payload is not None and unlocked_payload.get("locked") is False
        net = unlocked_payload["cloud_setup"]["network"]
        assert net["tor_ok"] is True
        assert net["tor_detail"] == "connected (exit IP is a Tor exit)"
    finally:
        t.configure(t.NetworkSettings(mode="direct"))
