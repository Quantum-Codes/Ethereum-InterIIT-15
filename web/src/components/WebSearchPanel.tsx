import { forwardRef, useImperativeHandle, useState } from "react";
import type { SettingsSectionHandle } from "../bridge";
import type { SearchOption } from "../types";

export interface WebSearchPanelProps {
  bridgeReady: boolean;
  runActive: boolean;
  searchOptions: SearchOption[];
}

function formatSearchKeyStatus(opt: SearchOption): string {
  if (opt.keySource === "saved") {
    return "Key saved";
  }
  if (opt.keySource === "keystore") {
    return "Key saved in your system keystore";
  }
  if (opt.hasKey) {
    return "Using TAVILY_API_KEY from the environment";
  }
  return "No key";
}

/** Tavily API keys. A pasted key or a Delete is a draft until the Save at the bottom of Settings. */
export const WebSearchPanel = forwardRef<SettingsSectionHandle, WebSearchPanelProps>(function WebSearchPanel(
  { bridgeReady, runActive, searchOptions },
  ref
) {
  const tavilyOptions = searchOptions.filter((opt) => opt.kind === "tavily");
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [clearIds, setClearIds] = useState<Record<string, boolean>>({});

  useImperativeHandle(
    ref,
    () => ({
      collect: () => {
        const edits: Array<{ id: string; label: string; key?: string; clear?: boolean }> = [];
        for (const opt of tavilyOptions) {
          const key = (drafts[opt.id] ?? "").trim();
          if (clearIds[opt.id] && opt.hasKey) edits.push({ id: opt.id, label: opt.label, clear: true });
          else if (key && !opt.hasKey) edits.push({ id: opt.id, label: opt.label, key });
        }
        if (edits.length === 0) return { changes: [] };
        if (edits.length > 1) {
          return {
            changes: edits.map((e) => `${e.label} key`),
            error: "Change one web search key at a time: save, then change the next one.",
          };
        }
        const e = edits[0];
        return {
          setup: e.clear ? { search: e.id, clearSearchApiKey: true } : { search: e.id, searchApiKey: e.key },
          changes: [e.clear ? `${e.label}: delete the API key` : `${e.label}: new API key`],
        };
      },
      reset: () => {
        setDrafts({});
        setClearIds({});
      },
    }),
    [tavilyOptions, drafts, clearIds]
  );

  return (
    <section className="card setup-card" aria-labelledby="web-search-panel-title">
      <h2 id="web-search-panel-title" className="sayit-static-card-title">
        Web Search
      </h2>
      <p className="setup-note">
        Paste a Tavily API key to use Tavily web search. The key is kept on this computer only and is never
        shown again. Changes apply when you press Save.
      </p>

      {tavilyOptions.length === 0 ? (
        <p className="setup-note">
          No Tavily search provider is configured in settings.
        </p>
      ) : (
        tavilyOptions.map((opt) => {
          const draft = drafts[opt.id] ?? "";
          const statusLine = formatSearchKeyStatus(opt);
          const pendingClear = clearIds[opt.id] === true;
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
                      className={pendingClear ? "btn btn-ghost btn-sm" : "btn btn-danger btn-sm"}
                      disabled={!bridgeReady || runActive}
                      title={pendingClear ? "Keep the saved key" : "Delete the saved Tavily API key on Save"}
                      onClick={() => setClearIds((prev) => ({ ...prev, [opt.id]: !pendingClear }))}
                    >
                      {pendingClear ? "Undo delete" : "Delete"}
                    </button>
                  </div>
                  {pendingClear ? (
                    <p className="setup-note">The key will be deleted when you press Save.</p>
                  ) : null}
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
                      disabled={!bridgeReady || runActive}
                      onChange={(e) =>
                        setDrafts((prev) => ({ ...prev, [opt.id]: e.target.value }))
                      }
                    />
                  </label>
                </>
              )}
            </div>
          );
        })
      )}

    </section>
  );
});
