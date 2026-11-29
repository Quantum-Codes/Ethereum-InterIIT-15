import { useState, type FormEvent, type ReactNode } from "react";

export type SettingsCategory = "providers" | "tokens" | "ai" | "wallet";

export interface TokenCapPolicy {
  symbol: string;
  name: string;
  perTxCap: number;
  dailyCap: number;
  maxTxSlider: number;
  maxDailySlider: number;
  step: number;
  autoSignThreshold: number;
}

export const SETTINGS_CATEGORIES: Array<{
  id: SettingsCategory;
  label: string;
  shortLabel: string;
}> = [
  { id: "providers", label: "Providers & Toolchain", shortLabel: "Providers" },
  { id: "tokens", label: "Per-Token Caps", shortLabel: "Token Caps" },
  { id: "ai", label: "AI Model Engine", shortLabel: "AI Model" },
  { id: "wallet", label: "Wallet & Bridge", shortLabel: "Wallet" },
];

export const INITIAL_TOKENS: TokenCapPolicy[] = [
  {
    symbol: "ETH",
    name: "Ether",
    perTxCap: 5,
    dailyCap: 15,
    maxTxSlider: 50,
    maxDailySlider: 100,
    step: 0.5,
    autoSignThreshold: 0.25,
  },
  {
    symbol: "USDC",
    name: "USD Coin",
    perTxCap: 5000,
    dailyCap: 15000,
    maxTxSlider: 50000,
    maxDailySlider: 100000,
    step: 250,
    autoSignThreshold: 250,
  },
  {
    symbol: "WBTC",
    name: "Wrapped Bitcoin",
    perTxCap: 0.25,
    dailyCap: 0.75,
    maxTxSlider: 2,
    maxDailySlider: 5,
    step: 0.05,
    autoSignThreshold: 0.01,
  },
  {
    symbol: "ARB",
    name: "Arbitrum",
    perTxCap: 2500,
    dailyCap: 7500,
    maxTxSlider: 20000,
    maxDailySlider: 50000,
    step: 100,
    autoSignThreshold: 100,
  },
];

export interface SettingsCenterProps {
  activeCategory: SettingsCategory;
  onSelectCategory: (cat: SettingsCategory) => void;
  tokens: TokenCapPolicy[];
  onUpdateToken: (symbol: string, patch: Partial<TokenCapPolicy>) => void;
  onAddToken: (token: TokenCapPolicy) => void;
  showJsonModal: boolean;
  onShowJsonModalChange: (open: boolean) => void;
  saveBanner: string | null;
  liveConfigSnapshot?: Record<string, unknown>;
  setupSlot: ReactNode;
  walletSlot: ReactNode;
  providersSlot?: ReactNode;
  hideCategoryTabs?: boolean;
}

export function SettingsCenter({
  activeCategory,
  onSelectCategory,
  tokens,
  onUpdateToken,
  onAddToken,
  showJsonModal,
  onShowJsonModalChange,
  saveBanner,
  liveConfigSnapshot,
  setupSlot,
  walletSlot,
  providersSlot,
  hideCategoryTabs = false,
}: SettingsCenterProps) {
  const [showAddToken, setShowAddToken] = useState(false);
  const [newSymbol, setNewSymbol] = useState("");
  const [newName, setNewName] = useState("");
  const [newPerTx, setNewPerTx] = useState("100");
  const [newDaily, setNewDaily] = useState("500");
  const [localEndpoint, setLocalEndpoint] = useState("http://127.0.0.1:8080/v1");
  const [llamaTemperature, setLlamaTemperature] = useState("0.0");
  const [llamaTopP, setLlamaTopP] = useState("0.95");
  const [llamaMaxTokens, setLlamaMaxTokens] = useState("2048");
  const [llamaContextSize, setLlamaContextSize] = useState("8192");
  const [llamaRepeatPenalty, setLlamaRepeatPenalty] = useState("1.1");
  const [jsonCopied, setJsonCopied] = useState(false);

  const showModule = (cat: SettingsCategory) => activeCategory === cat;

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
      maxTxSlider: Math.max(perTx * 4, 1000),
      maxDailySlider: Math.max(daily * 4, 5000),
      step: perTx >= 100 ? 10 : 1,
      autoSignThreshold: Number((perTx * 0.05).toFixed(2)),
    });
    setNewSymbol("");
    setNewName("");
    setNewPerTx("100");
    setNewDaily("500");
    setShowAddToken(false);
  };

  const policyJson = JSON.stringify(
    {
      tokenCaps: tokens.map((t) => ({
        symbol: t.symbol,
        perRequestCap: t.perTxCap,
        perRecipientCap: t.dailyCap,
        autoApproveLimit: t.autoSignThreshold,
      })),
      ...(liveConfigSnapshot ?? {}),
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
                  id="add-token-symbol"
                  name="addTokenSymbol"
                  type="text"
                  placeholder="Symbol (e.g. LINK)"
                  value={newSymbol}
                  onChange={(e) => setNewSymbol(e.target.value)}
                  maxLength={10}
                  required
                />
                <input
                  id="add-token-name"
                  name="addTokenName"
                  type="text"
                  placeholder="Token name"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                />
                <input
                  id="add-token-per-request"
                  name="addTokenPerRequest"
                  type="number"
                  min={0.01}
                  step="any"
                  placeholder="Per-request cap"
                  value={newPerTx}
                  onChange={(e) => setNewPerTx(e.target.value)}
                />
                <input
                  id="add-token-per-recipient"
                  name="addTokenPerRecipient"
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
                const slug = tok.symbol.toLowerCase();
                return (
                  <div key={tok.symbol} className="sayit-token-card">
                    <div className="sayit-token-top">
                      <div>
                        <span className="sayit-token-symbol">{tok.symbol}</span>
                        <span className="sayit-token-name">{tok.name}</span>
                      </div>
                    </div>

                    <div className="sayit-slider-row">
                      <div className="sayit-slider-labels">
                        <span>Per-Request Cap</span>
                        <strong>
                          {tok.perTxCap} {tok.symbol}
                        </strong>
                      </div>
                      <input
                        id={`cap-per-request-${slug}`}
                        name={`capPerRequest_${slug}`}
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
                        id={`cap-per-recipient-${slug}`}
                        name={`capPerRecipient_${slug}`}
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
                          id={`cap-auto-approve-${slug}`}
                          name={`capAutoApprove_${slug}`}
                          type="number"
                          min={0}
                          step="any"
                          value={tok.autoSignThreshold}
                          onChange={(e) =>
                            onUpdateToken(tok.symbol, {
                              autoSignThreshold: Math.max(0, Number(e.target.value) || 0),
                            })
                          }
                        />
                      </label>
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
              <div className="sayit-subpanel-head">
                <h3>llama.cpp Server Endpoint &amp; Inference Parameters</h3>
                <span className="badge badge-warn">Not built</span>
              </div>
              <p className="sayit-subpanel-note">
                Not built: UI preview only — these fields are not sent to the backend.
              </p>
              <div className="sayit-endpoint-row">
                <input
                  id="llama-local-endpoint"
                  name="llamaLocalEndpoint"
                  type="text"
                  value={localEndpoint}
                  onChange={(e) => setLocalEndpoint(e.target.value)}
                  placeholder="http://127.0.0.1:8080/v1"
                  aria-label="llama.cpp server endpoint URL"
                />
              </div>

              <div className="sayit-inference-grid">
                <label className="sayit-inference-field" htmlFor="llama-temperature">
                  <span>Temperature</span>
                  <input
                    id="llama-temperature"
                    name="llamaTemperature"
                    type="number"
                    min="0"
                    max="2"
                    step="0.05"
                    value={llamaTemperature}
                    onChange={(e) => setLlamaTemperature(e.target.value)}
                  />
                </label>
                <label className="sayit-inference-field" htmlFor="llama-top-p">
                  <span>Top-P</span>
                  <input
                    id="llama-top-p"
                    name="llamaTopP"
                    type="number"
                    min="0"
                    max="1"
                    step="0.05"
                    value={llamaTopP}
                    onChange={(e) => setLlamaTopP(e.target.value)}
                  />
                </label>
                <label className="sayit-inference-field" htmlFor="llama-max-tokens">
                  <span>Max Tokens</span>
                  <input
                    id="llama-max-tokens"
                    name="llamaMaxTokens"
                    type="number"
                    min="64"
                    max="32768"
                    step="64"
                    value={llamaMaxTokens}
                    onChange={(e) => setLlamaMaxTokens(e.target.value)}
                  />
                </label>
                <label className="sayit-inference-field" htmlFor="llama-context-size">
                  <span>Context Size</span>
                  <input
                    id="llama-context-size"
                    name="llamaContextSize"
                    type="number"
                    min="512"
                    max="131072"
                    step="512"
                    value={llamaContextSize}
                    onChange={(e) => setLlamaContextSize(e.target.value)}
                  />
                </label>
                <label className="sayit-inference-field" htmlFor="llama-repeat-penalty">
                  <span>Repeat Penalty</span>
                  <input
                    id="llama-repeat-penalty"
                    name="llamaRepeatPenalty"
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
