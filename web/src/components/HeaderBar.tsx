import { useState, type ReactNode } from "react";
import { formatChainName, isSupportedChain, shortenAddress } from "../state";
import type { BridgeConnectionState, DiscoveredWallet } from "../types";
import "./HeaderBar.css";
import { pickWallet } from "../walletChoice";

export interface HeaderBarProps {
  port: string;
  bridgeStatus: BridgeConnectionState;
  statusMessage: string;
  connectors: DiscoveredWallet[];
  walletName: string;
  address: string | null;
  accounts?: string[];
  chainId: number | null;
  connectError: string | null;
  nextStep: { tone: "info" | "warning" | "ready"; text: string };
  onConnectWallet: (connectorId: string) => void;
  /** The wallet chosen in Settings, if any. */
  preferredWalletId?: string | null;
  onDisconnectWallet?: () => void;
  onSelectAccount?: (address: string) => void;
  onRefreshWallets: () => void;
  onReconnectBridge: () => void;
  /** Kept for callers; Settings has its own close button, so the panel does not draw one. */
  onClose?: () => void;
}

type Tone = "ok" | "wait" | "bad" | "off";

function StatusRow({
  label,
  tone,
  value,
  detail,
  action,
}: {
  label: string;
  tone: Tone;
  value: string;
  detail?: string;
  action?: ReactNode;
}) {
  return (
    <div className="wb-row">
      <span className="wb-row-label">{label}</span>
      <span className="wb-row-value">
        <span className={`wb-dot wb-dot-${tone}`} aria-hidden="true" />
        <span className="wb-row-text">{value}</span>
        {detail ? <span className="wb-row-detail">{detail}</span> : null}
      </span>
      {action ? <span className="wb-row-action">{action}</span> : null}
    </div>
  );
}

/** Wallet & Bridge settings: connection status, the active account and wallet actions. */
export function HeaderBar({
  port,
  bridgeStatus,
  statusMessage,
  connectors,
  walletName,
  address,
  accounts = [],
  chainId,
  connectError,
  nextStep,
  onConnectWallet,
  preferredWalletId = null,
  onDisconnectWallet,
  onSelectAccount,
  onRefreshWallets,
  onReconnectBridge,
}: HeaderBarProps) {
  const [copied, setCopied] = useState(false);

  const handleCopyAddress = () => {
    if (!address || !navigator.clipboard) return;
    void navigator.clipboard.writeText(address).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    });
  };

  const bridgeTone: Tone =
    bridgeStatus === "connected"
      ? "ok"
      : bridgeStatus === "connecting" || bridgeStatus === "awaiting_wallet"
        ? "wait"
        : "bad";
  const bridgeText =
    bridgeStatus === "connected"
      ? "Connected"
      : bridgeStatus === "awaiting_wallet"
        ? "Waiting for wallet"
        : bridgeStatus === "connecting"
          ? "Connecting…"
          : "Disconnected";

  const wrongChain = address !== null && chainId !== null && !isSupportedChain(chainId);
  const primary = pickWallet(connectors, preferredWalletId) ?? undefined;

  return (
    <section className="card wb-card" aria-label="Wallet and bridge">
      <div className="wb-status">
        <StatusRow label="Bridge" tone={bridgeTone} value={bridgeText} detail={`127.0.0.1:${port}`} />
        <StatusRow
          label="Wallet"
          tone={address ? "ok" : "off"}
          value={address ? walletName || "Wallet" : "Not connected"}
          detail={address ? shortenAddress(address) : undefined}
          action={
            address ? (
              <button
                type="button"
                className="wb-link-btn"
                title={address}
                aria-label={`Copy full address ${address}`}
                onClick={handleCopyAddress}
              >
                {copied ? "Copied" : "Copy"}
              </button>
            ) : undefined
          }
        />
        <StatusRow
          label="Network"
          tone={chainId === null ? "off" : wrongChain ? "bad" : "ok"}
          value={chainId === null ? "Unknown" : formatChainName(chainId)}
          detail={wrongChain ? "not supported" : undefined}
        />
      </div>

      {nextStep.tone !== "ready" ? (
        <p className={`wb-hint wb-hint-${nextStep.tone}`} role="status" aria-live="polite">
          {nextStep.text}
        </p>
      ) : null}

      {(() => {
        const actions = (
          <div className="wb-actions">
            <button type="button" className="btn btn-ghost btn-sm" onClick={onRefreshWallets}>
              Refresh wallets
            </button>
            {bridgeStatus === "disconnected" ? (
              <button type="button" className="btn btn-secondary btn-sm" onClick={onReconnectBridge}>
                Reconnect bridge
              </button>
            ) : null}
            {address && onDisconnectWallet ? (
              <button type="button" className="btn btn-danger btn-sm" onClick={onDisconnectWallet}>
                Disconnect wallet
              </button>
            ) : primary ? (
              <button type="button" className="btn btn-primary btn-sm" onClick={() => onConnectWallet(primary.id)}>
                Connect wallet
              </button>
            ) : null}
          </div>
        );

        const hasAccountSelect = Boolean(address && accounts.length > 0 && onSelectAccount);

        return (
          <>
            {hasAccountSelect ? (
              <div className="wb-field">
                <label className="wb-field-label" htmlFor="wallet-account-select">
                  Active account
                </label>
                <div className="wb-account-row">
                  <select
                    id="wallet-account-select"
                    className="wb-select"
                    value={address ?? ""}
                    disabled={accounts.length <= 1}
                    onChange={(e) => onSelectAccount?.(e.target.value)}
                  >
                    {accounts.map((acct, idx) => (
                      <option key={acct} value={acct} title={acct}>
                        Account {idx + 1} · {shortenAddress(acct)}
                      </option>
                    ))}
                  </select>
                  {actions}
                </div>
                {accounts.length <= 1 ? (
                  <span className="wb-field-note">
                    Only one account is shared with this app. Allow more accounts in your wallet to switch here.
                  </span>
                ) : null}
              </div>
            ) : null}

            {connectors.length === 0 ? (
              <p className="wb-field-note">No browser wallet found yet. Open your wallet extension, then click Refresh wallets.</p>
            ) : null}

            {connectError ? (
              <p className="inline-error" role="alert">
                {connectError}
              </p>
            ) : null}

            {statusMessage && bridgeStatus !== "connected" ? <p className="wb-field-note">{statusMessage}</p> : null}

            {!hasAccountSelect ? actions : null}
          </>
        );
      })()}
    </section>
  );
}
