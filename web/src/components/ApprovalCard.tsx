import { useEffect, useRef, useState } from "react";
import {
  annotateAddressesWithNames,
  formatAddressWithName,
  getLineProvenanceBadges,
  stripLineProvenanceBrackets,
} from "../state";
import type { PendingRequestState } from "../types";

export interface ApprovalCardProps {
  request: PendingRequestState;
  onApprove: () => void;
  onDeny: () => void;
  displayNames?: Record<string, string>;
}

function MathNodeControl({
  steps,
  resetKey,
}: {
  steps: string[];
  resetKey: string;
}) {
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [pinned, setPinned] = useState(false);
  const wasPinnedRef = useRef(false);

  useEffect(() => {
    setHovered(false);
    setFocused(false);
    setPinned(false);
  }, [resetKey]);

  const isOpen = hovered || focused || pinned;

  return (
    <span
      className="math-node-wrap"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          setFocused(false);
        }
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          setHovered(false);
          setFocused(false);
          setPinned(false);
        }
      }}
    >
      <button
        type="button"
        className="math-node-trigger"
        aria-expanded={isOpen}
        onFocus={() => setFocused(true)}
        onPointerDown={() => {
          wasPinnedRef.current = pinned;
        }}
        onClick={(e) => {
          if (e.detail === 0) {
            if (pinned) {
              setPinned(false);
              setFocused(false);
              setHovered(false);
            } else {
              setPinned(true);
            }
            return;
          }
          if (wasPinnedRef.current) {
            setPinned(false);
            setFocused(false);
            setHovered(false);
          } else {
            setPinned(true);
          }
        }}
      >
        math node
      </button>
      {isOpen ? (
        <div className="math-node-popover" role="region" aria-label="Math steps">
          <ul className="math-node-steps">
            {steps.map((step, stepIdx) => (
              <li key={`${stepIdx}-${step}`} className="math-node-step">
                {step}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </span>
  );
}

const INTERNAL_EXTRA_DISPLAY_FIELDS = new Set([
  "amount_base_units",
  "token_address",
  "action",
  "spender_label",
  "chain_id",
  "slippage_used_bps",
  "slippage_bps",
  "exchange_label",
  "recipient",
  "amount",
  "token",
  "spender",
]);

function resolveArgDisplayValue(
  arg: string,
  request: PendingRequestState
): string | null {
  const displayMap = new Map<string, string>();
  for (const [k, v] of request.extraDisplay) {
    if (v !== "") {
      displayMap.set(k, v);
    }
  }

  const action = displayMap.get("action");
  const isSwap = action === "swap" || action === "swap_and_send";

  let candidateKeys: string[];
  if (arg === "to") {
    candidateKeys = isSwap ? ["to_token", "to", "recipient"] : ["to", "recipient", "to_token"];
  } else if (arg === "to_address") {
    candidateKeys = ["recipient", "to_address", "to"];
  } else if (arg === "from") {
    candidateKeys = isSwap ? ["from_token", "from"] : ["from", "from_token"];
  } else if (arg === "amount") {
    candidateKeys = ["amount", "amount_in"];
  } else if (arg === "token") {
    candidateKeys = ["token", "from_token"];
  } else if (arg === "spender") {
    candidateKeys = ["spender"];
  } else if (arg === "deadline" || arg === "expiration") {
    candidateKeys = [arg, "deadline", "expiration"];
  } else {
    candidateKeys = [arg];
  }

  for (const key of candidateKeys) {
    const val = displayMap.get(key);
    if (val !== undefined && val !== "") {
      return val;
    }
  }

  const previewFields = request.walletPreview;
  if (previewFields.length > 0) {
    const isTx = request.kind === "transaction";
    const previewKeys: string[] = [];
    if (arg === "to" || arg === "to_address") {
      if (isTx) previewKeys.push("to");
    } else if (arg === "amount") {
      if (!isTx) previewKeys.push("amount", "details.amount", "value");
    } else if (arg === "token") {
      if (!isTx) previewKeys.push("token", "details.token");
    } else if (arg === "spender") {
      if (!isTx) previewKeys.push("spender");
    } else if (arg === "deadline" || arg === "expiration") {
      if (!isTx) {
        previewKeys.push(arg, "details.expiration", "sigDeadline", "deadline", "expiration");
      }
    } else if (!isTx) {
      previewKeys.push(arg);
    }

    for (const pKey of previewKeys) {
      const match = previewFields.find((row) => row.field === pKey);
      if (match && match.rawValue && match.rawValue !== "(none)") {
        return match.rawValue;
      }
    }
    if (!isTx) {
      const leafMatch = previewFields.find(
        (row) => !row.field.startsWith("domain.") && row.field.split(".").pop() === arg
      );
      if (leafMatch && leafMatch.rawValue) {
        return leafMatch.rawValue;
      }
    }
  }

  return null;
}

const SOURCE_DESC_CAP = 55;
const WALLET_EXPLANATION_CAP = 60;

export function ApprovalCard({ request, onApprove, onDeny, displayNames }: ApprovalCardProps) {
  const names = request.displayNames ?? displayNames;
  const [showRaw, setShowRaw] = useState(request.summary === null);
  const [showAllData, setShowAllData] = useState(false);
  const [expandedDescs, setExpandedDescs] = useState<Record<string, boolean>>({});

  useEffect(() => {
    setExpandedDescs({});
  }, [request.id]);

  function toggleDesc(key: string) {
    setExpandedDescs((prev) => ({ ...prev, [key]: !prev[key] }));
  }

  const summary = request.summary;
  const sourceEntries = summary ? Object.entries(summary.sources) : [];
  const visibleExtraDisplay = request.extraDisplay.filter(
    ([k]) => !INTERNAL_EXTRA_DISPLAY_FIELDS.has(k)
  );
  const internalExtraDisplay = request.extraDisplay.filter(([k]) =>
    INTERNAL_EXTRA_DISPLAY_FIELDS.has(k)
  );
  const anyUntrusted =
    summary !== null &&
    (summary.lines.some((l) => getLineProvenanceBadges(l).isUntrusted) ||
      sourceEntries.some(([, src]) => getLineProvenanceBadges(src).isUntrusted));

  return (
    <section
      id="request"
      className={anyUntrusted ? "card approval-card approval-card-alert" : "card approval-card"}
      aria-labelledby="approval-heading"
      aria-live="assertive"
    >
      <div className="approval-header">
        <div>
          <span className="approval-kicker">
            {request.autoApproved
              ? "Session policy auto-approval"
              : "Wallet signing request"}
          </span>
          <h2 id="approval-heading">
            {request.phase === "mined"
              ? request.kind === "typed_data"
                ? "Signed"
                : "Mined"
              : request.phase === "rejected"
                ? "Rejected by you"
                : request.phase === "awaiting_receipt"
                  ? "Sent"
                  : request.autoApproved || request.phase === "awaiting_wallet"
                    ? "Waiting for wallet"
                    : "Approval required"}
          </h2>
        </div>

        {request.autoApproved ? (
          <span className="auto-approved">Auto-approved by session policy</span>
        ) : null}
      </div>

      {summary ? (
        <div id="req-summary-box" className="summary-box">
          <h3 className="summary-title">
            {annotateAddressesWithNames(summary.title, names, { full: true })}
          </h3>

          {summary.lines.length > 0 ? (
            <ul className="summary-lines">
              {summary.lines.map((line, idx) => {
                const { isUntrusted, badges } = getLineProvenanceBadges(line);
                const displayLine = stripLineProvenanceBrackets(line);
                const mathSteps = summary.lineMath?.[String(idx)];
                return (
                  <li
                    key={`${idx}-${line.slice(0, 24)}`}
                    className={isUntrusted ? "summary-line untrusted" : "summary-line"}
                  >
                    <span className="summary-line-main">
                      <span className="summary-line-text">
                        {annotateAddressesWithNames(displayLine, names, { full: true })}
                      </span>
                      {mathSteps && mathSteps.length > 0 ? (
                        <MathNodeControl
                          steps={mathSteps}
                          resetKey={`${request.id}:${idx}`}
                        />
                      ) : null}
                    </span>
                    {badges.length > 0 ? (
                      <span className="provenance-badges">
                        {badges.map((b) => (
                          <span
                            key={b}
                            className={
                              b === "UNTRUSTED"
                                ? "provenance-badge provenance-badge-danger"
                                : b === "calculated"
                                  ? "provenance-badge provenance-badge-neutral"
                                  : "provenance-badge"
                            }
                          >
                            {b}
                          </span>
                        ))}
                      </span>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          ) : null}

          {summary.authorises ? (
            <div className="authorises-box">
              <strong className="authorises-label">What signing authorises</strong>
              <p className="authorises-text">
                {annotateAddressesWithNames(summary.authorises, names, { full: true })}
              </p>
            </div>
          ) : null}

          {sourceEntries.length > 0 ? (
            <div className="sources-section">
              <h4>Value sources</h4>
              <dl className="kv-grid">
                {sourceEntries.map(([arg, src]) => {
                  const { isUntrusted, badges } = getLineProvenanceBadges(src);
                  const argValue = resolveArgDisplayValue(arg, request);
                  const badgeClass = isUntrusted
                    ? "provenance-badge provenance-badge-danger"
                    : badges.includes("from ENS") || badges.includes("from chain")
                      ? "provenance-badge"
                      : "provenance-badge provenance-badge-neutral";
                  const descKey = `src:${arg}`;
                  const isLong = src.length > SOURCE_DESC_CAP;
                  const isExpanded = Boolean(expandedDescs[descKey]);
                  const displaySrc =
                    isLong && !isExpanded
                      ? src.slice(0, SOURCE_DESC_CAP).trimEnd()
                      : src;
                  return (
                    <div key={arg} className="kv-row">
                      <dt>{arg}</dt>
                      <dd className="source-arg-val-cell">
                        {argValue !== null ? (
                          <span className="source-arg-value">
                            {formatAddressWithName(argValue, names, { full: true })}
                          </span>
                        ) : (
                          <span className="source-arg-empty">—</span>
                        )}
                      </dd>
                      <dd
                        className={
                          isUntrusted
                            ? "source-desc-cell untrusted-inline"
                            : "source-desc-cell"
                        }
                      >
                        <span className={`${badgeClass} source-desc-badge`}>
                          {displaySrc}
                        </span>
                        {isLong ? (
                          <button
                            type="button"
                            className="desc-expand-btn"
                            aria-expanded={isExpanded}
                            title={
                              isExpanded
                                ? "Collapse description"
                                : "Expand full description"
                            }
                            onClick={() => toggleDesc(descKey)}
                          >
                            {isExpanded ? "▲" : "..."}
                          </button>
                        ) : null}
                      </dd>
                    </div>
                  );
                })}
              </dl>
            </div>
          ) : null}
        </div>
      ) : (
        <div id="req-summary-box" className="summary-box">
          <p className="warning">
            No verified summary was supplied for this signing request. Approval is disabled for your safety; review the raw request below and deny it.
          </p>
          {request.fallbackSummary ? (
            <p id="req-summary" className="fallback-summary">
              {annotateAddressesWithNames(request.fallbackSummary, names, { full: true })}
            </p>
          ) : null}
        </div>
      )}

      {visibleExtraDisplay.length > 0 ? (
        <dl id="req-display" className="kv-grid extra-display">
          {visibleExtraDisplay.map(([k, v]) => (
            <div key={k} className="kv-row">
              <dt>{k}</dt>
              <dd>{annotateAddressesWithNames(v, names, { full: true })}</dd>
            </div>
          ))}
        </dl>
      ) : null}

      <div className="wallet-preview-box" aria-labelledby="wallet-preview-heading">
        <h3 id="wallet-preview-heading" className="wallet-preview-title">
          What your wallet will show
        </h3>
        <p className="wallet-preview-intro">
          Your wallet shows these raw values. They mean the same as the summary
          above. If any of them differs from what you see in the wallet, reject
          it there.
        </p>
        {request.walletPreview.length > 0 ? (
          <dl className="kv-grid wallet-preview-list">
            {request.walletPreview.map((row, idx) => {
              if (row.isTxData) {
                const canExpand = row.rawValue.length > 10;
                const displayed =
                  canExpand && !showAllData ? row.rawValue.slice(0, 10) : row.rawValue;
                const bytes = row.byteLength ?? 0;
                const byteLabel = `${bytes} ${bytes === 1 ? "byte" : "bytes"}`;
                return (
                  <div key={`${idx}-${row.field}`} className="kv-row wallet-preview-row">
                    <dt className="wallet-preview-key">
                      <code>{row.field}</code>
                    </dt>
                    <dd className="wallet-preview-val">
                      <code className="wallet-preview-raw">{displayed}</code>
                      <span className="wallet-preview-note"> ({byteLabel})</span>
                      {canExpand ? (
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm wallet-preview-toggle"
                          aria-expanded={showAllData}
                          onClick={() => setShowAllData((prev) => !prev)}
                        >
                          {showAllData ? "Show less" : "Show all"}
                        </button>
                      ) : null}
                    </dd>
                  </div>
                );
              }
              const explanation = row.explanation;
              const expKey = `wp:${idx}:${row.field}`;
              const expLong = Boolean(
                explanation && explanation.length > WALLET_EXPLANATION_CAP
              );
              const expExpanded = Boolean(expandedDescs[expKey]);
              const displayExp =
                explanation && expLong && !expExpanded
                  ? explanation.slice(0, WALLET_EXPLANATION_CAP).trimEnd()
                  : explanation;
              const mappedName =
                /^0x[0-9a-fA-F]{40}$/.test(row.rawValue) && names
                  ? names[row.rawValue.toLowerCase()]
                  : undefined;
              return (
                <div key={`${idx}-${row.field}`} className="kv-row wallet-preview-row">
                  <dt className="wallet-preview-key">
                    <code>{row.field}</code>
                  </dt>
                  <dd className="wallet-preview-val">
                    {mappedName ? <span>{mappedName} — </span> : null}
                    <code className="wallet-preview-raw">{row.rawValue}</code>
                    {displayExp ? (
                      expLong ? (
                        <span className="wallet-preview-desc-wrap">
                          <span className="wallet-preview-note"> — {displayExp}</span>
                          <button
                            type="button"
                            className="desc-expand-btn"
                            aria-expanded={expExpanded}
                            title={
                              expExpanded
                                ? "Collapse description"
                                : "Expand full description"
                            }
                            onClick={() => toggleDesc(expKey)}
                          >
                            {expExpanded ? "▲" : "..."}
                          </button>
                        </span>
                      ) : (
                        <span className="wallet-preview-note"> — {displayExp}</span>
                      )
                    ) : null}
                  </dd>
                </div>
              );
            })}
          </dl>
        ) : (
          <p className="muted-text">No raw fields supplied in request.</p>
        )}
      </div>

      <div className="raw-toggle-row">
        <button
          type="button"
          className="btn btn-ghost"
          aria-expanded={showRaw}
          onClick={() => setShowRaw((prev) => !prev)}
        >
          {showRaw ? "Hide raw request" : "Show raw request"}
        </button>
      </div>

      {showRaw ? (
        <div className="approval-raw-details">
          {internalExtraDisplay.length > 0 ? (
            <dl id="req-internal-display" className="kv-grid extra-display">
              {internalExtraDisplay.map(([k, v]) => (
                <div key={k} className="kv-row">
                  <dt>{k}</dt>
                  <dd>{annotateAddressesWithNames(v, names, { full: true })}</dd>
                </div>
              ))}
            </dl>
          ) : null}
          <pre id="req-raw" className="raw-box">
            {request.rawJson}
          </pre>
        </div>
      ) : null}

      {request.phase === "awaiting_user" ? (
        <div className="approval-actions">
          {summary ? (
            <button
              id="approve"
              type="button"
              className="btn btn-primary"
              onClick={onApprove}
            >
              Approve
            </button>
          ) : null}
          <button
            id="deny"
            type="button"
            className="btn btn-danger"
            onClick={onDeny}
          >
            Deny
          </button>
        </div>
      ) : request.phase === "awaiting_wallet" ? (
        <div className="wallet-handoff-status">
          <p className="muted-text" role="status">
            Waiting for wallet
          </p>
          <div className="wallet-pointer" role="status" aria-live="polite">
            <span className="wallet-pointer-text">
              Approve or reject in your wallet extension. If no window opened,
              click the wallet&apos;s icon in the browser toolbar.
            </span>
            <span className="wallet-pointer-arrow" aria-hidden="true" />
          </div>
        </div>
      ) : request.phase === "mined" ? (
        // Mined (or signed for typed_data); the app now checks the receipt/result before reporting it.
        <p className="approval-verifying" role="status" aria-live="polite">
          <span className="approval-spinner" aria-hidden="true" />
          {request.kind === "typed_data"
            ? "Signed. Finishing up…"
            : "Mined. Verifying the transaction…"}
        </p>
      ) : request.phase === "rejected" ? (
        <p className="muted-text" role="status">
          Rejected by you in your wallet. Nothing was sent.
        </p>
      ) : (
        <p className="muted-text" role="status">
          Sent, waiting for confirmation…
        </p>
      )}
    </section>
  );
}
