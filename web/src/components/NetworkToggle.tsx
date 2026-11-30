import { useState } from "react";

const NETWORKS: ReadonlyArray<{ chainId: number; label: string; hint: string }> = [
  { chainId: 31337, label: "Anvil", hint: "Local Anvil test chain (127.0.0.1:8545)" },
  { chainId: 11155111, label: "Sepolia", hint: "Sepolia testnet" },
];

export interface NetworkToggleProps {
  chainId: number | null;
  disabled: boolean;
  onSwitch: (chainId: number) => Promise<string | null>;
}

/** Anvil / Sepolia switch. Switches the wallet; the RPC node and exchange follow the wallet's chain. */
export function NetworkToggle({ chainId, disabled, onSwitch }: NetworkToggleProps) {
  const [pending, setPending] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const pick = (target: number) => {
    if (disabled || pending !== null || target === chainId) return;
    setPending(target);
    setError(null);
    void onSwitch(target).then((msg) => {
      setPending(null);
      setError(msg);
    });
  };

  return (
    <div className="sayit-network-toggle">
      <div className="sayit-network-toggle-row" role="group" aria-label="Network">
        {NETWORKS.map((n) => {
          const active = chainId === n.chainId;
          return (
            <button
              key={n.chainId}
              type="button"
              className={active ? "sayit-network-btn is-active" : "sayit-network-btn"}
              aria-pressed={active}
              disabled={disabled || pending !== null}
              data-tooltip={disabled ? "Wait for the current run to finish." : n.hint}
              title={disabled ? "Wait for the current run to finish." : n.hint}
              onClick={() => pick(n.chainId)}
            >
              <span className="sayit-nav-label">{pending === n.chainId ? "Switching..." : n.label}</span>
              <span className="sayit-network-short" aria-hidden="true">
                {n.label[0]}
              </span>
            </button>
          );
        })}
      </div>
      {error ? (
        <p className="sayit-network-error sayit-nav-label" role="status">
          {error}
        </p>
      ) : null}
    </div>
  );
}
