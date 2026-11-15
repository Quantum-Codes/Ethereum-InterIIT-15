import { useState } from "react";
import {
  extractToolName,
  formatOutputSourceBadge,
  formatSigningOutputSummary,
  mergePlanSteps,
  normalizeNodeStatus,
  renderTimeMarkers,
} from "../state";
import type { NodeProgress, PlannedNode, StepKind } from "../types";

export interface PlanViewProps {
  plannedNodes: PlannedNode[];
  nodeStatuses: Record<string, NodeProgress>;
}

const KIND_LABELS: Record<StepKind, string> = {
  read: "read",
  compute: "compute",
  condition: "condition",
  sign: "sign",
  tool: "tool",
};

interface SvgNodePos {
  id: string;
  label: string;
  kind: StepKind;
  statusCategory: "waiting" | "running" | "done" | "skipped" | "failed";
  x: number;
  y: number;
}

function buildSvgLayout(
  steps: ReturnType<typeof mergePlanSteps>
): { width: number; height: number; nodes: SvgNodePos[]; edges: Array<{ x1: number; y1: number; x2: number; y2: number; key: string }> } {
  const layerMap = new Map<string, number>();
  for (const step of steps) {
    let maxParentLayer = -1;
    for (const pid of step.parents) {
      const pLayer = layerMap.get(pid);
      if (pLayer !== undefined && pLayer > maxParentLayer) {
        maxParentLayer = pLayer;
      }
    }
    layerMap.set(step.id, maxParentLayer + 1);
  }

  const columns = new Map<number, typeof steps>();
  let maxLayer = 0;
  for (const step of steps) {
    const layer = layerMap.get(step.id) ?? 0;
    if (layer > maxLayer) maxLayer = layer;
    const col = columns.get(layer) ?? [];
    col.push(step);
    columns.set(layer, col);
  }

  const boxW = 148;
  const boxH = 44;
  const gapX = 48;
  const gapY = 20;
  const pad = 16;

  let maxRows = 1;
  for (const col of columns.values()) {
    if (col.length > maxRows) maxRows = col.length;
  }

  const posMap = new Map<string, SvgNodePos>();
  const nodes: SvgNodePos[] = [];
  for (let layer = 0; layer <= maxLayer; layer += 1) {
    const col = columns.get(layer) ?? [];
    col.forEach((step, rowIdx) => {
      const x = pad + layer * (boxW + gapX);
      const y = pad + rowIdx * (boxH + gapY);
      const toolName = extractToolName(step.call) || step.type || step.id;
      const status = normalizeNodeStatus(step.progress?.status);
      const item: SvgNodePos = {
        id: step.id,
        label: `${step.id}: ${toolName}`,
        kind: step.kind,
        statusCategory: status.category,
        x,
        y,
      };
      posMap.set(step.id, item);
      nodes.push(item);
    });
  }

  const edges: Array<{ x1: number; y1: number; x2: number; y2: number; key: string }> = [];
  for (const step of steps) {
    const child = posMap.get(step.id);
    if (!child) continue;
    for (const pid of step.parents) {
      const parent = posMap.get(pid);
      if (!parent) continue;
      edges.push({
        key: `${pid}->${step.id}`,
        x1: parent.x + boxW,
        y1: parent.y + boxH / 2,
        x2: child.x,
        y2: child.y + boxH / 2,
      });
    }
  }

  const width = Math.max(320, pad * 2 + (maxLayer + 1) * boxW + maxLayer * gapX);
  const height = Math.max(100, pad * 2 + maxRows * boxH + Math.max(0, maxRows - 1) * gapY);
  return { width, height, nodes, edges };
}

export function PlanView({ plannedNodes, nodeStatuses }: PlanViewProps) {
  const [showGraph, setShowGraph] = useState(false);
  const [expandedSteps, setExpandedSteps] = useState<Record<string, boolean>>({});
  const steps = mergePlanSteps(plannedNodes, nodeStatuses);

  if (steps.length === 0) {
    return (
      <section className="card plan-card" aria-labelledby="plan-heading">
        <h2 id="plan-heading">Planned steps</h2>
        <p className="muted-text">
          No plan yet. Submit a request to inspect the step-by-step plan before any transaction runs.
        </p>
      </section>
    );
  }

  const svg = showGraph ? buildSvgLayout(steps) : null;

  return (
    <section className="card plan-card" aria-labelledby="plan-heading">
      <div className="section-header">
        <h2 id="plan-heading">Planned steps ({steps.length})</h2>
        {plannedNodes.length > 0 ? (
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            aria-expanded={showGraph}
            onClick={() => setShowGraph((prev) => !prev)}
          >
            {showGraph ? "Hide graph" : "Show graph"}
          </button>
        ) : null}
      </div>

      {svg ? (
        <div className="dag-svg-wrap">
          <svg
            className="dag-svg"
            viewBox={`0 0 ${svg.width} ${svg.height}`}
            width={svg.width}
            height={svg.height}
            role="img"
            aria-label="Planned DAG dependency graph"
          >
            {svg.edges.map((e) => (
              <line
                key={e.key}
                x1={e.x1}
                y1={e.y1}
                x2={e.x2}
                y2={e.y2}
                className="dag-edge"
              />
            ))}
            {svg.nodes.map((n) => (
              <g key={n.id} transform={`translate(${n.x}, ${n.y})`}>
                <rect
                  width={148}
                  height={44}
                  rx={6}
                  className={`dag-node dag-node-${n.statusCategory}`}
                />
                <text x={8} y={18} className="dag-node-title">
                  {n.label.slice(0, 20)}
                </text>
                <text x={8} y={34} className="dag-node-sub">
                  {n.kind} · {n.statusCategory}
                </text>
              </g>
            ))}
          </svg>
        </div>
      ) : null}

      <ul id="run-dag" className="step-list">
        {steps.map((step) => {
          const status = normalizeNodeStatus(step.progress?.status);
          const sourceBadge = formatOutputSourceBadge(step.progress?.source);
          const parentsText =
            step.parents.length > 0
              ? `after ${step.parents.join(", ")}`
              : "no dependencies";

          return (
            <li key={step.id} className={`plan-step plan-step-${status.category}`}>
              <div className="plan-step-top">
                <div className="plan-step-id-group">
                  <strong className="plan-step-id">{step.id}</strong>
                  <span className={`kind-badge kind-${step.kind}`}>
                    {KIND_LABELS[step.kind]}
                  </span>
                  <span className="plan-step-parents">{parentsText}</span>
                </div>
                <span className={`status-pill status-${status.category}`}>
                  {status.label}
                </span>
              </div>

              <div className="plan-step-call">
                <code>{step.call}</code>
              </div>

              {step.progress?.error ? (
                <p className="plan-step-error">Error: {step.progress.error}</p>
              ) : step.progress?.output !== undefined && step.progress.output !== "" ? (
                (() => {
                  const signingSummary = formatSigningOutputSummary(step.progress.output);
                  if (signingSummary) {
                    const isExpanded = Boolean(expandedSteps[step.id]);
                    return (
                      <div className="signing-output-block">
                        <div className="signing-output-header">
                          <span className="plan-step-output">{signingSummary.headline}</span>
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            aria-expanded={isExpanded}
                            onClick={() =>
                              setExpandedSteps((prev) => ({
                                ...prev,
                                [step.id]: !prev[step.id],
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
                        <p className="sourced-output-text">{step.progress.output}</p>
                      </div>
                    );
                  }
                  return (
                    <p className="plan-step-output">
                      Output: {renderTimeMarkers(step.progress.output, step.progress.receivedAt)}
                    </p>
                  );
                })()
              ) : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
