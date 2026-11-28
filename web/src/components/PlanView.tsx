import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from "react";
import { createPortal } from "react-dom";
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
  graphEvents: NodeProgress[];
  compactForSigning?: boolean;
  runFinished?: boolean;
}

const KIND_LABELS: Record<StepKind, string> = {
  read: "read",
  compute: "compute",
  condition: "condition",
  sign: "sign",
  tool: "tool",
};

const FRIENDLY_TOOL_LABELS: Record<string, string> = {
  get_bal: "Get balance",
  math: "Compute",
  send: "Send",
  swap: "Swap",
  swap_and_send: "Swap & Send",
  approve: "Approve",
  approve_permit2: "Approve Permit2",
  sign_permit2_permit: "Sign Permit2",
  permit: "Permit",
  transferfrom: "TransferFrom",
  revoke_allowance: "Revoke allowance",
  allowance: "Check allowance",
  get_permit2_allowance: "Permit2 allowance",
  get_permit2_expiry_time: "Permit2 expiry",
  ens_resolve: "Resolve ENS",
  check_registry: "Check contacts",
  get_exchange_Rate: "Exchange rate",
  get_exchange_rate: "Exchange rate",
  doc_search: "Search docs",
  websearch: "Web search",
  ask_user: "Ask user",
};

function friendlyToolLabel(toolName: string, nodeType: string, fallbackId: string): string {
  if (toolName && FRIENDLY_TOOL_LABELS[toolName]) {
    return FRIENDLY_TOOL_LABELS[toolName];
  }
  return toolName || nodeType || fallbackId;
}

const TIP_WIDTH = 300;
const TIP_HEIGHT = 168;

function placeNear(el: HTMLElement): { top: number; left: number } {
  const rect = el.getBoundingClientRect();
  let left = rect.left + rect.width / 2 - TIP_WIDTH / 2;
  left = Math.max(12, Math.min(left, window.innerWidth - TIP_WIDTH - 12));
  const below = rect.bottom + 10;
  const above = rect.top - TIP_HEIGHT - 10;
  const top = below + TIP_HEIGHT > window.innerHeight - 8 && above > 8 ? above : below;
  return { top, left };
}

type NodeBox = { x: number; y: number; w: number; h: number };

type EdgeEnds = {
  key: string;
  parentId: string;
  childId: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
};

const EDGE_IDLE = "#6b7280";
const EDGE_LIVE = "#4ade80";
const EDGE_DONE = "#047857";
const EDGE_FAIL = "#ef4444";
const EDGE_SKIP = "#4b5563";

function edgeStroke(parentCategory: string, childCategory: string): string {
  if (childCategory === "skipped") return EDGE_SKIP;
  if (parentCategory === "failed" || childCategory === "failed") return EDGE_FAIL;
  if (parentCategory === "running" || childCategory === "running") return EDGE_LIVE;
  if (parentCategory === "done" && childCategory === "waiting") return EDGE_LIVE;
  if (parentCategory === "done") return EDGE_DONE;
  return EDGE_IDLE;
}

function rimPoint(box: NodeBox, side: "left" | "right", index: number, count: number): { x: number; y: number } {
  const cx = box.x + box.w / 2;
  const cy = box.y + box.h / 2;
  const radius = Math.min(box.w, box.h) / 2;
  const spread = count <= 1 ? 0 : ((index - (count - 1) / 2) / ((count - 1) / 2)) * 0.65;
  const angle = side === "right" ? spread : Math.PI - spread;
  return { x: cx + Math.cos(angle) * radius, y: cy + Math.sin(angle) * radius };
}

function edgePath(x1: number, y1: number, x2: number, y2: number): { d: string; head: string } {
  const dir = x2 >= x1 ? 1 : -1;
  const headLen = 8;
  const lineX = x2 - dir * headLen;
  const span = Math.max(24, Math.abs(x2 - x1) * 0.45);
  const d = `M ${x1} ${y1} C ${x1 + dir * span} ${y1}, ${lineX - dir * span} ${y2}, ${lineX} ${y2}`;
  const head = `M ${x2} ${y2} L ${lineX} ${y2 - 4.5} L ${lineX} ${y2 + 4.5} Z`;
  return { d, head };
}

function hoverResult(step: ReturnType<typeof mergePlanSteps>[number]): string | null {
  if (step.progress?.error) return `Error: ${step.progress.error}`;
  const output = step.progress?.output;
  if (output === undefined || output === "") return null;
  const signing = formatSigningOutputSummary(output);
  const text = signing ? signing.headline : renderTimeMarkers(output, step.progress?.receivedAt ?? 0);
  const source = formatOutputSourceBadge(step.progress?.source);
  return source ? `${source} · ${text}` : text;
}

function buildLayeredColumns(
  steps: ReturnType<typeof mergePlanSteps>
): { maxLayer: number; columns: Map<number, typeof steps> } {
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

  return { maxLayer, columns };
}

const GRAPH_STEP_MS = 560;

export function PlanView({
  plannedNodes,
  graphEvents,
  compactForSigning = false,
  runFinished = false,
}: PlanViewProps) {
  const [minimized, setMinimized] = useState(false);
  const [showDetails, setShowDetails] = useState(false);
  const [zoomPct, setZoomPct] = useState(100);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isPanning, setIsPanning] = useState(false);
  const [graphHeight, setGraphHeight] = useState(140);
  const [expandedSteps, setExpandedSteps] = useState<Record<string, boolean>>({});
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [hoverBox, setHoverBox] = useState<{ top: number; left: number } | null>(null);
  const panDragRef = useRef<{
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  } | null>(null);
  const resizeDragRef = useRef<{ startY: number; origH: number } | null>(null);
  const hoverElRef = useRef<HTMLElement | null>(null);
  const flowRef = useRef<HTMLDivElement | null>(null);
  const nodeRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const edgeSigRef = useRef("");
  const [edgeEnds, setEdgeEnds] = useState<EdgeEnds[]>([]);
  const [flowSize, setFlowSize] = useState({ w: 0, h: 0 });
  const [shownCount, setShownCount] = useState(0);
  const [reduceMotion, setReduceMotion] = useState(
    () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  );
  const planSignature = plannedNodes.map((node) => `${node.id}:${node.call}`).join("|");
  const visibleCount = reduceMotion || runFinished ? graphEvents.length : shownCount;
  const shownStatuses: Record<string, NodeProgress> = {};
  for (const event of graphEvents.slice(0, visibleCount)) {
    shownStatuses[event.id] = event;
  }
  const steps = mergePlanSteps(plannedNodes, shownStatuses);
  const prevPlanSignatureRef = useRef("");
  const sectionRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const apply = () => setReduceMotion(media.matches);
    apply();
    media.addEventListener("change", apply);
    return () => media.removeEventListener("change", apply);
  }, []);

  useEffect(() => {
    setShownCount(0);
  }, [planSignature]);

  useEffect(() => {
    if (reduceMotion || runFinished || shownCount >= graphEvents.length) return;
    const timer = window.setTimeout(() => {
      setShownCount((count) => Math.min(count + 1, graphEvents.length));
    }, GRAPH_STEP_MS);
    return () => window.clearTimeout(timer);
  }, [reduceMotion, runFinished, shownCount, graphEvents.length, planSignature]);

  useEffect(() => {
    if (planSignature && planSignature !== prevPlanSignatureRef.current) {
      setMinimized(false);
      sectionRef.current?.scrollIntoView({ block: "nearest" });
    }
    prevPlanSignatureRef.current = planSignature;
  }, [planSignature]);

  useEffect(() => {
    if (compactForSigning) setMinimized(true);
  }, [compactForSigning]);

  useLayoutEffect(() => {
    const root = flowRef.current;
    if (!root || minimized) return;
    const measure = () => {
      const rootRect = root.getBoundingClientRect();
      const scale = root.offsetWidth > 0 ? rootRect.width / root.offsetWidth : 1;
      const boxes = new Map<string, NodeBox>();
      for (const step of steps) {
        const el = nodeRefs.current[step.id];
        if (!el) continue;
        const rect = el.getBoundingClientRect();
        boxes.set(step.id, {
          x: (rect.left - rootRect.left) / scale,
          y: (rect.top - rootRect.top) / scale,
          w: rect.width / scale,
          h: rect.height / scale,
        });
      }
      const incoming = new Map<string, string[]>();
      const outgoing = new Map<string, string[]>();
      for (const step of steps) {
        const parents = step.parents.filter((parentId) => boxes.has(parentId) && boxes.has(step.id));
        if (parents.length === 0) continue;
        incoming.set(step.id, parents);
        for (const parentId of parents) {
          const children = outgoing.get(parentId) ?? [];
          children.push(step.id);
          outgoing.set(parentId, children);
        }
      }
      const next: EdgeEnds[] = [];
      for (const [childId, parents] of incoming) {
        const child = boxes.get(childId);
        if (!child) continue;
        parents.forEach((parentId, index) => {
          const parent = boxes.get(parentId);
          if (!parent) return;
          const siblings = outgoing.get(parentId) ?? [childId];
          const start = rimPoint(parent, "right", Math.max(0, siblings.indexOf(childId)), siblings.length);
          const end = rimPoint(child, "left", index, parents.length);
          next.push({
            key: `${parentId}->${childId}`,
            parentId,
            childId,
            x1: start.x,
            y1: start.y,
            x2: end.x,
            y2: end.y,
          });
        });
      }
      const signature = next
        .map((edge) => `${edge.key}:${edge.x1.toFixed(1)},${edge.y1.toFixed(1)},${edge.x2.toFixed(1)},${edge.y2.toFixed(1)}`)
        .join("|");
      const size = { w: root.offsetWidth, h: root.offsetHeight };
      if (signature !== edgeSigRef.current) {
        edgeSigRef.current = signature;
        setEdgeEnds(next);
      }
      setFlowSize((prev) => (prev.w === size.w && prev.h === size.h ? prev : size));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(root);
    return () => observer.disconnect();
  }, [planSignature, minimized, steps]);

  useEffect(() => {
    if (!hoveredId) return;
    const el = hoverElRef.current;
    if (!el) return;
    const update = () => setHoverBox(placeNear(el));
    update();
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);
    return () => {
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", update, true);
    };
  }, [hoveredId, pan.x, pan.y, zoomPct, graphHeight]);

  const handleCanvasPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    panDragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origX: pan.x,
      origY: pan.y,
    };
    setIsPanning(true);
  };

  const handleCanvasPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const drag = panDragRef.current;
    if (!drag) return;
    setPan({
      x: drag.origX + (e.clientX - drag.startX),
      y: drag.origY + (e.clientY - drag.startY),
    });
  };

  const handleCanvasPointerEnd = (e: PointerEvent<HTMLDivElement>) => {
    if (!panDragRef.current) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    panDragRef.current = null;
    setIsPanning(false);
  };

  const handleResizerPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    resizeDragRef.current = {
      startY: e.clientY,
      origH: graphHeight,
    };
  };

  const handleResizerPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const drag = resizeDragRef.current;
    if (!drag) return;
    const nextHeight = Math.max(110, Math.min(420, drag.origH + (e.clientY - drag.startY)));
    setGraphHeight(nextHeight);
  };

  const handleResizerPointerEnd = (e: PointerEvent<HTMLDivElement>) => {
    if (!resizeDragRef.current) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    resizeDragRef.current = null;
  };

  if (steps.length === 0) {
    return (
      <section ref={sectionRef} className="sayit-graph-card sayit-graph-card-empty" aria-labelledby="plan-heading">
        <div className="sayit-graph-header">
          <div className="title-with-id">
            <h2 id="plan-heading" className="sayit-graph-title">
              The Graph Explorer
            </h2>
            <span className="scs-graph-subtitle">No plan yet</span>
          </div>
        </div>
      </section>
    );
  }

  const { maxLayer, columns } = buildLayeredColumns(steps);
  const layers = Array.from({ length: maxLayer + 1 }, (_, i) => i);
  const stepIndexMap = new Map<string, number>();
  steps.forEach((s, idx) => stepIndexMap.set(s.id, idx));
  const hovered = hoveredId ? steps.find((step) => step.id === hoveredId) ?? null : null;
  const hoveredResult = hovered ? hoverResult(hovered) : null;

  return (
    <section
      ref={sectionRef}
      className={minimized ? "sayit-graph-card sayit-graph-card-empty" : "sayit-graph-card"}
      aria-labelledby="plan-heading"
    >
      <div className="sayit-graph-header">
        <h2 id="plan-heading" className="sayit-graph-title">
          The Graph Explorer
        </h2>
        {minimized ? (
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            aria-expanded={false}
            aria-label="Maximize Graph Explorer"
            title="Maximize Graph Explorer"
            onClick={() => setMinimized(false)}
          >
            ↓
          </button>
        ) : null}
      </div>

      {!minimized ? (
        <>
          <div className="sayit-graph-body">
            <div
              className={
                isPanning
                  ? "sayit-graph-canvas bg-grid-pattern is-panning"
                  : "sayit-graph-canvas bg-grid-pattern"
              }
              style={{ height: `${graphHeight}px` }}
              role="img"
              aria-label="Planned execution graph"
              onPointerDown={handleCanvasPointerDown}
              onPointerMove={handleCanvasPointerMove}
              onPointerUp={handleCanvasPointerEnd}
              onPointerCancel={handleCanvasPointerEnd}
            >
              <div
                ref={flowRef}
                className="scs-graph-flow sayit-graph-flow"
                style={{
                  transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoomPct / 100})`,
                  transformOrigin: "left center",
                }}
              >
                {flowSize.w > 0 ? (
                  <svg
                    className="sayit-dag-edges"
                    width={flowSize.w}
                    height={flowSize.h}
                    aria-hidden="true"
                  >
                    {edgeEnds.map((edge) => {
                      const parent = steps.find((step) => step.id === edge.parentId);
                      const child = steps.find((step) => step.id === edge.childId);
                      const path = edgePath(edge.x1, edge.y1, edge.x2, edge.y2);
                      const color = edgeStroke(
                        normalizeNodeStatus(parent?.progress?.status).category,
                        normalizeNodeStatus(child?.progress?.status).category,
                      );
                      return (
                        <g key={edge.key} stroke={color} fill={color}>
                          <path d={path.d} fill="none" strokeWidth="2" />
                          <path d={path.head} stroke="none" />
                        </g>
                      );
                    })}
                  </svg>
                ) : null}
                {layers.map((layerIdx) => {
                  const colSteps = columns.get(layerIdx) ?? [];

                  return (
                    <div key={layerIdx} className="scs-graph-stage">
                      <div className="scs-graph-layer">
                        {colSteps.map((step) => {
                          const status = normalizeNodeStatus(step.progress?.status);
                          const toolName = extractToolName(step.call);
                          const nodeLabel = friendlyToolLabel(toolName, step.type, step.id);
                          const ordinal = (stepIndexMap.get(step.id) ?? 0) + 1;
                          const badgeText =
                            status.category === "done"
                              ? "✓"
                              : status.category === "failed"
                                ? "✕"
                                : String(ordinal).padStart(2, "0");

                          return (
                            <div
                              key={step.id}
                              ref={(el) => {
                                nodeRefs.current[step.id] = el;
                              }}
                              className={`sayit-dag-node dag-${status.category}`}
                              onMouseEnter={(event) => {
                                hoverElRef.current = event.currentTarget;
                                setHoveredId(step.id);
                                setHoverBox(placeNear(event.currentTarget));
                              }}
                              onMouseLeave={(event) => {
                                if (hoverElRef.current === event.currentTarget) hoverElRef.current = null;
                                setHoveredId((current) => (current === step.id ? null : current));
                              }}
                            >
                              <span className="sayit-dag-badge" aria-hidden="true">
                                {badgeText}
                              </span>
                              <div className="sayit-dag-node-text">
                                <span className="sayit-dag-node-title">{nodeLabel}</span>
                                <span className="sayit-dag-node-sub">
                                  {step.id} · {KIND_LABELS[step.kind]}
                                </span>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="sayit-graph-side-controls" aria-label="Graph controls">
              <div className="sayit-graph-zoom-row">
                <button
                  type="button"
                  className="sayit-zoom-btn"
                  aria-label="Zoom out"
                  title="Zoom out"
                  disabled={zoomPct <= 50}
                  onClick={() => setZoomPct((prev) => Math.max(50, prev - 10))}
                >
                  -
                </button>
                <span className="scs-zoom-pct">{zoomPct}%</span>
                <button
                  type="button"
                  className="sayit-zoom-btn"
                  aria-label="Zoom in"
                  title="Zoom in"
                  disabled={zoomPct >= 150}
                  onClick={() => setZoomPct((prev) => Math.min(150, prev + 10))}
                >
                  +
                </button>
              </div>
              <div className="sayit-graph-side-actions">
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  aria-expanded={showDetails}
                  onClick={() => setShowDetails((prev) => !prev)}
                >
                  {showDetails ? "Hide details" : "Show details"}
                </button>
                {pan.x !== 0 || pan.y !== 0 || zoomPct !== 100 ? (
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    aria-label="Reset view"
                    title="Reset view"
                    onClick={() => {
                      setPan({ x: 0, y: 0 });
                      setZoomPct(100);
                    }}
                  >
                    Reset
                  </button>
                ) : null}
              </div>
              <button
                type="button"
                className="btn btn-secondary btn-sm sayit-graph-minimize-btn"
                aria-expanded={true}
                aria-label="Minimize Graph Explorer"
                title="Minimize Graph Explorer"
                onClick={() => setMinimized(true)}
              >
                ↑
              </button>
            </div>
          </div>

          <div
            className="sayit-graph-resizer"
            role="separator"
            aria-orientation="horizontal"
            aria-label="Drag to resize graph height"
            onPointerDown={handleResizerPointerDown}
            onPointerMove={handleResizerPointerMove}
            onPointerUp={handleResizerPointerEnd}
            onPointerCancel={handleResizerPointerEnd}
          >
            <span className="sayit-graph-resizer-grip" aria-hidden="true" />
          </div>

          {showDetails ? (
            <div className="scs-graph-details">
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
            </div>
          ) : null}
        </>
      ) : null}
      {hovered && hoverBox
        ? createPortal(
            <div
              id="dag-node-tip"
              role="tooltip"
              className="sayit-dag-tip"
              style={{ top: hoverBox.top, left: hoverBox.left }}
            >
              <span className="sayit-dag-tip-title">
                {friendlyToolLabel(extractToolName(hovered.call), hovered.type, hovered.id)}
              </span>
              <span className="sayit-dag-tip-meta">
                {hovered.id} · {KIND_LABELS[hovered.kind]} ·{" "}
                {normalizeNodeStatus(hovered.progress?.status).label}
              </span>
              <p className="sayit-dag-tip-call">{hovered.call}</p>
              <span className="sayit-dag-tip-meta">
                {hovered.parents.length > 0
                  ? `after ${hovered.parents.join(", ")}`
                  : "no dependencies"}
              </span>
              {hoveredResult ? <p className="sayit-dag-tip-result">{hoveredResult}</p> : null}
            </div>,
            document.body
          )
        : null}
    </section>
  );
}
