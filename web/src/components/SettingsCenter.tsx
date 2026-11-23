import { useState, type FormEvent, type ReactNode } from "react";

export type SettingsCategory =
  | "providers"
  | "tokens"
  | "ai"
  | "rpc"
  | "search"
  | "features"
  | "wallet";

export interface TokenCapPolicy {
  symbol: string;
  name: string;
  perTxCap: number;
  dailyCap: number;
  dailySpent: number;
  maxTxSlider: number;
  maxDailySlider: number;
  step: number;
  autoSignThreshold: number;
  frozen: boolean;
  whitelistOnly: boolean;
}

export interface AiModelOption {
  id: string;
  name: string;
  provider: string;
  contextWindow: string;
  vramGb?: number;
  speedLabel: string;
  tag: string;
}

export type ChainKey = "ethereum" | "arbitrum" | "base" | "optimism";

export interface RpcNodeItem {
  id: string;
  label: string;
  endpoint: string;
  latencyMs: number;
  privacyNote: string;
}

export interface ChainRpcState {
  chainKey: ChainKey;
  chainName: string;
  chainId: number;
  primaryId: string;
  fallbackId: string;
  nodes: RpcNodeItem[];
}

export type RpcConfigMap = Record<ChainKey, ChainRpcState>;

export interface SearchProviderOption {
  id: string;
  name: string;
  badge: string;
  privacyNote: string;
  latencyMs: number;
}

export interface FeatureFlagItem {
  id: string;
  label: string;
  description: string;
  enabled: boolean;
  badge: string;
}

export const SETTINGS_CATEGORIES: Array<{
  id: SettingsCategory;
  label: string;
  shortLabel: string;
}> = [
  { id: "providers", label: "Providers & Toolchain", shortLabel: "Providers" },
  { id: "tokens", label: "Per-Token Caps", shortLabel: "Token Caps" },
  { id: "ai", label: "AI Model Engine", shortLabel: "AI Model" },
  { id: "rpc", label: "RPC Providers", shortLabel: "RPC Nodes" },
  { id: "search", label: "Web Search Tool", shortLabel: "Web Search" },
  { id: "features", label: "Feature Flags", shortLabel: "Flags" },
  { id: "wallet", label: "Wallet & Bridge", shortLabel: "Wallet" },
];

export const INITIAL_TOKENS: TokenCapPolicy[] = [
  {
    symbol: "ETH",
    name: "Ether",
    perTxCap: 5,
    dailyCap: 15,
    dailySpent: 2.4,
    maxTxSlider: 50,
    maxDailySlider: 100,
    step: 0.5,
    autoSignThreshold: 0.25,
    frozen: false,
    whitelistOnly: true,
  },
  {
    symbol: "USDC",
    name: "USD Coin",
    perTxCap: 5000,
    dailyCap: 15000,
    dailySpent: 1200,
    maxTxSlider: 50000,
    maxDailySlider: 100000,
    step: 250,
    autoSignThreshold: 250,
    frozen: false,
    whitelistOnly: true,
  },
  {
    symbol: "WBTC",
    name: "Wrapped Bitcoin",
    perTxCap: 0.25,
    dailyCap: 0.75,
    dailySpent: 0.05,
    maxTxSlider: 2,
    maxDailySlider: 5,
    step: 0.05,
    autoSignThreshold: 0.01,
    frozen: false,
    whitelistOnly: true,
  },
  {
    symbol: "ARB",
    name: "Arbitrum",
    perTxCap: 2500,
    dailyCap: 7500,
    dailySpent: 0,
    maxTxSlider: 20000,
    maxDailySlider: 50000,
    step: 100,
    autoSignThreshold: 100,
    frozen: false,
    whitelistOnly: false,
  },
];

export const LOCAL_MODELS: AiModelOption[] = [
  {
    id: "qwen-2.5-14b",
    name: "Qwen 2.5 14B Instruct",
    provider: "Local GGUF",
    contextWindow: "32K ctx",
    vramGb: 10,
    speedLabel: "42 tok/s",
    tag: "Recommended",
  },
  {
    id: "llama-3.1-8b",
    name: "Llama 3.1 8B",
    provider: "Local GGUF",
    contextWindow: "128K ctx",
    vramGb: 6,
    speedLabel: "68 tok/s",
    tag: "Fast",
  },
  {
    id: "mistral-nemo-12b",
    name: "Mistral Nemo 12B",
    provider: "Local GGUF",
    contextWindow: "128K ctx",
    vramGb: 9,
    speedLabel: "46 tok/s",
    tag: "Balanced",
  },
  {
    id: "deepseek-r1-8b",
    name: "DeepSeek R1 Distill 8B",
    provider: "Local GGUF",
    contextWindow: "64K ctx",
    vramGb: 6,
    speedLabel: "61 tok/s",
    tag: "Reasoning",
  },
];

export const CLOUD_MODELS: AiModelOption[] = [
  {
    id: "claude-3.5-sonnet",
    name: "Claude 3.5 Sonnet",
    provider: "Anthropic / Proxy",
    contextWindow: "200K ctx",
    speedLabel: "Cloud API",
    tag: "High Accuracy",
  },
  {
    id: "gpt-4o",
    name: "GPT-4o",
    provider: "OpenAI / Proxy",
    contextWindow: "128K ctx",
    speedLabel: "Cloud API",
    tag: "Low Latency",
  },
  {
    id: "gemini-2.5-pro",
    name: "Gemini 2.5 Pro",
    provider: "Google / Proxy",
    contextWindow: "1M ctx",
    speedLabel: "Cloud API",
    tag: "Long Context",
  },
  {
    id: "zk-api-blind",
    name: "zk-API Blind Ticket",
    provider: "Anonymous Ticket Relay",
    contextWindow: "128K ctx",
    speedLabel: "Unlinkable",
    tag: "Zero-Identity",
  },
];

export const INITIAL_RPC_STATE: RpcConfigMap = {
  ethereum: {
    chainKey: "ethereum",
    chainName: "Ethereum",
    chainId: 1,
    primaryId: "eth-flashbots",
    fallbackId: "eth-anvil",
    nodes: [
      {
        id: "eth-flashbots",
        label: "Flashbots Protect",
        endpoint: "rpc.flashbots.net",
        latencyMs: 28,
        privacyNote: "MEV-protected mempool",
      },
      {
        id: "eth-alchemy",
        label: "Alchemy Mainnet",
        endpoint: "eth-mainnet.g.alchemy.com/v2/key",
        latencyMs: 34,
        privacyNote: "Standard HTTPS RPC",
      },
      {
        id: "eth-ankr",
        label: "Ankr Public",
        endpoint: "rpc.ankr.com/eth",
        latencyMs: 49,
        privacyNote: "Public load-balanced",
      },
      {
        id: "eth-anvil",
        label: "Local Anvil / Helios",
        endpoint: "127.0.0.1:8545",
        latencyMs: 4,
        privacyNote: "Local light-client verified",
      },
    ],
  },
  arbitrum: {
    chainKey: "arbitrum",
    chainName: "Arbitrum",
    chainId: 42161,
    primaryId: "arb-sequencer",
    fallbackId: "arb-ankr",
    nodes: [
      {
        id: "arb-sequencer",
        label: "Arbitrum One Sequencer",
        endpoint: "arb1.arbitrum.io/rpc",
        latencyMs: 22,
        privacyNote: "Direct L2 sequencer",
      },
      {
        id: "arb-ankr",
        label: "Ankr Arbitrum",
        endpoint: "rpc.ankr.com/arbitrum",
        latencyMs: 39,
        privacyNote: "Public fallback",
      },
    ],
  },
  base: {
    chainKey: "base",
    chainName: "Base",
    chainId: 8453,
    primaryId: "base-mainnet",
    fallbackId: "base-ankr",
    nodes: [
      {
        id: "base-mainnet",
        label: "Base Mainnet",
        endpoint: "mainnet.base.org",
        latencyMs: 26,
        privacyNote: "Official sequencer",
      },
      {
        id: "base-ankr",
        label: "Ankr Base",
        endpoint: "rpc.ankr.com/base",
        latencyMs: 44,
        privacyNote: "Public fallback",
      },
    ],
  },
  optimism: {
    chainKey: "optimism",
    chainName: "OP Mainnet",
    chainId: 10,
    primaryId: "op-mainnet",
    fallbackId: "op-ankr",
    nodes: [
      {
        id: "op-mainnet",
        label: "OP Mainnet",
        endpoint: "mainnet.optimism.io",
        latencyMs: 25,
        privacyNote: "Official sequencer",
      },
      {
        id: "op-ankr",
        label: "Ankr Optimism",
        endpoint: "rpc.ankr.com/optimism",
        latencyMs: 41,
        privacyNote: "Public fallback",
      },
    ],
  },
};

export const SEARCH_PROVIDERS: SearchProviderOption[] = [
  {
    id: "duckduckgo",
    name: "DuckDuckGo",
    badge: "No Tracking",
    privacyNote: "Privacy-first HTML index with zero query profile.",
    latencyMs: 140,
  },
  {
    id: "searxng",
    name: "SearXNG",
    badge: "Self-Hosted",
    privacyNote: "Local meta-search engine under your control.",
    latencyMs: 95,
  },
  {
    id: "tavily",
    name: "Tavily AI Search",
    badge: "Agent RAG",
    privacyNote: "Structured extraction tailored for tool agents.",
    latencyMs: 185,
  },
  {
    id: "exa",
    name: "Exa",
    badge: "Neural",
    privacyNote: "Semantic web retrieval for protocol docs & ABIs.",
    latencyMs: 210,
  },
  {
    id: "brave",
    name: "Brave",
    badge: "Independent",
    privacyNote: "Independent search index with low metadata retention.",
    latencyMs: 160,
  },
];

export const INITIAL_FEATURE_FLAGS: FeatureFlagItem[] = [
  {
    id: "evm_simulation",
    label: "Pre-Sign EVM Simulation",
    description: "Dry-run every call against state before wallet prompt.",
    enabled: true,
    badge: "Safety",
  },
  {
    id: "mev_protection",
    label: "MEV Shield & Private Mempool",
    description: "Route swaps and sends away from public front-running pools.",
    enabled: true,
    badge: "Execution",
  },
  {
    id: "auto_read_nodes",
    label: "Auto-Execute Read Nodes",
    description: "Run balance, ENS, and quote reads without extra prompts.",
    enabled: true,
    badge: "UX",
  },
  {
    id: "voice_checksum",
    label: "Voice Checksum Readout",
    description: "Enable speaker readout button on clarification cards.",
    enabled: true,
    badge: "Accessibility",
  },
  {
    id: "pii_redaction",
    label: "Placeholder PII Redaction",
    description: "Replace addresses and names before any cloud planner call.",
    enabled: true,
    badge: "Privacy",
  },
  {
    id: "strict_whitelist",
    label: "Strict Address Whitelist",
    description: "Require explicit confirmation for addresses outside registry.",
    enabled: false,
    badge: "Policy",
  },
];

export interface SettingsCenterProps {
  activeCategory: SettingsCategory;
  onSelectCategory: (cat: SettingsCategory) => void;
  tokens: TokenCapPolicy[];
  onUpdateToken: (symbol: string, patch: Partial<TokenCapPolicy>) => void;
  onAddToken: (token: TokenCapPolicy) => void;
  aiExecutionMode: "local" | "cloud";
  onAiExecutionModeChange: (mode: "local" | "cloud") => void;
  hybridFallback: boolean;
  onHybridFallbackChange: (value: boolean) => void;
  selectedCloudModel: string;
  onSelectedCloudModelChange: (id: string) => void;
  cloudApiKey: string;
  onCloudApiKeyChange: (key: string) => void;
  selectedLocalModel: string;
  onSelectedLocalModelChange: (id: string) => void;
  localBackend: "Ollama" | "vLLM" | "llama.cpp";
  onLocalBackendChange: (backend: "Ollama" | "vLLM" | "llama.cpp") => void;
  localEndpoint: string;
  onLocalEndpointChange: (endpoint: string) => void;
  systemVramGb: number;
  onSystemVramGbChange: (vram: number) => void;
  activeChainKey: ChainKey;
  onActiveChainKeyChange: (chain: ChainKey) => void;
  rpcConfig: RpcConfigMap;
  onSetChainPrimaryRpc: (chain: ChainKey, nodeId: string) => void;
  onSetChainFallbackRpc: (chain: ChainKey, nodeId: string) => void;
  onAddCustomRpc: (chain: ChainKey, label: string, endpoint: string) => void;
  onPingAllRpc: () => void;
  webSearchEnabled: boolean;
  onWebSearchEnabledChange: (enabled: boolean) => void;
  selectedSearchProvider: string;
  onSelectedSearchProviderChange: (id: string) => void;
  featureFlags: FeatureFlagItem[];
  onToggleFeatureFlag: (id: string) => void;
  showJsonModal: boolean;
  onShowJsonModalChange: (open: boolean) => void;
  saveBanner: string | null;
  onSavePolicy: () => void;
  onResetPolicy: () => void;
  securityScore: number;
  setupSlot: ReactNode;
  walletSlot: ReactNode;
  providersSlot?: ReactNode;
  hideCategoryTabs?: boolean;
  onBackToChat?: () => void;
}

export function SettingsCenter({
  activeCategory,
  onSelectCategory,
  tokens,
  onUpdateToken,
  onAddToken,
  aiExecutionMode,
  onAiExecutionModeChange,
  hybridFallback,
  onHybridFallbackChange,
  selectedCloudModel,
  onSelectedCloudModelChange,
  cloudApiKey,
  onCloudApiKeyChange,
  selectedLocalModel,
  onSelectedLocalModelChange,
  localBackend,
  onLocalBackendChange,
  localEndpoint,
  onLocalEndpointChange,
  systemVramGb,
  onSystemVramGbChange,
  activeChainKey,
  onActiveChainKeyChange,
  rpcConfig,
  onSetChainPrimaryRpc,
  onSetChainFallbackRpc,
  onAddCustomRpc,
  onPingAllRpc,
  webSearchEnabled,
  onWebSearchEnabledChange,
  selectedSearchProvider,
  onSelectedSearchProviderChange,
  featureFlags,
  onToggleFeatureFlag,
  showJsonModal,
  onShowJsonModalChange,
  saveBanner,
  onSavePolicy,
  onResetPolicy,
  securityScore,
  setupSlot,
  walletSlot,
  providersSlot,
  hideCategoryTabs = false,
  onBackToChat,
}: SettingsCenterProps) {
  const [showAddToken, setShowAddToken] = useState(false);
  const [newSymbol, setNewSymbol] = useState("");
  const [newName, setNewName] = useState("");
  const [newPerTx, setNewPerTx] = useState("100");
  const [newDaily, setNewDaily] = useState("500");

  const [llamaTemperature, setLlamaTemperature] = useState("0.0");
  const [llamaTopP, setLlamaTopP] = useState("0.95");
  const [llamaMaxTokens, setLlamaMaxTokens] = useState("2048");
  const [llamaContextSize, setLlamaContextSize] = useState("8192");
  const [llamaRepeatPenalty, setLlamaRepeatPenalty] = useState("1.1");

  const [customRpcLabel, setCustomRpcLabel] = useState("");
  const [customRpcUrl, setCustomRpcUrl] = useState("");
  const [jsonCopied, setJsonCopied] = useState(false);

  const showModule = (cat: SettingsCategory) => activeCategory === cat;

  const activeChain = rpcConfig[activeChainKey];

  const handleAddTokenSubmit = (event: FormEvent) => {
    event.preventDefault();
    const sym = newSymbol.trim().toUpperCase().slice(0, 10);
    if (!sym) return;
    const existing = tokens.some((t) => t.symbol === sym);
    if (existing) return;
    const perTx = Math.max(1, Number(newPerTx) || 100);
    const daily = Math.max(perTx, Number(newDaily) || 500);
    onAddToken({
      symbol: sym,
      name: newName.trim() || sym,
      perTxCap: perTx,
      dailyCap: daily,
      dailySpent: 0,
      maxTxSlider: Math.max(perTx * 4, 1000),
      maxDailySlider: Math.max(daily * 4, 5000),
      step: perTx >= 100 ? 10 : 1,
      autoSignThreshold: Number((perTx * 0.05).toFixed(2)),
      frozen: false,
      whitelistOnly: true,
    });
    setNewSymbol("");
    setNewName("");
    setNewPerTx("100");
    setNewDaily("500");
    setShowAddToken(false);
  };

  const handleAddCustomRpcSubmit = (event: FormEvent) => {
    event.preventDefault();
    const cleanEndpoint = customRpcUrl.trim();
    if (!cleanEndpoint) return;
    onAddCustomRpc(
      activeChainKey,
      customRpcLabel.trim() || "Custom RPC Node",
      cleanEndpoint
    );
    setCustomRpcLabel("");
    setCustomRpcUrl("");
  };

  const policyJson = JSON.stringify(
    {
      securityScore,
      tokenCaps: tokens.map((t) => ({
        symbol: t.symbol,
        perTxCap: t.perTxCap,
        dailyCap: t.dailyCap,
        autoSignThreshold: t.autoSignThreshold,
        frozen: t.frozen,
        whitelistOnly: t.whitelistOnly,
      })),
      aiEngine: {
        mode: aiExecutionMode,
        hybridFallback,
        localBackend,
        localModel: selectedLocalModel,
        localEndpoint,
        systemVramGb,
        cloudModel: selectedCloudModel,
        cloudKeySet: cloudApiKey.trim().length > 0,
      },
      rpc: {
        activeChain: activeChainKey,
        primaryNodeId: activeChain.primaryId,
        fallbackNodeId: activeChain.fallbackId,
      },
      search: {
        enabled: webSearchEnabled,
        provider: selectedSearchProvider,
      },
      featureFlags: Object.fromEntries(featureFlags.map((f) => [f.id, f.enabled])),
    },
    null,
    2
  );

  const handleCopyJson = () => {
    if (!navigator.clipboard) return;
    void navigator.clipboard.writeText(policyJson).then(() => {
      setJsonCopied(true);
      window.setTimeout(() => setJsonCopied(false), 1800);
    });
  };

  const activeCategoryObj =
    SETTINGS_CATEGORIES.find((c) => c.id === activeCategory) ?? SETTINGS_CATEGORIES[0];

  return (
    <div className="sayit-settings-center">
      <h1 className="sayit-settings-title">{activeCategoryObj.label}</h1>

      {saveBanner ? (
        <div className="sayit-save-banner" role="status" aria-live="polite">
          {saveBanner}
        </div>
      ) : null}

      {!hideCategoryTabs ? (
        <div className="sayit-cat-tabs" role="tablist" aria-label="Settings modules">
          {SETTINGS_CATEGORIES.map((cat) => (
            <button
              key={cat.id}
              type="button"
              role="tab"
              aria-selected={activeCategory === cat.id}
              className={
                activeCategory === cat.id
                  ? "sayit-cat-tab sayit-cat-tab-active"
                  : "sayit-cat-tab"
              }
              onClick={() => onSelectCategory(cat.id)}
            >
              {cat.label}
            </button>
          ))}
        </div>
      ) : null}

      <div className="sayit-modules-stack">
        {showModule("providers") && providersSlot ? (
          <section className="sayit-module-card" aria-label="Providers and Toolchain">
            <div className="sayit-embedded-slot">{providersSlot}</div>
          </section>
        ) : null}
        {showModule("wallet") ? (
          <section className="sayit-module-card" aria-label="Wallet and Bridge">
            <div className="sayit-embedded-slot">{walletSlot}</div>
          </section>
        ) : null}

        {showModule("tokens") ? (
          <section className="sayit-module-card" aria-label="Per-Token Caps">
            <div className="sayit-module-head">
              <span />
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setShowAddToken((prev) => !prev)}
              >
                {showAddToken ? "Cancel" : "+ Add Token Cap"}
              </button>
            </div>

            {showAddToken ? (
              <form className="sayit-inline-form" onSubmit={handleAddTokenSubmit}>
                <input
                  type="text"
                  placeholder="Symbol (e.g. LINK)"
                  value={newSymbol}
                  onChange={(e) => setNewSymbol(e.target.value)}
                  maxLength={10}
                  required
                />
                <input
                  type="text"
                  placeholder="Token name"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                />
                <input
                  type="number"
                  min={0.01}
                  step="any"
                  placeholder="Per-request cap"
                  value={newPerTx}
                  onChange={(e) => setNewPerTx(e.target.value)}
                />
                <input
                  type="number"
                  min={0.01}
                  step="any"
                  placeholder="Per-recipient cap"
                  value={newDaily}
                  onChange={(e) => setNewDaily(e.target.value)}
                />
                <button type="submit" className="btn btn-primary btn-sm">
                  Add Token
                </button>
              </form>
            ) : null}

            <div className="sayit-token-grid">
              {tokens.map((tok) => {
                return (
                  <div
                    key={tok.symbol}
                    className={
                      tok.frozen
                        ? "sayit-token-card sayit-token-card-frozen"
                        : "sayit-token-card"
                    }
                  >
                    <div className="sayit-token-top">
                      <div>
                        <span className="sayit-token-symbol">{tok.symbol}</span>
                        <span className="sayit-token-name">{tok.name}</span>
                      </div>
                      <button
                        type="button"
                        className={
                          tok.frozen
                            ? "sayit-freeze-btn sayit-freeze-btn-active"
                            : "sayit-freeze-btn"
                        }
                        onClick={() =>
                          onUpdateToken(tok.symbol, { frozen: !tok.frozen })
                        }
                      >
                        {tok.frozen ? "Unfreeze" : "Freeze"}
                      </button>
                    </div>

                    <div className="sayit-slider-row">
                      <div className="sayit-slider-labels">
                        <span>Per-Request Cap</span>
                        <strong>
                          {tok.perTxCap} {tok.symbol}
                        </strong>
                      </div>
                      <input
                        type="range"
                        className="sayit-range"
                        min={tok.step}
                        max={tok.maxTxSlider}
                        step={tok.step}
                        value={tok.perTxCap}
                        onChange={(e) => {
                          const nextVal = Number(e.target.value);
                          onUpdateToken(tok.symbol, {
                            perTxCap: nextVal,
                          });
                        }}
                      />
                    </div>

                    <div className="sayit-slider-row">
                      <div className="sayit-slider-labels">
                        <span>Per-Recipient Cap</span>
                        <strong>
                          {tok.dailyCap} {tok.symbol}
                        </strong>
                      </div>
                      <input
                        type="range"
                        className="sayit-range"
                        min={tok.step}
                        max={tok.maxDailySlider}
                        step={tok.step}
                        value={tok.dailyCap}
                        onChange={(e) =>
                          onUpdateToken(tok.symbol, {
                            dailyCap: Number(e.target.value),
                          })
                        }
                      />
                    </div>

                    <div className="sayit-token-footer">
                      <label className="sayit-compact-field">
                        <span>Auto-approve ≤</span>
                        <input
                          type="number"
                          min={0}
                          step={tok.step}
                          value={tok.autoSignThreshold}
                          onChange={(e) =>
                            onUpdateToken(tok.symbol, {
                              autoSignThreshold: Math.max(0, Number(e.target.value) || 0),
                            })
                          }
                        />
                      </label>
                      <button
                        type="button"
                        className={
                          tok.whitelistOnly
                            ? "sayit-toggle-pill sayit-toggle-pill-on"
                            : "sayit-toggle-pill"
                        }
                        onClick={() =>
                          onUpdateToken(tok.symbol, {
                            whitelistOnly: !tok.whitelistOnly,
                          })
                        }
                      >
                        {tok.whitelistOnly ? "Whitelist Only" : "Any Recipient"}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        ) : null}

        {showModule("ai") ? (
          <section className="sayit-module-card" aria-label="AI Model Engine">

            <div className="sayit-subpanel">
              <h3>llama.cpp Server Endpoint &amp; Inference Parameters</h3>
              <div className="sayit-endpoint-row">
                <input
                  type="text"
                  value={localEndpoint}
                  onChange={(e) => onLocalEndpointChange(e.target.value)}
                  placeholder="http://127.0.0.1:8080/v1"
                  aria-label="llama.cpp server endpoint URL"
                />
              </div>

              <div className="sayit-inference-grid">
                <label className="sayit-inference-field">
                  <span>Temperature</span>
                  <input
                    type="number"
                    min="0"
                    max="2"
                    step="0.05"
                    value={llamaTemperature}
                    onChange={(e) => setLlamaTemperature(e.target.value)}
                  />
                </label>
                <label className="sayit-inference-field">
                  <span>Top-P</span>
                  <input
                    type="number"
                    min="0"
                    max="1"
                    step="0.05"
                    value={llamaTopP}
                    onChange={(e) => setLlamaTopP(e.target.value)}
                  />
                </label>
                <label className="sayit-inference-field">
                  <span>Max Tokens</span>
                  <input
                    type="number"
                    min="64"
                    max="32768"
                    step="64"
                    value={llamaMaxTokens}
                    onChange={(e) => setLlamaMaxTokens(e.target.value)}
                  />
                </label>
                <label className="sayit-inference-field">
                  <span>Context Size</span>
                  <input
                    type="number"
                    min="512"
                    max="131072"
                    step="512"
                    value={llamaContextSize}
                    onChange={(e) => setLlamaContextSize(e.target.value)}
                  />
                </label>
                <label className="sayit-inference-field">
                  <span>Repeat Penalty</span>
                  <input
                    type="number"
                    min="1"
                    max="2"
                    step="0.05"
                    value={llamaRepeatPenalty}
                    onChange={(e) => setLlamaRepeatPenalty(e.target.value)}
                  />
                </label>
              </div>
            </div>

            <div className="sayit-embedded-slot">{setupSlot}</div>
          </section>
        ) : null}

        {showModule("rpc") ? (
          <section className="sayit-module-card" aria-label="RPC Providers">
            <div className="sayit-cat-tabs" role="tablist" aria-label="RPC chain selector">
              {(["ethereum", "arbitrum", "base", "optimism"] as ChainKey[]).map((key) => (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={activeChainKey === key}
                  className={
                    activeChainKey === key
                      ? "sayit-cat-tab sayit-cat-tab-active"
                      : "sayit-cat-tab"
                  }
                  onClick={() => onActiveChainKeyChange(key)}
                >
                  {rpcConfig[key].chainName}
                </button>
              ))}
            </div>

            <div className="sayit-rpc-list">
              {activeChain.nodes.map((node) => {
                const isPrimary = activeChain.primaryId === node.id;
                const isFallback = activeChain.fallbackId === node.id;
                return (
                  <div
                    key={node.id}
                    className={
                      isPrimary
                        ? "sayit-rpc-row sayit-rpc-row-primary"
                        : "sayit-rpc-row"
                    }
                  >
                    <div className="sayit-rpc-info">
                      <div className="sayit-rpc-title">
                        <strong>{node.label}</strong>
                        <span className="sayit-latency-pill">{node.latencyMs}ms</span>
                        {isPrimary ? <span className="badge badge-ok">Primary</span> : null}
                        {isFallback ? <span className="badge badge-info">Fallback</span> : null}
                      </div>
                      <code className="sayit-rpc-endpoint">{node.endpoint}</code>
                      <span className="sayit-module-desc">{node.privacyNote}</span>
                    </div>
                    <div className="sayit-rpc-actions">
                      <button
                        type="button"
                        className={isPrimary ? "btn btn-primary btn-sm" : "btn btn-secondary btn-sm"}
                        onClick={() => onSetChainPrimaryRpc(activeChainKey, node.id)}
                      >
                        Primary
                      </button>
                      <button
                        type="button"
                        className={isFallback ? "btn btn-primary btn-sm" : "btn btn-ghost btn-sm"}
                        onClick={() => onSetChainFallbackRpc(activeChainKey, node.id)}
                      >
                        Fallback
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            <form className="sayit-inline-form" onSubmit={handleAddCustomRpcSubmit}>
              <input
                type="text"
                placeholder="Custom node label"
                value={customRpcLabel}
                onChange={(e) => setCustomRpcLabel(e.target.value)}
              />
              <input
                type="text"
                placeholder="Endpoint host or local address (e.g. 127.0.0.1:8545)"
                value={customRpcUrl}
                onChange={(e) => setCustomRpcUrl(e.target.value)}
                required
              />
              <button type="submit" className="btn btn-secondary btn-sm">
                Add Custom RPC
              </button>
            </form>
          </section>
        ) : null}

        {showModule("search") ? (
          <section className="sayit-module-card" aria-label="Web Search Tool">
            <div className="sayit-model-grid">
              <button
                type="button"
                className={
                  webSearchEnabled
                    ? "sayit-toggle-pill sayit-toggle-pill-on"
                    : "sayit-toggle-pill"
                }
                style={{ justifySelf: "start", alignSelf: "start" }}
                onClick={() => onWebSearchEnabledChange(!webSearchEnabled)}
              >
                {webSearchEnabled ? "SEARCH: ENABLED" : "SEARCH: OFF"}
              </button>
              {SEARCH_PROVIDERS.map((sp) => (
                <button
                  key={sp.id}
                  type="button"
                  disabled={!webSearchEnabled}
                  className={
                    selectedSearchProvider === sp.id
                      ? "sayit-model-card sayit-model-card-active"
                      : "sayit-model-card"
                  }
                  onClick={() => onSelectedSearchProviderChange(sp.id)}
                >
                  <div className="sayit-model-card-top">
                    <strong>{sp.name}</strong>
                    <span className="badge badge-neutral">{sp.badge}</span>
                  </div>
                  <p className="sayit-model-card-desc">{sp.privacyNote}</p>
                  <div className="sayit-model-card-meta">
                    <span>~{sp.latencyMs}ms avg</span>
                  </div>
                </button>
              ))}
            </div>
          </section>
        ) : null}

        {showModule("features") ? (
          <section className="sayit-module-card" aria-label="Feature Flags">

            <div className="sayit-flag-grid">
              {featureFlags.map((flag) => (
                <div key={flag.id} className="sayit-flag-card">
                  <div className="sayit-flag-info">
                    <div className="sayit-flag-title">
                      <strong>{flag.label}</strong>
                      <span className="badge badge-neutral">{flag.badge}</span>
                    </div>
                    <p className="sayit-module-desc">{flag.description}</p>
                  </div>
                  <button
                    type="button"
                    className={
                      flag.enabled
                        ? "sayit-toggle-pill sayit-toggle-pill-on"
                        : "sayit-toggle-pill"
                    }
                    onClick={() => onToggleFeatureFlag(flag.id)}
                  >
                    {flag.enabled ? "ON" : "OFF"}
                  </button>
                </div>
              ))}
            </div>
          </section>
        ) : null}
      </div>

      {showJsonModal ? (
        <div
          className="sayit-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="sayit-json-modal-title"
          onMouseDown={() => onShowJsonModalChange(false)}
        >
          <div
            className="sayit-json-modal"
            onMouseDown={(event) => event.stopPropagation()}
          >
            <div className="sayit-json-modal-head">
              <h2 id="sayit-json-modal-title">Active Security Policy JSON</h2>
              <div className="sayit-json-modal-actions">
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={handleCopyJson}
                >
                  {jsonCopied ? "Copied" : "Copy JSON"}
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  aria-label="Close JSON config modal"
                  onClick={() => onShowJsonModalChange(false)}
                >
                  X
                </button>
              </div>
            </div>
            <pre className="sayit-json-pre">{policyJson}</pre>
          </div>
        </div>
      ) : null}
    </div>
  );
}
