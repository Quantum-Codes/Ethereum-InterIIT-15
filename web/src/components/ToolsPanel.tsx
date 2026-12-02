import { forwardRef, useImperativeHandle, useState } from "react";
import type { SettingsSectionHandle } from "../bridge";
import type { CloudSetupState, ToolSetupItem } from "../types";
import "./ToolsPanel.css";

export interface ToolsPanelProps {
  setup: CloudSetupState | null;
  disabled: boolean;
}

const KIND_LABELS: Record<string, string> = {
  sign: "Signing",
  read: "Read",
  compute: "Compute",
};

const KIND_DETAILS: Record<string, string> = {
  sign: "Requires your wallet signature.",
  read: "Reads data (no signature).",
  compute: "Computes values locally (no signature).",
};

/** Settings -> Tools: toggle planner tools and inspect brief details per tool. */
export const ToolsPanel = forwardRef<SettingsSectionHandle, ToolsPanelProps>(function ToolsPanel(
  { setup, disabled },
  ref
) {
  const tools = setup?.tools ?? [];
  const [draft, setDraft] = useState<Record<string, boolean> | null>(null);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});

  const isToolEnabled = (tool: ToolSetupItem): boolean =>
    draft && tool.name in draft ? draft[tool.name] : tool.enabled;

  useImperativeHandle(
    ref,
    () => ({
      collect: () => {
        if (!draft || tools.length === 0) return { changes: [] };
        const turnedOff = tools.filter((t) => t.enabled && !isToolEnabled(t)).map((t) => t.name);
        const turnedOn = tools.filter((t) => !t.enabled && isToolEnabled(t)).map((t) => t.name);
        if (turnedOff.length === 0 && turnedOn.length === 0) {
          return { changes: [] };
        }
        const enabledTools = tools.filter((t) => isToolEnabled(t)).map((t) => t.name);
        const changes: string[] = [];
        if (turnedOff.length > 0) {
          changes.push(`Tools disabled: ${turnedOff.join(", ")}`);
        }
        if (turnedOn.length > 0) {
          changes.push(`Tools enabled: ${turnedOn.join(", ")}`);
        }
        return {
          setup: { enabledTools },
          changes,
        };
      },
      reset: () => {
        setDraft(null);
      },
    }),
    [draft, tools]
  );

  const toggleTool = (name: string, nextVal: boolean) => {
    setDraft((prev) => {
      const base = prev ?? Object.fromEntries(tools.map((t) => [t.name, t.enabled]));
      return { ...base, [name]: nextVal };
    });
  };

  const toggleExpanded = (name: string) => {
    setExpanded((prev) => ({ ...prev, [name]: !prev[name] }));
  };

  const enabledCount = tools.filter((t) => isToolEnabled(t)).length;
  const allEnabled = tools.length > 0 && enabledCount === tools.length;

  const enableAll = () => {
    if (disabled || allEnabled) return;
    setDraft(Object.fromEntries(tools.map((t) => [t.name, true])));
  };

  const signingTools = tools.filter((t) => t.kind === "sign");
  const otherTools = tools.filter((t) => t.kind !== "sign");

  const renderToolRow = (tool: ToolSetupItem) => {
    const isOn = isToolEnabled(tool);
    const isOpen = Boolean(expanded[tool.name]);
    const kindLabel = KIND_LABELS[tool.kind] ?? (tool.kind || "Tool");
    const kindDetail = KIND_DETAILS[tool.kind] ?? "";
    const detailId = `tool-detail-${tool.name}`;

    return (
      <div
        key={tool.name}
        className={`tools-item${isOpen ? " is-open" : ""}${!isOn ? " is-disabled-tool" : ""}`}
      >
        <div className="tools-item-head">
          <button
            type="button"
            className="tools-expand-btn"
            aria-expanded={isOpen}
            aria-controls={detailId}
            onClick={() => toggleExpanded(tool.name)}
          >
            <span className="tools-expand-glyph" aria-hidden="true">
              {isOpen ? "−" : "+"}
            </span>
            <code className="tools-name">{tool.name}</code>
            <span className={`tools-kind-pill tools-kind-${tool.kind || "other"}`}>{kindLabel}</span>
            {!isOn ? <span className="tools-off-badge">Off</span> : null}
          </button>

          <label className="tools-switch" title={isOn ? `Disable ${tool.name}` : `Enable ${tool.name}`}>
            <input
              type="checkbox"
              role="switch"
              aria-label={`Enable ${tool.name}`}
              checked={isOn}
              disabled={disabled}
              onChange={(e) => toggleTool(tool.name, e.target.checked)}
            />
            <span className="tools-switch-track" aria-hidden="true">
              <span className="tools-switch-thumb" />
            </span>
          </label>
        </div>

        {isOpen ? (
          <div id={detailId} className="tools-item-body">
            {tool.description ? <p className="tools-desc">{tool.description}</p> : null}
            <div className="tools-meta-row">
              {kindDetail ? <span className="tools-kind-note">{kindDetail}</span> : null}
              {tool.args.length > 0 ? (
                <div className="tools-args">
                  <span className="tools-args-label">Arguments:</span>
                  {tool.args.map((arg) => (
                    <code key={arg} className="tools-arg-chip">
                      {arg}
                    </code>
                  ))}
                </div>
              ) : null}
            </div>
            {!isOn ? (
              <p className="tools-off-note">Turned off: removed from the planner&apos;s system prompt.</p>
            ) : null}
          </div>
        ) : null}
      </div>
    );
  };

  if (tools.length === 0) {
    return (
      <section className="card setup-card tools-panel" aria-labelledby="tools-panel-title">
        <div className="tools-panel-head">
          <h3 id="tools-panel-title" className="planner-mode-title">
            Tools
          </h3>
          <p className="setup-note">Connect and unlock the app to view and manage planner tools.</p>
        </div>
      </section>
    );
  }

  return (
    <section className="card setup-card tools-panel" aria-labelledby="tools-panel-title">
      <div className="tools-panel-head">
        <div className="tools-panel-title-row">
          <div>
            <h3 id="tools-panel-title" className="planner-mode-title">
              Tools
            </h3>
            <p className="setup-note">
              Choose which tools the planner can use. Turned-off tools are removed from the planner&apos;s system
              prompt and refused if planned. Press Save to apply.
            </p>
          </div>
        </div>
        <div className="tools-summary-bar">
          <span className="tools-count">
            {enabledCount} of {tools.length} tools enabled
          </span>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            disabled={disabled || allEnabled}
            onClick={enableAll}
          >
            Enable all
          </button>
        </div>
      </div>

      {signingTools.length > 0 ? (
        <div className="tools-group">
          <h4 className="tools-group-title">Signing tools</h4>
          <p className="tools-group-note">Actions that build a transaction or signature for your wallet.</p>
          <div className="tools-list">{signingTools.map(renderToolRow)}</div>
        </div>
      ) : null}

      {otherTools.length > 0 ? (
        <div className="tools-group">
          <h4 className="tools-group-title">Read &amp; compute tools</h4>
          <p className="tools-group-note">
            Balance and allowance reads, lookups, search, document reading, and math.
          </p>
          <div className="tools-list">{otherTools.map(renderToolRow)}</div>
        </div>
      ) : null}
    </section>
  );
});
