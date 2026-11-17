import { useState } from "react";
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
}

export function ResultPanel({
  phase,
  doneRows,
  error,
  onStartOver,
}: ResultPanelProps) {
  const [copiedHashKey, setCopiedHashKey] = useState<string | null>(null);
  const [expandedRows, setExpandedRows] = useState<Record<string, boolean>>({});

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
    <section className="card result-card" aria-labelledby="result-heading">
      <div className="section-header">
        <h2 id="result-heading">
          {error ? "Run stopped with an error" : "Result"}
        </h2>
        <button type="button" className="btn btn-secondary" onClick={onStartOver}>
          Start over
        </button>
      </div>

      {error ? (
        <div id="run-error" className="error-panel" role="alert">
          <p className="error-plain">
            {explainRunError(error.module, error.code, error.message)}
          </p>
          <dl className="kv-grid">
            <div className="kv-row">
              <dt>Module</dt>
              <dd><code>{error.module}</code></dd>
            </div>
            <div className="kv-row">
              <dt>Code</dt>
              <dd><code>{error.code}</code></dd>
            </div>
            {error.message ? (
              <div className="kv-row">
                <dt>Message</dt>
                <dd>{error.message}</dd>
              </div>
            ) : null}
            {error.hash ? (
              <div className="kv-row">
                <dt>Transaction hash</dt>
                <dd>
                  <div className="tx-hash-row">
                    <code className="tx-hash">{error.hash}</code>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => handleCopyHash(`error-${error.hash}`, error.hash!)}
                    >
                      {copiedHashKey === `error-${error.hash}` ? "Copied" : "Copy hash"}
                    </button>
                  </div>
                </dd>
              </div>
            ) : null}
          </dl>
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
                    <td><code>{row.id}</code></td>
                    <td><code>{row.tool}</code></td>
                    <td>
                      <span>{row.status}</span>
                      {row.approval ? (
                        <span className="auto-approved">{row.approval}</span>
                      ) : row.autoApproved ? (
                        <span className="auto-approved">sent without a click (under limit)</span>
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
                              return <span>{renderTimeMarkers(row.output, row.receivedAt)}</span>;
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
      ) : phase === "done" && !error ? (
        <p className="muted-text">Run completed with no result rows.</p>
      ) : null}
    </section>
  );
}
