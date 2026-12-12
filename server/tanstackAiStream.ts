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

export interface StreamedSpatialDirective {
  product?: string;
  stops?: Array<{ id: string; role: "origin" | "transit" | "sell" }>;
  switchWorkspace?: "globe" | "blueprint" | "graph" | "analytics";
  openVrRoom?: boolean;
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
