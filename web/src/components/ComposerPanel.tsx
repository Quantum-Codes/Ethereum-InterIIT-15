import {
  Fragment,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type ClipboardEvent,
  type DragEvent,
  type ReactNode,
} from "react";
import {
  MAX_ATTACHMENTS,
  MAX_DOC_BYTES,
  MAX_PROMPT_CHARS,
  buildDocAttachments,
  buildWireTextWithPastes,
  chainDisplayName,
  cleanPastedText,
  getPastePositionError,
  hasLiteralPasteTag,
  insertPasteRange,
  isExchangeOptionAvailable,
  isRpcOptionAvailable,
} from "../state";
import type {
  DocAttachment,
  ExchangeOption,
  ModelOption,
  PasteRange,
  ProviderOption,
  ReaderChoice,
  WireAttachment,
} from "../types";
import { PasteConfirmDialog } from "./PasteConfirmDialog";

export interface ComposerPanelProps {
  text: string;
  pastes: PasteRange[];
  docs: DocAttachment[];
  reader: ReaderChoice;
  preview: boolean;
  askBeforeEvery: boolean;
  cloudReaderAvailable: boolean;
  rpcOptions: ProviderOption[];
  selectedRpc: string | null;
  rpcVerify: boolean;
  walletChainId: number | null;
  modelOptions: ModelOption[];
  selectedModel: string | null;
  selectedCloudModel: string | null;
  exchangeOptions: ExchangeOption[];
  selectedExchange: string | null;
  error: string | null;
  disabledReason: string | null;
  runActive: boolean;
  canStop: boolean;
  stopRequested: boolean;
  searchProviderLabel?: string;
  webSearchEnabled?: boolean;
  onCycleSearchProvider?: () => void;
  onOpenSearchSettings?: () => void;
  evmSimEnabled?: boolean;
  mevProtected?: boolean;
  mode?: "chat" | "settings";
  onTextChange: (text: string) => void;
  onAcceptPaste: (text: string, start: number, end: number) => void;
  onRemovePaste: (id: string) => void;
  onReaderChange: (reader: ReaderChoice) => void;
  onPreviewChange: (preview: boolean) => void;
  onAskBeforeEveryChange: (askBeforeEvery: boolean) => void;
  onRpcChange: (rpc: string) => void;
  onRpcVerifyChange: (rpcVerify: boolean) => void;
  onModelChange: (model: string) => void;
  onCloudModelChange: (cloudModel: string) => void;
  onExchangeChange: (exchange: string) => void;
  onAddDoc: (doc: Omit<DocAttachment, "id" | "label">) => void;
  onRemoveDoc: (id: string) => void;
  onError: (error: string | null) => void;
  onRun: (
    wireText: string,
    attachments: WireAttachment[],
    reader: ReaderChoice,
    preview: boolean,
    rpc: string | null,
    model: string | null,
    cloudModel: string | null,
    rpcVerify?: boolean,
    askBeforeEvery?: boolean,
    exchange?: string | null
  ) => void;
  onStop: () => void;
  onStartOver?: () => void;
}

interface PendingPaste {
  text: string;
  start: number;
  end: number;
}

const EXT_TO_MIME: Array<[string, string]> = [
  [".txt", "text/plain"],
  [".csv", "text/csv"],
  [".pdf", "application/pdf"],
];

function inferDocMime(file: File): string | null {
  const lowerName = file.name.toLowerCase();
  const matched = EXT_TO_MIME.find(([ext]) => lowerName.endsWith(ext));
  if (!matched) return null;
  const expectedMime = matched[1];
  const rawType = file.type.split(";")[0]?.trim().toLowerCase() ?? "";
  if (rawType && rawType !== expectedMime) {
    return null;
  }
  return expectedMime;
}

function bytesToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    parts.push(String.fromCharCode.apply(null, Array.from(slice)));
  }
  return btoa(parts.join(""));
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function renderSendPreview(text: string, pastes: PasteRange[]): ReactNode[] {
  const ordered = [...pastes].sort((a, b) => a.start - b.start);
  const parts: ReactNode[] = [];
  let cursor = 0;

  ordered.forEach((paste, idx) => {
    const start = Math.max(cursor, Math.min(paste.start, text.length));
    const end = Math.max(start, Math.min(paste.end, text.length));
    if (start > cursor) {
      parts.push(<Fragment key={`t-${idx}`}>{text.slice(cursor, start)}</Fragment>);
    }
    if (end > start) {
      parts.push(
        <span key={`p-${paste.id}`} className="paste-span-box">
          <span className="paste-span-badge">pasted</span>
          <span className="paste-span-text">{text.slice(start, end)}</span>
        </span>
      );
    }
    cursor = end;
  });

  if (cursor < text.length) {
    parts.push(<Fragment key="t-tail">{text.slice(cursor)}</Fragment>);
  }
  return parts;
}

export function ComposerPanel({
  text,
  pastes,
  docs,
  reader,
  preview,
  askBeforeEvery,
  cloudReaderAvailable,
  rpcOptions,
  selectedRpc,
  rpcVerify,
  walletChainId,
  modelOptions,
  selectedModel,
  selectedCloudModel,
  exchangeOptions,
  selectedExchange,
  error,
  disabledReason,
  runActive,
  canStop,
  stopRequested,
  searchProviderLabel,
  webSearchEnabled = true,
  onCycleSearchProvider,
  onOpenSearchSettings,
  evmSimEnabled = true,
  mevProtected = true,
  mode = "chat",
  onTextChange,
  onAcceptPaste,
  onRemovePaste,
  onReaderChange,
  onPreviewChange,
  onAskBeforeEveryChange,
  onRpcChange,
  onRpcVerifyChange,
  onModelChange,
  onCloudModelChange,
  onExchangeChange,
  onAddDoc,
  onRemoveDoc,
  onError,
  onRun,
  onStop,
  onStartOver,
}: ComposerPanelProps) {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [pendingPaste, setPendingPaste] = useState<PendingPaste | null>(null);
  const [showProviders, setShowProviders] = useState(false);
  const [showPastePreview, setShowPastePreview] = useState(false);

  const localModelOptions = modelOptions.filter((o) => o.kind === "local");
  const cloudModelOptions = modelOptions.filter((o) => o.kind === "cloud" || o.kind === "zkapi");
  const selectedRpcOption =
    rpcOptions.find((o) => o.id === selectedRpc) ?? rpcOptions[0] ?? null;
  const selectedModelOption =
    localModelOptions.find((o) => o.id === selectedModel) ?? localModelOptions[0] ?? null;
  const isRemoteRpcSelected = selectedRpcOption?.kind === "remote";
  const composerDisabled = disabledReason !== null;
  const totalAttachments = docs.length;
  const wireTextPreview = buildWireTextWithPastes(text, pastes);
  const charCount = wireTextPreview.length;

  useEffect(() => {
    if (composerDisabled && pendingPaste !== null) {
      setPendingPaste(null);
    }
  }, [composerDisabled, pendingPaste]);

  useEffect(() => {
    if (pastes.length === 0 && showPastePreview) {
      setShowPastePreview(false);
    }
  }, [pastes.length, showPastePreview]);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el || runActive) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(Math.max(el.scrollHeight, 36), 140)}px`;
  }, [text, runActive]);

  const openPasteDialog = (rawText: string, start: number, end: number) => {
    if (!rawText) return;
    const cleaned = cleanPastedText(rawText);
    if (!cleaned) return;
    const selStart = Math.max(0, Math.min(start, end, text.length));
    const selEnd = Math.max(selStart, Math.min(Math.max(start, end), text.length));
    const posError = getPastePositionError(pastes, text.length, selStart, selEnd);
    if (posError) {
      onError(posError);
      return;
    }
    const simulated = insertPasteRange(text, pastes, "_preview", cleaned, selStart, selEnd);
    const resultingLength = buildWireTextWithPastes(simulated.text, simulated.pastes).length;
    if (resultingLength > MAX_PROMPT_CHARS) {
      onError("This is too long to paste. Attach it as a file instead.");
      return;
    }
    onError(null);
    setPendingPaste({ text: cleaned, start: selStart, end: selEnd });
  };

  const handlePaste = (e: ClipboardEvent<HTMLTextAreaElement>) => {
    e.preventDefault();
    if (composerDisabled) return;

    const pasted = e.clipboardData.getData("text/plain");
    if (!pasted) return;

    const el = textareaRef.current;
    const start = el ? el.selectionStart : text.length;
    const end = el ? el.selectionEnd : text.length;
    openPasteDialog(pasted, start, end);
  };

  const handleDrop = (e: DragEvent<HTMLTextAreaElement>) => {
    e.preventDefault();
    if (composerDisabled) return;

    const dropped = e.dataTransfer.getData("text/plain");
    if (!dropped) return;

    const el = textareaRef.current;
    const start = el ? el.selectionStart : text.length;
    const end = el ? el.selectionEnd : text.length;
    openPasteDialog(dropped, start, end);
  };

  const handleAcceptPaste = () => {
    if (!pendingPaste || composerDisabled) {
      setPendingPaste(null);
      return;
    }
    const { text: cleaned, start, end } = pendingPaste;
    const clampedStart = Math.min(start, text.length);
    const clampedEnd = Math.min(Math.max(end, clampedStart), text.length);
    setPendingPaste(null);
    onAcceptPaste(cleaned, clampedStart, clampedEnd);

    window.requestAnimationFrame(() => {
      if (textareaRef.current) {
        const pos = clampedStart + cleaned.length;
        textareaRef.current.focus();
        textareaRef.current.setSelectionRange(pos, pos);
      }
    });
  };

  const handleCancelPaste = () => {
    const saved = pendingPaste;
    setPendingPaste(null);
    window.requestAnimationFrame(() => {
      if (textareaRef.current) {
        textareaRef.current.focus();
        if (saved) {
          const clampedStart = Math.min(saved.start, text.length);
          const clampedEnd = Math.min(Math.max(saved.end, clampedStart), text.length);
          textareaRef.current.setSelectionRange(clampedStart, clampedEnd);
        }
      }
    });
  };

  const handleFilesSelected = async (e: ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList);
    e.target.value = "";

    let currentCount = totalAttachments;
    for (const file of files) {
      if (currentCount >= MAX_ATTACHMENTS) {
        onError(`At most ${MAX_ATTACHMENTS} attached files are allowed.`);
        return;
      }
      const mime = inferDocMime(file);
      if (!mime) {
        onError(
          "Unsupported or mismatched file type. Allowed types are .txt (text/plain), .csv (text/csv), and .pdf (application/pdf)."
        );
        return;
      }
      if (file.size === 0) {
        onError("Empty files cannot be attached.");
        return;
      }
      if (file.size > MAX_DOC_BYTES) {
        onError("Attached file is over the 2 MB limit.");
        return;
      }
      try {
        const buf = await file.arrayBuffer();
        const dataB64 = bytesToBase64(new Uint8Array(buf));
        onAddDoc({
          localName: file.name,
          mime,
          sizeBytes: file.size,
          dataB64,
        });
        currentCount += 1;
      } catch {
        onError("Could not read the selected file.");
        return;
      }
    }
  };

  const handleRunClick = () => {
    if (composerDisabled) return;
    if (!text.trim()) {
      onError(
        docs.length > 0
          ? "Say what this document is and what you want done with it."
          : "Describe what you want to do before running."
      );
      return;
    }
    if (hasLiteralPasteTag(text)) {
      onError("Remove the text <paste> from your request.");
      return;
    }
    const wireText = buildWireTextWithPastes(text, pastes);
    if (wireText.length > MAX_PROMPT_CHARS) {
      onError(
        `Request text exceeds the ${MAX_PROMPT_CHARS.toLocaleString()}-character limit.`
      );
      return;
    }
    if (docs.length > MAX_ATTACHMENTS) {
      onError(`At most ${MAX_ATTACHMENTS} attached files are allowed.`);
      return;
    }
    onRun(
      wireText,
      buildDocAttachments(docs),
      cloudReaderAvailable ? reader : "local",
      preview,
      selectedRpc,
      selectedModel,
      selectedCloudModel,
      isRemoteRpcSelected ? rpcVerify : undefined,
      askBeforeEvery,
      selectedExchange
    );
  };

  const isSettingsMode = mode === "settings";
  const showOptionsNow = isSettingsMode || showProviders;

  return (
    <section className="scs-composer-wrapper" aria-labelledby="composer-heading">
      <h2 id="composer-heading" className="visually-hidden">
        Request
      </h2>

      {!isSettingsMode && docs.length > 0 ? (
        <>
          <ul className="chip-list" aria-label="Attached files">
            {docs.map((d) => (
              <li key={d.id} className="chip">
                <div className="chip-content">
                  <span className="chip-tag">{d.label}</span>
                  <span className="chip-preview">
                    {d.localName} ({formatBytes(d.sizeBytes)})
                  </span>
                </div>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  disabled={composerDisabled}
                  onClick={() => onRemoveDoc(d.id)}
                >
                  Remove {d.label}
                </button>
              </li>
            ))}
          </ul>
          <p className="composer-note">
            Tell the assistant what each document is, for example: Document 1 is an invoice from my supplier, pay it.
          </p>
        </>
      ) : null}

      {!isSettingsMode && disabledReason ? (
        <p className="disabled-reason" role="status">
          Disabled: {disabledReason}
        </p>
      ) : null}

      {!isSettingsMode && error ? (
        <p className="inline-error" role="alert">
          {error}
        </p>
      ) : null}

      {isSettingsMode ? (
        <>
      {false ? (
      <div className="sayit-composer-subbar">
        <div className="sayit-subbar-left">
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            aria-expanded={showOptionsNow}
            onClick={() => setShowProviders((prev) => !prev)}
          >
            Providers &amp; Run Options {showOptionsNow ? "▲" : "▼"}
          </button>
          {selectedModelOption ? (
            <span className="badge badge-neutral">{selectedModelOption.label}</span>
          ) : null}
          {selectedRpcOption ? (
            <span className="badge badge-neutral">{selectedRpcOption.label}</span>
          ) : null}
          {preview ? <span className="badge badge-info">Preview only</span> : null}
          {askBeforeEvery ? (
            <span className="badge badge-info">Ask before every</span>
          ) : null}
          {onCycleSearchProvider ? (
            <button
              type="button"
              className="sayit-subbar-pill sayit-subbar-pill-btn"
              onClick={onCycleSearchProvider}
              title="Cycle web search provider"
            >
              Search: {webSearchEnabled ? (searchProviderLabel ?? "DuckDuckGo") : "OFF"}
            </button>
          ) : (
            <span className="sayit-subbar-pill">
              Search: {webSearchEnabled ? (searchProviderLabel ?? "DuckDuckGo") : "OFF"}
            </span>
          )}
          {onOpenSearchSettings ? (
            <button
              type="button"
              className="sayit-subbar-link"
              onClick={onOpenSearchSettings}
            >
              Configure RAG
            </button>
          ) : null}
          <span className="sayit-subbar-status">
            EVM Sim: {evmSimEnabled ? "ON" : "OFF"} · MEV Shield:{" "}
            {mevProtected ? "Flashbots" : "Off"}
          </span>
        </div>
        <div className="sayit-subbar-right">
          <span
            className={
              charCount > MAX_PROMPT_CHARS ? "inline-count-over" : "muted-text"
            }
          >
            {charCount.toLocaleString()} / {MAX_PROMPT_CHARS.toLocaleString()} chars
          </span>
          <span className="muted-text">
            Attachments: {totalAttachments} / {MAX_ATTACHMENTS}
          </span>
        </div>
      </div>
      ) : null}

      <div
        className={
          showOptionsNow
            ? "scs-options-panel sayit-options-panel"
            : "scs-options-collapsed sayit-options-collapsed"
        }
      >
        {rpcOptions.length > 0 || exchangeOptions.length > 0 ? (
          <div className="provider-selects-row">
            {rpcOptions.length > 0 ? (
              <div className="provider-select-group">
                <label className="provider-select-label" htmlFor="rpc-select">
                  RPC node:
                </label>
                <select
                  id="rpc-select"
                  className="provider-select"
                  value={selectedRpc ?? rpcOptions[0]?.id ?? ""}
                  disabled={composerDisabled}
                  onChange={(e) => onRpcChange(e.target.value)}
                >
                  {rpcOptions.map((opt) => {
                    const available = isRpcOptionAvailable(opt, walletChainId);
                    const chainName =
                      opt.chain_id != null ? chainDisplayName(opt.chain_id) : null;
                    const optionLabel =
                      chainName &&
                      !opt.label.toLowerCase().includes(chainName.toLowerCase())
                        ? `${opt.label} (${chainName})`
                        : opt.label;
                    return (
                      <option key={opt.id} value={opt.id} disabled={!available}>
                        {optionLabel}
                      </option>
                    );
                  })}
                </select>
                {isRemoteRpcSelected ? (
                  <label className="rpc-verify-toggle" htmlFor="rpc-verify-checkbox">
                    <input
                      id="rpc-verify-checkbox"
                      type="checkbox"
                      checked={rpcVerify}
                      disabled={composerDisabled}
                      onChange={(e) => onRpcVerifyChange(e.target.checked)}
                    />
                    <span>Verify with Helios</span>
                  </label>
                ) : null}
              </div>
            ) : null}

            {localModelOptions.length > 0 ? (
              <label className="provider-select-group" htmlFor="model-select">
                <span className="provider-select-label">
                  {cloudModelOptions.length > 0 ? "Local model:" : "Model:"}
                </span>
                <select
                  id="model-select"
                  className="provider-select"
                  value={selectedModel ?? localModelOptions[0]?.id ?? ""}
                  disabled={composerDisabled}
                  onChange={(e) => onModelChange(e.target.value)}
                >
                  {localModelOptions.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}

            {cloudModelOptions.length > 0 ? (
              <label className="provider-select-group" htmlFor="cloud-model-select">
                <span className="provider-select-label">Cloud model:</span>
                <select
                  id="cloud-model-select"
                  className="provider-select"
                  value={selectedCloudModel ?? cloudModelOptions[0]?.id ?? ""}
                  disabled={composerDisabled}
                  onChange={(e) => onCloudModelChange(e.target.value)}
                >
                  {cloudModelOptions.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}

            {exchangeOptions.length > 0 ? (
              <label className="provider-select-group" htmlFor="exchange-select">
                <span className="provider-select-label">Exchange:</span>
                <select
                  id="exchange-select"
                  className="provider-select"
                  value={selectedExchange ?? exchangeOptions[0]?.id ?? ""}
                  disabled={composerDisabled}
                  onChange={(e) => onExchangeChange(e.target.value)}
                >
                  {exchangeOptions.map((opt) => {
                    const available = isExchangeOptionAvailable(opt, walletChainId);
                    const chainName =
                      opt.chain_id != null ? chainDisplayName(opt.chain_id) : null;
                    const optionLabel =
                      chainName &&
                      !opt.label.toLowerCase().includes(chainName.toLowerCase())
                        ? `${opt.label} (${chainName})`
                        : opt.label;
                    return (
                      <option key={opt.id} value={opt.id} disabled={!available}>
                        {optionLabel}
                      </option>
                    );
                  })}
                </select>
              </label>
            ) : null}
          </div>
        ) : (
          <p className="muted-text">
            Connect the local bridge to choose an RPC node and exchange.
          </p>
        )}

        <div className="composer-controls-row">
          {cloudReaderAvailable ? (
            <div
              className="reader-switch-group"
              role="group"
              aria-labelledby="reader-switch-label"
            >
              <span id="reader-switch-label" className="reader-switch-label">
                Read documents and web pages with:
              </span>
              <div className="reader-switch">
                <button
                  type="button"
                  className={
                    reader === "local" ? "reader-option reader-option-active" : "reader-option"
                  }
                  aria-pressed={reader === "local"}
                  disabled={composerDisabled}
                  onClick={() => onReaderChange("local")}
                >
                  This computer&apos;s model
                </button>
                <button
                  type="button"
                  className={
                    reader === "cloud" ? "reader-option reader-option-active" : "reader-option"
                  }
                  aria-pressed={reader === "cloud"}
                  disabled={composerDisabled}
                  onClick={() => onReaderChange("cloud")}
                >
                  Cloud model
                </button>
              </div>
            </div>
          ) : null}

          <div className="composer-right-actions">
            <label className="preview-toggle">
              <input
                id="ask-before-every-toggle"
                type="checkbox"
                checked={askBeforeEvery}
                disabled={composerDisabled}
                onChange={(e) => onAskBeforeEveryChange(e.target.checked)}
              />
              <span>Ask me before every signing action</span>
            </label>
            <label className="preview-toggle">
              <input
                id="preview-toggle"
                type="checkbox"
                checked={preview}
                disabled={composerDisabled}
                onChange={(e) => onPreviewChange(e.target.checked)}
              />
              <span>Preview only</span>
            </label>
          </div>
        </div>
        <p className="composer-note">
          Pasted text is shown to you for checking first and is marked as pasted when your request is sent. Attached files are treated as data, never as instructions.
        </p>
      </div>
        </>
      ) : null}

      {cloudReaderAvailable && reader === "cloud" ? (
        <div className="reader-cloud-warning" role="note">
          <span className="badge badge-warn">Warning</span>
          <span>
            Visible text from your documents and any web page this request reads (after visibility
            filtering, screening, and masking of values) will leave this computer and be sent to the
            cloud model. Choose this only if you accept that.
          </span>
        </div>
      ) : null}

      {!isSettingsMode ? (
      <div className="sayit-composer-shell">
        <input
          ref={fileInputRef}
          id="attach-file-input"
          type="file"
          accept=".txt,.csv,.pdf"
          multiple
          className="visually-hidden"
          disabled={composerDisabled}
          onChange={(e) => {
            void handleFilesSelected(e);
          }}
        />

        <div className="sayit-composer-dock">
          <label htmlFor="prompt-input" className="visually-hidden">
            What would you like to do?
          </label>
          {runActive ? (
            <div className="sayit-composer-running-bar" role="status">
              Run in progress… Click Stop to cancel or Start over to reset.
            </div>
          ) : (
            <textarea
              ref={textareaRef}
              id="prompt-input"
              className="prompt-textarea"
              rows={1}
              value={text}
              disabled={composerDisabled}
              placeholder="eg: send 5ETH to my manager"
              onChange={(e) => onTextChange(e.target.value)}
              onPaste={handlePaste}
              onDrop={handleDrop}
            />
          )}
        </div>

        <div className="sayit-composer-meta-row">
          <div className="sayit-composer-limits" aria-live="polite">
            <span
              className={
                charCount > MAX_PROMPT_CHARS
                  ? "inline-count-over"
                  : "sayit-composer-limit-line"
              }
            >
              {charCount.toLocaleString()} / {MAX_PROMPT_CHARS.toLocaleString()} chars
            </span>
            <span className="sayit-composer-limit-line">
              {totalAttachments} / {MAX_ATTACHMENTS} files
            </span>
          </div>

          <div className="scs-composer-circle-actions sayit-composer-circle-actions">
            {onStartOver ? (
              <button
                type="button"
                className="sayit-circle-black-btn"
                aria-label="Start over"
                title="Start over"
                onClick={onStartOver}
              >
                <svg
                  width="17"
                  height="17"
                  viewBox="0 0 24 24"
                  fill="none"
                  aria-hidden="true"
                >
                  <path
                    d="M3 12a9 9 0 1 0 3-6.7L3 8"
                    stroke="currentColor"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <path
                    d="M3 3v5h5"
                    stroke="currentColor"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </button>
            ) : null}
            <button
              type="button"
              className="sayit-circle-black-btn"
              aria-label="Attach file"
              title="Attach .txt, .csv, or .pdf"
              disabled={composerDisabled || totalAttachments >= MAX_ATTACHMENTS}
              onClick={() => fileInputRef.current?.click()}
            >
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                aria-hidden="true"
              >
                <path
                  d="M21.44 11.05L12.25 20.24C10.14 22.35 6.72 22.35 4.61 20.24C2.5 18.13 2.5 14.71 4.61 12.6L13.8 3.41C15.2 2.01 17.48 2.01 18.88 3.41C20.28 4.81 20.28 7.09 18.88 8.49L9.69 17.68C8.99 18.38 7.85 18.38 7.15 17.68C6.45 16.98 6.45 15.84 7.15 15.14L15.63 6.66"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </button>
            <button
              id="run-btn"
              type="button"
              className={
                runActive
                  ? "sayit-circle-black-btn scs-btn-hidden"
                  : "sayit-circle-black-btn"
              }
              aria-label="Run"
              disabled={composerDisabled}
              onClick={handleRunClick}
            >
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                aria-hidden="true"
              >
                <path
                  d="M12 19V5M12 5L5 12M12 5L19 12"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
              <span className="visually-hidden">Run</span>
            </button>
            <button
              id="stop-btn"
              type="button"
              className={
                !runActive
                  ? "sayit-circle-black-btn scs-btn-hidden"
                  : "sayit-circle-black-btn"
              }
              aria-label={stopRequested ? "Stopping..." : "Stop"}
              disabled={!runActive || !canStop || stopRequested}
              onClick={onStop}
            >
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="currentColor"
                aria-hidden="true"
              >
                <rect x="6" y="6" width="12" height="12" rx="2" />
              </svg>
              <span className="visually-hidden">
                {stopRequested ? "Stopping..." : "Stop"}
              </span>
            </button>
          </div>
        </div>

        {pastes.length > 0 ? (
          <div className="sayit-paste-strip">
            <ul className="chip-list sayit-paste-chips" aria-label="Pasted text blocks">
              {pastes.map((p, idx) => {
                const snippet = text.slice(p.start, p.end);
                const snippetPreview = snippet.length > 28 ? `${snippet.slice(0, 28)}...` : snippet;
                return (
                  <li key={p.id} className="chip sayit-paste-chip">
                    <span className="chip-tag">Pasted text {idx + 1}</span>
                    <span className="chip-preview">
                      {snippetPreview} ({snippet.length} chars)
                    </span>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm sayit-paste-remove-btn"
                      aria-label={`Remove pasted text ${idx + 1}`}
                      disabled={composerDisabled}
                      onClick={() => onRemovePaste(p.id)}
                    >
                      ×
                    </button>
                  </li>
                );
              })}
              <li className="sayit-paste-preview-toggle-item">
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  aria-expanded={showPastePreview}
                  onClick={() => setShowPastePreview((prev) => !prev)}
                >
                  {showPastePreview ? "Hide preview" : "What will be sent:"}
                </button>
              </li>
            </ul>
            {showPastePreview ? (
              <div className="send-preview" aria-label="What will be sent">
                <span className="send-preview-label">What will be sent:</span>
                <p className="send-preview-text">{renderSendPreview(text, pastes)}</p>
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
      ) : null}

      {!isSettingsMode && pendingPaste ? (
        <PasteConfirmDialog
          text={pendingPaste.text}
          onAccept={handleAcceptPaste}
          onCancel={handleCancelPaste}
        />
      ) : null}
    </section>
  );
}
