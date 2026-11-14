import type {
  AppAction,
  AppState,
  DoneRow,
  NodeProgress,
  PasteAttachment,
  PlannedNode,
  RunPhase,
  StepKind,
  WireAttachment,
} from "./types";

export const EXPECTED_CHAIN_ID = 31337;
export const MAX_PROMPT_CHARS = 4000;
export const MAX_ATTACHMENTS = 5;
export const MAX_DOC_BYTES = 2 * 1024 * 1024;
export const MAX_PASTE_CHARS = 200_000;
const MAX_LOG_LINES = 200;

const READ_TOOLS = new Set([
  "ask_user",
  "allowance",
  "get_permit2_allowance",
  "get_bal",
  "get_exchange_Rate",
  "get_exchange_rate",
  "check_registry",
  "ens_resolve",
  "doc_search",
  "websearch",
]);

const COMPUTE_TOOLS = new Set(["math"]);

const SIGN_TOOLS = new Set([
  "send",
  "swap",
  "swap_and_send",
  "approve",
  "permit",
  "transferfrom",
  "revoke_allowance",
  "approve_permit2",
  "sign_permit2_permit",
]);

export function createInitialState(): AppState {
  return {
    connection: {
      tokenPresent: false,
      port: "8765",
      bridgeStatus: "disconnected",
      statusMessage: "Starting...",
    },
    wallet: {
      connectors: [],
      activeConnectorId: null,
      walletName: "",
      address: null,
      chainId: null,
      connectError: null,
    },
    composer: {
      text: "",
      pastes: [],
      docs: [],
      nextPasteNum: 1,
      nextDocNum: 1,
      error: null,
    },
    run: {
      active: false,
      runId: null,
      phase: "idle",
      lastActivePhase: null,
      manifest: [],
      plannerModel: null,
      complexity: null,
      plannedNodes: [],
      nodeStatuses: {},
      doneRows: [],
      error: null,
      stopRequested: false,
    },
    pending: {
      question: null,
      request: null,
    },
    notice: null,
    logs: [],
  };
}

function emptyRunState(): AppState["run"] {
  return {
    active: false,
    runId: null,
    phase: "idle",
    lastActivePhase: null,
    manifest: [],
    plannerModel: null,
    complexity: null,
    plannedNodes: [],
    nodeStatuses: {},
    doneRows: [],
    error: null,
    stopRequested: false,
  };
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function removePasteTokenFromText(text: string, num: number): string {
  const token = `[[paste ${num}]]`;
  const re = new RegExp(` ?${escapeRegExp(token)} ?`, "g");
  return text.replace(re, (match, offset: number, full: string) => {
    const before = offset > 0 ? full[offset - 1] : "";
    const after = offset + match.length < full.length ? full[offset + match.length] : "";
    if (match.startsWith(" ") && match.endsWith(" ") && before && after) {
      return " ";
    }
    return "";
  });
}

export function reducer(state: AppState, action: AppAction): AppState {
  switch (action.type) {
    case "INIT_CONNECTION":
      return {
        ...state,
        connection: {
          tokenPresent: action.tokenPresent,
          port: action.port,
          bridgeStatus: action.tokenPresent ? "disconnected" : "missing_token",
          statusMessage: action.statusMessage,
        },
      };

    case "SET_BRIDGE_STATUS": {
      const disconnected = action.status === "disconnected" || action.status === "missing_token";
      const keepAwaitingWallet =
        state.pending.request?.phase === "awaiting_wallet" ? state.pending.request : null;
      return {
        ...state,
        connection: {
          ...state.connection,
          bridgeStatus: action.status,
          statusMessage: action.message,
        },
        run: disconnected
          ? { ...state.run, active: false, runId: null, stopRequested: false }
          : state.run,
        pending: disconnected
          ? { question: null, request: keepAwaitingWallet }
          : state.pending,
      };
    }

    case "SET_CONNECTORS":
      return {
        ...state,
        wallet: {
          ...state.wallet,
          connectors: action.connectors,
        },
      };

    case "SET_WALLET":
      return {
        ...state,
        wallet: {
          ...state.wallet,
          address: action.address,
          chainId: action.chainId,
          walletName: action.walletName !== undefined ? action.walletName : state.wallet.walletName,
          activeConnectorId:
            action.activeConnectorId !== undefined
              ? action.activeConnectorId
              : action.address === null
                ? null
                : state.wallet.activeConnectorId,
          connectError: null,
        },
      };

    case "SET_WALLET_ERROR":
      return {
        ...state,
        wallet: {
          ...state.wallet,
          connectError: action.error,
        },
      };

    case "SET_COMPOSER_TEXT":
      return {
        ...state,
        composer: {
          ...state.composer,
          text: action.text,
          error: null,
        },
      };

    case "INSERT_PASTE": {
      const { occurrenceCount } = getActivePasteTokens(
        state.composer.text,
        state.composer.pastes
      );
      if (occurrenceCount + state.composer.docs.length >= MAX_ATTACHMENTS) {
        return {
          ...state,
          composer: {
            ...state.composer,
            error: `At most ${MAX_ATTACHMENTS} attachments (pastes and files combined) are allowed.`,
          },
        };
      }
      return {
        ...state,
        composer: {
          ...state.composer,
          text: action.nextText,
          pastes: [...state.composer.pastes, action.paste],
          nextPasteNum: state.composer.nextPasteNum + 1,
          error: null,
        },
      };
    }

    case "REMOVE_PASTE":
      return {
        ...state,
        composer: {
          ...state.composer,
          text: removePasteTokenFromText(state.composer.text, action.num),
          pastes: state.composer.pastes.filter((p) => p.num !== action.num),
          error: null,
        },
      };

    case "ADD_DOC": {
      const { occurrenceCount } = getActivePasteTokens(
        state.composer.text,
        state.composer.pastes
      );
      if (occurrenceCount + state.composer.docs.length >= MAX_ATTACHMENTS) {
        return {
          ...state,
          composer: {
            ...state.composer,
            error: `At most ${MAX_ATTACHMENTS} attachments (pastes and files combined) are allowed.`,
          },
        };
      }
      const num = state.composer.nextDocNum;
      return {
        ...state,
        composer: {
          ...state.composer,
          docs: [
            ...state.composer.docs,
            {
              ...action.doc,
              id: `doc-${num}`,
              label: `Document ${num}`,
            },
          ],
          nextDocNum: num + 1,
          error: null,
        },
      };
    }

    case "REMOVE_DOC":
      return {
        ...state,
        composer: {
          ...state.composer,
          docs: state.composer.docs.filter((d) => d.id !== action.id),
          error: null,
        },
      };

    case "SET_COMPOSER_ERROR":
      return {
        ...state,
        composer: {
          ...state.composer,
          error: action.error,
        },
      };

    case "RUN_SUBMITTED":
      return {
        ...state,
        composer: {
          ...state.composer,
          error: null,
        },
        run: {
          ...emptyRunState(),
          active: true,
          phase: "submitting",
          lastActivePhase: "submitting",
        },
        pending: {
          question: null,
          request:
            state.pending.request?.phase === "awaiting_wallet"
              ? state.pending.request
              : null,
        },
        notice: null,
      };

    case "STOP_REQUESTED":
      return {
        ...state,
        run: {
          ...state.run,
          stopRequested: true,
        },
      };

    case "STATUS_RECEIVED": {
      const terminal = action.phase === "done" || action.phase === "error";
      const nextNodeStatuses = action.nodeProgress
        ? {
            ...state.run.nodeStatuses,
            [action.nodeProgress.id]: action.nodeProgress,
          }
        : state.run.nodeStatuses;
      const trackLastPhase: RunPhase | null =
        action.phase !== "error" && action.phase !== "done"
          ? action.phase
          : state.run.lastActivePhase;

      return {
        ...state,
        run: {
          active: !terminal,
          runId: terminal ? null : action.runId || state.run.runId,
          phase: action.phase,
          lastActivePhase: trackLastPhase,
          manifest: action.manifest !== undefined ? action.manifest : state.run.manifest,
          plannerModel:
            action.plannerModel !== undefined ? action.plannerModel : state.run.plannerModel,
          complexity:
            action.complexity !== undefined ? action.complexity : state.run.complexity,
          plannedNodes:
            action.plannedNodes !== undefined ? action.plannedNodes : state.run.plannedNodes,
          nodeStatuses: nextNodeStatuses,
          doneRows: action.doneRows !== undefined ? action.doneRows : state.run.doneRows,
          error: action.error !== undefined ? action.error : state.run.error,
          stopRequested: terminal ? false : state.run.stopRequested,
        },
        pending:
          action.phase === "error"
            ? {
                question: null,
                request:
                  state.pending.request?.phase === "awaiting_wallet"
                    ? state.pending.request
                    : null,
              }
            : state.pending,
      };
    }

    case "QUESTION_RECEIVED":
      return {
        ...state,
        pending: {
          ...state.pending,
          question: action.question,
        },
      };

    case "QUESTION_CLEARED":
      return {
        ...state,
        pending: {
          ...state.pending,
          question: null,
        },
      };

    case "REQUEST_RECEIVED":
      return {
        ...state,
        pending: {
          ...state.pending,
          request: action.request,
        },
      };

    case "REQUEST_HANDED_TO_WALLET":
      return {
        ...state,
        pending: {
          ...state.pending,
          request: state.pending.request
            ? { ...state.pending.request, phase: "awaiting_wallet" }
            : null,
        },
      };

    case "REQUEST_CLEARED":
      return {
        ...state,
        pending: {
          ...state.pending,
          request: null,
        },
      };

    case "NOTICE_RECEIVED":
      return {
        ...state,
        notice: action.notice,
        run:
          action.endSubmitting && state.run.runId === null && state.run.phase === "submitting"
            ? {
                ...state.run,
                active: false,
                phase: "idle",
                lastActivePhase: null,
                stopRequested: false,
              }
            : state.run,
      };

    case "DISMISS_NOTICE":
      return {
        ...state,
        notice: null,
      };

    case "RESET_RUN":
      return {
        ...state,
        composer: {
          text: "",
          pastes: [],
          docs: [],
          nextPasteNum: 1,
          nextDocNum: 1,
          error: null,
        },
        run: emptyRunState(),
        notice: null,
      };

    case "LOG":
      return {
        ...state,
        logs: [action.entry, ...state.logs].slice(0, MAX_LOG_LINES),
      };

    default:
      return state;
  }
}

export function isWalletReady(state: AppState): boolean {
  return Boolean(
    state.connection.bridgeStatus === "connected" &&
      state.wallet.address &&
      typeof state.wallet.chainId === "number" &&
      state.wallet.chainId > 0
  );
}

export function getNextStepHint(state: AppState): {
  tone: "info" | "warning" | "ready";
  text: string;
} {
  if (!state.connection.tokenPresent) {
    return {
      tone: "warning",
      text: "Start the app and open the URL it prints (missing bridge token in URL).",
    };
  }
  if (!state.wallet.address) {
    return {
      tone: "info",
      text: "Connect a wallet below to begin.",
    };
  }
  if (state.connection.bridgeStatus !== "connected") {
    return {
      tone: "warning",
      text: `Start the app (waiting for local bridge on 127.0.0.1:${state.connection.port}).`,
    };
  }
  if (state.wallet.chainId !== EXPECTED_CHAIN_ID) {
    return {
      tone: "warning",
      text: `Switch the wallet to chain ${EXPECTED_CHAIN_ID} (currently on chain ${state.wallet.chainId ?? "unknown"}).`,
    };
  }
  if (state.run.active) {
    return {
      tone: "info",
      text: "Run in progress. Watch the timeline, questions, and approval card below.",
    };
  }
  return {
    tone: "ready",
    text: "Ready. Describe what you want to do below and click Run.",
  };
}

export function getComposerDisabledReason(state: AppState): string | null {
  if (!state.connection.tokenPresent) {
    return "Start the app and open its printed URL (missing token).";
  }
  if (state.pending.request?.phase === "awaiting_wallet") {
    return "A wallet request is still open";
  }
  if (!state.wallet.address) {
    return "Connect a wallet first.";
  }
  if (state.connection.bridgeStatus !== "connected") {
    return "Bridge is not connected. Start the app or click Reconnect bridge.";
  }
  if (state.run.active) {
    return "A run is active. Wait for it to finish or click Stop.";
  }
  return null;
}

export function shortenAddress(address: string): string {
  if (address.length <= 12) return address;
  return `${address.slice(0, 6)}...${address.slice(-4)}`;
}

export function formatChainName(chainId: number | null): string {
  if (chainId === null) return "Unknown chain";
  if (chainId === 31337) return "31337 (Local / Anvil)";
  if (chainId === 1) return "1 (Ethereum Mainnet)";
  if (chainId === 11155111) return "11155111 (Sepolia)";
  return String(chainId);
}

export function getActivePasteTokens(text: string, pastes: PasteAttachment[]): {
  activePastes: PasteAttachment[];
  occurrenceCount: number;
} {
  const byNum = new Map<number, PasteAttachment>();
  for (const p of pastes) {
    byNum.set(p.num, p);
  }
  const seen = new Set<number>();
  const activePastes: PasteAttachment[] = [];
  let occurrenceCount = 0;
  const re = /\[\[paste (\d+)\]\]/g;
  let match: RegExpExecArray | null = null;
  while ((match = re.exec(text)) !== null) {
    const num = Number(match[1]);
    const found = byNum.get(num);
    if (found) {
      occurrenceCount += 1;
      if (!seen.has(num)) {
        seen.add(num);
        activePastes.push(found);
      }
    }
  }
  return { activePastes, occurrenceCount };
}

export function getWireTextLength(text: string, pastes: PasteAttachment[]): number {
  const byNum = new Set(pastes.map((p) => p.num));
  const sanitized = text.replace(/\uFFFC/g, "");
  return sanitized.replace(/\[\[paste (\d+)\]\]/g, (full, numStr: string) =>
    byNum.has(Number(numStr)) ? "\uFFFC" : full
  ).length;
}

export function buildWirePrompt(
  text: string,
  pastes: PasteAttachment[],
  docs: AppState["composer"]["docs"]
): { text: string; attachments: WireAttachment[] } {
  const byNum = new Map<number, PasteAttachment>();
  for (const p of pastes) {
    byNum.set(p.num, p);
  }

  const pasteAttachments: WireAttachment[] = [];
  const sanitized = text.replace(/\uFFFC/g, "");
  const wireText = sanitized.replace(/\[\[paste (\d+)\]\]/g, (full, numStr: string) => {
    const found = byNum.get(Number(numStr));
    if (!found) return full;
    pasteAttachments.push({ kind: "paste", text: found.text });
    return "\uFFFC";
  });

  const docAttachments: WireAttachment[] = docs.map((d) => ({
    kind: "doc",
    mime: d.mime,
    data_b64: d.dataB64,
  }));

  return {
    text: wireText,
    attachments: [...pasteAttachments, ...docAttachments],
  };
}

export function nodeSortKey(id: string): [number, number, string] {
  const m = /^n(\d+)(\.approve)?$/.exec(id);
  if (!m) return [Number.MAX_SAFE_INTEGER, 0, id];
  return [Number(m[1]), m[2] ? 1 : 0, id];
}

export function compareNodeIds(a: string, b: string): number {
  const [numA, subA, rawA] = nodeSortKey(a);
  const [numB, subB, rawB] = nodeSortKey(b);
  if (numA !== numB) return numA - numB;
  if (subA !== subB) return subA - subB;
  return rawA.localeCompare(rawB);
}

export function extractToolName(call: string): string {
  const m = /^([A-Za-z_][A-Za-z0-9_]*)\s*\(/.exec(call.trim());
  return m ? m[1] : "";
}

export function getStepKind(nodeType: string, call: string): StepKind {
  if (nodeType === "cond") return "condition";
  if (nodeType === "math") return "compute";
  const tool = extractToolName(call);
  if (READ_TOOLS.has(tool)) return "read";
  if (COMPUTE_TOOLS.has(tool)) return "compute";
  if (SIGN_TOOLS.has(tool)) return "sign";
  return "tool";
}

export function mergePlanSteps(
  plannedNodes: PlannedNode[],
  nodeStatuses: Record<string, NodeProgress>
): Array<{
  id: string;
  type: string;
  call: string;
  parents: string[];
  kind: StepKind;
  progress?: NodeProgress;
}> {
  const byId = new Map<
    string,
    {
      id: string;
      type: string;
      call: string;
      parents: string[];
      kind: StepKind;
      progress?: NodeProgress;
    }
  >();

  for (const n of plannedNodes) {
    byId.set(n.id, {
      id: n.id,
      type: n.type,
      call: n.call,
      parents: n.parents,
      kind: getStepKind(n.type, n.call),
      progress: nodeStatuses[n.id],
    });
  }

  for (const [id, progress] of Object.entries(nodeStatuses)) {
    if (!byId.has(id)) {
      const isApprove = id.endsWith(".approve");
      byId.set(id, {
        id,
        type: "tool",
        call: isApprove ? "approve(auto-inserted allowance)" : id,
        parents: [],
        kind: isApprove ? "sign" : "tool",
        progress,
      });
    }
  }

  return Array.from(byId.values()).sort((a, b) => compareNodeIds(a.id, b.id));
}

export function normalizeNodeStatus(rawStatus: string | undefined): {
  category: "waiting" | "running" | "done" | "skipped" | "failed";
  label: string;
} {
  if (!rawStatus || rawStatus === "waiting") {
    return { category: "waiting", label: "waiting" };
  }
  if (rawStatus === "running") {
    return { category: "running", label: "running" };
  }
  if (rawStatus === "submitted") {
    return { category: "running", label: "running (submitted)" };
  }
  if (rawStatus === "ok" || rawStatus === "done") {
    return { category: "done", label: "done" };
  }
  if (rawStatus === "true" || rawStatus === "false") {
    return { category: "done", label: `done (${rawStatus})` };
  }
  if (rawStatus === "skipped" || rawStatus === "stray") {
    return {
      category: "skipped",
      label: rawStatus === "stray" ? "skipped (stray)" : "skipped",
    };
  }
  if (rawStatus === "denied" || rawStatus === "rejected") {
    return { category: "failed", label: "failed (denied)" };
  }
  if (rawStatus === "reverted" || rawStatus === "failed" || rawStatus === "error") {
    return {
      category: "failed",
      label: rawStatus === "reverted" ? "failed (reverted)" : "failed",
    };
  }
  return { category: "running", label: rawStatus };
}

export function getLineProvenanceBadges(text: string): {
  isUntrusted: boolean;
  badges: string[];
} {
  const hasUntrusted = text.includes("[UNTRUSTED]");
  const badges: string[] = [];
  if (/\bfrom(?: a)? document\b/i.test(text)) badges.push("from document");
  if (/\bfrom pasted text\b/i.test(text)) badges.push("from pasted text");
  if (/\bfrom a web page\b/i.test(text)) badges.push("from web");
  if (/\bfrom an ENS lookup\b/i.test(text)) badges.push("from ENS");
  if (/\bread from the chain\b/i.test(text)) badges.push("from chain");
  if (hasUntrusted) badges.push("UNTRUSTED");

  const isUntrusted =
    hasUntrusted ||
    badges.includes("from document") ||
    badges.includes("from pasted text") ||
    badges.includes("from web");

  return { isUntrusted, badges };
}

export function formatOutputSourceBadge(source: string | undefined): string | null {
  if (source === "document") return "from document";
  if (source === "pasted text") return "from pasted text";
  if (source === "web") return "from the web";
  return source ? `from ${source}` : null;
}

export function formatDetailValue(val: unknown): string {
  if (val === null || val === undefined) return "";
  if (typeof val === "string") return val;
  return JSON.stringify(val);
}

export function extractTxHash(val: unknown): string | undefined {
  if (typeof val === "string") {
    return /^0x[0-9a-fA-F]{64}$/.test(val) ? val : undefined;
  }
  if (val && typeof val === "object" && !Array.isArray(val)) {
    const rec = val as Record<string, unknown>;
    if (typeof rec.hash === "string" && /^0x[0-9a-fA-F]{64}$/.test(rec.hash)) {
      return rec.hash;
    }
    if (
      typeof rec.transactionHash === "string" &&
      /^0x[0-9a-fA-F]{64}$/.test(rec.transactionHash)
    ) {
      return rec.transactionHash;
    }
  }
  return undefined;
}

export function normalizeDoneRows(rows: unknown[]): DoneRow[] {
  const out: DoneRow[] = [];
  for (const item of rows) {
    if (!item || typeof item !== "object") continue;
    const r = item as Record<string, unknown>;
    const hasError = r.error !== undefined && r.error !== null;
    const txHash = !hasError ? extractTxHash(r.output) : undefined;
    out.push({
      id: String(r.id ?? ""),
      tool: String(r.tool ?? ""),
      status: String(r.status ?? ""),
      autoApproved: r.auto_approved === true,
      output: !hasError && r.output !== undefined ? formatDetailValue(r.output) : undefined,
      source:
        !hasError && typeof r.source === "string" && r.source ? r.source : undefined,
      error: hasError ? formatDetailValue(r.error) : undefined,
      txHash,
    });
  }
  return out;
}

export function explainRunError(moduleName: string, code: string): string {
  const key = `${moduleName}:${code}`;
  if (code === "not_connected") {
    return "The wallet or bridge was not connected when the request ran.";
  }
  if (code === "busy") {
    return "Another run is already in progress on the bridge.";
  }
  if (code === "chain_mismatch") {
    return "Your wallet is on a different chain than the local node. Switch networks and try again.";
  }
  if (code === "stopped") {
    return "This run was stopped by your request.";
  }
  if (code === "wallet_changed") {
    return "The run was cancelled because your wallet account or network changed mid-run.";
  }
  if (code === "denied" || code === "rejected") {
    return "Signing was denied. No further transactions were submitted.";
  }
  if (code === "angle_bracket_in_input") {
    return "Typed instructions cannot contain < or > characters.";
  }
  if (code === "empty_request") {
    return "Please enter a non-empty request before running.";
  }
  if (code === "bad_prompt") {
    return "The request or its attachments were invalid or exceeded the 4,000-character limit.";
  }
  if (code === "request_too_long") {
    return "Your request exceeds the maximum allowed length.";
  }
  if (code === "too_many_attachments") {
    return "At most 5 attachments (pastes and files combined) are allowed.";
  }
  if (code === "attachment_too_large") {
    return "An attached file or paste exceeded the size limit.";
  }
  if (code === "empty_attachment") {
    return "An empty paste or file cannot be attached.";
  }
  if (code === "unsupported_attachment_type") {
    return "Unsupported attachment type. Allowed file types are .txt, .md, .csv, and .pdf.";
  }
  if (code === "bad_attachment_encoding") {
    return "An attached text file could not be decoded as valid UTF-8.";
  }
  if (code === "paste_marker_mismatch") {
    return "The paste markers in the request did not match the attached pastes.";
  }
  if (code === "unknown_attachment") {
    return "The plan referenced an attachment that was not included with this request.";
  }
  if (code === "pdf_extractor_missing") {
    return "PDF extraction is not configured on the backend yet. Try a .txt, .md, or .csv file.";
  }
  if (code === "extractor_not_local") {
    return "Refused to send document or web text to a remote LLM because local extraction is required.";
  }
  if (code === "redirect_refused") {
    return "The model endpoint attempted an HTTP redirect, which was refused for security.";
  }
  if (code === "needs_explicit_steps") {
    return "The planner requires explicit steps rather than letting a document decide how many actions to take.";
  }
  if (code === "not_in_source") {
    return "A requested value could not be verified in the attached document or pasted text.";
  }
  if (code === "over_request_cap" || code === "over_recipient_cap" || code === "no_cap_set") {
    return "The spending policy blocked this amount.";
  }
  if (code === "insufficient_allowance") {
    return "The token allowance is not high enough for this transfer.";
  }
  if (code === "insufficient_balance") {
    return "Your connected account does not have enough balance for this transaction.";
  }
  if (code === "raw_spender_rejected") {
    return "Approval spenders must be a named protocol from the registry, not a raw address.";
  }
  if (code === "unknown_spender") {
    return "The specified spender or protocol is not in the trusted protocol registry.";
  }
  if (code === "untrusted_from") {
    return "The source address for a transferFrom must come from your instructions or address book, not an untrusted source.";
  }
  if (code === "malformed_address") {
    return "An address in your request is malformed or glued to surrounding text. Separate 0x addresses with spaces.";
  }
  if (key === "bridge:timeout" || code === "timeout") {
    return "The approval or question timed out before receiving a response.";
  }
  return "The run could not complete.";
}
