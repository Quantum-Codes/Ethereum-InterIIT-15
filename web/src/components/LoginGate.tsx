import {
  useEffect,
  useRef,
  useState,
  type ClipboardEvent,
  type KeyboardEvent,
} from "react";
import type { BridgeConnectionState, DiscoveredWallet } from "../types";
import { EthDiamond } from "./EthDiamond";
import "./LoginGate.css";
import { pickWallet } from "../walletChoice";

export interface LoginGateProps {
  unlocked: boolean;
  onUnlock: () => void;
  connectors: DiscoveredWallet[];
  walletName: string;
  address: string | null;
  chainId: number | null;
  connectError: string | null;
  onConnectWallet: (connectorId: string) => void;
  /** The wallet chosen in Settings (saved in the settings file), if any. */
  preferredWalletId?: string | null;
  /** The app's settings (with the saved wallet choice) have arrived after the PIN. */
  settingsReady?: boolean;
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
type ConnectPhase = "auto" | "fallback";

const EMPTY_PIN = ["", "", "", "", "", ""];
const AUTO_CONNECT_TIMEOUT_MS = 8_000;
const FALLBACK_COUNTDOWN_SECONDS = 6;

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
  address,
  connectError,
  onConnectWallet,
  preferredWalletId = null,
  settingsReady = true,
  onRefreshWallets,
  bridgeStatus,
  onReconnectBridge,
  pinConfigured,
  pinVerified,
  pinPending,
  pinResult,
  onSubmitPin,
}: LoginGateProps) {
  const [step, setStep] = useState<GateStep>("landing");
  const [connectPhase, setConnectPhase] = useState<ConnectPhase>("auto");
  const [fallbackSeconds, setFallbackSeconds] = useState<number>(
    FALLBACK_COUNTDOWN_SECONDS
  );
  const [pinMode, setPinMode] = useState<PinMode>("existing");
  const [userChoseTab, setUserChoseTab] = useState(false);
  const [pinDigits, setPinDigits] = useState<string[]>(EMPTY_PIN);
  const [pinError, setPinError] = useState<string | null>(null);
  const [cycleKey, setCycleKey] = useState(0);
  const pinInputRefs = useRef<Array<HTMLInputElement | null>>([]);
  const handledPinSeqRef = useRef(0);
  const autoAttemptedRef = useRef(false);
  const waitingForErrorClearRef = useRef(false);
  const onUnlockRef = useRef(onUnlock);
  onUnlockRef.current = onUnlock;
  const onConnectWalletRef = useRef(onConnectWallet);
  onConnectWalletRef.current = onConnectWallet;

  // The wallet chosen in Settings -> Providers & Toolchain (if installed), else the first one found.
  const primaryConnector: DiscoveredWallet | null = pickWallet(connectors, preferredWalletId);

  useEffect(() => {
    if (!unlocked) {
      setStep("landing");
      setConnectPhase("auto");
      setFallbackSeconds(FALLBACK_COUNTDOWN_SECONDS);
      autoAttemptedRef.current = false;
      waitingForErrorClearRef.current = false;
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

  // Guard connecting state and enter the app at once as soon as a wallet is connected.
  useEffect(() => {
    if (unlocked || step !== "connecting") return;
    if (!pinVerified || bridgeStatus === "disconnected") {
      setStep("pincode");
      return;
    }
    if (address !== null) {
      onUnlockRef.current();
    }
  }, [unlocked, step, pinVerified, bridgeStatus, address]);

  // One automatic wallet connection attempt per PIN entry.
  useEffect(() => {
    if (unlocked || step !== "connecting" || connectPhase !== "auto") return;
    if (!pinVerified || bridgeStatus === "disconnected" || address !== null) return;
    // Wait for the settings (they carry the saved wallet choice) so the right wallet is used.
    if (!settingsReady) return;
    if (autoAttemptedRef.current) return;

    autoAttemptedRef.current = true;
    if (!primaryConnector) {
      setConnectPhase("fallback");
      setFallbackSeconds(FALLBACK_COUNTDOWN_SECONDS);
      return;
    }
    waitingForErrorClearRef.current = connectError !== null;
    onConnectWalletRef.current(primaryConnector.id);
  }, [
    unlocked,
    step,
    connectPhase,
    pinVerified,
    bridgeStatus,
    address,
    primaryConnector,
    connectError,
    settingsReady,
  ]);

  // Switch to the manual fallback immediately if the automatic attempt errors or is rejected.
  useEffect(() => {
    if (unlocked || step !== "connecting" || connectPhase !== "auto") return;
    if (!autoAttemptedRef.current) return;
    if (connectError === null) {
      waitingForErrorClearRef.current = false;
      return;
    }
    if (!waitingForErrorClearRef.current) {
      setConnectPhase("fallback");
      setFallbackSeconds(FALLBACK_COUNTDOWN_SECONDS);
    }
  }, [unlocked, step, connectPhase, connectError]);

  // Fall back to the manual connect path if the automatic attempt gets no answer within 8 s.
  useEffect(() => {
    if (unlocked || step !== "connecting" || connectPhase !== "auto") return;
    if (!pinVerified || bridgeStatus === "disconnected" || address !== null) return;
    const timer = window.setTimeout(() => {
      setConnectPhase("fallback");
      setFallbackSeconds(FALLBACK_COUNTDOWN_SECONDS);
    }, AUTO_CONNECT_TIMEOUT_MS);
    return () => window.clearTimeout(timer);
  }, [unlocked, step, connectPhase, pinVerified, bridgeStatus, address]);

  // In fallback mode, count down 6 s and enter the app anyway with the wallet disconnected.
  useEffect(() => {
    if (unlocked || step !== "connecting" || connectPhase !== "fallback") return;
    if (!pinVerified || bridgeStatus === "disconnected" || address !== null) return;

    const deadline = Date.now() + FALLBACK_COUNTDOWN_SECONDS * 1000;
    setFallbackSeconds(FALLBACK_COUNTDOWN_SECONDS);

    const interval = window.setInterval(() => {
      const remaining = Math.ceil((deadline - Date.now()) / 1000);
      if (remaining <= 0) {
        window.clearInterval(interval);
        setFallbackSeconds(0);
        onUnlockRef.current();
      } else {
        setFallbackSeconds(remaining);
      }
    }, 250);

    return () => window.clearInterval(interval);
  }, [unlocked, step, connectPhase, pinVerified, bridgeStatus, address]);

  useEffect(() => {
    if (step === "pincode") {
      const timer = window.setTimeout(() => {
        pinInputRefs.current[0]?.focus();
      }, 0);
      return () => window.clearTimeout(timer);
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
        autoAttemptedRef.current = false;
        waitingForErrorClearRef.current = false;
        setConnectPhase("auto");
        setFallbackSeconds(FALLBACK_COUNTDOWN_SECONDS);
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

                {connectPhase === "fallback" ? (
                  <>
                    <p
                      className="sayit-connect-countdown"
                      role="status"
                      aria-live="polite"
                    >
                      Entering the app in {fallbackSeconds} s…
                    </p>

                    {connectError ? (
                      <p className="sayit-modal-error" role="alert">
                        {connectError}
                      </p>
                    ) : null}

                    <div className="sayit-wallet-connect-list">
                      {primaryConnector === null ? (
                        <p className="sayit-wallet-empty-note">
                          No EIP-6963 browser wallets detected yet.
                        </p>
                      ) : (
                        <button
                          type="button"
                          className="sayit-wallet-connect-btn"
                          onClick={() => onConnectWallet(primaryConnector.id)}
                        >
                          Connect wallet
                        </button>
                      )}
                      <button
                        type="button"
                        className="sayit-modal-link-btn"
                        onClick={onRefreshWallets}
                      >
                        Refresh wallets
                      </button>
                    </div>
                  </>
                ) : null}
              </>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
