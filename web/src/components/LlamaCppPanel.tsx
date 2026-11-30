import { useEffect, useRef, useState } from "react";
import type { CloudSetupState, LocalModelSetupPayload } from "../types";

export interface LlamaCppPanelProps {
  bridgeReady: boolean;
  runActive: boolean;
  setup: CloudSetupState | null;
  notice: { ok: boolean; message: string } | null;
  onSave: (localModel: LocalModelSetupPayload) => boolean;
}

type Field = "temperature" | "topP" | "maxTokens" | "repeatPenalty";

const LIMITS: Record<Field, { min: number; max: number; integer: boolean; label: string }> = {
  temperature: { min: 0, max: 2, integer: false, label: "Temperature" },
  topP: { min: 0, max: 1, integer: false, label: "Top-P" },
  maxTokens: { min: 1, max: 131072, integer: true, label: "Max tokens" },
  repeatPenalty: { min: 0, max: 2, integer: false, label: "Repeat penalty" },
};

function asText(value: number | null): string {
  return value === null ? "" : String(value);
}

function isLoopbackUrl(raw: string): boolean {
  try {
    const url = new URL(raw);
    if (url.protocol !== "http:" && url.protocol !== "https:") return false;
    const host = url.hostname.replace(/^\[|\]$/g, "").toLowerCase();
    return host === "localhost" || host.endsWith(".localhost") || host === "::1" || /^127\./.test(host);
  } catch {
    return false;
  }
}

/** llama.cpp endpoint and sampling for the local model. Saved to the backend and the settings file. */
export function LlamaCppPanel({ bridgeReady, runActive, setup, notice, onSave }: LlamaCppPanelProps) {
  const locals = setup?.localModels ?? [];
  const [modelId, setModelId] = useState("");
  const [endpoint, setEndpoint] = useState("");
  const [values, setValues] = useState<Record<Field, string>>({
    temperature: "",
    topP: "",
    maxTokens: "",
    repeatPenalty: "",
  });
  const [seededFor, setSeededFor] = useState<string | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const pending = useRef(false);

  const selected = locals.find((m) => m.id === modelId) ?? locals[0] ?? null;

  useEffect(() => {
    if (!selected || seededFor === selected.id) return;
    setModelId(selected.id);
    setEndpoint(selected.baseUrl);
    setValues({
      temperature: asText(selected.temperature),
      topP: asText(selected.topP),
      maxTokens: asText(selected.maxTokens),
      repeatPenalty: asText(selected.repeatPenalty),
    });
    setSeededFor(selected.id);
  }, [selected, seededFor]);

  useEffect(() => {
    if (!notice || !pending.current) return;
    pending.current = false;
    setMessage({ ok: notice.ok, text: notice.message });
  }, [notice]);

  const save = () => {
    if (!selected) return;
    const trimmed = endpoint.trim();
    if (!isLoopbackUrl(trimmed)) {
      setMessage({
        ok: false,
        text: "The endpoint must be on this computer: http://127.0.0.1:<port>/v1, localhost or [::1].",
      });
      return;
    }
    const parsed: Record<Field, number | null> = { temperature: null, topP: null, maxTokens: null, repeatPenalty: null };
    for (const field of Object.keys(LIMITS) as Field[]) {
      const raw = values[field].trim();
      if (!raw) continue;
      const num = Number(raw);
      const { min, max, integer, label } = LIMITS[field];
      if (!Number.isFinite(num) || num < min || num > max || (integer && !Number.isInteger(num))) {
        setMessage({
          ok: false,
          text: `${label} must be ${integer ? "a whole number" : "a number"} from ${min} to ${max}, or blank for the default.`,
        });
        return;
      }
      parsed[field] = num;
    }
    const sent = onSave({ id: selected.id, baseUrl: trimmed, ...parsed });
    if (!sent) {
      setMessage({ ok: false, text: "The bridge is not connected, so nothing was saved." });
      return;
    }
    pending.current = true;
    setMessage({ ok: true, text: "Saving..." });
  };

  const field = (name: Field, step: string, placeholder: string) => (
    <label className="sayit-inference-field" htmlFor={`llama-${name}`}>
      <span>{LIMITS[name].label}</span>
      <input
        id={`llama-${name}`}
        name={`llama${name[0].toUpperCase()}${name.slice(1)}`}
        type="number"
        min={LIMITS[name].min}
        max={LIMITS[name].max}
        step={step}
        placeholder={placeholder}
        value={values[name]}
        onChange={(e) => setValues((prev) => ({ ...prev, [name]: e.target.value }))}
      />
    </label>
  );

  return (
    <div className="sayit-subpanel">
      <div className="sayit-subpanel-head">
        <h3>llama.cpp Server Endpoint &amp; Inference Parameters</h3>
      </div>
      {!selected ? (
        <p className="sayit-subpanel-note">
          {setup ? "No local model is configured in the settings file." : "Waiting for the bridge to report the local model."}
        </p>
      ) : (
        <>
          <p className="sayit-subpanel-note">
            Sent with every call to the local model and saved to the settings file. Leave a number blank to use the
            default (temperature 0; the server&apos;s own value for the rest).
          </p>
          {locals.length > 1 ? (
            <label className="sayit-inference-field" htmlFor="llama-model-select">
              <span>Local model</span>
              <select
                id="llama-model-select"
                name="llamaModelSelect"
                value={selected.id}
                onChange={(e) => {
                  setModelId(e.target.value);
                  setSeededFor(null);
                  setMessage(null);
                }}
              >
                {locals.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          <label className="sayit-inference-field" htmlFor="llama-local-endpoint">
            <span>Server endpoint URL</span>
            <input
              id="llama-local-endpoint"
              name="llamaLocalEndpoint"
              type="text"
              value={endpoint}
              onChange={(e) => setEndpoint(e.target.value)}
              placeholder="http://127.0.0.1:8080/v1"
            />
          </label>
          <div className="sayit-inference-grid">
            {field("temperature", "0.05", "0 (default)")}
            {field("topP", "0.05", "server default")}
            {field("maxTokens", "64", "server default")}
            <label className="sayit-inference-field" htmlFor="llama-context-size">
              <span>Context size</span>
              <input
                id="llama-context-size"
                name="llamaContextSize"
                type="text"
                readOnly
                value={selected.nCtx !== null ? String(selected.nCtx) : "unknown"}
                title="Set when llama-server starts (its -c flag); read from the server's /props."
              />
            </label>
            {field("repeatPenalty", "0.05", "server default")}
          </div>
          <p className="sayit-subpanel-note">
            Context size is fixed when llama-server starts (its <code>-c</code> flag) and is read from the
            server, so it cannot be changed here.
            {selected.nCtx === null ? " It shows unknown when the server is not running." : ""}
          </p>
          <button
            type="button"
            className="btn btn-primary"
            onClick={save}
            disabled={!bridgeReady || runActive}
            title={runActive ? "Wait for the current run to finish." : undefined}
          >
            Save llama.cpp settings
          </button>
          {message ? (
            <p className="sayit-subpanel-note" role="status">
              {message.ok ? "" : "Not saved: "}{message.text}
            </p>
          ) : null}
        </>
      )}
    </div>
  );
}
