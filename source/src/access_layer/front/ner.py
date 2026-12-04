"""Personal-data recognizer for the tagger: Microsoft Presidio (spaCy NER + pattern recognizers).

Status (5 Dec 2026): OFF in the product (ENABLED is False unless KIBO_NER_MASKING=1). The tagger then
masks with its regexes only and never loads Presidio or spaCy.

Purpose:
    The tagger's regexes find what the planner needs as typed values (address-book names,
    addresses, ENS names, amounts, tokens, e-mails, phones, URLs, numbers). They cannot find
    personal details that have no fixed shape: people who are not saved contacts, places,
    organisations (employers, banks, hospitals), religion / nationality / political groups,
    or identifiers such as IBANs and card numbers written with letters. This module adds those
    spans so they are replaced with placeholders too and never reach a model.

    Kibo's own spans always win: Presidio only adds text outside them (it may replace a run of
    plain <number_i> spans when they are all inside one IBAN, card or ID number, so the
    identifier gets one tag). Measured on the masking benchmark as "union-tuned":
    leaked personal values 39% -> 11%, plannable requests 83% -> 92%.

Placeholder types added (context only; no tool takes them as an argument):
    <person_i>        a person who is not a saved contact (contacts stay <name_i>)
    <location_i>      a city, country, street or other place
    <organization_i>  a company, bank, hospital, school...
    <group_i>         a nationality, religion or political group
    <iban_i>          an IBAN
    <card_i>          a payment-card number
    <id_number_i>     a government ID number (SSN, passport, NHS, ITIN)
    E-mails, phone numbers and URLs Presidio finds use Kibo's own <email_i>, <phone_i>, <url_i>.

Reliability rules (so wallet requests still plan; all general, no word lists of people):
    - never cover a wallet word: token symbols, Kibo's spender names, common DeFi protocols,
      EVM networks, wallet action verbs;
    - never cover a capitalised word in the protocol/network slot of a wallet sentence (a
      sentence with an amount or token): after on / into / onto / via / using / through / with,
      "bridge ... to", "permit/approval/allowance for", approve / revoke;
    - never cover an all-lowercase word (NER on lowercase text is mostly typos and verbs);
    - never cover a common form-field label or acronym (IBAN, SSN, Ref, Subject...);
    - never cover the assistant's own words in a clarification line.
    A person, place or organisation found once is also masked where it appears again, in any case.

Privacy of the recognizer itself:
    Runs fully offline. The spaCy model must already be installed (requirements.txt pins it);
    Presidio's own "download the model if missing" path is never reached, and the e-mail
    recognizer's tldextract is switched to its bundled public-suffix snapshot so it never
    fetches the list from the internet.

Inputs / Outputs:
    - add_spans(text, claimed, *, question_spans=()) -> claimed + Presidio spans, sorted
      (each span is (start, end, ptype, raw) like tagger._scan_spans)
    - ensure_available() -> None (loads the model; raises if it cannot)

Failure codes (ModuleError with module="front.ner"):
    - ner_unavailable: Presidio, spaCy or the spaCy model is not installed or fails to load.
      The tagger fails closed: no request is sent without personal-data masking unless the
      "ner_masking" protection is switched off.
"""
from __future__ import annotations

import logging
import os
import re
import threading
from typing import Any, Sequence

from ..core import ModuleError, default_token_list
from ..tools.base import DEFAULT_SPENDERS

MOD = "front.ner"
# 5 Dec 2026: switched off in the product, so the tagger relies on its regexes only. KIBO_NER_MASKING=1 turns it
# back on (benches, tests/test_ner_masking_5dec.py). Read by tagger.tag_request on every call.
ENABLED = os.environ.get("KIBO_NER_MASKING", "").strip() == "1"
DEFAULT_MODEL = "en_core_web_md"  # benchmark: same leak/F1 as en_core_web_lg at half the memory
MODEL_ENV = "KIBO_NER_MODEL"
SCORE_THRESHOLD = 0.35

# Presidio entity -> Kibo placeholder type.
ENTITY_TYPES: dict[str, str] = {
    "PERSON": "person",
    "LOCATION": "location",
    "ORGANIZATION": "organization",
    "NRP": "group",
    "EMAIL_ADDRESS": "email",
    "PHONE_NUMBER": "phone",
    "URL": "url",
    "IBAN_CODE": "iban",
    "CREDIT_CARD": "card",
    "US_SSN": "id_number",
    "US_PASSPORT": "id_number",
    "US_ITIN": "id_number",
    "UK_NHS": "id_number",
}
# New placeholder types this module introduces (the rest are the tagger's own types).
CONTEXT_TYPES: tuple[str, ...] = ("person", "location", "organization", "group", "iban", "card", "id_number")
_NER_ENTITIES = frozenset({"PERSON", "LOCATION", "ORGANIZATION", "NRP"})
# Identifiers that take over the plain <number_i> spans the tagger cut them into.
_IDENTIFIER_ENTITIES = frozenset({"IBAN_CODE", "CREDIT_CARD", "US_SSN", "US_PASSPORT", "US_ITIN", "UK_NHS"})

# Generic wallet vocabulary: never masked by Presidio. Not taken from any test data.
_WALLET_WORDS = frozenset({
    "Uniswap", "SushiSwap", "Sushi", "Aave", "Permit2", "Curve", "Lido", "Compound", "Balancer", "1inch",
    "Morpho", "Maker", "MakerDAO", "Yearn", "Convex", "Pendle", "Rocket Pool", "EigenLayer", "Chainlink",
    "GMX", "dYdX", "Spark", "Frax", "Stargate", "Across", "Hop", "Paraswap", "CowSwap", "MetaMask",
    "Ethereum", "mainnet", "Sepolia", "Holesky", "Goerli", "Anvil", "Base", "Arbitrum", "Optimism",
    "Polygon", "Linea", "zkSync", "Scroll", "Blast", "Mantle", "Avalanche", "BNB Chain", "Gnosis",
    "send", "pay", "transfer", "swap", "trade", "convert", "approve", "revoke", "permit", "sign",
    "stake", "unstake", "bridge", "deposit", "withdraw", "supply", "borrow", "repay", "wrap",
    "unwrap", "claim", "mint", "burn", "cancel", "check", "show", "buy", "sell", "split",
})
# Form-field labels and acronyms that NER often tags as organisations or people.
_FIELD_LABELS = frozenset({
    "IBAN", "SWIFT", "BIC", "SSN", "PAN", "TIN", "VAT", "GST", "KYC", "AML", "PIN", "OTP", "2FA",
    "NFT", "DAO", "DEX", "CEX", "DeFi", "ID", "Ref", "Invoice", "Subject", "Amount", "Wallet",
    "Beneficiary", "Email", "E-mail", "Phone", "Tel", "Fax", "Memo", "Note", "Total", "Due",
    "Doc", "Document", "File", "Attachment", "Page", "Receipt", "Order", "Item", "Row", "Line", "PDF", "CSV",
})
_FILLER = frozenset("on in at to of for from with and or the a an my our your via into onto by".split())
_SLOT_BEFORE_RE = re.compile(
    r"(?:\b(?:on|into|onto|via|using|through|with)|\bbridge\b.*\bto"
    r"|\b(?:permit|approval|allowance)\s+for|\b(?:approve|revoke)(?:\s+the)?)\s*$",
    re.IGNORECASE | re.DOTALL,
)
_SENTENCE_END_RE = re.compile(r"[.!?](?=\s|$)|\n")
_LEADING_CAPS_RE = re.compile(r"(?:\b[A-Z][\w'\u2019-]*\s+)+$")
_BILL_TO_RE = re.compile(r"\bBill(?=\s+to\b)")

_LOCK = threading.Lock()
_ENGINE: Any = None


def _err(message: str, **details: Any) -> ModuleError:
    return ModuleError(MOD, "ner_unavailable", message, details)


def _offline_tldextract() -> None:
    """Make Presidio's e-mail recognizer use tldextract's bundled snapshot, never the network."""
    import tldextract
    import tldextract.tldextract as tx

    offline = tx.TLDExtract(suffix_list_urls=(), cache_dir=None)
    tx.TLD_EXTRACTOR = offline
    tldextract.extract = offline  # module-level alias some callers use


def _engine() -> Any:
    global _ENGINE
    if _ENGINE is not None:
        return _ENGINE
    with _LOCK:
        if _ENGINE is not None:
            return _ENGINE
        model = os.environ.get(MODEL_ENV, "").strip() or DEFAULT_MODEL
        try:
            import spacy.util
        except Exception as exc:  # pragma: no cover - depends on the environment
            raise _err("Personal-data masking needs spaCy and Presidio: run  python source/launch.py setup",
                       reason=type(exc).__name__) from exc
        if not spacy.util.is_package(model):
            # Checked here so Presidio never tries to download a model at run time.
            raise _err(f"Personal-data masking needs the spaCy model {model}: run  python source/launch.py setup",
                       model=model)
        try:
            _offline_tldextract()
            logging.getLogger("presidio-analyzer").setLevel(logging.ERROR)
            from presidio_analyzer import AnalyzerEngine
            from presidio_analyzer.nlp_engine import NlpEngineProvider

            provider = NlpEngineProvider(nlp_configuration={
                "nlp_engine_name": "spacy",
                "models": [{"lang_code": "en", "model_name": model}],
            })
            _ENGINE = AnalyzerEngine(nlp_engine=provider.create_engine(), supported_languages=["en"])
        except ModuleError:
            raise
        except Exception as exc:
            raise _err("Personal-data masking could not start: run  python source/launch.py setup",
                       model=model, reason=type(exc).__name__) from exc
    return _ENGINE


def ensure_available() -> None:
    """Load the recognizer now (raises ModuleError front.ner/ner_unavailable if it cannot)."""
    _engine()


def _vocab_re() -> re.Pattern[str]:
    words = set(_WALLET_WORDS)
    words.update(t.symbol for t in default_token_list().all())  # includes tokens added in Settings
    words.update(n for n in DEFAULT_SPENDERS if "_" not in n)
    alt = "|".join(re.escape(w) for w in sorted(words, key=len, reverse=True))
    return re.compile(rf"(?<![\w.])(?:{alt})(?![\w])", re.IGNORECASE)


_LABEL_RE = re.compile(
    r"(?<![\w-])(?:" + "|".join(re.escape(w) for w in sorted(_FIELD_LABELS, key=len, reverse=True)) + r")(?![\w-])",
    re.IGNORECASE,
)


def _trim(text: str, s: int, e: int) -> tuple[int, int]:
    while s < e and not text[s].isalnum():
        s += 1
    while e > s and not text[e - 1].isalnum():
        e -= 1
    if e - s > 3 and text[e - 2:e].lower() in ("'s", "’s"):
        e -= 2
    return s, e


_WORD_CHARS_RE = re.compile(r"[\w'\u2019-]")
_NEXT_CAP_WORD_RE = re.compile(r"[ \t]+([A-Z][\w'\u2019-]*)")


def _expand(text: str, s: int, e: int, vocab: re.Pattern[str]) -> tuple[int, int]:
    """Grow an NER span to whole words and a following run of capitalised words.

    The smaller spaCy models often stop inside a name ("Ji" of "Ji-woo Park"); a half-masked
    name still identifies the person.
    """
    while s > 0 and _WORD_CHARS_RE.match(text[s - 1]):
        s -= 1
    while e < len(text) and _WORD_CHARS_RE.match(text[e]):
        e += 1
    while True:
        m = _NEXT_CAP_WORD_RE.match(text, e)
        if m is None:
            break
        word = m.group(1)
        if word.lower() in _FILLER or vocab.fullmatch(word) or _LABEL_RE.fullmatch(word):
            break
        e = m.end(1)
    return s, e


def _cut(pieces: list[tuple[int, int]], holes: Sequence[tuple[int, int]]) -> list[tuple[int, int]]:
    for hs, he in holes:
        nxt: list[tuple[int, int]] = []
        for s, e in pieces:
            if s < he and hs < e:
                nxt += [(s, hs), (he, e)]
            else:
                nxt.append((s, e))
        pieces = [(s, e) for s, e in nxt if s < e]
    return pieces


def _in_wallet_slot(text: str, s: int, e: int, claimed: Sequence[tuple[int, int, str, str]]) -> bool:
    bounds = [m.end() for m in _SENTENCE_END_RE.finditer(text)]
    start = max([b for b in bounds if b <= s], default=0)
    end = min([b for b in bounds if b >= e], default=len(text))
    has_tx = any(start <= cs < end and t in ("amount", "currency") for cs, _ce, t, _r in claimed)
    # Skip earlier capitalised words of the same name ("approve Trader Joe": the slot is before "Trader").
    before = _LEADING_CAPS_RE.sub("", text[start:s])
    return has_tx and _SLOT_BEFORE_RE.search(before) is not None


def add_spans(
    text: str,
    claimed: Sequence[tuple[int, int, str, str]],
    *,
    question_spans: Sequence[tuple[int, int]] = (),
) -> list[tuple[int, int, str, str]]:
    """Return `claimed` plus Presidio's spans outside them (see module docstring), sorted."""
    if not text.strip():
        return sorted(claimed, key=lambda c: (c[0], c[1]))
    engine = _engine()
    with _LOCK:
        results = engine.analyze(text=text, language="en", entities=list(ENTITY_TYPES), score_threshold=SCORE_THRESHOLD)

    kept = list(claimed)
    # An identifier that Kibo cut into plain numbers ("DE89 <number_1> <number_2>...") gets one tag.
    for r in sorted(results, key=lambda r: r.start):
        if r.entity_type not in _IDENTIFIER_ENTITIES:
            continue
        inside = [c for c in kept if c[0] < r.end and r.start < c[1]]
        if inside and all(c[2] == "number" and r.start <= c[0] and c[1] <= r.end for c in inside):
            kept = [c for c in kept if c not in inside]
            kept.append((r.start, r.end, ENTITY_TYPES[r.entity_type], text[r.start:r.end]))

    holes = [(c[0], c[1]) for c in kept]
    holes += [(m.start(), m.end()) for m in _vocab_re().finditer(text)]  # wallet words
    holes += [(m.start(), m.end()) for m in _LABEL_RE.finditer(text)]
    holes += [(m.start(), m.end()) for m in _BILL_TO_RE.finditer(text)]
    holes += list(question_spans)

    vocab = _vocab_re()
    candidates: list[tuple[int, int, str]] = []
    for r in results:
        ptype = ENTITY_TYPES.get(r.entity_type)
        if ptype is None:
            continue
        rs, re_ = (r.start, r.end)
        if r.entity_type in _NER_ENTITIES:
            rs, re_ = _expand(text, rs, re_, vocab)
        for s, e in _cut([(rs, re_)], holes):
            s, e = _trim(text, s, e)
            piece = text[s:e]
            if sum(ch.isalnum() for ch in piece) < 2:
                continue
            words = re.findall(r"\w+", piece.lower())
            if words and all(w in _FILLER for w in words):
                continue
            if r.entity_type in _NER_ENTITIES:
                if not any(ch.isupper() for ch in piece):
                    continue
                if _in_wallet_slot(text, s, e, kept):
                    continue
            candidates.append((s, e, ptype))

    # A person, place or organisation found once is masked wherever it appears again (any case):
    # NER often misses a repeat, especially in capitals ("OLUWASEUN ADEYEMI").
    found = {(text[s:e].casefold(), t) for s, e, t in candidates if t in ("person", "location", "organization", "group")}
    for value, t in found:
        if len(value) < 3:
            continue
        for m in re.finditer(rf"(?<![\w-]){re.escape(value)}(?![\w-])", text, re.IGNORECASE):
            if not any(m.start() < he and hs < m.end() for hs, he in holes):
                candidates.append((m.start(), m.end(), t))

    # Overlapping Presidio pieces: the longest wins.
    added: list[tuple[int, int, str]] = []
    for s, e, ptype in sorted(candidates, key=lambda c: (-(c[1] - c[0]), c[0])):
        if not any(s < ae and as_ < e for as_, ae, _ in added):
            added.append((s, e, ptype))
    out = kept + [(s, e, t, text[s:e]) for s, e, t in added]
    out.sort(key=lambda c: (c[0], c[1]))
    return out
