import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import {
  annotateAddressesWithNames,
  explainRunError,
  explorerTxUrl,
  formatOutputSourceBadge,
  formatSigningOutputSummary,
  renderTimeMarkers,
  shortenAddress,
} from "../state";
import type { DoneRow, RunError, RunPhase } from "../types";

export interface ResultPanelProps {
  phase: RunPhase;
  doneRows: DoneRow[];
  error: RunError | null;
  chainId?: number | null;
  displayNames?: Record<string, string>;
  onOpenCapSettings?: () => void;
  onOpenAiSettings?: () => void;
  onRelogin?: () => void;
}

const FRIENDLY_ROW_TOOLS: Record<string, string> = {
  get_bal: "Check balance",
  allowance: "Check allowance",
  get_permit2_allowance: "Check Permit2 allowance",
  get_permit2_expiry_time: "Check Permit2 expiry",
  check_registry: "Check address book",
  ens_resolve: "Look up ENS name",
  get_exchange_Rate: "Check exchange rate",
  websearch: "Search the web",
  doc_search: "Read document",
  send: "Send",
  swap: "Swap",
  swap_and_send: "Swap and send",
  approve: "Approve spending",
  "approve (reset allowance to zero)": "Reset allowance to zero",
  revoke_allowance: "Revoke allowance",
  permit: "Sign permit",
  approve_permit2: "Approve Permit2",
  sign_permit2_permit: "Sign Permit2 permit",
  set_permit2_allowance: "Set Permit2 allowance",
  transferfrom: "Transfer",
  permit2_transferfrom: "Transfer via Permit2",
  math: "Calculate",
  cond: "Check condition",
  ask_user: "Ask you",
};

function friendlyToolName(tool: string): string {
  return FRIENDLY_ROW_TOOLS[tool] ?? tool.replace(/_/g, " ");
}

const CAP_ERROR_CODES = new Set([
  "over_request_cap",
  "over_request_cap_total",
  "over_recipient_cap",
  "no_cap_set",
]);

const REFUSAL_ERROR_CODES = new Set([
  "cloud_declined",
  "cloud_unconfigured",
  "missing_api_key",
  "cloud_reader_unavailable",
  "search_name_declined",
  "unsupported_action",
  "planner_error",
  "ambiguous_prompt",
  "still_unclear",
  "unknown_contact",
  "secret_in_request",
  "injection_blocked",
  "bad_paste_block",
  "document_needs_explanation",
  "unsupported_attachment_type",
  "too_many_attachments",
  "attachment_too_large",
  "pdf_too_many_pages",
  "pdf_no_visible_text",
  "pdf_rejected",
  "pdf_unreadable",
  "approval_timeout",
  "clarification_timeout",
  "bad_clarification",
  "denied",
  "run_cancelled",
  "cancelled",
]);

const SIGNING_TOOLS = new Set([
  "send",
  "swap",
  "swap_and_send",
  "approve",
  "permit",
  "approve_permit2",
  "sign_permit2_permit",
  "transferfrom",
  "revoke_allowance",
  "reset_allowance",
  "set_permit2_allowance",
  "permit2_transferfrom",
]);

function isSigningTool(tool: string): boolean {
  return SIGNING_TOOLS.has(tool.trim().toLowerCase());
}

function ErrorCrossIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path
        d="M4 4L12 12M12 4L4 12"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
    </svg>
  );
}

const USER_CANCELLED_CODES = new Set([
  "denied",
  "rejected",
  "stopped",
  "run_cancelled",
  "cancelled",
  "plan_declined",
  "cloud_declined",
  "search_name_declined",
]);

function classifyRunError(error: RunError): {
  isCapError: boolean;
  isRefusal: boolean;
  isUserCancelled: boolean;
  bannerTitle: string;
} {
  const isCapError = CAP_ERROR_CODES.has(error.code);
  const isUserCancelled = USER_CANCELLED_CODES.has(error.code);
  const mod = error.module ?? "";
  const isRefusal =
    !isUserCancelled &&
    (isCapError ||
      mod.startsWith("policy") ||
      mod.startsWith("screening") ||
      mod.startsWith("front") ||
      REFUSAL_ERROR_CODES.has(error.code));
  // A web search or document read that found nothing is not a transaction failure.
  const isLookup =
    mod === "tool.websearch" || mod === "tool.doc_search" || mod.startsWith("webfetch");
  const bannerTitle = isUserCancelled
    ? "STOPPED BY YOU"
    : isCapError
      ? "BLOCKED BY YOUR LIMITS"
      : isLookup
        ? error.code === "not_in_page" || error.code === "not_in_source"
          ? "NO ANSWER FOUND"
          : "LOOKUP FAILED"
        : isRefusal
          ? "REQUEST REFUSED"
          : "TRANSACTION FAILED";
  return { isCapError, isRefusal, isUserCancelled, bannerTitle };
}

export function ResultPanel({
  phase,
  doneRows,
  error: rawError,
  chainId = null,
  displayNames,
  onOpenCapSettings,
  onOpenAiSettings,
  onRelogin,
}: ResultPanelProps) {
  const [copiedHashKey, setCopiedHashKey] = useState<string | null>(null);
  const [expandedRows, setExpandedRows] = useState<Record<string, boolean>>({});
  // The result is a small block; opening it shows every value in full in an overlay.
  const [resultOpen, setResultOpen] = useState(false);
  const [showErrorDetails, setShowErrorDetails] = useState(false);
  const [errorOverlayOpen, setErrorOverlayOpen] = useState(false);

  // unknown_contact is shown as a neutral assistant bubble in App.tsx (FIX39), not as an error card.
  const error = rawError && rawError.code !== "unknown_contact" ? rawError : null;

  useEffect(() => {
    if (error) {
      setErrorOverlayOpen(true);
      setShowErrorDetails(false);
    } else {
      setErrorOverlayOpen(false);
    }
  }, [error]);

  const executedRows = doneRows.filter((row) => {
    const st = row.status.trim().toLowerCase();
    return st !== "stray" && st !== "skipped" && !st.startsWith("skipped");
  });

  // A new run (new first row, or no rows) folds the card again.
  const runKey = doneRows.length > 0 ? `${doneRows[0].id}-${doneRows[0].receivedAt}` : "none";
  useEffect(() => {
    setResultOpen(false);
  }, [runKey]);

  useEffect(() => {
    if (!resultOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setResultOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [resultOpen]);

  if (phase !== "done" && phase !== "error" && executedRows.length === 0 && error === null) {
    return null;
  }

  const errorInfo = error ? classifyRunError(error) : null;
  const errorExplanation = error
    ? annotateAddressesWithNames(
        explainRunError(error.module, error.code, error.message, error.friendlyMessage),
        displayNames
      )
    : "";
  const hasSigningAction = executedRows.some(
    (row) =>
      isSigningTool(row.tool) ||
      (row.output !== undefined && formatSigningOutputSummary(row.output)?.isSigning === true)
  );

  const handleCopyHash = (key: string, hash: string) => {
    if (!navigator.clipboard) return;
    void navigator.clipboard.writeText(hash).then(() => {
      setCopiedHashKey(key);
      window.setTimeout(() => setCopiedHashKey(null), 1800);
    });
  };

  return (
    <section className="scs-result-section" aria-labelledby="result-heading">
      {error && errorInfo ? (
        <>
          <div className="scs-feed-row">
            <div className="sayit-status-circle scs-status-error" aria-hidden="true">
              <ErrorCrossIcon />
            </div>
            <div
              id="run-error"
              className="sayit-chat-error-rect"
              role="alert"
              onClick={() => setErrorOverlayOpen(true)}
              title="Click to open error warning"
            >
              <p className="sayit-chat-error-rect-text">{errorExplanation}</p>
            </div>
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
                      <div className="sayit-error-overlay-title">{errorInfo.bannerTitle}</div>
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
                      {errorExplanation}
                    </h2>

                    <div className="sayit-tx-failed-actions">
                      {errorInfo.isCapError && onOpenCapSettings ? (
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
                      {(error.code === "cloud_unconfigured" ||
                        error.code === "missing_api_key" ||
                        error.code.startsWith("zkapi_") ||
                        (error.module === "front.llm" &&
                          (error.code === "request_failed" || error.code === "timeout"))) &&
                      onOpenAiSettings ? (
                        <button
                          type="button"
                          className="btn btn-secondary"
                          onClick={() => {
                            setErrorOverlayOpen(false);
                            onOpenAiSettings();
                          }}
                        >
                          Open AI Model Settings
                        </button>
                      ) : null}
                      {(error.code === "pin_required" || error.code === "wallet_changed") &&
                      onRelogin ? (
                        <button
                          type="button"
                          className="btn btn-primary"
                          onClick={() => {
                            setErrorOverlayOpen(false);
                            onRelogin();
                          }}
                        >
                          Re-login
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
                              <code className="tx-hash" title={error.hash}>
                                {shortenAddress(error.hash)}
                              </code>
                              {explorerTxUrl(error.hash, chainId) ? (
                                <a
                                  href={explorerTxUrl(error.hash, chainId)!}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="btn btn-ghost btn-sm"
                                >
                                  View on explorer
                                </a>
                              ) : null}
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

      {executedRows.length > 0 || (phase === "done" && !error) ? (
        <>
          {/* Folded: a small block. Clicking it opens the full result as an overlay; the cross,
              Esc or a click outside closes it again. */}
          <button
            type="button"
            className="result-mini"
            aria-haspopup="dialog"
            aria-expanded={resultOpen}
            onClick={() => setResultOpen(true)}
            title="Show the complete result"
          >
            {!error ? (
              <span className="badge badge-ok">{hasSigningAction ? "TRANSACTION CONFIRMED" : "COMPLETED"}</span>
            ) : null}
            <span className="result-mini-title">Result</span>
            <span className="result-mini-count">
              {executedRows.length} step{executedRows.length === 1 ? "" : "s"}
            </span>
            <span className="result-mini-open" aria-hidden="true">
              Open ▸
            </span>
          </button>

          {resultOpen && typeof document !== "undefined"
            ? createPortal(
                <div
                  className="sayit-error-overlay-backdrop"
                  role="dialog"
                  aria-modal="true"
                  aria-labelledby="result-overlay-title"
                  onMouseDown={() => setResultOpen(false)}
                >
                  <div className="result-overlay-modal" onMouseDown={(event) => event.stopPropagation()}>
                    <div className="sayit-modal-top-row">
                      <div className="title-with-id">
                        {!error ? (
                          <span className="badge badge-ok">
                            {hasSigningAction ? "TRANSACTION CONFIRMED" : "COMPLETED"}
                          </span>
                        ) : null}
                        <h2 id="result-overlay-title">Result</h2>
                      </div>
                      <button
                        type="button"
                        className="sayit-modal-close-cross result-overlay-close"
                        aria-label="Close the result"
                        onClick={() => setResultOpen(false)}
                        autoFocus
                      >
                        ✕
                      </button>
                    </div>
                    {executedRows.length > 0 ? (
                  <div className="table-wrap" id="run-table-wrap">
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
                        {executedRows.map((row) => {
                          const hashKey = `${row.id}-${row.txHash ?? ""}`;
                          const sourceBadge = formatOutputSourceBadge(row.source);
                          return (
                            <tr key={row.id}>
                              <td>
                                <code>{row.id}</code>
                              </td>
                              <td>
                                <span>{friendlyToolName(row.tool)}</span>
                              </td>
                              <td>
                                <span>{row.status === "ok" ? "done" : row.status}</span>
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
                                  <span className="row-error">{row.friendlyError ?? row.error}</span>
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
                                                  {annotateAddressesWithNames(
                                                    signingSummary.headline,
                                                    displayNames
                                                  )}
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
                                              <p className="sourced-output-text result-full-text">
                                                {annotateAddressesWithNames(
                                                  renderTimeMarkers(row.output, row.receivedAt),
                                                  displayNames
                                                )}
                                              </p>
                                            </div>
                                          );
                                        }
                                        return (
                                          <span className="result-full-text">
                                            {annotateAddressesWithNames(
                                              renderTimeMarkers(row.output, row.receivedAt),
                                              displayNames
                                            )}
                                          </span>
                                        );
                                      })()
                                    ) : null}
                                    {row.txHash ? (
                                      (() => {
                                        const explorerUrl = explorerTxUrl(row.txHash, chainId);
                                        return (
                                          <div className="tx-hash-row">
                                            <code className="tx-hash" title={row.txHash}>
                                              {shortenAddress(row.txHash)}
                                            </code>
                                            {explorerUrl ? (
                                              <a
                                                href={explorerUrl}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className="btn btn-ghost btn-sm"
                                              >
                                                View on explorer
                                              </a>
                                            ) : null}
                                            <button
                                              type="button"
                                              className="btn btn-ghost btn-sm"
                                              onClick={() => handleCopyHash(hashKey, row.txHash!)}
                                            >
                                              {copiedHashKey === hashKey ? "Copied" : "Copy hash"}
                                            </button>
                                          </div>
                                        );
                                      })()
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
                      <p className="muted-text">All done — there were no extra step details to show.</p>
                    )}
                  </div>
                </div>,
                document.body
              )
            : null}
        </>
      ) : null}
    </section>
  );
}
