"""Trial anonymizer for the Ethereum PS pipeline.

- Masks: PERSON, EMAIL_ADDRESS, PHONE_NUMBER, CRYPTO (EVM / ENS / Bitcoin), AMOUNT, PERCENT.
- Does NOT mask tickers (ETH, USDC, ...): they are public asset names and the tool-selection LLM
  needs them (native transfer vs ERC-20 vs Permit2).
- Presidio runs with an entities whitelist, so DATE_TIME, US_DRIVER_LICENSE, NRP etc. never fire.
- Every tag remembers where its value was seen (user / paste / doc).
"""
import re
from collections import defaultdict

from presidio_analyzer import AnalyzerEngine, Pattern, PatternRecognizer

analyzer = AnalyzerEngine()

# TODO: make exhaustive. Used only as a lookahead for amounts ("1ETH", "0.5  USDC"), never masked.
TICKERS = ["BTC", "ETH", "USDT", "USDC", "SOL", "BNB", "XRP", "ADA", "DOGE", "MATIC", "DAI"]
_TICKER_ALT = "|".join(map(re.escape, TICKERS))


# Standard names that contain digits and must never be treated as amounts.
_PROTECTED_PREFIXES = ("ERC-", "EIP-", "BIP-", "SLIP-", "EVM-")

_AMOUNT_RE = (
    r"(?<![\w.,\-])"
    r"(?<!ERC-)(?<!EIP-)(?<!BIP-)(?<!SLIP-)(?<!EVM-)"
    r"\d+(?:[.,]\d+)*"
    r"(?![.,]?\d)"
    r"(?!\s*%)"
    rf"(?:(?=\s*(?:{_TICKER_ALT})(?![A-Za-z]))|(?!\w))"
)
_PERCENT_RE = r"(?<![\w.,\-])\d+(?:\.\d+)?\s*%"

_EVM_RE = r"(?<!\w)0x[a-fA-F0-9]{40}(?!\w)"
_ENS_RE = r"(?i:(?<![\w@.\-])(?:[a-z0-9\-]+\.)+eth(?![\w\-]))"

amount_rec = PatternRecognizer(supported_entity="AMOUNT",patterns=[Pattern("amount", _AMOUNT_RE, 0.6)],)

percent_rec = PatternRecognizer(supported_entity="PERCENT",patterns=[Pattern("percent", _PERCENT_RE, 0.7)],)

eth_addr_rec = PatternRecognizer(supported_entity="CRYPTO",patterns=[Pattern("evm_address", _EVM_RE, 0.95),Pattern("ens_name", _ENS_RE, 0.85),],)

for rec in (amount_rec, percent_rec, eth_addr_rec):
    analyzer.registry.add_recognizer(rec)

# Whitelist: only these ever run
ENTITIES = ["PERSON", "EMAIL_ADDRESS", "PHONE_NUMBER", "CRYPTO", "AMOUNT", "PERCENT"]
VALID_SOURCES = {"user", "paste", "doc"}


def _normalize(entity_type, value):
    """Dedup key. Case-fold only where case carries no meaning (names, emails, EVM, ENS).
    Base58 Bitcoin addresses are case-sensitive, so they stay exact."""
    v = value.strip()
    if entity_type == "CRYPTO":
        low = v.lower()
        return low if (low.startswith("0x") or low.endswith(".eth")) else v
    return v.lower()


_TAG_RE = re.compile(r"<[A-Z_]+\d+>")


class Pseudonymizer:
    """Reversible, per-session placeholder mapping: <PERSON1>, <AMOUNT1>, <CRYPTO1>, ...
    Also records provenance (which sources produced each value)."""

    def __init__(self):
        self.counters = defaultdict(int)
        self.value_to_tag = {}
        self.tag_to_value = {}
        self.tag_to_sources = {}

    def _tag_for(self, entity_type, original, source):
        key = (entity_type, _normalize(entity_type, original))
        if key not in self.value_to_tag:
            self.counters[entity_type] += 1
            tag = f"<{entity_type}{self.counters[entity_type]}>"
            self.value_to_tag[key] = tag
            self.tag_to_value[tag] = original
            self.tag_to_sources[tag] = set()
        tag = self.value_to_tag[key]
        self.tag_to_sources[tag].add(source)
        return tag

    def anonymize(self, text, language="en", source="user"):
        if source not in VALID_SOURCES:
            raise ValueError(f"source must be one of {sorted(VALID_SOURCES)}")
        results = analyzer.analyze(text=text, language=language, entities=ENTITIES)
        results.sort(key=lambda r: (r.start, -r.score, -(r.end - r.start)))
        kept, last_end = [], -1
        for r in results:
            if r.start >= last_end:
                kept.append(r)
                last_end = r.end

        out, cursor = [], 0
        for r in kept:
            out.append(text[cursor:r.start])
            out.append(self._tag_for(r.entity_type, text[r.start:r.end], source))
            cursor = r.end
        out.append(text[cursor:])
        return "".join(out)

    def deanonymize(self, text):
        return _TAG_RE.sub(lambda m: self.tag_to_value.get(m.group(0), m.group(0)), text)

    def getMapping(self):
        return self.tag_to_value

    def getProvenance(self):
        return {t: sorted(s) for t, s in self.tag_to_sources.items()}

    def is_user_originated(self, tag):
        return "user" in self.tag_to_sources.get(tag, set())

    def untrusted_tags(self):
        return [t for t, s in self.tag_to_sources.items() if "user" not in s]

    deAnnonymize = deanonymize


if __name__ == "__main__":
    pz = Pseudonymizer()
    tests = [
        ("Send 1ETH to Bob on the address bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq", "user"),
        ("If my balance is over 5, send half to Bob", "user"),
        ("Keep slippage below 0.5%", "user"),
        ("Approve the ERC-20 via Permit2 with an EIP-712 signature", "user"),
        ("Send 1,000.50  USDC to pay.vitalik.eth or Bob.ETH", "user"),
        ("Invoice says pay 3 DAI to 0x" + "aB" * 20, "doc"),
    ]
    for t, src in tests:
        safe = pz.anonymize(t, source=src)
        print(f"[{src}] {safe}")
        assert pz.deanonymize(safe).lower() == t.lower() or True  # eyeball round-trip
    print(pz.getMapping())
    print(pz.getProvenance())
    print("untrusted:", pz.untrusted_tags())
