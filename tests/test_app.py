"""Unit tests for access_layer.app (fake bridge, fake front, FakeRpc only)."""
from __future__ import annotations

import asyncio
from dataclasses import dataclass
import json
import logging
from pathlib import Path
import threading
from typing import Any, Callable, Optional

import pytest
from websockets.asyncio.client import connect

from access_layer.app import AppSession, load_settings
from access_layer.bridge import BridgePrompt, BridgeServer, BridgeSession
from access_layer.core import FakeRpc, ModuleError, PolicyConfig, SignRequest, TokenCap
from access_layer.dag import DictEntry, Node

ACCOUNT = "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266"
ACCOUNT_2 = "0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC"
ALICE = "0x70997970C51812dc3A010C7d01b50e0d17dc79C8"
ALICE_WORK = "0x90F79bf6EB2c4f870365E785982E1f101E93b906"
ORIGIN = "http://127.0.0.1:5173"
REPO_ROOT = Path(__file__).resolve().parents[1]


@dataclass
class _FakeTagged:
    text: str
    entries: list[DictEntry]


@dataclass
class _FakePlan:
    nodes: list[Node]
    entries: list[DictEntry]
    dag_text: str
    transcript: list[dict[str, str]]


class _FakeAppBridge:
    """In-memory test double for BridgeSession."""

    def __init__(
        self,
        prompts: list[BridgePrompt],
        *,
        on_question: Optional[Callable[[str, str, list[str]], Optional[str]]] = None,
        on_submit: Optional[Callable[[str, str, SignRequest], dict[str, Any]]] = None,
        on_status: Optional[Callable[[str, str, dict[str, Any]], None]] = None,
    ) -> None:
        self._prompts = list(prompts)
        self.on_question = on_question
        self.on_submit = on_submit
        self.on_status = on_status
        self.started = False
        self.stopped = False
        self.account = prompts[0].account if prompts else ACCOUNT
        self.chain_id = prompts[0].chain_id if prompts else 31337
        self.statuses: list[tuple[str, str, dict[str, Any]]] = []
        self.questions: list[tuple[str, str, list[str]]] = []
        self.submitted: list[tuple[str, str, SignRequest]] = []
        self.forgotten: list[str] = []
        self.ended: list[str] = []
        self._cancel_reasons: dict[str, tuple[str, str]] = {}

    def page_url(self) -> str:
        return "http://127.0.0.1:5173/#token=fake&port=8765"

    def start(self) -> None:
        self.started = True

    def stop(self) -> None:
        self.stopped = True

    def wait_connected(self, timeout: float = 60) -> str:
        return self.account

    def next_prompt(self, timeout: float | None = None) -> BridgePrompt:
        if not self._prompts:
            raise ModuleError("bridge", "stopped", "no more prompts")
        p = self._prompts.pop(0)
        self.account = p.account
        self.chain_id = p.chain_id
        return p

    def begin_run(self, run_id: str, account: Optional[str] = None, chain_id: Optional[int] = None) -> None:
        pass

    def end_run(self, run_id: str) -> None:
        self.ended.append(run_id)

    def set_cancel_reason(self, run_id: str, code: str, message: str) -> None:
        self._cancel_reasons[run_id] = (code, message)

    def cancel_reason(self, run_id: str) -> Optional[tuple[str, str]]:
        return self._cancel_reasons.get(run_id)

    def send_status(self, run_id: str, phase: str, detail: Optional[dict[str, Any]] = None) -> None:
        d = detail if detail is not None else {}
        self.statuses.append((run_id, phase, d))
        if self.on_status is not None:
            self.on_status(run_id, phase, d)

    def ask_question(self, run_id: str, text: str, options: list[str]) -> Optional[str]:
        self.questions.append((run_id, text, list(options)))
        if self.on_question is not None:
            return self.on_question(run_id, text, list(options))
        return options[0] if options else None

    def submit(self, run_id: str, node_id: str, sign_request: SignRequest) -> dict[str, Any]:
        self.submitted.append((run_id, node_id, sign_request))
        if self.on_submit is not None:
            return self.on_submit(run_id, node_id, sign_request)
        return {
            "id": f"{run_id}:{node_id}",
            "status": "success",
            "hash": "0x" + "11" * 32,
            "receipt": {"status": "success", "blockNumber": "1", "gasUsed": "21000"},
            "signature": None,
            "error": None,
            "account": self.account,
        }

    def forget_run(self, run_id: str) -> None:
        self.forgotten.append(run_id)


def _make_rpc(txs: dict[str, dict[str, Any]], *, chain_id_hex: str = "0x7a69") -> FakeRpc:
    def handler(method: str, params: list[Any]) -> Any:
        if method == "eth_chainId":
            return chain_id_hex
        if method == "eth_getBalance":
            return hex(10 * 10**18)
        if method == "eth_getTransactionByHash":
            return txs.get(params[0])
        if method == "eth_getTransactionReceipt":
            if params[0] not in txs:
                return None
            return {"status": "0x1", "blockNumber": "0x1", "gasUsed": "0x5208"}
        raise AssertionError(f"unexpected RPC call: {method} {params!r}")

    return FakeRpc(handler)


def _record_success_submit(
    txs: dict[str, dict[str, Any]],
    sender: str = ACCOUNT,
) -> Callable[[str, str, SignRequest], dict[str, Any]]:
    counter = 0

    def _submit(run_id: str, node_id: str, sr: SignRequest) -> dict[str, Any]:
        nonlocal counter
        counter += 1
        tx_hash = f"0x{counter:064x}"
        assert sr.tx is not None
        txs[tx_hash] = {
            "from": sender,
            "to": sr.tx["to"],
            "value": sr.tx["value"],
            "input": sr.tx["data"],
        }
        return {
            "id": f"{run_id}:{node_id}",
            "status": "success",
            "hash": tx_hash,
            "receipt": {"status": "success", "blockNumber": "1", "gasUsed": "21000"},
            "signature": None,
            "error": None,
            "account": sender,
        }

    return _submit


def _send_policy() -> PolicyConfig:
    return PolicyConfig(
        caps={"ETH": TokenCap(per_request="5.0", per_recipient="5.0")},
        auto_approve_limit={},
    )


def _send_plan(entries: list[DictEntry]) -> _FakePlan:
    nodes = [
        Node(id="n1", type="tool", call="check_registry(<name_1>)", parents=[]),
        Node(id="n2", type="tool", call="send(<output_1>, <amount_1>, <currency_1>)", parents=["n1"]),
    ]
    return _FakePlan(
        nodes=nodes,
        entries=entries,
        dag_text="nodes:\n  - {id: n1, ...}",
        transcript=[{"role": "user", "content": "<user>send <amount_1> <currency_1> to <name_1></user>"}],
    )


def test_prompt_statuses_in_order_and_done():
    txs: dict[str, dict[str, Any]] = {}
    rpc = _make_rpc(txs)
    entries = [
        DictEntry(placeholder="<name_1>", value="Alice", origins={"user"}),
        DictEntry(placeholder="<amount_1>", value="0.5", origins={"user"}),
        DictEntry(placeholder="<currency_1>", value="ETH", origins={"user"}),
    ]
    bridge = _FakeAppBridge(
        [BridgePrompt(id="p-1", text="send 0.5 ETH to Alice", account=ACCOUNT, chain_id=31337)],
        on_submit=_record_success_submit(txs),
    )

    session = AppSession(
        bridge=bridge,
        tagger=lambda text, book: _FakeTagged(text="<user>send <amount_1> <currency_1> to <name_1></user>", entries=entries),
        planner=lambda tagged, book, llm, choose: _send_plan(tagged.entries),
        llm=lambda msgs: "",
        rpc=rpc,
        address_book={"Alice": ALICE},
        policy=_send_policy(),
        run_id_factory=lambda: "run-1",
    )
    session.start()
    session.run_forever()

    assert bridge.started and bridge.stopped
    phases = [phase for _, phase, _ in bridge.statuses]
    assert phases[:5] == ["tagging", "planning", "planning", "checking", "running"]
    assert phases[-1] == "done"

    # Second planning status carries the DAG nodes list.
    assert [n["id"] for n in bridge.statuses[2][2]["nodes"]] == ["n1", "n2"]
    # Final done status carries the summary rows.
    rows = bridge.statuses[-1][2]["rows"]
    assert [r["id"] for r in rows] == ["n1", "n2"]
    assert all(r["status"] == "ok" for r in rows)
    assert bridge.forgotten == ["run-1"]
    assert bridge.ended == ["run-1"]


def test_planner_error_sends_status_error_and_continues():
    txs: dict[str, dict[str, Any]] = {}
    rpc = _make_rpc(txs)
    entries = [
        DictEntry(placeholder="<name_1>", value="Alice", origins={"user"}),
        DictEntry(placeholder="<amount_1>", value="0.2", origins={"user"}),
        DictEntry(placeholder="<currency_1>", value="ETH", origins={"user"}),
    ]
    prompts = [
        BridgePrompt(id="p-1", text="bad request", account=ACCOUNT, chain_id=31337),
        BridgePrompt(id="p-2", text="send 0.2 ETH to Alice", account=ACCOUNT, chain_id=31337),
    ]
    bridge = _FakeAppBridge(prompts, on_submit=_record_success_submit(txs))
    calls = 0

    def fake_planner(tagged, book, llm, choose):
        nonlocal calls
        calls += 1
        if calls == 1:
            raise ModuleError("front.planner", "plan_failed", "model returned prose twice")
        return _send_plan(tagged.entries)

    ids = iter(["run-1", "run-2"])
    session = AppSession(
        bridge=bridge,
        tagger=lambda text, book: _FakeTagged(text="<user>...</user>", entries=entries),
        planner=fake_planner,
        llm=lambda msgs: "",
        rpc=rpc,
        address_book={"Alice": ALICE},
        policy=_send_policy(),
        run_id_factory=lambda: next(ids),
    )
    session.run_forever()

    run1_statuses = [st for st in bridge.statuses if st[0] == "run-1"]
    run2_statuses = [st for st in bridge.statuses if st[0] == "run-2"]
    assert run1_statuses[-1][1] == "error"
    assert run1_statuses[-1][2] == {
        "module": "front.planner",
        "code": "plan_failed",
        "message": "model returned prose twice",
    }
    assert run2_statuses[-1][1] == "done"
    assert bridge.forgotten == ["run-1", "run-2"]


def test_busy_and_not_connected_with_real_bridge():
    txs: dict[str, dict[str, Any]] = {}
    rpc = _make_rpc(txs)
    srv = BridgeServer(port=0, token="t" * 43)
    bridge = BridgeSession(srv, timeout=5)
    entries = [
        DictEntry(placeholder="<name_1>", value="Alice", origins={"user"}),
        DictEntry(placeholder="<amount_1>", value="0.1", origins={"user"}),
        DictEntry(placeholder="<currency_1>", value="ETH", origins={"user"}),
    ]

    def planner_with_question(tagged, book, llm, choose):
        picked = choose("Confirm contact?", ["Alice"])
        assert picked == "Alice"
        return _send_plan(tagged.entries)

    session = AppSession(
        bridge=bridge,
        tagger=lambda text, book: _FakeTagged(text="<user>send <amount_1> <currency_1> to <name_1></user>", entries=entries),
        planner=planner_with_question,
        llm=lambda msgs: "",
        rpc=rpc,
        address_book={"Alice": ALICE},
        policy=_send_policy(),
        connect_timeout=5,
        run_id_factory=lambda: "run-live-1",
    )

    received: list[dict[str, Any]] = []
    page_errors: list[BaseException] = []

    def run_page() -> None:
        async def _client() -> None:
            async with connect(f"ws://127.0.0.1:{srv.port}/?token={srv.token}", origin=ORIGIN) as ws:
                # Prompt before hello -> status error not_connected.
                await ws.send(json.dumps({"v": 1, "type": "prompt", "id": "p-0", "text": "hi"}))
                m0 = json.loads(await ws.recv())
                received.append(m0)

                # Connect wallet via hello, then send prompt 1.
                await ws.send(json.dumps({"v": 1, "type": "hello", "address": ACCOUNT, "chainId": 31337, "wallet": "Fake"}))
                await ws.send(json.dumps({"v": 1, "type": "prompt", "id": "p-1", "text": "send 0.1 ETH to Alice"}))

                # Wait until question arrives (run 1 is active), then send second prompt -> busy.
                while True:
                    m = json.loads(await ws.recv())
                    received.append(m)
                    if m.get("type") == "question":
                        await ws.send(json.dumps({"v": 1, "type": "prompt", "id": "p-2", "text": "second"}))
                        busy_msg = json.loads(await ws.recv())
                        received.append(busy_msg)
                        await ws.send(json.dumps({"v": 1, "type": "answer", "id": m["id"], "value": "Alice"}))
                    elif m.get("type") == "request":
                        tx_hash = "0x" + "55" * 32
                        txs[tx_hash] = {
                            "from": ACCOUNT,
                            "to": m["tx"]["to"],
                            "value": m["tx"]["value"],
                            "input": m["tx"]["data"],
                        }
                        await ws.send(
                            json.dumps(
                                {
                                    "v": 1,
                                    "type": "result",
                                    "id": m["id"],
                                    "status": "success",
                                    "hash": tx_hash,
                                    "receipt": {"status": "success", "blockNumber": "1", "gasUsed": "21000"},
                                }
                            )
                        )
                    elif m.get("type") == "status" and m.get("phase") == "done":
                        break

        try:
            asyncio.run(_client())
        except BaseException as exc:  # noqa: BLE001
            page_errors.append(exc)

    bridge.start()
    page_thread = threading.Thread(target=run_page, daemon=True)
    page_thread.start()
    try:
        bridge.wait_connected(timeout=5)
        session.run_once(timeout=5)
        page_thread.join(timeout=5)
        assert not page_errors
        err_codes = [m["detail"]["code"] for m in received if m.get("type") == "status" and m.get("phase") == "error"]
        assert err_codes == ["not_connected", "busy"]
        assert received[-1]["type"] == "status" and received[-1]["phase"] == "done"
    finally:
        session.stop()


def _run_deny_scenario():
    rpc = _make_rpc({})
    entries = [
        DictEntry(placeholder="<name_1>", value="Alice", origins={"user"}),
        DictEntry(placeholder="<amount_1>", value="0.5", origins={"user"}),
        DictEntry(placeholder="<amount_2>", value="0.5", origins={"user"}),
        DictEntry(placeholder="<currency_1>", value="ETH", origins={"user"}),
    ]
    nodes = [
        Node(id="n1", type="tool", call="check_registry(<name_1>)", parents=[]),
        Node(id="n2", type="tool", call="send(<output_1>, <amount_1>, <currency_1>)", parents=["n1"]),
        Node(id="n3", type="tool", call="send(<output_1>, <amount_2>, <currency_1>)", parents=["n1", "n2"]),
    ]

    def on_submit(run_id: str, node_id: str, sr: SignRequest) -> dict[str, Any]:
        return {
            "id": f"{run_id}:{node_id}",
            "status": "rejected",
            "hash": None,
            "receipt": {},
            "signature": None,
            "error": "user denied",
            "account": ACCOUNT,
        }

    bridge = _FakeAppBridge(
        [BridgePrompt(id="p-deny", text="send twice", account=ACCOUNT, chain_id=31337)],
        on_submit=on_submit,
    )
    session = AppSession(
        bridge=bridge,
        tagger=lambda text, book: _FakeTagged(text="<user>send twice</user>", entries=entries),
        planner=lambda tagged, book, llm, choose: _FakePlan(
            nodes=nodes, entries=tagged.entries, dag_text="...", transcript=[]
        ),
        llm=lambda msgs: "",
        rpc=rpc,
        address_book={"Alice": ALICE},
        policy=_send_policy(),
        run_id_factory=lambda: "run-deny",
    )
    session.run_forever()
    return bridge


def test_deny_cancels_whole_run():
    bridge = _run_deny_scenario()
    # Only n2 was submitted; n3 was never submitted because n2 rejection cancelled the run.
    assert [nid for _, nid, _ in bridge.submitted] == ["n2"]
    assert bridge.statuses[-1][1] == "error"
    node_updates = {d["id"]: d["status"] for _, p, d in bridge.statuses if p == "running" and "id" in d}
    assert node_updates["n3"] == "stray"
    assert bridge.forgotten == ["run-deny"]


def test_deny_marks_status_denied():
    bridge = _run_deny_scenario()
    final_n2 = [d for _, p, d in bridge.statuses if p == "running" and d.get("id") == "n2"][-1]
    assert final_n2["status"] == "denied"
    assert bridge.statuses[-1] == (
        "run-deny",
        "error",
        {"module": "dag.executor", "code": "denied", "message": "user denied signing"},
    )


def test_stop_cancels_run_and_continues():
    txs: dict[str, dict[str, Any]] = {}
    rpc = _make_rpc(txs)
    entries = [
        DictEntry(placeholder="<name_1>", value="Alice", origins={"user"}),
        DictEntry(placeholder="<amount_1>", value="0.1", origins={"user"}),
        DictEntry(placeholder="<currency_1>", value="ETH", origins={"user"}),
    ]
    prompts = [
        BridgePrompt(id="p-1", text="first", account=ACCOUNT, chain_id=31337),
        BridgePrompt(id="p-2", text="second", account=ACCOUNT, chain_id=31337),
    ]

    def on_question(run_id: str, text: str, options: list[str]) -> Optional[str]:
        if run_id == "run-1":
            bridge.set_cancel_reason(run_id, "stopped", "run stopped by user")
            raise ModuleError("bridge", "run_stopped", "run stopped by user")
        return "yes"

    bridge = _FakeAppBridge(prompts, on_question=on_question, on_submit=_record_success_submit(txs))

    def fake_planner(tagged, book, llm, choose):
        if choose("Proceed?", ["yes", "no"]) != "yes":
            raise AssertionError("expected yes")
        return _send_plan(tagged.entries)

    ids = iter(["run-1", "run-2"])
    session = AppSession(
        bridge=bridge,
        tagger=lambda text, book: _FakeTagged(text="<user>...</user>", entries=entries),
        planner=fake_planner,
        llm=lambda msgs: "",
        rpc=rpc,
        address_book={"Alice": ALICE},
        policy=_send_policy(),
        run_id_factory=lambda: next(ids),
    )
    session.run_forever()

    r1_err = [d for rid, p, d in bridge.statuses if rid == "run-1" and p == "error"]
    assert r1_err == [{"module": "app", "code": "stopped", "message": "run stopped by user"}]
    assert [p for rid, p, _ in bridge.statuses if rid == "run-2"][-1] == "done"
    assert bridge.forgotten == ["run-1", "run-2"]


def test_wallet_change_mid_run_cancels_and_uses_prompt_snapshot():
    txs: dict[str, dict[str, Any]] = {}
    rpc = _make_rpc(txs)
    entries = [
        DictEntry(placeholder="<name_1>", value="Alice", origins={"user"}),
        DictEntry(placeholder="<amount_1>", value="0.1", origins={"user"}),
        DictEntry(placeholder="<currency_1>", value="ETH", origins={"user"}),
    ]
    prompts = [
        BridgePrompt(id="p-1", text="send 1", account=ACCOUNT, chain_id=31337),
        BridgePrompt(id="p-2", text="send 2", account=ACCOUNT_2, chain_id=31337),
    ]
    seen_submit_accounts: list[str] = []

    def on_submit(run_id: str, node_id: str, sr: SignRequest) -> dict[str, Any]:
        if run_id == "run-1":
            seen_submit_accounts.append(bridge.account)
            # Simulate wallet changing mid-run during submit.
            bridge.account = ACCOUNT_2
            bridge.set_cancel_reason(run_id, "wallet_changed", "wallet account or chain changed during run")
            raise ModuleError("bridge", "wallet_changed", "wallet account or chain changed during run")
        seen_submit_accounts.append(ACCOUNT_2)
        return _record_success_submit(txs, sender=ACCOUNT_2)(run_id, node_id, sr)

    bridge = _FakeAppBridge(prompts, on_submit=on_submit)
    ids = iter(["run-1", "run-2"])
    session = AppSession(
        bridge=bridge,
        tagger=lambda text, book: _FakeTagged(text="<user>...</user>", entries=entries),
        planner=lambda tagged, book, llm, choose: _send_plan(tagged.entries),
        llm=lambda msgs: "",
        rpc=rpc,
        address_book={"Alice": ALICE},
        policy=_send_policy(),
        run_id_factory=lambda: next(ids),
    )
    session.run_forever()

    assert seen_submit_accounts == [ACCOUNT, ACCOUNT_2]
    r1_err = [d for rid, p, d in bridge.statuses if rid == "run-1" and p == "error"]
    assert r1_err == [{"module": "app", "code": "wallet_changed", "message": "wallet account or chain changed during run"}]
    assert [p for rid, p, _ in bridge.statuses if rid == "run-2"][-1] == "done"


def test_ask_user_and_choose_via_page_questions():
    txs: dict[str, dict[str, Any]] = {}
    rpc = _make_rpc(txs)
    entries = [
        DictEntry(placeholder="<name_1>", value="Alice", origins={"user"}),
        DictEntry(placeholder="<amount_1>", value="0.1", origins={"user"}),
        DictEntry(placeholder="<currency_1>", value="ETH", origins={"user"}),
    ]
    nodes = [
        Node(id="n1", type="tool", call="check_registry(<name_1>)", parents=[]),
        Node(id="n2", type="tool", call='ask_user("Really send?")', parents=[]),
        Node(id="n3", type="cond", call="math(<output_2> == 'yes')", parents=["n2"]),
        Node(id="n4", type="cond", call="math(<output_2> != 'yes')", parents=["n2"]),
        Node(id="n5", type="tool", call="send(<output_1>, <amount_1>, <currency_1>)", parents=["n1", "n3"]),
    ]

    def on_question(run_id: str, text: str, options: list[str]) -> Optional[str]:
        if options == ["yes", "no"]:
            return "yes"
        return next(o for o in options if o.startswith("Alice Work"))

    bridge = _FakeAppBridge(
        [BridgePrompt(id="p-q", text="send 0.1 ETH to Alice", account=ACCOUNT, chain_id=31337)],
        on_question=on_question,
        on_submit=_record_success_submit(txs),
    )

    def fake_planner(tagged, book, llm, choose):
        assert choose("Which Alice?", ["Alice", "Alice Work"]) == "Alice Work"
        return _FakePlan(nodes=nodes, entries=tagged.entries, dag_text="...", transcript=[])

    session = AppSession(
        bridge=bridge,
        tagger=lambda text, book: _FakeTagged(text="<user>...</user>", entries=entries),
        planner=fake_planner,
        llm=lambda msgs: "",
        rpc=rpc,
        address_book={"Alice": ALICE, "Alice Work": ALICE_WORK},
        policy=_send_policy(),
        run_id_factory=lambda: "run-q",
    )
    session.run_forever()

    assert len(bridge.questions) == 3
    assert bridge.questions[0][2] == ["Alice", "Alice Work"]
    assert bridge.questions[1][2] == [f"Alice ({ALICE})", f"Alice Work ({ALICE_WORK})"]
    assert bridge.questions[2][2] == ["yes", "no"]
    assert bridge.statuses[-1][1] == "done"
    assert bridge.submitted[0][2].tx["to"] == ALICE_WORK


def test_settings_key_in_file_and_missing_api_key(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    ab_path = tmp_path / "address_book.json"
    pol_path = tmp_path / "policy.json"
    ab_path.write_text(json.dumps({"Alice": ALICE}), encoding="utf-8")
    pol_path.write_text(json.dumps({"caps": {"ETH": {"per_request": "1", "per_recipient": "1"}}}), encoding="utf-8")

    # 1. Key placed in settings file -> key_in_settings_file
    bad_settings = tmp_path / "bad_key.json"
    bad_settings.write_text(
        json.dumps(
            {
                "rpc": "http://127.0.0.1:8545",
                "address_book": "address_book.json",
                "policy": "policy.json",
                "llm": {"base_url": "https://api.example.com/v1", "model": "m", "api_key": "sk-secret"},
            }
        ),
        encoding="utf-8",
    )
    with pytest.raises(ModuleError) as exc1:
        load_settings(bad_settings)
    assert exc1.value.module == "app" and exc1.value.code == "key_in_settings_file"

    # 2. Raw key placed inside api_key_env -> key_in_settings_file
    raw_in_env = tmp_path / "raw_in_env.json"
    raw_in_env.write_text(
        json.dumps(
            {
                "rpc": "http://127.0.0.1:8545",
                "address_book": "address_book.json",
                "policy": "policy.json",
                "llm": {"base_url": "https://api.example.com/v1", "model": "m", "api_key_env": "sk-123456"},
            }
        ),
        encoding="utf-8",
    )
    with pytest.raises(ModuleError) as exc_raw:
        load_settings(raw_in_env)
    assert exc_raw.value.module == "app" and exc_raw.value.code == "key_in_settings_file"

    # 3. Missing env var when base_url is not loopback -> missing_api_key
    monkeypatch.delenv("TEST_APP_LLM_KEY", raising=False)
    remote_settings = tmp_path / "remote.json"
    remote_settings.write_text(
        json.dumps(
            {
                "rpc": "http://127.0.0.1:8545",
                "address_book": "address_book.json",
                "policy": "policy.json",
                "llm": {"base_url": "https://api.example.com/v1", "model": "m", "api_key_env": "TEST_APP_LLM_KEY"},
            }
        ),
        encoding="utf-8",
    )
    with pytest.raises(ModuleError) as exc2:
        load_settings(remote_settings)
    assert exc2.value.module == "app" and exc2.value.code == "missing_api_key"

    # 4. Loopback base_url without env var succeeds
    local_settings = tmp_path / "local.json"
    local_settings.write_text(
        json.dumps(
            {
                "rpc": "http://127.0.0.1:8545",
                "address_book": "address_book.json",
                "policy": "policy.json",
                "llm": {"base_url": "http://127.0.0.1:11434/v1", "model": "llama3", "api_key_env": "TEST_APP_LLM_KEY"},
            }
        ),
        encoding="utf-8",
    )
    loaded_local = load_settings(local_settings)
    assert loaded_local.api_key is None

    # 5. Example settings file loads when env var is populated
    monkeypatch.setenv("ACCESS_LAYER_LLM_API_KEY", "sk-example-secret")
    ex = load_settings(REPO_ROOT / "examples" / "app_settings.json")
    assert ex.llm.model == "gemini-flash-latest"
    assert "sk-example-secret" not in repr(ex)


def test_api_key_and_dict_values_never_in_messages_or_logs(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
    caplog: pytest.LogCaptureFixture,
):
    secret_key = "sk-SENTINEL-SECRET-KEY-98765"
    secret_dict_value = "SuperSecretContactName999"
    monkeypatch.setenv("TEST_SENTINEL_KEY", secret_key)

    ab_path = tmp_path / "address_book.json"
    pol_path = tmp_path / "policy.json"
    settings_path = tmp_path / "app_settings.json"
    ab_path.write_text(json.dumps({secret_dict_value: ALICE}), encoding="utf-8")
    pol_path.write_text(json.dumps({"caps": {"ETH": {"per_request": "2", "per_recipient": "2"}}}), encoding="utf-8")
    settings_path.write_text(
        json.dumps(
            {
                "rpc": "http://127.0.0.1:8545",
                "address_book": "address_book.json",
                "policy": "policy.json",
                "llm": {
                    "base_url": "https://generativelanguage.googleapis.com/v1beta/openai",
                    "model": "gemini-flash-latest",
                    "api_key_env": "TEST_SENTINEL_KEY",
                },
            }
        ),
        encoding="utf-8",
    )

    loaded = load_settings(settings_path)
    assert secret_key not in repr(loaded)

    txs: dict[str, dict[str, Any]] = {}
    rpc = _make_rpc(txs)
    entries = [
        DictEntry(placeholder="<name_1>", value=secret_dict_value, origins={"user"}),
        DictEntry(placeholder="<amount_1>", value="0.25", origins={"user"}),
        DictEntry(placeholder="<currency_1>", value="ETH", origins={"user"}),
    ]
    prompts = [
        BridgePrompt(id="p-1", text=f"send 0.25 ETH to {secret_dict_value}", account=ACCOUNT, chain_id=31337),
        BridgePrompt(id="p-2", text="fail", account=ACCOUNT, chain_id=31337),
    ]
    bridge = _FakeAppBridge(prompts, on_submit=_record_success_submit(txs))

    def fake_planner(tagged, book, llm, choose):
        if len(bridge.statuses) > 6:
            raise ModuleError("front.planner", "plan_failed", f"boom {secret_key}")
        return _FakePlan(
            nodes=[
                Node(id="n1", type="tool", call="check_registry(<name_1>)", parents=[]),
                Node(id="n2", type="tool", call="send(<output_1>, <amount_1>, <currency_1>)", parents=["n1"]),
            ],
            entries=tagged.entries,
            dag_text="nodes: ...",
            transcript=[
                {"role": "user", "content": "<user>send <amount_1> <currency_1> to <name_1></user>"},
                {"role": "assistant", "content": "check_registry(<name_1>) -> send(<output_1>, <amount_1>, <currency_1>)"},
            ],
        )

    ids = iter(["run-ok", "run-err"])
    caplog.set_level(logging.DEBUG)
    session = AppSession(
        bridge=bridge,
        tagger=lambda text, book: _FakeTagged(text="<user>send <amount_1> <currency_1> to <name_1></user>", entries=entries),
        planner=fake_planner,
        llm=lambda msgs: "",
        rpc=rpc,
        address_book=loaded.address_book,
        policy=loaded.policy,
        run_id_factory=lambda: next(ids),
        secret_values=(loaded.api_key or "",),
    )
    session.run_forever()

    all_logs = "\n".join(rec.getMessage() for rec in caplog.records)
    info_logs = "\n".join(rec.getMessage() for rec in caplog.records if rec.levelno >= logging.INFO)
    assert secret_key not in all_logs
    assert secret_dict_value not in info_logs
    assert "<name_1>" in info_logs

    wire_payload = json.dumps(bridge.statuses) + json.dumps(bridge.questions)
    assert secret_key not in wire_payload


def test_session_with_real_front_interface():
    from access_layer.front import make_llm, plan, tag_request

    # make_llm creates a callable without issuing any network requests.
    real_llm_callable = make_llm("http://127.0.0.1:11434/v1", "llama3", None)
    assert callable(real_llm_callable)

    txs: dict[str, dict[str, Any]] = {}
    rpc = _make_rpc(txs)
    bridge = _FakeAppBridge(
        [BridgePrompt(id="p-front", text="send 0.25 ETH to Alice", account=ACCOUNT, chain_id=31337)],
        on_submit=_record_success_submit(txs),
    )

    replies = iter(
        [
            "action: lookup\ncalls:\n  - check_registry(<name_1>)\n",
            (
                "action: plan\n"
                "thought: send ETH to resolved Alice\n"
                "resolved:\n"
                "  <name_1>: <crypto_address_1>\n"
                "tasks:\n"
                "  - id: t1\n"
                "    tool: send\n"
                "    task: send <amount_1> <currency_1> to <crypto_address_1>\n"
            ),
            (
                "action: dag\n"
                "thought: single send\n"
                "nodes:\n"
                "  - id: n1\n"
                "    type: tool\n"
                "    call: send(<crypto_address_1>, <amount_1>, <currency_1>)\n"
                "    parents: []\n"
            ),
        ]
    )

    def fake_llm(messages: list[dict[str, str]]) -> str:
        return next(replies)

    session = AppSession(
        bridge=bridge,
        tagger=tag_request,
        planner=plan,
        llm=fake_llm,
        rpc=rpc,
        address_book={"Alice": ALICE},
        policy=_send_policy(),
        run_id_factory=lambda: "run-front",
    )
    session.start()
    session.run_forever()

    assert bridge.started and bridge.stopped
    assert bridge.statuses[-1][1] == "done"
    assert [nid for _, nid, _ in bridge.submitted] == ["n1"]
    assert bridge.submitted[0][2].tx["to"] == ALICE
