import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import type { SettingsSectionHandle, SetupPayload } from "../bridge";
import type { CloudSetupModel, CloudSetupState, ListedModel, ModelListResult, ZkTicketInfo } from "../types";

/** Cloud providers the page can use directly. All use the OpenAI chat format; ids match examples/app_settings.json.
 * Models are not listed here: they come from each provider's own models endpoint. */
const DIRECT_PROVIDERS: { provider: string; id: string; label: string; baseUrl: string; timeout: number }[] = [
  { provider: "gemini", id: "gemini-flash", label: "Google (Gemini)", baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai", timeout: 120 },
  { provider: "openai", id: "openai", label: "OpenAI (GPT)", baseUrl: "https://api.openai.com/v1", timeout: 120 },
  { provider: "xai", id: "xai-grok", label: "Grok (xAI)", baseUrl: "https://api.x.ai/v1", timeout: 120 },
  { provider: "anthropic", id: "anthropic-claude", label: "Anthropic (Claude)", baseUrl: "https://api.anthropic.com/v1", timeout: 180 },
];
const ZKAPI_BASE_URL = "https://openrouter.ai/api/v1";

/** Provider dropdown value: "cloud:<provider>" or "zkapi:<vendor>". */
type ProviderKey = string;

function zkapiIdFor(model: string): string {
  const slug = model.trim().replace(/[^A-Za-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "");
  return `zkapi-${slug}`.slice(0, 64);
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.toLowerCase();
  } catch {
    return "";
  }
}

function vendorOf(model: string): string {
  const clean = model.trim().replace(/^~/, "");
  return clean.includes("/") ? clean.split("/")[0] : "other";
}

function vendorLabel(vendor: string): string {
  const known: Record<string, string> = {
    google: "Google",
    anthropic: "Anthropic",
    openai: "OpenAI",
    "x-ai": "xAI",
    deepseek: "DeepSeek",
    "meta-llama": "Meta Llama",
    mistralai: "Mistral",
    qwen: "Qwen",
    "z-ai": "Z.ai",
    nvidia: "NVIDIA",
    moonshotai: "Moonshot AI",
  };
  return known[vendor] ?? vendor;
}

function directFor(option: CloudSetupModel): (typeof DIRECT_PROVIDERS)[number] | undefined {
  return DIRECT_PROVIDERS.find((p) => p.id === option.id || hostOf(p.baseUrl) === hostOf(option.baseUrl));
}

function providerKeyFor(option: CloudSetupModel): ProviderKey | null {
  if (option.kind === "zkapi") return `zkapi:${vendorOf(option.model)}`;
  if (option.kind === "cloud") {
    const direct = directFor(option);
    return direct ? `cloud:${direct.provider}` : null;
  }
  return null;
}

function modelText(m: ListedModel): string {
  // "Google: Gemini 3.8 Flash" -> "Gemini 3.8 Flash": the provider is already chosen above.
  const label = m.label ? m.label.replace(/^[^:]{1,40}:\s+/, "") : null;
  const name = label && label !== m.id ? `${label} (${m.id})` : m.id;
  const tags = [
    m.category && m.category !== "chat" ? m.category : "",
    m.status && m.status !== "stable" ? m.status : "",
    m.tickets ? `${m.tickets} ticket${m.tickets === 1 ? "" : "s"}` : "",
  ].filter(Boolean);
  return tags.length ? `${name} · ${tags.join(" · ")}` : name;
}

export interface SetupPanelProps {
  bridgeReady: boolean;
  runActive: boolean;
  setup: CloudSetupState | null;
  selectedCloudModel?: string | null;
  /** Ask the app for the models a provider offers now (target: zkapi or a provider name). */
  onListModels: (target: string, apiKey?: string) => Promise<ModelListResult>;
}

/** Cloud model, keys and complexity threshold. A draft until the Save at the bottom of Settings. */
export const SetupPanel = forwardRef<SettingsSectionHandle, SetupPanelProps>(function SetupPanel(
  { bridgeReady, runActive, setup, selectedCloudModel, onListModels },
  ref
) {
  const [providerKey, setProviderKey] = useState<ProviderKey>("");
  const [apiKey, setApiKey] = useState("");
  const [ticketCode, setTicketCode] = useState("");
  const [clearKey, setClearKey] = useState(false);
  const [clearTickets, setClearTickets] = useState(false);
  const [modelName, setModelName] = useState("");
  const [baseUrl, setBaseUrl] = useState("");
  const [timeoutSeconds, setTimeoutSeconds] = useState("60");
  const [threshold, setThreshold] = useState("5");
  const [askCloud, setAskCloud] = useState(true);
  // allow_remote_extractor is not shown here (who reads documents is the "Read documents and web pages
  // with" switch at the top of this tab); the saved value is sent back unchanged.
  const [allowRemote, setAllowRemote] = useState(false);
  const [effort, setEffort] = useState("");
  const [seeded, setSeeded] = useState(false);
  const prevSelectedModelRef = useRef<string | null | undefined>(selectedCloudModel);
  // The saved model the panel opened on: choosing another one is an unsaved change.
  const baselineModelIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (!setup || seeded) return;
    setThreshold(String(setup.cloudThreshold));
    setAskCloud(setup.cloudPlannerAsk);
    setAllowRemote(setup.allowRemoteExtractor);
    const first =
      (selectedCloudModel
        ? setup.models.find((m) => m.id === selectedCloudModel && providerKeyFor(m) !== null)
        : undefined) ??
      setup.models.find((m) => m.keySet === true && providerKeyFor(m) !== null) ??
      setup.models.find((m) => providerKeyFor(m) !== null);
    baselineModelIdRef.current = first?.id ?? null;
    if (first) {
      setProviderKey(providerKeyFor(first) as string);
      setModelName(first.model);
      setEffort(first.reasoningEffort ?? "");
      setBaseUrl(first.baseUrl);
      setTimeoutSeconds(String(first.timeoutSeconds));
    } else {
      setProviderKey(`cloud:${DIRECT_PROVIDERS[0].provider}`);
      setModelName("");
      setBaseUrl(DIRECT_PROVIDERS[0].baseUrl);
      setTimeoutSeconds(String(DIRECT_PROVIDERS[0].timeout));
    }
    prevSelectedModelRef.current = selectedCloudModel;
    setSeeded(true);
  }, [setup, seeded, selectedCloudModel]);

  useEffect(() => {
    if (!setup || !seeded) {
      prevSelectedModelRef.current = selectedCloudModel;
      return;
    }
    if (prevSelectedModelRef.current === selectedCloudModel) return;
    prevSelectedModelRef.current = selectedCloudModel;
    if (!selectedCloudModel) return;
    const match = setup.models.find(
      (m) => m.id === selectedCloudModel && providerKeyFor(m) !== null
    );
    if (!match) return;
    baselineModelIdRef.current = match.id;
    setProviderKey(providerKeyFor(match) as string);
    setModelName(match.model);
    setEffort(match.reasoningEffort ?? "");
    setBaseUrl(match.baseUrl);
    setTimeoutSeconds(String(match.timeoutSeconds));
  }, [setup, seeded, selectedCloudModel]);

  const [zkList, setZkList] = useState<ListedModel[] | null>(null);
  const [zkError, setZkError] = useState<string | null>(null);
  const [providerLists, setProviderLists] = useState<Record<string, ListedModel[]>>({});
  const [listNote, setListNote] = useState<string | null>(null);
  const [listLoading, setListLoading] = useState(false);

  const isZkapi = providerKey.startsWith("zkapi:");
  const direct = isZkapi ? undefined : DIRECT_PROVIDERS.find((p) => `cloud:${p.provider}` === providerKey);
  const zkVendor = isZkapi ? providerKey.slice("zkapi:".length) : "";

  // The option this provider already has in the running app, if any.
  const existing: CloudSetupModel | undefined = setup
    ? isZkapi
      ? setup.models.find((m) => m.kind === "zkapi" && m.model === modelName.trim()) ??
        setup.models.find((m) => m.kind === "zkapi")
      : direct
        ? setup.models.find((m) => m.kind === "cloud" && directFor(m)?.provider === direct.provider)
        : undefined
    : undefined;
  const keySet = existing?.keySet === true;
  const activeTickets = typeof existing?.activeTickets === "number" ? existing.activeTickets : null;

  const zkVendors = useMemo(() => {
    const counts = new Map<string, number>();
    for (const m of zkList ?? []) {
      const v = m.vendor ?? vendorOf(m.id);
      counts.set(v, (counts.get(v) ?? 0) + 1);
    }
    if (zkVendor && !counts.has(zkVendor)) counts.set(zkVendor, 0);
    return [...counts.entries()].sort((a, b) => vendorLabel(a[0]).localeCompare(vendorLabel(b[0])));
  }, [zkList, zkVendor]);

  const modelChoices: ListedModel[] = useMemo(() => {
    const list = isZkapi
      ? (zkList ?? []).filter((m) => (m.vendor ?? vendorOf(m.id)) === zkVendor)
      : direct
        ? providerLists[direct.provider] ?? []
        : [];
    const current = modelName.trim();
    // Keep the saved model selectable even when the list is not loaded (or no longer offers it).
    return current && !list.some((m) => m.id === current)
      ? [{ id: current, label: null, created: null }, ...list]
      : list;
  }, [isZkapi, zkList, zkVendor, direct, providerLists, modelName]);

  // reasoning_effort values the chosen Normal API model accepts.
  const allowedEfforts: string[] = direct
    ? modelChoices.find((m) => m.id === modelName.trim())?.efforts ??
      (existing && existing.model === modelName.trim() ? existing.efforts : undefined) ??
      []
    : [];
  const allowedKey = allowedEfforts.join(",");
  useEffect(() => {
    if (effort && !allowedKey.split(",").includes(effort)) setEffort("");
  }, [allowedKey, effort]);

  // A list that arrives after the provider was chosen: start on its newest model.
  useEffect(() => {
    if (!modelName.trim() && modelChoices.length > 0) setModelName(modelChoices[0].id);
  }, [modelChoices, modelName]);

  // zk-API: Open Anonymity's list is public, so load it once when the bridge is up.
  useEffect(() => {
    if (!bridgeReady || zkList !== null) return;
    let live = true;
    void onListModels("zkapi").then((res) => {
      if (!live) return;
      if (res.ok) {
        setZkList(res.models);
        setZkError(null);
      } else {
        setZkError(res.message || "Could not load the zkAPI model list.");
      }
    });
    return () => {
      live = false;
    };
  }, [bridgeReady, zkList, onListModels]);

  const loadProviderModels = (provider: string, key?: string) => {
    setListLoading(true);
    setListNote(null);
    void onListModels(provider, key).then((res) => {
      setListLoading(false);
      if (res.ok) {
        setProviderLists((prev) => ({ ...prev, [provider]: res.models }));
        setListNote(
          res.models[0]?.source === "docs"
            ? `${res.models.length} models from the provider's documentation. Paste your key and press Load models for the list your key can use.`
            : `${res.models.length} models from the provider (live list for your key).`
        );
        setModelName((cur) => (cur.trim() ? cur : res.models[0]?.id ?? ""));
      } else {
        setListNote(res.message || "Could not load the model list.");
      }
    });
  };

  // A provider lists its models as soon as it is chosen: the live list with a saved key, otherwise
  // the list from its documentation.
  useEffect(() => {
    if (!bridgeReady || !direct || providerLists[direct.provider]) return;
    loadProviderModels(direct.provider);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bridgeReady, direct?.provider]);

  const chooseApiType = (type: "normal" | "zkapi") => {
    if ((type === "zkapi") === isZkapi) return;
    if (type === "zkapi") {
      const saved = setup?.models.find((m) => m.kind === "zkapi");
      const vendors = zkVendors.map(([v]) => v);
      const vendor = saved ? vendorOf(saved.model) : vendors.includes("google") ? "google" : vendors[0] ?? "google";
      chooseProvider(`zkapi:${vendor}`);
      return;
    }
    const saved = setup?.models.find((m) => m.kind === "cloud" && directFor(m));
    chooseProvider(`cloud:${saved ? directFor(saved)!.provider : DIRECT_PROVIDERS[0].provider}`);
  };

  const chooseProvider = (key: ProviderKey) => {
    setProviderKey(key);
    setApiKey("");
    setTicketCode("");
    setClearKey(false);
    setClearTickets(false);
    setListNote(null);
    if (key.startsWith("zkapi:")) {
      const vendor = key.slice("zkapi:".length);
      const saved = setup?.models.find((m) => m.kind === "zkapi" && vendorOf(m.model) === vendor);
      const first = (zkList ?? []).find((m) => (m.vendor ?? vendorOf(m.id)) === vendor);
      setModelName(saved?.model ?? first?.id ?? "");
      setEffort("");
      setBaseUrl(ZKAPI_BASE_URL);
      setTimeoutSeconds(String(saved?.timeoutSeconds ?? 180));
      return;
    }
    const p = DIRECT_PROVIDERS.find((d) => `cloud:${d.provider}` === key);
    if (!p) return;
    const saved = setup?.models.find((m) => m.kind === "cloud" && directFor(m)?.provider === p.provider);
    setModelName(saved?.model ?? providerLists[p.provider]?.[0]?.id ?? "");
    setEffort(saved?.reasoningEffort ?? "");
    setBaseUrl(saved?.baseUrl ?? p.baseUrl);
    setTimeoutSeconds(String(saved?.timeoutSeconds ?? p.timeout));
  };

  /** The panel's unsaved edits as one setup payload (validated), with a label for each change. */
  const buildDraft = (): { setup?: Partial<SetupPayload>; changes: string[]; error?: string } => {
    if (!setup || !seeded) return { changes: [] };
    const changes: string[] = [];
    const parsedThreshold = Number(threshold);
    const parsedTimeout = Number(timeoutSeconds);
    const model = modelName.trim();

    if (threshold.trim() !== String(setup.cloudThreshold)) changes.push(`Complexity score threshold: ${setup.cloudThreshold} -> ${threshold.trim()}`);
    if (askCloud !== setup.cloudPlannerAsk) changes.push(`Ask before using the cloud model: ${askCloud ? "on" : "off"}`);

    const addingDirect = Boolean(direct && !existing && apiKey.trim());
    const addingZkapi = Boolean(isZkapi && !existing && ticketCode.trim());
    const modelEdited = Boolean(
      existing &&
        (model !== existing.model ||
          (!isZkapi && baseUrl.trim() !== existing.baseUrl) ||
          parsedTimeout !== existing.timeoutSeconds ||
          (direct && effort !== (existing.reasoningEffort ?? "")))
    );
    const switchedModel = Boolean(existing && existing.id !== baselineModelIdRef.current);
    const newKey = Boolean(direct && existing && apiKey.trim());
    const newTickets = Boolean(isZkapi && existing && ticketCode.trim());
    const dropKey = Boolean(direct && existing && clearKey);
    const dropTickets = Boolean(isZkapi && existing && clearTickets);
    const providerName = isZkapi ? "zkAPI" : direct?.label ?? "Cloud";
    if (addingDirect || addingZkapi) changes.push(`Cloud model: add ${providerName} ${model}`.trim());
    else if (switchedModel) changes.push(`Cloud model: ${providerName} ${model}`.trim());
    if (modelEdited) changes.push(`${providerName} model settings: ${model}`);
    if (newKey) changes.push(`${providerName} API key: new key`);
    if (dropKey) changes.push(`${providerName} API key: delete`);
    if (newTickets) changes.push("zkAPI: redeem a ticket code");
    if (dropTickets) changes.push("zkAPI: delete the bound tickets");
    if (changes.length === 0) return { changes };

    if (!Number.isInteger(parsedThreshold) || parsedThreshold < 1 || parsedThreshold > 10000) {
      return { changes, error: "Complexity score must be a whole number from 1 to 10000." };
    }
    const touchesModel = addingDirect || addingZkapi || modelEdited || switchedModel || newKey || newTickets;
    if (touchesModel && (!Number.isFinite(parsedTimeout) || parsedTimeout < 5 || parsedTimeout > 900)) {
      return { changes, error: "Cloud model timeout must be a number from 5 to 900 seconds." };
    }
    if (touchesModel && !model) {
      return { changes, error: isZkapi ? "Choose a zkAPI model." : "Choose a cloud model from the list." };
    }

    const payload: Partial<SetupPayload> = {
      cloudThreshold: parsedThreshold,
      cloudPlannerAsk: askCloud,
      allowRemoteExtractor: allowRemote,
    };
    if (existing && (touchesModel || dropKey || dropTickets)) {
      Object.assign(payload, {
        cloudModel: existing.id,
        ...(touchesModel
          ? {
              model,
              baseUrl: (isZkapi ? existing.baseUrl : baseUrl.trim()) || existing.baseUrl,
              timeoutSeconds: parsedTimeout,
            }
          : {}),
      });
    }
    if (addingDirect && direct) {
      Object.assign(payload, {
        cloudModel: direct.id,
        provider: direct.provider,
        model,
        baseUrl: direct.baseUrl,
        timeoutSeconds: parsedTimeout,
      });
    }
    if (addingZkapi) {
      Object.assign(payload, { cloudModel: zkapiIdFor(model), model, baseUrl: ZKAPI_BASE_URL, timeoutSeconds: parsedTimeout });
    }
    if (direct && (modelEdited || addingDirect || newKey) ) payload.reasoningEffort = effort;
    if (direct && apiKey.trim()) payload.apiKey = apiKey;
    if (dropKey) payload.clearApiKey = true;
    if (isZkapi && ticketCode.trim()) payload.ticketCode = ticketCode.trim();
    if (dropTickets) payload.clearTicketCode = true;
    return { setup: payload, changes };
  };

  useImperativeHandle(ref, () => ({
    collect: buildDraft,
    reset: () => {
      setApiKey("");
      setTicketCode("");
      setClearKey(false);
      setClearTickets(false);
      setSeeded(false);
    },
  }));

  return (
    <details className="card setup-card">
      <summary>Cloud model setup</summary>
      <p className="setup-note">
        Add or change a cloud model and its key. Keys and tickets are kept on this computer only.
      </p>

      {setup ? (
        <div className="settings-switch-block">
          <h4 id="setup-api-type-title" className="settings-subhead">API type</h4>
          <div className="planner-mode-row">
            <div id="setup-api-type-select" className="planner-mode-switch" role="radiogroup" aria-labelledby="setup-api-type-title">
              {(["normal", "zkapi"] as const).map((type) => {
                const active = (type === "zkapi") === isZkapi;
                return (
                  <button
                    key={type}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    className={active ? "planner-mode-btn is-active" : "planner-mode-btn"}
                    onClick={() => chooseApiType(type)}
                  >
                    {type === "zkapi" ? "zkAPI" : "Normal API"}
                  </button>
                );
              })}
            </div>
            <p className="setup-note planner-mode-note">
              {isZkapi
                ? "OpenRouter through Open Anonymity tickets: requests cannot be linked to you."
                : "The provider's own endpoint with your API key."}
            </p>
          </div>
        </div>
      ) : null}

      {setup ? (
        <div className="setup-grid">
          <label className="setup-field" htmlFor="setup-provider-select">
            <span>{isZkapi ? "Provider on OpenRouter" : "Provider"}</span>
            <select
              id="setup-provider-select"
              name="setupProvider"
              value={providerKey}
              onChange={(event) => chooseProvider(event.target.value)}
            >
              {isZkapi ? (
                zkVendors.length === 0 ? (
                  <option value={providerKey} disabled>
                    {zkError ? "zkAPI list unavailable" : "Loading providers..."}
                  </option>
                ) : (
                  zkVendors.map(([vendor, count]) => (
                    <option key={vendor} value={`zkapi:${vendor}`}>
                      {vendorLabel(vendor)}
                      {count ? ` (${count} models)` : ""}
                    </option>
                  ))
                )
              ) : (
                DIRECT_PROVIDERS.map((p) => {
                  const saved = setup.models.find((m) => m.kind === "cloud" && directFor(m)?.provider === p.provider);
                  return (
                    <option key={p.provider} value={`cloud:${p.provider}`}>
                      {p.label}
                      {saved ? (saved.keySet ? "" : " (key not set)") : " (add with API key)"}

                    </option>
                  );
                })
              )}
            </select>
          </label>
          <label className="setup-field" htmlFor="setup-model-select">
            <span>
              Model{modelChoices.length ? ` (${modelChoices.length})` : ""}
            </span>
            <select
              id="setup-model-select"
              name="setupModel"
              value={modelName.trim()}
              title={(() => {
                const cur = modelChoices.find((m) => m.id === modelName.trim());
                return cur ? modelText(cur) : modelName.trim();
              })()}
              disabled={modelChoices.length === 0}
              onChange={(event) => setModelName(event.target.value)}
            >
              {modelChoices.length === 0 ? (
                <option value="">
                  {isZkapi
                    ? zkError ?? "Loading models..."
                    : listLoading
                      ? "Loading models..."
                      : "Press Load models"}
                </option>
              ) : (
                modelChoices.map((m) => (
                  <option key={m.id} value={m.id}>
                    {modelText(m)}
                  </option>
                ))
              )}
            </select>
          </label>
        </div>
      ) : (
        <p className="setup-note">Waiting for the bridge to report the configured cloud model.</p>
      )}

      {existing?.tor === false ? (
        <p className="settings-soft-note" role="note">
          This provider blocks Tor: while Network is set to Tor, each request asks before using your own IP.
        </p>
      ) : null}

      {setup && direct ? (
        allowedEfforts.length > 0 ? (
          <label className="setup-field" htmlFor="setup-effort-select">
            <span>Reasoning effort</span>
            <select
              id="setup-effort-select"
              name="setupReasoningEffort"
              value={effort}
              onChange={(event) => setEffort(event.target.value)}
            >
              <option value="">Provider default</option>
              {allowedEfforts.map((level) => (
                <option key={level} value={level}>
                  {level}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <p className="setup-note">
            {direct.provider === "anthropic"
              ? "Reasoning effort: Anthropic's OpenAI-compatible endpoint ignores it. Claude 5 models think by default."
              : modelName.trim()
                ? `Reasoning effort: ${modelName.trim()} does not take one.`
                : "Reasoning effort: choose a model first."}
          </p>
        )
      ) : null}

      {setup && direct ? (
        <>
          <div className="setup-field">
            <span>
              {direct.label} API key {keySet ? "(saved)" : "(not set)"}
            </span>
            {keySet ? (
              <div className="sayit-masked-key-box" aria-label={`${direct.label} API key is set`}>
                <span className="sayit-masked-key-dots" aria-hidden="true">
                  ••••••••••••••••••••••••
                </span>
                <button
                  type="button"
                  className={clearKey ? "btn btn-ghost btn-sm" : "btn btn-danger btn-sm"}
                  disabled={!bridgeReady || runActive}
                  onClick={() => setClearKey((v) => !v)}
                >
                  {clearKey ? "Undo delete" : "Delete"}
                </button>
              </div>
            ) : (
              <input
                id="setup-api-key-input"
                name="setupApiKey"
                type="password"
                autoComplete="off"
                placeholder={`Paste ${direct.label} API key`}
                value={apiKey}
                onChange={(event) => setApiKey(event.target.value)}
              />
            )}
          </div>
          <div className="setup-inline-actions">
            <button
              type="button"
              className="btn"
              disabled={!bridgeReady || listLoading}
              onClick={() => loadProviderModels(direct.provider, apiKey.trim() || undefined)}
              title={!keySet && !apiKey.trim() ? "Without a key this shows the list from the provider's docs." : undefined}
            >
              {listLoading ? "Loading..." : providerLists[direct.provider] ? "Reload models" : "Load models"}
            </button>
            {listNote ? <span className="setup-note">{listNote}</span> : null}
          </div>
        </>
      ) : setup && isZkapi ? (
        <div className="setup-field">
          <span>
            Ticket code{" "}
            {keySet
              ? activeTickets !== null
                ? `(${activeTickets} active ticket${activeTickets === 1 ? "" : "s"} bound)`
                : "(bound)"
              : activeTickets === 0
                ? "(0 active tickets left — all exhausted)"
                : "(not set)"}
          </span>
          {keySet ? (
            <div className="sayit-masked-key-box" aria-label="zkAPI tickets are bound">
              <span className="sayit-masked-key-dots" aria-hidden="true">
                ••••••••••••••••••••••••
              </span>
              <button
                type="button"
                className="btn btn-danger btn-sm"
                disabled={!bridgeReady || runActive}
                onClick={() => setClearTickets((v) => !v)}
              >
                {clearTickets ? "Undo delete" : "Delete"}
              </button>
            </div>
          ) : (
            <>
              {activeTickets === 0 ? (
                <div className="setup-inline-actions">
                  <span className="badge badge-warn">All tickets exhausted</span>
                  <span className="setup-note">
                    Paste a new Open Anonymity ticket code below, or switch to a cloud API key or local model.
                  </span>
                </div>
              ) : null}
              <input
                id="setup-ticket-code-input"
                name="setupTicketCode"
                type="password"
                autoComplete="off"
                placeholder="Paste Open Anonymity ticket code or link"
                value={ticketCode}
                onChange={(event) => setTicketCode(event.target.value)}
              />
            </>
          )}
          {existing?.tickets ? <ZkTicketSummary info={existing.tickets} /> : null}
        </div>
      ) : null}

      {setup ? (
        <div className="setup-grid">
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
          <label className="setup-field" htmlFor="setup-base-url-input">
            <span>Base URL</span>
            <input
              id="setup-base-url-input"
              name="setupBaseUrl"
              value={isZkapi ? ZKAPI_BASE_URL : baseUrl}
              readOnly={isZkapi || !existing}
              onChange={(event) => setBaseUrl(event.target.value)}
            />
          </label>
        </div>
      ) : null}

      <h4 className="settings-subhead settings-subhead-divided">When to use the cloud model</h4>
      <label className="setup-field" htmlFor="setup-threshold-input">
        <span>Complexity score threshold</span>
        <input
          id="setup-threshold-input"
          name="setupCloudThreshold"
          type="number"
          min={1}
          max={10000}
          step={1}
          placeholder="5"
          value={threshold}
          onChange={(event) => setThreshold(event.target.value)}
        />
      </label>
      <p className="setup-note">
        With the Planner on Local, a request whose score reaches this number goes to the cloud model
        (&ldquo;Send 1 ETH to Alice&rdquo; scores 3; &ldquo;hello&rdquo; scores 0). Usual value: 5. Not used when the Planner is Cloud.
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

      {clearKey || clearTickets ? (
        <p className="setup-note">
          {clearKey ? "The API key" : "The bound tickets"} will be deleted when you press Save.
        </p>
      ) : null}
      {!bridgeReady ? <p className="setup-note">The bridge is not connected yet.</p> : null}
      {runActive ? <p className="setup-note">Wait until the current run finishes before saving.</p> : null}
    </details>
  );
});

/** zk-API tickets at a glance: what is left, the live 20-minute key, and what the last 20 minutes spent. */
function ZkTicketSummary({ info }: { info: ZkTicketInfo }) {
  const [now, setNow] = useState(() => Date.now() / 1000);
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now() / 1000), 15000);
    return () => window.clearInterval(t);
  }, []);
  const windowMin = Math.round(info.windowSeconds / 60);
  const secondsLeft = info.keyExpiresAt !== undefined ? info.keyExpiresAt - now : 0;
  const keyLive = secondsLeft > 0;
  const minutesLeft = Math.max(1, Math.ceil(secondsLeft / 60));
  const leases = info.keyCost && info.keyCost > 0 ? Math.floor(info.active / info.keyCost) : null;
  const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
  return (
    <div className="zk-tickets" aria-label="zk-API tickets">
      <div className="zk-tickets-stat">
        <span className="zk-tickets-label">Active tickets</span>
        <strong className="zk-tickets-value">{info.active}</strong>
        <span className="zk-tickets-sub">
          {leases !== null ? `about ${plural(leases, "key")} of ${windowMin} min` : "unspent"}
        </span>
      </div>
      <div className="zk-tickets-stat">
        <span className="zk-tickets-label">Current key</span>
        <strong className={keyLive ? "zk-tickets-value zk-tickets-live" : "zk-tickets-value"}>
          {keyLive ? `${minutesLeft} min left` : "None"}
        </strong>
        <span className="zk-tickets-sub">
          {keyLive
            ? `of ${windowMin} min${info.keyCost ? `, cost ${plural(info.keyCost, "ticket")}` : ""}`
            : "bought on the next cloud request"}
        </span>
      </div>
      <div className="zk-tickets-stat">
        <span className="zk-tickets-label">Spent in last {windowMin} min</span>
        <strong className="zk-tickets-value">{info.spentRecent}</strong>
        <span className="zk-tickets-sub">{plural(info.spentTotal, "ticket")} spent in total</span>
      </div>
    </div>
  );
}

export interface SigningPanelProps {
  bridgeReady: boolean;
  runActive: boolean;
  setup: CloudSetupState | null;
  onOpenTokenCaps?: () => void;
}

/** Signing confirmation and permit expiry settings. A draft until the Save at the bottom of Settings. */
export const SigningPanel = forwardRef<SettingsSectionHandle, SigningPanelProps>(function SigningPanel(
  { bridgeReady, runActive, setup, onOpenTokenCaps },
  ref
) {
  const [askEvery, setAskEvery] = useState(false);
  const [expiryMinutes, setExpiryMinutes] = useState("30");
  const [seeded, setSeeded] = useState(false);

  useEffect(() => {
    if (!setup || seeded) return;
    setAskEvery(setup.askBeforeEverySigning);
    if (typeof setup.permitExpirySeconds === "number") {
      setExpiryMinutes(String(Math.round((setup.permitExpirySeconds / 60) * 100) / 100));
    }
    setSeeded(true);
  }, [setup, seeded]);

  const buildDraft = (): { setup?: Partial<SetupPayload>; changes: string[]; error?: string } => {
    if (!setup || !seeded) return { changes: [] };
    const changes: string[] = [];
    const maxExpiry = setup.maxPermitDeadlineSeconds ?? 86400;
    const parsedExpiryMinutes = Number(expiryMinutes);
    const expirySeconds = Math.round(parsedExpiryMinutes * 60);

    const askChanged = askEvery !== setup.askBeforeEverySigning;
    if (askChanged) {
      changes.push(`Ask before every signing action: ${askEvery ? "on" : "off"}`);
    }
    const expiryChanged =
      typeof setup.permitExpirySeconds === "number" && expirySeconds !== setup.permitExpirySeconds;
    if (expiryChanged) {
      changes.push(`Permit expiry: ${expiryMinutes.trim()} min`);
    }
    if (changes.length === 0) return { changes };

    if (!Number.isFinite(parsedExpiryMinutes) || expirySeconds < 60 || expirySeconds > maxExpiry) {
      return {
        changes,
        error: `Permit expiry must be from 1 to ${Math.floor(maxExpiry / 60)} minutes (the policy file's max_permit_deadline_seconds).`,
      };
    }

    const payload: Partial<SetupPayload> = {
      ...(askChanged ? { askBeforeEverySigning: askEvery } : {}),
      ...(expiryChanged ? { permitExpirySeconds: expirySeconds } : {}),
    };
    return { setup: payload, changes };
  };

  useImperativeHandle(ref, () => ({
    collect: buildDraft,
    reset: () => {
      setSeeded(false);
    },
  }));

  return (
    <section className="card setup-card" aria-label="Signing and Approvals">
      <h4 className="settings-subhead">Signing</h4>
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
      <p className="setup-note">
        On: every transaction waits for your Approve click on our card before MetaMask. Off: small
        transactions under your auto-approve limit are approved automatically (the card still shows them,
        and MetaMask still asks you to sign).
      </p>
      <p className="setup-note">
        Per-token auto-approve limits are set in{" "}
        {onOpenTokenCaps ? (
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={onOpenTokenCaps}
          >
            Per-Token Caps
          </button>
        ) : (
          "Per-Token Caps"
        )}
        .
      </p>

      <h4 className="settings-subhead settings-subhead-divided">Permits</h4>
      <label className="setup-field" htmlFor="setup-permit-expiry-input">
        <span>Permit expiry (minutes)</span>
        <input
          id="setup-permit-expiry-input"
          name="setupPermitExpiryMinutes"
          type="number"
          min={1}
          max={Math.floor((setup?.maxPermitDeadlineSeconds ?? 86400) / 60)}
          step={1}
          value={expiryMinutes}
          onChange={(event) => setExpiryMinutes(event.target.value)}
        />
      </label>
      <p className="setup-note">
        How long a signed permit, a signed Permit2 permit, or a Permit2 allowance given with
        &quot;Give X a Permit2 allowance&quot; stays usable. Shorter is safer: a permission that ends on its own
        limits the damage if the wrong spender was approved. The usual value is 30 minutes; the maximum is the
        policy file&apos;s <code>max_permit_deadline_seconds</code>. Saved to the policy file.
      </p>

      {!bridgeReady ? <p className="setup-note">The bridge is not connected yet.</p> : null}
      {runActive ? <p className="setup-note">Wait until the current run finishes before saving.</p> : null}
    </section>
  );
});
