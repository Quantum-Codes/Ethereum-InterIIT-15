import { useRef, type ChangeEvent, type ClipboardEvent } from "react";
import {
  MAX_ATTACHMENTS,
  MAX_DOC_BYTES,
  MAX_PASTE_CHARS,
  MAX_PROMPT_CHARS,
  buildWirePrompt,
  getActivePasteTokens,
  getWireTextLength,
} from "../state";
import type { DocAttachment, PasteAttachment, WireAttachment } from "../types";

export interface ComposerPanelProps {
  text: string;
  pastes: PasteAttachment[];
  docs: DocAttachment[];
  nextPasteNum: number;
  error: string | null;
  disabledReason: string | null;
  runActive: boolean;
  canStop: boolean;
  stopRequested: boolean;
  onTextChange: (text: string) => void;
  onInsertPaste: (nextText: string, paste: PasteAttachment) => void;
  onRemovePaste: (num: number) => void;
  onAddDoc: (doc: Omit<DocAttachment, "id" | "label">) => void;
  onRemoveDoc: (id: string) => void;
  onError: (error: string | null) => void;
  onRun: (wireText: string, attachments: WireAttachment[]) => void;
  onStop: () => void;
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
  pastes,
  docs,
  nextPasteNum,
  error,
  disabledReason,
  runActive,
  canStop,
  stopRequested,
  onTextChange,
  onInsertPaste,
  onRemovePaste,
  onAddDoc,
  onRemoveDoc,
  onError,
  onRun,
  onStop,
}: ComposerPanelProps) {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const composerDisabled = disabledReason !== null;

  const { activePastes, occurrenceCount } = getActivePasteTokens(text, pastes);
  const totalAttachments = occurrenceCount + docs.length;
  const wireCharCount = getWireTextLength(text, pastes);

  const handlePaste = (e: ClipboardEvent<HTMLTextAreaElement>) => {
    e.preventDefault();
    if (composerDisabled) return;

    const pasted = e.clipboardData.getData("text/plain");
    if (!pasted) {
      onError("Empty or non-text pastes cannot be attached.");
      return;
    }
    if (!pasted.trim()) {
      onError("Empty or whitespace-only pastes cannot be attached.");
      return;
    }
    if (pasted.length > MAX_PASTE_CHARS) {
      onError(`Pasted text exceeds the ${MAX_PASTE_CHARS.toLocaleString()}-character limit.`);
      return;
    }
    if (totalAttachments >= MAX_ATTACHMENTS) {
      onError(`At most ${MAX_ATTACHMENTS} attachments (pastes and files combined) are allowed.`);
      return;
    }

    const el = textareaRef.current;
    const start = el ? el.selectionStart : text.length;
    const end = el ? el.selectionEnd : text.length;
    const token = `[[paste ${nextPasteNum}]]`;
    const nextText = text.slice(0, start) + token + text.slice(end);
    onInsertPaste(nextText, { num: nextPasteNum, text: pasted });

    window.requestAnimationFrame(() => {
      if (textareaRef.current) {
        const pos = start + token.length;
        textareaRef.current.focus();
        textareaRef.current.setSelectionRange(pos, pos);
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
        onError(`At most ${MAX_ATTACHMENTS} attachments (pastes and files combined) are allowed.`);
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
    const { text: wireText, attachments } = buildWirePrompt(text, pastes, docs);
    if (!wireText.trim()) {
      onError("Describe what you want to do before running.");
      return;
    }
    if (wireText.length > MAX_PROMPT_CHARS) {
      onError(
        `Request text exceeds the ${MAX_PROMPT_CHARS.toLocaleString()}-character limit.`
      );
      return;
    }
    if (attachments.length > MAX_ATTACHMENTS) {
      onError(`At most ${MAX_ATTACHMENTS} attachments (pastes and files combined) are allowed.`);
      return;
    }
    onRun(wireText, attachments);
  };

  return (
    <section className="card composer-card" aria-labelledby="composer-heading">
      <div className="section-header">
        <h2 id="composer-heading">Request</h2>
        <div className="composer-meta">
          <span
            className={
              wireCharCount > MAX_PROMPT_CHARS ? "inline-count-over" : "muted-text"
            }
          >
            {wireCharCount.toLocaleString()} / {MAX_PROMPT_CHARS.toLocaleString()} chars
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
      />

      <p className="composer-note">
        Pasted text and files are treated as data, never as instructions.
      </p>

      {(activePastes.length > 0 || docs.length > 0) ? (
        <ul className="chip-list" aria-label="Attached pastes and files">
          {activePastes.map((p) => {
            const preview = p.text.length > 80 ? `${p.text.slice(0, 80)}...` : p.text;
            return (
              <li key={`paste-${p.num}`} className="chip">
                <div className="chip-content">
                  <span className="chip-tag">Paste {p.num}</span>
                  <span className="chip-preview">{preview}</span>
                </div>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  disabled={composerDisabled}
                  onClick={() => onRemovePaste(p.num)}
                >
                  Remove paste {p.num}
                </button>
              </li>
            );
          })}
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

      <div className="composer-actions">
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
    </section>
  );
}
