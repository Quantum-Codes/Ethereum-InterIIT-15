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

const STEPPER_PHASES: Array<{ key: RunPhase; label: string; feedLabel: string }> = [
  { key: "tagging", label: "Tagging", feedLabel: "Tagging inputs" },
  { key: "planning", label: "Planning", feedLabel: "Planning steps" },
  { key: "checking", label: "Checking", feedLabel: "Checking safety & policy" },
  { key: "running", label: "Running", feedLabel: "Executing plan" },
  { key: "done", label: "Done", feedLabel: "Complete" },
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

function ComputerIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect
        x="3"
        y="4"
        width="18"
        height="12"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <path
        d="M8 20H16M12 16V20"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}

function ErrorCrossIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path
        d="M4 4L12 12M12 4L4 12"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
    </svg>
  );
}

function ThreeDots() {
  return (
    <span className="sayit-dots-trio">
      <span className="scs-loader-dot" />
      <span className="scs-loader-dot" />
      <span className="scs-loader-dot" />
    </span>
  );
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
  if (phase === "idle" && clarifications.length === 0) {
    return null;
  }

  // Start over action is rendered as a circular retry button inside the prompt box.
  const visibleSteps = STEPPER_PHASES.filter((step) => {
    const state = getStepState(step.key, phase, lastActivePhase);
    return state !== "upcoming";
  });

  return (
    <section id="run-panel" className="sayit-timeline-feed scs-timeline-feed" aria-label="Run progress">
      {runId ? (
        <div className="sayit-run-id-line">
          <span id="run-id" className="run-id-tag">
            {runId}
          </span>
        </div>
      ) : null}

      {phase === "submitting" ? (
        <div className="scs-feed-row">
          <div className="sayit-status-circle scs-status-active" aria-hidden="true">
            <ThreeDots />
          </div>
          <div className="sayit-feed-pill">
            <span className="sayit-feed-pill-label">Submitting request</span>
            <span className="sayit-feed-pill-meta sayit-meta-active">active</span>
          </div>
        </div>
      ) : null}

      {visibleSteps.map((step) => {
        const state = getStepState(step.key, phase, lastActivePhase);
        const isWaitingPlanning =
          step.key === "planning" && waitingForAnswer && state === "active";
        const circleClass =
          state === "completed"
            ? "sayit-status-circle scs-status-done"
            : state === "error"
              ? "sayit-status-circle scs-status-error"
              : "sayit-status-circle scs-status-active";
        const label = isWaitingPlanning ? "Waiting for your answer" : step.feedLabel;
        const statusText = isWaitingPlanning
          ? "Waiting for your answer"
          : state === "completed"
            ? "done"
            : state === "active"
              ? "active"
              : "stopped";
        const metaClass =
          state === "completed"
            ? "sayit-feed-pill-meta sayit-meta-done"
            : state === "error"
              ? "sayit-feed-pill-meta sayit-meta-error"
              : "sayit-feed-pill-meta sayit-meta-active";

        return (
          <div key={step.key} className="scs-feed-row">
            <div className={circleClass} aria-hidden="true">
              {state === "completed" ? (
                <ComputerIcon />
              ) : state === "error" ? (
                <ErrorCrossIcon />
              ) : (
                <ThreeDots />
              )}
            </div>
            <div className="sayit-feed-pill">
              <span className="sayit-feed-pill-label">{label}</span>
              {state !== "completed" ? (
                <span className={metaClass}>{statusText}</span>
              ) : null}
            </div>
          </div>
        );
      })}

      {clarifications.length > 0 ? (
        <div className="scs-feed-row">
          <div className="sayit-status-circle scs-status-done" aria-hidden="true">
            <ComputerIcon />
          </div>
          <div id="run-clarifications" className="sayit-feed-pill sayit-feed-pill-block">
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
        </div>
      ) : null}

      {plannerModel || complexity !== null ? (
        <div className="scs-feed-row">
          <div className="sayit-status-circle scs-status-done" aria-hidden="true">
            <ComputerIcon />
          </div>
          <div className="sayit-feed-pill sayit-feed-pill-block">
            <p className="clarification-request-line">
              {plannerModel === "cloud"
                ? "Planned by the cloud model"
                : plannerModel === "local"
                  ? "Planned by the model on this computer"
                  : "Planner"}
              {complexity !== null ? ` · complexity ${complexity}` : ""}
            </p>
          </div>
        </div>
      ) : null}

      {manifest.length > 0 ? (
        <div className="scs-feed-row">
          <div className="sayit-status-circle scs-status-done" aria-hidden="true">
            <ComputerIcon />
          </div>
          <div className="sayit-feed-pill sayit-feed-pill-block">
            <h3>Attachment manifest</h3>
            <ul className="manifest-list">
              {manifest.map((line, i) => (
                <li key={`${i}-${line.slice(0, 20)}`}>{line}</li>
              ))}
            </ul>
          </div>
        </div>
      ) : null}
    </section>
  );
}
