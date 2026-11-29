import { useEffect, useRef, useState } from "react";
import type { CloudSetupState } from "../types";

export interface SetupPanelProps {
  bridgeReady: boolean;
  runActive: boolean;
  setup: CloudSetupState | null;
  notice: { ok: boolean; message: string } | null;
  onSave: (payload: {
    cloudThreshold: number;
    cloudPlannerAsk: boolean;
    allowRemoteExtractor: boolean;
    askBeforeEverySigning: boolean;
    cloudModel?: string;
    model?: string;
    baseUrl?: string;
    timeoutSeconds?: number;
    apiKey?: string;
    clearApiKey?: boolean;
    ticketCode?: string;
  }) => boolean;
  onThresholdDraft?: (cloudThreshold: number) => void;
}

export function SetupPanel({
  bridgeReady,
  runActive,
  setup,
  notice,
  onSave,
  onThresholdDraft,
}: SetupPanelProps) {
  const [cloudId, setCloudId] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [ticketCode, setTicketCode] = useState("");
  const [clearKey, setClearKey] = useState(false);
  const [modelName, setModelName] = useState("");
  const [baseUrl, setBaseUrl] = useState("");
  const [timeoutSeconds, setTimeoutSeconds] = useState("60");
  const [threshold, setThreshold] = useState("10");
  const [askCloud, setAskCloud] = useState(true);
  const [allowRemote, setAllowRemote] = useState(false);
  const [askEvery, setAskEvery] = useState(false);
  const [seeded, setSeeded] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [localNotice, setLocalNotice] = useState<{ ok: boolean; message: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const okButtonRef = useRef<HTMLButtonElement | null>(null);
  const saveTicket = useRef(0);
  const pendingSaveRef = useRef(false);

  useEffect(() => {
    if (!setup || seeded) return;
    setThreshold(String(setup.cloudThreshold));
    setAskCloud(setup.cloudPlannerAsk);
    setAllowRemote(setup.allowRemoteExtractor);
    setAskEvery(setup.askBeforeEverySigning);
    const first = setup.models[0];
    if (first) {
      setCloudId(first.id);
      setModelName(first.model);
      setBaseUrl(first.baseUrl);
      setTimeoutSeconds(String(first.timeoutSeconds));
    } else {
      setCloudId("gemini-flash");
      setModelName("gemini-flash-latest");
      setBaseUrl("https://generativelanguage.googleapis.com/v1beta/openai");
      setTimeoutSeconds("120");
    }
    setSeeded(true);
  }, [setup, seeded]);

  useEffect(() => {
    const parsed = Number(threshold);
    if (!onThresholdDraft || !Number.isInteger(parsed) || parsed < 1 || parsed > 10000) return;
    onThresholdDraft(parsed);
  }, [threshold, onThresholdDraft]);

  useEffect(() => {
    if (!notice || !pendingSaveRef.current) return;
    pendingSaveRef.current = false;
    saveTicket.current += 1;
    setSaving(false);
    setLocalNotice(notice);
    setDialogOpen(true);
    if (notice.ok) {
      setApiKey("");
      setClearKey(false);
    }
  }, [notice]);

  useEffect(() => {
    if (!dialogOpen) return;
    okButtonRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setDialogOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [dialogOpen]);

  const availableModels = setup
    ? setup.models.some((m) => m.kind === "zkapi")
      ? setup.models
      : [
          ...setup.models,
          {
            id: "zkapi-gemini",
            label: "Gemini 2.5 Flash via zkAPI (Open Anonymity)",
            kind: "zkapi" as const,
            baseUrl: "https://openrouter.ai/api/v1",
            model: "google/gemini-2.5-flash",
            timeoutSeconds: 180,
            keySet: false,
          },
        ]
    : [];
  const selected = availableModels.find((model) => model.id === cloudId) ?? availableModels[0];
  const isVirtualZkapi = Boolean(selected && !setup?.models.some((m) => m.id === selected.id));
  const shown = localNotice;
  const keySet = selected?.keySet === true;

  const chooseModel = (id: string) => {
    setCloudId(id);
    const model = availableModels.find((item) => item.id === id);
    if (!model) return;
    setModelName(model.model);
    setBaseUrl(model.baseUrl);
    setTimeoutSeconds(String(model.timeoutSeconds));
    setApiKey("");
    setTicketCode("");
    setClearKey(false);
  };

  const showNotice = (ok: boolean, message: string) => {
    setSaving(false);
    setLocalNotice({ ok, message });
    setDialogOpen(true);
  };

  const save = () => {
    const parsedThreshold = Number(threshold);
    const parsedTimeout = Number(timeoutSeconds);
    if (!Number.isInteger(parsedThreshold) || parsedThreshold < 1 || parsedThreshold > 10000) {
      showNotice(false, "Complexity score must be a whole number from 1 to 10000.");
      return;
    }
    const addingCloud = !selected && apiKey.trim().length > 0;
    if ((selected || addingCloud) && (!Number.isFinite(parsedTimeout) || parsedTimeout < 5 || parsedTimeout > 900)) {
      showNotice(false, "Timeout must be a number from 5 to 900 seconds.");
      return;
    }
    if (addingCloud && (!modelName.trim() || !baseUrl.trim())) {
      showNotice(false, "Model id and base URL are required to add a cloud model.");
      return;
    }
    const sent = onSave({
      cloudThreshold: parsedThreshold,
      cloudPlannerAsk: askCloud,
      allowRemoteExtractor: allowRemote,
      askBeforeEverySigning: askEvery,
      ...(selected && (!isVirtualZkapi || ticketCode.trim())
        ? {
            cloudModel: selected.id,
            model: modelName.trim(),
            baseUrl: baseUrl.trim(),
            timeoutSeconds: parsedTimeout,
          }
        : {}),
      ...(addingCloud
        ? {
            cloudModel: "gemini-flash",
            model: modelName.trim(),
            baseUrl: baseUrl.trim(),
            timeoutSeconds: parsedTimeout,
            apiKey,
          }
        : {}),
      ...(selected?.kind === "cloud" && apiKey.trim() ? { apiKey } : {}),
      ...(selected?.kind === "cloud" && clearKey ? { clearApiKey: true } : {}),
      ...(selected?.kind === "zkapi" && ticketCode.trim() ? { ticketCode: ticketCode.trim() } : {}),
    });
    if (!sent) {
      showNotice(
        false,
        "The bridge is not connected, so nothing was saved. Start the access layer and open the URL it prints, then try again."
      );
      return;
    }
    setTicketCode("");
    pendingSaveRef.current = true;
    setSaving(true);
    const isRedeemingTicket = Boolean(selected?.kind === "zkapi" && ticketCode.trim());
    const ticket = saveTicket.current + 1;
    saveTicket.current = ticket;
    window.setTimeout(() => {
      if (saveTicket.current !== ticket) return;
      showNotice(
        false,
        "The app did not answer. Restart the access layer so this build is running, open the URL it prints, and save again."
      );
    }, isRedeemingTicket ? 30000 : 10000);
  };

  return (
    <details className="card setup-card" open>
      <summary>Temporary setup</summary>
      <p className="setup-note">
        Set the cloud model API key and the complexity score for this running app. The key is kept in
        memory and in <code>.env</code>. It is not written into the settings file. Load{" "}
        <code>.env</code> again the next time you start the app.
      </p>

      {setup && availableModels.length > 0 ? (
        <label className="setup-field" htmlFor="setup-cloud-model-select">
          <span>Cloud model</span>
          <select
            id="setup-cloud-model-select"
            name="setupCloudModel"
            value={selected?.id ?? ""}
            onChange={(event) => chooseModel(event.target.value)}
          >
            {availableModels.map((model) => (
              <option key={model.id} value={model.id}>
                {model.label}
              </option>
            ))}
          </select>
        </label>
      ) : setup ? (
        <p className="setup-note">
          No cloud model is configured. Paste an API key below to add Gemini for this running app. Leave the
          key blank to save only the complexity threshold.
        </p>
      ) : (
        <p className="setup-note">Waiting for the bridge to report the configured cloud model.</p>
      )}

      {selected?.kind === "cloud" || (setup && !selected) ? (
        <>
          <label className="setup-field" htmlFor="setup-api-key-input">
            <span>API key {keySet ? "(already set — leave blank to keep it)" : "(not set)"}</span>
            <input
              id="setup-api-key-input"
              name="setupApiKey"
              type="password"
              autoComplete="off"
              value={apiKey}
              onChange={(event) => setApiKey(event.target.value)}
            />
          </label>
          {selected?.kind === "cloud" ? (
            <label className="check" htmlFor="setup-clear-key-checkbox">
              <input
                id="setup-clear-key-checkbox"
                name="setupClearKey"
                type="checkbox"
                checked={clearKey}
                onChange={(event) => setClearKey(event.target.checked)}
              />
              <span>Clear the saved API key</span>
            </label>
          ) : null}
        </>
      ) : selected?.kind === "zkapi" ? (
        <label className="setup-field" htmlFor="setup-ticket-code-input">
          <span>
            Ticket code {keySet ? "(tickets file configured — enter a new code to add more)" : "(not set)"}
          </span>
          <input
            id="setup-ticket-code-input"
            name="setupTicketCode"
            type="password"
            autoComplete="off"
            placeholder="Paste Open Anonymity ticket code"
            value={ticketCode}
            onChange={(event) => setTicketCode(event.target.value)}
          />
        </label>
      ) : null}

      {selected || (setup && !selected) ? (
        <div className="setup-grid">
          <label className="setup-field" htmlFor="setup-model-id-input">
            <span>Model id</span>
            <input
              id="setup-model-id-input"
              name="setupModelId"
              value={modelName}
              onChange={(event) => setModelName(event.target.value)}
            />
          </label>
          <label className="setup-field" htmlFor="setup-timeout-input">
            <span>Timeout (seconds)</span>
            <input
              id="setup-timeout-input"
              name="setupTimeoutSeconds"
              type="number"
              min={5}
              max={900}
              value={timeoutSeconds}
              onChange={(event) => setTimeoutSeconds(event.target.value)}
            />
          </label>
          <label className="setup-field setup-span" htmlFor="setup-base-url-input">
            <span>Base URL</span>
            <input
              id="setup-base-url-input"
              name="setupBaseUrl"
              value={baseUrl}
              onChange={(event) => setBaseUrl(event.target.value)}
            />
          </label>
        </div>
      ) : null}

      <label className="setup-field" htmlFor="setup-threshold-input">
        <span>Complexity score threshold</span>
        <input
          id="setup-threshold-input"
          name="setupCloudThreshold"
          type="number"
          min={1}
          max={10000}
          step={1}
          value={threshold}
          onChange={(event) => setThreshold(event.target.value)}
        />
      </label>
      <p className="setup-note">
        A request is planned by the cloud model when its score is at least this number. “Send 1 ETH to
        Alice” scores above 1, so a threshold of 1 sends it to the cloud model. A score of 0, such as
        “hello” or “what is my balance”, stays on the local model at 127.0.0.1:8080 unless that program
        is not running and a cloud model is configured. The usual threshold is 10.
      </p>

      <label className="check" htmlFor="setup-ask-cloud-checkbox">
        <input
          id="setup-ask-cloud-checkbox"
          name="setupAskBeforeCloud"
          type="checkbox"
          checked={askCloud}
          onChange={(event) => setAskCloud(event.target.checked)}
        />
        <span>Ask before sending a request to the cloud model</span>
      </label>
      <label className="check" htmlFor="setup-allow-remote-checkbox">
        <input
          id="setup-allow-remote-checkbox"
          name="setupAllowRemoteReads"
          type="checkbox"
          checked={allowRemote}
          onChange={(event) => setAllowRemote(event.target.checked)}
        />
        <span>Allow the cloud model to read documents and web pages</span>
      </label>
      <label className="check" htmlFor="setup-ask-every-checkbox">
        <input
          id="setup-ask-every-checkbox"
          name="setupAskBeforeEverySigning"
          type="checkbox"
          checked={askEvery}
          onChange={(event) => setAskEvery(event.target.checked)}
        />
        <span>Ask before every signing action</span>
      </label>

      <button type="button" className="btn btn-primary" disabled={saving || runActive} onClick={save}>
        {saving ? "Saving..." : "Save setup"}
      </button>
      {!bridgeReady ? <p className="setup-note">The bridge is not connected yet.</p> : null}
      {runActive ? <p className="setup-note">Wait until the current run finishes before saving.</p> : null}

      {dialogOpen && shown ? (
        <div className="modal-backdrop" onMouseDown={() => setDialogOpen(false)}>
          <div
            className="card modal-dialog setup-saved-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="setup-saved-title"
            onMouseDown={(event) => event.stopPropagation()}
          >
            <h2 id="setup-saved-title">{shown.ok ? "Setup saved" : "Setup not saved"}</h2>
            <p className="paste-dialog-desc">{shown.message}</p>
            <div className="modal-actions">
              <button
                ref={okButtonRef}
                type="button"
                className="btn btn-primary"
                onClick={() => setDialogOpen(false)}
              >
                OK
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </details>
  );
}
