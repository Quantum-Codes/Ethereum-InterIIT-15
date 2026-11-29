import { useState } from "react";
import { formatChainName, isSupportedChain, shortenAddress } from "../state";
import type { BridgeConnectionState, DiscoveredWallet } from "../types";

export interface HeaderBarProps {
  tokenPresent: boolean;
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
  onDisconnectWallet?: () => void;
  onSelectAccount?: (address: string) => void;
  onRefreshWallets: () => void;
  onReconnectBridge: () => void;
  onClose?: () => void;
}

export function HeaderBar({
  tokenPresent,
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
  onDisconnectWallet,
  onSelectAccount,
  onRefreshWallets,
  onReconnectBridge,
  onClose,
}: HeaderBarProps) {
  const [copied, setCopied] = useState(false);

  const handleCopyAddress = () => {
    if (!address || !navigator.clipboard) return;
    void navigator.clipboard.writeText(address).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    });
  };

  const bridgeLabel =
    bridgeStatus === "connected"
      ? `Connected (127.0.0.1:${port})`
      : bridgeStatus === "awaiting_wallet"
        ? `Waiting for wallet (127.0.0.1:${port})`
        : bridgeStatus === "connecting"
          ? "Connecting..."
          : bridgeStatus === "missing_token"
            ? "Missing URL token"
            : "Disconnected";

  const bridgeBadgeClass =
    bridgeStatus === "connected"
      ? "badge badge-ok"
      : bridgeStatus === "connecting" || bridgeStatus === "awaiting_wallet"
        ? "badge badge-info"
        : "badge badge-warn";

  const nextStepClass =
    nextStep.tone === "ready"
      ? "next-step next-step-ready"
      : nextStep.tone === "warning"
        ? "next-step next-step-warning"
        : "next-step next-step-info";

  const wrongChain =
    address !== null && chainId !== null && !isSupportedChain(chainId);

  return (
    <header className="card header-card">
      <div className="header-top">
        <div>
          <h1 className="app-title">Access Layer Wallet Bridge</h1>
          <p className="app-subtitle">{statusMessage}</p>
        </div>
        <div className="status-pills">
          <span className={bridgeBadgeClass}>Bridge: {bridgeLabel}</span>
          {address ? (
            <button
              type="button"
              className="address-pill"
              title={address}
              aria-label={`Copy full address ${address}`}
              onClick={handleCopyAddress}
            >
              <span>{walletName ? `${walletName}: ` : ""}{shortenAddress(address)}</span>
              <span className="copy-hint">{copied ? "Copied" : "Copy"}</span>
            </button>
          ) : (
            <span className="badge badge-muted">Wallet: Not connected</span>
          )}
          <span
            className={
              wrongChain
                ? "badge badge-warn"
                : chainId !== null
                  ? "badge badge-neutral"
                  : "badge badge-muted"
            }
          >
            Chain: {formatChainName(chainId)}
          </span>
          {onClose ? (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={onClose}
              aria-label="Close wallet and permissions panel"
            >
              Close
            </button>
          ) : null}
        </div>
      </div>

      <div className={nextStepClass} role="status" aria-live="polite">
        <strong>Next step:</strong> <span>{nextStep.text}</span>
      </div>

      <div className="wallet-bar">
        <div className="wallet-buttons">
          {connectors.length === 0 ? (
            <span className="muted-text">No EIP-6963 wallets discovered yet.</span>
          ) : (() => {
            const primary =
              connectors.find((c) => c.id !== "injected") ?? connectors[0];
            const isActive = address !== null;
            return (
              <button
                type="button"
                className={isActive ? "btn btn-secondary btn-active" : "btn btn-secondary"}
                onClick={() => onConnectWallet(primary.id)}
              >
                {isActive ? "Connected" : "Connect"}
              </button>
            );
          })()}
        </div>
        <div className="wallet-actions">
          {address && onDisconnectWallet ? (
            <button
              type="button"
              className="btn btn-danger"
              onClick={onDisconnectWallet}
            >
              Disconnect wallet
            </button>
          ) : null}
          <button type="button" className="btn btn-ghost" onClick={onRefreshWallets}>
            Refresh wallets
          </button>
          {tokenPresent && bridgeStatus === "disconnected" ? (
            <button type="button" className="btn btn-primary" onClick={onReconnectBridge}>
              Reconnect bridge
            </button>
          ) : null}
        </div>
      </div>

      {address && accounts.length > 0 && onSelectAccount ? (
        <div className="sayit-account-switcher">
          <label className="sayit-account-switcher-label" htmlFor="wallet-account-select">
            <span>Active Account</span>
            <select
              id="wallet-account-select"
              className="sayit-account-select"
              value={address}
              disabled={accounts.length <= 1}
              onChange={(e) => onSelectAccount(e.target.value)}
            >
              {accounts.map((acct, idx) => (
                <option key={acct} value={acct}>
                  Account {idx + 1}: {acct}
                </option>
              ))}
            </select>
          </label>
          {accounts.length <= 1 ? (
            <span className="muted-text">
              Only 1 account permitted by wallet. Allow multiple accounts in MetaMask to switch here.
            </span>
          ) : null}
        </div>
      ) : null}

      {connectError ? (
        <p className="inline-error" role="alert">
          {connectError}
        </p>
      ) : null}
    </header>
  );
}
