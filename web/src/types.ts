export type BridgeConnectionState =
  | "missing_token"
  | "disconnected"
  | "connecting"
  | "awaiting_wallet"
  | "connected";

export interface DiscoveredWallet {
  id: string;
  name: string;
}

export interface PasteAttachment {
  num: number;
  text: string;
}

export interface DocAttachment {
  id: string;
  label: string;
  localName: string;
  mime: string;
  sizeBytes: number;
  dataB64: string;
}

export type WireAttachment =
  | { kind: "paste"; text: string }
  | { kind: "doc"; mime: string; data_b64: string };

export type RunPhase =
  | "idle"
  | "submitting"
  | "tagging"
  | "planning"
  | "checking"
  | "running"
  | "done"
  | "error";

export type StepKind = "read" | "compute" | "condition" | "sign" | "tool";

export interface PlannedNode {
  id: string;
  type: string;
  call: string;
  parents: string[];
}

export interface NodeProgress {
  id: string;
  status: string;
  output?: string;
  source?: string;
  error?: string;
}

export interface DoneRow {
  id: string;
  tool: string;
  status: string;
  autoApproved: boolean;
  output?: string;
  source?: string;
  error?: string;
  txHash?: string;
}

export interface RunError {
  module: string;
  code: string;
  message: string;
}

export interface QuestionState {
  id: string;
  text: string;
  options: string[];
}

export interface SummaryPayload {
  title: string;
  lines: string[];
  authorises?: string;
  sources: Record<string, string>;
  autoApproved: boolean;
}

export interface PendingRequestState {
  id: string;
  kind: string;
  chainId: number | null;
  fallbackSummary: string;
  summary: SummaryPayload | null;
  extraDisplay: Array<[string, string]>;
  rawJson: string;
  autoApproved: boolean;
  phase: "awaiting_user" | "awaiting_wallet";
}

export interface AppState {
  connection: {
    tokenPresent: boolean;
    port: string;
    bridgeStatus: BridgeConnectionState;
    statusMessage: string;
  };
  wallet: {
    connectors: DiscoveredWallet[];
    activeConnectorId: string | null;
    walletName: string;
    address: string | null;
    chainId: number | null;
    connectError: string | null;
  };
  composer: {
    text: string;
    pastes: PasteAttachment[];
    docs: DocAttachment[];
    nextPasteNum: number;
    nextDocNum: number;
    error: string | null;
  };
  run: {
    active: boolean;
    runId: string | null;
    phase: RunPhase;
    lastActivePhase: RunPhase | null;
    manifest: string[];
    plannerModel: string | null;
    complexity: number | null;
    plannedNodes: PlannedNode[];
    nodeStatuses: Record<string, NodeProgress>;
    doneRows: DoneRow[];
    error: RunError | null;
    stopRequested: boolean;
  };
  pending: {
    question: QuestionState | null;
    request: PendingRequestState | null;
  };
  notice: RunError | null;
  logs: string[];
}

export type AppAction =
  | { type: "INIT_CONNECTION"; tokenPresent: boolean; port: string; statusMessage: string }
  | { type: "SET_BRIDGE_STATUS"; status: BridgeConnectionState; message: string }
  | { type: "SET_CONNECTORS"; connectors: DiscoveredWallet[] }
  | {
      type: "SET_WALLET";
      address: string | null;
      chainId: number | null;
      walletName?: string;
      activeConnectorId?: string | null;
    }
  | { type: "SET_WALLET_ERROR"; error: string | null }
  | { type: "SET_COMPOSER_TEXT"; text: string }
  | { type: "INSERT_PASTE"; nextText: string; paste: PasteAttachment }
  | { type: "REMOVE_PASTE"; num: number }
  | { type: "ADD_DOC"; doc: Omit<DocAttachment, "id" | "label"> }
  | { type: "REMOVE_DOC"; id: string }
  | { type: "SET_COMPOSER_ERROR"; error: string | null }
  | { type: "RUN_SUBMITTED" }
  | { type: "STOP_REQUESTED" }
  | {
      type: "STATUS_RECEIVED";
      runId: string;
      phase: RunPhase;
      manifest?: string[];
      plannerModel?: string;
      complexity?: number;
      plannedNodes?: PlannedNode[];
      nodeProgress?: NodeProgress;
      doneRows?: DoneRow[];
      error?: RunError;
    }
  | { type: "QUESTION_RECEIVED"; question: QuestionState }
  | { type: "QUESTION_CLEARED" }
  | { type: "REQUEST_RECEIVED"; request: PendingRequestState }
  | { type: "REQUEST_HANDED_TO_WALLET" }
  | { type: "REQUEST_CLEARED" }
  | { type: "NOTICE_RECEIVED"; notice: RunError; endSubmitting?: boolean }
  | { type: "DISMISS_NOTICE" }
  | { type: "RESET_RUN" }
  | { type: "LOG"; entry: string };
