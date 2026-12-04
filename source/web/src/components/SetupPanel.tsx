import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import type { SettingsSectionHandle, SetupPayload } from "../bridge";
import type { CloudSetupModel, CloudSetupState, ListedModel, ModelListResult, ModelOption, ZkTicketInfo } from "../types";
import {
  DURATIONS,
  DurationButtons,
  LONG_EXPIRY_SECONDS,
  LongExpiryWarning,
  describeDuration,
  toDateInput,
  toTimeInput,
} from "./Permit2ExpiryPicker";
import { WarnCard } from "./WarnCard";

/** Cloud providers the page can use directly. All use the OpenAI chat format; ids match examples/app_settings.json.
 * Models are not listed here: they come from each provider's own models endpoint. */
const DIRECT_PROVIDERS: { provider: string; id: string; label: string; baseUrl: string; timeout: number; tor?: boolean }[] = [
  { provider: "gemini", id: "gemini-flash", label: "Google (Gemini)", baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai", timeout: 300, tor: false },
  { provider: "openai", id: "openai", label: "OpenAI (GPT)", baseUrl: "https://api.openai.com/v1", timeout: 300 },
  { provider: "xai", id: "xai-grok", label: "Grok (xAI)", baseUrl: "https://api.x.ai/v1", timeout: 300 },
  { provider: "anthropic", id: "anthropic-claude", label: "Anthropic (Claude)", baseUrl: "https://api.anthropic.com/v1", timeout: 300 },
];
const ZKAPI_BASE_URL = "https://openrouter.ai/api/v1";

/** zkAPI list: automatic retries after a failure, and the wait between them. */
const ZK_AUTO_RETRIES = 3;
const ZK_RETRY_MS = 4000;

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
  modelOptions?: ModelOption[];
  selectedCloudModel?: string | null;
  torOn?: boolean;
  setupNotice: { ok: boolean; message: string; code?: string } | null;
  /** Ask the app for the models a provider offers now (target: zkapi or a provider name). */
  onListModels: (target: string, apiKey?: string) => Promise<ModelListResult>;
  onModelSecretAction: (
    action: "save" | "delete",
    payload: Partial<SetupPayload>,
    label: string
  ) => boolean;
}

/** Cloud model, keys and complexity threshold. Other fields are drafts until Save; key Save/Delete apply immediately. */
export const SetupPanel = forwardRef<SettingsSectionHandle, SetupPanelProps>(function SetupPanel(
  { bridgeReady, runActive, setup, modelOptions = [], selectedCloudModel, torOn = false, setupNotice, onListModels, onModelSecretAction },
  ref
) {
  const [providerKey, setProviderKey] = useState<ProviderKey>("");
  const [apiKey, setApiKey] = useState("");
  const [ticketCode, setTicketCode] = useState("");
  const [secretBusy, setSecretBusy] = useState<{ action: "save" | "delete"; kind: "apiKey" | "ticketCode" } | null>(null);
  const [secretError, setSecretError] = useState<string | null>(null);
  const pendingSecretRef = useRef<{ action: "save" | "delete"; kind: "apiKey" | "ticketCode" } | null>(null);
  const [modelName, setModelName] = useState("");
  const [baseUrl, setBaseUrl] = useState("");
  const [timeoutSeconds, setTimeoutSeconds] = useState("300");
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
  // Bumped to ask for the zkAPI list again after a failure (automatic retries, or opening the provider list).
  const [zkAttempt, setZkAttempt] = useState(0);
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
  const matchedModelOption = existing ? modelOptions.find((m) => m.id === existing.id) : undefined;
  const blocksTor =
    existing?.tor === false ||
    matchedModelOption?.tor === false ||
    (!isZkapi && direct?.tor === false);
  const effectiveTorOn = setup?.network ? setup.network.mode === "tor" : torOn;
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
  // A failed load is tried again: right after the PIN the app may still be starting, and a single
  // failure used to leave only the saved provider in the list until the page was reloaded.
  useEffect(() => {
    if (!bridgeReady || zkList !== null) return;
    let live = true;
    let retry: ReturnType<typeof setTimeout> | undefined;
    void onListModels("zkapi").then((res) => {
      if (!live) return;
      if (res.ok) {
        setZkList(res.models);
        setZkError(null);
      } else {
        setZkError(res.message || "Could not load the zkAPI model list.");
        if (zkAttempt < ZK_AUTO_RETRIES) retry = setTimeout(() => setZkAttempt((n) => n + 1), ZK_RETRY_MS);
      }
    });
    return () => {
      live = false;
      if (retry) clearTimeout(retry);
    };
  }, [bridgeReady, zkList, onListModels, zkAttempt]);

  const retryZkListIfFailed = () => {
    if (isZkapi && zkList === null && zkError) {
      setZkError(null);
      setZkAttempt((n) => n + 1);
    }
  };

  useEffect(() => {
    if (!setupNotice || !pendingSecretRef.current) return;
    const pending = pendingSecretRef.current;
    pendingSecretRef.current = null;
    setSecretBusy(null);
    if (setupNotice.ok) {
      setSecretError(null);
      if (pending.action === "save") {
        if (pending.kind === "apiKey") setApiKey("");
        else setTicketCode("");
      }
    } else {
      setSecretError(
        setupNotice.message ||
          `Could not ${pending.action === "save" ? "save" : "delete"} the ${pending.kind === "apiKey" ? "API key" : "ticket code"}.`
      );
    }
  }, [setupNotice]);

  const loadProviderModels = (provider: string, key?: string) => {
    setListLoading(true);
    setListNote(null);
    void onListModels(provider, key).then((res) => {
      setListLoading(false);
      if (res.ok) {
        setProviderLists((prev) => ({ ...prev, [provider]: res.models }));
        const src = res.models[0]?.source;
        setListNote(
          src === "docs_tor"
            ? `${res.models.length} models from the provider's documentation: this provider blocks Tor, so the live list for your key can't be loaded while Network is set to Tor.`
            : src === "docs"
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
    pendingSecretRef.current = null;
    setSecretBusy(null);
    setSecretError(null);
    setListNote(null);
    if (key.startsWith("zkapi:")) {
      const vendor = key.slice("zkapi:".length);
      const saved = setup?.models.find((m) => m.kind === "zkapi" && vendorOf(m.model) === vendor);
      const first = (zkList ?? []).find((m) => (m.vendor ?? vendorOf(m.id)) === vendor);
      setModelName(saved?.model ?? first?.id ?? "");
      setEffort("");
      setBaseUrl(ZKAPI_BASE_URL);
      setTimeoutSeconds(String(saved?.timeoutSeconds ?? 300));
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
    const parsedTimeout = Number(timeoutSeconds);
    const model = modelName.trim();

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
    const providerName = isZkapi ? "zkAPI" : direct?.label ?? "Cloud";
    if (addingDirect || addingZkapi) changes.push(`Cloud model: add ${providerName} ${model}`.trim());
    else if (switchedModel) changes.push(`Cloud model: ${providerName} ${model}`.trim());
    if (modelEdited) changes.push(`${providerName} model settings: ${model}`);
    if (newKey) changes.push(`${providerName} API key: new key`);
    if (newTickets) changes.push("zkAPI: redeem a ticket code");
    if (changes.length === 0) return { changes };

    const touchesModel = addingDirect || addingZkapi || modelEdited || switchedModel || newKey || newTickets;
    if (touchesModel && (!Number.isFinite(parsedTimeout) || parsedTimeout < 5 || parsedTimeout > 900)) {
      return { changes, error: "Cloud model timeout must be a number from 5 to 900 seconds." };
    }
    if (touchesModel && !model) {
      return { changes, error: isZkapi ? "Choose a zkAPI model." : "Choose a cloud model from the list." };
    }

    const payload: Partial<SetupPayload> = {
      allowRemoteExtractor: allowRemote,
    };
    if (existing && touchesModel) {
      Object.assign(payload, {
        cloudModel: existing.id,
        model,
        baseUrl: (isZkapi ? existing.baseUrl : baseUrl.trim()) || existing.baseUrl,
        timeoutSeconds: parsedTimeout,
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
    if (isZkapi && ticketCode.trim()) payload.ticketCode = ticketCode.trim();
    return { setup: payload, changes };
  };

  const handleDeleteSecret = (kind: "apiKey" | "ticketCode") => {
    if (!bridgeReady || runActive || secretBusy !== null || !existing) return;
    setSecretError(null);
    if (kind === "apiKey") {
      setApiKey("");
    } else {
      setTicketCode("");
    }
    const label = kind === "apiKey" ? `${direct?.label ?? "Cloud"} API key` : "zkAPI bound tickets";
    const payload: Partial<SetupPayload> = {
      cloudModel: existing.id,
      ...(kind === "apiKey" ? { clearApiKey: true } : { clearTicketCode: true }),
    };
    const sent = onModelSecretAction("delete", payload, label);
    if (sent) {
      pendingSecretRef.current = { action: "delete", kind };
      setSecretBusy({ action: "delete", kind });
    } else {
      setSecretError("The access layer is not connected. Start it (or reconnect), then try again.");
    }
  };

  const handleSaveSecret = (kind: "apiKey" | "ticketCode") => {
    if (!bridgeReady || runActive || secretBusy !== null || !setup) return;
    const raw = (kind === "apiKey" ? apiKey : ticketCode).trim();
    if (!raw) return;
    const model = modelName.trim();
    const parsedTimeout = Number(timeoutSeconds);
    if (!Number.isFinite(parsedTimeout) || parsedTimeout < 5 || parsedTimeout > 900) {
      setSecretError("Cloud model timeout must be a number from 5 to 900 seconds.");
      return;
    }
    if (!model) {
      setSecretError(kind === "ticketCode" ? "Choose a zkAPI model." : "Choose a cloud model from the list.");
      return;
    }
    setSecretError(null);
    const payload: Partial<SetupPayload> = {
      allowRemoteExtractor: allowRemote,
    };
    if (existing) {
      Object.assign(payload, {
        cloudModel: existing.id,
        model,
        baseUrl: (isZkapi ? existing.baseUrl : baseUrl.trim()) || existing.baseUrl,
        timeoutSeconds: parsedTimeout,
      });
    } else if (kind === "apiKey" && direct) {
      Object.assign(payload, {
        cloudModel: direct.id,
        provider: direct.provider,
        model,
        baseUrl: direct.baseUrl,
        timeoutSeconds: parsedTimeout,
      });
    } else if (kind === "ticketCode") {
      Object.assign(payload, {
        cloudModel: zkapiIdFor(model),
        model,
        baseUrl: ZKAPI_BASE_URL,
        timeoutSeconds: parsedTimeout,
      });
    }
    if (kind === "apiKey") {
      payload.reasoningEffort = effort;
      payload.apiKey = raw;
    } else {
      payload.ticketCode = raw;
    }
    const label = kind === "apiKey" ? `${direct?.label ?? "Cloud"} API key` : "zkAPI ticket code";
    const sent = onModelSecretAction("save", payload, label);
    if (sent) {
      pendingSecretRef.current = { action: "save", kind };
      setSecretBusy({ action: "save", kind });
    } else {
      setSecretError("The access layer is not connected. Start it (or reconnect), then try again.");
    }
  };

  useImperativeHandle(ref, () => ({
    collect: buildDraft,
    reset: () => {
      setApiKey("");
      setTicketCode("");
      pendingSecretRef.current = null;
      setSecretBusy(null);
      setSecretError(null);
      setSeeded(false);
    },
  }));

  return (
    <section className="card setup-card" aria-labelledby="cloud-model-setup-title">
      <h2 id="cloud-model-setup-title" className="kibo-static-card-title">
        Cloud model setup
      </h2>

      {setup ? (
        <div className="settings-switch-block settings-switch-inline">
          <h4 id="setup-api-type-title" className="planner-mode-title">API type:</h4>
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
              onFocus={retryZkListIfFailed}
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
            {(() => {
              // No title tooltip on this <select>: on Linux a tooltip over an open native dropdown
              // closed it as soon as the mouse button was released. Long names show in full here.
              const cur = modelChoices.find((m) => m.id === modelName.trim());
              const full = cur ? modelText(cur) : "";
              return full.length > 48 ? <small className="setup-model-full">{full}</small> : null;
            })()}
          </label>
        </div>
      ) : (
        <p className="setup-note">Waiting for the bridge to report the configured cloud model.</p>
      )}

      {blocksTor ? (
        effectiveTorOn ? (
          <WarnCard title="This provider blocks Tor">
            While Network is set to Tor, each request to it asks before using your own IP.
          </WarnCard>
        ) : (
          <p className="settings-soft-note" role="note">
            This provider blocks Tor. That&apos;s fine now: Network is set to your own IP.
          </p>
        )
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
              <div className="kibo-masked-key-box" aria-label={`${direct.label} API key is set`}>
                <span className="kibo-masked-key-dots" aria-hidden="true">
                  ••••••••••••••••••••••••
                </span>
                <button
                  type="button"
                  className="btn btn-danger btn-sm"
                  disabled={!bridgeReady || runActive || secretBusy !== null}
                  title={`Delete the saved ${direct.label} API key`}
                  onClick={() => handleDeleteSecret("apiKey")}
                >
                  {secretBusy?.action === "delete" && secretBusy.kind === "apiKey" ? "Deleting..." : "Delete"}
                </button>
              </div>
            ) : (
              <div className="kibo-key-input-row">
                <input
                  id="setup-api-key-input"
                  name="setupApiKey"
                  type="password"
                  autoComplete="off"
                  placeholder={`Paste ${direct.label} API key`}
                  value={apiKey}
                  disabled={!bridgeReady || runActive || secretBusy !== null}
                  onChange={(event) => setApiKey(event.target.value)}
                />
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={!bridgeReady || runActive || secretBusy !== null || !apiKey.trim()}
                  title={`Save ${direct.label} API key`}
                  onClick={() => handleSaveSecret("apiKey")}
                >
                  {secretBusy?.action === "save" && secretBusy.kind === "apiKey" ? "Saving..." : "Save"}
                </button>
              </div>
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
            <div className="kibo-masked-key-box" aria-label="zkAPI tickets are bound">
              <span className="kibo-masked-key-dots" aria-hidden="true">
                ••••••••••••••••••••••••
              </span>
              <button
                type="button"
                className="btn btn-danger btn-sm"
                disabled={!bridgeReady || runActive || secretBusy !== null}
                title="Delete the bound zkAPI tickets"
                onClick={() => handleDeleteSecret("ticketCode")}
              >
                {secretBusy?.action === "delete" && secretBusy.kind === "ticketCode" ? "Deleting..." : "Delete"}
              </button>
            </div>
          ) : (
            <>
              {activeTickets === 0 ? (
                <WarnCard role="status" title="All tickets are used up">
                  Paste a new Open Anonymity ticket code below, or switch to a cloud API key or the local model.
                </WarnCard>
              ) : null}
              <div className="kibo-key-input-row">
                <input
                  id="setup-ticket-code-input"
                  name="setupTicketCode"
                  type="password"
                  autoComplete="off"
                  placeholder="Paste Open Anonymity ticket code or link"
                  value={ticketCode}
                  disabled={!bridgeReady || runActive || secretBusy !== null}
                  onChange={(event) => setTicketCode(event.target.value)}
                />
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={!bridgeReady || runActive || secretBusy !== null || !ticketCode.trim()}
                  title="Save zkAPI ticket code"
                  onClick={() => handleSaveSecret("ticketCode")}
                >
                  {secretBusy?.action === "save" && secretBusy.kind === "ticketCode" ? "Saving..." : "Save"}
                </button>
              </div>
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

      {secretError ? (
        <p className="setup-note" role="alert">
          {secretError}
        </p>
      ) : null}
      {!bridgeReady ? <p className="setup-note">The bridge is not connected yet.</p> : null}
      {runActive ? <p className="setup-note">Wait until the current run finishes before saving.</p> : null}
    </section>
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
}

/** Signing confirmation and permit expiry settings. A draft until the Save at the bottom of Settings. */
// Units for the default permit expiry typed by hand (value in minutes).
const EXPIRY_UNITS = { minutes: 1, hours: 60, days: 1440 } as const;

export const SigningPanel = forwardRef<SettingsSectionHandle, SigningPanelProps>(function SigningPanel(
  { bridgeReady, runActive, setup },
  ref
) {
  const [askEvery, setAskEvery] = useState(false);
  const [expiryMinutes, setExpiryMinutes] = useState("30");
  const [expiryMode, setExpiryMode] = useState<"default" | "ask">("default");
  const [expiryUnit, setExpiryUnit] = useState<keyof typeof EXPIRY_UNITS>("minutes");
  // The date and time fields show when a permission given now would end; picking one sets the duration.
  const expiryMins = Number(expiryMinutes);
  const expiryEnd = Number.isFinite(expiryMins) && expiryMins > 0 ? new Date(Date.now() + expiryMins * 60000) : null;
  const setExpiryFromEnd = (date: string, time: string) => {
    if (!date) return;
    const end = new Date(`${date}T${time || "00:00"}`);
    if (Number.isNaN(end.getTime())) return;
    const mins = Math.max(1, Math.round((end.getTime() - Date.now()) / 60000));
    setExpiryMinutes(String(mins));
    setExpiryUnit(mins % 1440 === 0 ? "days" : mins % 60 === 0 ? "hours" : "minutes");
  };
  const [seeded, setSeeded] = useState(false);

  useEffect(() => {
    if (!setup || seeded) return;
    setAskEvery(setup.askBeforeEverySigning);
    if (typeof setup.permitExpirySeconds === "number") {
      setExpiryMinutes(String(Math.round((setup.permitExpirySeconds / 60) * 100) / 100));
      const mins = setup.permitExpirySeconds / 60;
      setExpiryUnit(mins % 1440 === 0 ? "days" : mins % 60 === 0 ? "hours" : "minutes");
    }
    setExpiryMode(setup.permitExpiryMode === "ask" ? "ask" : "default");
    setSeeded(true);
  }, [setup, seeded]);

  const buildDraft = (): { setup?: Partial<SetupPayload>; changes: string[]; loosened?: boolean; error?: string } => {
    if (!setup || !seeded) return { changes: [] };
    const changes: string[] = [];
    const maxExpiry = setup.maxPermitDeadlineSeconds ?? 2 ** 47;
    const parsedExpiryMinutes = Number(expiryMinutes);
    const expirySeconds = Math.round(parsedExpiryMinutes * 60);

    const askChanged = askEvery !== setup.askBeforeEverySigning;
    const askLoosened = askChanged && !askEvery;
    if (askChanged) {
      changes.push(`Ask before every signing action: ${askEvery ? "on" : "off"}`);
    }
    const expiryChanged =
      typeof setup.permitExpirySeconds === "number" && expirySeconds !== setup.permitExpirySeconds;
    if (expiryChanged) {
      changes.push(`Permit expiry: ${expiryMinutes.trim()} min`);
    }
    const modeChanged = expiryMode !== (setup.permitExpiryMode === "ask" ? "ask" : "default");
    if (modeChanged) {
      changes.push(`Permit2 expiry: ${expiryMode === "ask" ? "set every time" : "default"}`);
    }
    if (changes.length === 0) return { changes };

    if (!Number.isFinite(parsedExpiryMinutes) || expirySeconds < 60 || expirySeconds > maxExpiry) {
      return {
        changes,
        loosened: askLoosened,
        error: "Permit expiry must be at least 1 minute, and not so far away that Permit2 cannot store it.",
      };
    }

    const payload: Partial<SetupPayload> = {
      ...(askChanged ? { askBeforeEverySigning: askEvery } : {}),
      ...(expiryChanged ? { permitExpirySeconds: expirySeconds } : {}),
      ...(modeChanged ? { permitExpiryMode: expiryMode } : {}),
    };
    return { setup: payload, changes, loosened: askLoosened };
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
        On: every transaction waits for your Approve click on our card before your wallet. Off: small
        transactions under your auto-approve limit are approved automatically (the card still shows them,
        and your wallet still asks you to sign).
      </p>

      <h4 className="settings-subhead settings-subhead-divided">Permits</h4>
      <p className="setup-note">
        Permit2 is Uniswap&apos;s shared approval contract: you approve a token to Permit2 once, and each app then
        gets its own permission with an amount limit and an end time instead of an open-ended approval.
      </p>
      <div className="settings-switch-block settings-switch-inline">
        <h3 id="permit2-expiry-mode-title" className="planner-mode-title">
          Permit2 expiry:
        </h3>
        <div className="planner-mode-switch" role="radiogroup" aria-labelledby="permit2-expiry-mode-title">
          {(["default", "ask"] as const).map((value) => (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={expiryMode === value}
              className={expiryMode === value ? "planner-mode-btn is-active" : "planner-mode-btn"}
              disabled={runActive}
              onClick={() => setExpiryMode(value)}
            >
              {value === "default" ? "Default" : "Set every time"}
            </button>
          ))}
        </div>
      </div>
      {expiryMode === "default" ? (
        <div className="kibo-permit2-default">
          <span id="setup-permit-expiry-label" className="kibo-permit2-label">
            Default expiry
          </span>
          <DurationButtons
            selected={Math.round(Number(expiryMinutes) * 60)}
            maxSeconds={setup?.maxPermitDeadlineSeconds ?? 2 ** 47}
            disabled={runActive}
            labelId="setup-permit-expiry-label"
            onPick={(seconds) => {
              const mins = seconds / 60;
              setExpiryMinutes(String(mins));
              setExpiryUnit(mins % 1440 === 0 ? "days" : mins % 60 === 0 ? "hours" : "minutes");
            }}
          />
          <div className="kibo-permit2-custom">
            <label className="setup-field" htmlFor="setup-permit-expiry-custom">
              <span>Or set it yourself</span>
              <input
                id="setup-permit-expiry-custom"
                type="number"
                min={1}
                step={1}
                disabled={runActive}
                value={
                  Number.isFinite(Number(expiryMinutes)) && expiryMinutes.trim() !== ""
                    ? String(Math.round((Number(expiryMinutes) / EXPIRY_UNITS[expiryUnit]) * 100) / 100)
                    : ""
                }
                onChange={(event) => {
                  const v = event.target.value;
                  setExpiryMinutes(v.trim() === "" ? "" : String(Number(v) * EXPIRY_UNITS[expiryUnit]));
                }}
              />
            </label>
            <label className="setup-field" htmlFor="setup-permit-expiry-unit">
              <span className="visually-hidden">Unit</span>
              <select
                id="setup-permit-expiry-unit"
                value={expiryUnit}
                disabled={runActive}
                onChange={(event) => setExpiryUnit(event.target.value as keyof typeof EXPIRY_UNITS)}
              >
                <option value="minutes">minutes</option>
                <option value="hours">hours</option>
                <option value="days">days</option>
              </select>
            </label>
          </div>
          <div className="kibo-permit2-fields">
            <label className="kibo-permit2-field" htmlFor="setup-permit-expiry-date">
              <span className="kibo-permit2-label">Or pick a date</span>
              <input
                id="setup-permit-expiry-date"
                type="date"
                disabled={runActive}
                value={expiryEnd ? toDateInput(expiryEnd) : ""}
                min={toDateInput(new Date())}
                onChange={(event) => setExpiryFromEnd(event.target.value, expiryEnd ? toTimeInput(expiryEnd) : "")}
              />
            </label>
            <label className="kibo-permit2-field" htmlFor="setup-permit-expiry-time">
              <span className="kibo-permit2-label">Time</span>
              <input
                id="setup-permit-expiry-time"
                type="time"
                disabled={runActive}
                value={expiryEnd ? toTimeInput(expiryEnd) : ""}
                onChange={(event) => setExpiryFromEnd(expiryEnd ? toDateInput(expiryEnd) : "", event.target.value)}
              />
            </label>
          </div>
          {Number(expiryMinutes) > 0 ? (
            <p className="setup-note">
              Permissions end {describeDuration(Math.round(Number(expiryMinutes) * 60))} after they are given
              {expiryEnd ? ` (one given now would end ${expiryEnd.toLocaleString(undefined, { weekday: "short", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false })})` : ""}.
            </p>
          ) : null}
          {Number(expiryMinutes) * 60 > LONG_EXPIRY_SECONDS ? <LongExpiryWarning /> : null}
        </div>
      ) : null}

      {!bridgeReady ? <p className="setup-note">The bridge is not connected yet.</p> : null}
      {runActive ? <p className="setup-note">Wait until the current run finishes before saving.</p> : null}
    </section>
  );
});
