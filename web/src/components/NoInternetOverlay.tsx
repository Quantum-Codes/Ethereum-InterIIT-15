import { useEffect, useState } from "react";
import type { BridgeConnectionState } from "../types";

export interface NoInternetOverlayProps {
  bridgeStatus: BridgeConnectionState;
  checkInternet: () => boolean;
  onInternetStatus: (listener: (online: boolean) => void) => () => void;
}

/**
 * Full-screen notice while this computer has no network.
 *
 * Privacy and reliability (FIX62): it relies only on the browser's own offline/online events,
 * and never asks an outside server. The old check sent a request to Google's connectivity check
 * (then 1.1.1.1) every 8 seconds, which told Google every few seconds that the app was open, and
 * showed "no internet" whenever both of those servers were down or blocked while the network
 * was fine. A network that is connected but has no internet is not caught here: the request
 * that needed the internet fails with its own error instead.
 */
export function NoInternetOverlay(_props: NoInternetOverlayProps) {
  const [offline, setOffline] = useState<boolean>(() =>
    typeof navigator !== "undefined" ? !navigator.onLine : false
  );

  useEffect(() => {
    const handleOffline = () => setOffline(true);
    const handleOnline = () => setOffline(false);
    window.addEventListener("offline", handleOffline);
    window.addEventListener("online", handleOnline);
    return () => {
      window.removeEventListener("offline", handleOffline);
      window.removeEventListener("online", handleOnline);
    };
  }, []);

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
          <span>Waiting for the network to come back...</span>
        </div>
      </div>
    </div>
  );
}
