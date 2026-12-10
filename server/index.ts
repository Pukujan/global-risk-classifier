import dotenv from "dotenv";
dotenv.config({ override: true });
import path from "node:path";
import express from "express";
import cors from "cors";
import { octoClient, getOctoConfig } from "./octoClient.js";
import { storage } from "./storage.js";
import {
  JURISDICTION_ATLAS,
  PRODUCT_TEMPLATES,
  resolveJurisdictionChain,
  searchLocations,
} from "./catalog.js";
import { SEED_REGULATORY_RECORDS } from "./seedPipeline.js";
import { runMarketAssessment, type ProgressCallback } from "./researchEngine.js";
import {
  buildVisualKnowledgeResponse,
  normalizeRouteStops,
} from "./knowledgeGuide.js";
import {
  OFFICIAL_SOURCE_REGISTRY,
  runPrefetchPipeline,
  startPrefetchScheduler,
} from "./prefetchPipeline.js";
import {
  getOntologyRawYaml,
  loadOntologySchema,
} from "../ontology/validator.js";
import type {
  CertificateRecord,
  ChatMessage,
  ChatSession,
  ClarifyingFacts,
  ProductSpec,
} from "./types.js";

const app = express();
app.use(cors());
app.use(express.json({ limit: "2mb" }));

// Active SSE stream subscribers per runId
const streamListeners = new Map<string, Set<express.Response>>();
const runEventsBuffer = new Map<string, Array<{ type: string; data: unknown }>>();

function emitRunEvent(runId: string, type: string, data: unknown): void {
  const buf = runEventsBuffer.get(runId) ?? [];
  buf.push({ type, data });
  runEventsBuffer.set(runId, buf);

  const listeners = streamListeners.get(runId);
  if (!listeners) return;
  const payload = `event: ${type}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const res of listeners) {
    res.write(payload);
  }
}

app.get("/api/health", async (_req, res) => {
  const mode = await storage.getMode();
  const octoHealth = await octoClient.health();
  res.json({
    status: "ok",
    storageBackend: mode,
    octoConfigured: octoClient.hasApiKey,
    vaultConfigured: octoClient.hasVaultGrant,
    octoUpstream: octoHealth.ok ? "connected" : "unreachable",
    workspaceId: octoClient.workspaceId,
  });
});

app.get("/api/locations/search", (req, res) => {
  const q = String(req.query.q ?? "");
  res.json({
    locations: searchLocations(q),
    atlas: JURISDICTION_ATLAS,
  });
});

app.get("/api/traces", async (_req, res) => {
  const [traces, graphStats] = await Promise.all([
    octoClient.listRecentTraces(15),
    octoClient.getGraphStats(),
  ]);
  res.json({ traces, graphStats });
});

app.get("/api/analytics/compliance", (_req, res) => {
  const activeRecords = SEED_REGULATORY_RECORDS.filter(
    (r) => r.kind === "active_law" || r.kind === "regulation"
  );
  const pendingRecords = SEED_REGULATORY_RECORDS.filter(
    (r) => r.kind === "pending_bill"
  );
  const incidentRecords = SEED_REGULATORY_RECORDS.filter(
    (r) => r.kind === "safety_alert"
  );

  const regionOf = (jId: string): "Americas" | "Europe" | "Middle East" | "Asia" => {
    const loc = JURISDICTION_ATLAS.find((j) => j.id === jId);
    if (loc?.region === "europe") return "Europe";
    if (loc?.region === "middle_east") return "Middle East";
    if (loc?.region === "asia") return "Asia";
    return "Americas";
  };

  const regionBuckets: Record<
    string,
    { region: string; rules: number; upcoming: number; incidents: number }
  > = {
    Americas: { region: "Americas", rules: 0, upcoming: 0, incidents: 0 },
    Europe: { region: "Europe", rules: 0, upcoming: 0, incidents: 0 },
    "Middle East": { region: "Middle East", rules: 0, upcoming: 0, incidents: 0 },
    Asia: { region: "Asia", rules: 0, upcoming: 0, incidents: 0 },
  };

  for (const r of activeRecords) regionBuckets[regionOf(r.jurisdictionId)].rules += 1;
  for (const r of pendingRecords) regionBuckets[regionOf(r.jurisdictionId)].upcoming += 1;
  for (const r of incidentRecords) regionBuckets[regionOf(r.jurisdictionId)].incidents += 1;
  // Tracked EU 2027 digital battery passport rollout in Europe
  regionBuckets.Europe.upcoming += 1;

  const byCategory = [
    {
      category: "E-bike",
      count: activeRecords.filter((r) => r.appliesToProductTypes.includes("ebike")).length,
    },
    {
      category: "Battery",
      count: activeRecords.filter((r) =>
        r.appliesToProductTypes.includes("replacement_battery")
      ).length,
    },
    {
      category: "Charger",
      count: activeRecords.filter((r) => r.appliesToProductTypes.includes("charger")).length,
    },
    {
      category: "Chip",
      count: activeRecords.filter((r) =>
        r.appliesToProductTypes.includes("semiconductor")
      ).length,
    },
  ];

  const incidents = incidentRecords.map((r) => ({
    id: r.id,
    title: r.title,
    jurisdictionName: r.jurisdictionName,
    date: r.effectiveDate ?? "2026",
    summary: r.summary,
    sourceTitle: r.sourceTitle,
    sourceUrl: r.sourceUrl,
  }));

  const futureOutlook = [
    ...pendingRecords.map((r) => ({
      id: r.id,
      title: r.title,
      jurisdictionName: r.jurisdictionName,
      timeline: r.statusText ?? "Pending legislation",
      impact: r.summary,
      sourceTitle: r.sourceTitle,
      sourceUrl: r.sourceUrl,
    })),
    {
      id: "eu-2023-1542-passport-2027",
      title: "EU Digital Battery Passport (Regulation 2023/1542)",
      jurisdictionName: "European Union",
      timeline: "Effective Feb 2027",
      impact:
        "Requires QR-linked digital battery passports, carbon-footprint declarations, and supply-chain due diligence for LMT and industrial batteries sold in the EU.",
      sourceTitle: "EUR-Lex · Regulation (EU) 2023/1542",
      sourceUrl: "https://eur-lex.europa.eu/eli/reg/2023/1542/oj",
    },
    {
      id: "bis-ai-chip-tier-updates",
      title: "U.S. BIS & Allied Advanced Compute Export Controls",
      jurisdictionName: "United States / Global",
      timeline: "Ongoing 2026–2027 review",
      impact:
        "Periodic threshold tightening on performance density, HBM bandwidth, and regional transshipment screening for AI accelerators.",
      sourceTitle: "U.S. Bureau of Industry and Security",
      sourceUrl: "https://www.bis.gov/",
    },
  ];

  const activeRulesList = activeRecords.slice(0, 12).map((r) => ({
    id: r.id,
    code: r.requiredStandardCode ?? "LAW",
    title: r.title,
    jurisdictionName: r.jurisdictionName,
    sourceTitle: r.sourceTitle,
    sourceUrl: r.sourceUrl,
  }));

  res.json({
    totals: {
      activeRules: activeRecords.length,
      incidents: incidents.length,
      upcoming: futureOutlook.length,
      reviewedMarkets: JURISDICTION_ATLAS.filter((j) => j.reviewedChecklist).length,
    },
    byRegion: Object.values(regionBuckets),
    byCategory,
    incidents,
    futureOutlook,
    activeRulesList,
  });
});

app.get("/api/analytics/locations", async (_req, res) => {
  const byLocation = JURISDICTION_ATLAS.map((loc) => {
    const chain = new Set(resolveJurisdictionChain(loc.id));
    const records = SEED_REGULATORY_RECORDS.filter(
      (r) =>
        chain.has(r.jurisdictionId) &&
        (r.kind === "active_law" || r.kind === "regulation")
    );
    const locIncidents = SEED_REGULATORY_RECORDS.filter(
      (r) => chain.has(r.jurisdictionId) && r.kind === "safety_alert"
    ).map((r) => ({
      title: r.title,
      date: r.effectiveDate ?? "2026",
      sourceUrl: r.sourceUrl,
    }));
    const locUpcoming = SEED_REGULATORY_RECORDS.filter(
      (r) => chain.has(r.jurisdictionId) && r.kind === "pending_bill"
    ).map((r) => ({
      title: r.title,
      timeline: r.statusText ?? "Pending",
      sourceUrl: r.sourceUrl,
    }));
    if (chain.has("eu")) {
      locUpcoming.push({
        title: "EU Digital Battery Passport",
        timeline: "Feb 2027",
        sourceUrl: "https://eur-lex.europa.eu/eli/reg/2023/1542/oj",
      });
    }

    const categories = {
      ebike: records.filter((r) => r.appliesToProductTypes.includes("ebike")).length,
      battery: records.filter((r) =>
        r.appliesToProductTypes.includes("replacement_battery")
      ).length,
      charger: records.filter((r) => r.appliesToProductTypes.includes("charger")).length,
      chip: records.filter((r) => r.appliesToProductTypes.includes("semiconductor")).length,
    };
    const standards = Array.from(
      new Set(
        records
          .map((r) => r.requiredStandardCode)
          .filter((x): x is string => Boolean(x))
      )
    );
    const sources = records.slice(0, 3).map((r) => ({
      title: r.sourceTitle,
      url: r.sourceUrl,
    }));
    const riskLevel =
      records.length >= 4 || locIncidents.length > 0
        ? "High"
        : records.length >= 2
        ? "Moderate"
        : "Low";
    return {
      id: loc.id,
      name: loc.name,
      code: loc.code,
      region: loc.region,
      reviewedChecklist: loc.reviewedChecklist,
      totalRules: records.length,
      incidentsCount: locIncidents.length,
      upcomingCount: locUpcoming.length,
      riskLevel,
      incidents: locIncidents,
      upcoming: locUpcoming,
      categories,
      standards,
      sources,
    };
  });

  res.json({ locations: byLocation });
});

app.get("/api/ontology", async (_req, res) => {
  const schema = loadOntologySchema();
  const [queue, graphStats, files] = await Promise.all([
    storage.listReviewQueue(),
    octoClient.getGraphStats(),
    octoClient.listFiles(),
  ]);
  const allCandidates = queue.filter((q) => q.itemType === "ontology_candidate");
  const pendingCandidates = allCandidates.filter((q) => q.status === "pending");
  const promotedConcepts = allCandidates.filter((q) => q.status === "approved");
  const effectiveVersion = `1.${promotedConcepts.length}.0`;

  res.json({
    schema: {
      id: schema.id,
      name: schema.name,
      title: schema.title,
      version: schema.version,
      effectiveVersion,
      description: schema.description,
      classes: Object.entries(schema.classes ?? {}).map(([name, def]) => ({
        name,
        description: def.description ?? "",
      })),
      relations: Object.entries(schema.relations ?? {}).map(([name, def]) => ({
        name,
        domain: def.domain,
        range: def.range,
      })),
      enums: schema.enums,
    },
    rawYaml: getOntologyRawYaml(),
    candidates: pendingCandidates,
    promotedConcepts,
    graphStats,
    storedFilesCount: files.length,
    officialSources: OFFICIAL_SOURCE_REGISTRY,
  });
});

app.post("/api/ontology/promote/:id", async (req, res) => {
  const items = await storage.listReviewQueue();
  const target = items.find(
    (i) => i.id === req.params.id && i.itemType === "ontology_candidate"
  );
  if (!target) {
    res.status(404).json({ error: "Ontology candidate not found" });
    return;
  }
  const updated = {
    ...target,
    status: "approved" as const,
    reviewerRole: "policy_owner",
    decisionNote: String(req.body?.note ?? "Promoted to Living Ontology"),
    resolvedAt: new Date().toISOString(),
  };
  await storage.saveReviewItem(updated);
  await storage.recordBiEvent({
    id: `bi-promote-${updated.id}-${Date.now()}`,
    eventType: "review_decision",
    sessionId: null,
    jurisdictionId: updated.jurisdictionId,
    productId: null,
    outcome: "promoted_to_ontology",
    metadata: { title: updated.title },
    createdAt: new Date().toISOString(),
  });
  res.json({ promoted: updated });
});

app.post("/api/pipeline/prefetch", async (req, res) => {
  const jurisdictions = Array.isArray(req.body?.jurisdictions)
    ? (req.body.jurisdictions as string[])
    : undefined;
  const summary = await runPrefetchPipeline(jurisdictions);
  res.json(summary);
});

app.get("/api/sessions", async (_req, res) => {
  const sessions = await storage.listSessions();
  res.json({ sessions });
});

app.post("/api/sessions", async (req, res) => {
  const now = new Date().toISOString();
  const session: ChatSession = {
    id: `sess_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    title: String(req.body?.title ?? "New Compliance Research"),
    mode: req.body?.mode === "reviewer" ? "reviewer" : "guest",
    selectedProduct: req.body?.selectedProduct ?? null,
    facts: {
      isStandalone: true,
      isRefurbished: false,
      salesChannel: "online",
      asOfDate: "2026-12-09",
      knownDestination: true,
      ...(req.body?.facts ?? {}),
    },
    selectedLocations: Array.isArray(req.body?.selectedLocations)
      ? req.body.selectedLocations
      : [],
    createdAt: now,
    updatedAt: now,
  };
  await storage.saveSession(session);
  const welcome: ChatMessage = {
    id: `msg_${Date.now()}_welcome`,
    sessionId: session.id,
    role: "assistant",
    kind: "intake_cards",
    content:
      "Tell me what product you want to sell or ship—or pick/drag one of these starter product cards onto the map on the right.",
    payload: { products: PRODUCT_TEMPLATES },
    createdAt: now,
  };
  await storage.addMessage(welcome);
  res.json({ session, messages: [welcome], certificates: [] });
});

app.get("/api/sessions/:id", async (req, res) => {
  const session = await storage.getSession(req.params.id);
  if (!session) {
    res.status(404).json({ error: "Session not found" });
    return;
  }
  const [messages, certificates] = await Promise.all([
    storage.listMessages(session.id),
    storage.listCertificates(session.id),
  ]);
  res.json({ session, messages, certificates });
});

app.patch("/api/sessions/:id", async (req, res) => {
  const session = await storage.getSession(req.params.id);
  if (!session) {
    res.status(404).json({ error: "Session not found" });
    return;
  }
  const updated: ChatSession = {
    ...session,
    title: req.body?.title ?? session.title,
    mode: req.body?.mode === "reviewer" ? "reviewer" : req.body?.mode === "guest" ? "guest" : session.mode,
    selectedProduct:
      req.body?.selectedProduct !== undefined
        ? req.body.selectedProduct
        : session.selectedProduct,
    facts: req.body?.facts ? { ...session.facts, ...req.body.facts } : session.facts,
    selectedLocations: Array.isArray(req.body?.selectedLocations)
      ? req.body.selectedLocations
      : session.selectedLocations,
    updatedAt: new Date().toISOString(),
  };
  await storage.saveSession(updated);
  res.json({ session: updated });
});

app.post("/api/chat/intake", async (req, res) => {
  const sessionId = String(req.body?.sessionId ?? "");
  const messageText = String(req.body?.text ?? "").trim();
  if (!sessionId || !messageText) {
    res.status(400).json({ error: "sessionId and text are required" });
    return;
  }
  const session = await storage.getSession(sessionId);
  if (!session) {
    res.status(404).json({ error: "Session not found" });
    return;
  }

  const now = new Date().toISOString();
  const userMsg: ChatMessage = {
    id: `msg_${Date.now()}_u`,
    sessionId,
    role: "user",
    kind: "text",
    content: messageText,
    createdAt: now,
  };
  await storage.addMessage(userMsg);

  const lower = messageText.toLowerCase();
  let matchedProduct: ProductSpec | null = null;
  if (
    lower.includes("semiconductor") ||
    lower.includes("chip") ||
    lower.includes("gpu") ||
    lower.includes("wafer") ||
    lower.includes("processor") ||
    /\bic\b/.test(lower)
  ) {
    matchedProduct = {
      id: "prod-semiconductor",
      name: "AI / Advanced Semiconductor Chip",
      type: "semiconductor",
      modelNumber: "CHIP-H200-ADV",
      isStandalone: true,
      salesChannel: session.facts.salesChannel,
    };
  } else if (lower.includes("charger")) {
    matchedProduct = {
      id: "prod-charger",
      name: "E-bike Charger",
      type: "charger",
      modelNumber: "CHG-42V",
      salesChannel: session.facts.salesChannel,
    };
  } else if (lower.includes("battery") || lower.includes("pack")) {
    matchedProduct = {
      id: "prod-battery",
      name: "Replacement Battery",
      type: "replacement_battery",
      modelNumber: "BAT-X100",
      isStandalone: true,
      salesChannel: session.facts.salesChannel,
    };
  } else if (lower.includes("bike") || lower.includes("ebike") || lower.includes("e-bike")) {
    matchedProduct = {
      id: "prod-ebike",
      name: "Complete E-bike",
      type: "ebike",
      modelNumber: "EBK-2026",
      isStandalone: false,
      salesChannel: session.facts.salesChannel,
    };
  } else {
    matchedProduct = {
      id: `prod-custom-${Date.now()}`,
      name: messageText.slice(0, 64),
      type: "custom",
      salesChannel: session.facts.salesChannel,
    };
  }

  const updatedSession: ChatSession = {
    ...session,
    title:
      session.title === "New Compliance Research"
        ? matchedProduct.name
        : session.title,
    selectedProduct: matchedProduct,
    updatedAt: now,
  };
  await storage.saveSession(updatedSession);

  const assistantMsg: ChatMessage = {
    id: `msg_${Date.now()}_a`,
    sessionId,
    role: "assistant",
    kind: "intake_cards",
    content: `Got it—we can evaluate **${matchedProduct.name}**. Pick or drag a product card onto the map on the right, and tell me: are we checking **one jurisdiction** or **comparing several**?`,
    payload: {
      products: PRODUCT_TEMPLATES,
      detectedProduct: matchedProduct,
    },
    createdAt: new Date().toISOString(),
  };
  await storage.addMessage(assistantMsg);

  res.json({ session: updatedSession, userMsg, assistantMsg });
});

app.post("/api/research/run", async (req, res) => {
  const sessionId = String(req.body?.sessionId ?? "");
  const product = req.body?.product as ProductSpec | undefined;
  const facts = req.body?.facts as ClarifyingFacts | undefined;
  const jurisdictionIds = (req.body?.jurisdictionIds as string[] | undefined) ?? [];
  const refresh = Boolean(req.body?.refresh);
  const asyncStream = Boolean(req.body?.asyncStream);

  if (!sessionId || !product) {
    res.status(400).json({ error: "sessionId and product are required" });
    return;
  }

  const normalizedFacts: ClarifyingFacts = {
    isStandalone: product.type === "replacement_battery" ? true : false,
    isRefurbished: false,
    salesChannel: "online",
    asOfDate: "2026-12-09",
    knownDestination: jurisdictionIds.length > 0,
    ...(facts ?? {}),
  };

  const session = await storage.getSession(sessionId);
  if (session) {
    await storage.saveSession({
      ...session,
      selectedProduct: product,
      facts: normalizedFacts,
      selectedLocations: jurisdictionIds,
      title: `${product.name} · ${jurisdictionIds.join(", ").toUpperCase() || "Review"}`,
      updatedAt: new Date().toISOString(),
    });
  }

  if (asyncStream) {
    const preRunId = `run_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    res.json({ runId: preRunId, streaming: true });

    const onProgress: ProgressCallback = (ev) => {
      emitRunEvent(preRunId, "progress", ev);
    };

    runMarketAssessment({
      sessionId,
      product,
      facts: normalizedFacts,
      jurisdictionIds,
      refresh,
      sessionMode: session?.mode ?? "guest",
      onProgress,
    })
      .then(async (result) => {
        const reportMsg: ChatMessage = {
          id: `msg_${Date.now()}_rep`,
          sessionId,
          role: "assistant",
          kind: "report",
          content: `Market readiness report for ${product.name}`,
          payload: result,
          createdAt: new Date().toISOString(),
        };
        await storage.addMessage(reportMsg);
        emitRunEvent(preRunId, "complete", { result, message: reportMsg });
      })
      .catch((err) => {
        emitRunEvent(preRunId, "error", {
          error: err instanceof Error ? err.message : String(err),
        });
      });
    return;
  }

  const result = await runMarketAssessment({
    sessionId,
    product,
    facts: normalizedFacts,
    jurisdictionIds,
    refresh,
    sessionMode: session?.mode ?? "guest",
  });

  const reportMsg: ChatMessage = {
    id: `msg_${Date.now()}_rep`,
    sessionId,
    role: "assistant",
    kind: "report",
    content: `Market readiness report for ${product.name}`,
    payload: result,
    createdAt: new Date().toISOString(),
  };
  await storage.addMessage(reportMsg);

  res.json({ result, message: reportMsg });
});

app.post("/api/chat/ask", async (req, res) => {
  const traceStartMs = Date.now();
  const sessionId = String(req.body?.sessionId ?? "").trim();
  const question = String(req.body?.question ?? "").trim();
  const products = (req.body?.products as ProductSpec[] | undefined) ?? [];
  const normalizedStops = normalizeRouteStops(req.body?.routeStops);
  const facts = (req.body?.facts as ClarifyingFacts | undefined) ?? {
    isStandalone: true,
    isRefurbished: false,
    salesChannel: "online",
    asOfDate: "2026-12-09",
    knownDestination: true,
  };
  const history =
    (req.body?.history as Array<{ role: "user" | "assistant"; content: string }> | undefined) ?? [];
  let reports =
    (req.body?.cachedReports as import("./types.js").MarketAssessmentReport[] | undefined) ?? [];

  if (!question) {
    res.status(400).json({ error: "question is required" });
    return;
  }

  const effectiveIds = normalizedStops.map((s) => s.id);
  const effectiveProducts: ProductSpec[] =
    products.length > 0
      ? products
      : [
          {
            id: "prod-battery",
            name: "Replacement Battery",
            type: "replacement_battery",
            modelNumber: "BAT-X100",
            isStandalone: true,
            salesChannel: facts.salesChannel,
          },
        ];

  const coveredIds = new Set(reports.map((r) => r.jurisdictionId));
  const missingStops = effectiveIds.filter((id) => !coveredIds.has(id));
  if (missingStops.length > 0 || reports.length === 0) {
    const assessTarget = reports.length === 0 ? effectiveIds : missingStops;
    const assessed = await runMarketAssessment({
      sessionId: sessionId || `tmp_${Date.now()}`,
      product: effectiveProducts[0],
      facts,
      jurisdictionIds: assessTarget,
    });
    const merged = new Map(reports.map((r) => [r.jurisdictionId, r]));
    for (const r of assessed.reports) merged.set(r.jurisdictionId, r);
    reports = effectiveIds
      .map((id) => merged.get(id))
      .filter((r): r is import("./types.js").MarketAssessmentReport => Boolean(r));
  }

  const baseline = buildVisualKnowledgeResponse({
    question,
    products: effectiveProducts,
    stops: normalizedStops,
    reports,
    facts,
  });

  const routeRoleContext = baseline.roleStops
    .map((s, idx) => {
      const ruleLines =
        s.rules.length > 0
          ? s.rules
              .map((r) => `  - ${r.title} (${r.code}): ${r.whatItIs} [${r.sourceTitle}]`)
              .join("\n")
          : s.coverage === "unreviewed"
          ? "  - No product-specific retail rules reviewed in our database yet for this place."
          : "  - Standard export/transit handling applies (no domestic retail rules triggered for this role).";
      return `Stop ${idx + 1}: ${s.name} — Role: ${s.roleLabel}\nContext: ${s.summary}\nRelevant rules:\n${ruleLines}`;
    })
    .join("\n\n");

  const systemPrompt = [
    "You are a calm, deeply knowledgeable global trade and product regulations guide.",
    "The user has set up:",
    `- Product(s): ${effectiveProducts.map((p) => p.name).join(", ")}`,
    `- Sales channel: ${facts.salesChannel}, Condition: ${facts.isRefurbished ? "refurbished" : "new"}`,
    "",
    "Stops and their exact roles (respect every role strictly!):",
    routeRoleContext,
    "",
    "How to write your answer:",
    "1. Answer ONLY what the user asked, in warm, calm, well-explained human prose (short readable paragraphs, easy to scan, low cognitive load).",
    "2. Never drop cryptic shorthand or unexplained acronyms (like CCC, LMT, FEFTA, UL 2849, EAR). Whenever you mention a standard or law, explain plainly what it actually regulates in everyday words.",
    "3. Pure knowledge only: NEVER check or ask whether the user already has certificates or licenses, NEVER say 'No verified certificate attached', '0 of X checks verified', or 'Blocking item', and NEVER add unsolicited 'Next steps' or action advice unless the user explicitly asks what to do next.",
    "4. Respect each stop's role strictly: 'Made here' only involves export controls and international shipping safety (not domestic store-shelf laws like China CCC unless they sell locally); 'Transit' only involves bonded transit or strategic-goods transshipment (not local retail rules); 'Sell here' involves local import and retail rules (and if a place isn't reviewed in our database yet, say so honestly while sharing helpful general context).",
    "5. Use conversation history faithfully so follow-up questions go genuinely deeper instead of repeating earlier sentences.",
    "6. Start with one short natural heading (### ...) followed by 2–4 clear, well-paced paragraphs. Keep it human and unhurried.",
  ].join("\n");

  const recentHistory = history.slice(-8).map((m) => ({
    role: m.role,
    content: m.content,
  }));
  const llmMessages = [
    { role: "system", content: systemPrompt },
    ...recentHistory,
    { role: "user", content: question },
  ];

  const cfg = getOctoConfig();
  let answer = "";
  let modelUsed = "grounded-fallback";
  let provider = "deterministic-fallback";

  // 1. Primary: User-requested InferHub Flash chain via Vault
  const inferhubModels = Array.from(
    new Set([
      cfg.chatModel || "cb/deepseek-v4.1-flash-sg",
      "cb/glm-5.3-flash",
      "cb/minimax-m3.1-flash",
      "cb/deepseek-v4.1-flash",
      "alicn/deepseek-v4.1-flash",
      "az/DeepSeek-V4.1-Flash",
    ])
  );

  for (const candidateModel of inferhubModels) {
    try {
      const r = await octoClient.callViaVaultProxy<{
        choices?: Array<{ message?: { content?: string } }>;
      }>({
        itemId: cfg.vaultItemInferHub,
        targetUrl: "https://api.inferhub.dev/v1/chat/completions",
        body: {
          model: candidateModel,
          messages: llmMessages,
          temperature: 0.3,
          max_tokens: 900,
        },
        timeoutMs: 12000,
      });
      const content = r.data?.choices?.[0]?.message?.content?.trim();
      if (r.ok && content) {
        answer = content;
        modelUsed = candidateModel;
        provider = "inferhub-vault";
        break;
      }
    } catch {
      // Try next pool
    }
  }

  // 2. Live LLM Failover: Mistral via Vault
  if (!answer && cfg.vaultItemMistral) {
    try {
      const r = await octoClient.callViaVaultProxy<{
        choices?: Array<{ message?: { content?: string } }>;
      }>({
        itemId: cfg.vaultItemMistral,
        targetUrl: "https://api.mistral.ai/v1/chat/completions",
        body: {
          model: "mistral-small-latest",
          messages: llmMessages,
          temperature: 0.3,
          max_tokens: 900,
        },
        timeoutMs: 14000,
      });
      const content = r.data?.choices?.[0]?.message?.content?.trim();
      if (r.ok && content) {
        answer = content;
        modelUsed = "mistral-small-latest";
        provider = "mistral-vault";
      }
    } catch {
      // Fall through to grounded knowledge prose
    }
  }

  // 3. Grounded knowledge prose fallback if all live AI endpoints time out
  if (!answer) {
    answer = baseline.prose;
  }

  const traceEndMs = Date.now();
  void octoClient.recordOtelSpan({
    name: "chat.ask",
    startTimeMs: traceStartMs,
    endTimeMs: traceEndMs,
    spanKind: "LLM",
    attributes: {
      "llm.model_name": modelUsed,
      "grc.provider": provider,
      "grc.stops": normalizedStops.map((s) => `${s.id}:${s.role}`).join(","),
      "grc.products": effectiveProducts.map((p) => p.name).join(","),
      "input.value": question,
      "output.value": answer.slice(0, 900),
    },
    ok: provider !== "deterministic-fallback",
  });

  if (sessionId) {
    const now = new Date().toISOString();
    await storage.addMessage({
      id: `msg_${Date.now()}_u`,
      sessionId,
      role: "user",
      kind: "text",
      content: question,
      createdAt: now,
    });
    await storage.addMessage({
      id: `msg_${Date.now() + 1}_a`,
      sessionId,
      role: "assistant",
      kind: "text",
      content: answer,
      createdAt: new Date().toISOString(),
    });
  }

  res.json({
    answer,
    visual: baseline.visual,
    roleStops: baseline.roleStops,
    modelUsed,
    provider,
    sources: baseline.sources.slice(0, 6),
    reports,
    normalizedStops,
  });
});

app.get("/api/research/stream/:runId", (req, res) => {
  const { runId } = req.params;
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders();

  const existing = runEventsBuffer.get(runId) ?? [];
  for (const ev of existing) {
    res.write(`event: ${ev.type}\ndata: ${JSON.stringify(ev.data)}\n\n`);
  }

  let set = streamListeners.get(runId);
  if (!set) {
    set = new Set();
    streamListeners.set(runId, set);
  }
  set.add(res);

  req.on("close", () => {
    set?.delete(res);
  });
});

app.post("/api/certificates", async (req, res) => {
  const sessionId = String(req.body?.sessionId ?? "");
  const standard = String(req.body?.standard ?? "").trim();
  const modelNumber = String(req.body?.modelNumber ?? "").trim();
  const issuer = String(req.body?.issuer ?? "UL Solutions").trim();
  const filename = String(req.body?.filename ?? "certificate.pdf").trim();

  if (!sessionId || !standard || !modelNumber) {
    res
      .status(400)
      .json({ error: "sessionId, standard, and modelNumber are required" });
    return;
  }

  const cert: CertificateRecord = {
    id: `cert_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    sessionId,
    standard,
    modelNumber,
    issuer,
    filename,
    verified: true,
    createdAt: new Date().toISOString(),
  };
  await storage.saveCertificate(cert);

  // Also upload a certificate manifest into OctoDB File Storage
  await octoClient.uploadTextFile({
    filename: `${cert.id}-${filename}.json`,
    content: JSON.stringify(cert, null, 2),
    mimeType: "application/json",
  });

  await storage.recordBiEvent({
    id: `bi-cert-${cert.id}`,
    eventType: "certificate_attached",
    sessionId,
    jurisdictionId: null,
    productId: modelNumber,
    outcome: standard,
    metadata: { issuer, filename },
    createdAt: cert.createdAt,
  });

  // Automatically re-evaluate the session's active product & locations if present
  const session = await storage.getSession(sessionId);
  let rerunResult = null;
  let reportMsg = null;
  if (session?.selectedProduct && session.selectedLocations.length > 0) {
    rerunResult = await runMarketAssessment({
      sessionId,
      product: session.selectedProduct,
      facts: session.facts,
      jurisdictionIds: session.selectedLocations,
    });
    const cleared = rerunResult.reports.some((r) => r.status === "ready");
    if (cleared) {
      await storage.recordBiEvent({
        id: `bi-clear-${cert.id}`,
        eventType: "hold_cleared",
        sessionId,
        jurisdictionId: rerunResult.reports.find((r) => r.status === "ready")?.jurisdictionId ?? null,
        productId: session.selectedProduct.id,
        outcome: "ready",
        metadata: { certificateId: cert.id, standard, modelNumber },
        createdAt: new Date().toISOString(),
      });
    }
    reportMsg = {
      id: `msg_${Date.now()}_cert_rep`,
      sessionId,
      role: "assistant" as const,
      kind: "report" as const,
      content: `Re-evaluated after attaching ${standard} certificate (${modelNumber})`,
      payload: rerunResult,
      createdAt: new Date().toISOString(),
    };
    await storage.addMessage(reportMsg);
  }

  res.json({ certificate: cert, rerunResult, message: reportMsg });
});

app.get("/api/review-queue", async (_req, res) => {
  const items = await storage.listReviewQueue();
  res.json({ items });
});

app.post("/api/review-queue/:id/decision", async (req, res) => {
  const items = await storage.listReviewQueue();
  const target = items.find((i) => i.id === req.params.id);
  if (!target) {
    res.status(404).json({ error: "Review item not found" });
    return;
  }
  const decision = req.body?.status === "rejected" ? "rejected" : "approved";
  const reviewerRole = String(req.body?.reviewerRole ?? "policy_owner");
  const decisionNote = String(req.body?.decisionNote ?? "");

  const updated = {
    ...target,
    status: decision as "approved" | "rejected",
    reviewerRole,
    decisionNote,
    resolvedAt: new Date().toISOString(),
  };
  await storage.saveReviewItem(updated);
  await storage.recordBiEvent({
    id: `bi-rev-${updated.id}-${Date.now()}`,
    eventType: "review_decision",
    sessionId: null,
    jurisdictionId: updated.jurisdictionId,
    productId: null,
    outcome: decision,
    metadata: { itemType: updated.itemType, reviewerRole },
    createdAt: new Date().toISOString(),
  });

  res.json({ item: updated });
});

app.get("/api/analytics/summary", async (_req, res) => {
  const [events, queue, sessions] = await Promise.all([
    storage.listBiEvents(),
    storage.listReviewQueue(),
    storage.listSessions(),
  ]);

  const byOutcome: Record<string, number> = {};
  const byMarket: Record<string, number> = {};
  let holdsCleared = 0;
  let certificatesAttached = 0;

  for (const ev of events) {
    if (ev.eventType === "research_run") {
      byOutcome[ev.outcome] = (byOutcome[ev.outcome] ?? 0) + 1;
      if (ev.jurisdictionId) {
        byMarket[ev.jurisdictionId] = (byMarket[ev.jurisdictionId] ?? 0) + 1;
      }
    } else if (ev.eventType === "hold_cleared") {
      holdsCleared += 1;
    } else if (ev.eventType === "certificate_attached") {
      certificatesAttached += 1;
    }
  }

  res.json({
    totalSessions: sessions.length,
    totalResearchRuns: events.filter((e) => e.eventType === "research_run").length,
    certificatesAttached,
    holdsCleared,
    pendingReviewCount: queue.filter((q) => q.status === "pending").length,
    ontologyCandidatesCount: queue.filter(
      (q) => q.itemType === "ontology_candidate" && q.status === "pending"
    ).length,
    byOutcome,
    byMarket,
    recentEvents: events.slice(0, 15),
  });
});

// Serve built frontend in production
const distDir = path.resolve(process.cwd(), "dist");
app.use(express.static(distDir));
app.get("*", (req, res, next) => {
  if (req.path.startsWith("/api")) {
    next();
    return;
  }
  res.sendFile(path.join(distDir, "index.html"), (err) => {
    if (err) next();
  });
});

const port = Number(process.env.PORT ?? 3001);
const isMain = process.argv[1]?.endsWith("server/index.ts") || process.argv[1]?.endsWith("server/index.js");
if (isMain) {
  storage
    .init()
    .then((mode) => {
      startPrefetchScheduler();
      app.listen(port, () => {
        console.log(
          `Global Risk Classifier API listening on http://localhost:${port} (storage: ${mode})`
        );
      });
    })
    .catch((err) => {
      console.error("Startup error:", err);
      process.exit(1);
    });
}

export { app };
