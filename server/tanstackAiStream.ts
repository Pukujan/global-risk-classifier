import {fleetBase} from "./fleetModels.js";
import { chat } from "@tanstack/ai";
import { openaiCompatibleText } from "@tanstack/ai-openai/compatible";
import { getOctoConfig, octoClient } from "./octoClient.js";
import type { RouteStopRole } from "./types.js";

export interface A2UIChoiceCard {
  id: string;
  title: string;
  tag: string;
  summary: string;
  keyAngle: string;
  productName: string;
  suggestedOriginId?: string;
}

export interface AgentUiMetric {
  label: string;
  value: string;
  tone?: "neutral" | "good" | "warn" | "risk";
  source?: "verified" | "estimate";
}

export interface AgentUiChecklistItem {
  title: string;
  detail?: string;
  priority?: "must" | "recommended" | "optional";
  action?: "blueprint" | "globe" | "walk" | "hub" | "export";
}

export interface AgentUiComparisonOption {
  name: string;
  badge?: string;
  verdict: string;
  pros: string[];
  tradeoff?: string;
  riskScore?: number;
}

export interface AgentUiPayload {
  takeaway?: {
    title: string;
    body: string;
    tone?: "info" | "warn" | "success";
  };
  metrics?: AgentUiMetric[];
  checklist?: AgentUiChecklistItem[];
  comparison?: AgentUiComparisonOption[];
}

export type HubTabId =
  | "overview"
  | "suppliers"
  | "tariffs"
  | "rulings"
  | "logistics"
  | "uploads"
  | "benchmarks";

export interface StreamedSpatialDirective {
  product?: string;
  products?: string[];
  stops?: Array<{ id: string; role: RouteStopRole }>;
  focusLocationId?: string;
  switchWorkspace?: "globe" | "blueprint" | "graph" | "analytics";
  hubTab?: HubTabId;
  surfaceMode?: "friendly" | "technical";
  openVrRoom?: boolean;
  openReportExport?: boolean;
  startWalk?: boolean;
}

/**
 * Creates a TanStack AI OpenAI-compatible text adapter routed securely through
 * OctoDB's Vault Proxy using our long-lived 15-day working passes.
 */
async function createVaultTanStackAdapter(): Promise<{
  adapter: ReturnType<typeof openaiCompatibleText>;
  modelUsed: string;
  provider: string;
} | null> {
  const cfg = getOctoConfig();
  const proxyUrl = `${cfg.baseUrl}/api/vault/proxy`;

  // Primary reliable fast streaming provider: Mistral via 15-day Vault working pass
  if (cfg.vaultItemMistral) {
    const lease = await octoClient.leaseVaultKey(cfg.vaultItemMistral);
    if (lease?.rawSecret) {
      const targetUrl = "https://api.mistral.ai/v1/chat/completions";
      const adapter = openaiCompatibleText("mistral-small-latest", {
        name: "mistral-octo-vault",
        baseURL: `${cfg.baseUrl}/api/vault`,
        apiKey: lease.rawSecret,
        fetch: async (_input, init) => {
          const headers = new Headers(init?.headers ?? {});
          headers.set("Authorization", `Bearer ${lease.rawSecret}`);
          headers.set("Content-Type", "application/json");
          headers.set("x-octo-target", targetUrl);
          return fetch(proxyUrl, {
            method: "POST",
            headers,
            body: init?.body,
            signal: init?.signal,
          });
        },
      });
      return {
        adapter,
        modelUsed: "mistral-small-latest",
        provider: "tanstack-ai+mistral-vault",
      };
    }
  }

  // Secondary fallback: InferHub via 15-day Vault working pass
  if (cfg.vaultItemInferHub) {
    const lease = await octoClient.leaseVaultKey(cfg.vaultItemInferHub);
    if (lease?.rawSecret) {
      const targetUrl = "https://api.inferhub.dev/v1/chat/completions";
      const model = cfg.chatModel || "cb/deepseek-v4.1-flash-sg";
      const adapter = openaiCompatibleText(model, {
        name: "inferhub-octo-vault",
        baseURL: `${cfg.baseUrl}/api/vault`,
        apiKey: lease.rawSecret,
        fetch: async (_input, init) => {
          const headers = new Headers(init?.headers ?? {});
          headers.set("Authorization", `Bearer ${lease.rawSecret}`);
          headers.set("Content-Type", "application/json");
          headers.set("x-octo-target", targetUrl);
          return fetch(proxyUrl, {
            method: "POST",
            headers,
            body: init?.body,
            signal: init?.signal,
          });
        },
      });
      return {
        adapter,
        modelUsed: model,
        provider: "tanstack-ai+inferhub-vault",
      };
    }
  }

  return null;
}

/**
 * Streams chat completions token-by-token using TanStack AI's `chat()` generator,
 * holding back trailing `[[UI_CONTEXT:...]]` and `[[A2UI_CHOICES:...]]` metadata blocks
 * so users only see clean human prose streaming live.
 */
export async function streamWithTanStackAI(params: {
  fleetModel?: string;
  systemPrompt: string;
  messages: Array<{ role: "user" | "assistant"; content: string }>;
  temperature?: number;
  maxTokens?: number;
  onDelta: (delta: string) => void;
}): Promise<{
  fullText: string;
  cleanText: string;
  modelUsed: string;
  provider: string;
  choices: A2UIChoiceCard[];
  directive: StreamedSpatialDirective;
  agentUi?: AgentUiPayload | null;
}> {
  const model = params.fleetModel;
  const created = model ? {
    modelUsed:model, provider:"litellm",
    adapter:openaiCompatibleText(model,{name:"litellm",baseURL:fleetBase,apiKey:"none",
      fetch:(input,init)=>fetch(input,{...init,
        body: JSON.stringify({...JSON.parse(String(init?.body)),reasoning_effort:"low",max_tokens:3600}),
        signal:AbortSignal.timeout(60000)})})
  } : await createVaultTanStackAdapter();
  if (!created) {
    return {
      fullText: "",
      cleanText: "",
      modelUsed: "unavailable",
      provider: "offline",
      choices: [],
      directive: {},
    };
  }

  let fullText = "";
  let emittedLength = 0;

  try {
    const stream = chat({
      adapter: created.adapter,
      threadId: `thread_${Date.now()}`,
      systemPrompts: [params.systemPrompt],
      messages: params.messages,
      modelOptions: {
        temperature: params.temperature ?? 0.35,
        max_tokens: params.maxTokens ?? 1300,
      },
    });

    for await (const chunk of stream) {
      if (chunk.type === "TEXT_MESSAGE_CONTENT" && typeof chunk.delta === "string" && chunk.delta) {
        fullText += chunk.delta;
        // Stop forwarding raw text to client the moment trailing metadata marker begins
        const markerIdx = fullText.indexOf("[[");
        const safeEnd =
          markerIdx >= 0
            ? markerIdx
            : fullText.endsWith("[")
            ? fullText.length - 1
            : fullText.length;
        if (safeEnd > emittedLength) {
          params.onDelta(fullText.slice(emittedLength, safeEnd));
          emittedLength = safeEnd;
        }
      }
    }
  } catch {
    // Return whatever was cleanly streamed or empty so caller can handle cleanly
  }

  const parsed = extractDirectivesAndChoices(fullText);
  return {
    fullText,
    cleanText: parsed.cleanText,
    modelUsed: created.modelUsed,
    provider: created.provider,
    choices: parsed.choices,
    directive: parsed.directive,
    agentUi: parsed.agentUi ?? null,
  };
}

const VALID_HUB_TABS = new Set<HubTabId>([
  "overview",
  "suppliers",
  "tariffs",
  "rulings",
  "logistics",
  "uploads",
  "benchmarks",
]);

/**
 * Deterministic natural-language router for explicit workspace navigation, Hub tab switches,
 * and printable PDF briefing export commands so chat can steer any screen reliably.
 */
export function detectNavigationIntent(
  question: string,
  history?: Array<{ role: "user" | "assistant"; content: string }>
): Pick<
  StreamedSpatialDirective,
  "switchWorkspace" | "openVrRoom" | "hubTab" | "openReportExport" | "surfaceMode" | "startWalk"
> {
  const q = question.trim().toLowerCase();
  if (!q) return {};

  // Handle user retry phrasing ("it didn't open", "still didn't show") by re-applying previous user nav command
  if (
    /\b(didn'?t\s+open|didnt\s+open|not\s+open(?:ing)?|didn'?t\s+switch|still\s+didn'?t|nothing\s+opened|try\s+again|re-?open)\b/i.test(
      q
    ) &&
    Array.isArray(history) &&
    history.length > 0
  ) {
    for (let i = history.length - 1; i >= 0; i--) {
      if (history[i].role === "user") {
        const prior = detectNavigationIntent(history[i].content);
        if (
          prior.switchWorkspace ||
          prior.openVrRoom ||
          prior.hubTab ||
          prior.openReportExport ||
          prior.surfaceMode ||
          prior.startWalk
        ) {
          return prior;
        }
      }
    }
  }

  const hasVerb =
    /\b(show|open|go\s+to|switch\s+to|take\s+me\s+to|view|load|pull\s+up|bring\s+up|display|export|print|download|generate|jump\s+to|navigate\s+to|use|enable|put|start|walk|tour)\b/i.test(
      q
    );
  const isBareShortcut =
    /^(?:the\s+)?(?:3d\s+)?(?:blueprint|globe|map|world\s+map|route\s+map|3d\s+graph|supply\s+graph|analytics|overview|intelligence\s+hub|vr|vr\s+lab|360\s+vr|guided\s+walk|route\s+tour|suppliers|duties|rulings|logistics|uploads|benchmarks|pdf|print|briefing|report|friendly\s+mode|technical\s+mode|light\s+mode|dark\s+mode|paper\s+blueprint)(?:\s+please)?$/i.test(
      q
    );

  if (!hasVerb && !isBareShortcut) return {};

  const out: Pick<
    StreamedSpatialDirective,
    "switchWorkspace" | "openVrRoom" | "hubTab" | "openReportExport" | "surfaceMode" | "startWalk"
  > = {};

  if (/\b(friendly\s+mode|clarity\s+mode|paper\s+mode|paper\s+blueprint|light\s+mode|white\s+blueprint)\b/i.test(q)) {
    out.surfaceMode = "friendly";
  } else if (/\b(technical\s+mode|obsidian\s+mode|dark\s+mode|telemetry\s+mode)\b/i.test(q)) {
    out.surfaceMode = "technical";
  }

  if (
    /\b(pdf|print|printable|detailed\s+report|briefing\s+report|export\s+report|download\s+report|export\s+brief|print\s+report)\b/i.test(
      q
    ) ||
    q === "pdf" ||
    q === "print" ||
    q === "report" ||
    q === "briefing"
  ) {
    out.openReportExport = true;
  }

  if (/\b(guided\s+walk|route\s+tour|route\s+briefing\s+tour|walk\s+me\s+through)\b/i.test(q)) {
    out.switchWorkspace = "globe";
    out.startWalk = true;
    return out;
  }

  if (/\b(360|vr\s*lab|vr\s*room|virtual\s+reality|showroom)\b/i.test(q) || q === "vr") {
    out.openVrRoom = true;
    return out;
  }

  if (/\b(blueprint|3d\s*model|exploded\s*view|hardware\s*anatomy|parts?\s*3d)\b/i.test(q)) {
    out.switchWorkspace = "blueprint";
    return out;
  }

  if (/\b(3d\s*graph|supply\s*graph|network\s*graph|ownership\s*graph)\b/i.test(q)) {
    out.switchWorkspace = "graph";
    return out;
  }

  if (/\b(globe|world\s*map|route\s*map|map)\b/i.test(q)) {
    out.switchWorkspace = "globe";
    return out;
  }

  if (/\b(suppliers?|factories|factory\s+list)\b/i.test(q)) {
    out.switchWorkspace = "analytics";
    out.hubTab = "suppliers";
    return out;
  }
  if (/\b(trade\s*&?\s*duties|duties\s+tab|duties|tariff\s+table|tariffs?\s+view|tariffs?)\b/i.test(q)) {
    out.switchWorkspace = "analytics";
    out.hubTab = "tariffs";
    return out;
  }
  if (/\b(customs\s+rulings?|rulings?\s+tab)\b/i.test(q)) {
    out.switchWorkspace = "analytics";
    out.hubTab = "rulings";
    return out;
  }
  if (/\b(logistics|ports?\s+tab|shipping\s+lanes?|corridor\s+forecasts?)\b/i.test(q)) {
    out.switchWorkspace = "analytics";
    out.hubTab = "logistics";
    return out;
  }
  if (/\b(uploads?\s+tab|upload\s+bom|upload\s+files?|uploads?\s*&?\s*parts)\b/i.test(q)) {
    out.switchWorkspace = "analytics";
    out.hubTab = "uploads";
    return out;
  }
  if (/\b(benchmarks?|data\s*&?\s*benchmarks?)\b/i.test(q)) {
    out.switchWorkspace = "analytics";
    out.hubTab = "benchmarks";
    return out;
  }
  if (/\b(overview|analytics|dashboard|intelligence\s+hub|risk\s+hub)\b/i.test(q)) {
    out.switchWorkspace = "analytics";
    out.hubTab = "overview";
    return out;
  }

  return out;
}

const VALID_STOP_ROLES = new Set<RouteStopRole>([
  "origin",
  "assemble",
  "transit",
  "use",
  "sell",
]);

function normalizeStopRole(rawRole: string | undefined, fallback: RouteStopRole): RouteStopRole {
  const cleaned = (rawRole ?? "").trim().toLowerCase() as RouteStopRole;
  return VALID_STOP_ROLES.has(cleaned) ? cleaned : fallback;
}

function extractTaggedJsonBlock(
  text: string,
  tagName: string
): { rawBlock: string; jsonText: string } | null {
  const openRe = new RegExp(`\\[\\[${tagName}\\s*:`, "i");
  const match = openRe.exec(text);
  if (!match) return null;
  let i = match.index + match[0].length;
  while (i < text.length && /\s/.test(text[i])) i += 1;
  const openCh = text[i];
  if (openCh !== "{" && openCh !== "[") return null;

  let depth = 0;
  let inString = false;
  let escape = false;
  const jsonStart = i;
  let jsonEnd = -1;
  for (; i < text.length; i += 1) {
    const ch = text[i];
    if (inString) {
      if (escape) {
        escape = false;
      } else if (ch === "\\") {
        escape = true;
      } else if (ch === "\"") {
        inString = false;
      }
      continue;
    }
    if (ch === "\"") {
      inString = true;
      continue;
    }
    if (ch === "{" || ch === "[") depth += 1;
    else if (ch === "}" || ch === "]") {
      depth -= 1;
      if (depth === 0) {
        jsonEnd = i + 1;
        break;
      }
    }
  }
  if (jsonEnd < 0) return null;

  let blockEnd = jsonEnd;
  const rest = text.slice(jsonEnd);
  const closeMatch = rest.match(/^\s*\]\]/);
  if (!closeMatch) return null;
  blockEnd += closeMatch[0].length;
  return {
    rawBlock: text.slice(match.index, blockEnd),
    jsonText: text.slice(jsonStart, jsonEnd),
  };
}

function sanitizeAgentUiPayload(rawObj: unknown): AgentUiPayload | null {
  if (!rawObj || typeof rawObj !== "object") return null;
  const obj = rawObj as Record<string, unknown>;
  const out: AgentUiPayload = {};

  if (obj.takeaway && typeof obj.takeaway === "object") {
    const t = obj.takeaway as Record<string, unknown>;
    const title = String(t.title ?? "").trim();
    const body = String(t.body ?? "").trim();
    const toneRaw = String(t.tone ?? "info").toLowerCase();
    const tone = toneRaw === "warn" || toneRaw === "success" ? toneRaw : "info";
    if (title || body) {
      out.takeaway = { title: title || "Key takeaway", body, tone };
    }
  }

  if (Array.isArray(obj.metrics)) {
    const metrics: AgentUiMetric[] = [];
    for (const entry of obj.metrics.slice(0, 4)) {
      if (!entry || typeof entry !== "object") continue;
      const m = entry as Record<string, unknown>;
      const label = String(m.label ?? "").trim();
      const value = String(m.value ?? "").trim();
      if (!label || !value) continue;
      const toneRaw = String(m.tone ?? "neutral").toLowerCase();
      const tone =
        toneRaw === "good" || toneRaw === "warn" || toneRaw === "risk"
          ? toneRaw
          : "neutral";
      const srcRaw = String(m.source ?? "estimate").toLowerCase();
      metrics.push({
        label,
        value,
        tone,
        source: srcRaw === "verified" ? "verified" : "estimate",
      });
    }
    if (metrics.length > 0) out.metrics = metrics;
  }

  if (Array.isArray(obj.checklist)) {
    const checklist: AgentUiChecklistItem[] = [];
    for (const entry of obj.checklist.slice(0, 4)) {
      if (!entry || typeof entry !== "object") continue;
      const c = entry as Record<string, unknown>;
      const title = String(c.title ?? "").trim();
      if (!title) continue;
      const detail = typeof c.detail === "string" ? c.detail.trim() : undefined;
      const prRaw = String(c.priority ?? "recommended").toLowerCase();
      const priority =
        prRaw === "must" || prRaw === "optional" ? prRaw : "recommended";
      const actRaw = String(c.action ?? "").toLowerCase();
      const action =
        actRaw === "blueprint" ||
        actRaw === "globe" ||
        actRaw === "walk" ||
        actRaw === "hub" ||
        actRaw === "export"
          ? actRaw
          : undefined;
      checklist.push({ title, detail, priority, action });
    }
    if (checklist.length > 0) out.checklist = checklist;
  }

  if (Array.isArray(obj.comparison)) {
    const comparison: AgentUiComparisonOption[] = [];
    for (const entry of obj.comparison.slice(0, 3)) {
      if (!entry || typeof entry !== "object") continue;
      const o = entry as Record<string, unknown>;
      const name = String(o.name ?? "").trim();
      const verdict = String(o.verdict ?? "").trim();
      if (!name || !verdict) continue;
      const badge = typeof o.badge === "string" ? o.badge.trim() : undefined;
      const pros = Array.isArray(o.pros)
        ? o.pros.map((p) => String(p).trim()).filter(Boolean).slice(0, 3)
        : [];
      const tradeoff =
        typeof o.tradeoff === "string" && o.tradeoff.trim()
          ? o.tradeoff.trim()
          : undefined;
      const scoreNum = typeof o.riskScore === "number" ? o.riskScore : Number(o.riskScore);
      const riskScore =
        Number.isFinite(scoreNum) && scoreNum >= 0 && scoreNum <= 100
          ? Math.round(scoreNum)
          : undefined;
      comparison.push({ name, badge, verdict, pros, tradeoff, riskScore });
    }
    if (comparison.length > 0) out.comparison = comparison;
  }

  return out.takeaway || out.metrics || out.checklist || out.comparison
    ? out
    : null;
}

export function extractDirectivesAndChoices(
  raw: string,
  validAtlasIds?: Set<string>
): {
  cleanText: string;
  choices: A2UIChoiceCard[];
  directive: StreamedSpatialDirective;
  agentUi?: AgentUiPayload | null;
} {
  let cleanText = raw;
  const directive: StreamedSpatialDirective = {};
  const choices: A2UIChoiceCard[] = [];
  let agentUi: AgentUiPayload | null = null;

  // 0. Parse structured visual [[AGENT_UI: {...}]]
  const agentUiBlock = extractTaggedJsonBlock(cleanText, "AGENT_UI");
  if (agentUiBlock) {
    cleanText = cleanText.replace(agentUiBlock.rawBlock, "").trim();
    try {
      agentUi = sanitizeAgentUiPayload(JSON.parse(agentUiBlock.jsonText));
    } catch {
      // Ignore malformed AGENT_UI JSON safely
    }
  }

  // 1a. Parse structured JSON [[WORKSPACE_ACTION: {...}]]
  const actionMatch = cleanText.match(/\[\[WORKSPACE_ACTION:\s*(\{[\s\S]*?\})\s*\]\]/i);
  if (actionMatch) {
    cleanText = cleanText.replace(actionMatch[0], "").trim();
    try {
      const obj = JSON.parse(actionMatch[1]) as Record<string, unknown>;
      if (obj && typeof obj === "object") {
        const prod = typeof obj.product === "string" ? obj.product.trim() : "";
        if (prod && prod.length >= 2 && prod.length <= 72) {
          directive.product = prod;
        }
        if (Array.isArray(obj.products)) {
          const seen = new Set<string>();
          const parsedProds: string[] = [];
          for (const rawItem of obj.products) {
            if (typeof rawItem !== "string") continue;
            const trimmed = rawItem.trim();
            const key = trimmed.toLowerCase();
            if (!trimmed || trimmed.length < 2 || trimmed.length > 72 || seen.has(key)) continue;
            seen.add(key);
            parsedProds.push(trimmed);
            if (parsedProds.length >= 6) break;
          }
          if (parsedProds.length > 0) {
            directive.products = parsedProds;
            if (!directive.product) directive.product = parsedProds[0];
          }
        }
        if (Array.isArray(obj.stops)) {
          const parsedStops: Array<{ id: string; role: RouteStopRole }> = [];
          for (const entry of obj.stops) {
            if (!entry || typeof entry !== "object") continue;
            const e = entry as Record<string, unknown>;
            const id = String(e.id ?? "").trim().toLowerCase();
            if (!id || (validAtlasIds && !validAtlasIds.has(id))) continue;
            if (parsedStops.some((s) => s.id === id)) continue;
            const fallbackRole: RouteStopRole = parsedStops.length === 0 ? "origin" : "sell";
            const role = normalizeStopRole(String(e.role ?? ""), fallbackRole);
            parsedStops.push({ id, role });
          }
          if (parsedStops.length >= 1) directive.stops = parsedStops;
        }
        const sw = String(obj.switchWorkspace ?? "").trim().toLowerCase();
        if (sw === "globe" || sw === "blueprint" || sw === "graph" || sw === "analytics") {
          directive.switchWorkspace = sw;
        } else if (sw === "vr" || sw === "360" || sw === "room") {
          directive.openVrRoom = true;
        }
        const tab = String(obj.hubTab ?? "").trim().toLowerCase();
        if (tab && VALID_HUB_TABS.has(tab as HubTabId)) {
          directive.hubTab = tab as HubTabId;
          directive.switchWorkspace = directive.switchWorkspace ?? "analytics";
        }
        const sm = String(obj.surfaceMode ?? "").trim().toLowerCase();
        if (sm === "friendly" || sm === "technical") {
          directive.surfaceMode = sm;
        }
        const focusId = typeof obj.focusLocationId === "string" ? obj.focusLocationId.trim().toLowerCase() : "";
        if (focusId && (!validAtlasIds || validAtlasIds.has(focusId))) {
          directive.focusLocationId = focusId;
        }
        if (obj.openVrRoom === true) directive.openVrRoom = true;
        if (obj.openReportExport === true) directive.openReportExport = true;
        if (obj.startWalk === true) directive.startWalk = true;
      }
    } catch {
      // Ignore malformed JSON directive safely
    }
  }

  // 1b. Parse legacy [[UI_CONTEXT: product=... | stops=... | view=...]]
  const ctxMatch = cleanText.match(/\[\[UI_CONTEXT:\s*([^\]]+)\]\]/i);
  if (ctxMatch) {
    cleanText = cleanText.replace(ctxMatch[0], "").trim();
    const body = ctxMatch[1];
    const prodPart = body.match(/product\s*=\s*([^|\]]+)/i)?.[1]?.trim();
    const stopsPart = body.match(/stops\s*=\s*([^|\]]+)/i)?.[1]?.trim();
    const viewPart = body.match(/view\s*=\s*([^|\]]+)/i)?.[1]?.trim()?.toLowerCase();
    const tabPart = body.match(/tab\s*=\s*([^|\]]+)/i)?.[1]?.trim()?.toLowerCase();
    const actionPart = body.match(/action\s*=\s*([^|\]]+)/i)?.[1]?.trim()?.toLowerCase();

    if (!directive.product && prodPart && prodPart.length >= 2 && prodPart.length <= 64) {
      directive.product = prodPart.replace(/^["']|["']$/g, "").trim();
    }
    if (!directive.stops && stopsPart) {
      const parsedStops: Array<{ id: string; role: RouteStopRole }> = [];
      for (const token of stopsPart.split(",")) {
        const [rawId, rawRole] = token.trim().split(":");
        const id = (rawId ?? "").trim().toLowerCase();
        if (!id || (validAtlasIds && !validAtlasIds.has(id))) continue;
        if (parsedStops.some((s) => s.id === id)) continue;
        const role = normalizeStopRole(
          rawRole,
          parsedStops.length === 0 ? "origin" : "sell"
        );
        parsedStops.push({ id, role });
      }
      if (parsedStops.length >= 1) directive.stops = parsedStops;
    }
    if (
      !directive.switchWorkspace &&
      (viewPart === "globe" ||
        viewPart === "blueprint" ||
        viewPart === "graph" ||
        viewPart === "analytics")
    ) {
      directive.switchWorkspace = viewPart;
    } else if (viewPart === "vr" || viewPart === "360" || viewPart === "room") {
      directive.openVrRoom = true;
    }
    if (!directive.hubTab && tabPart && VALID_HUB_TABS.has(tabPart as HubTabId)) {
      directive.hubTab = tabPart as HubTabId;
      directive.switchWorkspace = directive.switchWorkspace ?? "analytics";
    }
    if (actionPart === "export_pdf" || actionPart === "print_report") {
      directive.openReportExport = true;
    }
  }

  // 2. Parse [[A2UI_CHOICES: [{...}]]]
  const choicesMatch = cleanText.match(/\[\[A2UI_CHOICES:\s*(\[[\s\S]*?\])\s*\]\]/i);
  if (choicesMatch) {
    cleanText = cleanText.replace(choicesMatch[0], "").trim();
    try {
      const normalizedJson = choicesMatch[1]
        .replace(/^```(?:json)?\s*/i, "")
        .replace(/\s*```$/i, "")
        .replace(/,\s*([}\]])/g, "$1");
      const arr = JSON.parse(normalizedJson) as unknown;
      if (Array.isArray(arr)) {
        arr.slice(0, 4).forEach((item, idx) => {
          if (!item || typeof item !== "object") return;
          const obj = item as Record<string, unknown>;
          const title = String(obj.title ?? obj.name ?? "").trim();
          if (!title) return;
          choices.push({
            id: `a2ui-${idx}-${title.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 24)}`,
            title,
            tag: String(obj.tag ?? obj.category ?? "Concept").trim(),
            summary: String(obj.summary ?? obj.description ?? "").trim(),
            keyAngle: String(obj.keyAngle ?? obj.angle ?? obj.focus ?? "").trim(),
            productName: String(obj.productName ?? title).trim(),
            suggestedOriginId: obj.originId ? String(obj.originId).trim().toLowerCase() : undefined,
          });
        });
      }
    } catch {
      // Ignore malformed trailing choice JSON safely
    }
  }

  // Strip any incomplete trailing [[ block if truncated at token limit
  cleanText = cleanText
    .replace(/\[\[(?:WORKSPACE_ACTION|UI_CONTEXT|A2UI_CHOICES|AGENT_UI)[\s\S]*$/i, "")
    .trim();

  // If no valid choice cards were parsed, strip any dangling lead-in sentence that promised cards right below it
  if (choices.length === 0) {
    cleanText = cleanText
      .replace(/\s*[^\n.!?]*\b(?:three|3|following)\b[^\n.!?]*\b(?:concepts?|options?|machines?|choices?)\b[^\n.!?]*:\s*$/i, "")
      .trim();
  }

  return { cleanText, choices, directive, agentUi };
}

/**
 * Resolves visible assistant prose without falsely displaying an "unreachable" error
 * when the live model returned structured AGENT_UI, choice cards, or workspace actions
 * with empty plain prose outside the metadata tags.
 */
export function resolveAssistantAnswerText(
  parsed: ReturnType<typeof extractDirectivesAndChoices>,
  fallback: string
): string {
  const clean = parsed.cleanText.trim();
  if (clean) return clean;

  const takeawayBody = parsed.agentUi?.takeaway?.body?.trim();
  const takeawayTitle = parsed.agentUi?.takeaway?.title?.trim();
  if (takeawayBody || takeawayTitle) {
    return takeawayBody || takeawayTitle!;
  }

  if (
    (parsed.agentUi?.metrics?.length ?? 0) > 0 ||
    (parsed.agentUi?.checklist?.length ?? 0) > 0 ||
    (parsed.agentUi?.comparison?.length ?? 0) > 0
  ) {
    return "Here is the structured breakdown for your active research—open any drawer below to review figures, steps, or sources.";
  }

  if (parsed.choices.length > 0) {
    return "Here are concrete equipment options for your route—select any option below to load its supply chain and rules.";
  }

  const d = parsed.directive;
  if (
    d.product ||
    (d.products?.length ?? 0) > 0 ||
    (d.stops?.length ?? 0) > 0 ||
    d.switchWorkspace ||
    d.hubTab ||
    d.focusLocationId ||
    d.openVrRoom ||
    d.openReportExport ||
    d.startWalk
  ) {
    return "Updated your workspace view and active route based on your request.";
  }

  return fallback;
}
