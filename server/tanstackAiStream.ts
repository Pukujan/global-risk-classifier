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
  const created = await createVaultTanStackAdapter();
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

  // Smart Automatic A2UI Synthesizer:
  // If the AI presented 2-4 distinct numbered/titled product or machine concepts in prose
  // without emitting the explicit [[A2UI_CHOICES:...]] JSON tag, synthesize crisp A2UI cards
  // directly from the AI's own recommendations so the user can load any of them into 3D immediately.
  if (choices.length === 0 && cleanText.length > 180) {
    const headingMatches = Array.from(
      cleanText.matchAll(
        /^(?:#{2,4}\s+(?:\d+\.\s*)?|\d+\.\s+\*\*|\*\*\d+\.\s+)([^\n*]{5,90}?)(?:\*\*)?(?::|\s*)$/gm
      )
    );
    const seenTitles = new Set<string>();
    for (let i = 0; i < headingMatches.length && choices.length < 3; i++) {
      const m = headingMatches[i];
      const rawTitle = (m[1] ?? "")
        .replace(/^\d+\.\s*/, "")
        .replace(/["*`#]/g, "")
        .replace(/:\s*$/, "")
        .trim();
      if (
        rawTitle.length < 5 ||
        seenTitles.has(rawTitle.toLowerCase()) ||
        /^(overview|summary|conclusion|why|how|key|what|next|note|sources|comparison|route|live research)/i.test(
          rawTitle
        )
      ) {
        continue;
      }
      // Skip the opening top-level title if there are multiple numbered/sub-headings underneath
      if (i === 0 && headingMatches.length >= 3 && !/\d+\./.test(m[0])) {
        continue;
      }
      seenTitles.add(rawTitle.toLowerCase());
      const startIdx = (m.index ?? 0) + m[0].length;
      const nextIdx = headingMatches[i + 1]?.index ?? cleanText.length;
      const sectionBody = cleanText.slice(startIdx, Math.min(nextIdx, startIdx + 500));
      const firstSentence =
        sectionBody
          .replace(/^[\s\-•*]+/gm, "")
          .replace(/\*\*/g, "")
          .split(/\n+/)
          .map((line) => line.trim())
          .find((line) => line.length >= 24 && !line.startsWith("#")) ?? "";
      const summary =
        firstSentence.length > 155
          ? `${firstSentence.slice(0, 152).trimEnd()}...`
          : firstSentence;
      const shortProd = rawTitle
        .replace(/\bfor\s+(?:smallholders?|india|climate resilience|indian farms?|agriculture)\b.*/i, "")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 48);

      choices.push({
        id: `a2ui-auto-${choices.length}-${shortProd.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 20)}`,
        title: rawTitle,
        tag: `Concept ${choices.length + 1}`,
        summary,
        keyAngle: "Click to generate 3D parts, sourcing hubs, and tariff breakdown",
        productName: shortProd || rawTitle.slice(0, 48),
      });
    }
  }

  return { cleanText, choices, directive };
}
