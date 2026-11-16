import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

export interface PasteConfirmDialogProps {
  text: string;
  note?: string;
  onAccept: () => void;
  onCancel: () => void;
}

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function PasteConfirmDialog({
  text,
  note,
  onAccept,
  onCancel,
}: PasteConfirmDialogProps) {
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const scrollBoxRef = useRef<HTMLPreElement | null>(null);
  const [hasReachedBottom, setHasReachedBottom] = useState(false);

  const checkScroll = useCallback(() => {
    const el = scrollBoxRef.current;
    if (!el) return;
    if (el.scrollTop + el.clientHeight >= el.scrollHeight - 2) {
      setHasReachedBottom(true);
    }
  }, []);

  useLayoutEffect(() => {
    checkScroll();
    const el = scrollBoxRef.current;
    let observer: ResizeObserver | undefined;
    if (el && typeof ResizeObserver !== "undefined") {
      observer = new ResizeObserver(() => {
        checkScroll();
      });
      observer.observe(el);
    }
    window.addEventListener("resize", checkScroll);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", checkScroll);
    };
  }, [text, checkScroll]);

  useEffect(() => {
    scrollBoxRef.current?.focus();
  }, []);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        onCancel();
        return;
      }
      if (e.key === "Tab") {
        const container = dialogRef.current;
        if (!container) return;
        const focusables = Array.from(
          container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
        ).filter((el) => !el.hasAttribute("disabled"));
        if (focusables.length === 0) {
          e.preventDefault();
          return;
        }
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        const active = document.activeElement as HTMLElement | null;
        if (e.shiftKey) {
          if (!active || active === first || !container.contains(active)) {
            e.preventDefault();
            last.focus();
          }
        } else if (!active || active === last || !container.contains(active)) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [onCancel]);

  return (
    <div className="modal-backdrop">
      <div
        ref={dialogRef}
        className="modal-dialog card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="paste-dialog-title"
        aria-describedby="paste-dialog-desc"
      >
        <h2 id="paste-dialog-title">Check what you are pasting</h2>
        <p id="paste-dialog-desc" className="paste-dialog-desc">
          {note ?? "This text will become part of your request. Read all of it before you accept."}
        </p>

        <pre
          ref={scrollBoxRef}
          className="paste-preview-box"
          tabIndex={0}
          aria-label="Cleaned pasted text"
          onScroll={checkScroll}
        >
          {text}
        </pre>

        {!hasReachedBottom ? (
          <div className="paste-scroll-pointer" aria-live="polite">
            <span className="paste-scroll-arrow" aria-hidden="true" />
            <span>Scroll down to read everything</span>
          </div>
        ) : null}

        {!hasReachedBottom ? (
          <p id="paste-confirm-reason" className="paste-disabled-reason">
            "Yes, paste it" is disabled until you scroll to the bottom.
          </p>
        ) : null}

        <div className="modal-actions">
          <button
            type="button"
            className="btn btn-primary"
            disabled={!hasReachedBottom}
            aria-describedby={!hasReachedBottom ? "paste-confirm-reason" : undefined}
            onClick={onAccept}
          >
            Yes, paste it
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={onCancel}
          >
            No, do not paste it
          </button>
        </div>
      </div>
    </div>
  );
}
