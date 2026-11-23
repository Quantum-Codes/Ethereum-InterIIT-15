import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import {
  explainRunError,
  formatOutputSourceBadge,
  formatSigningOutputSummary,
  renderTimeMarkers,
} from "../state";
import type { DoneRow, RunError, RunPhase } from "../types";

export interface ResultPanelProps {
  phase: RunPhase;
  doneRows: DoneRow[];
  error: RunError | null;
  onStartOver: () => void;
  onOpenCapSettings?: () => void;
}

export function ResultPanel({
  phase,
  doneRows,
  error,
  onStartOver,
  onOpenCapSettings,
}: ResultPanelProps) {
  const [copiedHashKey, setCopiedHashKey] = useState<string | null>(null);
  const [expandedRows, setExpandedRows] = useState<Record<string, boolean>>({});
  const [showErrorDetails, setShowErrorDetails] = useState(false);
  const [errorOverlayOpen, setErrorOverlayOpen] = useState(false);

  useEffect(() => {
    if (error) {
      setErrorOverlayOpen(true);
      setShowErrorDetails(false);
    } else {
      setErrorOverlayOpen(false);
    }
  }, [error]);

  if (phase !== "done" && phase !== "error" && doneRows.length === 0 && error === null) {
    return null;
  }

  const handleCopyHash = (key: string, hash: string) => {
    if (!navigator.clipboard) return;
    void navigator.clipboard.writeText(hash).then(() => {
      setCopiedHashKey(key);
      window.setTimeout(() => setCopiedHashKey(null), 1800);
    });
  };

  return (
    <section className="scs-result-section" aria-labelledby="result-heading">
      {error ? (
        <>
          <div
            id="run-error"
            className="sayit-chat-error-rect"
            role="alert"
            onClick={() => setErrorOverlayOpen(true)}
            title="Click to open error warning"
          >
            <p className="sayit-chat-error-rect-text">
              {explainRunError(error.module, error.code, error.message)}
            </p>
          </div>

          {errorOverlayOpen && typeof document !== "undefined"
            ? createPortal(
                <div
                  className="sayit-error-overlay-backdrop"
                  role="dialog"
                  aria-modal="true"
                  aria-labelledby="result-heading"
                  onMouseDown={() => setErrorOverlayOpen(false)}
                >
                  <div
                    className="sayit-error-overlay-modal"
                    onMouseDown={(event) => event.stopPropagation()}
                  >
                    <div className="sayit-modal-top-row">
                      <div className="sayit-error-overlay-title">TRANSACTION FAILED</div>
                      <button
                        type="button"
                        className="sayit-modal-close-cross"
                        aria-label="Close warning"
                        onClick={() => setErrorOverlayOpen(false)}
                      >
                        ✕
                      </button>
                    </div>

                    <h2 id="result-heading" className="sayit-tx-failed-heading">
                      Run stopped with an error
                    </h2>

                    <div className="sayit-tx-failed-actions">
                      {onOpenCapSettings ? (
                        <button
                          type="button"
                          className="btn btn-secondary"
                          onClick={() => {
                            setErrorOverlayOpen(false);
                            onOpenCapSettings();
                          }}
                        >
                          Adjust Caps in Settings
                        </button>
                      ) : null}
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        aria-expanded={showErrorDetails}
                        onClick={() => setShowErrorDetails((prev) => !prev)}
                      >
                        {showErrorDetails ? "Hide details" : "Show details"}
                      </button>
                    </div>

                    {showErrorDetails ? (
                      <dl className="kv-grid sayit-tx-failed-details">
                        <div className="kv-row">
                          <dt>Module</dt>
                          <dd>
                            <code>{error.module}</code>
                          </dd>
                        </div>
                        <div className="kv-row">
                          <dt>Code</dt>
                          <dd>
                            <code>{error.code}</code>
                          </dd>
                        </div>
                        {error.message ? (
                          <div className="kv-row">
                            <dt>Message</dt>
                            <dd>{error.message}</dd>
                          </div>
                        ) : null}
                        {error.hash ? (
                          <div className="kv-row">
                            <dt>Transaction</dt>
                            <dd>
                              <code className="tx-hash">{error.hash}</code>
                              <button
                                type="button"
                                className="btn btn-ghost btn-sm"
                                onClick={() => handleCopyHash("error", error.hash!)}
                              >
                                {copiedHashKey === "error" ? "Copied" : "Copy hash"}
                              </button>
                            </dd>
                          </div>
                        ) : null}
                      </dl>
                    ) : null}
                  </div>
                </div>,
                document.body
              )
            : null}
        </>
      ) : null}

      {doneRows.length > 0 || (phase === "done" && !error) ? (
        <div className="sayit-result-card">
          {!error ? (
            <div className="section-header">
              <div className="title-with-id">
                <span className="badge badge-ok">TRANSACTION CONFIRMED</span>
                <h2 id="result-heading">Result</h2>
              </div>
            </div>
          ) : null}

          {doneRows.length > 0 ? (
            <div className="table-wrap">
              <table id="run-table" className="result-table">
                <thead>
                  <tr>
                    <th>ID</th>
                    <th>Tool</th>
                    <th>Status</th>
                    <th>Detail</th>
                  </tr>
                </thead>
                <tbody id="run-table-body">
                  {doneRows.map((row) => {
                    const hashKey = `${row.id}-${row.txHash ?? ""}`;
                    const sourceBadge = formatOutputSourceBadge(row.source);
                    return (
                      <tr key={row.id}>
                        <td>
                          <code>{row.id}</code>
                        </td>
                        <td>
                          <code>{row.tool}</code>
                        </td>
                        <td>
                          <span>{row.status}</span>
                          {row.approval ? (
                            <span className="auto-approved">{row.approval}</span>
                          ) : row.autoApproved ? (
                            <span className="auto-approved">
                              sent without a click (under limit)
                            </span>
                          ) : null}
                        </td>
                        <td>
                          {row.error !== undefined ? (
                            <span className="row-error">error: {row.error}</span>
                          ) : (
                            <div className="row-output-cell">
                              {row.output !== undefined ? (
                                (() => {
                                  const signingSummary = formatSigningOutputSummary(row.output);
                                  if (signingSummary) {
                                    const isExpanded = Boolean(expandedRows[row.id]);
                                    return (
                                      <div className="signing-output-block">
                                        <div className="signing-output-header">
                                          <span className="signing-output-headline">
                                            {signingSummary.headline}
                                          </span>
                                          <button
                                            type="button"
                                            className="btn btn-ghost btn-sm"
                                            aria-expanded={isExpanded}
                                            onClick={() =>
                                              setExpandedRows((prev) => ({
                                                ...prev,
                                                [row.id]: !prev[row.id],
                                              }))
                                            }
                                          >
                                            {isExpanded ? "Hide details" : "Show details"}
                                          </button>
                                        </div>
                                        {isExpanded ? (
                                          <pre className="raw-box">{signingSummary.rawPretty}</pre>
                                        ) : null}
                                      </div>
                                    );
                                  }
                                  if (sourceBadge) {
                                    return (
                                      <div className="sourced-output-block">
                                        <div className="sourced-output-header">
                                          <span className="provenance-badge">{sourceBadge}</span>
                                        </div>
                                        <p className="sourced-output-text">{row.output}</p>
                                      </div>
                                    );
                                  }
                                  return (
                                    <span>{renderTimeMarkers(row.output, row.receivedAt)}</span>
                                  );
                                })()
                              ) : null}
                              {row.txHash ? (
                                <div className="tx-hash-row">
                                  <code className="tx-hash">{row.txHash}</code>
                                  <button
                                    type="button"
                                    className="btn btn-ghost btn-sm"
                                    onClick={() => handleCopyHash(hashKey, row.txHash!)}
                                  >
                                    {copiedHashKey === hashKey ? "Copied" : "Copy hash"}
                                  </button>
                                </div>
                              ) : null}
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="muted-text">Run completed with no result rows.</p>
          )}
        </div>
      ) : null}
    </section>
  );
}
