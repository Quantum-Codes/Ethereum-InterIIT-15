import { useState } from "react";
import type { DiscoveredWallet } from "../types";
import { selectableWallets } from "../walletChoice";
import { WarnCard } from "./WarnCard";

export interface WalletChooserProps {
  connectors: DiscoveredWallet[];
  /** The wallet the page is connected to now (its connector id), if any. */
  activeConnectorId: string | null;
  connected: boolean;
  /** The chosen wallet (remembered in this browser), if any. */
  preferredId: string | null;
  disabled: boolean;
  connectError: string | null;
  onChoose: (connectorId: string) => Promise<void>;
  onRefresh: () => void;
}

/**
 * Wallet (Settings -> Providers & Toolchain): which installed browser wallet the page uses.
 * Choosing one switches to it at once (the wallet asks you to approve) and is remembered in this
 * browser, so the page connects to it after the PIN next time. Not part of Save.
 */
export function WalletChooser({
  connectors,
  activeConnectorId,
  connected,
  preferredId,
  disabled,
  connectError,
  onChoose,
  onRefresh,
}: WalletChooserProps) {
  const [pending, setPending] = useState<string | null>(null);
  const options = selectableWallets(connectors);
  const current = connected ? activeConnectorId : preferredId;

  const actions = (
    <div className="wallet-chooser-actions">
      <button type="button" className="btn btn-ghost btn-sm" onClick={onRefresh}>
        Refresh wallets
      </button>
      <button
        type="button"
        className="btn btn-ghost btn-sm"
        disabled={disabled || pending !== null}
        onClick={() => window.location.reload()}
      >
        Reload page
      </button>
    </div>
  );

  const choose = (id: string) => {
    if (disabled || pending !== null || (connected && id === activeConnectorId)) return;
    setPending(id);
    void onChoose(id).finally(() => setPending(null));
  };

  return (
    <section className="card setup-card planner-mode-card" aria-labelledby="wallet-chooser-title">
      <div className="planner-mode-group">
        <h3 id="wallet-chooser-title" className="planner-mode-title">
          Wallet
        </h3>
        {options.length === 0 ? (
          <div className="planner-mode-row">
            <p className="setup-note planner-mode-note">
              No browser wallet found. Turn on a wallet extension, then reload this page (a wallet
              added after the page opened only connects after a reload).
            </p>
            {actions}
          </div>
        ) : (
          <>
            <label className="setup-field wallet-chooser-field" htmlFor="wallet-chooser-select">
              <span>
                {options.length === 1 ? "1 wallet found in this browser" : `${options.length} wallets found in this browser`}
              </span>
              <select
                id="wallet-chooser-select"
                name="walletChoice"
                value={pending ?? (current && options.some((w) => w.id === current) ? current : "")}
                disabled={disabled || pending !== null}
                onChange={(e) => {
                  if (e.target.value) choose(e.target.value);
                }}
              >
                {current && options.some((w) => w.id === current) ? null : (
                  <option value="" disabled>
                    Choose a wallet
                  </option>
                )}
                {options.map((w) => (
                  <option key={w.id} value={w.id}>
                    {pending === w.id
                      ? `${w.name} (connecting...)`
                      : connected && w.id === activeConnectorId
                        ? `${w.name} (connected)`
                        : w.name}
                  </option>
                ))}
              </select>
            </label>
            <div className="planner-mode-row">
              <p className="setup-note planner-mode-note">
                {disabled
                  ? "Wait for the current request to finish."
                  : options.length === 1
                    ? "The only wallet found. Added another wallet extension just now? Reload this page: browsers only connect a new extension to pages opened after it."
                    : "Switches right away (your wallet asks you to approve) and is remembered, so the page connects to it after your PIN. Not part of Save. Added a wallet just now? Reload this page."}
              </p>
              {actions}
            </div>
          </>
        )}
        {connectError ? (
          <WarnCard role="status" title="The wallet did not connect">
            {connectError}
          </WarnCard>
        ) : null}
      </div>
    </section>
  );
}
