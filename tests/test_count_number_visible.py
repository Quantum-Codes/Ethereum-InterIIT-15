"""3 Dec hand test: a small count typed in front of a count word ("pay the 2 people") stays visible to
the planner; amounts and every other number are still masked."""
from __future__ import annotations

import pytest

from access_layer.front.tagger import tag_request

BOOK = {"Alice": "0x" + "1" * 40}


@pytest.mark.parametrize(
    ("typed", "tagged"),
    [
        ("Pay the 2 people and amounts in this doc", "Pay the 2 people and amounts in this doc"),
        ("pay 3 recipients 0.01 ETH each", "pay 3 recipients <amount_1> <currency_1> each"),
        ("pay 2 USDC to 2 people", "pay <amount_1> <currency_1> to 2 people"),
        ("pay the 12 people", "pay the 12 people"),
        ("make 2 Payments", "make 2 Payments"),
        ("pay the first 2 rows", "pay the first 2 rows"),
    ],
)
def test_count_before_count_word_stays_visible(typed, tagged):
    assert tag_request(typed, BOOK).text == f"<user>{tagged}</user>"


@pytest.mark.parametrize(
    ("typed", "tagged"),
    [
        ("send 2 ETH to Alice", "send <amount_1> <currency_1> to <name_1>"),
        ("split it 3 ways", "split it <number_1> ways"),
        ("pay 2.5 people", "pay <number_1> people"),
        ("pay 100 people", "pay <number_1> people"),
        ("if balance above 5 send 2 ETH", "if balance above <number_1> send <amount_1> <currency_1>"),
        ("pay both of the 2 of them", "pay both of the <number_1> of them"),
    ],
)
def test_other_numbers_still_masked(typed, tagged):
    assert tag_request(typed, BOOK).text == f"<user>{tagged}</user>"


def test_visible_count_makes_no_entry():
    tagged = tag_request("Pay the 2 people in this doc", BOOK)
    assert not any(e.value == "2" for e in tagged.entries)


# --- number words become digits (then masked like any typed number) -------------------------

@pytest.mark.parametrize(
    ("typed", "value"),
    [
        ("send two ETH to Alice", "2"),
        ("send twenty five USDC to Alice", "25"),
        ("send twenty-five USDC to Alice", "25"),
        ("send two hundred and fifty USDC to Alice", "250"),
        ("send two thousand five hundred USDC to Alice", "2500"),
        ("send five thousand USDC to Alice", "5000"),
    ],
)
def test_number_words_before_a_token_become_a_masked_amount(typed, value):
    tagged = tag_request(typed, BOOK)
    assert tagged.text.startswith("<user>send <amount_1> <currency_1>")
    assert next(e.value for e in tagged.entries if e.placeholder == "<amount_1>") == value


def test_number_word_before_a_count_word_becomes_a_visible_count():
    assert tag_request("pay the two people in this doc", BOOK).text == "<user>pay the 2 people in this doc</user>"


@pytest.mark.parametrize(
    "typed",
    [
        "send one and two ETH to Alice",   # not one number: left as typed, never a wrong amount
        "send one two ETH to Alice",
        "send fifteen hundred USDC to Alice",
        "send twenty twenty USDC to Alice",
    ],
)
def test_runs_that_are_not_one_number_are_left_as_typed(typed):
    tagged = tag_request(typed, BOOK)
    assert not any(e.placeholder.startswith("<amount_") for e in tagged.entries)


@pytest.mark.parametrize("typed", ["send one of them to Alice", "no one should pay ETH", "someone sent eth"])
def test_other_number_words_are_left_alone(typed):
    tagged = tag_request(typed, BOOK)
    assert not any(e.placeholder.startswith(("<amount_", "<number_")) for e in tagged.entries)


# --- edge cases found by the 3 Dec probe -----------------------------------------------------

@pytest.mark.parametrize(
    "typed",
    [
        "send one point five ETH to Alice",    # was masked as an amount of 5 before the fix
        "send zero point five ETH to Alice",
        "send 1 point five ETH to Alice",
        "send 1, two ETH to Alice",
        "send five and two ETH to Alice",
        "send two and a half ETH to Alice",
    ],
)
def test_words_that_do_not_start_the_number_are_never_converted(typed):
    tagged = tag_request(typed, BOOK)
    assert not any(e.placeholder.startswith("<amount_") and e.value in ("2", "5") for e in tagged.entries)


@pytest.mark.parametrize("dash", ["-", chr(0x2010), chr(0x2011), chr(0x2013), chr(0x2014), chr(0x2212)])
def test_any_dash_between_number_words(dash):
    tagged = tag_request(f"send twenty{dash}five USDC to Alice", BOOK)
    assert [e.value for e in tagged.entries if e.placeholder.startswith("<amount_")] == ["25"]


def test_and_between_two_amounts_still_converts_both():
    tagged = tag_request("send one ETH and two USDC to Alice", BOOK)
    assert [e.value for e in tagged.entries if e.placeholder.startswith("<amount_")] == ["1", "2"]


@pytest.mark.parametrize(
    "typed",
    ["often USDC goes to Alice", "attention ETH holders", "the ones ETH", "network ETH fee", "tenfold ETH"],
)
def test_number_words_inside_other_words_are_left_alone(typed):
    tagged = tag_request(typed, BOOK)
    assert not any(e.placeholder.startswith(("<amount_", "<number_")) for e in tagged.entries)


def test_long_runs_are_scanned_once():
    import time

    from access_layer.front.tagger import _number_words_to_digits

    text = ("send " + " ".join(["one"] * 1000))[:4000]
    start = time.perf_counter()
    _number_words_to_digits(text)
    assert time.perf_counter() - start < 0.1
