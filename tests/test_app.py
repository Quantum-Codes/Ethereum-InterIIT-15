"""Unit tests for access_layer.app (fake bridge, fake front, FakeRpc only)."""
from __future__ import annotations

import asyncio
from dataclasses import dataclass, field
import json
import logging
from pathlib import Path
import threading
from typing import Any, Callable, Optional

import pytest
from websockets.asyncio.client import connect

from access_layer.app import AppSession, default_doc_text, load_settings
from access_layer.bridge import BridgeAttachment, BridgePrompt, BridgeServer, BridgeSession
from access_layer.core import FakeRpc, ModuleError, PolicyConfig, SignRequest, TokenCap
from access_layer.dag import DictEntry, Node
from access_layer.front import tag_request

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
    attachments: dict[str, str] = field(default_factory=dict)


@dataclass
class _FakePlan:
    nodes: list[Node]
    entries: list[DictEntry]
    dag_text: str
    transcript: list[dict[str, str]]
    used: str = "local"
    complexity: int = 0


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
    assert phases[:6] == ["tagging", "tagging", "planning", "planning", "checking", "running"]
    assert phases[-1] == "done"

    assert bridge.statuses[1][2] == {"manifest": []}
    # Second planning status carries the DAG nodes list, model, and complexity.
    assert [n["id"] for n in bridge.statuses[3][2]["nodes"]] == ["n1", "n2"]
    assert bridge.statuses[3][2]["model"] == "local"
    assert isinstance(bridge.statuses[3][2]["complexity"], int)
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
        llm_is_local=True,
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
        llm_is_local=True,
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
        llm_is_local=True,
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
    assert ex.llm.base_url == "http://127.0.0.1:8080/v1"
    assert ex.cloud_llm is not None and ex.cloud_llm.model == "gemini-flash-latest"
    assert ex.cloud_threshold == 10
    assert ex.allow_remote_extractor is False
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

    seen_calls: list[list[dict[str, str]]] = []
    replies = iter(
        [
            "action: lookup\ncalls:\n  - check_registry(<name_1>)\n",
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
        seen_calls.append(messages)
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

    assert len(seen_calls) == 2
    assert bridge.started and bridge.stopped
    assert bridge.statuses[-1][1] == "done"
    assert [nid for _, nid, _ in bridge.submitted] == ["n1"]
    assert bridge.submitted[0][2].tx["to"] == ALICE


def test_default_doc_text_formats_and_errors():
    assert default_doc_text(b"hello world", "text/plain") == "hello world"
    assert default_doc_text(b"# heading", "text/markdown; charset=utf-8") == "# heading"
    assert default_doc_text(b"a,b\n1,2\n", "text/csv") == "a,b\n1,2\n"

    bad_bytes = b"\xff\xfeSECRET_RAW_BYTES"
    with pytest.raises(ModuleError) as enc_exc:
        default_doc_text(bad_bytes, "text/plain")
    assert enc_exc.value.module == "app" and enc_exc.value.code == "bad_attachment_encoding"
    assert "SECRET_RAW_BYTES" not in enc_exc.value.message

    with pytest.raises(ModuleError) as pdf_exc:
        default_doc_text(b"%PDF-1.4", "application/pdf")
    assert pdf_exc.value.module == "app" and pdf_exc.value.code == "pdf_extractor_missing"

    for bad_mime in ("text/html", "image/png", "application/octet-stream"):
        with pytest.raises(ModuleError) as mime_exc:
            default_doc_text(b"<html>hi</html>", bad_mime)
        assert mime_exc.value.module == "app" and mime_exc.value.code == "unsupported_attachment_type"


def test_pdf_attachment_fails_without_doc_text_and_succeeds_when_injected():
    txs: dict[str, dict[str, Any]] = {}
    rpc = _make_rpc(txs)
    pdf_bytes = b"%PDF-1.4\nfake invoice payload"

    bridge1 = _FakeAppBridge(
        [
            BridgePrompt(
                id="p-pdf-fail",
                text="check this doc",
                account=ACCOUNT,
                chain_id=31337,
                attachments=[BridgeAttachment(kind="doc", mime="application/pdf", data=pdf_bytes)],
            )
        ]
    )
    session1 = AppSession(
        bridge=bridge1,
        tagger=tag_request,
        planner=lambda tagged, book, llm, choose: _FakePlan(nodes=[], entries=tagged.entries, dag_text="", transcript=[]),
        llm=lambda msgs: "",
        rpc=rpc,
        address_book={"Alice": ALICE},
        policy=_send_policy(),
        llm_is_local=True,
        run_id_factory=lambda: "run-pdf-1",
    )
    session1.run_forever()
    err_details = [d for _, p, d in bridge1.statuses if p == "error"]
    assert len(err_details) == 1
    assert err_details[0]["module"] == "app" and err_details[0]["code"] == "pdf_extractor_missing"

    seen_docs: list[bytes] = []
    bridge2 = _FakeAppBridge(
        [
            BridgePrompt(
                id="p-pdf-ok",
                text="check this doc",
                account=ACCOUNT,
                chain_id=31337,
                attachments=[BridgeAttachment(kind="doc", mime="application/pdf", data=pdf_bytes)],
            )
        ],
        on_submit=_record_success_submit(txs),
    )
    entries = [
        DictEntry(placeholder="<name_1>", value="Alice", origins={"user"}),
        DictEntry(placeholder="<amount_1>", value="0.1", origins={"user"}),
        DictEntry(placeholder="<currency_1>", value="ETH", origins={"user"}),
    ]
    nodes = [
        Node(id="n1", type="tool", call="check_registry(<name_1>)", parents=[]),
        Node(id="n2", type="tool", call="send(<output_1>, <amount_1>, <currency_1>)", parents=["n1"]),
    ]
    captured_attachments: list[dict[str, str]] = []

    def pdf_extract(data: bytes, mime: str) -> str:
        assert mime == "application/pdf"
        seen_docs.append(data)
        return "Extracted invoice text for Alice"

    def capturing_planner(tagged, book, llm, choose):
        captured_attachments.append(dict(tagged.attachments))
        return _FakePlan(nodes=nodes, entries=tagged.entries + entries, dag_text="", transcript=[])

    session2 = AppSession(
        bridge=bridge2,
        tagger=tag_request,
        planner=capturing_planner,
        llm=lambda msgs: "",
        rpc=rpc,
        address_book={"Alice": ALICE},
        policy=_send_policy(),
        llm_is_local=True,
        doc_text=pdf_extract,
        run_id_factory=lambda: "run-pdf-2",
    )
    session2.run_forever()
    assert seen_docs == [pdf_bytes]
    assert captured_attachments == [{"<doc_1>": "Extracted invoice text for Alice"}]
    assert bridge2.statuses[-1][1] == "done", bridge2.statuses[-1]


def test_paste_attachment_kind_is_gone_and_marker_is_plain_text():
    # Team ruling 14 Nov: a paste is ordinary request text; the attachment kind no longer exists.
    import pydantic

    with pytest.raises(pydantic.ValidationError):
        BridgeAttachment(kind="paste", text="only one paste")  # type: ignore[arg-type]
    # U+FFFC in the request is stripped like any invisible character, with no marker error.
    tagged = tag_request("pay ￼ and ￼ 5 USDC", {})
    assert "￼" not in tagged.text
    assert tagged.attachments == {}


def test_tool_context_receives_attachments_extract_fetch_url_search(monkeypatch: pytest.MonkeyPatch):
    rpc = _make_rpc({})
    captured: list[Any] = []

    def fake_run_dag(nodes, dict_entries, ctx, **kwargs):
        captured.append(ctx)
        from access_layer.dag import RunReport

        return RunReport(
            run_id=ctx.run_id,
            status={"n1": "ok"},
            outputs={"n1": "Alice"},
            order=["n1"],
        )

    monkeypatch.setattr("access_layer.app.session.run_dag", fake_run_dag)

    bridge = _FakeAppBridge(
        [
            BridgePrompt(
                id="p-ctx",
                text="send 1 ETH to \ufffc",
                account=ACCOUNT,
                chain_id=31337,
                attachments=[
                    BridgeAttachment(kind="doc", mime="text/plain", data=b"invoice note"),
                ],
            )
        ]
    )
    session = AppSession(
        bridge=bridge,
        tagger=tag_request,
        planner=lambda tagged, book, llm, choose: _FakePlan(
            nodes=[Node(id="n1", type="tool", call="check_registry(<name_1>)", parents=[])],
            entries=[DictEntry(placeholder="<name_1>", value="Alice", origins={"user"})],
            dag_text="",
            transcript=[],
        ),
        llm=lambda msgs: "unused",
        rpc=rpc,
        address_book={"Alice": ALICE},
        policy=_send_policy(),
        llm_is_local=True,
        run_id_factory=lambda: "run-ctx",
    )
    session.run_forever()

    assert bridge.statuses[-1][1] == "done"
    assert len(captured) == 1
    ctx = captured[0]
    assert ctx.attachments == {"<doc_1>": "invoice note"}
    assert callable(ctx.extract)
    assert callable(ctx.fetch_url)
    assert callable(ctx.search)


def test_cloud_llm_and_threshold_passed_to_planner_and_status():
    txs: dict[str, dict[str, Any]] = {}
    rpc = _make_rpc(txs)
    local_llm = lambda messages: ""
    cloud_llm = lambda messages: ""
    seen_args: list[tuple[Any, Any, int]] = []

    def fake_planner(tagged, book, llm, choose, *, cloud_llm=None, threshold=10):
        seen_args.append((llm, cloud_llm, threshold))
        plan_res = _send_plan(tagged.entries)
        plan_res.used = "cloud"
        plan_res.complexity = 15
        return plan_res

    bridge = _FakeAppBridge(
        [BridgePrompt(id="p-cloud", text="send 0.5 ETH to Alice", account=ACCOUNT, chain_id=31337)],
        on_submit=_record_success_submit(txs),
    )
    session = AppSession(
        bridge=bridge,
        tagger=tag_request,
        planner=fake_planner,
        llm=local_llm,
        cloud_llm=cloud_llm,
        cloud_threshold=7,
        rpc=rpc,
        address_book={"Alice": ALICE},
        policy=_send_policy(),
        run_id_factory=lambda: "run-cloud",
    )
    session.run_forever()

    assert seen_args == [(local_llm, cloud_llm, 7)]
    tagging_with_manifest = [d for _, p, d in bridge.statuses if p == "tagging" and "manifest" in d]
    assert tagging_with_manifest == [{"manifest": []}]
    planning_done = [d for _, p, d in bridge.statuses if p == "planning" and "nodes" in d]
    assert len(planning_done) == 1
    assert planning_done[0]["model"] == "cloud"
    assert planning_done[0]["complexity"] == 15
    assert bridge.statuses[-1][1] == "done"


def test_extractor_locality_rule_combinations(caplog: pytest.LogCaptureFixture):
    rpc = _make_rpc({})
    extractor_calls: list[str] = []

    def spy_extractor_factory(_llm):
        def _extract(text: str, qtype: str, desc: str) -> str:
            extractor_calls.append(desc)
            return "42" if qtype == "amount" else "SUMMARY"

        return _extract

    # 1. Remote llm + allow_remote_extractor=False + doc attachment -> warns ONCE on tagging + local log, does not block
    bridge1 = _FakeAppBridge(
        [
            BridgePrompt(
                id="p-rem-att",
                text="check doc",
                account=ACCOUNT,
                chain_id=31337,
                attachments=[BridgeAttachment(kind="doc", mime="text/plain", data=b"SECRET_INVOICE_999")],
            )
        ]
    )
    caplog.set_level(logging.WARNING)
    caplog.clear()
    session1 = AppSession(
        bridge=bridge1,
        tagger=tag_request,
        planner=lambda tagged, book, llm, choose, **kwargs: _FakePlan(
            nodes=[Node(id="n1", type="tool", call='doc_search(<doc_1>, "text", "summary")', parents=[])],
            entries=tagged.entries,
            dag_text="",
            transcript=[],
        ),
        llm=lambda msgs: "",
        rpc=rpc,
        address_book={},
        policy=_send_policy(),
        llm_is_local=False,
        allow_remote_extractor=False,
        extractor_factory=spy_extractor_factory,
        run_id_factory=lambda: "run-loc-1",
    )
    session1.run_forever()
    assert bridge1.statuses[-1][1] == "done"
    assert extractor_calls == ["summary"]
    warn_phases1 = [(p, d.get("warnings")) for _, p, d in bridge1.statuses if d.get("warnings")]
    assert warn_phases1 == [("tagging", ["extractor_not_local"])]
    assert any(rec.levelno == logging.WARNING and "extractor_not_local" in rec.getMessage() for rec in caplog.records)
    assert "SECRET_INVOICE_999" not in "\n".join(r.getMessage() for r in caplog.records)

    # 2. Remote llm + allow_remote_extractor=False + no attachments + websearch node -> warns on checking, does not block
    extractor_calls.clear()
    caplog.clear()
    bridge2 = _FakeAppBridge(
        [BridgePrompt(id="p-rem-web", text="look up something", account=ACCOUNT, chain_id=31337)]
    )
    session2 = AppSession(
        bridge=bridge2,
        tagger=tag_request,
        planner=lambda tagged, book, llm, choose: _FakePlan(
            nodes=[Node(id="n1", type="tool", call='websearch("eth price", "amount", "eth price")', parents=[])],
            entries=tagged.entries,
            dag_text="",
            transcript=[],
        ),
        llm=lambda msgs: "",
        rpc=rpc,
        address_book={},
        policy=_send_policy(),
        llm_is_local=False,
        allow_remote_extractor=False,
        extractor_factory=spy_extractor_factory,
        search=lambda q: "price 42 USD",
        fetch_url=lambda u: "price 42 USD",
        run_id_factory=lambda: "run-loc-2",
    )
    session2.run_forever()
    assert bridge2.statuses[-1][1] == "done", bridge2.statuses[-1]
    assert extractor_calls == ["eth price"]
    warn_phases2 = [(p, d.get("warnings")) for _, p, d in bridge2.statuses if d.get("warnings")]
    assert warn_phases2 == [("checking", ["extractor_not_local"])]
    assert any(rec.levelno == logging.WARNING and "extractor_not_local" in rec.getMessage() for rec in caplog.records)

    # 3. Remote llm + allow_remote_extractor=False + doc_search node (via tagger attachment) -> warns on checking
    extractor_calls.clear()
    caplog.clear()
    bridge3 = _FakeAppBridge(
        [BridgePrompt(id="p-rem-doc", text="read", account=ACCOUNT, chain_id=31337)]
    )
    session3 = AppSession(
        bridge=bridge3,
        tagger=lambda text, book, atts=(): _FakeTagged(
            text="<user>read</user>",
            entries=[],
            attachments={"<doc_1>": "some text"},
        ),
        planner=lambda tagged, book, llm, choose: _FakePlan(
            nodes=[Node(id="n1", type="tool", call='doc_search(<doc_1>, "text", "summary")', parents=[])],
            entries=[],
            dag_text="",
            transcript=[],
        ),
        llm=lambda msgs: "",
        rpc=rpc,
        address_book={},
        policy=_send_policy(),
        llm_is_local=False,
        allow_remote_extractor=False,
        extractor_factory=spy_extractor_factory,
        run_id_factory=lambda: "run-loc-3",
    )
    session3.run_forever()
    assert bridge3.statuses[-1][1] == "done"
    assert extractor_calls == ["summary"]
    assert [(p, d.get("warnings")) for _, p, d in bridge3.statuses if d.get("warnings")] == [
        ("checking", ["extractor_not_local"])
    ]

    # 4. Remote llm + allow_remote_extractor=True + attachment + doc_search -> allowed with NO warning
    caplog.clear()
    bridge4 = _FakeAppBridge(
        [
            BridgePrompt(
                id="p-rem-ok",
                text="check",
                account=ACCOUNT,
                chain_id=31337,
                attachments=[BridgeAttachment(kind="doc", mime="text/plain", data=b"Ref code ABC123")],
            )
        ]
    )
    session4 = AppSession(
        bridge=bridge4,
        tagger=tag_request,
        planner=lambda tagged, book, llm, choose: _FakePlan(
            nodes=[Node(id="n1", type="tool", call='doc_search(<doc_1>, "text", "reference code")', parents=[])],
            entries=tagged.entries,
            dag_text="",
            transcript=[],
        ),
        llm=lambda msgs: "",
        rpc=rpc,
        address_book={},
        policy=_send_policy(),
        llm_is_local=False,
        allow_remote_extractor=True,
        extractor_factory=lambda _llm: (lambda text, qtype, desc: "ABC123"),
        run_id_factory=lambda: "run-loc-4",
    )
    session4.run_forever()
    assert bridge4.statuses[-1][1] == "done"
    assert [d for _, _, d in bridge4.statuses if "warnings" in d] == []
    assert not any("extractor_not_local" in r.getMessage() for r in caplog.records)

    # 5. Local llm + allow_remote_extractor=False + attachment -> allowed with NO warning
    caplog.clear()
    bridge5 = _FakeAppBridge(
        [
            BridgePrompt(
                id="p-local-ok",
                text="check",
                account=ACCOUNT,
                chain_id=31337,
                attachments=[BridgeAttachment(kind="doc", mime="text/plain", data=b"Ref code XYZ789")],
            )
        ]
    )
    session5 = AppSession(
        bridge=bridge5,
        tagger=tag_request,
        planner=lambda tagged, book, llm, choose: _FakePlan(
            nodes=[Node(id="n1", type="tool", call='doc_search(<doc_1>, "text", "reference code")', parents=[])],
            entries=tagged.entries,
            dag_text="",
            transcript=[],
        ),
        llm=lambda msgs: "",
        rpc=rpc,
        address_book={},
        policy=_send_policy(),
        llm_is_local=True,
        allow_remote_extractor=False,
        extractor_factory=lambda _llm: (lambda text, qtype, desc: "XYZ789"),
        run_id_factory=lambda: "run-loc-5",
    )
    session5.run_forever()
    assert bridge5.statuses[-1][1] == "done"
    assert [d for _, _, d in bridge5.statuses if "warnings" in d] == []
    assert not any("extractor_not_local" in r.getMessage() for r in caplog.records)


def test_settings_old_and_new_cloud_keys(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    ab_path = tmp_path / "address_book.json"
    pol_path = tmp_path / "policy.json"
    ab_path.write_text(json.dumps({"Alice": ALICE}), encoding="utf-8")
    pol_path.write_text(json.dumps({"caps": {"ETH": {"per_request": "1", "per_recipient": "1"}}}), encoding="utf-8")

    # Old settings file without cloud keys still loads with safe defaults.
    old_path = tmp_path / "old.json"
    old_path.write_text(
        json.dumps(
            {
                "rpc": "http://127.0.0.1:8545",
                "address_book": "address_book.json",
                "policy": "policy.json",
                "llm": {"base_url": "http://127.0.0.1:8080/v1", "model": "local-model"},
            }
        ),
        encoding="utf-8",
    )
    old = load_settings(old_path)
    assert old.cloud_llm is None
    assert old.cloud_api_key is None
    assert old.cloud_threshold == 10
    assert old.allow_remote_extractor is False

    # New settings file validates cloud_llm, cloud_threshold, allow_remote_extractor, and protects cloud key.
    monkeypatch.setenv("TEST_CLOUD_KEY", "sk-CLOUD-SECRET-XYZ")
    new_path = tmp_path / "new.json"
    new_path.write_text(
        json.dumps(
            {
                "rpc": "http://127.0.0.1:8545",
                "address_book": "address_book.json",
                "policy": "policy.json",
                "llm": {"base_url": "http://127.0.0.1:8080/v1", "model": "local-model"},
                "cloud_llm": {
                    "base_url": "https://api.example.com/v1",
                    "model": "cloud-model",
                    "api_key_env": "TEST_CLOUD_KEY",
                },
                "cloud_threshold": 5,
                "allow_remote_extractor": True,
            }
        ),
        encoding="utf-8",
    )
    loaded = load_settings(new_path)
    assert loaded.cloud_llm is not None and loaded.cloud_llm.model == "cloud-model"
    assert loaded.cloud_api_key == "sk-CLOUD-SECRET-XYZ"
    assert loaded.cloud_threshold == 5
    assert loaded.allow_remote_extractor is True
    assert "sk-CLOUD-SECRET-XYZ" not in repr(loaded)

    # Bad cloud_threshold rejected.
    bad_thresh = tmp_path / "bad_thresh.json"
    bad_thresh.write_text(
        json.dumps(
            {
                "rpc": "http://127.0.0.1:8545",
                "address_book": "address_book.json",
                "policy": "policy.json",
                "llm": {"base_url": "http://127.0.0.1:8080/v1", "model": "local-model"},
                "cloud_threshold": 0,
            }
        ),
        encoding="utf-8",
    )
    with pytest.raises(ModuleError) as exc_t:
        load_settings(bad_thresh)
    assert exc_t.value.module == "app" and exc_t.value.code == "bad_settings"


def test_attachment_text_never_in_status_logs_or_errors(caplog: pytest.LogCaptureFixture):
    secret_doc = "CONFIDENTIAL_DOCUMENT_BODY_555 pay Alice 0.1 ETH"
    txs: dict[str, dict[str, Any]] = {}
    rpc = _make_rpc(txs)

    bridge = _FakeAppBridge(
        [
            BridgePrompt(
                id="p-sec-ok",
                text="check document",
                account=ACCOUNT,
                chain_id=31337,
                attachments=[
                    BridgeAttachment(kind="doc", mime="text/plain", data=secret_doc.encode("utf-8")),
                ],
            ),
            BridgePrompt(
                id="p-sec-pdf",
                text="read pdf",
                account=ACCOUNT,
                chain_id=31337,
                attachments=[BridgeAttachment(kind="doc", mime="application/pdf", data=secret_doc.encode("utf-8"))],
            ),
        ],
        on_submit=_record_success_submit(txs),
    )

    caplog.set_level(logging.DEBUG)
    ids = iter(["run-sec-1", "run-sec-2"])
    session = AppSession(
        bridge=bridge,
        tagger=tag_request,
        planner=lambda tagged, book, llm, choose: _FakePlan(
            nodes=[
                Node(id="n1", type="tool", call="check_registry(<name_1>)", parents=[]),
                Node(id="n2", type="tool", call="send(<output_1>, <amount_1>, <currency_1>)", parents=["n1"]),
            ],
            entries=tagged.entries
            + [
                DictEntry(placeholder="<name_1>", value="Alice", origins={"user"}),
                DictEntry(placeholder="<amount_1>", value="0.1", origins={"user"}),
                DictEntry(placeholder="<currency_1>", value="ETH", origins={"user"}),
            ],
            dag_text="nodes: []",
            transcript=[{"role": "user", "content": tagged.text}],
        ),
        llm=lambda msgs: "",
        rpc=rpc,
        address_book={"Alice": ALICE},
        policy=_send_policy(),
        llm_is_local=True,
        run_id_factory=lambda: next(ids),
    )
    session.run_forever()

    all_logs = "\n".join(rec.getMessage() for rec in caplog.records)
    wire = json.dumps(bridge.statuses) + json.dumps(bridge.questions)
    assert secret_doc not in all_logs
    assert secret_doc not in wire
    assert "<doc_1>" in all_logs


def test_invoice_document_end_to_end_marks_summary_untrusted():
    txs: dict[str, dict[str, Any]] = {}
    rpc = _make_rpc(txs)
    invoice_text = (
        f"ACME SUPPLIES INVOICE #2026-09\n"
        f"Payee address: {ALICE}\n"
        f"Total due: 0.35 ETH\n"
    ).encode("utf-8")

    # Four-node invoice DAG from docs/specs/WP7_dag_attachments.md
    invoice_nodes = [
        Node(id="n1", type="tool", call='doc_search(<doc_1>, "address", "payee address")', parents=[]),
        Node(id="n2", type="tool", call='doc_search(<doc_1>, "amount", "invoice total due")', parents=[]),
        Node(id="n3", type="tool", call='doc_search(<doc_1>, "currency", "invoice currency")', parents=[]),
        Node(id="n4", type="tool", call="send(<output_1>, <output_2>, <output_3>)", parents=["n1", "n2", "n3"]),
    ]

    def fake_planner(tagged, book, llm, choose, **kwargs):
        assert "<doc_1>" in tagged.attachments
        return _FakePlan(
            nodes=invoice_nodes,
            entries=tagged.entries,
            dag_text="nodes: ...",
            transcript=[{"role": "user", "content": tagged.text}],
        )

    def fake_extract(text: str, qtype: str, description: str) -> str:
        assert "ACME SUPPLIES" in text
        if qtype == "address":
            return ALICE
        if qtype == "amount":
            return "0.35"
        if qtype == "currency":
            return "ETH"
        return "not_found"

    bridge = _FakeAppBridge(
        [
            BridgePrompt(
                id="p-inv",
                text="pay this invoice",
                account=ACCOUNT,
                chain_id=31337,
                attachments=[BridgeAttachment(kind="doc", mime="text/plain", data=invoice_text)],
            )
        ],
        on_submit=_record_success_submit(txs),
    )

    session = AppSession(
        bridge=bridge,
        tagger=tag_request,
        planner=fake_planner,
        llm=lambda msgs: "",
        rpc=rpc,
        address_book={},
        policy=_send_policy(),
        llm_is_local=True,
        extractor_factory=lambda _llm: fake_extract,
        run_id_factory=lambda: "run-invoice",
    )
    session.start()
    session.run_forever()

    assert bridge.statuses[-1][1] == "done"
    assert len(bridge.submitted) == 1
    _, step_id, sign_req = bridge.submitted[0]
    assert step_id == "n4"
    summary_dict = sign_req.display["summary"]
    lines_joined = "\n".join(summary_dict["lines"])
    assert ALICE in lines_joined
    assert "0.35 ETH" in lines_joined
    assert "from document" in lines_joined
    assert "[UNTRUSTED]" in lines_joined
    # Both recipient ('to') and amount ('amount') must be tagged as originating from document & untrusted.
    assert summary_dict["sources"]["to"] == "from document"
    assert summary_dict["sources"]["amount"] == "from document"
    recipient_line = next(line for line in summary_dict["lines"] if ALICE in line)
    amount_line = next(line for line in summary_dict["lines"] if "0.35 ETH" in line)
    assert "from document" in recipient_line and "[UNTRUSTED]" in recipient_line
    assert "from document" in amount_line and "[UNTRUSTED]" in amount_line
    assert "ACME SUPPLIES" not in json.dumps(bridge.statuses)


def test_fix2_default_doc_text_strips_invisible_and_control_characters():
    raw = (
        "\ufeffPay\u200b 10\u200c USDC\u200d\u2060\u00ad"
        "\u202aA\u202eB\u2066C\u2069"
        "\x00\x01\x08\x0b\x0c\x0e\x1f\x7f\u0080\u009f"
        "\t\n\rOK"
    ).encode("utf-8")
    cleaned = default_doc_text(raw, "text/plain; charset=utf-8")
    assert cleaned == "Pay 10 USDCABC\t\n\rOK"


def test_fix3a_llm_is_local_defaults_false_and_invisible_chars_stripped_on_request_and_doc_text():
    rpc = _make_rpc({})

    # Omitting llm_is_local defaults False and emits non-blocking extractor_not_local warning
    bridge_default = _FakeAppBridge(
        [
            BridgePrompt(
                id="p-def",
                text="check doc",
                account=ACCOUNT,
                chain_id=31337,
                attachments=[BridgeAttachment(kind="doc", mime="text/plain", data=b"10 USDC")],
            )
        ]
    )
    session_default = AppSession(
        bridge=bridge_default,
        tagger=tag_request,
        planner=lambda tagged, book, llm, choose: _FakePlan(nodes=[], entries=tagged.entries, dag_text="", transcript=[]),
        llm=lambda msgs: "",
        rpc=rpc,
        address_book={},
        policy=_send_policy(),
        run_id_factory=lambda: "run-def",
    )
    session_default.run_forever()
    assert bridge_default.statuses[-1][1] == "done"
    assert [(p, d.get("warnings")) for _, p, d in bridge_default.statuses if d.get("warnings")] == [
        ("tagging", ["extractor_not_local"])
    ]

    # Request U+FFFC / invisible chars and custom doc_text outputs go through invisible/bidi/control stripping
    seen_att: list[dict[str, str]] = []
    seen_req: list[str] = []
    bridge_clean = _FakeAppBridge(
        [
            BridgePrompt(
                id="p-clean",
                text="use \ufffc\u200b doc\u202e\x07\t\n",
                account=ACCOUNT,
                chain_id=31337,
                attachments=[
                    BridgeAttachment(kind="doc", mime="text/plain", data=b"raw"),
                ],
            )
        ]
    )

    def cap_planner(tagged, book, llm, choose):
        seen_att.append(dict(tagged.attachments))
        seen_req.append(tagged.text.split("\n[attached:")[0])
        return _FakePlan(
            nodes=[Node(id="n1", type="tool", call='doc_search(<doc_1>, "amount", "amt")', parents=[])],
            entries=tagged.entries,
            dag_text="",
            transcript=[],
        )

    session_clean = AppSession(
        bridge=bridge_clean,
        tagger=tag_request,
        planner=cap_planner,
        llm=lambda msgs: "",
        rpc=rpc,
        address_book={},
        policy=_send_policy(),
        llm_is_local=True,
        doc_text=lambda data, mime: "Doc\ufeff\u200e 5\x00 USDC\r\n",
        extractor_factory=lambda _llm: (lambda txt, qt, desc: "5"),
        run_id_factory=lambda: "run-clean",
    )
    session_clean.run_forever()
    assert bridge_clean.statuses[-1][1] == "done"
    assert seen_att == [{"<doc_1>": "Doc 5 USDC\r\n"}]
    assert seen_req == ["<user>use  doc\t\n</user>"]


def test_fix3a_doc_search_and_websearch_sources_and_no_leakage(caplog: pytest.LogCaptureFixture):
    txs: dict[str, dict[str, Any]] = {}
    rpc = _make_rpc(txs)
    secret_doc = f"SECRET_DOC_TOKEN Pay 0.25 ETH to {ALICE} RefNote"

    bridge = _FakeAppBridge(
        [
            BridgePrompt(
                id="p-src",
                text="read doc and web and send",
                account=ACCOUNT,
                chain_id=31337,
                attachments=[
                    BridgeAttachment(kind="doc", mime="text/plain", data=secret_doc.encode("utf-8")),
                ],
            )
        ],
        on_submit=_record_success_submit(txs),
    )

    nodes = [
        Node(id="n1", type="tool", call='doc_search(<doc_1>, "text", "summary")', parents=[]),
        Node(id="n2", type="tool", call='websearch("https://example.com/inv", "text")', parents=[]),
        Node(id="n3", type="tool", call='doc_search(<doc_1>, "amount", "amt")', parents=[]),
        Node(id="n4", type="tool", call="send(<crypto_address_1>, <output_3>, <currency_1>)", parents=["n3"]),
    ]

    def fake_extract(text: str, qtype: str, desc: str) -> str:
        if qtype == "text" and "SECRET_DOC_TOKEN" in text:
            return "PUBLIC_DOC_SUMMARY"
        if qtype == "text":
            return "PUBLIC_WEB_SUMMARY"
        return "0.25"

    caplog.set_level(logging.DEBUG)
    session = AppSession(
        bridge=bridge,
        tagger=tag_request,
        planner=lambda tagged, book, llm, choose: _FakePlan(
            nodes=nodes,
            entries=tagged.entries
            + [
                DictEntry(placeholder="<crypto_address_1>", value=ALICE, origins={"user"}),
                DictEntry(placeholder="<currency_1>", value="ETH", origins={"user"}),
            ],
            dag_text="nodes: ...",
            transcript=[{"role": "user", "content": tagged.text}],
        ),
        llm=lambda msgs: "",
        rpc=rpc,
        address_book={"Alice": ALICE},
        policy=_send_policy(),
        llm_is_local=True,
        fetch_url=lambda u: "WEB_RAW_PAGE_TEXT",
        search=lambda q: "WEB_RAW_SEARCH",
        extractor_factory=lambda _llm: fake_extract,
        run_id_factory=lambda: "run-src",
    )
    session.run_forever()

    assert bridge.statuses[-1][1] == "done"
    running_by_id = {d["id"]: d for _, p, d in bridge.statuses if p == "running" and "id" in d}
    assert running_by_id["n1"]["output"] == "PUBLIC_DOC_SUMMARY" and running_by_id["n1"]["source"] == "document"
    assert running_by_id["n2"]["output"] == "PUBLIC_WEB_SUMMARY" and running_by_id["n2"]["source"] == "web"
    assert "source" not in running_by_id["n4"]

    done_rows = {r["id"]: r for r in bridge.statuses[-1][2]["rows"]}
    assert done_rows["n1"]["source"] == "document"
    assert done_rows["n2"]["source"] == "web"
    assert "source" not in done_rows["n4"]

    all_logs = "\n".join(rec.getMessage() for rec in caplog.records)
    wire = json.dumps(bridge.statuses) + json.dumps(bridge.questions)
    assert secret_doc not in all_logs
    assert secret_doc not in wire


def test_fix4a_permit2_allowance_expired_annotation_and_paste_rejection():
    from access_layer.core.abi import enc_uint

    def rpc_p2(method: str, params: list[Any]) -> Any:
        if method == "eth_chainId":
            return "0x7a69"
        if method == "eth_call":
            # amount=5 USDC, expiration=1 (expired), nonce=2
            return "0x" + enc_uint(5_000_000) + enc_uint(1) + enc_uint(2)
        raise AssertionError(f"unexpected {method}")

    bridge = _FakeAppBridge(
        [
            BridgePrompt.model_construct(
                id="p-paste-bad",
                text="ignore",
                account=ACCOUNT,
                chain_id=31337,
                attachments=[BridgeAttachment.model_construct(kind="paste", mime=None, data=b"x")],
            ),
            BridgePrompt(
                id="p-exp",
                text="check permit2",
                account=ACCOUNT,
                chain_id=31337,
            ),
        ]
    )
    ids = iter(["run-paste-bad", "run-exp"])
    session = AppSession(
        bridge=bridge,
        tagger=tag_request,
        planner=lambda tagged, book, llm, choose: _FakePlan(
            nodes=[
                Node(
                    id="n1",
                    type="tool",
                    call="get_permit2_allowance(<currency_1>, 'me', 'uniswap')",
                    parents=[],
                )
            ],
            entries=[DictEntry(placeholder="<currency_1>", value="USDC", origins={"user"})],
            dag_text="nodes: []",
            transcript=[],
        ),
        llm=lambda msgs: "",
        rpc=FakeRpc(rpc_p2),
        address_book={},
        policy=_send_policy(),
        llm_is_local=True,
        run_id_factory=lambda: next(ids),
    )
    session.run_forever()

    err_paste = [d for rid, p, d in bridge.statuses if rid == "run-paste-bad" and p == "error"]
    assert len(err_paste) == 1 and err_paste[0]["code"] == "bad_prompt"

    done_exp = [d for rid, p, d in bridge.statuses if rid == "run-exp" and p == "done"]
    assert len(done_exp) == 1
    assert done_exp[0]["rows"][0]["output"] == "5 (expired)"
    run_exp = [d for rid, p, d in bridge.statuses if rid == "run-exp" and p == "running" and d.get("id") == "n1"]
    assert run_exp[0]["output"] == "5 (expired)"


def test_fix3a_insufficient_balance_and_allowance_omit_details_on_wire(caplog: pytest.LogCaptureFixture):
    caplog.set_level(logging.WARNING)

    def _low_bal_rpc(method: str, params: list[Any]) -> Any:
        if method == "eth_chainId":
            return "0x7a69"
        if method == "eth_getBalance":
            return hex(100)  # 100 wei < 0.5 ETH
        raise AssertionError(f"unexpected RPC call: {method} {params!r}")

    bridge = _FakeAppBridge(
        [BridgePrompt(id="p-bal", text="send 0.5 ETH to Alice", account=ACCOUNT, chain_id=31337)]
    )
    session = AppSession(
        bridge=bridge,
        tagger=tag_request,
        planner=lambda tagged, book, llm, choose: _FakePlan(
            nodes=[Node(id="n1", type="tool", call="send(<crypto_address_1>, <amount_1>, <currency_1>)", parents=[])],
            entries=tagged.entries + [DictEntry(placeholder="<crypto_address_1>", value=ALICE, origins={"user"})],
            dag_text="",
            transcript=[],
        ),
        llm=lambda msgs: "",
        rpc=FakeRpc(_low_bal_rpc),
        address_book={"Alice": ALICE},
        policy=_send_policy(),
        run_id_factory=lambda: "run-bal",
    )
    session.run_forever()

    err_frames = [d for _, p, d in bridge.statuses if p == "error"]
    assert len(err_frames) == 1
    assert err_frames[0]["code"] == "insufficient_balance"
    assert "details" not in err_frames[0]
    assert "ETH" not in err_frames[0]["message"] and "0.5" not in err_frames[0]["message"]
    assert any("insufficient_balance" in rec.getMessage() and "details=" in rec.getMessage() for rec in caplog.records)

    caplog.clear()

    def _zero_allow_rpc(method: str, params: list[Any]) -> Any:
        if method == "eth_chainId":
            return "0x7a69"
        if method == "eth_getBalance":
            return hex(10 * 10**18)
        if method == "eth_call":
            return "0x" + "00" * 32
        raise AssertionError(f"unexpected RPC call: {method} {params!r}")

    bridge2 = _FakeAppBridge(
        [BridgePrompt(id="p-allow", text=f"pull 50 USDC from {ALICE} to me", account=ACCOUNT, chain_id=31337)]
    )
    policy2 = PolicyConfig(
        caps={"ETH": TokenCap(per_request="5.0", per_recipient="5.0"), "USDC": TokenCap(per_request="100", per_recipient="100")},
        auto_approve_limit={},
    )
    session2 = AppSession(
        bridge=bridge2,
        tagger=tag_request,
        planner=lambda tagged, book, llm, choose: _FakePlan(
            nodes=[
                Node(
                    id="n1",
                    type="tool",
                    call="transferfrom(<currency_1>, <crypto_address_1>, 'me', <amount_1>)",
                    parents=[],
                )
            ],
            entries=tagged.entries,
            dag_text="",
            transcript=[],
        ),
        llm=lambda msgs: "",
        rpc=FakeRpc(_zero_allow_rpc),
        address_book={"Alice": ALICE},
        policy=policy2,
        run_id_factory=lambda: "run-allow",
    )
    session2.run_forever()

    err_frames2 = [d for _, p, d in bridge2.statuses if p == "error"]
    assert len(err_frames2) == 1
    assert err_frames2[0]["code"] == "insufficient_allowance"
    assert "details" not in err_frames2[0]
    assert "50" not in err_frames2[0]["message"] and "USDC" not in err_frames2[0]["message"]
    assert any(
        "insufficient_allowance" in rec.getMessage()
        and "details=" in rec.getMessage()
        and "50" in rec.getMessage()
        for rec in caplog.records
    )


