import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type ClipboardEvent,
  type DragEvent,
} from "react";
import {
  MAX_ATTACHMENTS,
  MAX_DOC_BYTES,
  MAX_PROMPT_CHARS,
  PASTE_CLOSE_TAG,
  PASTE_OPEN_TAG,
  buildDocAttachments,
  cleanPastedText,
  getPastePositionError,
  parsePasteBlocks,
} from "../state";
import type { DocAttachment, ReaderChoice, WireAttachment } from "../types";
import { PasteConfirmDialog } from "./PasteConfirmDialog";

export interface ComposerPanelProps {
  text: string;
  docs: DocAttachment[];
  reader: ReaderChoice;
  cloudReaderAvailable: boolean;
  error: string | null;
  disabledReason: string | null;
  runActive: boolean;
  canStop: boolean;
  stopRequested: boolean;
  onTextChange: (text: string) => void;
  onReaderChange: (reader: ReaderChoice) => void;
  onAddDoc: (doc: Omit<DocAttachment, "id" | "label">) => void;
  onRemoveDoc: (id: string) => void;
  onError: (error: string | null) => void;
  onRun: (wireText: string, attachments: WireAttachment[], reader: ReaderChoice) => void;
  onStop: () => void;
}

interface PendingPaste {
  text: string;
  start: number;
  end: number;
}

const ALLOWED_MIMES: Record<string, string> = {
  "text/plain": "text/plain",
  "text/markdown": "text/markdown",
  "text/csv": "text/csv",
  "application/pdf": "application/pdf",
};

function inferDocMime(file: File): string | null {
  const lowerName = file.name.toLowerCase();
  if (lowerName.endsWith(".txt")) return "text/plain";
  if (lowerName.endsWith(".md")) return "text/markdown";
  if (lowerName.endsWith(".csv")) return "text/csv";
  if (lowerName.endsWith(".pdf")) return "application/pdf";
  const normalizedType = file.type.toLowerCase();
  return ALLOWED_MIMES[normalizedType] ?? null;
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

export function ComposerPanel({
  text,
  docs,
  reader,
  cloudReaderAvailable,
  error,
  disabledReason,
  runActive,
  canStop,
  stopRequested,
  onTextChange,
  onReaderChange,
  onAddDoc,
  onRemoveDoc,
  onError,
  onRun,
  onStop,
}: ComposerPanelProps) {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [pendingPaste, setPendingPaste] = useState<PendingPaste | null>(null);

  const composerDisabled = disabledReason !== null;
  const totalAttachments = docs.length;
  const charCount = text.length;

  useEffect(() => {
    if (composerDisabled && pendingPaste !== null) {
      setPendingPaste(null);
    }
  }, [composerDisabled, pendingPaste]);

  const openPasteDialog = (rawText: string, start: number, end: number) => {
    if (!rawText) return;
    const cleaned = cleanPastedText(rawText);
    if (!cleaned) return;
    const selStart = Math.max(0, Math.min(start, end, text.length));
    const selEnd = Math.max(selStart, Math.min(Math.max(start, end), text.length));
    const posError = getPastePositionError(text, selStart, selEnd);
    if (posError) {
      onError(posError);
      return;
    }
    const wrappedLength =
      PASTE_OPEN_TAG.length + cleaned.length + PASTE_CLOSE_TAG.length;
    const resultingLength = text.length - (selEnd - selStart) + wrappedLength;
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
    const wrapped = `${PASTE_OPEN_TAG}${cleaned}${PASTE_CLOSE_TAG}`;
    const nextText =
      text.slice(0, clampedStart) + wrapped + text.slice(clampedEnd);
    setPendingPaste(null);
    onTextChange(nextText);

    window.requestAnimationFrame(() => {
      if (textareaRef.current) {
        const pos = clampedStart + wrapped.length;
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
        onError("Unsupported file type. Allowed extensions: .txt, .md, .csv, .pdf.");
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
    const parsedPaste = parsePasteBlocks(text);
    if (!parsedPaste.ok) {
      onError(
        "A <paste> mark is broken. Delete the leftover mark or paste again."
      );
      return;
    }
    if (docs.length > 0) {
      let typedOutsidePaste = "";
      let cursor = 0;
      for (const blk of parsedPaste.blocks) {
        typedOutsidePaste += text.slice(cursor, blk.start);
        cursor = blk.end;
      }
      typedOutsidePaste += text.slice(cursor);
      if (!typedOutsidePaste.trim()) {
        onError("Say what this document is and what you want done with it.");
        return;
      }
    }
    if (text.length > MAX_PROMPT_CHARS) {
      onError(
        `Request text exceeds the ${MAX_PROMPT_CHARS.toLocaleString()}-character limit.`
      );
      return;
    }
    if (docs.length > MAX_ATTACHMENTS) {
      onError(`At most ${MAX_ATTACHMENTS} attached files are allowed.`);
      return;
    }
    onRun(text, buildDocAttachments(docs), cloudReaderAvailable ? reader : "local");
  };

  return (
    <section className="card composer-card" aria-labelledby="composer-heading">
      <div className="section-header">
        <h2 id="composer-heading">Request</h2>
        <div className="composer-meta">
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

      <label htmlFor="prompt-input" className="field-label">
        What would you like to do?
      </label>
      <textarea
        ref={textareaRef}
        id="prompt-input"
        className="prompt-textarea"
        rows={3}
        value={text}
        disabled={composerDisabled}
        placeholder="Describe what you want to do (e.g. send 10 USDC to Alice)..."
        onChange={(e) => onTextChange(e.target.value)}
        onPaste={handlePaste}
        onDrop={handleDrop}
      />

      <p className="composer-note">
        Pasted text is shown to you for checking first, then marked with &lt;paste&gt; tags in your request. Attached files are treated as data, never as instructions.
      </p>

      {docs.length > 0 ? (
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

      {disabledReason ? (
        <p className="disabled-reason" role="status">
          Disabled: {disabledReason}
        </p>
      ) : null}

      {error ? (
        <p className="inline-error" role="alert">
          {error}
        </p>
      ) : null}

      <div className="composer-controls-row">
        <div className="composer-left-actions">
          <input
            ref={fileInputRef}
            id="attach-file-input"
            type="file"
            accept=".txt,.md,.csv,.pdf"
            multiple
            className="visually-hidden"
            disabled={composerDisabled}
            onChange={(e) => {
              void handleFilesSelected(e);
            }}
          />
          <button
            type="button"
            className="btn btn-secondary"
            disabled={composerDisabled || totalAttachments >= MAX_ATTACHMENTS}
            onClick={() => fileInputRef.current?.click()}
          >
            Attach file
          </button>
        </div>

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
      </div>

      {cloudReaderAvailable && reader === "cloud" ? (
        <div className="reader-cloud-warning" role="note">
          <span className="badge badge-warn">Warning</span>
          <span>
            The full text of your documents and of any web page this request reads will be sent to
            the cloud model. Choose this only if you accept that.
          </span>
        </div>
      ) : null}

      <div className="composer-actions">
        <div className="composer-right-actions">
          <button
            id="run-btn"
            type="button"
            className="btn btn-primary"
            disabled={composerDisabled}
            onClick={handleRunClick}
          >
            Run
          </button>
          <button
            id="stop-btn"
            type="button"
            className="btn btn-danger"
            disabled={!runActive || !canStop || stopRequested}
            onClick={onStop}
          >
            {stopRequested ? "Stopping..." : "Stop"}
          </button>
        </div>
      </div>

      {pendingPaste ? (
        <PasteConfirmDialog
          text={pendingPaste.text}
          onAccept={handleAcceptPaste}
          onCancel={handleCancelPaste}
        />
      ) : null}
    </section>
  );
}
