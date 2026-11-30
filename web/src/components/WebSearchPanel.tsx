import { useEffect, useRef, useState } from "react";
import type { SearchOption } from "../types";

export interface WebSearchPanelProps {
  bridgeReady: boolean;
  runActive: boolean;
  searchOptions: SearchOption[];
  notice: { ok: boolean; message: string } | null;
  onSaveSearchKey: (searchId: string, apiKey: string) => boolean;
  onClearSearchKey: (searchId: string) => boolean;
}

function formatSearchKeyStatus(opt: SearchOption): string {
  if (opt.keySource === "session") {
    return "Key set (this session only)";
  }
  if (opt.keySource === "env" || (opt.hasKey && opt.keySource !== "session")) {
    return "Using TAVILY_API_KEY from the environment";
  }
  return "No key";
}

export function WebSearchPanel({
  bridgeReady,
  runActive,
  searchOptions,
  notice,
  onSaveSearchKey,
  onClearSearchKey,
}: WebSearchPanelProps) {
  const tavilyOptions = searchOptions.filter((opt) => opt.kind === "tavily");
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [savingId, setSavingId] = useState<string | null>(null);
  const [localNotice, setLocalNotice] = useState<{ ok: boolean; message: string } | null>(null);
  const pendingActionRef = useRef<{ id: string; kind: "save" | "clear" } | null>(null);

  useEffect(() => {
    if (!notice || !pendingActionRef.current) return;
    const pending = pendingActionRef.current;
    pendingActionRef.current = null;
    setSavingId(null);
    setLocalNotice(notice);
    if (notice.ok && pending.kind === "save") {
      setDrafts((prev) => ({ ...prev, [pending.id]: "" }));
    }
  }, [notice]);

  const handleSave = (searchId: string) => {
    const trimmed = (drafts[searchId] ?? "").trim();
    if (!trimmed) {
      setLocalNotice({ ok: false, message: "Paste a Tavily API key before saving." });
      return;
    }
    const sent = onSaveSearchKey(searchId, trimmed);
    if (!sent) {
      setLocalNotice({
        ok: false,
        message:
          "The bridge is not connected, so nothing was saved. Start the access layer and open the URL it prints, then try again.",
      });
      return;
    }
    pendingActionRef.current = { id: searchId, kind: "save" };
    setSavingId(searchId);
    setLocalNotice(null);
  };

  const handleClear = (searchId: string) => {
    const sent = onClearSearchKey(searchId);
    if (!sent) {
      setLocalNotice({
        ok: false,
        message:
          "The bridge is not connected, so nothing was cleared. Start the access layer and open the URL it prints, then try again.",
      });
      return;
    }
    pendingActionRef.current = { id: searchId, kind: "clear" };
    setSavingId(searchId);
    setLocalNotice(null);
  };

  return (
    <details className="card setup-card" open>
      <summary>Web Search</summary>
      <p className="setup-note">
        Paste a Tavily API key for this running session only. It is kept in memory for this run of
        the app, never written to the settings file or <code>.env</code>, and never displayed again.
      </p>

      {tavilyOptions.length === 0 ? (
        <p className="setup-note">
          No Tavily search provider is configured in settings.
        </p>
      ) : (
        tavilyOptions.map((opt) => {
          const draft = drafts[opt.id] ?? "";
          const statusLine = formatSearchKeyStatus(opt);
          const isSessionKey = opt.keySource === "session";
          const busy = savingId === opt.id;
          return (
            <div key={opt.id} className="sayit-subpanel">
              <div className="sayit-subpanel-head">
                <h3>{opt.label}</h3>
                <span className={opt.available ? "badge badge-ok" : "badge badge-warn"}>
                  {statusLine}
                </span>
              </div>
              {opt.hasKey ? (
                <div className="setup-field">
                  <span>Tavily API key</span>
                  <div className="sayit-masked-key-box" aria-label={`${opt.label} API key is set`}>
                    <span className="sayit-masked-key-dots" aria-hidden="true">
                      ••••••••••••••••••••••••
                    </span>
                    <button
                      type="button"
                      className="btn btn-danger btn-sm"
                      disabled={!bridgeReady || runActive || busy || !isSessionKey}
                      title={
                        isSessionKey
                          ? "Delete session API key"
                          : "Configured via TAVILY_API_KEY in the environment"
                      }
                      onClick={() => handleClear(opt.id)}
                    >
                      {busy ? "Deleting…" : "Delete"}
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <label className="setup-field" htmlFor={`search-api-key-${opt.id}`}>
                    <span>Tavily API key</span>
                    <input
                      id={`search-api-key-${opt.id}`}
                      name={`searchApiKey_${opt.id}`}
                      type="password"
                      autoComplete="off"
                      value={draft}
                      placeholder="tvly-..."
                      disabled={!bridgeReady || runActive || busy}
                      onChange={(e) =>
                        setDrafts((prev) => ({ ...prev, [opt.id]: e.target.value }))
                      }
                    />
                  </label>
                  <div className="setup-actions">
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={!bridgeReady || runActive || busy || !draft.trim()}
                      onClick={() => handleSave(opt.id)}
                    >
                      {busy ? "Saving…" : "Save"}
                    </button>
                  </div>
                </>
              )}
            </div>
          );
        })
      )}

      {localNotice ? (
        <p
          className={localNotice.ok ? "setup-note" : "setup-note setup-note-error"}
          role="status"
          aria-live="polite"
        >
          {localNotice.message}
        </p>
      ) : null}
    </details>
  );
}
