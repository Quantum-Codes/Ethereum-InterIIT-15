import { useEffect, useMemo, useRef, useState } from "react";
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
    clearTicketCode?: boolean;
    provider?: string;
    permitExpirySeconds?: number;
    reasoningEffort?: string;
    plannerMode?: "local" | "cloud";
  }) => boolean;
  /** Ask the app for the models a provider offers now (target: zkapi or a provider name). */
  onListModels: (target: string, apiKey?: string) => Promise<ModelListResult>;
}

export function SetupPanel({
  bridgeReady,
  runActive,
  setup,
  selectedCloudModel,
  notice,
  onSave,
  onListModels,
}: SetupPanelProps) {
  const [providerKey, setProviderKey] = useState<ProviderKey>("");
  const [apiKey, setApiKey] = useState("");
  const [ticketCode, setTicketCode] = useState("");
  const [clearKey, setClearKey] = useState(false);
  const [modelName, setModelName] = useState("");
  const [baseUrl, setBaseUrl] = useState("");
  const [timeoutSeconds, setTimeoutSeconds] = useState("60");
  const [threshold, setThreshold] = useState("5");
  const [askCloud, setAskCloud] = useState(true);
  // allow_remote_extractor is not shown here (who reads documents is the "Read documents and web pages
  // with" switch at the top of this tab); the saved value is sent back unchanged.
  const [allowRemote, setAllowRemote] = useState(false);
  const [askEvery, setAskEvery] = useState(false);
  const [expiryMinutes, setExpiryMinutes] = useState("30");
  const [effort, setEffort] = useState("");
  const [seeded, setSeeded] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [localNotice, setLocalNotice] = useState<{ ok: boolean; message: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [redeemingTickets, setRedeemingTickets] = useState(false);
  const okButtonRef = useRef<HTMLButtonElement | null>(null);
  const saveTicket = useRef(0);
  const pendingSaveRef = useRef(false);
  const prevSelectedModelRef = useRef<string | null | undefined>(selectedCloudModel);

  useEffect(() => {
    if (!setup || seeded) return;
    setThreshold(String(setup.cloudThreshold));
    setAskCloud(setup.cloudPlannerAsk);
    setAllowRemote(setup.allowRemoteExtractor);
    setAskEvery(setup.askBeforeEverySigning);
    if (typeof setup.permitExpirySeconds === "number") {
      setExpiryMinutes(String(Math.round((setup.permitExpirySeconds / 60) * 100) / 100));
    }
    const first =
      (selectedCloudModel
        ? setup.models.find((m) => m.id === selectedCloudModel && providerKeyFor(m) !== null)
        : undefined) ??
      setup.models.find((m) => m.keySet === true && providerKeyFor(m) !== null) ??
      setup.models.find((m) => providerKeyFor(m) !== null);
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
    setProviderKey(providerKeyFor(match) as string);
    setModelName(match.model);
    setEffort(match.reasoningEffort ?? "");
    setBaseUrl(match.baseUrl);
    setTimeoutSeconds(String(match.timeoutSeconds));
  }, [setup, seeded, selectedCloudModel]);

  useEffect(() => {
    if (!notice || !pendingSaveRef.current) return;
    pendingSaveRef.current = false;
    saveTicket.current += 1;
    setSaving(false);
    setRedeemingTickets(false);
    setLocalNotice(notice);
    setDialogOpen(true);
    if (notice.ok) {
      setApiKey("");
      setTicketCode("");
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
  const shown = localNotice;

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

  const showNotice = (ok: boolean, message: string) => {
    pendingSaveRef.current = false;
    setSaving(false);
    setRedeemingTickets(false);
    setLocalNotice({ ok, message });
    setDialogOpen(true);
  };

  const clearSavedApiKey = () => {
    if (!direct || !existing || saving || runActive) return;
    const parsedThreshold = Number(threshold);
    const safeThreshold =
      Number.isInteger(parsedThreshold) && parsedThreshold >= 1 && parsedThreshold <= 10000
        ? parsedThreshold
        : setup?.cloudThreshold ?? 5;
    const sent = onSave({
      cloudThreshold: safeThreshold,
      cloudPlannerAsk: askCloud,
      allowRemoteExtractor: allowRemote,
      askBeforeEverySigning: askEvery,
      cloudModel: existing.id,
      clearApiKey: true,
    });
    if (!sent) {
      showNotice(
        false,
        "The bridge is not connected, so the API key could not be deleted. Start the access layer and try again."
      );
      return;
    }
    pendingSaveRef.current = true;
    setSaving(true);
    setRedeemingTickets(false);
    const ticket = saveTicket.current + 1;
    saveTicket.current = ticket;
    window.setTimeout(() => {
      if (saveTicket.current !== ticket) return;
      showNotice(
        false,
        "The app did not answer. Restart the access layer so this build is running, open the URL it prints, and try again."
      );
    }, 10000);
  };

  const clearSavedTickets = () => {
    if (!isZkapi || !existing || saving || runActive) return;
    const parsedThreshold = Number(threshold);
    const safeThreshold =
      Number.isInteger(parsedThreshold) && parsedThreshold >= 1 && parsedThreshold <= 10000
        ? parsedThreshold
        : setup?.cloudThreshold ?? 5;
    const sent = onSave({
      cloudThreshold: safeThreshold,
      cloudPlannerAsk: askCloud,
      allowRemoteExtractor: allowRemote,
      askBeforeEverySigning: askEvery,
      cloudModel: existing.id,
      clearTicketCode: true,
    });
    if (!sent) {
      showNotice(
        false,
        "The bridge is not connected, so the tickets could not be deleted. Start the access layer and try again."
      );
      return;
    }
    pendingSaveRef.current = true;
    setSaving(true);
    setRedeemingTickets(false);
    const ticket = saveTicket.current + 1;
    saveTicket.current = ticket;
    window.setTimeout(() => {
      if (saveTicket.current !== ticket) return;
      showNotice(
        false,
        "The app did not answer. Restart the access layer so this build is running, open the URL it prints, and try again."
      );
    }, 10000);
  };

  const save = () => {
    const parsedThreshold = Number(threshold);
    const parsedTimeout = Number(timeoutSeconds);
    if (!Number.isInteger(parsedThreshold) || parsedThreshold < 1 || parsedThreshold > 10000) {
      showNotice(false, "Complexity score must be a whole number from 1 to 10000.");
      return;
    }
    const model = modelName.trim();
    const addingDirect = Boolean(direct && !existing && apiKey.trim());
    const addingZkapi = Boolean(isZkapi && !existing && ticketCode.trim());
    const changingModel = Boolean(existing || addingDirect || addingZkapi);
    if (changingModel && (!Number.isFinite(parsedTimeout) || parsedTimeout < 5 || parsedTimeout > 900)) {
      showNotice(false, "Timeout must be a number from 5 to 900 seconds.");
      return;
    }
    if (changingModel && !model) {
      showNotice(
        false,
        isZkapi ? "Choose a zkAPI model." : "Choose a model from the list."
      );
      return;
    }
    const maxExpiry = setup?.maxPermitDeadlineSeconds ?? 86400;
    const parsedExpiryMinutes = Number(expiryMinutes);
    const expirySeconds = Math.round(parsedExpiryMinutes * 60);
    if (!Number.isFinite(parsedExpiryMinutes) || expirySeconds < 60 || expirySeconds > maxExpiry) {
      showNotice(
        false,
        `Permit expiry must be from 1 to ${Math.floor(maxExpiry / 60)} minutes (the policy file's max_permit_deadline_seconds).`
      );
      return;
    }
    const sent = onSave({
      cloudThreshold: parsedThreshold,
      cloudPlannerAsk: askCloud,
      allowRemoteExtractor: allowRemote,
      askBeforeEverySigning: askEvery,
      ...(setup && expirySeconds !== setup.permitExpirySeconds ? { permitExpirySeconds: expirySeconds } : {}),
      ...(existing
        ? {
            cloudModel: existing.id,
            model,
            baseUrl: (isZkapi ? existing.baseUrl : baseUrl.trim()) || existing.baseUrl,
            timeoutSeconds: parsedTimeout,
          }
        : {}),
      // A provider that is not set up yet is added only when a key (or ticket code) is pasted;
      // otherwise only the switches below are saved.
      ...(addingDirect && direct
        ? {
            cloudModel: direct.id,
            provider: direct.provider,
            model,
            baseUrl: direct.baseUrl,
            timeoutSeconds: parsedTimeout,
          }
        : {}),
      ...(addingZkapi
        ? { cloudModel: zkapiIdFor(model), model, baseUrl: ZKAPI_BASE_URL, timeoutSeconds: parsedTimeout }
        : {}),
      ...(direct && (existing || addingDirect) ? { reasoningEffort: effort } : {}),
      ...(direct && apiKey.trim() ? { apiKey } : {}),
      ...(direct && existing && clearKey ? { clearApiKey: true } : {}),
      ...(isZkapi && ticketCode.trim() ? { ticketCode: ticketCode.trim() } : {}),
    });
    if (!sent) {
      showNotice(
        false,
        "The bridge is not connected, so nothing was saved. Start the access layer and open the URL it prints, then try again."
      );
      return;
    }
    const isRedeemingTicket = Boolean(isZkapi && ticketCode.trim());
    pendingSaveRef.current = true;
    setSaving(true);
    setRedeemingTickets(isRedeemingTicket);
    const ticket = saveTicket.current + 1;
    saveTicket.current = ticket;
    window.setTimeout(() => {
      if (saveTicket.current !== ticket) return;
      showNotice(
        false,
        "The app did not answer. Restart the access layer so this build is running, open the URL it prints, and save again."
      );
    }, isRedeemingTicket ? 150000 : 10000);
  };

  return (
    <details className="card setup-card" open>
      <summary>Temporary setup</summary>
      <p className="setup-note">
        Set the cloud model API key and the complexity score for this running app. The key is kept in
        memory and in <code>.env</code>. It is not written into the settings file. Load{" "}
        <code>.env</code> again the next time you start the app.
      </p>

      {setup ? (
        <label className="setup-field" htmlFor="setup-api-type-select">
          <span>API type</span>
          <select
            id="setup-api-type-select"
            name="setupApiType"
            value={isZkapi ? "zkapi" : "normal"}
            onChange={(event) => chooseApiType(event.target.value === "zkapi" ? "zkapi" : "normal")}
          >
            <option value="normal">Normal API (provider&apos;s own endpoint, your API key)</option>
            <option value="zkapi">zkAPI (OpenRouter via Open Anonymity tickets, unlinkable)</option>
          </select>
        </label>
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
                      {saved?.tor === false ? " — doesn't work with Tor" : ""}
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
                  className="btn btn-danger btn-sm"
                  disabled={!bridgeReady || runActive || saving}
                  onClick={clearSavedApiKey}
                >
                  {saving ? "Deleting..." : "Delete"}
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
                disabled={!bridgeReady || runActive || saving}
                onClick={clearSavedTickets}
              >
                {saving ? "Deleting..." : "Delete"}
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
        Used when the Planner (Settings → Providers &amp; Toolchain) is Local: a request is planned by the
        cloud model when its score is at least this number, otherwise by the model on this computer.
        “Send 1 ETH to Alice” scores 3, so a threshold of 1 sends it to the cloud model; a score of 0,
        such as “hello”, always stays local. When the Planner is Cloud, every request goes to the cloud
        model and this number does not apply. The usual threshold is 5.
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

      <button type="button" className="btn btn-primary" disabled={saving || runActive} onClick={save}>
        {saving ? (redeemingTickets ? "Redeeming tickets..." : "Saving...") : "Save setup"}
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
