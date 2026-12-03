from __future__ import annotations

import base64
import hashlib
import hmac
import json
import os
from decimal import Decimal
from typing import Any, Literal

from pydantic import BaseModel, Field, SecretStr, model_validator

# ============================================================================
# SHARED PRIMITIVES & USER SETTINGS
# ============================================================================

Origin = Literal["user", "paste", "doc", "web", "tool"]  # "tool" = output of an earlier DAG node; segments are never "tool"
ExecClass = Literal["explain", "prepare", "sign"]
ToolSensitivity = Literal["neutral", "confidential_read", "public_egress", "untrusted_extractor"]
# "skipped" is set once at DAG completion for untaken branches; nodes are never pruned mid-run
NodeStatus = Literal["pending", "running", "waiting_for_user", "completed", "failed", "rejected", "skipped"]
SpendLedger = dict[str, dict[str, Decimal]]  # real recipient address -> asset -> total spent this prompt


class StageError(BaseModel):
    code: str
    message: str  # sanitized: no stack traces, no raw LLM text


class Segment(BaseModel):
    segment_id: str
    origin: Origin
    text: str


class ToolSpec(BaseModel):
    name: str
    description: str
    exec_class: ExecClass
    sensitivity: ToolSensitivity = "neutral"
    can_feed_action: bool = True  # False for explainers: their output can't reach prepare/sign nodes
    intent_verbs: list[str] = Field(default_factory=list)  # user must have used one for prepare/sign tasks


class PlannerToolView(BaseModel):
    name: str
    description: str


class Permissions(BaseModel):
    allowed_tools: list[str] = Field(default_factory=list)
    allowed_classes: list[ExecClass] = Field(default_factory=lambda: ["explain", "prepare", "sign"])


class Limits(BaseModel):
    max_per_tx: dict[str, Decimal] = Field(default_factory=dict)
    max_per_recipient_per_prompt: dict[str, Decimal] = Field(default_factory=dict)
    recipient_allowlist: list[str] = Field(default_factory=list)
    recipient_blocklist: list[str] = Field(default_factory=list)
    blocked_contracts: list[str] = Field(default_factory=list)
    blocked_selectors: list[str] = Field(default_factory=list)


class ProviderSettings(BaseModel):
    swap_provider: str = "default"  # key into a hard-coded provider registry, never a free-form URL
    llm_provider: str = "default"   # same
    # more planned tasks than this -> DAG generation goes to the cloud LLM; None = never (opt-in)
    cloud_dag_task_threshold: int | None = None


class UserSettings(BaseModel):
    permissions: Permissions = Field(default_factory=Permissions)
    limits: Limits = Field(default_factory=Limits)
    providers: ProviderSettings = Field(default_factory=ProviderSettings)


# ============================================================================
# CORE MODULES (1-7)
# ============================================================================

# ---- Module 1: Session Auth ------------------------------------------------

class Module1Input(BaseModel):
    pin_or_password: SecretStr


class Module1Output(BaseModel):
    session_id: str | None = None  # set iff authenticated
    error: StageError | None = None

    @model_validator(mode="after")
    def _one_of(self) -> "Module1Output":
        if (self.session_id is None) == (self.error is None):
            raise ValueError("exactly one of session_id / error must be set")
        return self


# ---- Module 2: Input & Extraction ------------------------------------------

class InputItem(BaseModel):
    kind: Literal["typed", "paste", "file"]
    text: str | None = None
    file_ref: str | None = None

    @model_validator(mode="after")
    def _shape(self) -> "InputItem":
        if self.kind == "file":
            if not self.file_ref or self.text is not None:
                raise ValueError("file items need file_ref and no text")
        elif self.text is None or self.file_ref is not None:
            raise ValueError("typed/paste items need text and no file_ref")
        return self


class Module2Input(BaseModel):
    items: list[InputItem]


class Module2Output(BaseModel):
    segments: list[Segment] = Field(default_factory=list)
    errors: list[StageError] = Field(default_factory=list)


# ---- Module 3: Planner (LLM Call #1) ---------------------------------------

class Task(BaseModel):
    task_id: str
    description: str  # atomic, placeholders only, no background info
    tool: str  # exactly one tool per task
    # what the LLM claims; used for context slicing and as input to build_bindings(), never trusted as provenance
    source_segment_ids: list[str] = Field(default_factory=list)


class RegistryResult(BaseModel):
    placeholder: str
    status: Literal["unique", "multiple", "not_found"]
    wallet_placeholder: str | None = None
    candidates: list[ClarificationOption] = Field(default_factory=list)


class Module3Input(BaseModel):
    segments: list[Segment]
    tools: list[PlannerToolView]
    registry_results: list[RegistryResult] = Field(default_factory=list)


class Module3Output(BaseModel):
    thought: str = ""  # emitted first for accuracy; discarded after parsing, never forwarded or logged
    status: Literal["ok", "needs_registry", "needs_clarification", "failed"]
    tasks: list[Task] = Field(default_factory=list)
    registry_lookups: list[str] = Field(default_factory=list)
    clarification_hint: ClarificationReason | None = None


class TaskBinding(BaseModel):
    task_id: str
    tool: str
    exec_class: ExecClass
    sensitivity: ToolSensitivity
    can_feed_action: bool
    origins: list[Origin]


# ---- Module 4: DAG Builder (LLM Call #2) -----------------------------------

class Ref(BaseModel):
    node_id: str
    field: str = "output"


Operand = Ref | str | int | float | bool


class Condition(BaseModel):
    left: Operand
    op: Literal["eq", "ne", "gt", "gte", "lt", "lte", "in"]
    right: Operand


class Node(BaseModel):
    node_id: str
    task_id: str  # several nodes may share a task_id: duplicate nodes, never reuse one
    inputs: dict[str, Operand] = Field(default_factory=dict)
    condition: Condition | None = None


class Edge(BaseModel):
    from_node: str
    to_node: str
    when: Literal["always", "true", "false"] = "always"


class Graph(BaseModel):
    nodes: list[Node] = Field(default_factory=list)
    edges: list[Edge] = Field(default_factory=list)


class Module4Input(BaseModel):
    context_segments: list[Segment]  # from slice_planning_context(), not the full segment list
    tasks: list[Task]


class Module4Output(BaseModel):
    status: Literal["ok", "failed"]
    graph: Graph | None = None
    error: StageError | None = None


# ---- Module 5: Graph Validator (shape only; policy rules live in Security) --

GraphRule = Literal[
    "cycle",
    "unknown_node",
    "unknown_task",
    "ref_without_edge",        # Ref(a) used in node b but there is no edge a -> b
    "exclusive_branch_merge",  # true and false branches of one condition reach the same node
]


class GraphViolation(BaseModel):
    rule: GraphRule
    node_ids: list[str]


class Module5Input(BaseModel):
    graph: Graph
    task_ids: list[str]  # valid task ids, for the unknown_task check


class Module5Output(BaseModel):
    status: Literal["ok", "rejected"]
    order: list[str] = Field(default_factory=list)  # for UI layout only; the scheduler runs on in-degree
    violations: list[GraphViolation] = Field(default_factory=list)


# ---- Module 6: Scheduler (modified Kahn's: only the taken branch is released)

class NodeOutput(BaseModel):
    node_id: str
    data: dict[str, Any] = Field(default_factory=dict)
    origins: list[Origin] = Field(default_factory=list)  # taint carried by this data


class Dispatch(BaseModel):
    request_id: str
    session_id: str
    node_id: str
    tool: str
    exec_class: ExecClass
    args: dict[str, Any] = Field(default_factory=dict)  # still placeholders; unmasked only inside the executor
    origins: list[Origin] = Field(default_factory=list)


class NodeResult(BaseModel):
    request_id: str
    node_id: str
    status: Literal["completed", "failed", "rejected", "waiting_for_user"]
    output: NodeOutput | None = None
    error: StageError | None = None
    branch_taken: Literal["true", "false"] | None = None


class RunState(BaseModel):
    node_status: dict[str, NodeStatus] = Field(default_factory=dict)
    # decremented only along edges actually taken; a node becomes ready at 0
    remaining_indegree: dict[str, int] = Field(default_factory=dict)
    outputs: dict[str, NodeOutput] = Field(default_factory=dict)
    cumulative_spend: SpendLedger = Field(default_factory=dict)


class Module6Input(BaseModel):
    request_id: str
    session_id: str
    graph: Graph
    bindings: dict[str, TaskBinding]
    state: RunState
    event: NodeResult | None = None


class Module6Output(BaseModel):
    status: Literal["running", "waiting_for_user", "completed", "failed"]
    state: RunState
    dispatches: list[Dispatch] = Field(default_factory=list)


# ---- Module 7: Executor ----------------------------------------------------

class ChainConfig(BaseModel):
    chain_id: int
    environment: Literal["anvil", "testnet", "mainnet"]
    rpc_urls: list[str] = Field(default_factory=list)
    tor_for_web: bool = True


class ToolCall(BaseModel):
    type: Literal["tool_call"] = "tool_call"
    call_id: str
    node_id: str
    tool: str
    args: dict[str, Any] = Field(default_factory=dict)


class ToolResult(BaseModel):
    type: Literal["tool_result"] = "tool_result"
    call_id: str
    status: Literal["ok", "failed"]
    data: dict[str, Any] = Field(default_factory=dict)
    error: str | None = None


class ConfirmRequest(BaseModel):
    confirm_id: str
    request_id: str
    node_id: str
    tool: str
    exec_class: ExecClass
    real_args: dict[str, Any]  # what the user is actually approving
    args_digest: str  # from compute_args_digest()
    provenance_trail: list[ProvenanceEntry] = Field(default_factory=list)
    origins: list[Origin] = Field(default_factory=list)


class ConfirmDecision(BaseModel):
    # executor recomputes the digest and rejects the decision if any field mismatches
    confirm_id: str
    request_id: str
    args_digest: str
    approved: bool


class WebResult(BaseModel):
    url: str
    text: str | None = None
    addresses: list[str] = Field(default_factory=list)  # regex-extracted candidates only


class Module7Input(BaseModel):
    dispatch: Dispatch
    limits: Limits
    chain_config: ChainConfig
    cumulative_spend: SpendLedger = Field(default_factory=dict)
    confirm_decision: ConfirmDecision | None = None


class Module7Output(BaseModel):
    node_result: NodeResult
    updated_cumulative_spend: SpendLedger = Field(default_factory=dict)
    pending_confirmation: ConfirmRequest | None = None


# ============================================================================
# CROSS-CUTTING SERVICES
# ============================================================================

# ---- Security --------------------------------------------------------------

class InjectionFinding(BaseModel):
    segment_id: str
    reason: Literal[
        "deberta_injection_window", "unicode_tag_smuggling", "hidden_dom_text",
        "delimiter_escape", "non_english", "encoded_payload",
    ]
    char_start: int | None = None  # the window that triggered it, so the UI can show or cut exactly that chunk
    char_end: int | None = None


class SecurityInputScanResult(BaseModel):
    status: Literal["ok", "sanitized", "blocked"]
    segments: list[Segment] = Field(default_factory=list)  # cleaned text; empty when blocked
    findings: list[InjectionFinding] = Field(default_factory=list)


class PermissionRejection(BaseModel):
    task_id: str
    rule: Literal["tool_disallowed", "class_disallowed", "provenance_violation"]


class SecurityPermissionCheckResult(BaseModel):
    status: Literal["ok", "rejected"]
    rejections: list[PermissionRejection] = Field(default_factory=list)


class SecurityGraphViolation(BaseModel):
    rule: Literal[
        "confidential_to_egress",  # path from a confidential_read node to a public_egress node
        "explainer_feeds_action",  # can_feed_action=False node upstream of a prepare/sign node
    ]
    node_ids: list[str]


class SecurityGraphCheckResult(BaseModel):
    status: Literal["ok", "rejected"]
    violations: list[SecurityGraphViolation] = Field(default_factory=list)


LimitRule = Literal[
    "per_tx_cap", "per_recipient_cap", "recipient_blocklisted",
    "recipient_not_allowlisted",  # only applies when the allowlist is non-empty
    "contract_blocked", "selector_blocked",
]


class SecurityLimitCheckResult(BaseModel):
    status: Literal["ok", "rejected"]
    violated_rules: list[LimitRule] = Field(default_factory=list)


# ---- Privacy ---------------------------------------------------------------

class SecretFinding(BaseModel):
    segment_id: str
    kind: str  # e.g. "bip39_window", "hex_privkey"; never the secret itself


class PseudonymEntry(BaseModel):
    original: str
    origins: list[Origin] = Field(default_factory=list)


PseudonymDict = dict[str, PseudonymEntry]  # placeholder -> entry


class PrivacyMaskRequest(BaseModel):
    segments: list[Segment]
    existing_dict: PseudonymDict = Field(default_factory=dict)  # reuse placeholders across clarification turns


class PrivacyMaskResult(BaseModel):
    masked_segments: list[Segment] = Field(default_factory=list)
    pseudonym_dict: PseudonymDict = Field(default_factory=dict)  # existing + newly created
    redacted_secrets: list[SecretFinding] = Field(default_factory=list)


class PrivacyPlaceholderCheckResult(BaseModel):
    # runs after Module 3 (task table) and again after Module 4 (graph inputs)
    status: Literal["ok", "rejected"]
    unknown_placeholders: list[str] = Field(default_factory=list)


class ProvenanceEntry(BaseModel):
    arg_name: str
    placeholder: str
    origins: list[Origin] = Field(default_factory=list)


class PrivacyUnmaskRequest(BaseModel):
    args: dict[str, Any]
    pseudonym_dict: PseudonymDict


class PrivacyUnmaskResult(BaseModel):
    real_args: dict[str, Any] = Field(default_factory=dict)
    provenance_trail: list[ProvenanceEntry] = Field(default_factory=list)


# ---- Clarification Manager -------------------------------------------------

ClarificationReason = Literal[
    "missing_parameter", "multiple_matches", "placeholder_hallucination",
    "runtime_qa", "security_warning", "recoverable_error",
]


class ClarificationOption(BaseModel):
    option_id: str
    display_name: str
    value: str | None = None


class ClarificationRequest(BaseModel):
    clarification_id: str  # single-use nonce; reject replies that don't match the pending one
    session_id: str
    reason: ClarificationReason  # UI renders a fixed template chosen by this
    params: dict[str, str] = Field(default_factory=dict)  # system-generated only, never LLM text
    options: list[ClarificationOption] = Field(default_factory=list)
    raised_by: str


class ClarificationReply(BaseModel):
    # No free text on purpose: typed answers re-enter via Module 2 so they are scanned and pseudonymized
    clarification_id: str
    session_id: str
    abort: bool = False
    selected_option_id: str | None = None

    @model_validator(mode="after")
    def _exactly_one(self) -> "ClarificationReply":
        if self.abort == (self.selected_option_id is not None):
            raise ValueError("reply must either abort or select exactly one option")
        return self


# ---- Error Handler ---------------------------------------------------------

ErrorCategory = Literal[
    "network_timeout", "llm_parse_failure", "security_rejection",
    "validation_error", "tool_execution_failed", "user_aborted",
]


class ErrorReport(BaseModel):
    request_id: str
    source_id: str  # module or node id
    category: ErrorCategory  # the Error Handler derives severity from this
    internal_detail: str | None = None  # raw message / stack trace; backend-only, never UI, LLM or plain logs


class RecoveryDirective(BaseModel):
    action: Literal["abort_pipeline", "retry_node", "trigger_clarification", "continue"]
    clarification_reason: ClarificationReason | None = None
    user_facing_error: StageError | None = None


# ---- Audit Logger (encrypted with a key derived from the Module 1 PIN) -----

class AuditLogEntry(BaseModel):
    request_id: str
    timestamp_iso: str
    event_type: Literal[
        "auth", "prompt_ingest", "security_scan", "privacy_mask", "llm_plan",
        "dag_build", "execution", "hitl_decision", "system_error",
    ]
    # flat ids, codes and counts only; never raw text, real values or the pseudonym dict
    event_data: dict[str, str | int | bool] = Field(default_factory=dict)


class AuditLogHeader(BaseModel):
    version: int = 1
    kdf: Literal["scrypt"] = "scrypt"
    kdf_params: dict[str, int] = Field(default_factory=lambda: {"n": 2**15, "r": 8, "p": 1})  # cost settings needed to re-derive the key
    salt_b64: str  # random per install, stored in the clear
    cipher: Literal["aes-256-gcm"] = "aes-256-gcm"


class EncryptedAuditRecord(BaseModel):
    request_id: str  # cleartext so records can be found; bound to the ciphertext as AEAD associated data
    timestamp_iso: str  # same
    nonce_b64: str  # unique per record
    ciphertext_b64: str  # encrypted event_type + event_data


def new_audit_header() -> AuditLogHeader:
    return AuditLogHeader(salt_b64=base64.b64encode(os.urandom(16)).decode("ascii"))


def derive_audit_key(pin: SecretStr, header: AuditLogHeader) -> bytes:
    p = header.kdf_params
    master = hashlib.scrypt(
        pin.get_secret_value().encode("utf-8"),
        salt=base64.b64decode(header.salt_b64),
        n=p["n"], r=p["r"], p=p["p"], dklen=32,
        maxmem=256 * p["n"] * p["r"],
    )
    # the label separates this key from whatever Module 1 derives from the same PIN to verify logins
    return hmac.new(master, b"audit-log-v1\x01", hashlib.sha256).digest()


def _audit_aad(request_id: str, timestamp_iso: str) -> bytes:
    return json.dumps([request_id, timestamp_iso]).encode("utf-8")


def encrypt_audit_entry(entry: AuditLogEntry, key: bytes) -> EncryptedAuditRecord:
    from cryptography.hazmat.primitives.ciphers.aead import AESGCM

    nonce = os.urandom(12)
    plaintext = json.dumps(
        {"event_type": entry.event_type, "event_data": entry.event_data}, sort_keys=True
    ).encode("utf-8")
    ct = AESGCM(key).encrypt(nonce, plaintext, _audit_aad(entry.request_id, entry.timestamp_iso))
    return EncryptedAuditRecord(
        request_id=entry.request_id,
        timestamp_iso=entry.timestamp_iso,
        nonce_b64=base64.b64encode(nonce).decode("ascii"),
        ciphertext_b64=base64.b64encode(ct).decode("ascii"),
    )


def decrypt_audit_record(record: EncryptedAuditRecord, key: bytes) -> AuditLogEntry:
    from cryptography.hazmat.primitives.ciphers.aead import AESGCM

    pt = AESGCM(key).decrypt(
        base64.b64decode(record.nonce_b64),
        base64.b64decode(record.ciphertext_b64),
        _audit_aad(record.request_id, record.timestamp_iso),
    )
    return AuditLogEntry(request_id=record.request_id, timestamp_iso=record.timestamp_iso, **json.loads(pt))


# ============================================================================
# FORWARD REFERENCES & PIPELINE HELPERS
# ============================================================================

# core modules reference service types defined further down; resolve them now, in dependency order
for _model in (RegistryResult, Module3Input, Module3Output, ConfirmRequest, Module7Output):
    _model.model_rebuild()


def to_planner_view(tools: list[ToolSpec]) -> list[PlannerToolView]:
    return [PlannerToolView(name=t.name, description=t.description) for t in tools]


def slice_planning_context(segments: list[Segment], tasks: list[Task]) -> list[Segment]:
    """All user segments plus any other segment a task cites; uncited paste/doc/web text is dropped."""
    cited = {sid for t in tasks for sid in t.source_segment_ids}
    return [s for s in segments if s.origin == "user" or s.segment_id in cited]


def build_bindings(
    tasks: list[Task], tools: list[ToolSpec], segments: list[Segment]
) -> dict[str, TaskBinding]:
    """Derives exec_class and origins from the registry and real segments. Fails closed on unknown tool or no resolvable source."""
    tool_by_name = {t.name: t for t in tools}
    origin_by_seg = {s.segment_id: s.origin for s in segments}
    out: dict[str, TaskBinding] = {}
    for task in tasks:
        spec = tool_by_name.get(task.tool)
        if spec is None:
            raise ValueError(f"task {task.task_id}: unknown tool {task.tool!r}")
        origins = sorted({origin_by_seg[sid] for sid in task.source_segment_ids if sid in origin_by_seg})
        if not origins:
            raise ValueError(f"task {task.task_id}: no resolvable source segments")
        out[task.task_id] = TaskBinding(
            task_id=task.task_id,
            tool=spec.name,
            exec_class=spec.exec_class,
            sensitivity=spec.sensitivity,
            can_feed_action=spec.can_feed_action,
            origins=origins,  # type: ignore[arg-type]
        )
    return out


def init_run_state(graph: Graph) -> RunState:
    indeg = {n.node_id: 0 for n in graph.nodes}
    for e in graph.edges:
        indeg[e.to_node] += 1
    return RunState(
        node_status={n.node_id: "pending" for n in graph.nodes},
        remaining_indegree=indeg,
    )


def compute_args_digest(request_id: str, node_id: str, tool: str, real_args: dict[str, Any]) -> str:
    """Binds an approval to one prompt, one node, one tool and one exact set of real args."""
    canon = json.dumps(
        {"request_id": request_id, "node_id": node_id, "tool": tool, "args": real_args},
        sort_keys=True, separators=(",", ":"), default=str,
    )
    return hashlib.sha256(canon.encode("utf-8")).hexdigest()
