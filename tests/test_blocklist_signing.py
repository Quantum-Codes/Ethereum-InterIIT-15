"""4 Dec 2026: the blocklist is checked on what would be signed (so a blocked address from a document, web
page or name lookup is stopped too)."""
from __future__ import annotations

from pathlib import Path
from types import SimpleNamespace

import pytest

from access_layer.core.contracts import SignRequest
from access_layer.core.errors import ModuleError
from access_layer.dag.executor import _check_blocklist

BOOK = {
    "Alice": "0x70997970C51812dc3A010C7d01b50e0d17dc79C8",
    "Bob": "0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC",
    "Carol": "0x90F79bf6EB2c4f870365E785982E1f101E93b906",
}
REPO = Path(__file__).resolve().parents[1]


def _ctx(blocklist):
    return SimpleNamespace(config={"blocklist": blocklist})


BLOCKED = "0x9965507D1a55bcC2695C58ba16FB37d819B0A4dc"


def test_blocked_recipient_in_a_native_send_is_stopped() -> None:
    sr = SignRequest(kind="transaction", chain_id=1, summary="s", tx={"to": BLOCKED.lower(), "value": "0x1", "data": "0x"})
    with pytest.raises(ModuleError) as e:
        _check_blocklist("n1", sr, _ctx([BLOCKED]))
    assert e.value.code == "blocklisted"


def test_blocked_address_inside_calldata_or_typed_data_is_stopped() -> None:
    word = "000000000000000000000000" + BLOCKED[2:].lower()
    erc20 = SignRequest(kind="transaction", chain_id=1, summary="s",
                        tx={"to": "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48", "value": "0x0", "data": "0xa9059cbb" + word + "0" * 64})
    with pytest.raises(ModuleError):
        _check_blocklist("n1", erc20, _ctx([BLOCKED]))
    typed = SignRequest(kind="typed_data", chain_id=1, summary="s",
                        typed_data={"message": {"spender": BLOCKED}, "domain": {}, "types": {}, "primaryType": "X"})
    with pytest.raises(ModuleError):
        _check_blocklist("n1", typed, _ctx([BLOCKED]))


def test_other_addresses_and_an_empty_blocklist_pass() -> None:
    sr = SignRequest(kind="transaction", chain_id=1, summary="s", tx={"to": BOOK["Alice"], "value": "0x1", "data": "0x"})
    _check_blocklist("n1", sr, _ctx([BLOCKED]))
    _check_blocklist("n1", sr, _ctx([]))
    _check_blocklist("n1", sr, SimpleNamespace(config={}))


def test_session_hands_the_blocklist_to_the_executor() -> None:
    src = (REPO / "source" / "src" / "access_layer" / "app" / "session.py").read_text(encoding="utf-8")
    assert '"blocklist": list(self.blocklist),' in src
