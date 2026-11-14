"""Unit tests for access_layer.policy (no network, chain, model, or wallet)."""
from __future__ import annotations

from dataclasses import dataclass
from decimal import Decimal

import pytest

from access_layer.core import (
    ALLOWED_ORIGINS,
    FakeRpc,
    ModuleError,
    PolicyConfig,
    SignRequest,
    TokenCap,
    ToolContext,
    ToolResult,
    ToolSpec,
)
from access_layer.core.abi import SELECTORS, enc_address, enc_address_array, enc_uint
from access_layer.policy import (
    AutoApprover,
    CapLedger,
    Value,
    approval_needed,
    current_allowance,
    from_dict_entry,
    from_literal,
    from_tool_result,
    source_label,
    spend_of,
    summarize,
    verify_mined,
)

ACCOUNT = "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266"
BOB = "0x70997970C51812dc3A010C7d01b50e0d17dc79C8"
CAROL = "0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC"
ROUTER = "0x7a250d5630B4cF539739dF2C5dAcb4c659F2488D"
USDC = "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48"
WETH = "0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2"
DAI = "0x6B175474E89094C44Da98b954EedeAC495271d0F"
TX_HASH = "0x" + "ab" * 32


@dataclass
class _Entry:
    value: object
    origins: set[str]


# --- trust.py ---

@pytest.mark.parametrize(
    ("origin", "expected_trusted"),
    [
        ("user", True),
        ("address_book", True),
        ("paste", False),
        ("doc", False),
        ("web", False),
        ("ens", False),
        ("chain", False),
    ],
)
def test_trust_from_dict_entry_all_origins(origin: str, expected_trusted: bool):
    v = from_dict_entry(_Entry(value="x", origins={origin}))
    assert v.value == "x"
    assert v.origins == frozenset({origin})
    assert v.trusted is expected_trusted


def test_trust_from_dict_entry_mixed_and_dict_mapping():
    v = from_dict_entry({"value": BOB, "origins": ["web", "address_book"]})
    assert v.origins == frozenset({"web", "address_book"})
    assert v.trusted is True

    with pytest.raises(ModuleError) as exc:
        from_dict_entry({"value": "x", "origins": set()})
    assert exc.value.module == "policy.trust" and exc.value.code == "bad_origin"


def test_trust_from_literal():
    v = from_literal("42")
    assert v == Value(value="42", origins=frozenset(), trusted=True)
    assert source_label(v) == "literal"


def test_trust_from_tool_result_propagation():
    trusted_spec = ToolSpec(name="check_registry", description="ok", exec_class="read", output_trusted=True)
    untrusted_spec = ToolSpec(name="ens_resolve", description="no", exec_class="read", output_trusted=False)

    u_in = from_dict_entry(_Entry(value="bob", origins={"user"}))
    w_in = from_dict_entry(_Entry(value="10", origins={"web"}))

    # output_trusted=True + all trusted inputs -> trusted
    res_ok = ToolResult(tool="check_registry", value=BOB, origins={"address_book"})
    v_ok = from_tool_result(res_ok, trusted_spec, [u_in])
    assert v_ok.trusted is True
    assert v_ok.origins == frozenset({"address_book", "user"})

    # output_trusted=True + one untrusted input -> untrusted, mixed origins
    v_mixed = from_tool_result(res_ok, trusted_spec, [u_in, w_in])
    assert v_mixed.trusted is False
    assert v_mixed.origins == frozenset({"address_book", "user", "web"})

    # output_trusted=False + all trusted inputs -> untrusted
    res_ens = ToolResult(tool="ens_resolve", value=BOB, origins={"ens"})
    v_ens = from_tool_result(res_ens, untrusted_spec, [u_in])
    assert v_ens.trusted is False
    assert v_ens.origins == frozenset({"ens", "user"})


def test_trust_source_labels():
    expected = {
        "user": "typed by you",
        "address_book": "from your address book",
        "doc": "from a document",
        "web": "from a web page",
        "paste": "from pasted text",
        "ens": "from an ENS lookup",
        "chain": "read from the chain",
    }
    assert set(expected) == ALLOWED_ORIGINS
    for origin, phrase in expected.items():
        assert source_label(Value(value="x", origins=frozenset({origin}), trusted=origin in {"user", "address_book"})) == phrase

    combined = Value(value="x", origins=frozenset({"chain", "user", "web"}), trusted=True)
    assert source_label(combined) == "typed by you, from a web page, read from the chain"

    with pytest.raises(ModuleError) as exc:
        source_label(Value(value="x", origins=frozenset(), trusted=False))
    assert exc.value.module == "policy.trust" and exc.value.code == "bad_origin"


# --- caps.py ---

def _policy_with_caps() -> PolicyConfig:
    return PolicyConfig(
        caps={
            "USDC": TokenCap(per_request=Decimal("100"), per_recipient=Decimal("60")),
            "ETH": TokenCap(per_request=Decimal("2"), per_recipient=Decimal("1.5")),
        },
        auto_approve_limit={"USDC": Decimal("25")},
    )


def test_caps_no_cap_set():
    ledger = CapLedger(_policy_with_caps())
    with pytest.raises(ModuleError) as exc:
        ledger.check("DAI", Decimal("1"), BOB)
    assert exc.value.module == "policy.caps" and exc.value.code == "no_cap_set"


def test_caps_check_does_not_mutate_commit_does():
    ledger = CapLedger(_policy_with_caps())
    ledger.check("usdc", Decimal("50"), BOB)
    ledger.check("USDC", Decimal("50"), BOB)  # still 0 committed, so passes again

    ledger.commit("USDC", Decimal("50"), BOB)
    # case-insensitive recipient check: 50 + 15 = 65 > per_recipient (60)
    with pytest.raises(ModuleError) as exc_rec:
        ledger.check("USDC", Decimal("15"), BOB.lower())
    assert exc_rec.value.module == "policy.caps" and exc_rec.value.code == "over_recipient_cap"

    # different recipient 60 is within per_recipient (60) but 50 + 60 = 110 > per_request (100)
    with pytest.raises(ModuleError) as exc_req:
        ledger.check("USDC", Decimal("60"), CAROL)
    assert exc_req.value.module == "policy.caps" and exc_req.value.code == "over_request_cap"

    # 50 to Carol passes (50 <= 60 recipient, 50+50=100 <= 100 request)
    ledger.check("USDC", Decimal("50"), CAROL)
    ledger.commit("USDC", Decimal("50"), CAROL)

    with pytest.raises(ModuleError) as exc_after:
        ledger.check("USDC", Decimal("0.01"), CAROL)
    assert exc_after.value.code == "over_request_cap"


def test_spend_of_all_five_tools_and_unknown():
    sr_send = SignRequest(
        kind="transaction",
        chain_id=1,
        summary="send",
        tx={
            "to": USDC,
            "value": "0x0",
            "data": SELECTORS["transfer(address,uint256)"] + enc_address(BOB) + enc_uint(12_500_000),
        },
        display={"action": "send", "token": "USDC", "amount": "12.5", "recipient": BOB},
    )
    assert spend_of("send", {"to": BOB, "amount": "12.5", "token": "usdc"}, sr_send) == (
        "USDC",
        Decimal("12.5"),
        BOB,
    )

    sr_swap = SignRequest(
        kind="transaction",
        chain_id=1,
        summary="swap",
        tx={
            "to": ROUTER,
            "value": "0x0",
            "data": (
                SELECTORS["swapExactTokensForETH(uint256,uint256,address[],address,uint256)"]
                + enc_uint(40_000_000)
                + enc_uint(10**16)
                + enc_uint(0xa0)
                + enc_address(ACCOUNT)
                + enc_uint(1900000000)
                + enc_address_array([USDC, WETH])
            ),
        },
        display={"action": "swap", "from_token": "USDC", "to_token": "ETH", "amount_in": "40", "router": ROUTER},
    )
    assert spend_of("swap", {"from": "usdc", "to": "eth", "amount": "40"}, sr_swap) == (
        "USDC",
        Decimal("40"),
        ROUTER,
    )

    sr_swap_send = SignRequest(
        kind="transaction",
        chain_id=1,
        summary="swap_and_send",
        tx={
            "to": ROUTER,
            "value": hex(75 * 10**16),
            "data": (
                SELECTORS["swapExactETHForTokens(uint256,address[],address,uint256)"]
                + enc_uint(1000 * 10**18)
                + enc_uint(0x80)
                + enc_address(CAROL)
                + enc_uint(1900000000)
                + enc_address_array([WETH, DAI])
            ),
        },
        display={
            "action": "swap_and_send",
            "from_token": "ETH",
            "to_token": "DAI",
            "amount_in": "0.75",
            "recipient": CAROL,
            "router": ROUTER,
        },
    )
    assert spend_of(
        "swap_and_send",
        {"from": "eth", "to": "dai", "amount": "0.75", "to_address": CAROL},
        sr_swap_send,
    ) == ("ETH", Decimal("0.75"), CAROL)

    sr_approve = SignRequest(
        kind="transaction",
        chain_id=1,
        summary="approve",
        tx={
            "to": USDC,
            "value": "0x0",
            "data": SELECTORS["approve(address,uint256)"] + enc_address(ROUTER) + enc_uint(100_000_000),
        },
        display={"action": "approve", "token": "USDC", "spender": ROUTER, "amount": "100"},
    )
    assert spend_of("approve", {"token": "usdc", "spender": "uniswap_v2_router", "amount": "100"}, sr_approve) == (
        "USDC",
        Decimal("100"),
        ROUTER,
    )

    sr_permit = SignRequest(
        kind="typed_data",
        chain_id=1,
        summary="permit",
        typed_data={
            "domain": {"name": "USD Coin", "version": "2", "chainId": 1, "verifyingContract": USDC},
            "types": {},
            "primaryType": "Permit",
            "message": {
                "owner": ACCOUNT,
                "spender": ROUTER,
                "value": "25000000",
                "nonce": "0",
                "deadline": "123",
            },
        },
        display={"action": "permit", "token": "USDC", "spender": ROUTER, "amount": "25"},
    )
    assert spend_of("permit", {"token": "usdc", "spender": "uniswap_v2_router", "amount": "25"}, sr_permit) == (
        "USDC",
        Decimal("25"),
        ROUTER,
    )

    with pytest.raises(ModuleError) as exc:
        spend_of("delegatecall", {}, None)
    assert exc.value.module == "policy.caps" and exc.value.code == "unknown_sign_tool"


# --- auto_approve.py ---

def _send_args(to_val: Value, amount_val: Value | None = None, token_val: Value | None = None) -> dict[str, Value]:
    return {
        "to": to_val,
        "amount": amount_val or Value(value="10", origins=frozenset({"user"}), trusted=True),
        "token": token_val or Value(value="USDC", origins=frozenset({"user"}), trusted=True),
    }


def test_auto_approve_passing_and_cumulative_limit():
    approver = AutoApprover(_policy_with_caps())
    args = _send_args(Value(value=BOB, origins=frozenset({"address_book"}), trusted=True))

    ok, reason = approver.eligible("send", args, "usdc", Decimal("15"))
    assert ok is True and reason == ""
    approver.commit("USDC", Decimal("15"))

    ok2, reason2 = approver.eligible("send", args, "USDC", Decimal("10"))
    assert ok2 is True and reason2 == ""
    approver.commit("USDC", Decimal("10"))

    # Cumulative 15 + 10 + 1 = 26 > 25
    ok3, reason3 = approver.eligible("send", args, "USDC", Decimal("1"))
    assert ok3 is False and "rule 5" in reason3


def test_auto_approve_failing_rules():
    approver = AutoApprover(_policy_with_caps())
    addr_book_to = Value(value=BOB, origins=frozenset({"address_book"}), trusted=True)

    # Rule 1: non-send tool
    ok1, r1 = approver.eligible("swap", _send_args(addr_book_to), "USDC", Decimal("5"))
    assert ok1 is False and "rule 1" in r1

    # Rule 2a: typed raw address (user origin, not address_book)
    ok2a, r2a = approver.eligible(
        "send",
        _send_args(Value(value=BOB, origins=frozenset({"user"}), trusted=True)),
        "USDC",
        Decimal("5"),
    )
    assert ok2a is False and "rule 2" in r2a

    # Rule 2b: mixed origins including address_book (must be strictly {"address_book"})
    ok2b, r2b = approver.eligible(
        "send",
        _send_args(Value(value=BOB, origins=frozenset({"address_book", "user"}), trusted=True)),
        "USDC",
        Decimal("5"),
    )
    assert ok2b is False and "rule 2" in r2b

    # Rule 3: untrusted argument (e.g. amount from web)
    ok3, r3 = approver.eligible(
        "send",
        _send_args(addr_book_to, amount_val=Value(value="5", origins=frozenset({"web"}), trusted=False)),
        "USDC",
        Decimal("5"),
    )
    assert ok3 is False and "rule 3" in r3

    # Rule 4: no auto-approve limit for token
    ok4, r4 = approver.eligible("send", _send_args(addr_book_to), "ETH", Decimal("0.1"))
    assert ok4 is False and "rule 4" in r4

    # Rule 5: single amount over limit
    ok5, r5 = approver.eligible("send", _send_args(addr_book_to), "USDC", Decimal("26"))
    assert ok5 is False and "rule 5" in r5


# --- summaries.py ---

def test_summaries_all_five_tools_and_full_addresses():
    u_tok = Value(value="USDC", origins=frozenset({"user"}), trusted=True)
    u_amt = Value(value="10", origins=frozenset({"user"}), trusted=True)
    ab_to = Value(value=BOB, origins=frozenset({"address_book"}), trusted=True)

    s_send = summarize(
        "send",
        {"to": ab_to, "amount": u_amt, "token": u_tok},
        SignRequest(
            kind="transaction",
            chain_id=1,
            summary="send",
            tx={
                "to": USDC,
                "value": "0x0",
                "data": SELECTORS["transfer(address,uint256)"] + enc_address(BOB) + enc_uint(10_000_000),
            },
            display={"recipient": BOB, "amount": "10", "token": "USDC", "token_address": USDC},
        ),
    )
    assert set(s_send) == {"title", "lines", "sources", "authorises"}
    assert s_send["sources"] == {
        "to": "from your address book",
        "amount": "typed by you",
        "token": "typed by you",
    }
    joined = "\n".join(s_send["lines"])
    assert BOB in joined and USDC in joined
    assert "..." not in joined and "..." not in s_send["authorises"]
    assert "UNTRUSTED" not in joined

    s_swap = summarize(
        "swap",
        {"from": u_tok, "to": Value(value="ETH", origins=frozenset({"user"}), trusted=True), "amount": u_amt},
        SignRequest(
            kind="transaction",
            chain_id=1,
            summary="swap",
            tx={
                "to": ROUTER,
                "value": "0x0",
                "data": (
                    SELECTORS["swapExactTokensForETH(uint256,uint256,address[],address,uint256)"]
                    + enc_uint(10_000_000)
                    + enc_uint(5 * 10**15)
                    + enc_uint(0xa0)
                    + enc_address(ACCOUNT)
                    + enc_uint(1900000000)
                    + enc_address_array([USDC, WETH])
                ),
            },
            display={
                "from_token": "USDC",
                "to_token": "ETH",
                "amount_in": "10",
                "min_amount_out": "0.005",
                "router": ROUTER,
                "recipient": ACCOUNT,
            },
        ),
    )
    assert ROUTER in "\n".join(s_swap["lines"]) and ACCOUNT in s_swap["authorises"]

    s_swap_send = summarize(
        "swap_and_send",
        {
            "from": u_tok,
            "to": Value(value="DAI", origins=frozenset({"user"}), trusted=True),
            "amount": u_amt,
            "to_address": ab_to,
        },
        SignRequest(
            kind="transaction",
            chain_id=1,
            summary="swap_and_send",
            tx={
                "to": ROUTER,
                "value": "0x0",
                "data": (
                    SELECTORS["swapExactTokensForTokens(uint256,uint256,address[],address,uint256)"]
                    + enc_uint(10_000_000)
                    + enc_uint(99 * 10**17)
                    + enc_uint(0xa0)
                    + enc_address(BOB)
                    + enc_uint(1900000000)
                    + enc_address_array([USDC, WETH, DAI])
                ),
            },
            display={
                "from_token": "USDC",
                "to_token": "DAI",
                "amount_in": "10",
                "min_amount_out": "9.9",
                "router": ROUTER,
                "recipient": BOB,
            },
        ),
    )
    assert BOB in "\n".join(s_swap_send["lines"]) and ROUTER in s_swap_send["authorises"]

    u_sp = Value(value=ROUTER, origins=frozenset({"user"}), trusted=True)
    s_approve = summarize(
        "approve",
        {"token": u_tok, "spender": u_sp, "amount": u_amt},
        SignRequest(
            kind="transaction",
            chain_id=1,
            summary="approve",
            tx={
                "to": USDC,
                "value": "0x0",
                "data": SELECTORS["approve(address,uint256)"] + enc_address(ROUTER) + enc_uint(10_000_000),
            },
            display={"token": "USDC", "token_address": USDC, "spender": ROUTER, "amount": "10"},
        ),
    )
    assert "on-chain" in s_approve["authorises"] and "until you change" in s_approve["authorises"]

    s_permit = summarize(
        "permit",
        {"token": u_tok, "spender": u_sp, "amount": u_amt},
        SignRequest(
            kind="typed_data",
            chain_id=1,
            summary="permit",
            typed_data={
                "domain": {"name": "USD Coin", "version": "2", "chainId": 1, "verifyingContract": USDC},
                "types": {},
                "primaryType": "Permit",
                "message": {
                    "owner": ACCOUNT,
                    "spender": ROUTER,
                    "value": "10000000",
                    "nonce": "0",
                    "deadline": "1900000000",
                },
            },
            display={"token": "USDC", "token_address": USDC, "spender": ROUTER, "amount": "10", "deadline": 1900000000},
        ),
    )
    assert "off-chain" in s_permit["authorises"] and "deadline" in s_permit["authorises"]


def test_summaries_untrusted_marking_and_unknown_tool():
    ens_to = Value(value=BOB, origins=frozenset({"ens"}), trusted=False)
    web_amt = Value(value="10", origins=frozenset({"web"}), trusted=False)
    u_tok = Value(value="USDC", origins=frozenset({"user"}), trusted=True)

    summary = summarize(
        "send",
        {"to": ens_to, "amount": web_amt, "token": u_tok},
        SignRequest(
            kind="transaction",
            chain_id=1,
            summary="send",
            tx={
                "to": USDC,
                "value": "0x0",
                "data": SELECTORS["transfer(address,uint256)"] + enc_address(BOB) + enc_uint(10_000_000),
            },
            display={"recipient": BOB, "amount": "10", "token": "USDC", "token_address": USDC},
        ),
    )
    amt_line = next(line for line in summary["lines"] if line.startswith("Amount:"))
    rec_line = next(line for line in summary["lines"] if line.startswith("Recipient:"))
    assert "UNTRUSTED" in amt_line and "from a web page" in amt_line
    assert "UNTRUSTED" in rec_line and "from an ENS lookup" in rec_line

    with pytest.raises(ModuleError) as exc:
        summarize("unknown_tool", {}, None)
    assert exc.value.module == "policy.summaries" and exc.value.code == "no_template"


# --- receipt.py ---

def _sr_tx(to: str = BOB, value: str = "0x0de0b6b3a7640000", data: str = "0x") -> SignRequest:
    return SignRequest(
        kind="transaction",
        chain_id=1,
        summary="tx",
        tx={"to": to, "value": value, "data": data},
    )


def _rpc_for_tx(tx_obj, receipt_obj) -> FakeRpc:
    def handler(method: str, params: list):
        if method == "eth_getTransactionByHash":
            return tx_obj
        if method == "eth_getTransactionReceipt":
            return receipt_obj
        raise AssertionError(f"unexpected RPC method {method}")

    return FakeRpc(handler)


def test_receipt_verify_mined_passing():
    sr = _sr_tx(to=BOB, value="0x0de0b6b3a7640000", data="0xA9059CBB")
    rpc = _rpc_for_tx(
        {
            "from": ACCOUNT.lower(),
            "to": BOB.lower(),
            "value": "0xde0b6b3a7640000",  # different hex leading-zero padding, same int
            "input": "0xa9059cbb",
        },
        {"status": "0x1"},
    )
    verify_mined(rpc, TX_HASH, sr, ACCOUNT)


def test_receipt_verify_mined_all_error_codes():
    sr_typed = SignRequest(
        kind="typed_data",
        chain_id=1,
        summary="permit",
        typed_data={"domain": {}, "types": {}, "primaryType": "Permit", "message": {}},
    )
    with pytest.raises(ModuleError) as e_typed:
        verify_mined(_rpc_for_tx(None, None), TX_HASH, sr_typed, ACCOUNT)
    assert e_typed.value.module == "policy.receipt" and e_typed.value.code == "not_a_transaction"

    sr = _sr_tx()
    with pytest.raises(ModuleError) as e_missing:
        verify_mined(_rpc_for_tx(None, {"status": "0x1"}), TX_HASH, sr, ACCOUNT)
    assert e_missing.value.code == "not_found"

    base_tx = {"from": ACCOUNT, "to": BOB, "value": "0x0de0b6b3a7640000", "input": "0x"}
    with pytest.raises(ModuleError) as e_rev:
        verify_mined(_rpc_for_tx(base_tx, {"status": "0x0"}), TX_HASH, sr, ACCOUNT)
    assert e_rev.value.code == "reverted"

    with pytest.raises(ModuleError) as e_sender:
        verify_mined(_rpc_for_tx({**base_tx, "from": CAROL}, {"status": "0x1"}), TX_HASH, sr, ACCOUNT)
    assert e_sender.value.code == "wrong_sender"

    with pytest.raises(ModuleError) as e_to:
        verify_mined(_rpc_for_tx({**base_tx, "to": CAROL}, {"status": "0x1"}), TX_HASH, sr, ACCOUNT)
    assert e_to.value.code == "wrong_to"

    with pytest.raises(ModuleError) as e_val:
        verify_mined(_rpc_for_tx({**base_tx, "value": "0x1"}, {"status": "0x1"}), TX_HASH, sr, ACCOUNT)
    assert e_val.value.code == "wrong_value"

    with pytest.raises(ModuleError) as e_data:
        verify_mined(_rpc_for_tx({**base_tx, "input": "0xdeadbeef"}, {"status": "0x1"}), TX_HASH, sr, ACCOUNT)
    assert e_data.value.code == "wrong_data"


# --- allowance.py ---

def _allowance_rpc(raw_allowance: int) -> FakeRpc:
    def handler(method: str, params: list):
        assert method == "eth_call"
        call_obj = params[0]
        assert call_obj["data"].startswith("0xdd62ed3e")
        return "0x" + format(raw_allowance, "064x")

    return FakeRpc(handler)


def test_allowance_current_and_approval_needed():
    rpc_enough = _allowance_rpc(500 * 10**6)
    assert current_allowance(rpc_enough, USDC, ACCOUNT, ROUTER) == 500 * 10**6

    swap_erc20 = ToolResult(
        tool="swap",
        value={},
        meta={
            "needs_allowance": {
                "token": "USDC",
                "token_address": USDC,
                "spender": ROUTER,
                "amount": str(250 * 10**6),
            }
        },
    )
    # Enough allowance -> None
    assert approval_needed(ToolContext(rpc=rpc_enough, chain_id=1, account=ACCOUNT), swap_erc20) is None

    # Too low (even if partial non-zero allowance exists) -> exact swap amount, never more
    rpc_low = _allowance_rpc(100 * 10**6)
    needed = approval_needed(ToolContext(rpc=rpc_low, chain_id=1, account=ACCOUNT), swap_erc20)
    assert needed == {"token": "USDC", "spender": ROUTER, "amount": Decimal("250")}

    # Native token swap (no needs_allowance) -> None, no RPC call
    rpc_fail = FakeRpc(lambda m, p: (_ for _ in ()).throw(AssertionError("should not call rpc")))
    swap_native = ToolResult(tool="swap", value={}, meta={})
    assert approval_needed(ToolContext(rpc=rpc_fail, chain_id=1, account=ACCOUNT), swap_native) is None


@pytest.mark.parametrize(
    "bad_meta",
    [
        {"token": "USDC", "token_address": None, "spender": ROUTER, "amount": "1000000"},
        {"token": "USDC", "spender": ROUTER, "amount": "1000000"},
        {"token": "USDC", "token_address": "0x1234", "spender": ROUTER, "amount": "1000000"},
        {"token": "USDC", "token_address": USDC, "spender": None, "amount": "1000000"},
        {"token": "USDC", "token_address": USDC, "amount": "1000000"},
        {"token": "USDC", "token_address": USDC, "spender": "not-an-addr", "amount": "1000000"},
        {"token": "USDC", "token_address": USDC, "spender": ROUTER},
        {"token": "USDC", "token_address": USDC, "spender": ROUTER, "amount": "0"},
        {"token": "USDC", "token_address": USDC, "spender": ROUTER, "amount": "abc"},
    ],
)
def test_allowance_missing_or_malformed_meta_fails_closed(bad_meta):
    rpc_fail = FakeRpc(lambda m, p: (_ for _ in ()).throw(AssertionError("should not call rpc")))
    swap_res = ToolResult(tool="swap", value={}, meta={"needs_allowance": bad_meta})
    with pytest.raises(ModuleError) as exc:
        approval_needed(ToolContext(rpc=rpc_fail, chain_id=1, account=ACCOUNT), swap_res)
    assert exc.value.module == "policy.allowance" and exc.value.code == "bad_allowance_meta"


def test_allowance_native_token_meta_returns_none_without_rpc():
    rpc_fail = FakeRpc(lambda m, p: (_ for _ in ()).throw(AssertionError("should not call rpc")))
    swap_native = ToolResult(
        tool="swap",
        value={},
        meta={"needs_allowance": {"token": "ETH", "token_address": None, "spender": ROUTER, "amount": "1"}},
    )
    assert approval_needed(ToolContext(rpc=rpc_fail, chain_id=1, account=ACCOUNT), swap_native) is None


def test_f14_spend_of_and_summarize_reject_mismatches():
    raw_send = {"to": BOB, "amount": "10", "token": "USDC"}
    val_send = {
        "to": Value(value=BOB, origins=frozenset({"address_book"}), trusted=True),
        "amount": Value(value="10", origins=frozenset({"user"}), trusted=True),
        "token": Value(value="USDC", origins=frozenset({"user"}), trusted=True),
    }
    valid_send_tx = {
        "to": USDC,
        "value": "0x0",
        "data": SELECTORS["transfer(address,uint256)"] + enc_address(BOB) + enc_uint(10_000_000),
    }

    # Missing display still succeeds using resolved args
    assert spend_of("send", raw_send, SignRequest(kind="transaction", chain_id=1, summary="s", tx=valid_send_tx)) == (
        "USDC",
        Decimal("10"),
        BOB,
    )

    bad_send_requests = [
        None,
        SignRequest(kind="transaction", chain_id=1, summary="s", tx=valid_send_tx, display={"amount": "1"}),
        SignRequest(kind="transaction", chain_id=1, summary="s", tx=valid_send_tx, display={"recipient": CAROL}),
        SignRequest(kind="transaction", chain_id=1, summary="s", tx=valid_send_tx, display={"token": "DAI"}),
        SignRequest(kind="transaction", chain_id=1, summary="s", tx={**valid_send_tx, "to": DAI}),
        SignRequest(kind="transaction", chain_id=1, summary="s", tx={**valid_send_tx, "value": "0x1"}),
        SignRequest(
            kind="transaction",
            chain_id=1,
            summary="s",
            tx={
                **valid_send_tx,
                "data": SELECTORS["transfer(address,uint256)"] + enc_address(CAROL) + enc_uint(10_000_000),
            },
        ),
        SignRequest(
            kind="transaction",
            chain_id=1,
            summary="s",
            tx={
                **valid_send_tx,
                "data": SELECTORS["transfer(address,uint256)"] + enc_address(BOB) + enc_uint(1_000_000),
            },
        ),
    ]
    for bad_sr in bad_send_requests:
        with pytest.raises(ModuleError) as e_cap:
            spend_of("send", raw_send, bad_sr)
        assert e_cap.value.module == "policy.caps" and e_cap.value.code == "request_mismatch"
        with pytest.raises(ModuleError) as e_sum:
            summarize("send", val_send, bad_sr)
        assert e_sum.value.module == "policy.summaries" and e_sum.value.code == "request_mismatch"

    # Protocol-name spender with omitted display["spender"] returns decoded 0x address, never protocol name
    sr_approve_no_disp = SignRequest(
        kind="transaction",
        chain_id=1,
        summary="approve",
        tx={"to": USDC, "value": "0x0", "data": SELECTORS["approve(address,uint256)"] + enc_address(ROUTER) + enc_uint(10_000_000)},
    )
    sym, amt, rec = spend_of("approve", {"token": "USDC", "spender": "uniswap_v2_router", "amount": "10"}, sr_approve_no_disp)
    assert (sym, amt, rec.lower()) == ("USDC", Decimal("10"), ROUTER.lower())

    # Approve address arg mismatch against calldata
    with pytest.raises(ModuleError) as e_app:
        spend_of("approve", {"token": "USDC", "spender": CAROL, "amount": "10"}, sr_approve_no_disp)
    assert e_app.value.code == "request_mismatch"

    # Permit domain / message mismatch
    bad_permit = SignRequest(
        kind="typed_data",
        chain_id=1,
        summary="permit",
        typed_data={
            "domain": {"name": "DAI", "version": "1", "chainId": 1, "verifyingContract": DAI},
            "types": {},
            "primaryType": "Permit",
            "message": {"owner": ACCOUNT, "spender": ROUTER, "value": "10000000", "deadline": "123"},
        },
    )
    with pytest.raises(ModuleError) as e_perm:
        spend_of("permit", {"token": "USDC", "spender": ROUTER, "amount": "10"}, bad_permit)
    assert e_perm.value.code == "request_mismatch"

    # Swap path mismatch and swap_and_send recipient mismatch
    bad_swap = SignRequest(
        kind="transaction",
        chain_id=1,
        summary="swap",
        tx={
            "to": ROUTER,
            "value": "0x0",
            "data": (
                SELECTORS["swapExactTokensForETH(uint256,uint256,address[],address,uint256)"]
                + enc_uint(10_000_000)
                + enc_uint(10**15)
                + enc_uint(0xa0)
                + enc_address(ACCOUNT)
                + enc_uint(1900000000)
                + enc_address_array([DAI, WETH])
            ),
        },
    )
    with pytest.raises(ModuleError) as e_sw:
        spend_of("swap", {"from": "USDC", "to": "ETH", "amount": "10"}, bad_swap)
    assert e_sw.value.code == "request_mismatch"

    bad_sas = SignRequest(
        kind="transaction",
        chain_id=1,
        summary="swap_and_send",
        tx={
            "to": ROUTER,
            "value": "0x0",
            "data": (
                SELECTORS["swapExactTokensForTokens(uint256,uint256,address[],address,uint256)"]
                + enc_uint(10_000_000)
                + enc_uint(9 * 10**18)
                + enc_uint(0xa0)
                + enc_address(CAROL)
                + enc_uint(1900000000)
                + enc_address_array([USDC, WETH, DAI])
            ),
        },
    )
    with pytest.raises(ModuleError) as e_sas:
        spend_of("swap_and_send", {"from": "USDC", "to": "DAI", "amount": "10", "to_address": BOB}, bad_sas)
    assert e_sas.value.code == "request_mismatch"


def test_f7_summarize_plain_decimal_amounts():
    u = lambda v: Value(value=v, origins=frozenset({"user"}), trusted=True)

    s_dust = summarize(
        "send",
        {"to": u(BOB), "amount": u("0.0000001"), "token": u("ETH")},
        SignRequest(
            kind="transaction",
            chain_id=1,
            summary="Send 0.0000001 ETH",
            tx={"to": BOB, "value": hex(100_000_000_000), "data": "0x"},
            display={"recipient": BOB, "amount": "0.0000001", "token": "ETH", "token_address": None},
        ),
    )
    assert "0.0000001 ETH" in s_dust["title"]
    assert "0.0000001 ETH" in "\n".join(s_dust["lines"])
    assert "0.0000001 ETH" in s_dust["authorises"]
    assert "1e-7" not in s_dust["title"].lower() and "1e-7" not in "\n".join(s_dust["lines"]).lower()

    s_trim = summarize(
        "send",
        {"to": u(BOB), "amount": u("10.5000"), "token": u("USDC")},
        SignRequest(
            kind="transaction",
            chain_id=1,
            summary="Send 10.5 USDC",
            tx={
                "to": USDC,
                "value": "0x0",
                "data": SELECTORS["transfer(address,uint256)"] + enc_address(BOB) + enc_uint(10_500_000),
            },
            display={"recipient": BOB, "amount": "10.5", "token": "USDC", "token_address": USDC},
        ),
    )
    assert s_trim["title"] == "Send 10.5 USDC"

    s_big = summarize(
        "swap",
        {"from": u("ETH"), "to": u("USDC"), "amount": u(Decimal("1E+10"))},
        SignRequest(
            kind="transaction",
            chain_id=1,
            summary="Swap 10000000000 ETH",
            tx={
                "to": ROUTER,
                "value": hex(10**28),
                "data": (
                    SELECTORS["swapExactETHForTokens(uint256,address[],address,uint256)"]
                    + enc_uint(1_000_000)
                    + enc_uint(0x80)
                    + enc_address(ACCOUNT)
                    + enc_uint(1900000000)
                    + enc_address_array([WETH, USDC])
                ),
            },
            display={
                "from_token": "ETH",
                "to_token": "USDC",
                "amount_in": "10000000000",
                "min_amount_out": "1",
                "router": ROUTER,
                "recipient": ACCOUNT,
            },
        ),
    )
    assert "10000000000 ETH" in s_big["title"]
    assert "1e+10" not in "\n".join(s_big["lines"]).lower()
