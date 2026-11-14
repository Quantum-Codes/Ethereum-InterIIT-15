"""Common tool interface and shared tool helpers.

Purpose:
    Define the Tool base class, the TOOLS registry, and shared validation/encoding helpers
    (address, base_amount, resolve_token, hex_wei, spender resolution, approval bounds, deadline).

Inputs / Outputs:
    - Tool subclasses implement `spec: ToolSpec` and `run(args, ctx) -> ToolResult`.
    - Helpers take `(tool, ..., ctx)` and raise `tool.error(...)` on failure.

Failure codes:
    - ModuleError(tool.module, "bad_arguments" | "missing_context" | "bad_amount"
      | "unlimited_rejected" | "bad_address" | "bad_spender" | "unknown_spender"
      | "native_not_approvable" | "unknown_token" | "bad_symbol" | "too_many_decimals", ...)
"""
from __future__ import annotations
import time
from abc import ABC, abstractmethod
from decimal import Decimal
from typing import Any

from ..core import ModuleError, Registry, Token, ToolContext, ToolResult, ToolSpec
from ..core.abi import MAX_UINT256, check_address
from ..core.tokens import format_amount

UNLIMITED_WORDS = {"max", "unlimited", "infinite", "infinity", "all", "inf"}
UNISWAP_V2_ROUTER = "0x7a250d5630B4cF539739dF2C5dAcb4c659F2488D"
DEFAULT_SPENDERS = {
    "aave": "0x87870Bca3F3fD6335C3F4ce8392D69350B4fA4E2",        # Aave V3 Pool (mainnet)
    "uniswap": "0x000000000022D473030F116dDEE9F6B43aC78BA3",     # Permit2
    "uniswap_v2_router": UNISWAP_V2_ROUTER,
}


class Tool(ABC):
    spec: ToolSpec

    @property
    def module(self) -> str:
        return f"tool.{self.spec.name}"

    def error(self, code: str, message: str, **details: Any) -> ModuleError:
        return ModuleError(self.module, code, message, details)

    def check_args(self, args: dict[str, Any]) -> None:
        required = [a.name for a in self.spec.args if not a.optional]
        allowed = {a.name for a in self.spec.args}
        missing = [name for name in required if name not in args]
        extra = sorted(set(args) - allowed)
        if missing or extra:
            want = [a.name for a in self.spec.args]
            raise self.error("bad_arguments", f"expected arguments {want}, got {sorted(args)}")

    def require(self, value: Any, what: str) -> Any:
        if value is None:
            raise self.error("missing_context", f"{what} is not configured in ToolContext")
        return value

    @abstractmethod
    def run(self, args: dict[str, Any], ctx: ToolContext) -> ToolResult:
        """args: resolved REAL values keyed by argument name (the executor already substituted)."""


def hex_wei(n: int) -> str:
    return hex(int(n))


def resolve_token(tool: Tool, symbol: Any, ctx: ToolContext) -> Token:
    try:
        return ctx.tokens.get(symbol, ctx.chain_id)
    except ModuleError as e:
        raise tool.error(e.code, e.message, **e.details)


def base_amount(tool: Tool, amount: Any, token: Token, ctx: ToolContext) -> int:
    """Human units -> base units. Rejects bool, non-numbers, zero, negative, too many decimals."""
    if isinstance(amount, bool) or amount is None:
        raise tool.error("bad_amount", f"amount must be a number, got {amount!r}")
    if not isinstance(amount, (int, float, str, Decimal)):
        raise tool.error("bad_amount", f"amount must be a number, got {type(amount).__name__}")
    if isinstance(amount, str) and amount.strip().lower() in UNLIMITED_WORDS:
        raise tool.error("unlimited_rejected", f"amount {amount!r} is not an exact amount")
    try:
        raw = ctx.tokens.to_base_units(amount, token)
    except ModuleError as e:
        raise tool.error(e.code, e.message, **e.details)
    if raw <= 0:
        raise tool.error("bad_amount", f"amount must be positive, got {amount!r}")
    return raw


def address(tool: Tool, addr: Any, what: str) -> str:
    try:
        return check_address(addr, what)
    except ModuleError as e:
        raise tool.error(e.code, e.message, **e.details)


def resolve_spender(tool: Tool, spender: Any, ctx: ToolContext) -> tuple[str, str]:
    """Return (address, label). A non-address string is a protocol name looked up lowercase."""
    if isinstance(spender, str) and spender.startswith("0x") and len(spender) == 42:
        a = address(tool, spender, "spender")
        return a, a
    if not isinstance(spender, str) or not spender.strip():
        raise tool.error("bad_spender", f"spender must be an address or protocol name, got {spender!r}")
    table = {**DEFAULT_SPENDERS, **{k.lower(): v for k, v in ctx.spenders.items()}}
    name = spender.strip().lower()
    if name not in table:
        raise tool.error("unknown_spender", f"no known spender named {spender!r}", known=sorted(table))
    return address(tool, table[name], f"spender {name}"), name


def exact_approval_amount(tool: Tool, token: Token, amount: Any, ctx: ToolContext) -> int:
    if token.is_native:
        raise tool.error("native_not_approvable", "ETH is native and cannot be approved")
    raw = base_amount(tool, amount, token, ctx)
    if raw >= MAX_UINT256 or raw >= 2**255:
        raise tool.error("unlimited_rejected", "unlimited approvals are not allowed; give an exact amount")
    return raw


def deadline(ctx: ToolContext) -> int:
    d = ctx.config.get("deadline_ts")
    return int(d) if d is not None else int(time.time()) + 600


TOOLS: Registry[Tool] = Registry("tool")
