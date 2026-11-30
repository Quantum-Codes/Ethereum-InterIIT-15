import { useCallback, useEffect, useRef, useState } from "react";
import type { BridgeConnectionState } from "../types";

export interface NoInternetOverlayProps {
  bridgeStatus: BridgeConnectionState;
  checkInternet: () => boolean;
  onInternetStatus: (listener: (online: boolean) => void) => () => void;
}

const ONLINE_POLL_MS = 8_000;
const OFFLINE_POLL_MS = 3_000;
const RECHECK_CONFIRM_MS = 1_500;

export function NoInternetOverlay({
  bridgeStatus,
  checkInternet,
  onInternetStatus,
}: NoInternetOverlayProps) {
  const [offline, setOffline] = useState<boolean>(() =>
    typeof navigator !== "undefined" ? !navigator.onLine : false
  );
  const [checking, setChecking] = useState(false);

  const bridgeReady =
    bridgeStatus === "connected" || bridgeStatus === "awaiting_wallet";
  const bridgeReadyRef = useRef(bridgeReady);
  bridgeReadyRef.current = bridgeReady;

  const offlineRef = useRef(offline);
  offlineRef.current = offline;

  const consecutiveFailuresRef = useRef(0);
  const confirmTimerRef = useRef<number | null>(null);

  const clearConfirmTimer = useCallback(() => {
    if (confirmTimerRef.current !== null) {
      window.clearTimeout(confirmTimerRef.current);
      confirmTimerRef.current = null;
    }
  }, []);

  const runProbe = useCallback(() => {
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      consecutiveFailuresRef.current = 2;
      setOffline(true);
      setChecking(false);
      return;
    }
    if (bridgeReadyRef.current) {
      setChecking(true);
      const sent = checkInternet();
      if (!sent) {
        setChecking(false);
      }
      return;
    }
    // Bridge is not connected; rely on browser navigator.onLine.
    consecutiveFailuresRef.current = 0;
    setOffline(false);
    setChecking(false);
  }, [checkInternet]);

  useEffect(() => {
    const unsubscribe = onInternetStatus((online) => {
      setChecking(false);
      if (online) {
        clearConfirmTimer();
        consecutiveFailuresRef.current = 0;
        if (typeof navigator === "undefined" || navigator.onLine) {
          setOffline(false);
        }
        return;
      }
      if (offlineRef.current) {
        consecutiveFailuresRef.current = 2;
        return;
      }
      consecutiveFailuresRef.current += 1;
      if (consecutiveFailuresRef.current >= 2) {
        clearConfirmTimer();
        setOffline(true);
      } else {
        clearConfirmTimer();
        confirmTimerRef.current = window.setTimeout(() => {
          confirmTimerRef.current = null;
          runProbe();
        }, RECHECK_CONFIRM_MS);
      }
    });
    return () => {
      clearConfirmTimer();
      unsubscribe();
    };
  }, [onInternetStatus, clearConfirmTimer, runProbe]);

  useEffect(() => {
    const handleOffline = () => {
      clearConfirmTimer();
      consecutiveFailuresRef.current = 2;
      setOffline(true);
      setChecking(false);
    };
    const handleOnline = () => {
      runProbe();
    };
    window.addEventListener("offline", handleOffline);
    window.addEventListener("online", handleOnline);
    return () => {
      window.removeEventListener("offline", handleOffline);
      window.removeEventListener("online", handleOnline);
    };
  }, [clearConfirmTimer, runProbe]);

  useEffect(() => {
    if (bridgeReady) {
      runProbe();
    }
  }, [bridgeReady, runProbe]);

  useEffect(() => {
    const intervalMs = offline ? OFFLINE_POLL_MS : ONLINE_POLL_MS;
    const timer = window.setInterval(() => {
      if (offline || bridgeReadyRef.current) {
        runProbe();
      }
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [offline, runProbe]);

  if (!offline) return null;

  return (
    <div
      className="sayit-no-internet-backdrop"
      role="alertdialog"
      aria-modal="true"
      aria-live="assertive"
      aria-labelledby="sayit-no-internet-title"
      aria-describedby="sayit-no-internet-desc"
    >
      <div className="sayit-no-internet-modal">
        <div className="sayit-no-internet-icon" aria-hidden="true">
          <svg width="42" height="42" viewBox="0 0 24 24" fill="none">
            <path
              d="M2 2l20 20"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
            />
            <path
              d="M8.53 16.11a6 6 0 0 1 6.95 0"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d="M5 12.55a10.94 10.94 0 0 1 5.17-2.39"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d="M14.2 10.22a10.94 10.94 0 0 1 4.8 2.33"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d="M1.42 9a15.91 15.91 0 0 1 4.7-2.88"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d="M10.71 5.05A16 16 0 0 1 22.58 9"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <circle cx="12" cy="20" r="1.2" fill="currentColor" />
          </svg>
        </div>

        <h2 id="sayit-no-internet-title" className="sayit-no-internet-title">
          No Internet Connection
        </h2>

        <p id="sayit-no-internet-desc" className="sayit-no-internet-message">
          No internet, please connect to a different network
        </p>

        <div className="sayit-no-internet-status">
          <span className="sayit-no-internet-pulse" aria-hidden="true" />
          <span>{checking ? "Checking connection..." : "Checking for internet..."}</span>
        </div>
      </div>
    </div>
  );
}
