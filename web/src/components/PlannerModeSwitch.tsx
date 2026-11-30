import type { CloudSetupState } from "../types";

export interface PlannerModeSwitchProps {
  setup: CloudSetupState | null;
  disabled: boolean;
  onChange: (mode: "local" | "cloud") => boolean;
}

/** Local | Cloud planner switch. Saves at once (settings planner_mode). */
export function PlannerModeSwitch({ setup, disabled, onChange }: PlannerModeSwitchProps) {
  const mode = setup?.plannerMode === "cloud" ? "cloud" : "local";
  const hasCloud = (setup?.models ?? []).some((m) => m.kind === "cloud" || m.kind === "zkapi");
  const options: { value: "local" | "cloud"; label: string }[] = [
    { value: "local", label: "Local" },
    { value: "cloud", label: "Cloud" },
  ];
  return (
    <section className="card setup-card planner-mode-card" aria-labelledby="planner-mode-title">
      <h3 id="planner-mode-title" className="planner-mode-title">
        Planner
      </h3>
      <div className="planner-mode-switch" role="radiogroup" aria-labelledby="planner-mode-title">
        {options.map((o) => (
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
      <p className="setup-note">
        {mode === "cloud"
          ? "Every request is planned by the cloud model chosen below, straight away (no question asked)."
          : "The model on this computer plans. A request goes to the cloud model only when its complexity score reaches the threshold in AI Model Engine."}
        {mode === "cloud" && !hasCloud
          ? " No cloud model is set up yet: add one and its key in Settings → AI Model Engine."
          : ""}
        {!setup ? " Waiting for the app to report its settings." : ""}
      </p>
    </section>
  );
}
