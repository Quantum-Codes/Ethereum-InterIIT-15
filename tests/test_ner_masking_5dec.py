"""5 Dec: personal-data masking with Presidio next to the tagger's regexes (front/ner.py).

The tagger keeps its own spans (contacts, addresses, amounts, tokens...) and adds Presidio's
personal details outside them, so the model never sees people who are not contacts, places,
organisations, groups, IBANs, cards or ID numbers. Wallet words and the protocol/network slot of a
wallet sentence are never masked, so requests still plan.
"""
from __future__ import annotations

import importlib.util
import re

import pytest

from access_layer.core import ModuleError
from access_layer.dag import DictEntry, parse_dag
from access_layer.dag.static_checks import check_dag
from access_layer.front import ner
from access_layer.front.tagger import tag_request
from access_layer.screening import validate_dag_placeholders

ADDR = "0x" + "11" * 20

# 5 Dec: the product runs with this pass switched off (front/ner.py ENABLED); these tests switch it on.
# Presidio and the spaCy model are then optional, so the tests that need them skip when they are missing.
_HAVE_PRESIDIO = importlib.util.find_spec("presidio_analyzer") is not None and importlib.util.find_spec("en_core_web_md") is not None
needs_presidio = pytest.mark.skipif(not _HAVE_PRESIDIO, reason="Presidio / en_core_web_md not installed (optional since 5 Dec)")


@pytest.fixture(autouse=True)
def _ner_switched_on(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(ner, "ENABLED", True)


def test_product_default_is_regex_only(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(ner, "ENABLED", False)
    monkeypatch.setattr(ner, "add_spans", lambda *a, **k: (_ for _ in ()).throw(AssertionError("Presidio must not run")))
    res = tag_request("Send 5 DAI to Kofi. My daughter Ayesha lives in Nairobi.", {"Kofi": ADDR})
    assert res.text == "<user>Send <amount_1> <currency_1> to <name_1>. My daughter Ayesha lives in Nairobi.</user>"


def _types(text: str) -> list[str]:
    return re.findall(r"<([a-z_]+)_\d+>", text)


def _entries(res) -> dict[str, str]:
    return {e.placeholder: e.value for e in res.entries}


@needs_presidio
def test_personal_details_are_masked_and_contacts_stay_names() -> None:
    res = tag_request(
        "Send 12 USDC to Ananth Ram Omkar. My daughter Ayesha starts university in Nairobi; "
        "I work at Fabrikam Bank and I'm Muslim.",
        {"Ananth Ram Omkar": ADDR},
    )
    assert res.text == (
        "<user>Send <amount_1> <currency_1> to <name_1>. My daughter <person_1> starts university in "
        "<location_1>; I work at <organization_1> and I'm <group_1>.</user>"
    )
    vals = _entries(res)
    assert vals["<name_1>"] == "Ananth Ram Omkar"
    assert vals["<person_1>"] == "Ayesha"
    assert vals["<location_1>"] == "Nairobi"
    assert vals["<organization_1>"] == "Fabrikam Bank"
    assert vals["<group_1>"] == "Muslim"
    for raw in ("Ayesha", "Nairobi", "Fabrikam", "Muslim", "Ananth"):
        assert raw not in res.text


@needs_presidio
@pytest.mark.parametrize(
    "text",
    [
        "Swap 7.25 DAI for USDC on Velodrome on Zora.",  # protocols/networks in no word list
        "Bridge 0.4 ETH to Soneium.",
        "Deposit .5 USDT into Aerodrome.",
        "Stake 2 ETH with Lido.",
        "Sign a permit for Morpho for 75 USDT.",
        "How much gas does a swap on Balancer cost on Base?",
    ],
)
def test_wallet_words_and_protocol_slots_stay_visible(text: str) -> None:
    res = tag_request(text, {})
    assert set(_types(res.text)) <= {"amount", "currency", "number"}, res.text


@needs_presidio
def test_identifiers_get_one_tag_and_field_labels_stay() -> None:
    res = tag_request(
        "Pay Kofi 50 USDC. IBAN DE89 3704 0044 0532 0130 00, card 4111 1111 1111 1111.",
        {"Kofi": ADDR},
    )
    assert "IBAN <iban_1>" in res.text and "card <card_1>" in res.text
    vals = _entries(res)
    assert vals["<iban_1>"] == "DE89 3704 0044 0532 0130 00"
    assert vals["<card_1>"] == "4111 1111 1111 1111"


@needs_presidio
def test_partial_name_is_grown_to_the_whole_name() -> None:
    res = tag_request("<paste>Bill to: Ji-woo Park</paste> pay this to Kofi 20 DAI", {"Kofi": ADDR})
    assert "Ji" not in res.text and "Park" not in res.text
    assert "Bill to: <person_1>" in res.text
    origins = {e.placeholder: e.origins for e in res.entries}
    assert origins["<person_1>"] == {"paste"}


@needs_presidio
def test_same_person_any_case_gets_one_placeholder() -> None:
    res = tag_request("Send 1 ETH to Kofi. Ask Oluwaseun Adeyemi, OLUWASEUN ADEYEMI knows.", {"Kofi": ADDR})
    assert _types(res.text).count("person") == 2
    assert len({ph for ph in _entries(res) if ph.startswith("<person_")}) == 1


@needs_presidio
def test_switching_ner_masking_off_gives_the_regex_only_tagger() -> None:
    text = "Send 5 DAI to Kofi. I live in Lagos."
    on = tag_request(text, {"Kofi": ADDR})
    off = tag_request(text, {"Kofi": ADDR}, protections_off=frozenset({"ner_masking"}))
    assert "<location_1>" in on.text
    assert off.text == "<user>Send <amount_1> <currency_1> to <name_1>. I live in Lagos.</user>"


def test_missing_model_fails_closed(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv(ner.MODEL_ENV, "en_core_web_not_installed")
    monkeypatch.setattr(ner, "_ENGINE", None)
    with pytest.raises(ModuleError) as exc_info:
        tag_request("Send 5 DAI to Kofi.", {"Kofi": ADDR})
    assert (exc_info.value.module, exc_info.value.code) == ("front.ner", "ner_unavailable")


@needs_presidio
def test_presidio_runs_offline() -> None:
    import tldextract.tldextract as tx

    ner.ensure_available()
    assert tx.TLD_EXTRACTOR.suffix_list_urls == ()


def test_validator_and_static_checks_know_the_new_types() -> None:
    entries = [
        DictEntry(placeholder="<person_1>", value="Ayesha", origins={"user"}),
        DictEntry(placeholder="<iban_1>", value="DE89370400440532013000", origins={"user"}),
    ]
    ask = 'action: dag\nthought: "x"\nnodes:\n  - {id: n1, type: tool, call: "ask_user(\\"Is <person_1> right?\\")", parents: []}'
    import yaml

    assert validate_dag_placeholders(yaml.safe_load(ask), {"<person_1>", "<iban_1>"}).valid
    check_dag(parse_dag(ask), entries)  # an ask_user question may show a personal detail locally

    search_person = parse_dag(
        'action: dag\nthought: "x"\nnodes:\n  - {id: n1, type: tool, call: "websearch(\\"who is <person_1>\\", \'text\')", parents: []}'
    )
    with pytest.raises(ModuleError) as exc_info:
        check_dag(search_person, entries)
    assert exc_info.value.code == "name_in_search_query"
    check_dag(search_person, entries, search_name_consent={"n1"})  # allowed once the user agreed

    search_iban = parse_dag(
        'action: dag\nthought: "x"\nnodes:\n  - {id: n1, type: tool, call: "websearch(\\"bank of <iban_1>\\", \'text\')", parents: []}'
    )
    with pytest.raises(ModuleError) as exc_info:
        check_dag(search_iban, entries, search_name_consent={"n1"})
    assert exc_info.value.code == "personal_data_in_query"

    send_person = parse_dag(
        'action: dag\nthought: "x"\nnodes:\n  - {id: n1, type: tool, call: "send(<person_1>, <amount_1>, <currency_1>)", parents: []}'
    )
    with pytest.raises(ModuleError):
        check_dag(send_person, entries + [
            DictEntry(placeholder="<amount_1>", value="1", origins={"user"}),
            DictEntry(placeholder="<currency_1>", value="ETH", origins={"user"}),
        ])
