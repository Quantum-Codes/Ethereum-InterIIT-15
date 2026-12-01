"""App info questions ("which network am I on", "how many tools") answered from <doc_0>.

<doc_0> is the app's own live information document (app/app_info.py). It is attached to every run, the
planner reads it with doc_search(<doc_0>, 'text', ...), and only 'text' answers are allowed.
"""
from __future__ import annotations

from pathlib import Path
from typing import Any

import pytest

from access_layer.app.app_info import APP_INFO_ID, MANIFEST_LINE, AppInfoInputs, build_app_info
from access_layer.app.session import AppSession, _with_app_info
from access_layer.bridge import BridgePrompt
from access_layer.core import ModuleError
from access_layer.dag import Node, check_dag
from access_layer.front.tagger import TaggedRequest, tag_request
from access_layer.policy import check_plan_against_request
from access_layer.tools import TOOLS

from test_app import ACCOUNT, ALICE, _FakeAppBridge, _FakePlan, _make_rpc, _send_policy

REPO = Path(__file__).resolve().parents[1]


def _info(**kw: Any) -> AppInfoInputs:
    base = dict(
        account=ACCOUNT,
        chain_id=11155111,
        rpc_label="Pocket Network (Sepolia)",
        rpc_kind="remote",
        rpc_verified=False,
        local_model="Gemma (local) (model id local-model)",
        cloud_model="Grok (xAI): grok-4.7 (cloud) (model id grok-4.7)",
        cloud_kind="Normal API",
        cloud_effort="high",
        tools=[("send", "sign", "Send tokens"), ("get_bal", "read", "Read a balance")],
        tokens=["ETH", "USDC"],
        contacts=["Alice", "Bob"],
    )
    base.update(kw)
    return AppInfoInputs(**base)


def test_document_has_the_live_facts() -> None:
    text = build_app_info(_info())
    for line in (
        f"Connected wallet address: {ACCOUNT}",
        "Network: Sepolia",
        "Network chain id: 11155111",
        "RPC node in use: Pocket Network (Sepolia) (remote)",
        "Cloud planner model: Grok (xAI): grok-4.7 (cloud) (model id grok-4.7) (Normal API)",
        "Cloud model reasoning effort: high",
        "Number of tools available: 2",
        "- send (needs your signature): Send tokens",
        "Tokens supported on Sepolia: ETH, USDC",
        "Number of contacts in the address book: 2",
        "Contact names: Alice, Bob",
    ):
        assert line in text, line
    assert text.startswith("# About this app")
    # Contact addresses are never in it.
    assert ALICE not in build_app_info(_info(contacts=["Alice"]))


def test_with_app_info_adds_doc_0_and_one_manifest_line() -> None:
    tagged = TaggedRequest(text="<user>which network am I on?</user>")
    out = _with_app_info(tagged, "facts")
    assert out.attachments == {APP_INFO_ID: "facts"}
    assert out.attachment_names == {APP_INFO_ID: "app info"}
    assert out.text == f"<user>which network am I on?</user>\n{MANIFEST_LINE}"
    assert _with_app_info(out, "facts").text == out.text  # never added twice


def test_plan_checks_allow_text_only() -> None:
    ok = [Node(id="n1", type="tool", call="doc_search(<doc_0>, 'text', \"connected network\")", parents=[])]
    check_dag(ok, [], attachments={APP_INFO_ID}, allow_search_name=True)
    check_plan_against_request(ok, [], "which network am I on?")
    for qtype in ("address", "amount", "currency", "yes_no"):
        bad = [Node(id="n1", type="tool", call=f"doc_search(<doc_0>, '{qtype}', \"wallet\")", parents=[])]
        with pytest.raises(ModuleError) as e:
            check_dag(bad, [], attachments={APP_INFO_ID})
        assert e.value.code == "app_info_text_only"


def test_a_run_answers_from_the_live_document(monkeypatch: pytest.MonkeyPatch) -> None:
    seen_text: list[str] = []
    seen_docs: list[str] = []

    def planner(tagged, book, llm, choose):
        seen_text.append(tagged.text)
        return _FakePlan(
            nodes=[Node(id="n1", type="tool", call="doc_search(<doc_0>, 'text', \"connected network\")", parents=[])],
            entries=list(tagged.entries),
            dag_text="",
            transcript=[],
        )

    def llm(messages: list[dict[str, str]]) -> str:
        content = messages[-1]["content"]
        seen_docs.append(content)
        return "You are connected to Anvil (chain id 31337)."

    bridge = _FakeAppBridge(
        [BridgePrompt(id="p-info", text="which network am I connected to?", account=ACCOUNT, chain_id=31337)]
    )
    session = AppSession(
        bridge=bridge,
        tagger=tag_request,
        planner=planner,
        llm=llm,
        rpc=_make_rpc({}),
        address_book={"Alice": ALICE},
        policy=_send_policy(),
        llm_is_local=True,
        run_id_factory=lambda: "run-info",
    )
    session.run_forever()

    assert bridge.statuses[-1][1] == "done", bridge.statuses[-1]
    assert MANIFEST_LINE in seen_text[0]
    # The reader got the live document: this wallet, this network, the real tool count.
    doc = next(d for d in seen_docs if "# About this app" in d)
    assert f"Connected wallet address: {ACCOUNT}" in doc
    assert "Network: Anvil" in doc and "Network chain id: 31337" in doc
    assert f"Number of tools available: {len(TOOLS.names())}" in doc
    assert "Contact names: Alice" in doc and ALICE not in doc
    done = bridge.statuses[-1][2]
    assert "Anvil" in str(done)


def test_prompt_teaches_doc_0() -> None:
    prompt = (REPO / "prompts" / "one_model.txt").read_text(encoding="utf-8")
    assert "## D9. Questions about the app or the session (<doc_0>)" in prompt
    assert "doc_search(<doc_0>, 'text'" in prompt
    assert "[app info: <doc_0>" in prompt


def test_document_says_what_is_and_is_not_supported() -> None:
    text = build_app_info(
        _info(
            tools=[(n, TOOLS.get(n).spec.exec_class, TOOLS.get(n).spec.description) for n in TOOLS.names()],
            spenders=["aave", "permit2", "uniswap_v2_router"],
            exchanges=["Uniswap V2 (Sepolia)"],
        )
    )
    section = text.split("# What this app can and cannot do", 1)[1].split("# Contacts", 1)[0]
    supported, unsupported = section.split("Not supported:", 1)
    assert "Swap one token for another (exchanges on Sepolia: Uniswap V2 (Sepolia))" in supported
    assert "named spenders on Sepolia: aave, permit2, uniswap_v2_router" in supported
    assert "Permit2" in supported
    for word in ("NFTs", "Stake", "Bridge", "Aave can only be approved as a spender", "Unlimited token approvals"):
        assert word in unsupported, word
    # Tool groups answer "which are the smart contract tools".
    assert "Smart contract tools, which call a token, Permit2 or exchange router contract (Uniswap V2 or SushiSwap V2) (14):" in text
    assert "Tools that need your signature (11):" in text


def test_prompt_routes_capability_questions_and_lists_doc_contents() -> None:
    prompt = (REPO / "prompts" / "one_model.txt").read_text(encoding="utf-8")
    assert "a QUESTION whether the app supports or can do something" in prompt
    assert "\"do you support X?\", \"can you X?\", \"is there a tool for X?\"" in prompt
    assert "- what the app can and cannot do (supported and unsupported actions)" in prompt
    assert "whether staking is supported" in prompt
