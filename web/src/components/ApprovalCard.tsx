import { useState } from "react";
import { getLineProvenanceBadges } from "../state";
import type { PendingRequestState } from "../types";

export interface ApprovalCardProps {
  request: PendingRequestState;
  onApprove: () => void;
  onDeny: () => void;
}

export function ApprovalCard({ request, onApprove, onDeny }: ApprovalCardProps) {
  const [showRaw, setShowRaw] = useState(request.summary === null);

  const summary = request.summary;
  const sourceEntries = summary ? Object.entries(summary.sources) : [];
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
            {request.autoApproved || request.phase === "awaiting_wallet"
              ? "Confirm in wallet"
              : "Approval required"}
          </h2>
        </div>

        {request.autoApproved ? (
          <span className="auto-approved">Auto-approved by session policy</span>
        ) : null}
      </div>

      {summary ? (
        <div id="req-summary-box" className="summary-box">
          <h3 className="summary-title">{summary.title}</h3>

          {summary.lines.length > 0 ? (
            <ul className="summary-lines">
              {summary.lines.map((line, idx) => {
                const { isUntrusted, badges } = getLineProvenanceBadges(line);
                return (
                  <li
                    key={`${idx}-${line.slice(0, 24)}`}
                    className={isUntrusted ? "summary-line untrusted" : "summary-line"}
                  >
                    <span className="summary-line-text">{line}</span>
                    {badges.length > 0 ? (
                      <span className="provenance-badges">
                        {badges.map((b) => (
                          <span
                            key={b}
                            className={
                              b === "UNTRUSTED"
                                ? "provenance-badge provenance-badge-danger"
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
              <p className="authorises-text">{summary.authorises}</p>
            </div>
          ) : null}

          {sourceEntries.length > 0 ? (
            <div className="sources-section">
              <h4>Value sources</h4>
              <dl className="kv-grid">
                {sourceEntries.map(([arg, src]) => {
                  const { isUntrusted, badges } = getLineProvenanceBadges(src);
                  return (
                    <div key={arg} className="kv-row">
                      <dt>{arg}</dt>
                      <dd className={isUntrusted ? "untrusted-inline" : undefined}>
                        <span>{src}</span>
                        {badges.map((b) => (
                          <span
                            key={b}
                            className={
                              b === "UNTRUSTED"
                                ? "provenance-badge provenance-badge-danger"
                                : "provenance-badge"
                            }
                          >
                            {b}
                          </span>
                        ))}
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
          <p className="warning">No summary supplied</p>
          {request.fallbackSummary ? (
            <p id="req-summary" className="fallback-summary">
              {request.fallbackSummary}
            </p>
          ) : null}
        </div>
      )}

      {request.extraDisplay.length > 0 ? (
        <dl id="req-display" className="kv-grid extra-display">
          {request.extraDisplay.map(([k, v]) => (
            <div key={k} className="kv-row">
              <dt>{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
      ) : null}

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
        <pre id="req-raw" className="raw-box">
          {request.rawJson}
        </pre>
      ) : null}

      {request.phase === "awaiting_user" ? (
        <div className="approval-actions">
          <button
            id="approve"
            type="button"
            className="btn btn-primary"
            onClick={onApprove}
          >
            Approve
          </button>
          <button
            id="deny"
            type="button"
            className="btn btn-danger"
            onClick={onDeny}
          >
            Deny
          </button>
        </div>
      ) : (
        <p className="muted-text" role="status">
          Waiting for your wallet
        </p>
      )}
    </section>
  );
}
