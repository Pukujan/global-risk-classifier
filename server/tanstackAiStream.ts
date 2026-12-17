import {fleetBase} from "./fleetModels.js";
import { chat } from "@tanstack/ai";
import { openaiCompatibleText } from "@tanstack/ai-openai/compatible";
import { getOctoConfig, octoClient } from "./octoClient.js";

export interface A2UIChoiceCard {
  id: string;
  title: string;
  tag: string;
  summary: string;
  keyAngle: string;
  productName: string;
  suggestedOriginId?: string;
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
  stops?: Array<{ id: string; role: "origin" | "transit" | "sell" }>;
  switchWorkspace?: "globe" | "blueprint" | "graph" | "analytics";
  hubTab?: HubTabId;
  surfaceMode?: "friendly" | "technical";
  openVrRoom?: boolean;
  openReportExport?: boolean;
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
  question: string
): Pick<
  StreamedSpatialDirective,
  "switchWorkspace" | "openVrRoom" | "hubTab" | "openReportExport" | "surfaceMode"
> {
  const q = question.trim().toLowerCase();
  if (!q) return {};

  const hasVerb =
    /\b(show|open|go\s+to|switch\s+to|take\s+me\s+to|view|load|pull\s+up|bring\s+up|display|export|print|download|generate|jump\s+to|navigate\s+to|use|enable)\b/i.test(
      q
    );
  const isBareShortcut =
    /^(?:the\s+)?(?:3d\s+)?(?:blueprint|globe|world\s+map|3d\s+graph|supply\s+graph|analytics|overview|intelligence\s+hub|vr|vr\s+lab|360\s+vr|suppliers|duties|rulings|logistics|uploads|benchmarks|pdf|print|briefing|report|friendly\s+mode|technical\s+mode|light\s+mode|dark\s+mode|paper\s+blueprint)(?:\s+please)?$/i.test(
      q
    );

  if (!hasVerb && !isBareShortcut) return {};

  const out: Pick<
    StreamedSpatialDirective,
    "switchWorkspace" | "openVrRoom" | "hubTab" | "openReportExport" | "surfaceMode"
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

  if (/\b(globe|world\s*map|route\s*map)\b/i.test(q)) {
    out.switchWorkspace = "globe";
    return out;
  }

  if (/\b(suppliers?|factories|factory\s+list)\b/i.test(q)) {
    out.switchWorkspace = "analytics";
    out.hubTab = "suppliers";
    return out;
  }
  if (/\b(trade\s*&?\s*duties|duties\s+tab|tariff\s+table|tariffs?\s+view|tariffs?)\b/i.test(q)) {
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

export function extractDirectivesAndChoices(
  raw: string,
  validAtlasIds?: Set<string>
): {
  cleanText: string;
  choices: A2UIChoiceCard[];
  directive: StreamedSpatialDirective;
} {
  let cleanText = raw;
  const directive: StreamedSpatialDirective = {};
  const choices: A2UIChoiceCard[] = [];

  // 1. Parse [[UI_CONTEXT: product=... | stops=... | view=...]]
  const ctxMatch = cleanText.match(/\[\[UI_CONTEXT:\s*([^\]]+)\]\]/i);
  if (ctxMatch) {
    cleanText = cleanText.replace(ctxMatch[0], "").trim();
    const body = ctxMatch[1];
    const prodPart = body.match(/product\s*=\s*([^|\]]+)/i)?.[1]?.trim();
    const stopsPart = body.match(/stops\s*=\s*([^|\]]+)/i)?.[1]?.trim();
    const viewPart = body.match(/view\s*=\s*([^|\]]+)/i)?.[1]?.trim()?.toLowerCase();
    const tabPart = body.match(/tab\s*=\s*([^|\]]+)/i)?.[1]?.trim()?.toLowerCase();
    const actionPart = body.match(/action\s*=\s*([^|\]]+)/i)?.[1]?.trim()?.toLowerCase();

    if (prodPart && prodPart.length >= 2 && prodPart.length <= 64) {
      directive.product = prodPart.replace(/^["']|["']$/g, "").trim();
    }
    if (stopsPart) {
      const parsedStops: Array<{ id: string; role: "origin" | "transit" | "sell" }> = [];
      for (const token of stopsPart.split(",")) {
        const [rawId, rawRole] = token.trim().split(":");
        const id = (rawId ?? "").trim().toLowerCase();
        if (!id || (validAtlasIds && !validAtlasIds.has(id))) continue;
        if (parsedStops.some((s) => s.id === id)) continue;
        const role: "origin" | "transit" | "sell" =
          rawRole === "origin" || rawRole === "transit" || rawRole === "sell"
            ? rawRole
            : parsedStops.length === 0
            ? "origin"
            : "sell";
        parsedStops.push({ id, role });
      }
      if (parsedStops.length >= 1) directive.stops = parsedStops;
    }
    if (
      viewPart === "globe" ||
      viewPart === "blueprint" ||
      viewPart === "graph" ||
      viewPart === "analytics"
    ) {
      directive.switchWorkspace = viewPart;
    } else if (viewPart === "vr" || viewPart === "360" || viewPart === "room") {
      directive.openVrRoom = true;
    }
    if (tabPart && VALID_HUB_TABS.has(tabPart as HubTabId)) {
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
      const arr = JSON.parse(choicesMatch[1]) as unknown;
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
  cleanText = cleanText.replace(/\[\[(?:UI_CONTEXT|A2UI_CHOICES)[\s\S]*$/i, "").trim();

  return { cleanText, choices, directive };
}
