"""App info questions ("which network am I on", "how many tools") answered from <doc_0>.

<doc_0> is the app's own live information document (app/app_info.py). It is attached to every run, the
planner reads it with doc_search(<doc_0>, 'text', ...), and only 'text' answers are allowed.
"""
from __future__ import annotations

from pathlib import Path
from typing import Any

import pytest

from access_layer.app.app_info import APP_INFO_ID, MANIFEST_LINE, AppInfoInputs, build_app_info
from access_layer.app.session import AppSession, RpcOption, _with_app_info
from access_layer.bridge import BridgePrompt
from access_layer.core import ModuleError, default_token_list
from access_layer.dag import Node, check_dag
from access_layer.front.tagger import TaggedRequest, tag_request
from access_layer.net.transport import NetworkSettings
from access_layer.policy import check_plan_against_request
from access_layer.tools import TOOLS
from access_layer.tools.base import (
    PERMIT2,
    SEPOLIA_AAVE_V3_POOL,
    SEPOLIA_SUSHISWAP_V2_ROUTER,
    SEPOLIA_UNISWAP_V2_ROUTER,
    UNISWAP_UNIVERSAL_ROUTER,
    UNISWAP_V2_ROUTER,
    default_spenders_for_chain,
)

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


def test_document_includes_curated_addresses_and_safe_settings() -> None:
    sepolia_spenders = default_spenders_for_chain(11155111)
    text_tor = build_app_info(
        _info(
            exchange_label="Uniswap V2 (Sepolia)",
            exchange_router=SEPOLIA_UNISWAP_V2_ROUTER,
            planner_mode="cloud",
            receipt_source="public",
            network_mode="tor",
            own_ip_fallback="ask",
            spender_addresses=dict(sorted(sepolia_spenders.items())),
            token_addresses={"USDC": "0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238"},
        )
    )
    for expected in (
        f"Active exchange router address: {SEPOLIA_UNISWAP_V2_ROUTER}",
        "Transaction tracking (receipts): public RPC",
        "Outbound network mode: Tor",
        "When a site blocks Tor (own-IP fallback): ask",
        "Planner mode: cloud (always use cloud planner)",
        "Token contract addresses on Sepolia (ETH is native, no contract address):",
        "- USDC: 0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238",
        "# Built-in contract addresses",
        f"Active swap router (Uniswap V2 (Sepolia)): {SEPOLIA_UNISWAP_V2_ROUTER}",
        "Named spender and router addresses on Sepolia:",
        f"- aave: {SEPOLIA_AAVE_V3_POOL}",
        f"- permit2: {PERMIT2}",
        f"- sushiswap: {SEPOLIA_SUSHISWAP_V2_ROUTER}",
        f"- uniswap: {SEPOLIA_UNISWAP_V2_ROUTER}",
        f"- uniswap_universal_router: {UNISWAP_UNIVERSAL_ROUTER}",
        f"- uniswap_v2_router: {SEPOLIA_UNISWAP_V2_ROUTER}",
    ):
        assert expected in text_tor, expected

    # Ensure capabilities section stays cleanly positioned before Contacts.
    section = text_tor.split("# What this app can and cannot do", 1)[1].split("# Contacts", 1)[0]
    assert "Supported:" in section and "Not supported:" in section

    text_direct = build_app_info(
        _info(
            planner_mode="local",
            receipt_source="wallet",
            network_mode="direct",
            own_ip_fallback="ask",
        )
    )
    assert "Planner mode: local (cloud only above complexity threshold)" in text_direct
    assert "Transaction tracking (receipts): browser wallet (with public RPC fallback)" in text_direct
    assert "Outbound network mode: Direct (own IP)" in text_direct
    assert "When a site blocks Tor" not in text_direct


def test_session_doc_0_includes_sepolia_addresses_and_blocks_secrets() -> None:
    seen_docs: list[str] = []

    def planner(tagged, book, llm, choose):
        return _FakePlan(
            nodes=[
                Node(
                    id="n1",
                    type="tool",
                    call="doc_search(<doc_0>, 'text', \"uniswap router address on this network\")",
                    parents=[],
                )
            ],
            entries=list(tagged.entries),
            dag_text="",
            transcript=[],
        )

    def llm(messages: list[dict[str, str]]) -> str:
        seen_docs.append(messages[-1]["content"])
        return f"The Uniswap V2 router on Sepolia is {SEPOLIA_UNISWAP_V2_ROUTER}."

    secret_rpc_url = "https://rpc.example.com/v2/super-secret-rpc-token"
    bridge = _FakeAppBridge(
        [
            BridgePrompt(
                id="p-sepolia-info",
                text="what is the uniswap router address?",
                account=ACCOUNT,
                chain_id=11155111,
                rpc_verify=False,
            )
        ]
    )
    session = AppSession(
        bridge=bridge,
        tagger=tag_request,
        planner=planner,
        llm=llm,
        rpc=_make_rpc({}, chain_id_hex="0xaa36a7"),
        address_book={"Alice": ALICE},
        policy=_send_policy(),
        llm_is_local=True,
        planner_mode="local",
        receipt_source="public",
        network=NetworkSettings(mode="tor", socks="socks5h://127.0.0.1:9050", own_ip_fallback="block"),
        rpc_options=[
            RpcOption(
                id="sepolia-secret",
                label="Example Sepolia",
                url=secret_rpc_url,
                chain_id=11155111,
                kind="remote",
            )
        ],
        rpc_default="sepolia-secret",
        run_id_factory=lambda: "run-sepolia-info",
    )
    session.run_forever()

    assert bridge.statuses[-1][1] == "done", bridge.statuses[-1]
    doc = next(d for d in seen_docs if "# About this app" in d)

    # Generic uniswap_v2 default on Sepolia must resolve to SEPOLIA_UNISWAP_V2_ROUTER, not mainnet UNISWAP_V2_ROUTER.
    assert f"Active exchange router address: {SEPOLIA_UNISWAP_V2_ROUTER}" in doc
    assert UNISWAP_V2_ROUTER not in doc
    for line in (
        f"- uniswap_v2_router: {SEPOLIA_UNISWAP_V2_ROUTER}",
        f"- uniswap: {SEPOLIA_UNISWAP_V2_ROUTER}",
        f"- permit2: {PERMIT2}",
        f"- aave: {SEPOLIA_AAVE_V3_POOL}",
        f"- sushiswap: {SEPOLIA_SUSHISWAP_V2_ROUTER}",
        f"- uniswap_universal_router: {UNISWAP_UNIVERSAL_ROUTER}",
        "Planner mode: local (cloud only above complexity threshold)",
        "Transaction tracking (receipts): public RPC",
        "Outbound network mode: Tor",
        "When a site blocks Tor (own-IP fallback): block",
    ):
        assert line in doc, line

    # Active-chain ERC-20 contract addresses are included.
    sepolia_usdc = default_token_list().get("USDC", 11155111)
    assert f"- USDC: {sepolia_usdc.address}" in doc

    # Secrets, raw URLs, proxy details, file paths, and contact addresses never leak into <doc_0>.
    for forbidden in (
        "super-secret-rpc-token",
        "https://",
        "http://",
        "socks5h://",
        "address_book.json",
        "policy.json",
        ALICE,
    ):
        assert forbidden not in doc, forbidden
