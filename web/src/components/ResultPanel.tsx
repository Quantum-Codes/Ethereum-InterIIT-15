import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import {
  annotateAddressesWithNames,
  explainRunError,
  explorerTxUrl,
  extractTxFromText,
  formatChainName,
  formatOutputSourceBadge,
  formatPreviewOutput,
  isSigningTool,
  renderTimeMarkers,
  shortenAddress,
} from "../state";
import { deriveResultHeadline } from "../resultHeadline";
import type { DoneRow, RunError, RunPhase } from "../types";

export interface ResultPanelProps {
  phase: RunPhase;
  doneRows: DoneRow[];
  error: RunError | null;
  preview?: boolean;
  chainId?: number | null;
  displayNames?: Record<string, string>;
  onOpenCapSettings?: () => void;
  onOpenAiSettings?: () => void;
  onOpenSearchSettings?: () => void;
  onRelogin?: () => void;
  /** Run the same request again (shown for wallet_changed); leave undefined while the composer is blocked. */
  onRetry?: () => void;
}

const FRIENDLY_ROW_TOOLS: Record<string, string> = {
  get_bal: "Check balance",
  allowance: "Check allowance",
  get_permit2_allowance: "Check Permit2 allowance",
  get_permit2_expiry_time: "Check Permit2 expiry",
  list_approvals: "List your approvals",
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

/** The approval note on a step, short. */
function approvalLabel(raw: string): string {
  if (raw === "sent without a click (under limit)") return "Auto-approved · under limit";
  if (raw === "approved by you") return "Approved by you";
  return raw.charAt(0).toUpperCase() + raw.slice(1);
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
  const isTxError =
    error.code === "tx_failed" ||
    error.code === "tx_not_found" ||
    error.code === "tx_stuck_nonce_gap";
  const bannerTitle =
    error.code === "denied" || error.code === "rejected"
      ? "Rejected by you"
      : error.code === "wallet_changed"
        ? "Your wallet changed"
        : isUserCancelled
        ? "Stopped by you"
        : isCapError
          ? "Blocked by your limits"
          : error.code === "tx_reverted"
            ? "Transaction reverted"
            : error.code === "tx_pending"
              ? "Sent, waiting for confirmation"
              : isTxError
                ? "Transaction failed"
                : isLookup
                  ? error.code === "not_in_page" || error.code === "not_in_source"
                    ? "No answer found"
                    : "Lookup failed"
                  : isRefusal
                    ? mod.startsWith("policy")
                      ? "Refused by policy"
                      : "Request refused"
                    : "Request failed";
  return { isCapError, isRefusal, isUserCancelled, bannerTitle };
}

export function ResultPanel({
  phase,
  doneRows,
  error: rawError,
  preview = false,
  chainId = null,
  displayNames,
  onOpenCapSettings,
  onOpenAiSettings,
  onOpenSearchSettings,
  onRelogin,
  onRetry,
}: ResultPanelProps) {
  const [copiedHashKey, setCopiedHashKey] = useState<string | null>(null);
  const [expandedRows, setExpandedRows] = useState<Record<string, boolean>>({});
  // The result is a small block; opening it shows every value in full in an overlay.
  const [resultOpen, setResultOpen] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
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
    setNowMs(Date.now());
    const tick = window.setInterval(() => setNowMs(Date.now()), 30_000);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setResultOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.clearInterval(tick);
      window.removeEventListener("keydown", onKey);
    };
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
  const headline = deriveResultHeadline({ executedRows, preview, error });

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
            <div id="run-error" className="sayit-chat-error-rect" role="alert">
              <p className="sayit-chat-error-rect-text">{errorExplanation}</p>
            </div>
          </div>
          <a
            href="#error-details"
            className="result-mini"
            aria-haspopup="dialog"
            aria-expanded={errorOverlayOpen}
            onClick={(event) => {
              event.preventDefault();
              setErrorOverlayOpen(true);
            }}
            title="Show error details"
          >
            Show more details
          </a>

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
                      {error.code === "missing_api_key" &&
                      /search provider|tavily/i.test(error.message || error.friendlyMessage || "") &&
                      onOpenSearchSettings ? (
                        <button
                          type="button"
                          className="btn btn-secondary"
                          onClick={() => {
                            setErrorOverlayOpen(false);
                            onOpenSearchSettings();
                          }}
                        >
                          Open Web Search Settings
                        </button>
                      ) : (error.code === "cloud_unconfigured" ||
                        error.code === "missing_api_key" ||
                        error.code.startsWith("zkapi_") ||
                        (error.module === "front.llm" &&
                          (error.code === "request_failed" ||
                            error.code === "timeout" ||
                            (error.code === "http_error" &&
                              /api key/i.test(error.message || error.friendlyMessage || ""))))) &&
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
                      {error.code === "pin_required" && onRelogin ? (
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
                      {/* The wallet's account or network changed mid-run: nothing to do with the app PIN, so
                          offer to run the same request again once the wallet is ready. */}
                      {error.code === "wallet_changed" && onRetry ? (
                        <button
                          type="button"
                          className="btn btn-primary"
                          onClick={() => {
                            setErrorOverlayOpen(false);
                            onRetry();
                          }}
                        >
                          Try again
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

      {!error && (executedRows.length > 0 || phase === "done") ? (
        <>
          {/* Folded: a small block. Clicking it opens the full result as an overlay; the cross,
              Esc or a click outside closes it again. */}
          <a
            href="#result-details"
            className="result-mini"
            aria-haspopup="dialog"
            aria-expanded={resultOpen}
            onClick={(event) => {
              event.preventDefault();
              setResultOpen(true);
            }}
            title="Show the complete result"
          >
            Show more details
          </a>

          {resultOpen && typeof document !== "undefined"
            ? createPortal(
                <div
                  className="sayit-error-overlay-backdrop"
                  role="dialog"
                  aria-modal="true"
                  aria-labelledby="result-overlay-title"
                  onMouseDown={() => setResultOpen(false)}
                >
                  <div className="result-overlay-modal rx-modal" onMouseDown={(event) => event.stopPropagation()}>
                    <div className="rx-head">
                      <span className="rx-head-title">
                        <span className={error || headline.isProblem ? "rx-badge rx-badge-bad" : "rx-badge"}>
                          {headline.text}
                        </span>
                        <h2 id="result-overlay-title" className="rx-title">
                          Result
                        </h2>
                      </span>
                      <button
                        type="button"
                        className="rx-close"
                        aria-label="Close the result"
                        onClick={() => setResultOpen(false)}
                        autoFocus
                      >
                        <svg width="11" height="11" viewBox="0 0 12 12" fill="none" aria-hidden="true">
                          <path d="M2.25 2.25L9.75 9.75M9.75 2.25L2.25 9.75" stroke="currentColor" strokeWidth="1.4" strokeLinecap="square" />
                        </svg>
                      </button>
                    </div>
                    {executedRows.length > 0 ? (
                      <div id="run-table">
                        {executedRows.map((row) => {
                          const canParseTx = isSigningTool(row.tool) && !row.source;
                          const tx = canParseTx ? (row.tx ?? extractTxFromText(row.output) ?? undefined) : undefined;
                          const hash = canParseTx ? (tx?.hash ?? row.txHash) : undefined;
                          const approvalText = row.approval
                            ? approvalLabel(row.approval)
                            : row.autoApproved
                              ? approvalLabel("sent without a click (under limit)")
                              : null;
                          const explorerUrl = hash ? explorerTxUrl(hash, chainId) : null;
                          const sourceBadge = formatOutputSourceBadge(row.source);
                          const previewText = formatPreviewOutput(row.output);
                          const copyBtn = (key: string, value: string) => (
                            <button
                              type="button"
                              className={copiedHashKey === key ? "rx-copy is-copied" : "rx-copy"}
                              aria-label={copiedHashKey === key ? "Copied" : "Copy"}
                              title={copiedHashKey === key ? "Copied" : "Copy"}
                              onClick={() => handleCopyHash(key, value)}
                            >
                              {copiedHashKey === key ? (
                                <svg width="12" height="12" viewBox="0 0 14 14" fill="none" aria-hidden="true">
                                  <path d="M2.5 7.5L5.5 10.5L11.5 3.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="square" />
                                </svg>
                              ) : (
                                <svg width="12" height="12" viewBox="0 0 14 14" fill="none" aria-hidden="true">
                                  <rect x="4.5" y="4.5" width="7.5" height="7.5" stroke="currentColor" strokeWidth="1.25" />
                                  <path d="M9.5 4.5V2H2V9.5H4.5" stroke="currentColor" strokeWidth="1.25" />
                                </svg>
                              )}
                            </button>
                          );
                          return (
                            <section key={row.id} className="rx-step" aria-label={friendlyToolName(row.tool)}>
                              <div className="rx-step-head">
                                <span className="rx-step-title">
                                  <span className="rx-step-name">{friendlyToolName(row.tool)}</span>
                                  <span className="rx-step-id">{row.id}</span>
                                </span>
                                {approvalText ? <span className="rx-tag">{approvalText}</span> : null}
                              </div>
                              <div className="rx-fields">

                              {row.error !== undefined ? (
                                <div className="rx-row">
                                  <span className="rx-label">Error</span>
                                  <span className="rx-value rx-value-text rx-error">{row.friendlyError ?? row.error}</span>
                                </div>
                              ) : null}

                              {tx?.state === "reverted" ? (
                                <div className="rx-row">
                                  <span className="rx-label">Status</span>
                                  <span className="rx-value rx-value-text rx-error">Reverted. Nothing was transferred.</span>
                                </div>
                              ) : null}

                              {tx?.state === "pending" ? (
                                <div className="rx-row">
                                  <span className="rx-label">Status</span>
                                  <span className="rx-value rx-value-text">Sent, waiting for confirmation.</span>
                                </div>
                              ) : null}

                              {tx?.state === "signed" ? (
                                <div className="rx-row">
                                  <span className="rx-label">Status</span>
                                  <span className="rx-value rx-value-text">Signed. Nothing sent on chain.</span>
                                </div>
                              ) : null}

                              {hash ? (
                                <div className="rx-row">
                                  <span className="rx-label">Tx hash</span>
                                  <span className="rx-value" title={hash}>
                                    {hash.length > 20 ? `${hash.slice(0, 10)}...${hash.slice(-7)}` : hash}
                                  </span>
                                  {copyBtn(`${row.id}-hash`, hash)}
                                </div>
                              ) : null}
                              {tx?.from ? (
                                <div className="rx-row">
                                  <span className="rx-label">From</span>
                                  <span className="rx-value" title={tx.from}>
                                    {displayNames?.[tx.from.toLowerCase()]
                                      ? `${displayNames[tx.from.toLowerCase()]} · ${tx.from}`
                                      : tx.from}
                                  </span>
                                  {copyBtn(`${row.id}-from`, tx.from)}
                                </div>
                              ) : null}
                              {tx?.to ? (
                                <div className="rx-row">
                                  <span className="rx-label">To</span>
                                  <span className="rx-value" title={tx.to}>
                                    {displayNames?.[tx.to.toLowerCase()]
                                      ? `${displayNames[tx.to.toLowerCase()]} · ${tx.to}`
                                      : tx.to}
                                  </span>
                                  {copyBtn(`${row.id}-to`, tx.to)}
                                </div>
                              ) : null}
                              {tx && (tx.block !== undefined || tx.gasUsed !== undefined) ? (
                                <div className="rx-row rx-row-split">
                                  <div className="rx-cell">
                                    <span className="rx-label">Block</span>
                                    <span className="rx-value">{tx.block !== undefined ? tx.block.toLocaleString("en-US") : "—"}</span>
                                  </div>
                                  <div className="rx-cell">
                                    <span className="rx-label">Gas used</span>
                                    <span className="rx-value">
                                      {tx.gasUsed !== undefined ? tx.gasUsed.toLocaleString("en-US") : "—"}
                                    </span>
                                  </div>
                                </div>
                              ) : null}

                              {!tx && row.error === undefined && row.output !== undefined ? (
                                <div className="rx-row rx-row-output">
                                  <span className="rx-label">
                                    {previewText !== null ? "Would do (not sent)" : sourceBadge ?? "Output"}
                                  </span>
                                  <span className="rx-value rx-value-text result-full-text">
                                    {annotateAddressesWithNames(
                                      previewText ?? renderTimeMarkers(row.output, row.receivedAt, nowMs),
                                      displayNames
                                    )}
                                  </span>
                                </div>
                              ) : null}
                              </div>

                              {hash ? (
                                <div className="rx-foot">
                                  <span className="rx-network">{chainId !== null ? formatChainName(chainId) : ""}</span>
                                  <div className="rx-actions">
                                    <button
                                      type="button"
                                      className={copiedHashKey === `${row.id}-foot` ? "rx-btn is-copied" : "rx-btn"}
                                      onClick={() => handleCopyHash(`${row.id}-foot`, hash)}
                                    >
                                      {copiedHashKey === `${row.id}-foot` ? "Copied" : "Copy hash"}
                                    </button>
                                    {explorerUrl ? (
                                      <a className="rx-btn rx-btn-primary" href={explorerUrl} target="_blank" rel="noopener noreferrer">
                                        <span>View on explorer</span>
                                        <span aria-hidden="true">↗</span>
                                      </a>
                                    ) : null}
                                  </div>
                                </div>
                              ) : null}
                            </section>
                          );
                        })}
                      </div>
                    ) : (
                      <p className="rx-empty">No step details to show.</p>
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
