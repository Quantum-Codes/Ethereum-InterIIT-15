import { useEffect, useState } from "react";
import { formatChainName, shortenAddress } from "../state";
import type { DiscoveredWallet } from "../types";
import { EthDiamond } from "./EthDiamond";

export interface LoginGateProps {
  unlocked: boolean;
  onUnlock: () => void;
  connectors: DiscoveredWallet[];
  walletName: string;
  address: string | null;
  chainId: number | null;
  connectError: string | null;
  onConnectWallet: (connectorId: string) => void;
  onDisconnectWallet?: () => void;
  onRefreshWallets: () => void;
}

type GateStep = "landing" | "connecting";

function HeroTypographyLockup() {
  return (
    <div className="sayit-lockup-stage">
      <div className="sayit-words-col">
        <div className="sayit-word-mask">
          <span className="sayit-word-text sayit-word-1 sayit-word-say">SAY</span>
          <span className="sayit-block-wipe sayit-wipe-1" aria-hidden="true" />
        </div>
        <div className="sayit-word-mask">
          <span className="sayit-word-text sayit-word-2 sayit-word-check">CHECK</span>
          <span className="sayit-block-wipe sayit-wipe-2" aria-hidden="true" />
        </div>
        <div className="sayit-word-mask">
          <span className="sayit-word-text sayit-word-3 sayit-word-sign">SIGN</span>
          <span className="sayit-block-wipe sayit-wipe-3" aria-hidden="true" />
        </div>
      </div>

      <div className="sayit-it-lockup" aria-hidden="true">
        <div className="sayit-it-i">
          <div className="sayit-it-tittle">
            <EthDiamond className="sayit-it-diamond" color="#090A0F" />
          </div>
          <div className="sayit-it-i-stem" />
        </div>
        <div className="sayit-it-t">
          <div className="sayit-it-t-cross" />
          <div className="sayit-it-t-stem" />
        </div>
        <div className="sayit-it-dot">
          <EthDiamond className="sayit-it-diamond" color="#090A0F" />
        </div>
      </div>
    </div>
  );
}

export function LoginGate({
  unlocked,
  onUnlock,
  connectors,
  walletName,
  address,
  chainId,
  connectError,
  onConnectWallet,
  onDisconnectWallet,
  onRefreshWallets,
}: LoginGateProps) {
  const [step, setStep] = useState<GateStep>("landing");
  const [cycleKey, setCycleKey] = useState(0);

  useEffect(() => {
    if (!unlocked) {
      setStep("landing");
    }
  }, [unlocked]);

  useEffect(() => {
    if (unlocked || step !== "landing") return;
    const interval = window.setInterval(() => {
      setCycleKey((k) => k + 1);
    }, 4500);
    return () => window.clearInterval(interval);
  }, [unlocked, step]);

  useEffect(() => {
    if (unlocked || step !== "connecting") return;
    const delayMs = address !== null ? 900 : 2200;
    const timer = window.setTimeout(() => {
      onUnlock();
    }, delayMs);
    return () => window.clearTimeout(timer);
  }, [unlocked, step, address, onUnlock]);

  if (unlocked) {
    return null;
  }

  return (
    <div className="sayit-landing">
      <header className="sayit-landing-header">
        <div className="sayit-brand-left">
          <div className="sayit-brand-badge">
            <EthDiamond className="sayit-eth-icon" color="#090A0F" />
          </div>
          <div className="sayit-brand-copy">
            <span className="sayit-brand-wordmark">
              <span>SAY</span>
              <span className="sayit-brand-accent">it.</span>
            </span>
          </div>
        </div>
      </header>

      <main className="sayit-hero-grid">
        <section className="sayit-hero-left">
          <HeroTypographyLockup key={cycleKey} />
        </section>

        <section className="sayit-hero-right">
          <h1 className="sayit-hero-heading">
            Speak your intent. Inspect the DAG. Sign with confidence.
          </h1>
          <button
            type="button"
            className="sayit-login-btn"
            onClick={() => setStep("connecting")}
          >
            LOGIN
          </button>
        </section>
      </main>

      {step === "connecting" ? (
        <div
          className="sayit-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="sayit-connect-title"
        >
          <div className="sayit-auth-modal">
            <div id="sayit-connect-title" className="sayit-modal-pill-header">
              CONNECTING TO YOUR WALLET
            </div>

            <div className="sayit-wave-dots" aria-hidden="true">
              <span className="sayit-wave-dot" />
              <span className="sayit-wave-dot" />
              <span className="sayit-wave-dot" />
              <span className="sayit-wave-dot" />
            </div>

            {address ? (
              <p className="sayit-wallet-connected-note">
                Connected{walletName ? ` (${walletName})` : ""}:{" "}
                {shortenAddress(address)} · {formatChainName(chainId)}
              </p>
            ) : null}

            <div className="sayit-wallet-connect-list">
              {connectors.length === 0 ? (
                <p className="sayit-wallet-empty-note">
                  No EIP-6963 browser wallets detected yet.
                </p>
              ) : (() => {
                const primary =
                  connectors.find((c) => c.id !== "injected") ?? connectors[0];
                const isActive = address !== null;
                return (
                  <button
                    type="button"
                    className={
                      isActive
                        ? "sayit-wallet-connect-btn sayit-wallet-connect-btn-active"
                        : "sayit-wallet-connect-btn"
                    }
                    onClick={() => onConnectWallet(primary.id)}
                  >
                    {isActive ? "Connected" : "Connect"}
                  </button>
                );
              })()}
              <button
                type="button"
                className="sayit-modal-link-btn"
                onClick={onRefreshWallets}
              >
                Refresh wallets
              </button>
              {address && onDisconnectWallet ? (
                <button
                  type="button"
                  className="sayit-modal-link-btn sayit-disconnect-link"
                  onClick={onDisconnectWallet}
                >
                  Disconnect wallet
                </button>
              ) : null}
            </div>

            {connectError ? (
              <p className="sayit-modal-error" role="alert">
                {connectError}
              </p>
            ) : null}

            <div className="sayit-modal-actions">
              <button
                type="button"
                className="sayit-skip-btn"
                onClick={onUnlock}
              >
                Skip Wait →
              </button>
              <button
                type="button"
                className="sayit-cancel-btn"
                onClick={() => setStep("landing")}
              >
                CANCEL
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
