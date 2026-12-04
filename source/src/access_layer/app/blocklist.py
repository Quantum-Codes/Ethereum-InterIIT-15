"""Blocklist: people the user never wants to pay through a request (Settings -> Blocklist).

Each entry is a name and a wallet address. Before a request runs, its typed text is checked with plain
string matching (no model): if it contains a blocked name (as a whole word, any letter case) or a blocked
address (any letter case), the request is refused before tagging, planning or any network call.
"""
from __future__ import annotations

import re
import unicodedata
from typing import Any, Optional

from ..core.errors import ModuleError

MOD = "app.blocklist"
_ADDR_RE = re.compile(r"0x[0-9a-fA-F]{40}")
MAX_NAME_LEN = 40


def _norm(text: str) -> str:
    return " ".join(unicodedata.normalize("NFKC", text).casefold().split())


def parse_blocklist(raw: Any) -> dict[str, str]:
    """Check a blocklist (name -> 0x address) from the settings file or the Settings page."""
    if not isinstance(raw, dict):
        raise ModuleError(MOD, "bad_blocklist", "blocklist must map names to wallet addresses")
    out: dict[str, str] = {}
    seen: set[str] = set()
    for raw_name, raw_addr in raw.items():
        if not isinstance(raw_name, str) or not raw_name.strip():
            raise ModuleError(MOD, "bad_blocklist", "a blocklist name cannot be empty")
        name = raw_name.strip()
        if len(name) > MAX_NAME_LEN or any(unicodedata.category(ch) in ("Cc", "Cf") for ch in name):
            raise ModuleError(MOD, "bad_blocklist", f"blocklist name {name!r} must be one line up to {MAX_NAME_LEN} characters")
        if re.search(r"0x[0-9a-fA-F]+", name):
            raise ModuleError(MOD, "bad_blocklist", f"blocklist name {name!r} cannot contain a 0x hex string")
        if not isinstance(raw_addr, str) or not _ADDR_RE.fullmatch(raw_addr.strip()):
            raise ModuleError(MOD, "bad_blocklist", f"blocklist address for {name!r} must be a 0x address with 40 hex characters")
        key = _norm(name)
        if key in seen:
            raise ModuleError(MOD, "bad_blocklist", f"{name!r} is in the blocklist twice")
        seen.add(key)
        out[name] = raw_addr.strip()
    return out


def blocklist_hit(text: str, blocklist: dict[str, str]) -> Optional[str]:
    """The first blocked entry the request names (by name or by address), as 'Name (0x...)', or None."""
    if not text or not blocklist:
        return None
    norm_text = _norm(text)
    low_text = text.lower()
    for name, address in blocklist.items():
        if address.lower() in low_text:
            return f"{name} ({address})"
        pattern = r"(?<![0-9a-z_])" + re.escape(_norm(name)) + r"(?![0-9a-z_])"
        if re.search(pattern, norm_text):
            return f"{name} ({address})"
    return None
