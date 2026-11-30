import {
  useEffect,
  useRef,
  useState,
  type ClipboardEvent,
  type KeyboardEvent,
} from "react";
import { formatChainName, shortenAddress } from "../state";
import type { BridgeConnectionState, DiscoveredWallet } from "../types";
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
  bridgeStatus: BridgeConnectionState;
  onReconnectBridge: () => void;
  onCancelSession?: () => void;
  pinConfigured: boolean | null;
  pinVerified: boolean;
  pinPending: boolean;
  pinResult: { seq: number; ok: boolean; message: string } | null;
  onSubmitPin: (mode: "existing" | "setup", pin: string) => boolean;
}

type GateStep = "landing" | "pincode" | "connecting";
type PinMode = "existing" | "setup";

const EMPTY_PIN = ["", "", "", "", "", ""];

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
  bridgeStatus,
  onReconnectBridge,
  onCancelSession,
  pinConfigured,
  pinVerified,
  pinPending,
  pinResult,
  onSubmitPin,
}: LoginGateProps) {
  const [step, setStep] = useState<GateStep>("landing");
  const [pinMode, setPinMode] = useState<PinMode>("existing");
  const [userChoseTab, setUserChoseTab] = useState(false);
  const [pinDigits, setPinDigits] = useState<string[]>(EMPTY_PIN);
  const [pinError, setPinError] = useState<string | null>(null);
  const [cycleKey, setCycleKey] = useState(0);
  const pinInputRefs = useRef<Array<HTMLInputElement | null>>([]);
  const handledPinSeqRef = useRef(0);

  useEffect(() => {
    if (!unlocked) {
      setStep("landing");
      setUserChoseTab(false);
      setPinDigits(EMPTY_PIN);
      setPinError(null);
    }
  }, [unlocked]);

  useEffect(() => {
    if (pinConfigured !== null && !userChoseTab) {
      setPinMode(pinConfigured ? "existing" : "setup");
    }
  }, [pinConfigured, userChoseTab]);

  useEffect(() => {
    if (unlocked || step !== "landing") return;
    const interval = window.setInterval(() => {
      setCycleKey((k) => k + 1);
    }, 4500);
    return () => window.clearInterval(interval);
  }, [unlocked, step]);

  useEffect(() => {
    if (unlocked || step !== "connecting") return;
    if (!pinVerified || bridgeStatus === "disconnected") {
      setStep("pincode");
      return;
    }
    const delayMs = address !== null ? 900 : 2200;
    const timer = window.setTimeout(() => {
      if (pinVerified) {
        onUnlock();
      }
    }, delayMs);
    return () => window.clearTimeout(timer);
  }, [unlocked, step, address, onUnlock, pinVerified, bridgeStatus]);

  useEffect(() => {
    if (step === "pincode") {
      window.setTimeout(() => {
        pinInputRefs.current[0]?.focus();
      }, 0);
    }
  }, [step]);

  useEffect(() => {
    if (!pinResult || pinResult.seq === handledPinSeqRef.current) return;
    handledPinSeqRef.current = pinResult.seq;
    if (pinResult.ok) {
      if (step === "pincode") {
        setPinDigits(EMPTY_PIN);
        setPinError(null);
        setUserChoseTab(false);
        setStep("connecting");
      }
    } else {
      setPinError(pinResult.message);
    }
  }, [pinResult, step]);

  if (unlocked) {
    return null;
  }

  const handleNext = () => {
    if (pinPending) return;
    const joined = pinDigits.join("");
    if (!/^[0-9]{6}$/.test(joined)) {
      setPinError("Enter all 6 digits of your pincode to continue.");
      return;
    }
    setPinError(null);
    const sent = onSubmitPin(pinMode, joined);
    if (!sent) {
      setPinError(
        "Cannot reach the local bridge. Make sure the backend is running and try again."
      );
    }
  };

  const handleDigitChange = (index: number, rawValue: string) => {
    const cleaned = rawValue.replace(/\D/g, "");
    const nextDigit = cleaned.slice(-1);
    setPinDigits((prev) => {
      const next = [...prev];
      next[index] = nextDigit;
      return next;
    });
    setPinError(null);
    if (nextDigit && index < 5) {
      pinInputRefs.current[index + 1]?.focus();
    }
  };

  const handleDigitKeyDown = (
    index: number,
    event: KeyboardEvent<HTMLInputElement>
  ) => {
    if (event.key === "Enter") {
      event.preventDefault();
      handleNext();
      return;
    }
    if (event.key === "Backspace") {
      if (pinDigits[index]) {
        setPinDigits((prev) => {
          const next = [...prev];
          next[index] = "";
          return next;
        });
        setPinError(null);
      } else if (index > 0) {
        setPinDigits((prev) => {
          const next = [...prev];
          next[index - 1] = "";
          return next;
        });
        pinInputRefs.current[index - 1]?.focus();
      }
      event.preventDefault();
      return;
    }
    if (event.key === "ArrowLeft" && index > 0) {
      pinInputRefs.current[index - 1]?.focus();
      event.preventDefault();
    }
    if (event.key === "ArrowRight" && index < 5) {
      pinInputRefs.current[index + 1]?.focus();
      event.preventDefault();
    }
  };

  const handleDigitPaste = (event: ClipboardEvent<HTMLInputElement>) => {
    event.preventDefault();
    const digits = (event.clipboardData?.getData("text") ?? "")
      .replace(/\D/g, "")
      .slice(0, 6)
      .split("");
    if (digits.length === 0) return;
    setPinDigits((prev) => prev.map((_, idx) => digits[idx] ?? ""));
    setPinError(null);
    const focusIndex = Math.min(5, Math.max(0, digits.length - 1));
    pinInputRefs.current[focusIndex]?.focus();
  };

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
            onClick={() => {
              if (bridgeStatus === "disconnected") {
                onReconnectBridge();
              }
              setStep("pincode");
            }}
          >
            LOGIN
          </button>
        </section>
      </main>

      {step !== "landing" ? (
        <div
          className="sayit-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby={
            step === "pincode" ? "sayit-pincode-title" : "sayit-connect-title"
          }
        >
          <div className="sayit-auth-modal">
            {step === "pincode" ? (
              <>
                <div className="sayit-modal-top-row">
                  <div id="sayit-pincode-title" className="sayit-modal-title-left">
                    ENTER YOUR PINCODE
                  </div>
                  <button
                    type="button"
                    className="sayit-modal-close-cross"
                    aria-label="Close"
                    onClick={() => {
                      setPinError(null);
                      setUserChoseTab(false);
                      setStep("landing");
                    }}
                  >
                    ✕
                  </button>
                </div>

                <div className="sayit-pin-tabs" role="tablist" aria-label="Pincode mode">
                  <button
                    type="button"
                    role="tab"
                    disabled={pinPending}
                    aria-selected={pinMode === "existing"}
                    className={
                      pinMode === "existing"
                        ? "sayit-pin-tab sayit-pin-tab-active"
                        : "sayit-pin-tab"
                    }
                    onClick={() => {
                      setUserChoseTab(true);
                      setPinMode("existing");
                      setPinError(null);
                    }}
                  >
                    Existing Pincode
                  </button>
                  <button
                    type="button"
                    role="tab"
                    disabled={pinPending}
                    aria-selected={pinMode === "setup"}
                    className={
                      pinMode === "setup"
                        ? "sayit-pin-tab sayit-pin-tab-active"
                        : "sayit-pin-tab"
                    }
                    onClick={() => {
                      setUserChoseTab(true);
                      setPinMode("setup");
                      setPinError(null);
                    }}
                  >
                    First-Time Setup
                  </button>
                </div>

                <div className="sayit-pin-grid">
                  {pinDigits.map((digit, idx) => (
                    <input
                      key={idx}
                      ref={(el) => {
                        pinInputRefs.current[idx] = el;
                      }}
                      id={`pincode-digit-${idx + 1}`}
                      name={`pincodeDigit${idx + 1}`}
                      type="password"
                      inputMode="numeric"
                      maxLength={1}
                      autoComplete="off"
                      disabled={pinPending}
                      className="sayit-pin-box"
                      aria-label={`Pincode digit ${idx + 1}`}
                      value={digit}
                      onChange={(e) => handleDigitChange(idx, e.target.value)}
                      onKeyDown={(e) => handleDigitKeyDown(idx, e)}
                      onPaste={handleDigitPaste}
                    />
                  ))}
                </div>

                {pinError ? (
                  <p className="sayit-modal-error" role="alert">
                    {pinError}
                  </p>
                ) : null}

                {bridgeStatus === "disconnected" ? (
                  <div className="sayit-modal-actions">
                    <button
                      type="button"
                      className="sayit-modal-link-btn"
                      onClick={onReconnectBridge}
                    >
                      Reconnect to local bridge
                    </button>
                  </div>
                ) : null}

                <div className="sayit-modal-actions">
                  <button
                    type="button"
                    disabled={pinPending}
                    className="sayit-next-btn"
                    onClick={handleNext}
                  >
                    {pinPending ? "CHECKING..." : "NEXT"}
                  </button>
                </div>
              </>
            ) : (
              <>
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
                  {pinVerified ? (
                    <button
                      type="button"
                      className="sayit-skip-btn"
                      onClick={() => {
                        if (pinVerified) onUnlock();
                      }}
                    >
                      Continue →
                    </button>
                  ) : null}
                  <button
                    type="button"
                    className="sayit-cancel-btn"
                    onClick={() => {
                      onCancelSession?.();
                      setStep("landing");
                    }}
                  >
                    CANCEL
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
