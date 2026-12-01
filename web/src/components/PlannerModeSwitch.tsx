import type { CloudSetupState } from "../types";

export interface PlannerModeSwitchProps {
  setup: CloudSetupState | null;
  disabled: boolean;
  onChange: (mode: "local" | "cloud") => boolean;
  preview: boolean;
  previewDisabled?: boolean;
  onPreviewChange: (preview: boolean) => void;
  /** Which switches to show (default both): the Planner lives in AI Model Engine, Execution in Providers. */
  sections?: Array<"planner" | "execution">;
}

/** Local | Cloud planner switch + Live | Simulation execution switch in one card. */
export function PlannerModeSwitch({
  setup,
  disabled,
  onChange,
  preview,
  previewDisabled = false,
  onPreviewChange,
  sections = ["planner", "execution"],
}: PlannerModeSwitchProps) {
  const mode = setup?.plannerMode === "cloud" ? "cloud" : "local";
  const hasCloud = (setup?.models ?? []).some((m) => m.kind === "cloud" || m.kind === "zkapi");
  const plannerOptions: { value: "local" | "cloud"; label: string }[] = [
    { value: "local", label: "Local" },
    { value: "cloud", label: "Cloud" },
  ];
  const execMode: "live" | "simulation" = preview ? "simulation" : "live";
  const execOptions: { value: "live" | "simulation"; label: string }[] = [
    { value: "live", label: "Live" },
    { value: "simulation", label: "Simulation" },
  ];
  return (
    <section
      className="card setup-card planner-mode-card"
      aria-label={sections.length === 1 ? (sections[0] === "planner" ? "Planner" : "Execution mode") : "Planner and execution mode"}
    >
      {sections.includes("planner") ? (
      <div className="planner-mode-group">
        <h3 id="planner-mode-title" className="planner-mode-title">
          Planner
        </h3>
        <div className="planner-mode-row">
          <div className="planner-mode-switch" role="radiogroup" aria-labelledby="planner-mode-title">
            {plannerOptions.map((o) => (
              <button
                key={o.value}
                type="button"
                role="radio"
                aria-checked={mode === o.value}
                className={mode === o.value ? "planner-mode-btn is-active" : "planner-mode-btn"}
                disabled={disabled || !setup}
                onClick={() => {
                  if (o.value !== mode) onChange(o.value);
                }}
              >
                {o.label}
              </button>
            ))}
          </div>
          <p className="setup-note planner-mode-note">
            {mode === "cloud"
              ? "Every request is planned by the cloud model chosen below, straight away (no question asked)."
              : "The model on this computer plans. A request goes to the cloud model only when its complexity score reaches the threshold set below."}
            {mode === "cloud" && !hasCloud
              ? " No cloud model is set up yet: add one and its key in Cloud model setup below."
              : ""}
            {!setup ? " Waiting for the app to report its settings." : ""}
          </p>
        </div>
      </div>
      ) : null}

      {sections.includes("execution") ? (
      <div className="planner-mode-group">
        <h3 id="execution-mode-title" className="planner-mode-title">
          Execution
        </h3>
        <div className="planner-mode-row">
          <div className="planner-mode-switch" role="radiogroup" aria-labelledby="execution-mode-title">
            {execOptions.map((o) => (
              <button
                key={o.value}
                type="button"
                role="radio"
                aria-checked={execMode === o.value}
                className={execMode === o.value ? "planner-mode-btn is-active" : "planner-mode-btn"}
                disabled={disabled || previewDisabled}
                onClick={() => {
                  if (o.value !== execMode) onPreviewChange(o.value === "simulation");
                }}
              >
                {o.label}
              </button>
            ))}
          </div>
          <p className="setup-note planner-mode-note">
            {execMode === "simulation"
              ? "Simulation shows what a prompt would do without running any signing actions — nothing is sent to your wallet."
              : "Live mode executes the full plan: signing actions go to your connected wallet and create a signing request asking for your approval."}
          </p>
        </div>
      </div>
      ) : null}
    </section>
  );
}
