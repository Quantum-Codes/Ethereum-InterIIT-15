import { useEffect, useState } from "react";
import { formatEgressKindLabel, formatEgressSummaryLine } from "../state";
import type { EgressRecord, EgressSummary, RunPhase } from "../types";

export interface WhatLeftPanelProps {
  phase: RunPhase;
  egress: EgressSummary | null;
  runRecord?: Record<string, unknown> | null;
  heading?: string;
  maximised?: boolean;
  onToggleMaximise?: () => void;
}

function downloadRunRecord(record: Record<string, unknown>) {
  const id = typeof record.id === "string" && record.id.trim() ? record.id.trim() : "run";
  const blob = new Blob([JSON.stringify(record, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `run-record-${id}.json`;
  link.click();
  URL.revokeObjectURL(url);
}

function sourceLabel(source: string | undefined): string | null {
  if (source === "wallet") return "not controlled by this app";
  if (source === "access_layer") return "sent by access layer";
  return null;
}

function isCloudReaderRecord(rec: EgressRecord): boolean {
  return (
    rec.kind === "cloud_model" &&
    (rec.purpose === "reading a document" || rec.purpose === "reading a web page")
  );
}

export function WhatLeftPanel({
  phase,
  egress,
  runRecord,
  heading = "What left this computer",
  maximised = false,
  onToggleMaximise,
}: WhatLeftPanelProps) {
  const [open, setOpen] = useState(false);
  const [expandedRecords, setExpandedRecords] = useState<Record<number, boolean>>({});
  const finished = phase === "done" || phase === "error";
  const recordToSave = runRecord ?? egress?.run_record ?? null;

  useEffect(() => {
    if (!finished) {
      setOpen(false);
      setExpandedRecords({});
    }
  }, [finished]);

  useEffect(() => {
    setExpandedRecords({});
  }, [egress]);

  const records = egress?.records ?? [];
  const hasCloudReader = records.some(isCloudReaderRecord);
  const summaryLine =
    phase === "idle" && !egress
      ? "No outbound requests yet. Run a request to inspect what leaves this computer."
      : formatEgressSummaryLine(phase, egress);

  return (
    <section className="card what-left-card" aria-labelledby="what-left-heading">
      <div className="section-header">
        <div className="what-left-title-row">
          <h2 id="what-left-heading">{heading}</h2>
          {onToggleMaximise ? (
            <button
              type="button"
              className="sayit-egress-max-btn"
              title={maximised ? "Minimise vertically" : "Maximise vertically"}
              aria-label={maximised ? "Minimise vertically" : "Maximise vertically"}
              aria-pressed={maximised}
              onClick={onToggleMaximise}
            >
              {maximised ? (
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <path
                    d="M8 4l4 4 4-4M12 8V2M8 20l4-4 4 4M12 16v6"
                    stroke="currentColor"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              ) : (
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <path
                    d="M8 7l4-4 4 4M12 3v6M8 17l4 4 4-4M12 21v-6"
                    stroke="currentColor"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              )}
            </button>
          ) : null}
        </div>
        <div className="what-left-actions">
          {finished && recordToSave ? (
            <a
              href={`data:application/json;charset=utf-8,${encodeURIComponent(JSON.stringify(recordToSave, null, 2))}`}
              download={`run-record-${typeof recordToSave.id === "string" ? recordToSave.id : "run"}.json`}
              className="btn btn-secondary what-left-toggle save-run-record-link"
              onClick={(e) => {
                try {
                  downloadRunRecord(recordToSave);
                  e.preventDefault();
                } catch {
                  // Fall back to native data URI download
                }
              }}
            >
              Save run record
            </a>
          ) : null}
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
      </div>

      <p className="what-left-summary">{summaryLine}</p>
      {finished ? (
        <p className="what-left-timing">As of the end of the run</p>
      ) : phase !== "idle" ? (
        <p className="what-left-timing">Updates when the run finishes</p>
      ) : null}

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

              {egress?.rpc_label ||
              egress?.model_label ||
              egress?.cloud_model_label ||
              egress?.exchange_label ||
              egress?.search_label ? (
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
                  {egress.search_label ? (
                    <div className="kv-row">
                      <dt>Web search</dt>
                      <dd>{egress.search_label}</dd>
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
                  {records.map((rec, index) => {
                    const isExpanded = Boolean(expandedRecords[index]);
                    const srcPill = sourceLabel(rec.source);
                    const destination =
                      rec.label && rec.label !== rec.host
                        ? `${rec.label} (${rec.host})`
                        : rec.host;
                    const summaryText = rec.purpose
                      ? `${destination} — ${rec.purpose}`
                      : destination;
                    const detailsId = `egress-record-details-${index}`;

                    return (
                      <article className="egress-record" key={`${rec.kind}-${index}`}>
                        <div className="egress-record-header">
                          <div className="egress-record-summary">
                            <span className="egress-kind-pill">
                              {formatEgressKindLabel(rec.kind)}
                            </span>
                            <span className="egress-record-summary-text">{summaryText}</span>
                            {srcPill ? (
                              <span
                                className={`egress-source-tag ${
                                  rec.source === "wallet" ? "tag-wallet" : "tag-access-layer"
                                }`}
                              >
                                {srcPill}
                              </span>
                            ) : null}
                          </div>
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm egress-record-toggle"
                            aria-expanded={isExpanded}
                            aria-controls={detailsId}
                            onClick={() =>
                              setExpandedRecords((prev) => ({
                                ...prev,
                                [index]: !prev[index],
                              }))
                            }
                          >
                            {isExpanded ? "Hide details" : "Show details"}
                          </button>
                        </div>

                        {isExpanded ? (
                          <div id={detailsId} className="egress-record-details">
                            <dl className="kv-grid egress-record-meta">
                              <div className="kv-row">
                                <dt>Recipient</dt>
                                <dd className="egress-recipient-cell">
                                  <span className="egress-kind-pill">
                                    {formatEgressKindLabel(rec.kind)}
                                  </span>
                                  {rec.source ? (
                                    <span
                                      className={`egress-source-tag ${
                                        rec.source === "wallet" ? "tag-wallet" : "tag-access-layer"
                                      }`}
                                    >
                                      {rec.source === "wallet" ? "not controlled by this app" : "access layer"}
                                    </span>
                                  ) : null}
                                  {rec.label ? <span>{rec.label}</span> : null}
                                  <code>{rec.host}</code>
                                </dd>
                              </div>
                              <div className="kv-row">
                                <dt>Why</dt>
                                <dd>{rec.purpose}</dd>
                              </div>
                              {rec.source ? (
                                <div className="kv-row">
                                  <dt>Origin</dt>
                                  <dd>
                                    {rec.source === "wallet"
                                      ? "Wallet traffic (not controlled by this app)"
                                      : "Sent by access layer"}
                                  </dd>
                                </div>
                              ) : null}
                              {rec.disclosed ? (
                                <div className="kv-row">
                                  <dt>What left</dt>
                                  <dd>
                                    {rec.disclosed}
                                    {srcPill ? ` (${srcPill})` : ""}
                                    {rec.route === "tor" ? (
                                      <>
                                        {" "}
                                        <span className="provenance-badge">via Tor</span>
                                      </>
                                    ) : rec.route === "own_ip" ? (
                                      <>
                                        {" "}
                                        <span className="provenance-badge">from your own IP</span>
                                      </>
                                    ) : null}
                                  </dd>
                                </div>
                              ) : null}
                            </dl>

                            {isCloudReaderRecord(rec) ? (
                              <p className="what-left-reader-note">
                                This includes the text of your document or the web page.
                              </p>
                            ) : null}

                            {rec.unlinkable ? (
                              <p className="what-left-reader-note">
                                Sent unlinkably via {rec.provider ?? "Open Anonymity (zk-API)"}. The short-lived key is not tied to your payment or to your other requests, but the provider still sees this computer's IP address and the masked prompt text shown below.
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
                          </div>
                        ) : null}
                      </article>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>
      ) : null}
    </section>
  );
}
