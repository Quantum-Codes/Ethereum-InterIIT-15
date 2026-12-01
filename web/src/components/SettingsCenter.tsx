import { useState, type ReactNode } from "react";
import { ActivityLog } from "./ActivityLog";
import "./SettingsCenter.css";

export type SettingsCategory = "providers" | "tokens" | "signing" | "address_book" | "ai" | "search" | "wallet" | "help";

type EditableCapField =
  | "perTxCap"
  | "dailyCap"
  | "minTxSlider"
  | "maxTxSlider"
  | "minDailySlider"
  | "maxDailySlider";

export interface TokenCapPolicy {
  symbol: string;
  name: string;
  address?: string | null;
  decimals?: number;
  builtin?: boolean;
  /** 0 means "not set" (no cap configured yet). */
  perTxCap: number;
  /** 0 means "not set" (no cap configured yet). */
  dailyCap: number;
  minTxSlider?: number;
  maxTxSlider: number;
  minDailySlider?: number;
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
  { id: "signing", label: "Signing & Approvals", shortLabel: "Signing" },
  { id: "address_book", label: "Address book", shortLabel: "Address book" },
  { id: "ai", label: "AI Model Engine", shortLabel: "AI Model" },
  { id: "search", label: "Web Search", shortLabel: "Web Search" },
  { id: "wallet", label: "Wallet & Bridge", shortLabel: "Wallet" },
  { id: "help", label: "Help", shortLabel: "Help" },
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
  addTokenSlot?: ReactNode;
  onRemoveToken?: (token: TokenCapPolicy) => void;
  removeTokenDisabled?: boolean;
  showLogsModal: boolean;
  onShowLogsModalChange: (open: boolean) => void;
  logs: string[];
  displayNames?: Record<string, string>;
  saveBanner: string | null;
  setupSlot: ReactNode;
  signingSlot?: ReactNode;
  llamaSlot?: ReactNode;
  webSearchSlot?: ReactNode;
  walletSlot: ReactNode;
  helpSlot?: ReactNode;
  providersSlot?: ReactNode;
  addressBookSlot?: ReactNode;
  hideCategoryTabs?: boolean;
}

export function SettingsCenter({
  activeCategory,
  onSelectCategory,
  tokens,
  onUpdateToken,
  addTokenSlot,
  onRemoveToken,
  removeTokenDisabled = false,
  showLogsModal,
  onShowLogsModalChange,
  logs,
  displayNames,
  saveBanner,
  setupSlot,
  signingSlot,
  llamaSlot,
  webSearchSlot,
  walletSlot,
  helpSlot,
  providersSlot,
  addressBookSlot,
  hideCategoryTabs = false,
}: SettingsCenterProps) {
  const [confirmRemoveSymbol, setConfirmRemoveSymbol] = useState<string | null>(null);
  const [editingField, setEditingField] = useState<{
    key: string;
    value: string;
  } | null>(null);

  const startInlineEdit = (key: string, currentValue: number) => {
    setEditingField({ key, value: currentValue > 0 ? String(currentValue) : "" });
  };

  const commitInlineEdit = (
    symbol: string,
    field: EditableCapField,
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
    } else if (field === "minTxSlider") {
      const nextMin = Math.min(parsed, tok.maxTxSlider);
      onUpdateToken(symbol, {
        minTxSlider: nextMin,
        ...(tok.perTxCap > 0 && tok.perTxCap < nextMin ? { perTxCap: nextMin } : {}),
      });
    } else if (field === "maxTxSlider") {
      const minTx = tok.minTxSlider ?? tok.step;
      const nextMax = Math.max(minTx, parsed);
      onUpdateToken(symbol, {
        maxTxSlider: nextMax,
        ...(tok.perTxCap > nextMax ? { perTxCap: nextMax } : {}),
      });
    } else if (field === "minDailySlider") {
      const nextMin = Math.min(parsed, tok.maxDailySlider);
      onUpdateToken(symbol, {
        minDailySlider: nextMin,
        ...(tok.dailyCap > 0 && tok.dailyCap < nextMin ? { dailyCap: nextMin } : {}),
      });
    } else if (field === "maxDailySlider") {
      const minDaily = tok.minDailySlider ?? tok.step;
      const nextMax = Math.max(minDaily, parsed);
      onUpdateToken(symbol, {
        maxDailySlider: nextMax,
        ...(tok.dailyCap > nextMax ? { dailyCap: nextMax } : {}),
      });
    }
  };

  const renderEditableCap = (
    tok: TokenCapPolicy,
    field: EditableCapField,
    value: number,
    options: {
      min: number;
      ariaLabel: string;
      title: string;
      displayText: string;
      isMax?: boolean;
      isUnset?: boolean;
    }
  ) => {
    const fieldKey = `${tok.symbol}:${field}`;
    const boxClass = [
      "sayit-editable-cap",
      "sayit-cap-box",
      options.isMax ? "sayit-cap-box-max" : "",
      options.isUnset ? "sayit-cap-box-unset" : "",
    ]
      .filter(Boolean)
      .join(" ");

    if (editingField?.key === fieldKey) {
      return (
        <input
          type="number"
          className={
            options.isMax
              ? "sayit-inline-cap-input sayit-inline-max-input"
              : "sayit-inline-cap-input"
          }
          aria-label={options.ariaLabel}
          min={options.min}
          step="any"
          autoFocus
          value={editingField.value}
          onChange={(e) =>
            setEditingField({ key: editingField.key, value: e.target.value })
          }
          onBlur={() => commitInlineEdit(tok.symbol, field, tok)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              commitInlineEdit(tok.symbol, field, tok);
            } else if (e.key === "Escape") {
              e.stopPropagation();
              setEditingField(null);
            }
          }}
        />
      );
    }

    return (
      <span
        role="button"
        tabIndex={0}
        className={boxClass}
        title={options.title}
        aria-label={options.ariaLabel}
        onDoubleClick={() => startInlineEdit(fieldKey, value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            startInlineEdit(fieldKey, value);
          }
        }}
      >
        {options.displayText}
      </span>
    );
  };

  const showModule = (cat: SettingsCategory) => activeCategory === cat;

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
          aria-label="Help"
          hidden={!showModule("help")}
        >
          {helpSlot ? <div className="sayit-embedded-slot">{helpSlot}</div> : null}
        </section>

        <section
          className="sayit-module-card"
          aria-label="Per-Token Caps"
          hidden={!showModule("tokens")}
        >
            {addTokenSlot ? <div className="sayit-embedded-slot">{addTokenSlot}</div> : null}

            <div className="sayit-token-grid">
              {tokens.map((tok) => {
                const slug = tok.symbol.toLowerCase();
                const isAdded = tok.builtin === false;
                const noCapSet = tok.perTxCap <= 0 || tok.dailyCap <= 0;
                const confirmingRemove = confirmRemoveSymbol === tok.symbol;
                return (
                  <div key={tok.symbol} className="sayit-token-card">
                    <div className="sayit-token-top">
                      <div className="sayit-token-title-group">
                        <span className="sayit-token-symbol">{tok.symbol}</span>
                        <span className="sayit-token-name">{tok.name}</span>
                        {isAdded ? (
                          <span className="sayit-token-added-badge">added</span>
                        ) : null}
                      </div>
                      {isAdded && tok.address && onRemoveToken ? (
                        <button
                          type="button"
                          className="sayit-token-remove-btn"
                          aria-label={`Remove ${tok.symbol}`}
                          title={`Remove ${tok.symbol}`}
                          disabled={removeTokenDisabled}
                          onClick={() =>
                            setConfirmRemoveSymbol((prev) =>
                              prev === tok.symbol ? null : tok.symbol
                            )
                          }
                        >
                          <svg
                            width="15"
                            height="15"
                            viewBox="0 0 24 24"
                            fill="none"
                            aria-hidden="true"
                          >
                            <path
                              d="M3 6h18M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2m2 0v14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V6h12Z"
                              stroke="currentColor"
                              strokeWidth="2"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            />
                            <path
                              d="M10 11v6M14 11v6"
                              stroke="currentColor"
                              strokeWidth="2"
                              strokeLinecap="round"
                            />
                          </svg>
                        </button>
                      ) : null}
                    </div>

                    {confirmingRemove && onRemoveToken ? (
                      <div className="sayit-token-remove-confirm" role="alertdialog" aria-label={`Remove ${tok.symbol}`}>
                        <span>Remove {tok.symbol} from this network?</span>
                        <div className="sayit-token-remove-confirm-actions">
                          <button
                            type="button"
                            className="btn btn-danger btn-sm"
                            disabled={removeTokenDisabled}
                            onClick={() => {
                              setConfirmRemoveSymbol(null);
                              onRemoveToken(tok);
                            }}
                          >
                            Remove
                          </button>
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            onClick={() => setConfirmRemoveSymbol(null)}
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    ) : null}

                    {noCapSet ? (
                      <p className="sayit-token-nocap-hint">
                        Set a cap before using this token
                      </p>
                    ) : null}

                    <div className="sayit-slider-row">
                      <div className="sayit-slider-labels">
                        <span>Per-Request Cap</span>
                        {renderEditableCap(tok, "perTxCap", tok.perTxCap, {
                          min: 0.000001,
                          ariaLabel: `Edit per-request cap for ${tok.symbol}`,
                          title: "Double-click to enter a custom value",
                          displayText:
                            tok.perTxCap > 0 ? `${tok.perTxCap} ${tok.symbol}` : "not set",
                          isUnset: tok.perTxCap <= 0,
                        })}
                      </div>
                      <input
                        id={`cap-per-request-${slug}`}
                        name={`capPerRequest_${slug}`}
                        type="range"
                        className="sayit-range"
                        min={tok.perTxCap > 0 ? (tok.minTxSlider ?? tok.step) : 0}
                        max={tok.maxTxSlider}
                        step={Math.min(tok.step, tok.minTxSlider ?? tok.step)}
                        value={Math.min(Math.max(0, tok.perTxCap), tok.maxTxSlider)}
                        onChange={(e) => {
                          const nextVal = Number(e.target.value);
                          if (nextVal > 0) {
                            onUpdateToken(tok.symbol, {
                              perTxCap: nextVal,
                            });
                          }
                        }}
                      />
                      <div className="sayit-slider-bounds">
                        {renderEditableCap(tok, "minTxSlider", tok.minTxSlider ?? tok.step, {
                          min: 0.000001,
                          ariaLabel: `Edit per-request slider minimum for ${tok.symbol}`,
                          title: "Double-click to edit slider minimum",
                          displayText: `${tok.minTxSlider ?? tok.step} ${tok.symbol}`,
                          isMax: true,
                        })}
                        {renderEditableCap(tok, "maxTxSlider", tok.maxTxSlider, {
                          min: tok.minTxSlider ?? tok.step,
                          ariaLabel: `Edit per-request slider maximum for ${tok.symbol}`,
                          title: "Double-click to edit slider maximum",
                          displayText: `${tok.maxTxSlider} ${tok.symbol}`,
                          isMax: true,
                        })}
                      </div>
                    </div>

                    <div className="sayit-slider-row">
                      <div className="sayit-slider-labels">
                        <span>Per-Recipient Cap</span>
                        {renderEditableCap(tok, "dailyCap", tok.dailyCap, {
                          min: 0.000001,
                          ariaLabel: `Edit per-recipient cap for ${tok.symbol}`,
                          title: "Double-click to enter a custom value",
                          displayText:
                            tok.dailyCap > 0 ? `${tok.dailyCap} ${tok.symbol}` : "not set",
                          isUnset: tok.dailyCap <= 0,
                        })}
                      </div>
                      <input
                        id={`cap-per-recipient-${slug}`}
                        name={`capPerRecipient_${slug}`}
                        type="range"
                        className="sayit-range"
                        min={tok.dailyCap > 0 ? (tok.minDailySlider ?? tok.step) : 0}
                        max={tok.maxDailySlider}
                        step={Math.min(tok.step, tok.minDailySlider ?? tok.step)}
                        value={Math.min(Math.max(0, tok.dailyCap), tok.maxDailySlider)}
                        onChange={(e) => {
                          const nextVal = Number(e.target.value);
                          if (nextVal > 0) {
                            onUpdateToken(tok.symbol, {
                              dailyCap: nextVal,
                            });
                          }
                        }}
                      />
                      <div className="sayit-slider-bounds">
                        {renderEditableCap(tok, "minDailySlider", tok.minDailySlider ?? tok.step, {
                          min: 0.000001,
                          ariaLabel: `Edit per-recipient slider minimum for ${tok.symbol}`,
                          title: "Double-click to edit slider minimum",
                          displayText: `${tok.minDailySlider ?? tok.step} ${tok.symbol}`,
                          isMax: true,
                        })}
                        {renderEditableCap(tok, "maxDailySlider", tok.maxDailySlider, {
                          min: tok.minDailySlider ?? tok.step,
                          ariaLabel: `Edit per-recipient slider maximum for ${tok.symbol}`,
                          title: "Double-click to edit slider maximum",
                          displayText: `${tok.maxDailySlider} ${tok.symbol}`,
                          isMax: true,
                        })}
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
            <p className="sayit-caps-hint">Click a value to change it.</p>
          </section>

        {signingSlot ? (
          <section
            className="sayit-module-card"
            aria-label="Signing and Approvals"
            hidden={!showModule("signing")}
          >
            <div className="sayit-embedded-slot">{signingSlot}</div>
          </section>
        ) : null}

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
            <ActivityLog logs={logs} displayNames={displayNames} />
          </div>
        </div>
      ) : null}
    </div>
  );
}
