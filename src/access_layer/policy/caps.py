"""Per-token spending caps and per-tool spend extraction.

Purpose:
    Enforce per-request and per-recipient human-unit token caps within a single DAG run,
    and map signing tools to their (symbol, Decimal amount, recipient) spend tuple.

Inputs / Outputs:
    - CapLedger(policy): per-run cap tracker with non-mutating check() and mutating commit().
    - spend_of(tool_name, resolved_args, sign_request) -> tuple[str, Decimal, str]

Failure codes:
    - ModuleError("policy.caps", "no_cap_set", ...): token has no cap entry in policy.caps.
    - ModuleError("policy.caps", "over_request_cap", ...): run total + amount > per_request.
    - ModuleError("policy.caps", "over_recipient_cap", ...): recipient total + amount > per_recipient.
    - ModuleError("policy.caps", "unknown_sign_tool", ...): unrecognized signing tool name.
    - ModuleError("policy.caps", "request_mismatch", ...): SignRequest missing, malformed, or disagrees with args.
    - ModuleError("policy.caps", "bad_token" | "bad_amount" | "bad_recipient", ...): invalid inputs.
"""
from __future__ import annotations

from decimal import Decimal
from typing import Any, Optional

from ..core import ModuleError, PolicyConfig, SignRequest
from ._verify import norm_nonempty_str, norm_symbol, parse_amount, verify_and_extract

MODULE = "policy.caps"


def _norm_symbol(symbol: Any) -> str:
    return norm_symbol(MODULE, "bad_token", symbol)


def _parse_amount(amount: Any) -> Decimal:
    return parse_amount(MODULE, "bad_amount", amount)


def _norm_recipient(recipient: Any) -> str:
    return norm_nonempty_str(MODULE, "bad_recipient", recipient, "recipient")


class CapLedger:
    """One-per-run ledger enforcing per_request and per_recipient token caps."""

    def __init__(self, policy: PolicyConfig):
        self._policy = policy
        self._by_token: dict[str, Decimal] = {}
        self._by_recipient: dict[tuple[str, str], Decimal] = {}

    def check(self, token_symbol: str, amount: Decimal, recipient: str) -> None:
        """Verify caps without mutating state. Raises ModuleError on any violation."""
        sym = _norm_symbol(token_symbol)
        amt = _parse_amount(amount)
        recip_key = _norm_recipient(recipient).lower()

        cap = self._policy.caps.get(sym)
        if cap is None:
            raise ModuleError(MODULE, "no_cap_set", f"no cap set for token {sym!r}", {"token": sym})

        next_token_total = self._by_token.get(sym, Decimal(0)) + amt
        if next_token_total > cap.per_request:
            raise ModuleError(
                MODULE,
                "over_request_cap",
                f"{sym} run total {next_token_total} exceeds per_request cap {cap.per_request}",
                {"token": sym, "total": str(next_token_total), "per_request": str(cap.per_request)},
            )

        next_recip_total = self._by_recipient.get((sym, recip_key), Decimal(0)) + amt
        if next_recip_total > cap.per_recipient:
            raise ModuleError(
                MODULE,
                "over_recipient_cap",
                f"{sym} total {next_recip_total} to {recip_key} exceeds per_recipient cap {cap.per_recipient}",
                {
                    "token": sym,
                    "recipient": recip_key,
                    "total": str(next_recip_total),
                    "per_recipient": str(cap.per_recipient),
                },
            )

    def commit(self, token_symbol: str, amount: Decimal, recipient: str) -> None:
        """Record a succeeded signing step against the run's running totals."""
        self.check(token_symbol, amount, recipient)
        sym = _norm_symbol(token_symbol)
        amt = _parse_amount(amount)
        recip_key = _norm_recipient(recipient).lower()
        self._by_token[sym] = self._by_token.get(sym, Decimal(0)) + amt
        self._by_recipient[(sym, recip_key)] = self._by_recipient.get((sym, recip_key), Decimal(0)) + amt


def spend_of(
    tool_name: str,
    resolved_args: dict[str, Any],
    sign_request: Optional[SignRequest],
) -> tuple[str, Decimal, str]:
    """Return (symbol, Decimal amount, recipient) from resolved_args after verifying sign_request agrees."""
    v = verify_and_extract(MODULE, tool_name, resolved_args, sign_request)
    return v.token, v.amount, v.recipient
