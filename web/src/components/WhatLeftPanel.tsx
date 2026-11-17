import { useEffect, useState } from "react";
import { formatEgressKindLabel, formatEgressSummaryLine } from "../state";
import type { EgressRecord, EgressSummary, RunPhase } from "../types";

export interface WhatLeftPanelProps {
  phase: RunPhase;
  egress: EgressSummary | null;
}

function isCloudReaderRecord(rec: EgressRecord): boolean {
  return (
    rec.kind === "cloud_model" &&
    (rec.purpose === "reading a document" || rec.purpose === "reading a web page")
  );
}

export function WhatLeftPanel({ phase, egress }: WhatLeftPanelProps) {
  const [open, setOpen] = useState(false);
  const finished = phase === "done" || phase === "error";

  useEffect(() => {
    if (!finished) {
      setOpen(false);
    }
  }, [finished]);

  if (phase === "idle") {
    return null;
  }

  const records = egress?.records ?? [];
  const hasCloudReader = records.some(isCloudReaderRecord);
  const summaryLine = formatEgressSummaryLine(phase, egress);

  return (
    <section className="card what-left-card" aria-labelledby="what-left-heading">
      <div className="section-header">
        <h2 id="what-left-heading">What left this computer</h2>
        <button
          type="button"
          className="btn btn-secondary what-left-toggle"
          aria-expanded={open}
          aria-controls="what-left-details"
          onClick={() => setOpen((prev) => !prev)}
        >
          {open ? "Hide details" : "Show details"}
        </button>
      </div>

      <p className="what-left-summary">{summaryLine}</p>

      {open ? (
        <div id="what-left-details" className="what-left-details">
          {!finished ? (
            <p className="muted">Outbound records will appear here when the run finishes.</p>
          ) : (
            <>
              <p className="what-left-note">
                This is exactly what was sent. Addresses, amounts and names appear as placeholders
                because that is how they were sent.
              </p>

              {egress?.rpc_label || egress?.model_label || egress?.cloud_model_label || egress?.exchange_label ? (
                <dl className="kv-grid egress-record-meta">
                  {egress.rpc_label ? (
                    <div className="kv-row">
                      <dt>RPC node</dt>
                      <dd>
                        {egress.rpc_label}
                        {egress.rpc_verified === true
                          ? " (verified by Helios)"
                          : egress.rpc_verified === false
                            ? " (not verified)"
                            : ""}
                      </dd>
                    </div>
                  ) : null}
                  {egress.model_label ? (
                    <div className="kv-row">
                      <dt>Model</dt>
                      <dd>{egress.model_label}</dd>
                    </div>
                  ) : null}
                  {egress.cloud_model_label ? (
                    <div className="kv-row">
                      <dt>Cloud model</dt>
                      <dd>{egress.cloud_model_label}</dd>
                    </div>
                  ) : null}
                  {egress.exchange_label ? (
                    <div className="kv-row">
                      <dt>Exchange</dt>
                      <dd>{egress.exchange_label}</dd>
                    </div>
                  ) : null}
                </dl>
              ) : null}

              {hasCloudReader ? (
                <p className="what-left-reader-note">
                  This includes the text of your document or the web page.
                </p>
              ) : null}

              {egress?.signing_steps && egress.signing_steps.length > 0 ? (
                <div className="egress-signing-steps">
                  <h4>Signing actions</h4>
                  <dl className="kv-grid egress-record-meta">
                    {egress.signing_steps.map((step) => (
                      <div className="kv-row" key={step.id}>
                        <dt>
                          <code>{step.id}</code> ({step.tool})
                        </dt>
                        <dd>{step.approval}</dd>
                      </div>
                    ))}
                  </dl>
                </div>
              ) : null}

              {records.length === 0 ? (
                <p className="muted">No outbound requests left this computer during this run.</p>
              ) : (
                <div className="egress-record-list">
                  {records.map((rec, index) => (
                    <article className="egress-record" key={`${rec.kind}-${index}`}>
                      <dl className="kv-grid egress-record-meta">
                        <div className="kv-row">
                          <dt>Recipient</dt>
                          <dd className="egress-recipient-cell">
                            <span className="egress-kind-pill">
                              {formatEgressKindLabel(rec.kind)}
                            </span>
                            {rec.label ? <span>{rec.label}</span> : null}
                            <code>{rec.host}</code>
                          </dd>
                        </div>
                        <div className="kv-row">
                          <dt>Why</dt>
                          <dd>{rec.purpose}</dd>
                        </div>
                      </dl>

                      {isCloudReaderRecord(rec) ? (
                        <p className="what-left-reader-note">
                          This includes the text of your document or the web page.
                        </p>
                      ) : null}

                      {rec.kind === "rpc" ? (
                        <p className="what-left-reader-note">
                          This remote RPC provider sees your account address and the read requests.
                        </p>
                      ) : null}

                      {rec.truncated ? (
                        <p className="egress-truncated">
                          Truncated to {rec.sent.length.toLocaleString()} of{" "}
                          {(rec.original_length ?? rec.sent.length).toLocaleString()} characters.
                        </p>
                      ) : null}

                      <pre className="egress-sent-box" aria-label={`Exact text sent to ${rec.host}`}>
                        <code>{rec.sent}</code>
                      </pre>
                    </article>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      ) : null}
    </section>
  );
}
