import "dotenv/config";
import path from "node:path";
import express from "express";
import cors from "cors";
import { octoClient } from "./octoClient.js";
import { storage } from "./storage.js";
import {
  JURISDICTION_ATLAS,
  PRODUCT_TEMPLATES,
  searchLocations,
} from "./catalog.js";
import { runMarketAssessment, type ProgressCallback } from "./researchEngine.js";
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
