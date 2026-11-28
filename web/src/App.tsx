import { useEffect, useReducer, useRef, useState } from "react";
import { createBridgeController, type BridgeController } from "./bridge";
import { ActivityLog } from "./components/ActivityLog";
import { ApprovalCard } from "./components/ApprovalCard";
import { ComposerPanel } from "./components/ComposerPanel";
import { EthDiamond } from "./components/EthDiamond";
import { HeaderBar } from "./components/HeaderBar";
import { LoginGate } from "./components/LoginGate";
import { PlanView } from "./components/PlanView";
import { PreviewCards } from "./components/PreviewCards";
import { QuestionCard } from "./components/QuestionCard";
import { ResultPanel } from "./components/ResultPanel";
import { RunTimeline } from "./components/RunTimeline";
import {
  CLOUD_MODELS,
  INITIAL_FEATURE_FLAGS,
  INITIAL_RPC_STATE,
  INITIAL_TOKENS,
  LOCAL_MODELS,
  SEARCH_PROVIDERS,
  SETTINGS_CATEGORIES,
  SettingsCenter,
  type ChainKey,
  type FeatureFlagItem,
  type RpcConfigMap,
  type SettingsCategory,
  type TokenCapPolicy,
} from "./components/SettingsCenter";
import { SetupPanel } from "./components/SetupPanel";
import { WhatLeftPanel } from "./components/WhatLeftPanel";
import {
  createInitialState,
  explainRunError,
  formatChainName,
  formatRunWarning,
  getComposerDisabledReason,
  getNextStepHint,
  reducer,
  shortenAddress,
} from "./state";
import {
  PLAN_APPROVAL_CANCEL,
  PLAN_APPROVAL_RUN,
  type CloudSetupState,
} from "./types";

const KNOWN_TOKEN_NAMES: Record<string, string> = {
  ETH: "Ether",
  WETH: "Wrapped Ether",
  USDC: "USD Coin",
  USDT: "Tether USD",
  DAI: "Dai",
  WBTC: "Wrapped Bitcoin",
  ARB: "Arbitrum",
};

function tokensFromCloudSetup(setup: CloudSetupState | null): TokenCapPolicy[] | null {
  if (!setup?.policyCaps) return null;
  const entries = Object.entries(setup.policyCaps);
  if (entries.length === 0) return null;
  return entries.map(([symbol, cap]) => {
    const perReq = Math.max(0.0001, Number(cap.perRequest) || 1);
    const perRecip = Math.max(0.0001, Number(cap.perRecipient) || perReq);
    const autoLim = Number(setup.autoApproveLimit?.[symbol] ?? "0") || 0;
    const maxBase = Math.max(perReq, perRecip);
    const step = maxBase >= 100 ? 10 : maxBase >= 10 ? 1 : maxBase >= 1 ? 0.1 : 0.01;
    const maxSlider = Math.max(maxBase * 5, step * 50);
    return {
      symbol,
      name: KNOWN_TOKEN_NAMES[symbol] ?? symbol,
      perTxCap: perReq,
      dailyCap: perRecip,
      dailySpent: 0,
      maxTxSlider: maxSlider,
      maxDailySlider: maxSlider,
      step,
      autoSignThreshold: autoLim,
      frozen: false,
      whitelistOnly: true,
    };
  });
}

function buildPolicyDiff(
  setup: CloudSetupState | null,
  policyCaps: Record<string, { per_request: string; per_recipient: string }>,
  autoApproveLimit: Record<string, string>
): { changes: Array<{ label: string; loosened: boolean }>; hasLoosening: boolean } {
  const prevCaps = setup?.policyCaps ?? {};
  const prevAuto = setup?.autoApproveLimit ?? {};
  const syms = Array.from(
    new Set([
      ...Object.keys(prevCaps),
      ...Object.keys(policyCaps),
      ...Object.keys(prevAuto),
      ...Object.keys(autoApproveLimit),
    ])
  ).sort();
  const changes: Array<{ label: string; loosened: boolean }> = [];
  for (const sym of syms) {
    const oc = prevCaps[sym];
    const nc = policyCaps[sym];
    const oldReq = oc ? Number(oc.perRequest) : null;
    const oldRec = oc ? Number(oc.perRecipient) : null;
    const newReq = nc ? Number(nc.per_request) : null;
    const newRec = nc ? Number(nc.per_recipient) : null;
    if (oldReq !== newReq || oldRec !== newRec) {
      const loosened =
        (newReq !== null && (oldReq === null || newReq > oldReq)) ||
        (newRec !== null && (oldRec === null || newRec > oldRec));
      const oldTxt = oc ? `${oc.perRequest}/${oc.perRecipient}` : "unset";
      const newTxt = nc ? `${nc.per_request}/${nc.per_recipient}` : "removed";
      changes.push({ label: `${sym} caps: ${oldTxt} -> ${newTxt}`, loosened });
    }
    const oldAuto = prevAuto[sym] !== undefined ? Number(prevAuto[sym]) : 0;
    const newAuto = autoApproveLimit[sym] !== undefined ? Number(autoApproveLimit[sym]) : 0;
    if (oldAuto !== newAuto) {
      const loosened = newAuto > oldAuto;
      changes.push({
        label: `${sym} auto-approve: ${oldAuto} -> ${newAuto}`,
        loosened,
      });
    }
  }
  return {
    changes,
    hasLoosening: changes.some((c) => c.loosened),
  };
}

export function App() {
  const [state, dispatch] = useReducer(reducer, undefined, createInitialState);
  const [copiedStaleHash, setCopiedStaleHash] = useState<string | null>(null);
  const [isUnlocked, setIsUnlocked] = useState(false);
  const [workspaceMode, setWorkspaceMode] = useState<"chat" | "settings">("chat");
  const [sidebarExpanded, setSidebarExpanded] = useState(false);
  const [leftRailOpen, setLeftRailOpen] = useState(false);

  const [tokens, setTokens] = useState<TokenCapPolicy[]>(INITIAL_TOKENS);
  const [aiExecutionMode, setAiExecutionMode] = useState<"local" | "cloud">("local");
  const [hybridFallback, setHybridFallback] = useState(true);
  const [selectedCloudModel, setSelectedCloudModel] = useState(CLOUD_MODELS[0].id);
  const [cloudApiKey, setCloudApiKey] = useState("");
  const [selectedLocalModel, setSelectedLocalModel] = useState(LOCAL_MODELS[0].id);
  const [localBackend, setLocalBackend] = useState<"Ollama" | "vLLM" | "llama.cpp">("llama.cpp");
  const [localEndpoint, setLocalEndpoint] = useState("http://127.0.0.1:8080/v1");
  const [systemVramGb, setSystemVramGb] = useState(16);
  const [activeChainKey, setActiveChainKey] = useState<ChainKey>("ethereum");
  const [rpcConfig, setRpcConfig] = useState<RpcConfigMap>(INITIAL_RPC_STATE);
  const [webSearchEnabled, setWebSearchEnabled] = useState(true);
  const [selectedSearchProvider, setSelectedSearchProvider] = useState("duckduckgo");
  const [featureFlags, setFeatureFlags] = useState<FeatureFlagItem[]>(INITIAL_FEATURE_FLAGS);
  const [activeCategory, setActiveCategory] = useState<SettingsCategory>("providers");
  const [showJsonModal, setShowJsonModal] = useState(false);
  const [saveBanner, setSaveBanner] = useState<string | null>(null);
  const [pendingPolicySave, setPendingPolicySave] = useState<{
    policyCaps: Record<string, { per_request: string; per_recipient: string }>;
    autoApproveLimit: Record<string, string>;
    changes: Array<{ label: string; loosened: boolean }>;
    hasLoosening: boolean;
  } | null>(null);

  const controllerRef = useRef<BridgeController | null>(null);
  const thresholdDraftRef = useRef<number | null>(null);
  const signingCardRef = useRef<HTMLDivElement | null>(null);

  if (controllerRef.current === null) {
    controllerRef.current = createBridgeController(dispatch);
  }

  useEffect(() => {
    const ctrl = controllerRef.current;
    if (!ctrl) return;
    return ctrl.init();
  }, []);

  const signingRequestId = state.pending.request?.id ?? null;
  useEffect(() => {
    if (!signingRequestId) return;
    signingCardRef.current?.scrollIntoView({ block: "center", behavior: "auto" });
  }, [signingRequestId]);

  useEffect(() => {
    const synced = tokensFromCloudSetup(state.connection.cloudSetup);
    if (!synced) return;
    setTokens(synced);
  }, [state.connection.cloudSetup]);

  const ctrl = controllerRef.current;
  const nextStep = getNextStepHint(state);
  const composerDisabledReason = getComposerDisabledReason(state);

  const activeLocalModelObj =
    LOCAL_MODELS.find((m) => m.id === selectedLocalModel) ?? LOCAL_MODELS[0];
  const activeCloudModelObj =
    CLOUD_MODELS.find((m) => m.id === selectedCloudModel) ?? CLOUD_MODELS[0];
  const activeModelName =
    aiExecutionMode === "local"
      ? activeLocalModelObj.name
      : activeCloudModelObj.name;

  const activeChainState = rpcConfig[activeChainKey];
  const activeChainName = activeChainState.chainName;
  const primaryRpcNode =
    activeChainState.nodes.find((n) => n.id === activeChainState.primaryId) ??
    activeChainState.nodes[0];
  const primaryRpcLatency = primaryRpcNode?.latencyMs ?? 24;

  const ethToken = tokens.find((t) => t.symbol === "ETH") ?? tokens[0];
  const activeSearchProvider =
    SEARCH_PROVIDERS.find((p) => p.id === selectedSearchProvider) ??
    SEARCH_PROVIDERS[0];

  const isEvmSimEnabled =
    featureFlags.find((f) => f.id === "evm_simulation")?.enabled ?? true;
  const isMevProtected =
    featureFlags.find((f) => f.id === "mev_protection")?.enabled ?? true;
  const isPiiRedacted =
    featureFlags.find((f) => f.id === "pii_redaction")?.enabled ?? true;

  const securityScore = Math.min(
    100,
    52 +
      (isEvmSimEnabled ? 12 : 0) +
      (isMevProtected ? 10 : 0) +
      (isPiiRedacted ? 8 : 0) +
      (ethToken && !ethToken.frozen ? 4 : 0) +
      (aiExecutionMode === "local" ? 4 : 0)
  );

  const handleCopyStaleHash = (hash: string) => {
    if (!navigator.clipboard) return;
    void navigator.clipboard.writeText(hash).then(() => {
      setCopiedStaleHash(hash);
      window.setTimeout(() => setCopiedStaleHash(null), 1800);
    });
  };

  const openSettingsCategory = (category: SettingsCategory) => {
    setActiveCategory(category);
    setWorkspaceMode("settings");
  };

  const cycleSearchProviderQuick = () => {
    const idx = SEARCH_PROVIDERS.findIndex((p) => p.id === selectedSearchProvider);
    const nextIdx = (idx + 1) % SEARCH_PROVIDERS.length;
    setSelectedSearchProvider(SEARCH_PROVIDERS[nextIdx].id);
  };

  const handleUpdateToken = (symbol: string, patch: Partial<TokenCapPolicy>) => {
    setTokens((prev) =>
      prev.map((t) => (t.symbol === symbol ? { ...t, ...patch } : t))
    );
  };

  const handleAddToken = (token: TokenCapPolicy) => {
    setTokens((prev) => [...prev, token]);
  };

  const handleSetChainPrimaryRpc = (chain: ChainKey, nodeId: string) => {
    setRpcConfig((prev) => ({
      ...prev,
      [chain]: { ...prev[chain], primaryId: nodeId },
    }));
  };

  const handleSetChainFallbackRpc = (chain: ChainKey, nodeId: string) => {
    setRpcConfig((prev) => ({
      ...prev,
      [chain]: { ...prev[chain], fallbackId: nodeId },
    }));
  };

  const handleAddCustomRpc = (chain: ChainKey, label: string, endpoint: string) => {
    const newId = `custom-${chain}-${Date.now()}`;
    setRpcConfig((prev) => ({
      ...prev,
      [chain]: {
        ...prev[chain],
        primaryId: newId,
        nodes: [
          ...prev[chain].nodes,
          {
            id: newId,
            label,
            endpoint,
            latencyMs: 18,
            privacyNote: "Custom endpoint",
          },
        ],
      },
    }));
  };

  const handlePingAllRpc = () => {
    setRpcConfig((prev) => {
      const next = { ...prev } as RpcConfigMap;
      (Object.keys(next) as ChainKey[]).forEach((chain) => {
        next[chain] = {
          ...next[chain],
          nodes: next[chain].nodes.map((node, i) => ({
            ...node,
            latencyMs: Math.max(3, ((node.latencyMs + (i + 1) * 7) % 58) + 4),
          })),
        };
      });
      return next;
    });
  };

  const handleToggleFeatureFlag = (id: string) => {
    setFeatureFlags((prev) =>
      prev.map((flag) =>
        flag.id === id ? { ...flag, enabled: !flag.enabled } : flag
      )
    );
  };

  const handleSavePolicy = () => {
    const policyCaps: Record<string, { per_request: string; per_recipient: string }> = {};
    const autoApproveLimit: Record<string, string> = {};
    for (const tok of tokens) {
      if (tok.perTxCap > 0 && tok.dailyCap > 0) {
        policyCaps[tok.symbol] = {
          per_request: String(tok.perTxCap),
          per_recipient: String(tok.dailyCap),
        };
      }
      if (tok.autoSignThreshold > 0) {
        autoApproveLimit[tok.symbol] = String(tok.autoSignThreshold);
      }
    }
    const diff = buildPolicyDiff(state.connection.cloudSetup, policyCaps, autoApproveLimit);
    setPendingPolicySave({
      policyCaps,
      autoApproveLimit,
      changes: diff.changes,
      hasLoosening: diff.hasLoosening,
    });
  };

  const confirmSavePolicy = () => {
    if (!pendingPolicySave) return;
    const setup = state.connection.cloudSetup;
    const sent = ctrl.sendSetup({
      cloudThreshold: thresholdDraftRef.current ?? setup?.cloudThreshold ?? 10,
      cloudPlannerAsk: setup?.cloudPlannerAsk ?? true,
      allowRemoteExtractor: setup?.allowRemoteExtractor ?? false,
      askBeforeEverySigning: setup?.askBeforeEverySigning ?? false,
      policyCaps: pendingPolicySave.policyCaps,
      autoApproveLimit: pendingPolicySave.autoApproveLimit,
    });
    setPendingPolicySave(null);
    setSaveBanner(
      sent
        ? "Saving token caps to backend settings..."
        : "Bridge not connected: caps applied locally only."
    );
    window.setTimeout(() => setSaveBanner(null), 3200);
  };

  const handleResetPolicy = () => {
    const liveTokens = tokensFromCloudSetup(state.connection.cloudSetup);
    if (liveTokens) {
      setTokens(liveTokens);
    }
    setPendingPolicySave(null);
    setAiExecutionMode("local");
    setHybridFallback(true);
    setSelectedCloudModel(CLOUD_MODELS[0].id);
    setCloudApiKey("");
    setSelectedLocalModel(LOCAL_MODELS[0].id);
    setLocalBackend("Ollama");
    setLocalEndpoint("http://127.0.0.1:11434");
    setSystemVramGb(16);
    setActiveChainKey("ethereum");
    setRpcConfig(INITIAL_RPC_STATE);
    setWebSearchEnabled(true);
    setSelectedSearchProvider("duckduckgo");
    setFeatureFlags(INITIAL_FEATURE_FLAGS);
    setSaveBanner(
      liveTokens
        ? "Policy reset to current backend settings."
        : "No backend policy loaded; kept current limits."
    );
    window.setTimeout(() => setSaveBanner(null), 2600);
  };

  const setupElement = (
    <SetupPanel
      bridgeReady={
        state.connection.bridgeStatus === "connected" ||
        state.connection.bridgeStatus === "awaiting_wallet"
      }
      runActive={state.run.active}
      setup={state.connection.cloudSetup}
      notice={state.connection.setupNotice}
      onSave={(payload) => ctrl.sendSetup(payload)}
      onThresholdDraft={(cloudThreshold) => {
        thresholdDraftRef.current = cloudThreshold;
      }}
    />
  );

  const headerElement = (
    <HeaderBar
      tokenPresent={state.connection.tokenPresent}
      port={state.connection.port}
      bridgeStatus={state.connection.bridgeStatus}
      statusMessage={state.connection.statusMessage}
      connectors={state.wallet.connectors}
      walletName={state.wallet.walletName}
      address={state.wallet.address}
      chainId={state.wallet.chainId}
      connectError={state.wallet.connectError}
      nextStep={nextStep}
      onConnectWallet={(id) => {
        void ctrl.connectWallet(id);
      }}
      onDisconnectWallet={() => {
        void ctrl.disconnectWallet();
      }}
      onRefreshWallets={() => ctrl.refreshWallets()}
      onReconnectBridge={() => ctrl.reconnectSocket()}
      onClose={() => setWorkspaceMode("chat")}
    />
  );

  const setupVisibleInSettings =
    workspaceMode === "settings" && activeCategory === "ai";
  const walletVisibleInSettings =
    workspaceMode === "settings" && activeCategory === "wallet";

  const truncatedSessionTitle = state.run.requestText
    ? state.run.requestText.length > 26
      ? `${state.run.requestText.slice(0, 26)}...`
      : state.run.requestText
    : "Current session";

  return (
    <>
      <LoginGate
        unlocked={isUnlocked}
        onUnlock={() => setIsUnlocked(true)}
        onOpenPreAuthSettings={() => {
          setIsUnlocked(true);
          setWorkspaceMode("settings");
          setActiveCategory("providers");
        }}
        bridgeStatus={state.connection.bridgeStatus}
        port={state.connection.port}
        connectors={state.wallet.connectors}
        activeConnectorId={state.wallet.activeConnectorId}
        walletName={state.wallet.walletName}
        address={state.wallet.address}
        chainId={state.wallet.chainId}
        connectError={state.wallet.connectError}
        onConnectWallet={(id) => {
          void ctrl.connectWallet(id);
        }}
        onDisconnectWallet={() => {
          void ctrl.disconnectWallet();
        }}
        onRefreshWallets={() => ctrl.refreshWallets()}
        activeModelName={activeModelName}
        activeChainName={activeChainName}
        primaryRpcLatency={primaryRpcLatency}
      />

      {isUnlocked ? (
        <div className="sayit-workspace">
          <aside
            className={
              sidebarExpanded
                ? "sayit-sidebar"
                : "sayit-sidebar sayit-sidebar-collapsed"
            }
            aria-label="Workspace navigation"
          >
            <div className="sayit-sidebar-inner">
              <div className="sayit-sidebar-header">
                <div className="sayit-sidebar-brand">
                  <div className="sayit-brand-badge sayit-brand-badge-sm">
                    <EthDiamond className="sayit-eth-icon" color="#090A0F" />
                  </div>
                  <span className="sayit-nav-label sayit-brand-wordmark">
                    <span>SAY</span>
                    <span className="sayit-brand-accent">it.</span>
                  </span>
                </div>

                <button
                  type="button"
                  className="sayit-sidebar-toggle"
                  aria-expanded={sidebarExpanded}
                  aria-label={sidebarExpanded ? "Collapse sidebar" : "Expand sidebar"}
                  onClick={() => setSidebarExpanded((prev) => !prev)}
                >
                  {sidebarExpanded ? "→ ←" : "← →"}
                </button>
              </div>

              <div className="sayit-sidebar-scroll">
                <button
                  type="button"
                  className="sayit-nav-btn sayit-nav-new-chat"
                  title="Clear Chat"
                  onClick={() => {
                    ctrl.resetRun();
                    setWorkspaceMode("chat");
                  }}
                >
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                    <path
                      d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v6M14 11v6"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                  <span className="sayit-nav-label">Clear Chat</span>
                </button>

                <button
                  type="button"
                  className={
                    workspaceMode === "chat"
                      ? "sayit-nav-btn sayit-nav-btn-active"
                      : "sayit-nav-btn"
                  }
                  onClick={() => setWorkspaceMode("chat")}
                  title={truncatedSessionTitle}
                >
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                    <path
                      d="M4 6h16v10H7l-3 3V6z"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinejoin="round"
                    />
                  </svg>
                  <span className="sayit-nav-label">{truncatedSessionTitle}</span>
                </button>

                <button
                  type="button"
                  className={
                    leftRailOpen && sidebarExpanded
                      ? "sayit-nav-btn sayit-nav-btn-active"
                      : "sayit-nav-btn"
                  }
                  aria-expanded={leftRailOpen && sidebarExpanded}
                  onClick={() => {
                    if (!sidebarExpanded) {
                      setSidebarExpanded(true);
                      setLeftRailOpen(true);
                    } else {
                      setLeftRailOpen((prev) => !prev);
                    }
                  }}
                >
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                    <path
                      d="M12 3l7 4v5c0 4.5-3 8.4-7 9.5-4-1.1-7-5-7-9.5V7l7-4z"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinejoin="round"
                    />
                  </svg>
                  <span className="sayit-nav-label">What&apos;s left the system?</span>
                </button>

                {sidebarExpanded && leftRailOpen ? (
                  <div className="sayit-sidebar-egress-box">
                    <WhatLeftPanel
                      heading="What's left the system?"
                      phase={state.run.phase}
                      egress={state.run.egress}
                      runRecord={state.run.runRecord}
                    />
                    <ActivityLog logs={state.logs} />
                  </div>
                ) : null}
              </div>

              <div className="sayit-sidebar-footer">
                <button
                  type="button"
                  className={
                    workspaceMode === "settings"
                      ? "sayit-nav-btn sayit-settings-footer-btn sayit-nav-btn-active"
                      : "sayit-nav-btn sayit-settings-footer-btn"
                  }
                  onClick={() => openSettingsCategory("providers")}
                >
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                    <path d="M12 15.5A3.5 3.5 0 0 1 8.5 12 3.5 3.5 0 0 1 12 8.5a3.5 3.5 0 0 1 3.5 3.5 3.5 3.5 0 0 1-3.5 3.5m7.43-2.53c.04-.32.07-.64.07-.97 0-.33-.03-.66-.07-1l2.11-1.63c.19-.15.24-.42.12-.64l-2-3.46c-.12-.22-.39-.31-.61-.22l-2.49 1c-.52-.39-1.06-.73-1.69-.98l-.37-2.65A.506.506 0 0 0 14 2h-4c-.25 0-.46.18-.5.42l-.37 2.65c-.63.25-1.17.59-1.69.98l-2.49-1c-.22-.09-.49 0-.61.22l-2 3.46c-.13.22-.07.49.12.64L4.57 11c-.04.34-.07.67-.07 1 0 .33.03.65.07.97l-2.11 1.66c-.19.15-.25.42-.12.64l2 3.46c.12.22.39.3.61.22l2.49-1.01c.52.4 1.06.74 1.69.99l.37 2.65c.04.24.25.42.5.42h4c.25 0 .46-.18.5-.42l.37-2.65c.63-.26 1.17-.59 1.69-.99l2.49 1.01c.22.08.49 0 .61-.22l2-3.46c.12-.22.07-.49-.12-.64l-2.11-1.66Z" />
                  </svg>
                  <span className="sayit-nav-label">SETTINGS</span>
                </button>

                <div
                  className="sayit-wallet-footer-card"
                  title={state.connection.statusMessage}
                >
                  <span className="sayit-wallet-0x">0x</span>
                  <div className="sayit-nav-label sayit-wallet-footer-meta">
                    <strong>
                      {state.wallet.address
                        ? shortenAddress(state.wallet.address)
                        : "Wallet needed"}
                    </strong>
                    <span>
                      {formatChainName(state.wallet.chainId)} · Cap {ethToken?.perTxCap ?? 5} ETH
                    </span>
                  </div>
                </div>
                {state.wallet.address ? (
                  <button
                    type="button"
                    className="sayit-nav-btn sayit-disconnect-btn"
                    onClick={() => {
                      void ctrl.disconnectWallet();
                    }}
                  >
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                      <path
                        d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                    <span className="sayit-nav-label">Disconnect wallet</span>
                  </button>
                ) : null}
                <button
                  type="button"
                  className="sayit-nav-btn sayit-lock-btn"
                  onClick={() => {
                    setWorkspaceMode("chat");
                    setIsUnlocked(false);
                  }}
                >
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                    <rect
                      x="5"
                      y="11"
                      width="14"
                      height="10"
                      rx="2"
                      stroke="currentColor"
                      strokeWidth="2"
                    />
                    <path
                      d="M8 11V7a4 4 0 1 1 8 0v4"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                    />
                  </svg>
                  <span className="sayit-nav-label">Lock</span>
                </button>
              </div>
            </div>
          </aside>

          <div className="sayit-main">
            {(!setupVisibleInSettings || !walletVisibleInSettings) ? (
              <div className="sayit-hidden-mount" aria-hidden="true">
                {!setupVisibleInSettings ? setupElement : null}
                {!walletVisibleInSettings ? headerElement : null}
              </div>
            ) : null}

            <div className="sayit-graph-dock">
              <PlanView
                plannedNodes={state.run.plannedNodes}
                graphEvents={state.run.graphEvents}
                compactForSigning={Boolean(state.pending.request)}
              />
            </div>

            <div className="sayit-chat-body-split">
              <div className="sayit-chat-right-column">
                <main className="sayit-chat-stream">
                  {state.staleTxNotices.length > 0 ? (
                    <section
                      className="card notice-card stale-tx-notices"
                      role="status"
                      aria-live="polite"
                      aria-label="Late wallet transactions"
                    >
                      {state.staleTxNotices.map((hash) => (
                        <div key={hash} className="stale-tx-notice-item">
                          <div className="section-header">
                            <span className="badge badge-warn">Notice</span>
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              onClick={() =>
                                dispatch({ type: "DISMISS_STALE_TX_NOTICE", hash })
                              }
                            >
                              Dismiss
                            </button>
                          </div>
                          <p className="stale-tx-notice-text">
                            A transaction you approved in the wallet after this run had ended was still sent:{" "}
                            <code className="tx-hash">{hash}</code>. It is not part of any current run.
                          </p>
                          <div className="tx-hash-row">
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              onClick={() => handleCopyStaleHash(hash)}
                            >
                              {copiedStaleHash === hash ? "Copied" : "Copy hash"}
                            </button>
                          </div>
                        </div>
                      ))}
                    </section>
                  ) : null}

                  {state.notice ? (
                    <section className="card notice-card" role="alert" aria-live="polite">
                      <div className="section-header">
                        <h2>Notice</h2>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() => dispatch({ type: "DISMISS_NOTICE" })}
                        >
                          Dismiss
                        </button>
                      </div>
                      <p className="error-plain">
                        {explainRunError(
                          state.notice.module,
                          state.notice.code,
                          state.notice.message
                        )}
                      </p>
                      <p className="muted-text">
                        <code>
                          {state.notice.module}.{state.notice.code}
                        </code>
                        {state.notice.message ? `: ${state.notice.message}` : ""}
                      </p>
                    </section>
                  ) : null}

                  {state.run.warnings.length > 0 ? (
                    <section
                      className="card warning-notice-card"
                      role="status"
                      aria-live="polite"
                      aria-label="Run warnings"
                    >
                      <ul className="warning-notice-list">
                        {state.run.warnings.map((code) => (
                          <li key={code} className="warning-notice-item">
                            <span className="badge badge-warn">Warning</span>
                            <span className="warning-notice-text">
                              {formatRunWarning(code)}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </section>
                  ) : null}

                  {composerDisabledReason || nextStep.tone !== "ready" ? (
                    <div
                      className={
                        nextStep.tone === "warning"
                          ? "sayit-status-banner sayit-status-banner-warn"
                          : "sayit-status-banner sayit-status-banner-info"
                      }
                      role="status"
                      aria-live="polite"
                    >
                      <span>{composerDisabledReason ?? nextStep.text}</span>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => openSettingsCategory("wallet")}
                      >
                        Open wallet &amp; permissions
                      </button>
                    </div>
                  ) : null}

                  {state.run.phase === "idle" &&
                  !state.pending.request &&
                  !state.pending.question &&
                  !state.run.error ? (
                    <section className="sayit-welcome-hero">
                      <p className="sayit-welcome-tagline">
                        Consider me your crypto-savvy friend who actually picks up.
                      </p>
                    </section>
                  ) : null}

                  {state.run.requestText || state.run.phase !== "idle" ? (
                    <div className="sayit-user-msg-row">
                      <div className="sayit-user-bubble">
                        {state.run.requestText || "Current request"}
                      </div>
                      <div className="sayit-avatar-circle" aria-hidden="true">
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
                          <circle cx="12" cy="8" r="4" stroke="currentColor" strokeWidth="2" />
                          <path
                            d="M4 20c0-3.314 3.582-6 8-6s8 2.686 8 6"
                            stroke="currentColor"
                            strokeWidth="2"
                            strokeLinecap="round"
                          />
                        </svg>
                      </div>
                    </div>
                  ) : null}

                  <RunTimeline
                    runId={state.run.runId}
                    phase={state.run.phase}
                    lastActivePhase={state.run.lastActivePhase}
                    manifest={state.run.manifest}
                    plannerModel={state.run.plannerModel}
                    complexity={state.run.complexity}
                    waitingForAnswer={Boolean(
                      state.pending.question && state.pending.question.input === "text"
                    )}
                    requestText={state.run.requestText}
                    clarifications={state.run.clarifications}
                  />

                  {state.run.planGate ? (
                    <div className="sayit-plan-gate" role="group" aria-label="Plan approval">
                      <p>Nothing runs until you approve this plan.</p>
                      <div className="sayit-plan-gate-actions">
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          onClick={() => {
                            const gate = state.run.planGate;
                            if (!gate) return;
                            ctrl.answerQuestion(gate.id, PLAN_APPROVAL_RUN);
                          }}
                        >
                          Run this plan
                        </button>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() => {
                            const gate = state.run.planGate;
                            if (!gate) return;
                            ctrl.answerQuestion(gate.id, PLAN_APPROVAL_CANCEL);
                          }}
                        >
                          Don&apos;t run
                        </button>
                      </div>
                    </div>
                  ) : null}

                  {state.pending.question ? (
                    <QuestionCard
                      question={state.pending.question}
                      onAnswer={(id, value, text) =>
                        ctrl.answerQuestion(id, value, text)
                      }
                    />
                  ) : null}

                  {state.pending.request ? (
                    <div ref={signingCardRef}>
                      <ApprovalCard
                        key={state.pending.request.id}
                        request={state.pending.request}
                        onApprove={() => ctrl.decideRequest("approved")}
                        onDeny={() => ctrl.decideRequest("denied")}
                      />
                    </div>
                  ) : null}

                  <PreviewCards
                    cards={state.run.previewCards}
                    totals={state.run.previewTotals}
                    isDone={state.run.phase === "done" && state.run.preview}
                  />

                  <ResultPanel
                    phase={state.run.phase}
                    doneRows={state.run.doneRows}
                    error={state.run.error}
                    onOpenCapSettings={() => openSettingsCategory("tokens")}
                  />
                </main>

                <div className="sayit-composer-slot">
                  <ComposerPanel
                    text={state.composer.text}
                    pastes={state.composer.pastes}
                    docs={state.composer.docs}
                    reader={state.composer.reader}
                    preview={state.composer.preview}
                    askBeforeEvery={state.composer.askBeforeEvery}
                    cloudReaderAvailable={state.connection.cloudReaderAvailable}
                    rpcOptions={state.connection.rpcOptions}
                    selectedRpc={state.composer.rpc}
                    rpcVerify={state.composer.rpcVerify}
                    walletChainId={state.wallet.chainId}
                    modelOptions={state.connection.modelOptions}
                    selectedModel={state.composer.model}
                    selectedCloudModel={state.composer.cloudModel}
                    exchangeOptions={state.connection.exchangeOptions}
                    selectedExchange={state.composer.exchange}
                    error={state.composer.error}
                    disabledReason={composerDisabledReason}
                    runActive={state.run.active}
                    canStop={state.run.runId !== null}
                    stopRequested={state.run.stopRequested}
                    searchProviderLabel={activeSearchProvider.name}
                    webSearchEnabled={webSearchEnabled}
                    onCycleSearchProvider={cycleSearchProviderQuick}
                    onOpenSearchSettings={() => openSettingsCategory("search")}
                    evmSimEnabled={isEvmSimEnabled}
                    mevProtected={isMevProtected}
                    onTextChange={(text) =>
                      dispatch({ type: "SET_COMPOSER_TEXT", text })
                    }
                    onAcceptPaste={(text, start, end) =>
                      dispatch({ type: "ACCEPT_PASTE", text, start, end })
                    }
                    onRemovePaste={(id) =>
                      dispatch({ type: "REMOVE_PASTE", id })
                    }
                    onReaderChange={(reader) =>
                      dispatch({ type: "SET_COMPOSER_READER", reader })
                    }
                    onPreviewChange={(preview) =>
                      dispatch({ type: "SET_COMPOSER_PREVIEW", preview })
                    }
                    onAskBeforeEveryChange={(askBeforeEvery) =>
                      dispatch({
                        type: "SET_COMPOSER_ASK_BEFORE_EVERY",
                        askBeforeEvery,
                      })
                    }
                    onRpcChange={(rpc) =>
                      dispatch({ type: "SET_COMPOSER_RPC", rpc })
                    }
                    onRpcVerifyChange={(rpcVerify) =>
                      dispatch({ type: "SET_COMPOSER_RPC_VERIFY", rpcVerify })
                    }
                    onModelChange={(model) =>
                      dispatch({ type: "SET_COMPOSER_MODEL", model })
                    }
                    onCloudModelChange={(cloudModel) =>
                      dispatch({
                        type: "SET_COMPOSER_CLOUD_MODEL",
                        cloudModel,
                      })
                    }
                    onExchangeChange={(exchange) =>
                      dispatch({ type: "SET_COMPOSER_EXCHANGE", exchange })
                    }
                    onAddDoc={(doc) => dispatch({ type: "ADD_DOC", doc })}
                    onRemoveDoc={(id) => dispatch({ type: "REMOVE_DOC", id })}
                    onError={(error) =>
                      dispatch({ type: "SET_COMPOSER_ERROR", error })
                    }
                    onRun={(
                      wireText,
                      attachments,
                      reader,
                      preview,
                      rpc,
                      model,
                      cloudModel,
                      rpcVerify,
                      askBeforeEvery,
                      exchange
                    ) =>
                      ctrl.sendPrompt(
                        wireText,
                        attachments,
                        reader,
                        preview,
                        rpc,
                        model,
                        cloudModel,
                        rpcVerify,
                        askBeforeEvery,
                        exchange
                      )
                    }
                    onStop={() => ctrl.sendStop()}
                    onStartOver={() => ctrl.resetRun()}
                  />
                </div>
                <div className="sayit-chat-bottom-bar" aria-hidden="true" />
              </div>
            </div>
          </div>

          {workspaceMode === "settings" ? (
            <div
              className="sayit-settings-overlay-backdrop"
              role="dialog"
              aria-modal="true"
              aria-label="Settings"
              onMouseDown={() => setWorkspaceMode("chat")}
            >
              <div
                className="sayit-settings-overlay-modal"
                onMouseDown={(event) => event.stopPropagation()}
              >
                <nav
                  className="sayit-settings-overlay-nav"
                  aria-label="Settings categories"
                >
                  <div className="sayit-settings-overlay-nav-head">
                    <span>SETTINGS</span>
                  </div>
                  <div className="sayit-settings-overlay-nav-list">
                    {SETTINGS_CATEGORIES.map((cat) => (
                      <button
                        key={cat.id}
                        type="button"
                        className={
                          activeCategory === cat.id
                            ? "sayit-settings-overlay-nav-btn sayit-settings-overlay-nav-btn-active"
                            : "sayit-settings-overlay-nav-btn"
                        }
                        onClick={() => setActiveCategory(cat.id)}
                      >
                        {cat.label}
                      </button>
                    ))}
                  </div>
                  <div className="sayit-settings-overlay-nav-footer">
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={handleSavePolicy}
                    >
                      Save Policy
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => setShowJsonModal(true)}
                    >
                      View JSON Config
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={handleResetPolicy}
                    >
                      Reset
                    </button>
                  </div>
                </nav>

                <div className="sayit-settings-overlay-body">
                  <button
                    type="button"
                    className="sayit-modal-close-cross sayit-settings-overlay-close"
                    aria-label="Close settings"
                    onClick={() => setWorkspaceMode("chat")}
                  >
                    ✕
                  </button>
                  <div className="sayit-settings-scroll">
                    {pendingPolicySave ? (
                      <section
                        className={
                          pendingPolicySave.hasLoosening
                            ? "sayit-policy-confirm-box sayit-policy-confirm-warn"
                            : "sayit-policy-confirm-box"
                        }
                        role="alertdialog"
                        aria-label="Confirm policy update"
                      >
                        <div className="sayit-policy-confirm-head">
                          <strong>Confirm Policy Update</strong>
                          {pendingPolicySave.hasLoosening ? (
                            <span className="badge badge-warn">Loosens Limits</span>
                          ) : null}
                        </div>
                        {pendingPolicySave.hasLoosening ? (
                          <p className="sayit-policy-confirm-note">
                            Warning: this update increases one or more spending or auto-approve limits.
                          </p>
                        ) : null}
                        {pendingPolicySave.changes.length > 0 ? (
                          <ul className="sayit-policy-confirm-list">
                            {pendingPolicySave.changes.map((c) => (
                              <li
                                key={c.label}
                                className={c.loosened ? "sayit-policy-change-loosened" : ""}
                              >
                                {c.label}
                              </li>
                            ))}
                          </ul>
                        ) : (
                          <p className="sayit-policy-confirm-note">
                            No token cap or auto-approve limit changes detected.
                          </p>
                        )}
                        <div className="sayit-policy-confirm-actions">
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            onClick={confirmSavePolicy}
                          >
                            Confirm &amp; Save Policy
                          </button>
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            onClick={() => setPendingPolicySave(null)}
                          >
                            Cancel
                          </button>
                        </div>
                      </section>
                    ) : null}
                    <SettingsCenter
                      activeCategory={activeCategory}
                      onSelectCategory={setActiveCategory}
                      hideCategoryTabs
                      tokens={tokens}
                      onUpdateToken={handleUpdateToken}
                      onAddToken={handleAddToken}
                      aiExecutionMode={aiExecutionMode}
                      onAiExecutionModeChange={setAiExecutionMode}
                      hybridFallback={hybridFallback}
                      onHybridFallbackChange={setHybridFallback}
                      selectedCloudModel={selectedCloudModel}
                      onSelectedCloudModelChange={setSelectedCloudModel}
                      cloudApiKey={cloudApiKey}
                      onCloudApiKeyChange={setCloudApiKey}
                      selectedLocalModel={selectedLocalModel}
                      onSelectedLocalModelChange={setSelectedLocalModel}
                      localBackend={localBackend}
                      onLocalBackendChange={setLocalBackend}
                      localEndpoint={localEndpoint}
                      onLocalEndpointChange={setLocalEndpoint}
                      systemVramGb={systemVramGb}
                      onSystemVramGbChange={setSystemVramGb}
                      activeChainKey={activeChainKey}
                      onActiveChainKeyChange={setActiveChainKey}
                      rpcConfig={rpcConfig}
                      onSetChainPrimaryRpc={handleSetChainPrimaryRpc}
                      onSetChainFallbackRpc={handleSetChainFallbackRpc}
                      onAddCustomRpc={handleAddCustomRpc}
                      onPingAllRpc={handlePingAllRpc}
                      webSearchEnabled={webSearchEnabled}
                      onWebSearchEnabledChange={setWebSearchEnabled}
                      selectedSearchProvider={selectedSearchProvider}
                      onSelectedSearchProviderChange={setSelectedSearchProvider}
                      featureFlags={featureFlags}
                      onToggleFeatureFlag={handleToggleFeatureFlag}
                      showJsonModal={showJsonModal}
                      onShowJsonModalChange={setShowJsonModal}
                      saveBanner={saveBanner}
                      onSavePolicy={handleSavePolicy}
                      onResetPolicy={handleResetPolicy}
                      securityScore={securityScore}
                      setupSlot={setupVisibleInSettings ? setupElement : null}
                      walletSlot={walletVisibleInSettings ? headerElement : null}
                      providersSlot={
                        <ComposerPanel
                          mode="settings"
                          text={state.composer.text}
                          pastes={state.composer.pastes}
                          docs={state.composer.docs}
                          reader={state.composer.reader}
                          preview={state.composer.preview}
                          askBeforeEvery={state.composer.askBeforeEvery}
                          cloudReaderAvailable={state.connection.cloudReaderAvailable}
                          rpcOptions={state.connection.rpcOptions}
                          selectedRpc={state.composer.rpc}
                          rpcVerify={state.composer.rpcVerify}
                          walletChainId={state.wallet.chainId}
                          modelOptions={state.connection.modelOptions}
                          selectedModel={state.composer.model}
                          selectedCloudModel={state.composer.cloudModel}
                          exchangeOptions={state.connection.exchangeOptions}
                          selectedExchange={state.composer.exchange}
                          error={state.composer.error}
                          disabledReason={composerDisabledReason}
                          runActive={state.run.active}
                          canStop={state.run.runId !== null}
                          stopRequested={state.run.stopRequested}
                          searchProviderLabel={activeSearchProvider.name}
                          webSearchEnabled={webSearchEnabled}
                          onCycleSearchProvider={cycleSearchProviderQuick}
                          onOpenSearchSettings={() => openSettingsCategory("search")}
                          evmSimEnabled={isEvmSimEnabled}
                          mevProtected={isMevProtected}
                          onTextChange={(text) =>
                            dispatch({ type: "SET_COMPOSER_TEXT", text })
                          }
                          onAcceptPaste={(text, start, end) =>
                            dispatch({ type: "ACCEPT_PASTE", text, start, end })
                          }
                          onRemovePaste={(id) =>
                            dispatch({ type: "REMOVE_PASTE", id })
                          }
                          onReaderChange={(reader) =>
                            dispatch({ type: "SET_COMPOSER_READER", reader })
                          }
                          onPreviewChange={(preview) =>
                            dispatch({ type: "SET_COMPOSER_PREVIEW", preview })
                          }
                          onAskBeforeEveryChange={(askBeforeEvery) =>
                            dispatch({
                              type: "SET_COMPOSER_ASK_BEFORE_EVERY",
                              askBeforeEvery,
                            })
                          }
                          onRpcChange={(rpc) =>
                            dispatch({ type: "SET_COMPOSER_RPC", rpc })
                          }
                          onRpcVerifyChange={(rpcVerify) =>
                            dispatch({ type: "SET_COMPOSER_RPC_VERIFY", rpcVerify })
                          }
                          onModelChange={(model) =>
                            dispatch({ type: "SET_COMPOSER_MODEL", model })
                          }
                          onCloudModelChange={(cloudModel) =>
                            dispatch({
                              type: "SET_COMPOSER_CLOUD_MODEL",
                              cloudModel,
                            })
                          }
                          onExchangeChange={(exchange) =>
                            dispatch({ type: "SET_COMPOSER_EXCHANGE", exchange })
                          }
                          onAddDoc={(doc) => dispatch({ type: "ADD_DOC", doc })}
                          onRemoveDoc={(id) => dispatch({ type: "REMOVE_DOC", id })}
                          onError={(error) =>
                            dispatch({ type: "SET_COMPOSER_ERROR", error })
                          }
                          onRun={(
                            wireText,
                            attachments,
                            reader,
                            preview,
                            rpc,
                            model,
                            cloudModel,
                            rpcVerify,
                            askBeforeEvery,
                            exchange
                          ) =>
                            ctrl.sendPrompt(
                              wireText,
                              attachments,
                              reader,
                              preview,
                              rpc,
                              model,
                              cloudModel,
                              rpcVerify,
                              askBeforeEvery,
                              exchange
                            )
                          }
                          onStop={() => ctrl.sendStop()}
                        />
                      }
                      onBackToChat={() => setWorkspaceMode("chat")}
                    />
                  </div>
                </div>
              </div>
            </div>
          ) : null}
        </div>
      ) : null}
    </>
  );
}
