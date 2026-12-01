"""The app's own live information document, read by doc_search as <doc_0>.

Purpose:
    Questions about the app and the current session ("tell me about this app", "what is my address",
    "which network am I on", "how many tools are there", "which model is planning") are answered
    without a dedicated tool: every run carries this document as the reserved attachment <doc_0>,
    and the planner reads it with doc_search(<doc_0>, 'text', "...").

    The text is rebuilt for every run from the live session, so it always shows the current
    wallet, network, node, models, settings, tools, token caps and contacts. It is plain
    "Key: value" lines grouped under headings so the document reader can quote answers.

Safety:
    - Read only through doc_search of type 'text' (enforced in doc_search and dag.static_checks),
      whose answer is only shown to the user; no action can take a value from it.
    - No secrets: API keys, ticket codes and the pincode are never included (only whether set).
    - Contact names are listed, their addresses are not (check_registry answers address questions).
"""
from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Iterable, Optional

from ..core.tokens import chain_name, format_amount

APP_INFO_ID = "<doc_0>"
APP_INFO_NAME = "app info"
MANIFEST_LINE = (
    f"[app info: {APP_INFO_ID} is this app's own live information document: about the app, "
    "the connected wallet address, network, RPC node, exchange, web search provider, AI models, "
    "settings, planner mode, transaction tracking, outbound network mode, the tools and their count, "
    "token caps, supported tokens and their contract addresses, built-in router and spender addresses, "
    "and contact names]"
)

ABOUT = (
    "SAYit is a local Ethereum wallet assistant (the Access Layer). You type a request in plain words; "
    "a planner AI model turns it into a plan (a graph of tool calls); deterministic checks verify the plan "
    "against your request and your policy; you approve the plan, and every signing step is signed by you "
    "in your own browser wallet (MetaMask, Rabby, ...). The app never holds your keys and never signs anything itself. "
    "Names, amounts and addresses are replaced with placeholders before any AI model sees the request, "
    "so a cloud model never sees your contacts' addresses. Values from documents and web pages are treated "
    "as untrusted and are shown on the approval card. Token caps and auto-approve limits come from your "
    "policy file. It works on the local Anvil test chain and on the Sepolia testnet."
)


@dataclass
class AppInfoInputs:
    account: str
    chain_id: int
    wallet_name: str = ""
    rpc_label: str = ""
    rpc_kind: str = ""
    rpc_verified: Optional[bool] = None
    rpc_options: list[str] = field(default_factory=list)
    exchange_label: Optional[str] = None
    search_label: Optional[str] = None
    local_model: Optional[str] = None
    cloud_model: Optional[str] = None
    cloud_kind: Optional[str] = None
    cloud_effort: Optional[str] = None
    model_options: list[str] = field(default_factory=list)
    reader: str = "local"
    cloud_threshold: Optional[int] = None
    cloud_planner_ask: Optional[bool] = None
    allow_remote_extractor: Optional[bool] = None
    ask_before_every_signing: Optional[bool] = None
    permit_expiry_seconds: Optional[int] = None
    max_permit_deadline_seconds: Optional[int] = None
    caps: dict[str, tuple[str, str]] = field(default_factory=dict)  # symbol -> (per request, per recipient)
    auto_approve: dict[str, str] = field(default_factory=dict)
    tools: list[tuple[str, str, str]] = field(default_factory=list)  # (name, kind, description)
    tokens: list[str] = field(default_factory=list)
    contacts: list[str] = field(default_factory=list)
    spenders: list[str] = field(default_factory=list)  # protocol names usable as spender on this network
    exchanges: list[str] = field(default_factory=list)  # exchanges available on this network
    exchange_router: Optional[str] = None
    planner_mode: Optional[str] = None  # "local" or "cloud"
    receipt_source: Optional[str] = None  # "wallet" or "public"
    network_mode: Optional[str] = None  # "tor" or "direct"
    own_ip_fallback: Optional[str] = None  # "ask" or "never" (net.transport.OWN_IP_FALLBACKS)
    spender_addresses: dict[str, str] = field(default_factory=dict)  # named protocol/router -> 0x address on this chain
    token_addresses: dict[str, str] = field(default_factory=dict)  # ERC-20 symbol -> 0x address on this chain


def _yes_no(value: Optional[bool]) -> str:
    return "unknown" if value is None else ("yes" if value else "no")


def _minutes(seconds: Optional[int]) -> str:
    if seconds is None:
        return "unknown"
    mins = seconds / 60
    return f"{int(mins)} minutes" if mins == int(mins) else f"{mins:g} minutes"


def _lines(items: Iterable[str]) -> list[str]:
    return [f"- {i}" for i in items]


_KIND_WORDS = {"read": "reads data", "sign": "needs your signature", "compute": "computes", "ask": "asks you"}

# Tool groups for questions such as "list the smart contract tools". A tool not listed here falls under
# "Other tools", so a new tool still appears in the document.
TOOL_GROUPS: tuple[tuple[str, tuple[str, ...]], ...] = (
    ("Sending tokens (ETH transfer, or the token contract for ERC-20)", ("send",)),
    (
        "Swaps (exchange router chosen in the page: Uniswap V2 or SushiSwap V2, whichever the settings offer)",
        ("swap", "swap_and_send", "get_exchange_Rate"),
    ),
    (
        "Approvals and permits (ERC-20 token contracts, EIP-2612)",
        ("approve", "permit", "revoke_allowance", "allowance", "transferfrom"),
    ),
    (
        "Permit2 (the Permit2 contract)",
        (
            "approve_permit2",
            "set_permit2_allowance",
            "sign_permit2_permit",
            "permit2_transferfrom",
            "get_permit2_allowance",
            "get_permit2_expiry_time",
        ),
    ),
    ("Balances (reads the chain)", ("get_bal",)),
    ("Your approvals record (this app's own list)", ("list_approvals",)),
    ("Helpers (no blockchain call)", ("math", "ask_user", "check_registry", "doc_search", "websearch", "ens_resolve")),
)
# Tools that call a smart contract or build a call/signature for one.
SMART_CONTRACT_TOOLS = frozenset(
    {
        "approve", "permit", "revoke_allowance", "allowance", "transferfrom",
        "approve_permit2", "set_permit2_allowance", "sign_permit2_permit", "permit2_transferfrom",
        "get_permit2_allowance", "get_permit2_expiry_time", "swap", "swap_and_send", "get_exchange_Rate",
    }
)


def build_app_info(info: AppInfoInputs) -> str:
    """Render the live app information document."""
    net = chain_name(info.chain_id)
    out: list[str] = ["# About this app", ABOUT, ""]

    out += [
        "# Wallet and network",
        f"Connected wallet address: {info.account}",
        f"Wallet app: {info.wallet_name or 'browser wallet'}",
        f"Network: {net}",
        f"Network chain id: {info.chain_id}",
        f"Network type: {'local test chain' if info.chain_id == 31337 else 'testnet' if info.chain_id == 11155111 else 'network'}",
        f"RPC node in use: {info.rpc_label or 'unknown'} ({info.rpc_kind or 'unknown'})",
        f"Chain data verified by Helios light client: {_yes_no(info.rpc_verified)}",
        f"Exchange used for swaps: {info.exchange_label or 'none on this network'}",
    ]
    if info.exchange_router:
        out.append(f"Active exchange router address: {info.exchange_router}")
    receipt_text = (
        "public RPC"
        if info.receipt_source == "public"
        else "browser wallet (with public RPC fallback)"
        if info.receipt_source == "wallet"
        else "unknown"
    )
    net_mode_text = (
        "Tor"
        if info.network_mode == "tor"
        else "Direct (own IP)"
        if info.network_mode == "direct"
        else "unknown"
    )
    out += [
        f"Web search provider: {info.search_label or 'default'}",
        f"Transaction tracking (receipts): {receipt_text}",
        f"Outbound network mode: {net_mode_text}",
    ]
    if info.network_mode == "tor" and info.own_ip_fallback:
        out.append(f"When a site blocks Tor (own-IP fallback): {info.own_ip_fallback}")
    out.append(
        "Networks you can switch to (Anvil / Sepolia buttons under the wallet card): Anvil (31337), Sepolia (11155111)"
    )
    if info.rpc_options:
        out.append("RPC nodes configured:")
        out += _lines(info.rpc_options)
    out.append("")

    planner_mode_text = (
        "cloud (always use cloud planner)"
        if info.planner_mode == "cloud"
        else "local (cloud only above complexity threshold)"
        if info.planner_mode == "local"
        else "unknown"
    )
    out += [
        "# AI models",
        f"Planner mode: {planner_mode_text}",
        f"Local planner model: {info.local_model or 'none'}",
        f"Cloud planner model: {info.cloud_model or 'none configured'}"
        + (f" ({info.cloud_kind})" if info.cloud_model and info.cloud_kind else ""),
        f"Cloud model reasoning effort: {info.cloud_effort or 'provider default'}",
        f"Document and web page reader for this request: {'cloud model' if info.reader == 'cloud' else 'local model'}",
        f"Complexity score threshold for the cloud planner: {info.cloud_threshold if info.cloud_threshold is not None else 'unknown'}",
        f"Ask before sending a request to the cloud model: {_yes_no(info.cloud_planner_ask)}",
        f"Cloud model may read documents and web pages: {_yes_no(info.allow_remote_extractor)}",
    ]
    if info.model_options:
        out.append("Models configured:")
        out += _lines(info.model_options)
    out.append("")

    out += [
        "# Settings",
        f"Ask before every signing action: {_yes_no(info.ask_before_every_signing)}",
        f"Permit and Permit2 allowance expiry: {_minutes(info.permit_expiry_seconds)}",
        f"Longest permit expiry allowed by policy: {_minutes(info.max_permit_deadline_seconds)}",
    ]
    if info.caps:
        out.append("Token caps (per request / per recipient):")
        out += _lines(f"{sym}: {req} / {rec}" for sym, (req, rec) in sorted(info.caps.items()))
    else:
        out.append("Token caps: none set")
    if info.auto_approve:
        out.append("Auto-approve limits (signing below this needs no extra approval):")
        out += _lines(f"{sym}: {lim}" for sym, lim in sorted(info.auto_approve.items()))
    else:
        out.append("Auto-approve limits: none (every signing step asks you)")
    out.append("")

    names = [name for name, _kind, _desc in info.tools]
    out += ["# Tools", f"Number of tools available: {len(info.tools)}", f"Tool names: {', '.join(names)}"]
    signing = [n for n, kind, _d in info.tools if kind == "sign"]
    reading = [n for n, kind, _d in info.tools if kind != "sign"]
    out.append(f"Tools that need your signature ({len(signing)}): {', '.join(signing) or 'none'}")
    out.append(f"Tools that only read or compute, no signature ({len(reading)}): {', '.join(reading) or 'none'}")
    contract = [n for n in names if n in SMART_CONTRACT_TOOLS]
    out.append(
        f"Smart contract tools, which call a token, Permit2 or exchange router contract "
        f"(Uniswap V2 or SushiSwap V2) ({len(contract)}): "
        f"{', '.join(contract) or 'none'}"
    )
    out.append("send moves ETH directly, or calls the token contract when the token is an ERC-20.")
    grouped: set[str] = set()
    out.append("Tools by group:")
    for title, members in TOOL_GROUPS:
        present = [n for n in members if n in names]
        if present:
            grouped.update(present)
            out.append(f"- {title}: {', '.join(present)}")
    other = [n for n in names if n not in grouped]
    if other:
        out.append(f"- Other tools: {', '.join(other)}")
    out.append("What each tool does:")
    out += _lines(f"{name} ({_KIND_WORDS.get(kind, kind)}): {desc}" for name, kind, desc in info.tools)
    out.append("")

    out += ["# Tokens", f"Tokens supported on {net}: {', '.join(info.tokens) if info.tokens else 'none'}"]
    if info.token_addresses:
        out.append(f"Token contract addresses on {net} (ETH is native, no contract address):")
        out += _lines(f"{sym}: {addr}" for sym, addr in sorted(info.token_addresses.items()))
    out.append("")

    out.append("# Built-in contract addresses")
    if info.exchange_router:
        ex_name = info.exchange_label or "Active exchange"
        out.append(f"Active swap router ({ex_name}): {info.exchange_router}")
    if info.spender_addresses:
        out.append(f"Named spender and router addresses on {net}:")
        out += _lines(f"{name}: {addr}" for name, addr in sorted(info.spender_addresses.items()))
    else:
        out.append(f"Named spender and router addresses on {net}: none")
    out.append("")

    out += capabilities(info, net, names)

    out += [
        "# Contacts",
        f"Number of contacts in the address book: {len(info.contacts)}",
        f"Contact names: {', '.join(info.contacts) if info.contacts else 'none'}",
    ]
    return "\n".join(out) + "\n"


def capabilities(info: AppInfoInputs, net: str, tool_names: list[str]) -> list[str]:
    """What the app can and cannot do, so "do you support X?" has a written answer."""
    has = set(tool_names).__contains__
    can: list[str] = []
    if has("send"):
        can.append("Send ETH or an ERC-20 token to an address, an ENS name or a contact")
    if has("swap"):
        can.append(
            f"Swap one token for another (exchanges on {net}: {', '.join(info.exchanges) or 'none'}) "
            "using the exchange chosen in the page (Uniswap V2 or SushiSwap V2, whichever the settings offer)"
        )
    if has("swap_and_send"):
        can.append("Swap and send the result to someone in one step")
    if has("get_bal"):
        can.append("Check your token balances")
    if has("get_exchange_Rate"):
        can.append("Get the exchange rate between two tokens")
    if has("approve") or has("permit"):
        can.append(
            "Approve or sign a permit so a spender can use an exact amount of your tokens (never unlimited); "
            f"named spenders on {net}: {', '.join(info.spenders) or 'none'}, or any address "
            "(SushiSwap can be approved, revoked or checked as a spender)"
        )
    if has("revoke_allowance"):
        can.append("Revoke an approval")
    if has("allowance"):
        can.append("Check an allowance")
    if has("transferfrom"):
        can.append("Move tokens someone approved you to spend (transferFrom)")
    if has("approve_permit2") or has("sign_permit2_permit") or has("set_permit2_allowance"):
        can.append("Permit2: approve Permit2, give a Permit2 allowance, sign a Permit2 permit, check one and its expiry")
    if has("permit2_transferfrom"):
        can.append("Use a Permit2 allowance someone gave you (Permit2 transferFrom)")
    if has("check_registry"):
        can.append("Look up contacts in your address book")
    if has("doc_search"):
        can.append("Read values from an attached document (PDF, text or CSV) or pasted text")
    if has("websearch"):
        can.append("Search the web or read a web page and answer from it")
    if has("math"):
        can.append("Do calculations and conditions (for example: if my balance is above X, then send Y)")
    can.append("Show a plan without signing anything (preview)")
    can.append("Answer questions about this app and your session")
    cannot = [
        "Buy, mint or transfer NFTs",
        "Stake ETH or tokens",
        "Bridge tokens to another chain",
        "Lend, borrow or deposit on Aave or any lending protocol (Aave can only be approved as a spender)",
        "Swap through the Uniswap Universal Router (it can only be approved as a spender)",
        "Limit orders, recurring or scheduled payments",
        "Unlimited token approvals",
        "Networks other than Anvil and Sepolia",
        "Sign anything by itself: every signature is yours, in your wallet",
    ]
    return [
        "# What this app can and cannot do",
        "Supported:",
        *_lines(can),
        "Not supported:",
        *_lines(cannot),
        "",
    ]


def caps_view(policy: Any) -> dict[str, tuple[str, str]]:
    caps = getattr(policy, "caps", None) or {}
    out: dict[str, tuple[str, str]] = {}
    for sym, cap in caps.items():
        try:
            out[str(sym)] = (format_amount(cap.per_request), format_amount(cap.per_recipient))
        except Exception:  # noqa: BLE001 - informational only
            continue
    return out
