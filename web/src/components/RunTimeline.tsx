import { unescapeAngleBrackets } from "../state";
import type { ClarificationTurn, RunPhase } from "../types";

export interface RunTimelineProps {
  runId: string | null;
  phase: RunPhase;
  lastActivePhase: RunPhase | null;
  manifest: string[];
  plannerModel: string | null;
  complexity: number | null;
  waitingForAnswer?: boolean;
  requestText?: string;
  clarifications?: ClarificationTurn[];
  onStartOver?: () => void;
}

const STEPPER_PHASES: Array<{ key: RunPhase; label: string }> = [
  { key: "tagging", label: "Tagging" },
  { key: "planning", label: "Planning" },
  { key: "checking", label: "Checking" },
  { key: "running", label: "Running" },
  { key: "done", label: "Done" },
];

function getStepState(
  stepKey: RunPhase,
  phase: RunPhase,
  lastActivePhase: RunPhase | null
): "completed" | "active" | "error" | "upcoming" {
  const order = STEPPER_PHASES.map((s) => s.key);
  const stepIdx = order.indexOf(stepKey);

  if (phase === "idle" || phase === "submitting") {
    return "upcoming";
  }
  if (phase === "done") {
    return "completed";
  }
  if (phase === "error") {
    const failedIdx = lastActivePhase ? order.indexOf(lastActivePhase) : -1;
    if (failedIdx < 0) return stepIdx === 0 ? "error" : "upcoming";
    if (stepIdx < failedIdx) return "completed";
    if (stepIdx === failedIdx) return "error";
    return "upcoming";
  }

  const currentIdx = order.indexOf(phase);
  if (stepIdx < currentIdx) return "completed";
  if (stepIdx === currentIdx) return "active";
  return "upcoming";
}

export function RunTimeline({
  runId,
  phase,
  lastActivePhase,
  manifest,
  plannerModel,
  complexity,
  waitingForAnswer = false,
  requestText = "",
  clarifications = [],
  onStartOver,
}: RunTimelineProps) {
  const showActiveStartOver =
    Boolean(onStartOver) && phase !== "idle" && phase !== "done" && phase !== "error";

  return (
    <section id="run-panel" className="card run-card" aria-labelledby="timeline-heading">
      <div className="section-header">
        <div className="title-with-id">
          <h2 id="timeline-heading">Run timeline</h2>
          {runId ? <span id="run-id" className="run-id-tag">{runId}</span> : null}
        </div>
        <div className="wallet-actions">
          <span
            id="run-phase"
            className={
              phase === "error"
                ? "badge badge-danger"
                : phase === "done"
                  ? "badge badge-ok"
                  : phase === "idle"
                    ? "badge badge-muted"
                    : "badge badge-info"
            }
          >
            {phase}
          </span>
          {showActiveStartOver ? (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={onStartOver}
            >
              Start over
            </button>
          ) : null}
        </div>
      </div>

      <ol className="stepper" aria-label="Execution phases">
        {STEPPER_PHASES.map((step, index) => {
          const state = getStepState(step.key, phase, lastActivePhase);
          const isWaitingPlanning = step.key === "planning" && waitingForAnswer && state === "active";
          const cls = `step-item step-${state}`;
          return (
            <li key={step.key} className={cls}>
              <span className="step-num" aria-hidden="true">
                {index + 1}
              </span>
              <span className="step-label">{step.label}</span>
              <span className="step-state-text">
                {isWaitingPlanning
                  ? "Waiting for your answer"
                  : state === "completed"
                    ? "done"
                    : state === "active"
                      ? "active"
                      : state === "error"
                        ? "stopped"
                        : "pending"}
              </span>
            </li>
          );
        })}
        {phase === "error" ? (
          <li className="step-item step-error">
            <span className="step-num" aria-hidden="true">!</span>
            <span className="step-label">Error</span>
            <span className="step-state-text">halted</span>
          </li>
        ) : null}
      </ol>

      {clarifications.length > 0 ? (
        <div id="run-clarifications" className="clarifications-box">
          {requestText ? (
            <p className="clarification-request-line">{unescapeAngleBrackets(requestText)}</p>
          ) : null}
          <ul className="clarification-list">
            {clarifications.map((item, idx) => (
              <li key={`${idx}-${item.answer.slice(0, 16)}`} className="clarification-line">
                {`You were asked: ${unescapeAngleBrackets(item.question)} You answered: ${unescapeAngleBrackets(item.answer)}`}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {plannerModel !== null || complexity !== null ? (
        <div className="planner-meta">
          {plannerModel !== null ? (
            <span className="badge badge-neutral">
              Planner model: {plannerModel}
            </span>
          ) : null}
          {complexity !== null ? (
            <span className="badge badge-neutral">
              Complexity: {complexity}
            </span>
          ) : null}
        </div>
      ) : null}

      {manifest.length > 0 ? (
        <div className="manifest-box">
          <h3>Attachment manifest</h3>
          <ul className="manifest-list">
            {manifest.map((line, i) => (
              <li key={`${i}-${line.slice(0, 20)}`}>{line}</li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}
