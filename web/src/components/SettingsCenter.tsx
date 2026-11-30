import { useState, type FormEvent, type ReactNode } from "react";
import { ActivityLog } from "./ActivityLog";

export type SettingsCategory = "providers" | "tokens" | "address_book" | "ai" | "search" | "wallet";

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
  { id: "address_book", label: "Address book", shortLabel: "Address book" },
  { id: "ai", label: "AI Model Engine", shortLabel: "AI Model" },
  { id: "search", label: "Web Search", shortLabel: "Web Search" },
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
];

export interface SettingsCenterProps {
  activeCategory: SettingsCategory;
  onSelectCategory: (cat: SettingsCategory) => void;
  tokens: TokenCapPolicy[];
  onUpdateToken: (symbol: string, patch: Partial<TokenCapPolicy>) => void;
  onAddToken: (token: TokenCapPolicy) => void;
  showLogsModal: boolean;
  onShowLogsModalChange: (open: boolean) => void;
  logs: string[];
  saveBanner: string | null;
  setupSlot: ReactNode;
  llamaSlot?: ReactNode;
  webSearchSlot?: ReactNode;
  walletSlot: ReactNode;
  providersSlot?: ReactNode;
  addressBookSlot?: ReactNode;
  hideCategoryTabs?: boolean;
}

export function SettingsCenter({
  activeCategory,
  onSelectCategory,
  tokens,
  onUpdateToken,
  onAddToken,
  showLogsModal,
  onShowLogsModalChange,
  logs,
  saveBanner,
  setupSlot,
  llamaSlot,
  webSearchSlot,
  walletSlot,
  providersSlot,
  addressBookSlot,
  hideCategoryTabs = false,
}: SettingsCenterProps) {
  const [showAddToken, setShowAddToken] = useState(false);
  const [newSymbol, setNewSymbol] = useState("");
  const [newName, setNewName] = useState("");
  const [newPerTx, setNewPerTx] = useState("100");
  const [newDaily, setNewDaily] = useState("500");
  const [editingField, setEditingField] = useState<{
    key: string;
    value: string;
  } | null>(null);

  const startInlineEdit = (key: string, currentValue: number) => {
    setEditingField({ key, value: String(currentValue) });
  };

  const commitInlineEdit = (
    symbol: string,
    field: "perTxCap" | "dailyCap" | "maxTxSlider" | "maxDailySlider",
    tok: TokenCapPolicy
  ) => {
    if (!editingField) return;
    const parsed = Number(editingField.value);
    setEditingField(null);
    if (!Number.isFinite(parsed) || parsed <= 0) return;
    if (field === "perTxCap") {
      onUpdateToken(symbol, {
        perTxCap: parsed,
        ...(parsed > tok.maxTxSlider ? { maxTxSlider: parsed } : {}),
      });
    } else if (field === "dailyCap") {
      onUpdateToken(symbol, {
        dailyCap: parsed,
        ...(parsed > tok.maxDailySlider ? { maxDailySlider: parsed } : {}),
      });
    } else if (field === "maxTxSlider") {
      const nextMax = Math.max(tok.step, parsed);
      onUpdateToken(symbol, {
        maxTxSlider: nextMax,
        ...(tok.perTxCap > nextMax ? { perTxCap: nextMax } : {}),
      });
    } else if (field === "maxDailySlider") {
      const nextMax = Math.max(tok.step, parsed);
      onUpdateToken(symbol, {
        maxDailySlider: nextMax,
        ...(tok.dailyCap > nextMax ? { dailyCap: nextMax } : {}),
      });
    }
  };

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
        {providersSlot ? (
          <section
            className="sayit-module-card"
            aria-label="Providers and Toolchain"
            hidden={!showModule("providers")}
          >
            <div className="sayit-embedded-slot">{providersSlot}</div>
          </section>
        ) : null}
        <section
          className="sayit-module-card"
          aria-label="Wallet and Bridge"
          hidden={!showModule("wallet")}
        >
          <div className="sayit-embedded-slot">{walletSlot}</div>
        </section>

        <section
          className="sayit-module-card"
          aria-label="Per-Token Caps"
          hidden={!showModule("tokens")}
        >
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
              <form className="sayit-inline-form sayit-add-token-form" onSubmit={handleAddTokenSubmit}>
                <label className="sayit-inline-field" htmlFor="add-token-symbol">
                  <span>Symbol</span>
                  <input
                    id="add-token-symbol"
                    name="addTokenSymbol"
                    type="text"
                    placeholder="e.g. LINK"
                    value={newSymbol}
                    onChange={(e) => setNewSymbol(e.target.value)}
                    maxLength={10}
                    required
                  />
                </label>
                <label className="sayit-inline-field" htmlFor="add-token-name">
                  <span>Token name</span>
                  <input
                    id="add-token-name"
                    name="addTokenName"
                    type="text"
                    placeholder="e.g. Chainlink"
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                  />
                </label>
                <label className="sayit-inline-field" htmlFor="add-token-per-request">
                  <span>Per-request cap</span>
                  <input
                    id="add-token-per-request"
                    name="addTokenPerRequest"
                    type="number"
                    min={0.01}
                    step="any"
                    placeholder="100"
                    value={newPerTx}
                    onChange={(e) => setNewPerTx(e.target.value)}
                  />
                </label>
                <label className="sayit-inline-field" htmlFor="add-token-per-recipient">
                  <span>Per-recipient cap</span>
                  <input
                    id="add-token-per-recipient"
                    name="addTokenPerRecipient"
                    type="number"
                    min={0.01}
                    step="any"
                    placeholder="500"
                    value={newDaily}
                    onChange={(e) => setNewDaily(e.target.value)}
                  />
                </label>
                <button type="submit" className="btn btn-primary btn-sm sayit-inline-submit">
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
                        {editingField?.key === `${tok.symbol}:perTxCap` ? (
                          <input
                            type="number"
                            className="sayit-inline-cap-input"
                            min={0.000001}
                            step="any"
                            autoFocus
                            value={editingField.value}
                            onChange={(e) =>
                              setEditingField({ key: editingField.key, value: e.target.value })
                            }
                            onBlur={() => commitInlineEdit(tok.symbol, "perTxCap", tok)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                commitInlineEdit(tok.symbol, "perTxCap", tok);
                              } else if (e.key === "Escape") {
                                setEditingField(null);
                              }
                            }}
                          />
                        ) : (
                          <strong
                            className="sayit-editable-cap"
                            title="Double-click to enter a custom value"
                            onDoubleClick={() =>
                              startInlineEdit(`${tok.symbol}:perTxCap`, tok.perTxCap)
                            }
                          >
                            {tok.perTxCap} {tok.symbol}
                          </strong>
                        )}
                      </div>
                      <input
                        id={`cap-per-request-${slug}`}
                        name={`capPerRequest_${slug}`}
                        type="range"
                        className="sayit-range"
                        min={tok.step}
                        max={tok.maxTxSlider}
                        step={tok.step}
                        value={Math.min(tok.perTxCap, tok.maxTxSlider)}
                        onChange={(e) => {
                          const nextVal = Number(e.target.value);
                          onUpdateToken(tok.symbol, {
                            perTxCap: nextVal,
                          });
                        }}
                      />
                      <div className="sayit-slider-bounds">
                        <span>{tok.step}</span>
                        {editingField?.key === `${tok.symbol}:maxTxSlider` ? (
                          <input
                            type="number"
                            className="sayit-inline-cap-input sayit-inline-max-input"
                            min={tok.step}
                            step="any"
                            autoFocus
                            value={editingField.value}
                            onChange={(e) =>
                              setEditingField({ key: editingField.key, value: e.target.value })
                            }
                            onBlur={() => commitInlineEdit(tok.symbol, "maxTxSlider", tok)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                commitInlineEdit(tok.symbol, "maxTxSlider", tok);
                              } else if (e.key === "Escape") {
                                setEditingField(null);
                              }
                            }}
                          />
                        ) : (
                          <span
                            className="sayit-editable-cap"
                            title="Double-click to edit slider maximum"
                            onDoubleClick={() =>
                              startInlineEdit(`${tok.symbol}:maxTxSlider`, tok.maxTxSlider)
                            }
                          >
                            Max: {tok.maxTxSlider} {tok.symbol}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="sayit-slider-row">
                      <div className="sayit-slider-labels">
                        <span>Per-Recipient Cap</span>
                        {editingField?.key === `${tok.symbol}:dailyCap` ? (
                          <input
                            type="number"
                            className="sayit-inline-cap-input"
                            min={0.000001}
                            step="any"
                            autoFocus
                            value={editingField.value}
                            onChange={(e) =>
                              setEditingField({ key: editingField.key, value: e.target.value })
                            }
                            onBlur={() => commitInlineEdit(tok.symbol, "dailyCap", tok)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                commitInlineEdit(tok.symbol, "dailyCap", tok);
                              } else if (e.key === "Escape") {
                                setEditingField(null);
                              }
                            }}
                          />
                        ) : (
                          <strong
                            className="sayit-editable-cap"
                            title="Double-click to enter a custom value"
                            onDoubleClick={() =>
                              startInlineEdit(`${tok.symbol}:dailyCap`, tok.dailyCap)
                            }
                          >
                            {tok.dailyCap} {tok.symbol}
                          </strong>
                        )}
                      </div>
                      <input
                        id={`cap-per-recipient-${slug}`}
                        name={`capPerRecipient_${slug}`}
                        type="range"
                        className="sayit-range"
                        min={tok.step}
                        max={tok.maxDailySlider}
                        step={tok.step}
                        value={Math.min(tok.dailyCap, tok.maxDailySlider)}
                        onChange={(e) =>
                          onUpdateToken(tok.symbol, {
                            dailyCap: Number(e.target.value),
                          })
                        }
                      />
                      <div className="sayit-slider-bounds">
                        <span>{tok.step}</span>
                        {editingField?.key === `${tok.symbol}:maxDailySlider` ? (
                          <input
                            type="number"
                            className="sayit-inline-cap-input sayit-inline-max-input"
                            min={tok.step}
                            step="any"
                            autoFocus
                            value={editingField.value}
                            onChange={(e) =>
                              setEditingField({ key: editingField.key, value: e.target.value })
                            }
                            onBlur={() => commitInlineEdit(tok.symbol, "maxDailySlider", tok)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                commitInlineEdit(tok.symbol, "maxDailySlider", tok);
                              } else if (e.key === "Escape") {
                                setEditingField(null);
                              }
                            }}
                          />
                        ) : (
                          <span
                            className="sayit-editable-cap"
                            title="Double-click to edit slider maximum"
                            onDoubleClick={() =>
                              startInlineEdit(`${tok.symbol}:maxDailySlider`, tok.maxDailySlider)
                            }
                          >
                            Max: {tok.maxDailySlider} {tok.symbol}
                          </span>
                        )}
                      </div>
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

        <section
          className="sayit-module-card"
          aria-label="AI Model Engine"
          hidden={!showModule("ai")}
        >
          {llamaSlot ? <div className="sayit-embedded-slot">{llamaSlot}</div> : null}

          <div className="sayit-embedded-slot">{setupSlot}</div>
        </section>

        {webSearchSlot ? (
          <section
            className="sayit-module-card"
            aria-label="Web Search"
            hidden={!showModule("search")}
          >
            <div className="sayit-embedded-slot">{webSearchSlot}</div>
          </section>
        ) : null}

        {addressBookSlot ? (
          <section
            className="sayit-module-card"
            aria-label="Address book"
            hidden={!showModule("address_book")}
          >
            <div className="sayit-embedded-slot">{addressBookSlot}</div>
          </section>
        ) : null}
      </div>

      {showLogsModal ? (
        <div
          className="sayit-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="sayit-logs-modal-title"
          onMouseDown={() => onShowLogsModalChange(false)}
        >
          <div
            className="sayit-json-modal sayit-logs-modal"
            onMouseDown={(event) => event.stopPropagation()}
          >
            <div className="sayit-json-modal-head">
              <h2 id="sayit-logs-modal-title">Activity Logs ({logs.length})</h2>
              <div className="sayit-json-modal-actions">
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  aria-label="Close activity logs modal"
                  onClick={() => onShowLogsModalChange(false)}
                >
                  X
                </button>
              </div>
            </div>
            <ActivityLog logs={logs} />
          </div>
        </div>
      ) : null}
    </div>
  );
}
