"""RPC keys come from .env without `source .env`, and Helios only runs on nodes that serve recent proofs."""
from __future__ import annotations

import json
import os
from pathlib import Path
from typing import Any

import pytest

from access_layer.app.__main__ import DEFAULT_SETTINGS
from access_layer.app.session import _HeliosProofErrors, load_env_file, load_settings
from access_layer.bridge.server import _sanitize_rpc_options
from access_layer.core import FakeRpc, ModuleError

REPO = Path(__file__).resolve().parents[1]


def test_env_file_fills_missing_names_only(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    env = tmp_path / ".env"
    env.write_text('# comment\nANKR_API_KEY="ankr-from-file"\nexport DRPC_API_KEY=drpc-from-file\nEMPTY=\n')
    # setenv("", ...) so monkeypatch restores whatever load_env_file writes; "" counts as not set.
    monkeypatch.setenv("ANKR_API_KEY", "")
    monkeypatch.setenv("EMPTY", "")
    monkeypatch.setenv("DRPC_API_KEY", "drpc-from-shell")
    loaded = load_env_file(env)
    assert loaded == ["ANKR_API_KEY"]  # names only, never values
    assert os.environ["ANKR_API_KEY"] == "ankr-from-file"
    assert os.environ["DRPC_API_KEY"] == "drpc-from-shell"  # the shell wins
    assert load_env_file(tmp_path / "missing.env") == []


def test_ankr_key_from_env_file_reaches_the_rpc_option(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("ANKR_API_KEY", "")
    (tmp_path / ".env").write_text('ANKR_API_KEY="ankr-test-key"\n')
    load_env_file(tmp_path / ".env")
    opts = {o.id: o for o in load_settings(DEFAULT_SETTINGS).rpc_options}
    assert opts["ankr-sepolia"].api_key == "ankr-test-key"
    assert opts["ankr-sepolia"].effective_url().endswith("ankr-test-key")


def test_settings_mark_which_nodes_helios_can_use() -> None:
    opts = {o.id: o for o in load_settings(DEFAULT_SETTINGS).rpc_options}
    assert opts["publicnode-sepolia"].helios is True and opts["publicnode-sepolia"].api_key_env is None
    assert opts["pocket-sepolia"].helios is False
    # PublicNode is the first Sepolia node, so the page picks it on Sepolia.
    sepolia = [o.id for o in load_settings(DEFAULT_SETTINGS).rpc_options if o.chain_id == 11155111]
    assert sepolia[0] == "publicnode-sepolia"
    page = _sanitize_rpc_options([{"id": "p", "label": "P", "kind": "remote", "chain_id": 1, "helios": False}])
    assert page == [{"id": "p", "label": "P", "kind": "remote", "chain_id": 1, "helios": False}]


def test_bad_helios_flag_refused(tmp_path: Path) -> None:
    data = json.loads(DEFAULT_SETTINGS.read_text(encoding="utf-8"))
    data["rpc_options"][1]["helios"] = "no"
    for key in ("address_book", "policy"):
        data[key] = str((DEFAULT_SETTINGS.parent / data[key]).resolve())
    sp = tmp_path / "s.json"
    sp.write_text(json.dumps(data))
    with pytest.raises(ModuleError) as e:
        load_settings(sp)
    assert e.value.code == "bad_settings"


@pytest.mark.parametrize(
    "message",
    [
        "distance to target block exceeds maximum proof window",
        "witness root 829f does not match header root 918d",
        "historical state 16e2 is not available",
    ],
)
def test_proof_errors_through_helios_are_explained(message: str) -> None:
    def handler(method: str, params: list[Any]) -> Any:
        raise ModuleError("core.rpc", "rpc_error", message)

    client = _HeliosProofErrors(FakeRpc(handler), "Pocket Network (Sepolia)")
    with pytest.raises(ModuleError) as e:
        client.call("eth_getBalance", ["0x0", "latest"])
    assert e.value.code == "helios_rpc_no_proofs"
    assert "Pocket Network (Sepolia)" in e.value.message and "PublicNode" in e.value.message


def test_other_errors_pass_through() -> None:
    def handler(method: str, params: list[Any]) -> Any:
        raise ModuleError("core.rpc", "rpc_error", "execution reverted")

    with pytest.raises(ModuleError) as e:
        _HeliosProofErrors(FakeRpc(handler), "X").call("eth_call", [])
    assert e.value.code == "rpc_error"


def test_page_hides_helios_for_nodes_without_proofs() -> None:
    composer = (REPO / "web" / "src" / "components" / "ComposerPanel.tsx").read_text(encoding="utf-8")
    assert "const heliosPossible = selectedRpcOption?.helios !== false;" in composer
    assert "{isRemoteRpcSelected && heliosPossible ? (" in composer
    assert "not possible with this node" not in composer
    assert "rpcVerify && heliosPossible" in composer  # never sent as on for such a node


def test_page_blocks_helios_while_tor_is_on() -> None:
    composer = (REPO / "web" / "src" / "components" / "ComposerPanel.tsx").read_text(encoding="utf-8")
    app = (REPO / "web" / "src" / "App.tsx").read_text(encoding="utf-8")
    assert 'const torOn = cloudSetup?.network?.mode === "tor";' in app
    assert "!torOn && state.composer.rpcVerify" in app  # a retry never sends Helios on with Tor
    assert "disabled={composerDisabled || torOn}" in composer
    assert "checked={!torOn && rpcVerify}" in composer
    assert "Helios cannot use Tor" in composer
