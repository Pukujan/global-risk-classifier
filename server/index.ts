import { workshopAgent } from "./workshopAgent.js";
import {chatRoute,blueprintRoute,fleetBlueprint} from "./fleetModels.js";
import { buildAudienceInstruction, spatialInstructions } from "./spatialPrompt.js";
import dotenv from "dotenv";
dotenv.config({ override: true });
import fs from "node:fs";
import path from "node:path";
import express from "express";
import cors from "cors";
import multer from "multer";
import { octoClient, getOctoConfig } from "./octoClient.js";
import {
  clearSessionDocuments,
  ingestUploadedFiles,
  retrieveRelevantSessionChunks,
} from "./projectIngest.js";
import {
  buildGoldenPacketZip,
  runGoldenVerificationSuite,
  type GoldenSuiteReport,
} from "./goldenBenchmark.js";
import { storage } from "./storage.js";
import {
  getJurisdictionHierarchyLadders,
  JURISDICTION_ATLAS,
  PRODUCT_TEMPLATES,
  resolveJurisdictionChain,
  searchLocations,
} from "./catalog.js";
import {
  SEED_REGULATORY_RECORDS,
  ingestLiveDiscoveryAsync,
} from "./seedPipeline.js";
import {
  extractMultiDomainMetadata,
  getVerifiedPortalForJurisdiction,
  VERIFIED_JURISDICTION_PORTALS,
} from "./verifiedPortals.js";
import {
  V1_MCP_TOOL_DEFINITIONS,
  filterByLicensePolicy,
  isNonCommercialFeedsEnabled,
  normalizeEntityTokens,
  type ApiEnvelope,
  type AssetModality,
  type CausalPropagationPath,
  type CorridorPulseRollup,
  type EffectiveLaneTariff,
  type EntityScreeningHit,
  type FivePillarRiskProfile,
  type RiskPillarKey,
  type RiskPillarMeasure,
  type ScoreDomain,
  type SourceProvenance,
  type V1RegulationsSearchResponse,
  type V1RouteEvaluateRequest,
  type V1RouteEvaluateResponse,
} from "./dataModel.js";
import { runMarketAssessment, type ProgressCallback } from "./researchEngine.js";
import {
  buildBaselineGraphWalkStops,
  buildRoleAwareStops,
  buildVisualKnowledgeResponse,
  formatRagContextBlock,
  inferProductsFromQuestion,
  inferStopsFromQuestion,
  isGenericNonProductName,
  normalizeRouteStops,
  orderStopsForGraphWalk,
  retrieveRerankedRagChunks,
  runColdStartWebLookup,
  type HydratedColdStartSnippet,
} from "./knowledgeGuide.js";
import {
  analyzeSupplyChain,
  analyzeSupplyChainDynamic,
} from "./supplyChainEngine.js";
import {
  detectNavigationIntent,
  extractDirectivesAndChoices,
  resolveAssistantAnswerText,
  streamWithTanStackAI,
  type A2UIChoiceCard,
  type HubTabId,
} from "./tanstackAiStream.js";
import {
  CORE_CHOKEPOINT_IDS,
  fetchFormattedOpenFeed,
  getAllDatasetManifests,
  getCorridorDailyHistory,
  getCorridorEventsForTarget,
  getSanctionsCoverageStatus,
  getTariffBridgeDirectory,
  getTariffBridgeStats,
  getTariffCoverageStatus,
  hydrateCorridorEventsFromGraph,
  OFFICIAL_SOURCE_REGISTRY,
  queryCorridorPulseRollup,
  queryEffectiveLaneTariffs,
  runFullEltCycle,
  runPrefetchPipeline,
  screenEntitiesLocally,
  startEltScheduler,
  startPrefetchScheduler,
  syncCorridorPulse,
  warmUpLiveFeedsOnStartup,
} from "./prefetchPipeline.js";
import {
  autoPromoteVerifiedOntologyCandidates,
  buildModularOntologySummary,
  extractConceptSlug,
  isNoisyGenericConcept,
} from "./ontologyPromotion.js";
import { forecastCorridor30d } from "./feeds/corridorForecaster.js";
import type { CorridorDailyObservation } from "./dataModel.js";
import {
  getOntologyRawYaml,
  loadOntologySchema,
} from "../ontology/validator.js";
import type {
  BiEvent,
  CertificateRecord,
  ChatMessage,
  ChatSession,
  ClarifyingFacts,
  ColdStartSnippet,
  GraphWalkStop,
  MarketAssessmentReport,
  ProductSpec,
  RouteStop,
  RouteStopRole,
} from "./types.js";

const app = express();
app.use(cors());
app.use(express.json({ limit: "2mb" }));

function requireAdminAuth(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction
): void {
  const configured = (process.env.ADMIN_API_TOKEN ?? "").trim();
  if (!configured) {
    res.status(403).json({ error: "Admin mutations are disabled (ADMIN_API_TOKEN not configured)" });
    return;
  }
  const authHeader = String(req.headers.authorization ?? "");
  const bearer = authHeader.toLowerCase().startsWith("bearer ")
    ? authHeader.slice(7).trim()
    : "";
  const headerToken = String(req.headers["x-admin-token"] ?? "").trim();
  const supplied = bearer || headerToken;
  if (!supplied || supplied !== configured) {
    res.status(401).json({ error: "Unauthorized: valid admin token required" });
    return;
  }
  next();
}

app.post("/api/workshop/agent", workshopAgent);

const projectUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 50 * 1024 * 1024, files: 40 },
});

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

app.get("/healthz", (_req, res) => {
  res.json({ ok: true, service: "global-risk-classifier" });
});

app.get("/api/health", async (_req, res) => {
  const mode = await storage.getMode();
  const octoHealth = await octoClient.health();
  const cfg = getOctoConfig();
  res.json({
    status: "ok",
    storageBackend: mode,
    octoConfigured: octoClient.hasApiKey,
    vaultConfigured: octoClient.hasVaultGrant,
    tinyfishConfigured: Boolean(
      cfg.vaultItemTinyFish && (cfg.vaultGrant || cfg.leaseTinyFish)
    ),
    nonCommercialFeedsEnabled: isNonCommercialFeedsEnabled(),
    chatModel: chatRoute,
    blueprintModel: blueprintRoute,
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

const todayIsoDate = (): string => new Date().toISOString().slice(0, 10);

const DEFAULT_FACTS: ClarifyingFacts = {
  isStandalone: true,
  isRefurbished: false,
  salesChannel: "online",
  asOfDate: todayIsoDate(),
  knownDestination: true,
};

const VALID_JURISDICTION_IDS = new Set(JURISDICTION_ATLAS.map((j) => j.id));

function normalizeFactsInput(raw: unknown): ClarifyingFacts {
  if (!raw || typeof raw !== "object") return { ...DEFAULT_FACTS, asOfDate: todayIsoDate() };
  const f = raw as Partial<ClarifyingFacts>;
  return {
    isStandalone: f.isStandalone !== undefined ? f.isStandalone : DEFAULT_FACTS.isStandalone,
    isRefurbished: Boolean(f.isRefurbished),
    salesChannel:
      f.salesChannel === "retail" || f.salesChannel === "b2b" ? f.salesChannel : "online",
    asOfDate: typeof f.asOfDate === "string" && f.asOfDate.trim() ? f.asOfDate : todayIsoDate(),
    knownDestination: f.knownDestination !== undefined ? Boolean(f.knownDestination) : true,
  };
}

function normalizeProductsInput(
  raw: unknown,
  salesChannel: ClarifyingFacts["salesChannel"],
  options?: { allowEmpty?: boolean }
): ProductSpec[] {
  if (Array.isArray(raw) && raw.length > 0) {
    return raw as ProductSpec[];
  }
  if (options?.allowEmpty) {
    return [];
  }
  return [
    {
      id: "prod-battery",
      name: "Replacement Battery",
      type: "replacement_battery",
      modelNumber: "BAT-X100",
      isStandalone: true,
      salesChannel,
    },
  ];
}

function extractJsonObject(raw: string): Record<string, unknown> | null {
  const stripped = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
  try {
    const parsed = JSON.parse(stripped) as unknown;
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  } catch {
    // Try extracting outermost braces
  }
  const start = stripped.indexOf("{");
  const end = stripped.lastIndexOf("}");
  if (start >= 0 && end > start) {
    try {
      const parsed = JSON.parse(stripped.slice(start, end + 1)) as unknown;
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      return null;
    }
  }
  return null;
}

let inferhubCooldownUntilMs = 0;

async function callChatModelChain(params: {
  messages: Array<{ role: "system" | "user" | "assistant"; content: string }>;
  temperature?: number;
  maxTokens?: number;
  inferhubTimeoutMs?: number;
}): Promise<{ content: string; modelUsed: string; provider: string }> {
  const cfg = getOctoConfig();
  const inferhubModels = Array.from(
    new Set([
      cfg.chatModel || "cb/deepseek-v4.1-flash-sg",
      "cb/glm-5.3-flash",
    ])
  );

  // Try fast InferHub models unless in cooldown after recent failure/timeout
  if (cfg.vaultItemInferHub && Date.now() >= inferhubCooldownUntilMs) {
    let allFailed = true;
    for (const candidateModel of inferhubModels) {
      try {
        const r = await octoClient.callViaVaultProxy<{
          choices?: Array<{ message?: { content?: string } }>;
        }>({
          itemId: cfg.vaultItemInferHub,
          targetUrl: "https://api.inferhub.dev/v1/chat/completions",
          body: {
            model: candidateModel,
            messages: params.messages,
            temperature: params.temperature ?? 0.3,
            max_tokens: params.maxTokens ?? 1000,
          },
          timeoutMs: params.inferhubTimeoutMs ?? 3500,
        });
        const content = r.data?.choices?.[0]?.message?.content?.trim();
        if (r.ok && content) {
          allFailed = false;
          return { content, modelUsed: candidateModel, provider: "inferhub-vault" };
        }
      } catch {
        // Try next model
      }
    }
    if (allFailed) {
      inferhubCooldownUntilMs = Date.now() + 3 * 60_000;
    }
  }

  if (cfg.vaultItemMistral) {
    try {
      const r = await octoClient.callViaVaultProxy<{
        choices?: Array<{ message?: { content?: string } }>;
      }>({
        itemId: cfg.vaultItemMistral,
        targetUrl: "https://api.mistral.ai/v1/chat/completions",
        body: {
          model: "mistral-small-latest",
          messages: params.messages,
          temperature: params.temperature ?? 0.3,
          max_tokens: params.maxTokens ?? 1100,
        },
        timeoutMs: 22000,
      });
      const content = r.data?.choices?.[0]?.message?.content?.trim();
      if (r.ok && content) {
        return { content, modelUsed: "mistral-small-latest", provider: "mistral-vault" };
      }
    } catch {
      // Fall through to grounded fallback
    }
  }

  return { content: "", modelUsed: "grounded-fallback", provider: "deterministic-fallback" };
}

interface AnalyticsRecordItem {
  id: string;
  title: string;
  kind: string;
  jurisdictionId: string;
  jurisdictionName: string;
  introducedDate: string | null;
  effectiveDate: string | null;
  statusText: string;
  summary: string;
  sourceTitle: string;
  sourceUrl: string;
  feedKey?: "fedreg" | "cpsc" | "legistar";
  requiredStandardCode: string | null;
  appliesToProductTypes: string[];
  liveSynced: boolean;
}

function sanitizeLiveSource(params: {
  id: string;
  title: string;
  summary: string;
  sourceTitle: string;
  sourceUrl: string;
}): {
  title: string;
  summary: string;
  sourceTitle: string;
  sourceUrl: string;
  feedKey?: "fedreg" | "cpsc" | "legistar";
} {
  let { title, summary, sourceTitle, sourceUrl } = params;
  let feedKey: "fedreg" | "cpsc" | "legistar" | undefined;
  const lowerUrl = sourceUrl.toLowerCase();
  const lowerId = params.id.toLowerCase();

  if (lowerUrl.includes("federalregister.gov/api/") || lowerId.includes("fedreg")) {
    feedKey = "fedreg";
    sourceUrl =
      "https://www.federalregister.gov/documents/search?conditions%5Bterm%5D=lithium-ion+bicycle+battery";
    sourceTitle = "U.S. Federal Register";
  } else if (
    lowerUrl.includes("saferproducts.gov/restwebservices") ||
    lowerId.includes("cpsc-api")
  ) {
    feedKey = "cpsc";
    sourceUrl = "https://www.cpsc.gov/Recalls";
    sourceTitle = "U.S. CPSC Recalls";
  } else if (
    lowerUrl.includes("legistar.com") ||
    lowerUrl.includes("legistar.council.nyc.gov") ||
    lowerId.includes("legistar-api")
  ) {
    feedKey = "legistar";
    sourceUrl = "https://council.nyc.gov/legislation/";
    sourceTitle = "New York City Council Legislation";
  }

  // Replace raw API / "(Live Snapshot)" titles with the real human headline from the feed
  if (/open api|open data feed|\(live snapshot\)/i.test(title)) {
    const firstChunk = summary.split(" · ")[0]?.trim() ?? "";
    if (firstChunk.length >= 20 && firstChunk.length <= 150) {
      title = firstChunk;
    } else {
      title = title
        .replace(/\s*\(Live Snapshot\)/gi, "")
        .replace(/\s*Open (Data Feed|API)/gi, "")
        .trim();
    }
  }

  // Avoid chopping sentences mid-word on stored excerpts
  const cleanSummary = summary.trim();
  if (cleanSummary.length >= 300 && !/[.!?]$/.test(cleanSummary)) {
    const lastPeriod = cleanSummary.lastIndexOf(".");
    if (lastPeriod > 140) {
      summary = cleanSummary.slice(0, lastPeriod + 1);
    } else {
      summary = `${cleanSummary.replace(/\s+\S*$/, "")}...`;
    }
  }

  return { title, summary, sourceTitle, sourceUrl, feedKey };
}

function classifyLiveRecordKind(row: {
  id: string;
  title: string;
  kind: string;
  summary: string;
}): string {
  const rawKind = row.kind || "agency_guidance";
  const lowerId = row.id.toLowerCase();
  const lowerTitle = row.title.toLowerCase();
  const lowerSummary = row.summary.toLowerCase();

  if (
    rawKind === "safety_alert" ||
    lowerId.includes("cpsc-api") ||
    (rawKind === "agency_guidance" &&
      /\brecalls?\b/.test(lowerTitle) &&
      /\brecalls?\b|\bhazard\b|\bfire\b|\bburn\b/.test(lowerSummary))
  ) {
    return "safety_alert";
  }

  if (
    rawKind === "pending_bill" ||
    (rawKind === "agency_guidance" &&
      (lowerId.includes("fedreg") ||
        lowerId.includes("legistar") ||
        /proposed rule|notice of proposed rulemaking|\bbill\b|legislation/.test(
          `${lowerTitle} ${lowerSummary}`
        )))
  ) {
    return "pending_bill";
  }

  return rawKind;
}

function parseProductTypesJson(raw: unknown): string[] {
  if (Array.isArray(raw)) return raw.map(String);
  if (typeof raw === "string" && raw.trim()) {
    try {
      const parsed = JSON.parse(raw) as unknown;
      if (Array.isArray(parsed)) return parsed.map(String);
    } catch {
      // Fall back to default
    }
  }
  return ["ebike", "replacement_battery", "charger"];
}

function extractDateHint(effectiveDate: unknown, summary: string): string {
  const eff = typeof effectiveDate === "string" ? effectiveDate.trim() : "";
  if (eff) return eff;
  const match = summary.match(/\b(20\d{2}-\d{2}-\d{2})\b/);
  return match ? match[1] : "Live";
}

async function loadComplianceCatalogWithLive(): Promise<{
  records: AnalyticsRecordItem[];
  liveSynced: boolean;
  liveCount: number;
}> {
  const seenIds = new Set<string>();
  const seenTitles = new Set<string>();

  const records: AnalyticsRecordItem[] = SEED_REGULATORY_RECORDS.map((r) => {
    seenIds.add(r.id);
    seenTitles.add(r.title.trim().toLowerCase());
    return {
      id: r.id,
      title: r.title,
      kind: r.kind,
      jurisdictionId: r.jurisdictionId,
      jurisdictionName: r.jurisdictionName,
      introducedDate: r.introducedDate ?? null,
      effectiveDate: r.effectiveDate ?? null,
      statusText: r.statusText ?? "",
      summary: r.summary,
      sourceTitle: r.sourceTitle,
      sourceUrl: r.sourceUrl,
      requiredStandardCode: r.requiredStandardCode ?? null,
      appliesToProductTypes: r.appliesToProductTypes,
      liveSynced: false,
    };
  });

  let liveSynced = false;
  let liveCount = 0;

  try {
    const queryPromise = octoClient.queryGraph<{
      key?: string;
      id?: string | null;
      title?: string;
      kind?: string;
      jurisdictionId?: string;
      jurisdictionName?: string;
      introducedDate?: string;
      effectiveDate?: string;
      statusText?: string;
      quarantined?: boolean;
      summary?: string;
      sourceTitle?: string;
      sourceUrl?: string;
      requiredStandardCode?: string;
      appliesToProductTypesJson?: string;
    }>(
      "SELECT key, id, title, kind, jurisdictionId, jurisdictionName, introducedDate, effectiveDate, statusText, summary, sourceTitle, sourceUrl, requiredStandardCode, appliesToProductTypesJson FROM LegalInstrument LIMIT 100",
      "sql",
      "default"
    );

    const res = await Promise.race([
      queryPromise,
      new Promise<{ ok: false; rows: never[] }>((resolve) =>
        setTimeout(() => resolve({ ok: false, rows: [] }), 5000)
      ),
    ]);

    if (res.ok && Array.isArray(res.rows) && res.rows.length > 0) {
      liveSynced = true;
      for (const row of res.rows) {
        const title = String(row.title ?? "").trim();
        const id = String(row.key ?? row.id ?? "").trim() || title.toLowerCase().replace(/[^a-z0-9]+/g, "-");
        const summary = String(row.summary ?? "").trim();
        const statusText = String(row.statusText ?? "").trim();

        if (!id || !title) continue;
        if (
          row.quarantined === true ||
          statusText.toLowerCase().includes("quarantined") ||
          id.startsWith("preview-") ||
          statusText.toLowerCase().includes("unreviewed research preview")
        ) {
          continue;
        }
        if (
          summary.toLowerCase().includes("verify that you're not a robot") ||
          summary.toLowerCase().includes("javascript is disabled")
        ) {
          continue;
        }
        if (seenIds.has(id) || seenTitles.has(title.toLowerCase())) continue;

        seenIds.add(id);
        seenTitles.add(title.toLowerCase());
        liveCount += 1;

        const normalizedKind = classifyLiveRecordKind({
          id,
          title,
          kind: String(row.kind ?? "agency_guidance").trim(),
          summary,
        });

        const cleaned = sanitizeLiveSource({
          id,
          title,
          summary: summary || title,
          sourceTitle: String(row.sourceTitle ?? title).trim(),
          sourceUrl: String(row.sourceUrl ?? "").trim(),
        });
        const cleanedTitleKey = cleaned.title.trim().toLowerCase();
        if (seenTitles.has(cleanedTitleKey)) continue;
        seenTitles.add(cleanedTitleKey);

        records.push({
          id,
          title: cleaned.title,
          kind: normalizedKind,
          jurisdictionId: String(row.jurisdictionId ?? "us").trim() || "us",
          jurisdictionName: String(row.jurisdictionName ?? "United States (Federal)").trim(),
          introducedDate: row.introducedDate ? String(row.introducedDate).trim() || null : null,
          effectiveDate: row.effectiveDate ? String(row.effectiveDate).trim() || null : null,
          statusText: statusText || "Live regulatory feed",
          summary: cleaned.summary,
          sourceTitle: cleaned.sourceTitle,
          sourceUrl: cleaned.sourceUrl,
          feedKey: cleaned.feedKey,
          requiredStandardCode: row.requiredStandardCode ? String(row.requiredStandardCode).trim() || null : null,
          appliesToProductTypes: parseProductTypesJson(row.appliesToProductTypesJson),
          liveSynced: true,
        });
      }
    }
  } catch {
    // Never fail compliance analytics if OctoDB graph is momentarily unavailable
  }

  return { records, liveSynced, liveCount };
}

app.get("/api/analytics/compliance", async (_req, res) => {
  const { records, liveSynced, liveCount } = await loadComplianceCatalogWithLive();

  const dedupeRecords = (items: AnalyticsRecordItem[]): AnalyticsRecordItem[] => {
    const seen = new Set<string>();
    const out: AnalyticsRecordItem[] = [];
    for (const item of items) {
      const k = `${item.jurisdictionId}::${item.title.trim().toLowerCase()}`;
      if (seen.has(k)) continue;
      seen.add(k);
      out.push(item);
    }
    return out;
  };

  const activeRecords = dedupeRecords(
    records.filter((r) => r.kind === "active_law" || r.kind === "regulation")
  );
  const pendingRecords = dedupeRecords(records.filter((r) => r.kind === "pending_bill"));
  const incidentRecords = dedupeRecords(records.filter((r) => r.kind === "safety_alert"));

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

  type ComplianceDomainKey = "safety" | "trade" | "export" | "env";

  const classifyRuleDomains = (r: {
    title: string;
    summary: string;
    requiredStandardCode?: string | null;
    appliesToProductTypes: string[];
  }): ComplianceDomainKey[] => {
    const text = `${r.title} ${r.summary} ${r.requiredStandardCode ?? ""}`.toLowerCase();
    const out = new Set<ComplianceDomainKey>();
    if (
      /\b(safety|ul\s*2|ce\b|ukca|ccc|kc\b|pse|csa|sirim|nom|bis\b|qcvn|cr mark|cmvr|fmtti|fire|thermal|mechanical|conformity|electrical|certification)\b/.test(
        text
      )
    ) {
      out.add("safety");
    }
    if (
      /\b(customs|origin|usmca|cusma|evfta|cptpp|rcep|atiga|immex|tariff|duty|dgft|carm|cbsa|transshipment|anti-circumvention|import licens|foreign trade)\b/.test(
        text
      )
    ) {
      out.add("trade");
    }
    if (
      /\b(export control|strategic|dual-use|semiconductor|bis\b.*export|ear\b|ecju|miti|sta\b|eocn|wassenaar|radio|telecom|ised|mic\b|ict mark|chip|compute)\b/.test(
        text
      ) ||
      r.appliesToProductTypes.includes("semiconductor")
    ) {
      out.add("export");
    }
    if (
      /\b(battery|lithium|un\s*38\.3|epr\b|recycl|triman|passport|carbon|hazmat|environment|packaging|emissions|energy)\b/.test(
        text
      ) ||
      r.appliesToProductTypes.includes("replacement_battery")
    ) {
      out.add("env");
    }
    if (out.size === 0) out.add("safety");
    return Array.from(out);
  };

  const byCategory = [
    {
      key: "safety" as const,
      category: "Safety & Certs",
      count: activeRecords.filter((r) => classifyRuleDomains(r).includes("safety")).length,
    },
    {
      key: "trade" as const,
      category: "Trade & Origin",
      count: activeRecords.filter((r) => classifyRuleDomains(r).includes("trade")).length,
    },
    {
      key: "export" as const,
      category: "Tech & Export",
      count: activeRecords.filter((r) => classifyRuleDomains(r).includes("export")).length,
    },
    {
      key: "env" as const,
      category: "Energy & Env",
      count: activeRecords.filter((r) => classifyRuleDomains(r).includes("env")).length,
    },
  ];

  const orderedIncidents = [
    ...incidentRecords.filter((r) => r.liveSynced),
    ...incidentRecords.filter((r) => !r.liveSynced),
  ];
  const incidents = orderedIncidents.map((r) => ({
    id: r.id,
    title: r.title,
    jurisdictionName: r.jurisdictionName,
    date: extractDateHint(r.effectiveDate, r.summary) || "2026",
    summary: r.summary,
    sourceTitle: r.sourceTitle,
    sourceUrl: r.sourceUrl,
    feedKey: r.feedKey,
    liveSynced: r.liveSynced,
  }));

  const orderedPending = [
    ...pendingRecords.filter((r) => r.liveSynced),
    ...pendingRecords.filter((r) => !r.liveSynced),
  ];
  const futureOutlook = [
    ...orderedPending.map((r) => {
      const dateHint = extractDateHint(r.effectiveDate, r.summary);
      return {
        id: r.id,
        title: r.title,
        jurisdictionName: r.jurisdictionName,
        timeline:
          r.liveSynced && dateHint !== "Live"
            ? `Published ${dateHint}`
            : r.statusText || "Pending legislation",
        impact: r.summary,
        sourceTitle: r.sourceTitle,
        sourceUrl: r.sourceUrl,
        feedKey: r.feedKey,
        liveSynced: r.liveSynced,
      };
    }),
    {
      id: "eu-2023-1542-passport-2027",
      title: "EU Digital Battery Passport (Regulation 2023/1542)",
      jurisdictionName: "European Union",
      timeline: "Effective Feb 2027",
      impact:
        "Requires QR-linked digital battery passports, carbon-footprint declarations, and supply-chain due diligence for LMT and industrial batteries sold in the EU.",
      sourceTitle: "EUR-Lex · Regulation (EU) 2023/1542",
      sourceUrl: "https://eur-lex.europa.eu/eli/reg/2023/1542/oj",
      liveSynced: false,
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
      liveSynced: false,
    },
  ];

  const orderedActive = [
    ...activeRecords.filter((r) => r.liveSynced),
    ...activeRecords.filter((r) => !r.liveSynced),
  ];
  const activeRulesList = orderedActive.slice(0, 100).map((r) => ({
    id: r.id,
    code: r.requiredStandardCode ?? (r.liveSynced ? "LIVE" : "LAW"),
    title: r.title,
    jurisdictionId: r.jurisdictionId,
    jurisdictionName: r.jurisdictionName,
    region: regionOf(r.jurisdictionId),
    productTypes: r.appliesToProductTypes,
    domains: classifyRuleDomains(r),
    effectiveDate: r.effectiveDate ?? r.introducedDate ?? "2026",
    sourceTitle: r.sourceTitle,
    sourceUrl: r.sourceUrl,
    liveSynced: r.liveSynced,
  }));

  // Build real dated history & forecast timeline (2019–2027) from verified effective dates
  const parseYear = (raw: string | null | undefined, fallback: number): number => {
    const match = String(raw ?? "").match(/\b(20\d{2})\b/);
    if (!match) return fallback;
    const yr = Number(match[1]);
    return yr >= 2019 && yr <= 2027 ? yr : yr < 2019 ? 2019 : 2027;
  };

  interface TimelineEvent {
    id: string;
    title: string;
    code: string;
    kind: "rule" | "incident" | "upcoming";
    date: string;
    jurisdictionName: string;
    sourceUrl: string;
  }

  const years = [2019, 2020, 2021, 2022, 2023, 2024, 2025, 2026, 2027];
  const buckets = new Map<
    number,
    {
      newRules: number;
      newBattery: number;
      newChips: number;
      incidents: number;
      upcoming: number;
      events: TimelineEvent[];
    }
  >();
  for (const yr of years) {
    buckets.set(yr, {
      newRules: 0,
      newBattery: 0,
      newChips: 0,
      incidents: 0,
      upcoming: 0,
      events: [],
    });
  }

  for (const r of activeRecords) {
    const rawDate = r.effectiveDate || r.introducedDate || extractDateHint(r.effectiveDate, r.summary);
    const yr = parseYear(rawDate, 2026);
    const b = buckets.get(yr);
    if (!b) continue;
    b.newRules += 1;
    const doms = classifyRuleDomains(r);
    const isTradeOrExport = doms.includes("trade") || doms.includes("export");
    const isSafetyOrEnv = doms.includes("safety") || doms.includes("env");
    if (isTradeOrExport) b.newChips += 1;
    if (isSafetyOrEnv) b.newBattery += 1;
    b.events.push({
      id: r.id,
      title: r.title,
      code: r.requiredStandardCode ?? (r.liveSynced ? "LIVE" : "LAW"),
      kind: "rule",
      date: rawDate && rawDate !== "Live" ? rawDate : String(yr),
      jurisdictionName: r.jurisdictionName,
      sourceUrl: r.sourceUrl,
    });
  }

  for (const inc of incidents) {
    const yr = parseYear(inc.date, 2026);
    const b = buckets.get(yr);
    if (!b) continue;
    b.incidents += 1;
    b.events.push({
      id: inc.id,
      title: inc.title,
      code: "ALERT",
      kind: "incident",
      date: inc.date || String(yr),
      jurisdictionName: inc.jurisdictionName,
      sourceUrl: inc.sourceUrl,
    });
  }

  for (const f of futureOutlook) {
    const yr = f.timeline.includes("2027")
      ? 2027
      : parseYear(f.timeline, 2026);
    const b = buckets.get(yr);
    if (!b) continue;
    b.upcoming += 1;
    b.events.push({
      id: f.id,
      title: f.title,
      code: "UPCOMING",
      kind: "upcoming",
      date: f.timeline,
      jurisdictionName: f.jurisdictionName,
      sourceUrl: f.sourceUrl,
    });
  }

  let runningTotal = 0;
  let runningBattery = 0;
  let runningChips = 0;
  const historyTimeline = years.map((yr) => {
    const b = buckets.get(yr)!;
    runningTotal += b.newRules;
    runningBattery += b.newBattery;
    runningChips += b.newChips;
    const projectedTotal = yr === 2027 ? runningTotal + b.upcoming : runningTotal;
    return {
      year: String(yr),
      isForecast: yr >= 2027,
      newRules: b.newRules,
      cumulativeRules: projectedTotal,
      batteryRules: yr === 2027 ? runningBattery + 1 : runningBattery,
      chipRules: yr === 2027 ? runningChips + 1 : runningChips,
      incidents: b.incidents,
      upcoming: b.upcoming,
      events: b.events,
    };
  });

  // Real user research activity history grouped by date from OctoDB sessions
  let activityHistory: Array<{ date: string; guides: number }> = [];
  try {
    const sessionsList = await Promise.race([
      storage.listSessions(),
      new Promise<ChatSession[]>((resolve) => setTimeout(() => resolve([]), 2500)),
    ]);
    const dayCounts = new Map<string, number>();
    for (const s of sessionsList) {
      const stamp = String(s.updatedAt || s.createdAt || "").slice(0, 10);
      if (/^\d{4}-\d{2}-\d{2}$/.test(stamp)) {
        dayCounts.set(stamp, (dayCounts.get(stamp) ?? 0) + 1);
      }
    }
    activityHistory = Array.from(dayCounts.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(-10)
      .map(([date, guides]) => ({ date: date.slice(5), guides }));
  } catch {
    activityHistory = [];
  }

  res.json({
    totals: {
      activeRules: activeRecords.length,
      incidents: incidents.length,
      upcoming: futureOutlook.length,
      reviewedMarkets: JURISDICTION_ATLAS.filter((j) => j.reviewedChecklist).length,
      liveSynced: liveCount,
    },
    liveSynced,
    liveCount,
    byRegion: Object.values(regionBuckets),
    byCategory,
    historyTimeline,
    activityHistory,
    incidents,
    futureOutlook,
    activeRulesList,
  });
});

app.get("/api/analytics/locations", async (_req, res) => {
  const { records: allRecords, liveSynced, liveCount } = await loadComplianceCatalogWithLive();

  const byLocation = JURISDICTION_ATLAS.map((loc) => {
    const chain = new Set(resolveJurisdictionChain(loc.id));
    const records = allRecords.filter(
      (r) =>
        chain.has(r.jurisdictionId) &&
        (r.kind === "active_law" || r.kind === "regulation")
    );
    const locIncidents = allRecords
      .filter((r) => chain.has(r.jurisdictionId) && r.kind === "safety_alert")
      .map((r) => ({
        title: r.title,
        date: extractDateHint(r.effectiveDate, r.summary) || "2026",
        summary: r.summary,
        sourceTitle: r.sourceTitle,
        sourceUrl: r.sourceUrl,
        liveSynced: r.liveSynced,
      }));
    const locUpcoming = allRecords
      .filter((r) => chain.has(r.jurisdictionId) && r.kind === "pending_bill")
      .map((r) => {
        const dateHint = extractDateHint(r.effectiveDate, r.summary);
        return {
          title: r.title,
          timeline:
            r.liveSynced && dateHint !== "Live"
              ? `Published ${dateHint}`
              : r.statusText || "Pending",
          summary: r.summary,
          sourceTitle: r.sourceTitle,
          sourceUrl: r.sourceUrl,
          liveSynced: r.liveSynced,
        };
      });
    if (chain.has("eu")) {
      locUpcoming.push({
        title: "EU Digital Battery Passport (Regulation 2023/1542)",
        timeline: "Effective Feb 2027",
        summary:
          "Requires QR-linked digital battery passports, carbon-footprint declarations, and supply-chain due diligence for LMT and industrial batteries sold in the EU.",
        sourceTitle: "EUR-Lex · Regulation (EU) 2023/1542",
        sourceUrl: "https://eur-lex.europa.eu/eli/reg/2023/1542/oj",
        liveSynced: false,
      });
    }

    const classifyLocDomains = (r: {
      title: string;
      summary: string;
      requiredStandardCode?: string | null;
      appliesToProductTypes: string[];
    }): Array<"safety" | "trade" | "export" | "env"> => {
      const text = `${r.title} ${r.summary} ${r.requiredStandardCode ?? ""}`.toLowerCase();
      const out = new Set<"safety" | "trade" | "export" | "env">();
      if (
        /\b(safety|ul\s*2|ce\b|ukca|ccc|kc\b|pse|csa|sirim|nom|bis\b|qcvn|cr mark|cmvr|fmtti|fire|thermal|mechanical|conformity|electrical|certification)\b/.test(
          text
        )
      ) {
        out.add("safety");
      }
      if (
        /\b(customs|origin|usmca|cusma|evfta|cptpp|rcep|atiga|immex|tariff|duty|dgft|carm|cbsa|transshipment|anti-circumvention|import licens|foreign trade)\b/.test(
          text
        )
      ) {
        out.add("trade");
      }
      if (
        /\b(export control|strategic|dual-use|semiconductor|bis\b.*export|ear\b|ecju|miti|sta\b|eocn|wassenaar|radio|telecom|ised|mic\b|ict mark|chip|compute)\b/.test(
          text
        ) ||
        r.appliesToProductTypes.includes("semiconductor")
      ) {
        out.add("export");
      }
      if (
        /\b(battery|lithium|un\s*38\.3|epr\b|recycl|triman|passport|carbon|hazmat|environment|packaging|emissions|energy)\b/.test(
          text
        ) ||
        r.appliesToProductTypes.includes("replacement_battery")
      ) {
        out.add("env");
      }
      if (out.size === 0) out.add("safety");
      return Array.from(out);
    };

    const categories = {
      ebike: records.filter((r) => r.appliesToProductTypes.includes("ebike")).length,
      battery: records.filter((r) =>
        r.appliesToProductTypes.includes("replacement_battery")
      ).length,
      charger: records.filter((r) => r.appliesToProductTypes.includes("charger")).length,
      chip: records.filter((r) => r.appliesToProductTypes.includes("semiconductor")).length,
    };
    const domains = {
      safety: records.filter((r) => classifyLocDomains(r).includes("safety")).length,
      trade: records.filter((r) => classifyLocDomains(r).includes("trade")).length,
      export: records.filter((r) => classifyLocDomains(r).includes("export")).length,
      env: records.filter((r) => classifyLocDomains(r).includes("env")).length,
    };
    const standards = Array.from(
      new Set(
        records
          .map((r) => r.requiredStandardCode)
          .filter((x): x is string => Boolean(x))
      )
    );
    const seenUrls = new Set<string>();
    const sources: Array<{ title: string; url: string }> = [];
    for (const r of records) {
      if (r.sourceUrl && !seenUrls.has(r.sourceUrl)) {
        seenUrls.add(r.sourceUrl);
        sources.push({ title: r.sourceTitle, url: r.sourceUrl });
        if (sources.length >= 3) break;
      }
    }
    const locLiveCount =
      records.filter((r) => r.liveSynced).length +
      locIncidents.filter((i) => i.liveSynced).length +
      locUpcoming.filter((u) => u.liveSynced).length;
    const riskLevel =
      records.length >= 4 || locIncidents.length > 0
        ? "High"
        : records.length >= 2
        ? "Moderate"
        : "Low";
    const rules = records.map((r) => ({
      id: r.id,
      code: r.requiredStandardCode ?? (r.liveSynced ? "LIVE" : "LAW"),
      title: r.title,
      summary: r.summary,
      effectiveDate: r.effectiveDate ?? r.introducedDate ?? "Active",
      productTypes: r.appliesToProductTypes,
      domains: classifyLocDomains(r),
      sourceTitle: r.sourceTitle,
      sourceUrl: r.sourceUrl,
    }));

    return {
      id: loc.id,
      name: loc.name,
      code: loc.code,
      region: loc.region,
      reviewedChecklist: loc.reviewedChecklist,
      totalRules: records.length,
      incidentsCount: locIncidents.length,
      upcomingCount: locUpcoming.length,
      liveSynced: locLiveCount > 0,
      liveCount: locLiveCount,
      domains,
      riskLevel,
      rules,
      incidents: locIncidents,
      upcoming: locUpcoming,
      categories,
      standards,
      sources,
    };
  });

  res.json({ locations: byLocation, liveSynced, liveCount });
});

app.get("/api/sources/feed", async (req, res) => {
  const key = String(req.query.key ?? "").trim().toLowerCase();
  if (key !== "fedreg" && key !== "cpsc" && key !== "legistar") {
    return res.status(400).json({ error: "Unknown source feed key" });
  }
  const payload = await fetchFormattedOpenFeed(key);
  res.json(payload);
});

app.get("/api/ontology", async (_req, res) => {
  const schema = loadOntologySchema();
  const [queue, graphStats, files] = await Promise.all([
    storage.listReviewQueue(),
    octoClient.getGraphStats(),
    octoClient.listFiles(),
  ]);
  const allCandidates = queue.filter((q) => q.itemType === "ontology_candidate");
  const cleanCandidates = allCandidates.filter(
    (q) => q.status !== "rejected" && !isNoisyGenericConcept(extractConceptSlug(q))
  );
  const pendingCandidates = cleanCandidates.filter((q) => q.status === "pending");
  const seenPromotedSlugs = new Set<string>();
  const promotedConcepts = cleanCandidates
    .filter((q) => q.status === "approved")
    .sort((a, b) => (b.resolvedAt ?? b.createdAt).localeCompare(a.resolvedAt ?? a.createdAt))
    .filter((q) => {
      const slug = extractConceptSlug(q);
      if (seenPromotedSlugs.has(slug)) return false;
      seenPromotedSlugs.add(slug);
      return true;
    });
  const effectiveVersion = `1.${promotedConcepts.length}.0`;
  const tariffBridgeStats = getTariffBridgeStats();

  const resolveScheduleLabel = (jId: string): string | null => {
    const chain = resolveJurisdictionChain(jId);
    if (chain.includes("us")) {
      return jId === "us" ? "USITC + Ch. 99" : "USITC + Ch. 99 (inherited from US)";
    }
    if (chain.includes("eu")) {
      return jId === "eu" ? "EU TARIC" : "EU TARIC (inherited from EU)";
    }
    if (chain.includes("uk")) {
      return jId === "uk" ? "UK Trade Tariff" : "UK Trade Tariff (inherited from UK)";
    }
    if (chain.includes("in")) return "India CBIC First Schedule";
    return null;
  };

  const directStatutesByJurisdiction = new Map<
    string,
    Array<{
      id: string;
      title: string;
      kind: string;
      sourceUrl: string;
      publisher: string;
      effectiveDate: string | null;
    }>
  >();
  for (const r of SEED_REGULATORY_RECORDS) {
    const jKey = r.jurisdictionId.toLowerCase();
    const list = directStatutesByJurisdiction.get(jKey) ?? [];
    list.push({
      id: r.id,
      title: r.title,
      kind: r.kind,
      sourceUrl: r.sourceUrl,
      publisher: r.publisher,
      effectiveDate: r.effectiveDate ?? null,
    });
    directStatutesByJurisdiction.set(jKey, list);
  }

  const placeNodeMap = new Map<
    string,
    {
      id: string;
      code: string;
      name: string;
      level: string;
      region: string;
      parentId: string | null;
      statuteCount: number;
      inheritedStatuteCount: number;
      tariffSchedule: string | null;
      statutes: Array<{
        id: string;
        title: string;
        kind: string;
        sourceUrl: string;
        publisher: string;
        effectiveDate: string | null;
      }>;
      children: Array<any>;
    }
  >();

  for (const j of JURISDICTION_ATLAS) {
    const chain = resolveJurisdictionChain(j.id);
    const inheritedIds = chain.slice(1);
    const direct = directStatutesByJurisdiction.get(j.id.toLowerCase()) ?? [];
    const inheritedCount = inheritedIds.reduce(
      (acc, pid) => acc + (directStatutesByJurisdiction.get(pid.toLowerCase())?.length ?? 0),
      0
    );
    const normalizedParent =
      j.parentId && !j.parentId.toLowerCase().endsWith("_unreviewed")
        ? j.parentId.toLowerCase()
        : null;
    placeNodeMap.set(j.id.toLowerCase(), {
      id: j.id,
      code: j.code,
      name: j.name,
      level: j.level,
      region: j.region,
      parentId: normalizedParent,
      statuteCount: direct.length,
      inheritedStatuteCount: inheritedCount,
      tariffSchedule: resolveScheduleLabel(j.id),
      statutes: direct,
      children: [],
    });
  }

  // Ensure external parent nodes (UK, Canada) exist as roots for nested cities
  const externalParents: Array<{ id: string; code: string; name: string; region: string }> = [
    { id: "uk", code: "UK", name: "United Kingdom", region: "europe" },
    { id: "ca_country", code: "CA", name: "Canada", region: "americas" },
  ];
  for (const ext of externalParents) {
    if (!placeNodeMap.has(ext.id)) {
      const direct = directStatutesByJurisdiction.get(ext.id) ?? [];
      placeNodeMap.set(ext.id, {
        id: ext.id,
        code: ext.code,
        name: ext.name,
        level: "country",
        region: ext.region,
        parentId: null,
        statuteCount: direct.length,
        inheritedStatuteCount: 0,
        tariffSchedule: resolveScheduleLabel(ext.id),
        statutes: direct,
        children: [],
      });
    }
  }

  const placeTreeRoots: Array<any> = [];
  for (const node of placeNodeMap.values()) {
    if (node.parentId && placeNodeMap.has(node.parentId)) {
      placeNodeMap.get(node.parentId)!.children.push(node);
    } else {
      placeTreeRoots.push(node);
    }
  }

  const sortTree = (nodes: Array<any>) => {
    nodes.sort((a, b) => {
      if (b.children.length !== a.children.length) return b.children.length - a.children.length;
      if (b.statuteCount + b.inheritedStatuteCount !== a.statuteCount + a.inheritedStatuteCount) {
        return (
          b.statuteCount + b.inheritedStatuteCount - (a.statuteCount + a.inheritedStatuteCount)
        );
      }
      return a.name.localeCompare(b.name);
    });
    for (const n of nodes) {
      if (n.children.length > 0) sortTree(n.children);
    }
  };
  sortTree(placeTreeRoots);

  const modularSummary = buildModularOntologySummary(cleanCandidates, schema.version, {
    jurisdictionHierarchy: getJurisdictionHierarchyLadders(),
    bridgedHs6Count: tariffBridgeStats.bridgedHs6Count,
    activeTariffLanesCount: tariffBridgeStats.activeTariffLanesCount,
    tariffByDestination: tariffBridgeStats.byDestination,
    placeTree: placeTreeRoots,
  });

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
    modularSummary,
    graphStats,
    storedFilesCount: files.length,
    officialSources: OFFICIAL_SOURCE_REGISTRY,
  });
});

app.get("/api/ontology/hs6-bridges", (req, res) => {
  const q = typeof req.query.q === "string" ? req.query.q : undefined;
  const destinationId =
    typeof req.query.dest === "string" ? req.query.dest : undefined;
  const limit =
    typeof req.query.limit === "string" ? Number(req.query.limit) : undefined;
  res.json(getTariffBridgeDirectory({ q, destinationId, limit }));
});

app.post("/api/ontology/auto-promote", requireAdminAuth, async (_req, res) => {
  const summary = await autoPromoteVerifiedOntologyCandidates();
  res.json(summary);
});

app.post("/api/ontology/promote/:id", requireAdminAuth, async (req, res) => {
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

app.post("/api/pipeline/prefetch", requireAdminAuth, async (req, res) => {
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
      asOfDate: todayIsoDate(),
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
    selectedProducts: Array.isArray(req.body?.selectedProducts)
      ? req.body.selectedProducts
      : session.selectedProducts,
    facts: req.body?.facts ? { ...session.facts, ...req.body.facts } : session.facts,
    selectedLocations: Array.isArray(req.body?.selectedLocations)
      ? req.body.selectedLocations
      : session.selectedLocations,
    updatedAt: new Date().toISOString(),
  };
  await storage.saveSession(updated);
  res.json({ session: updated });
});

app.delete("/api/sessions/:id", async (req, res) => {
  clearSessionDocuments(req.params.id);
  await storage.deleteSession(req.params.id);
  res.json({ ok: true, id: req.params.id });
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
    asOfDate: todayIsoDate(),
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

async function ensureAssessedReports(params: {
  sessionId?: string;
  products: ProductSpec[];
  stops: RouteStop[];
  facts: ClarifyingFacts;
  cachedReports?: MarketAssessmentReport[];
}): Promise<MarketAssessmentReport[]> {
  if (params.stops.length === 0 || params.products.length === 0) {
    return [];
  }
  const effectiveIds = params.stops.map((s) => s.id);
  let reports = params.cachedReports ?? [];
  const coveredIds = new Set(reports.map((r) => r.jurisdictionId));
  const missingStops = effectiveIds.filter((id) => !coveredIds.has(id));
  if (missingStops.length > 0 || reports.length === 0) {
    const assessTarget = reports.length === 0 ? effectiveIds : missingStops;
    const assessed = await runMarketAssessment({
      sessionId: params.sessionId || `tmp_${Date.now()}`,
      product: params.products[0],
      facts: params.facts,
      jurisdictionIds: assessTarget,
    });
    const merged = new Map(reports.map((r) => [r.jurisdictionId, r]));
    for (const r of assessed.reports) merged.set(r.jurisdictionId, r);
    reports = effectiveIds
      .map((id) => merged.get(id))
      .filter((r): r is MarketAssessmentReport => Boolean(r));
  }
  return reports;
}

function buildRouteRoleContext(
  roleStops: ReturnType<typeof buildRoleAwareStops>,
  options: { omitInternalCodes?: boolean } = {}
): string {
  return roleStops
    .map((s, idx) => {
      const ruleLines =
        s.rules.length > 0
          ? s.rules
              .map((r) =>
                options.omitInternalCodes
                  ? `  - ${r.title}: ${r.whatItIs} [${r.sourceTitle}]`
                  : `  - ${r.title} (${r.code}): ${r.whatItIs} [${r.sourceTitle}]`
              )
              .join("\n")
          : s.coverage === "unreviewed"
          ? "  - No product-specific retail rules reviewed in our database yet for this place."
          : "  - Standard export/transit handling applies (no domestic retail rules triggered for this role).";
      return `Stop ${idx + 1}: ${s.name} — Role: ${s.roleLabel}\nContext: ${s.summary}\nRelevant rules:\n${ruleLines}`;
    })
    .join("\n\n");
}

function sanitizeSpokenText(text: string): string {
  return text
    .replace(/\bUL\s*2849\b/gi, "complete electrical system safety testing")
    .replace(/\bUL\s*2271\b/gi, "standalone lithium-ion battery pack safety testing")
    .replace(/\bUN\s*38\.3\b/gi, "United Nations lithium battery transport safety testing")
    .replace(/\bCE-EU-2023-1542\b/gi, "European Union battery conformity")
    .replace(/\bFR-(?:EPR-TRIMAN|TRIMAN-EPR)\b/gi, "France's consumer recycling label and producer registration")
    .replace(/\bNJ-CLASS-COMPLIANT\b/gi, "New Jersey electric bicycle classification")
    .replace(/\bBIS-ECCN-LICENSE\b/gi, "United States export licensing")
    .replace(/\bNL-CDI-LICENSE\b/gi, "Dutch national semiconductor export licensing")
    .replace(/\bSG-STGC-(?:PERMIT|SEMI)\b/gi, "Singapore strategic goods transit clearance")
    .replace(/\bTW-SHTC-PERMIT\b/gi, "Taiwan strategic high-tech export permitting")
    .replace(/\bJP-FEFTA-PERMIT\b/gi, "Japan security export permitting")
    .replace(/\bEU-DUALUSE-2021-821\b/gi, "European Union dual-use export screening")
    .replace(/\b(?:UAE-EOCN-BIS-LICENSE|SA-CST-BIS-LICENSE)\b/gi, "dual national and United States strategic computing approvals")
    .replace(/\s+/g, " ")
    .trim();
}

app.post("/api/chat/ask", async (req, res) => {
  const traceStartMs = Date.now();
  const sessionId = String(req.body?.sessionId ?? "").trim();
  const question = String(req.body?.question ?? "").trim();
  const baseStops = normalizeRouteStops(req.body?.routeStops, { allowEmpty: true });
  const explainOnly =
    Boolean(req.body?.explainOnly) || /^explain\s+["“]/i.test(question);
  const { stops: normalizedStops, inferred: stopsInferred } = explainOnly
    ? { stops: baseStops, inferred: false }
    : inferStopsFromQuestion(question, baseStops);
  const facts = normalizeFactsInput(req.body?.facts);
  const history =
    (req.body?.history as Array<{ role: "user" | "assistant"; content: string }> | undefined) ?? [];
  const cachedReports =
    (req.body?.cachedReports as MarketAssessmentReport[] | undefined) ?? [];

  if (!question) {
    res.status(400).json({ error: "question is required" });
    return;
  }

  const baseProducts = normalizeProductsInput(req.body?.products, facts.salesChannel, {
    allowEmpty: true,
  });
  const { products: effectiveProducts, inferred: productsInferred } =
    inferProductsFromQuestion(question, baseProducts, facts.salesChannel, {
      explainOnly,
    });
  const reports = await ensureAssessedReports({
    sessionId,
    products: effectiveProducts,
    stops: normalizedStops,
    facts,
    cachedReports,
  });

  const preliminaryBaseline = buildVisualKnowledgeResponse({
    question,
    products: effectiveProducts,
    stops: normalizedStops,
    reports,
    facts,
  });

  const hasCustomProduct = effectiveProducts.some((p) => p.type === "custom");
  const hasUnreviewedStop =
    preliminaryBaseline.roleStops.some((s) => s.coverage === "unreviewed") ||
    normalizedStops.some((s) => !JURISDICTION_ATLAS.find((j) => j.id === s.id)?.reviewedChecklist);

  const ragResult = await retrieveRerankedRagChunks({
    question,
    products: effectiveProducts,
    stops: normalizedStops,
  });
  const liveSnippets: HydratedColdStartSnippet[] =
    hasCustomProduct || hasUnreviewedStop || ragResult.chunks.length === 0
      ? await runColdStartWebLookup({
          products: effectiveProducts,
          roleStops: preliminaryBaseline.roleStops,
          question,
        })
      : [];
  const liveWebUsed = liveSnippets.length > 0;
  const ragUsed = ragResult.ragUsed;
  const ragChunks = ragResult.chunks;

  if (liveWebUsed) {
    for (const snip of liveSnippets) {
      if (!snip.verifiedOfficial || !snip.url) continue;
      const jId = snip.jurisdictionId || normalizedStops[0]?.id || "us";
      const portal = getVerifiedPortalForJurisdiction(jId);
      ingestLiveDiscoveryAsync({
        title: snip.title,
        url: snip.url,
        fullText: snip.fullText || snip.snippet,
        jurisdictionId: jId,
        jurisdictionName: portal?.name ?? jId.toUpperCase(),
        productType: effectiveProducts[0]?.type || "custom",
        publisher: portal?.primaryAgencies[0] ?? "Official Government Portal",
      });
    }
  }

  const baseline =
    liveWebUsed || ragUsed
      ? buildVisualKnowledgeResponse({
          question,
          products: effectiveProducts,
          stops: normalizedStops,
          reports,
          facts,
          liveSnippets,
          ragChunks,
        })
      : preliminaryBaseline;

  const routeRoleContext = buildRouteRoleContext(baseline.roleStops);
  const supplyChain = analyzeSupplyChain({
    products: effectiveProducts,
    stops: normalizedStops,
  });
  const supplyChainContextBlock = [
    "",
    "[Structured Upstream Supply Chain & Assembly Hub Data]",
    `Key reality: ${supplyChain.recommendedSummary}`,
    "Upstream components:",
    ...supplyChain.components.map(
      (c) =>
        `- ${c.component}: primarily from ${c.primaryOriginName} (alt: ${c.alternateOriginName}). ${c.tariffNote}. ${c.logisticsNote}.`
    ),
    "Assembly hub comparison (overall score, estimated tariff %, transit days to destination, 5-pillar trade/legal/ESG/geopolitical tradeoffs):",
    ...supplyChain.hubComparisons.map((h) => {
      const days = h.transitDaysToDestination ?? h.transitDaysToUs;
      const destLabel = h.destinationName ?? "destination";
      const extras = [h.legalNotes, h.esgNotes, h.geopoliticalNotes].filter(Boolean).join(" | ");
      return `- ${h.name}: score ${h.overallScore}/100, ~${h.estimatedTariffPct}% tariff, ~${days} days transit to ${destLabel}. ${h.tradeoff}${extras ? ` [5-Pillar: ${extras}]` : ""}`;
    }),
  ].join("\n");

  const ragContextBlock = formatRagContextBlock(ragChunks);

  const liveWebContextBlock = liveWebUsed
    ? [
        "",
        "[Live web preview]",
        "Freshly fetched official source snippets for this custom product or unreviewed stop (cite cleanly as preliminary context without overstating formal approval):",
        ...liveSnippets.map(
          (s, idx) => `${idx + 1}. ${s.title} (${s.url}) — ${s.snippet}`
        ),
      ].join("\n")
    : "";

  const audienceMode: "friendly" | "technical" =
    req.body?.audienceMode === "technical" ? "technical" : "friendly";
  const systemPrompt = [
    "You are a calm, deeply knowledgeable global trade and product regulations guide.",
    buildAudienceInstruction(audienceMode),
    "The user has set up:",
    `- Product(s): ${effectiveProducts.map((p) => p.name).join(", ")}`,
    `- Sales channel: ${facts.salesChannel}, Condition: ${facts.isRefurbished ? "refurbished" : "new"}`,
    "",
    "Stops and their exact roles (respect every role strictly!):",
    routeRoleContext,
    supplyChainContextBlock,
    ragContextBlock,
    liveWebContextBlock,
    "",
    "How to write your answer:",
    "1. Answer ONLY what the user asked, in warm, calm, well-explained human prose (short readable paragraphs, easy to scan, low cognitive load).",
    "2. Never drop cryptic shorthand or unexplained acronyms (like CCC, LMT, FEFTA, UL 2849, EAR). Whenever you mention a standard or law, explain plainly what it actually regulates in everyday words.",
    "3. Pure knowledge only: NEVER check or ask whether the user already has certificates or licenses, NEVER say 'No verified certificate attached', '0 of X checks verified', or 'Blocking item', and NEVER add unsolicited 'Next steps' or action advice unless the user explicitly asks what to do next.",
    "4. Respect all 5 stop roles strictly: 'Source / Made here' = export/shipping only; 'Assemble here' = sub-assembly imports & workshop commissioning; 'Transit' = bonded transit only; 'Use / Operate here' = capital equipment import duties & industrial operating permits (NOT retail sales); 'Sell here' = local import and retail rules.",
    "5. Use conversation history faithfully so follow-up questions go genuinely deeper instead of repeating earlier sentences.",
    "6. If the user asks where to assemble, manufacture, or optimize cost/tariffs, compare concrete, realistic manufacturing hubs (such as Vietnam, Mexico, Malaysia, Taiwan, India, Japan, or China) and explain the tariff, export-control, and logistics trade-offs plainly.",
    "7. Start with one short natural heading (### ...) followed by 2–4 clear, well-paced paragraphs. Keep it human and unhurried.",
    "8. Strict source & estimate honesty: Whenever you mention prices, profit margins, market sizes, company revenues, or unverified rules/tariffs not explicitly shown above, label them UP FRONT as rough background estimates from general knowledge. NEVER claim suppliers or certificates were 'screened' or 'verified' unless uploaded supplier/certificate data was checked. NEVER output raw ```mermaid blocks or ASCII flowcharts.",
    explainOnly
      ? `9. EXPLAIN-ONLY MODE: The user clicked a database notice to understand what it says. Explain it in plain English and clearly note whether it applies to their active setup (${effectiveProducts.map((p) => p.name).join(", ") || "no product selected yet"}). Do NOT switch their product or stops.`
      : "9. CRITICAL: Always answer the user's ACTUAL question first. NEVER hijack an unrelated product (such as solar or plastic recycling) to e-bikes.",
    explainOnly
      ? ""
      : '10. If updating workspace state/navigation/route roles ("origin"|"assemble"|"transit"|"use"|"sell"), append ONE single-line JSON block at the very bottom: [[WORKSPACE_ACTION: {"product":"optional","products":["optional Exact Machine 1","optional Exact Machine 2"],"stops":[{"id":"<origin_id>","role":"origin"},{"id":"<dest_id>","role":"use"}],"switchWorkspace":"optional globe|blueprint|graph|analytics|vr","hubTab":"optional overview|suppliers|tariffs|rulings|logistics|uploads|benchmarks","surfaceMode":"optional friendly|technical","openReportExport":false,"startWalk":false}]]. Omit unchanged fields and NEVER invent an unmentioned destination like New Jersey or emit generic names like "Machinery" or "Regulations".',
  ]
    .filter((line) => line !== "")
    .join("\n");

  const recentHistory = history.slice(-8).map((m) => ({
    role: m.role,
    content: m.content,
  }));
  const llmMessages = [
    { role: "system" as const, content: systemPrompt },
    ...recentHistory,
    { role: "user" as const, content: question },
  ];

  const llmRes = await callChatModelChain({
    messages: llmMessages,
    temperature: 0.3,
    maxTokens: 1100,
  });

  // Parse and strip optional [[UI_CONTEXT:...]] and [[A2UI_CHOICES:...]] directives returned by the live AI
  const validAtlasIds = new Set(JURISDICTION_ATLAS.map((j) => j.id));
  const parsedMeta = extractDirectivesAndChoices(llmRes.content, validAtlasIds);
  let finalNormalizedStops = normalizedStops;
  let finalStopsInferred = stopsInferred;
  let finalProducts = effectiveProducts;
  let finalProductsInferred = productsInferred;
  let rawAnswer = parsedMeta.cleanText;
  const a2uiChoices: A2UIChoiceCard[] = parsedMeta.choices;

  const askDirectiveProductNames = (
    parsedMeta.directive.products?.length
      ? parsedMeta.directive.products
      : parsedMeta.directive.product
      ? [parsedMeta.directive.product]
      : []
  ).filter((name) => !isGenericNonProductName(name));
  if (!explainOnly && askDirectiveProductNames.length > 0) {
    finalProducts = askDirectiveProductNames.map((cleanName) => ({
      id: `prod-custom-${cleanName.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
      name: cleanName,
      type: "custom",
      isStandalone: true,
      salesChannel: facts.salesChannel,
    }));
    finalProductsInferred = true;
  }
  if (!explainOnly && parsedMeta.directive.stops && parsedMeta.directive.stops.length >= 1) {
    finalNormalizedStops = parsedMeta.directive.stops;
    finalStopsInferred = true;
  }

  // Never dump an unrelated customs stub for open-ended strategy/innovation or custom topics if live AI is unreachable
  const isReviewedCoreQuestion =
    !hasCustomProduct &&
    /\b(e-?bike|battery|batteries|charger|chip|semiconductor|ul\s*2849|ul\s*2271|ccc|un\s*38\.3)\b/i.test(
      question
    );
  const answer = resolveAssistantAnswerText(
    parsedMeta,
    isReviewedCoreQuestion
      ? baseline.prose
      : "### Live research model is momentarily unreachable\n\nI couldn't reach the live research model just now to answer your question in depth. Try sending your question again in a moment, or check that your Octo Vault working passes are active."
  );
  const modelUsed = llmRes.modelUsed;
  const provider = llmRes.provider;

  const finalBaseline =
    finalStopsInferred !== stopsInferred || finalProductsInferred !== productsInferred
      ? buildVisualKnowledgeResponse({
          question,
          products: finalProducts,
          stops: finalNormalizedStops,
          reports,
          facts,
          liveSnippets,
          ragChunks,
        })
      : baseline;
  const finalSupplyChain =
    finalProducts.length > 0
      ? finalStopsInferred !== stopsInferred || finalProductsInferred !== productsInferred
        ? analyzeSupplyChain({ products: finalProducts, stops: finalNormalizedStops })
        : supplyChain
      : null;

  const traceEndMs = Date.now();
  void octoClient.recordOtelSpan({
    name: "chat.ask",
    startTimeMs: traceStartMs,
    endTimeMs: traceEndMs,
    spanKind: "LLM",
    attributes: {
      "llm.model_name": modelUsed,
      "grc.provider": provider,
      "grc.live_web_used": String(liveWebUsed),
      "grc.rag_used": String(ragUsed),
      "grc.rag_reranked": String(ragResult.reranked),
      "grc.rag_matches": String(ragChunks.length),
      "grc.stops": finalNormalizedStops.map((s) => `${s.id}:${s.role}`).join(","),
      "grc.products": finalProducts.map((p) => p.name).join(","),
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
    const existingSession = await storage.getSession(sessionId);
    if (existingSession) {
      const genericTitle = /^(new guide|complete e-bike|untitled session)$/i.test(
        existingSession.title.trim()
      );
      const cleanTitle =
        question.length > 54 ? `${question.slice(0, 51).trim()}...` : question;
      await storage.saveSession({
        ...existingSession,
        title: genericTitle ? cleanTitle : existingSession.title,
        selectedProduct: finalProducts[0] ?? existingSession.selectedProduct,
        selectedProducts: finalProducts.length > 0 ? finalProducts : existingSession.selectedProducts,
        selectedLocations: finalNormalizedStops.map((s) => s.id),
        updatedAt: new Date().toISOString(),
      });
    }
  }

  let focusLocationId: string | null | undefined = undefined;
  if (finalStopsInferred) {
    focusLocationId =
      finalNormalizedStops.length === 1 ? finalNormalizedStops[0].id : null;
  } else {
    const qLower = question.toLowerCase();
    const mentionedInRoute = finalNormalizedStops.filter((s) => {
      const loc = JURISDICTION_ATLAS.find((j) => j.id === s.id);
      if (!loc) return false;
      const shortName = loc.name.split(",")[0].toLowerCase();
      return (
        qLower.includes(shortName) ||
        (loc.id === "nyc" && /\bnyc\b|new york/.test(qLower)) ||
        (loc.id === "ae" && /\buae\b|emirates|dubai/.test(qLower))
      );
    });
    if (mentionedInRoute.length === 1) {
      focusLocationId = mentionedInRoute[0].id;
    }
  }

  const explicitNav = detectNavigationIntent(question, history);
  const uiActions: {
    setStops?: RouteStop[];
    setProducts?: ProductSpec[];
    focusLocationId?: string | null;
    switchWorkspace?: "globe" | "blueprint" | "graph" | "analytics";
    hubTab?: HubTabId;
    surfaceMode?: "friendly" | "technical";
    openVrRoom?: boolean;
    openReportExport?: boolean;
    startWalk?: boolean;
  } = {};
  if (!explainOnly && finalStopsInferred) {
    uiActions.setStops = finalNormalizedStops;
  }
  if (!explainOnly && finalProductsInferred) {
    uiActions.setProducts = finalProducts;
  }
  if (!explainOnly && (parsedMeta.directive.focusLocationId !== undefined || focusLocationId !== undefined)) {
    uiActions.focusLocationId = parsedMeta.directive.focusLocationId ?? focusLocationId;
  }
  const targetWorkspace = explicitNav.switchWorkspace ?? parsedMeta.directive.switchWorkspace;
  const targetHubTab =
    targetWorkspace && targetWorkspace !== "analytics"
      ? undefined
      : explicitNav.hubTab ?? parsedMeta.directive.hubTab;
  const targetSurface = explicitNav.surfaceMode ?? parsedMeta.directive.surfaceMode;
  const targetVr = explicitNav.openVrRoom ?? parsedMeta.directive.openVrRoom;
  const targetPdf = explicitNav.openReportExport ?? parsedMeta.directive.openReportExport;
  const targetWalk = explicitNav.startWalk ?? parsedMeta.directive.startWalk;
  if (targetWorkspace) uiActions.switchWorkspace = targetWorkspace;
  if (targetHubTab) uiActions.hubTab = targetHubTab;
  if (targetSurface) uiActions.surfaceMode = targetSurface;
  if (targetVr) uiActions.openVrRoom = true;
  if (targetPdf) uiActions.openReportExport = true;
  if (targetWalk) uiActions.startWalk = true;

  res.json({
    answer,
    visual: finalBaseline.visual,
    roleStops: finalBaseline.roleStops,
    modelUsed,
    provider,
    liveWebUsed,
    ragUsed,
    ragReranked: ragResult.reranked,
    ragMatchesCount: ragChunks.length,
    ragChunks,
    sources: finalBaseline.sources.slice(0, 6),
    reports,
    normalizedStops: finalNormalizedStops,
    stopsInferred: finalStopsInferred,
    productsInferred: finalProductsInferred,
    effectiveProducts: finalProducts,
    supplyChain: finalSupplyChain,
    choices: a2uiChoices,
    agentUi: parsedMeta.agentUi ?? null,
    uiActions,
  });
});

/**
 * TanStack AI Live Streaming Chat + AG-UI Shared Spatial State + Google A2UI Interactive Choice Cards
 */
app.post("/api/chat/stream", async (req, res) => {
  const traceStartMs = Date.now();
  const sessionId = String(req.body?.sessionId ?? "").trim();
  const question = String(req.body?.question ?? "").trim();
  const explainOnly =
    Boolean(req.body?.explainOnly) || /^explain\s+["“]/i.test(question);
  const baseStops = normalizeRouteStops(req.body?.routeStops, { allowEmpty: true });
  const { stops: normalizedStops, inferred: stopsInferred } = explainOnly
    ? { stops: baseStops, inferred: false }
    : inferStopsFromQuestion(question, baseStops);
  const facts = normalizeFactsInput(req.body?.facts);
  const history =
    (req.body?.history as Array<{ role: "user" | "assistant"; content: string }> | undefined) ?? [];
  const cachedReports =
    (req.body?.cachedReports as MarketAssessmentReport[] | undefined) ?? [];
  const spatialState = (req.body?.spatialState ?? {}) as {
    workspace?: string;
    overviewOpen?: boolean;
    hubOverrides?: Record<string, { hubName?: string; tariffPct?: number }>;
  };

  if (!question) {
    res.status(400).json({ error: "question is required" });
    return;
  }

  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no");
  res.flushHeaders?.();

  const sendEvent = (event: string, data: unknown) => {
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };

  const baseProducts = normalizeProductsInput(req.body?.products, facts.salesChannel, {
    allowEmpty: true,
  });
  const { products: effectiveProducts, inferred: productsInferred } =
    inferProductsFromQuestion(question, baseProducts, facts.salesChannel, {
      explainOnly,
    });

  const reports = await ensureAssessedReports({
    sessionId,
    products: effectiveProducts,
    stops: normalizedStops,
    facts,
    cachedReports,
  });
  const preliminaryBaseline = buildVisualKnowledgeResponse({
    question,
    products: effectiveProducts,
    stops: normalizedStops,
    reports,
    facts,
  });

  const hasCustomProduct = effectiveProducts.some((p) => p.type === "custom");
  const hasUnreviewedStop =
    preliminaryBaseline.roleStops.some((s) => s.coverage === "unreviewed") ||
    normalizedStops.some(
      (s) => !JURISDICTION_ATLAS.find((j) => j.id === s.id)?.reviewedChecklist
    );

  // Send immediate inferred context so the UI updates product, route & all 3D stations right away!
  sendEvent("meta", {
    roleStops: preliminaryBaseline.roleStops,
    effectiveProducts,
    normalizedStops,
    productsInferred,
    stopsInferred,
  });

  const ragResult = await retrieveRerankedRagChunks({
    question,
    products: effectiveProducts,
    stops: normalizedStops,
  });
  const liveSnippets: HydratedColdStartSnippet[] =
    hasCustomProduct || hasUnreviewedStop || ragResult.chunks.length === 0
      ? await runColdStartWebLookup({
          products: effectiveProducts,
          roleStops: preliminaryBaseline.roleStops,
          question,
        })
      : [];
  const liveWebUsed = liveSnippets.length > 0;
  const ragUsed = ragResult.ragUsed;
  const ragChunks = ragResult.chunks;

  if (liveWebUsed) {
    for (const snip of liveSnippets) {
      if (!snip.verifiedOfficial || !snip.url) continue;
      const jId = snip.jurisdictionId || normalizedStops[0]?.id || "us";
      const portal = getVerifiedPortalForJurisdiction(jId);
      ingestLiveDiscoveryAsync({
        title: snip.title,
        url: snip.url,
        fullText: snip.fullText || snip.snippet,
        jurisdictionId: jId,
        jurisdictionName: portal?.name ?? jId.toUpperCase(),
        productType: effectiveProducts[0]?.type || "custom",
        publisher: portal?.primaryAgencies[0] ?? "Official Government Portal",
      });
    }
  }

  const baseline =
    liveWebUsed || ragUsed
      ? buildVisualKnowledgeResponse({
          question,
          products: effectiveProducts,
          stops: normalizedStops,
          reports,
          facts,
          liveSnippets,
          ragChunks,
        })
      : preliminaryBaseline;

  const routeRoleContext = buildRouteRoleContext(baseline.roleStops);
  const supplyChain =
    effectiveProducts.length > 0
      ? analyzeSupplyChain({
          products: effectiveProducts,
          stops: normalizedStops,
        })
      : null;

  const overrideSummary = spatialState.hubOverrides
    ? Object.entries(spatialState.hubOverrides)
        .map(([k, v]) => `${k} -> ${v.hubName ?? "Custom"} (~${v.tariffPct ?? 8}%)`)
        .join(", ")
    : "";

  const documentContext =
    typeof req.body?.documentContext === "string"
      ? req.body.documentContext.trim().slice(0, 24_000)
      : "";
  const retrievedDocChunks = sessionId
    ? retrieveRelevantSessionChunks(sessionId, question, {
        maxChunks: 5,
        maxChars: 14_000,
      })
    : [];
  const retrievedDocBlock =
    retrievedDocChunks.length > 0
      ? [
          "Verbatim passages retrieved from the user's uploaded documents (always cite the filename and page/sheet number when referencing these facts):",
          ...retrievedDocChunks.map((chunk) => {
            const loc = chunk.pageNumber
              ? `Page ${chunk.pageNumber}`
              : chunk.sheetName
              ? `Sheet ${chunk.sheetName}`
              : "Document";
            return `[Source: ${chunk.fileName} · ${loc}]\n${chunk.excerpt}`;
          }),
        ].join("\n\n")
      : "";
  const hasUploadedDocs = Boolean(documentContext || retrievedDocBlock);

  const audienceMode: "friendly" | "technical" =
    req.body?.audienceMode === "technical" ? "technical" : "friendly";
  const ragContextBlock = formatRagContextBlock(ragChunks);

  const systemPrompt = [
    "You are a deeply knowledgeable global trade, hardware innovation, supply-chain strategy, and product regulations advisor inside a live 3D VR workspace.",
    buildAudienceInstruction(audienceMode),
    `Active workspace state: screen=${spatialState.overviewOpen ? "360_vr_room" : spatialState.workspace ?? "globe"}, product=${effectiveProducts.length > 0 ? effectiveProducts.map((p) => p.name).join(", ") : "none yet — if suggesting an example, label it clearly as a starting example assumed (not your confirmed setup yet)"}, uploadedFilesAttached=${hasUploadedDocs ? "yes" : "no (NO suppliers or certificates uploaded — NEVER claim suppliers or certs were screened)"}, sales=${facts.salesChannel}${overrideSummary ? `, user live hub swaps=[${overrideSummary}]` : ""}.`,
    "",
    documentContext
      ? `Uploaded user project files (ground your answers in these real details):\n${documentContext}\n`
      : "",
    retrievedDocBlock ? `${retrievedDocBlock}\n` : "",
    "Route stops and roles:",
    routeRoleContext || "None yet — infer countries/hubs directly from the user's question.",
    "",
    supplyChain?.recommendedSummary
      ? `Upstream supply summary: ${supplyChain.recommendedSummary}`
      : "",
    ragContextBlock,
    liveWebUsed
      ? `Live web snippets:\n${liveSnippets.map((s, i) => `${i + 1}. ${s.title} (${s.url}) — ${s.snippet}`).join("\n")}`
      : "",
    "",
    explainOnly
      ? `[Explain Notice Only — DO NOT change workspace product or stops] The user clicked a local notice to ask what it means in plain English. Explain clearly what it regulates AND state honestly whether or not it applies to their active setup (${effectiveProducts.length > 0 ? effectiveProducts.map((p) => p.name).join(", ") : "their general project"}). NEVER emit "product" or "stops" in [[WORKSPACE_ACTION:...]].`
      : "",
    ...spatialInstructions,
  ]
    .filter(Boolean)
    .join("\n");

  const recentHistory = history.slice(-8).map((m) => ({
    role: m.role,
    content: m.content,
  }));

  const streamAnswer = (fleetModel?: string) => streamWithTanStackAI({
    fleetModel,
    systemPrompt,
    messages: [...recentHistory, { role: "user", content: question }],
    temperature: 0.35,
    maxTokens: 2200,
    onDelta: (delta) => {
      sendEvent("delta", { delta });
    },
  });

  let streamed = await streamAnswer(chatRoute || undefined);
  if (chatRoute && !streamed.fullText.trim()) streamed = await streamAnswer();

  const validAtlasIds = new Set(JURISDICTION_ATLAS.map((j) => j.id));
  const parsedDirectives = extractDirectivesAndChoices(streamed.fullText, validAtlasIds);

  let finalNormalizedStops = normalizedStops;
  let finalStopsInferred = stopsInferred;
  let finalProducts = effectiveProducts;
  let finalProductsInferred = productsInferred;

  // Always promote LLM-extracted product or first A2UI concept when user asked about a non-ebike topic (never during explainOnly)
  const questionMentionsEbike = /\b(e-?bike|ebike|bicycle|micromobility|scooter)\b/i.test(
    question
  );
  const streamDirectiveProductNames = (
    parsedDirectives.directive.products?.length
      ? parsedDirectives.directive.products
      : parsedDirectives.directive.product
      ? [parsedDirectives.directive.product]
      : []
  ).filter((name) => !isGenericNonProductName(name));
  if (!explainOnly && streamDirectiveProductNames.length > 0) {
    finalProducts = streamDirectiveProductNames.map((cleanName) => ({
      id: `prod-custom-${cleanName.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
      name: cleanName,
      type: "custom",
      isStandalone: true,
      salesChannel: facts.salesChannel,
    }));
    finalProductsInferred = true;
  } else if (
    !explainOnly &&
    !finalProductsInferred &&
    !questionMentionsEbike &&
    (finalProducts.length === 0 || finalProducts[0]?.type === "ebike") &&
    parsedDirectives.choices.length > 0 &&
    parsedDirectives.choices[0].productName &&
    !isGenericNonProductName(parsedDirectives.choices[0].productName)
  ) {
    const cleanName = parsedDirectives.choices[0].productName;
    finalProducts = [
      {
        id: `prod-custom-${cleanName.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
        name: cleanName,
        type: "custom",
        isStandalone: true,
        salesChannel: facts.salesChannel,
      },
    ];
    finalProductsInferred = true;
  }

  if (
    !explainOnly &&
    parsedDirectives.directive.stops &&
    parsedDirectives.directive.stops.length >= 1 &&
    (!finalStopsInferred || parsedDirectives.directive.stops.some((s) => s.role === "use" || s.role === "assemble"))
  ) {
    finalNormalizedStops = parsedDirectives.directive.stops;
    finalStopsInferred = true;
  }

  const answer = resolveAssistantAnswerText(
    parsedDirectives,
    "### Live research model is momentarily unreachable\n\nI couldn't reach the live research model right now. Try sending your question again in a moment."
  );

  const finalBaseline =
    finalStopsInferred !== stopsInferred || finalProductsInferred !== productsInferred
      ? buildVisualKnowledgeResponse({
          question,
          products: finalProducts,
          stops: finalNormalizedStops,
          reports,
          facts,
          liveSnippets,
          ragChunks,
        })
      : baseline;
  const finalSupplyChain =
    finalProducts.length > 0
      ? finalStopsInferred !== stopsInferred || finalProductsInferred !== productsInferred
        ? analyzeSupplyChain({ products: finalProducts, stops: finalNormalizedStops })
        : supplyChain
      : null;

  const explicitNav = detectNavigationIntent(question, history);
  const uiActions: {
    setStops?: RouteStop[];
    setProducts?: ProductSpec[];
    focusLocationId?: string | null;
    switchWorkspace?: "globe" | "blueprint" | "graph" | "analytics";
    hubTab?: HubTabId;
    surfaceMode?: "friendly" | "technical";
    openVrRoom?: boolean;
    openReportExport?: boolean;
    startWalk?: boolean;
  } = {};
  if (!explainOnly && finalStopsInferred) uiActions.setStops = finalNormalizedStops;
  if (!explainOnly && finalProductsInferred) uiActions.setProducts = finalProducts;
  if (!explainOnly && parsedDirectives.directive.focusLocationId !== undefined) {
    uiActions.focusLocationId = parsedDirectives.directive.focusLocationId;
  }
  const targetWorkspace = explicitNav.switchWorkspace ?? parsedDirectives.directive.switchWorkspace;
  const targetHubTab =
    targetWorkspace && targetWorkspace !== "analytics"
      ? undefined
      : explicitNav.hubTab ?? parsedDirectives.directive.hubTab;
  const targetSurface = explicitNav.surfaceMode ?? parsedDirectives.directive.surfaceMode;
  const targetVr = explicitNav.openVrRoom ?? parsedDirectives.directive.openVrRoom;
  const targetPdf = explicitNav.openReportExport ?? parsedDirectives.directive.openReportExport;
  const targetWalk = explicitNav.startWalk ?? parsedDirectives.directive.startWalk;
  if (targetWorkspace) uiActions.switchWorkspace = targetWorkspace;
  if (targetHubTab) uiActions.hubTab = targetHubTab;
  if (targetSurface) uiActions.surfaceMode = targetSurface;
  if (targetVr) uiActions.openVrRoom = true;
  if (targetPdf) uiActions.openReportExport = true;
  if (targetWalk) uiActions.startWalk = true;

  void octoClient.recordOtelSpan({
    name: "chat.stream",
    startTimeMs: traceStartMs,
    endTimeMs: Date.now(),
    spanKind: "LLM",
    attributes: {
      "llm.model_name": streamed.modelUsed,
      "grc.provider": streamed.provider,
      "grc.live_web_used": String(liveWebUsed),
      "grc.rag_used": String(ragUsed),
      "grc.rag_reranked": String(ragResult.reranked),
      "grc.rag_matches": String(ragChunks.length),
      "grc.a2ui_choices": String(parsedDirectives.choices.length),
      "grc.stops": finalNormalizedStops.map((s) => `${s.id}:${s.role}`).join(","),
      "grc.products": finalProducts.map((p) => p.name).join(","),
      "input.value": question,
      "output.value": answer.slice(0, 900),
    },
    ok: Boolean(parsedDirectives.cleanText),
  });

  // Flush the final complete payload to the client IMMEDIATELY before background OctoDB persistence
  // so slow or flaky storage calls can NEVER block or drop product/route UI updates!
  sendEvent("complete", {
    answer,
    visual: finalBaseline.visual,
    roleStops: finalBaseline.roleStops,
    modelUsed: streamed.modelUsed,
    provider: streamed.provider,
    liveWebUsed,
    ragUsed,
    ragReranked: ragResult.reranked,
    ragMatchesCount: ragChunks.length,
    ragChunks,
    sources: finalBaseline.sources.slice(0, 6),
    reports,
    normalizedStops: finalNormalizedStops,
    stopsInferred: finalStopsInferred,
    productsInferred: finalProductsInferred,
    effectiveProducts: finalProducts,
    supplyChain: finalSupplyChain,
    choices: parsedDirectives.choices,
    agentUi: parsedDirectives.agentUi ?? null,
    uiActions,
  });
  res.end();

  if (sessionId) {
    void (async () => {
      try {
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
        const existingSession = await storage.getSession(sessionId);
        if (existingSession && !explainOnly) {
          const genericTitle = /^(new guide|complete e-bike|untitled session)$/i.test(
            existingSession.title.trim()
          );
          const cleanTitle =
            question.length > 54 ? `${question.slice(0, 51).trim()}...` : question;
          await storage.saveSession({
            ...existingSession,
            title: genericTitle ? cleanTitle : existingSession.title,
            selectedProduct: finalProducts[0] ?? existingSession.selectedProduct,
            selectedProducts: finalProducts.length > 0 ? finalProducts : existingSession.selectedProducts,
            selectedLocations: finalNormalizedStops.map((s) => s.id),
            updatedAt: new Date().toISOString(),
          });
        }
      } catch {
        // Non-fatal background persistence failure
      }
    })();
  }
});

app.post("/api/supply-chain/analyze", async (req, res) => {
  const facts = normalizeFactsInput(req.body?.facts);
  const products = normalizeProductsInput(req.body?.products, facts.salesChannel, {
    allowEmpty: true,
  });
  const stops = normalizeRouteStops(req.body?.routeStops, { allowEmpty: true });

  // Strict no-fake-data invariant: empty product list returns empty, never starter E-bike.
  if (products.length === 0) {
    res.json({ empty: true, supplyChain: null });
    return;
  }

  const request = { exactProduct: req.body?.exactProduct === true, products, stops };
  if (blueprintRoute) {
    const live = await analyzeSupplyChainDynamic({
      ...request,
      model: blueprintRoute,
      callLlm: (messages) => fleetBlueprint(blueprintRoute, messages, 14000),
    });
    if (!live.unavailable) {
      res.json(live);
      return;
    }
    const fastFlash = await analyzeSupplyChainDynamic({
      ...request,
      model: "vibe/glm-5.3-flash",
      callLlm: (messages) => fleetBlueprint("vibe/glm-5.3-flash", messages, 10000),
    });
    if (!fastFlash.unavailable) {
      res.json(fastFlash);
      return;
    }
  }
  // Retry a rejected or unreachable model once through the existing vault providers.
  const result = await analyzeSupplyChainDynamic({
    ...request,
    callLlm: async (messages) => {
      const cfg = getOctoConfig();
      const proxyUrl = `${cfg.baseUrl}/api/vault/proxy`;

      // Primary reliable fast live JSON generator: Mistral via 15-day Vault working pass
      if (cfg.vaultItemMistral) {
        try {
          const lease = await octoClient.leaseVaultKey(cfg.vaultItemMistral);
          if (lease?.rawSecret) {
            const resp = await fetch(proxyUrl, {
              method: "POST",
              headers: {
                Authorization: `Bearer ${lease.rawSecret}`,
                "Content-Type": "application/json",
                "x-octo-target": "https://api.mistral.ai/v1/chat/completions",
              },
              body: JSON.stringify({
                model: "mistral-small-latest",
                messages,
                temperature: 0.2,
                max_tokens: 2800,
                response_format: { type: "json_object" },
              }),
              signal: AbortSignal.timeout(10000),
            });
            if (resp.ok) {
              const json = (await resp.json()) as {
                choices?: Array<{ message?: { content?: string } }>;
              };
              const content = json.choices?.[0]?.message?.content?.trim();
              if (content) return content;
            }
          }
        } catch {
          // Fall through to secondary InferHub model
        }
      }

      if (cfg.vaultItemInferHub) {
        try {
          const lease = await octoClient.leaseVaultKey(cfg.vaultItemInferHub);
          if (lease?.rawSecret) {
            const resp = await fetch(proxyUrl, {
              method: "POST",
              headers: {
                Authorization: `Bearer ${lease.rawSecret}`,
                "Content-Type": "application/json",
                "x-octo-target": "https://api.inferhub.dev/v1/chat/completions",
              },
              body: JSON.stringify({
                model: cfg.chatModel || "cb/deepseek-v4.1-flash-sg",
                messages,
                temperature: 0.2,
                max_tokens: 4800,
              }),
              signal: AbortSignal.timeout(15000),
            });
            if (resp.ok) {
              const json = (await resp.json()) as {
                choices?: Array<{ message?: { content?: string } }>;
              };
              const content = json.choices?.[0]?.message?.content?.trim();
              if (content) return content;
            }
          }
        } catch {
          // Return empty so caller reports honest unavailable state (never fake parts)
        }
      }
      return "";
    },
  });
  res.json(result);
});

interface AlternativeRouteOption {
  title: string;
  whyBetter: string;
  stops: Array<{ id: string; role: RouteStopRole }>;
}

function buildDeterministicAlternatives(params: {
  products: ProductSpec[];
  stops: RouteStop[];
  facts: ClarifyingFacts;
}): {
  avoid: string[];
  alternatives: AlternativeRouteOption[];
  prose: string;
} {
  const hasSemi = params.products.some(
    (p) =>
      p.type === "semiconductor" ||
      /chip|semi|gpu|accelerator|processor|wafer/i.test(p.name)
  );
  const hasCustom = params.products.some((p) => p.type === "custom");
  const hasOriginCn = params.stops.some((s) => s.id === "cn" && s.role === "origin");
  const hasNjOnline =
    params.facts.salesChannel === "online" &&
    params.stops.some((s) => s.id === "nj" && s.role === "sell");
  const hasNyRefurb =
    Boolean(params.facts.isRefurbished) &&
    params.stops.some((s) => (s.id === "nyc" || s.id === "nys") && s.role === "sell");

  if (hasSemi) {
    const avoid = [
      "Avoid adding extra intermediate transshipment stops when a direct route exists — hubs like Singapore screen strategic electronics in transit even when no items are sold locally.",
      "Do not treat every European Union country identically for advanced chips — countries such as the Netherlands apply national export licensing on top of European Union dual-use rules.",
      "Avoid shipping without confirming chip performance thresholds and end-user screening early, since United States export controls follow controlled origin technology across borders.",
    ];
    const alternatives: AlternativeRouteOption[] = [
      {
        title: "Direct foundry-to-United States corridor",
        whyBetter:
          "Removes intermediate transshipment hub permits by flying directly from fabrication to the United States market.",
        stops: [
          { id: "tw", role: "origin" },
          { id: "ca", role: "sell" },
        ],
      },
      {
        title: "Single-hub European rollout via Germany",
        whyBetter:
          "Enters the European Union directly through Germany under common dual-use screening instead of routing through extra national chip regimes.",
        stops: [
          { id: "tw", role: "origin" },
          { id: "de", role: "sell" },
        ],
      },
    ];
    return {
      avoid,
      alternatives,
      prose:
        "Trimming unnecessary transit hubs and picking direct allied markets cuts duplicate strategic-goods licensing steps while keeping end-user screening clear.",
    };
  }

  if (hasCustom) {
    const avoid = [
      "Avoid committing bulk inventory to unreviewed local cities before confirming national electrical safety and customs import rules.",
      "Do not omit international dangerous-goods shipping documentation if your product includes lithium batteries or high-voltage electronics.",
    ];
    const alternatives: AlternativeRouteOption[] = [
      {
        title: "Launch in reviewed United States and European hubs first",
        whyBetter:
          "Starts in markets with clear, reviewed product checklists before expanding into unreviewed cities.",
        stops: [
          { id: "cn", role: "origin" },
          { id: "ca", role: "sell" },
          { id: "de", role: "sell" },
        ],
      },
      {
        title: "Focus on a single Texas test market first",
        whyBetter:
          "Tests demand in a major United States logistics hub with fewer state-level consumer device mandates.",
        stops: [
          { id: "cn", role: "origin" },
          { id: "tx", role: "sell" },
        ],
      },
    ];
    return {
      avoid,
      alternatives,
      prose:
        "Starting with reviewed core markets lets you validate safety paperwork once before expanding into unreviewed regions.",
    };
  }

  const avoid: string[] = [];
  if (hasOriginCn) {
    avoid.push(
      "Do not apply for China's domestic store-shelf safety mark if you only manufacture in China for export — international carriers only require United Nations lithium battery transport testing."
    );
  }
  if (hasNjOnline) {
    avoid.push(
      "Avoid launching direct online e-bike orders into New Jersey without checking vehicle class rules first, since New Jersey restricts internet sales for covered electric motorized bicycles."
    );
  }
  if (hasNyRefurb) {
    avoid.push(
      "Avoid sending second-use or reconditioned lithium-ion batteries into New York — state law restricts sales of reconditioned packs."
    );
  }
  if (avoid.length < 2) {
    avoid.push(
      "Do not assume one battery test report covers a complete electric bicycle in places like New York City or California — complete bikes must be tested together with their charger and motor drive."
    );
  }
  if (avoid.length < 3) {
    avoid.push(
      "Avoid mixing incompatible regional safety tracks on your first launch — Japan, South Korea, and the European Union each require separate local approvals and marks."
    );
  }

  const originStop: { id: string; role: RouteStopRole } =
    params.stops.find((s) => s.role === "origin" && VALID_JURISDICTION_IDS.has(s.id)) ?? {
      id: "cn",
      role: "origin",
    };

  const alternatives: AlternativeRouteOption[] = [
    {
      title: "Focus on aligned United States safety markets",
      whyBetter:
        "Pairs California and New York City, which rely on the same independent electrical safety standards, instead of splitting effort across separate Asian or European marks.",
      stops: [
        originStop,
        { id: "ca", role: "sell" },
        { id: "nyc", role: "sell" },
      ],
    },
    {
      title: "Start with Texas before adding strict state mandates",
      whyBetter:
        "Texas follows baseline federal transport safety rules without extra state-level battery lab filings, making it a faster initial United States entry stop.",
      stops: [
        originStop,
        { id: "tx", role: "sell" },
      ],
    },
    {
      title: "Consolidated European Union launch via Germany",
      whyBetter:
        "Routes ocean freight through the Netherlands in transit into Germany under unified European Union battery rules without France's extra national recycling mark.",
      stops: [
        originStop,
        { id: "nl", role: "transit" },
        { id: "de", role: "sell" },
      ],
    },
  ];

  return {
    avoid: avoid.slice(0, 3),
    alternatives,
    prose:
      "You can avoid wasted testing effort by keeping origin factories focused strictly on export transport safety and grouping selling markets that share the same safety standards.",
  };
}

app.post("/api/chat/alternatives", async (req, res) => {
  const traceStartMs = Date.now();
  const facts = normalizeFactsInput(req.body?.facts);
  const normalizedStops = normalizeRouteStops(req.body?.routeStops);
  const effectiveProducts = normalizeProductsInput(req.body?.products, facts.salesChannel);
  const lastAnswer = String(req.body?.lastAnswer ?? "").trim();

  const reports = await ensureAssessedReports({
    products: effectiveProducts,
    stops: normalizedStops,
    facts,
  });
  const roleStops = buildRoleAwareStops({
    products: effectiveProducts,
    stops: normalizedStops,
    reports,
    facts,
  });
  const routeContext = buildRouteRoleContext(roleStops, { omitInternalCodes: true });
  const atlasGuide = JURISDICTION_ATLAS.map((j) => `${j.id} (${j.name})`).join(", ");

  const systemPrompt = [
    "You are a calm global trade & product compliance advisor helping simplify a shipping and selling route.",
    "Given the user's products, current route stops, and prior answer, recommend what pitfalls/wasted efforts to avoid and 2-3 cleaner alternative route setups.",
    "",
    "Valid location IDs (ONLY use IDs from this exact list):",
    atlasGuide,
    "",
    "Rules:",
    "1. Use plain human English — NEVER drop internal rule IDs or raw acronyms (never write NJ-CLASS-COMPLIANT, FR-EPR-TRIMAN, CE-EU-2023-1542, CCC, LMT, FEFTA, UL 2849, UL 2271, UN 38.3, or EAR — always describe what the rule checks in everyday words).",
    "2. Every stop in `alternatives` MUST use an exact `id` from the valid location ID list above and a `role` of 'origin', 'transit', or 'sell'.",
    "3. Return ONLY valid JSON with this exact shape:",
    '{ "avoid": ["...", "..."], "alternatives": [{ "title": "...", "whyBetter": "...", "stops": [{ "id": "cn", "role": "origin" }, { "id": "tx", "role": "sell" }] }], "prose": "..." }',
  ].join("\n");

  const userPrompt = [
    `Products: ${effectiveProducts.map((p) => `${p.name} (${p.type})`).join(", ")}`,
    `Sales channel: ${facts.salesChannel}, Refurbished: ${facts.isRefurbished ? "yes" : "no"}`,
    `Current stops:\n${routeContext}`,
    lastAnswer ? `Recent guide explanation:\n${lastAnswer.slice(0, 1200)}` : "",
  ]
    .filter(Boolean)
    .join("\n\n");

  const llmRes = await callChatModelChain({
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content: userPrompt },
    ],
    temperature: 0.25,
    maxTokens: 1100,
    inferhubTimeoutMs: 6000,
  });

  const fallback = buildDeterministicAlternatives({
    products: effectiveProducts,
    stops: normalizedStops,
    facts,
  });

  let avoid = fallback.avoid;
  let alternatives = fallback.alternatives;
  let prose = fallback.prose;
  let modelUsed = llmRes.modelUsed;

  const parsed = llmRes.content ? extractJsonObject(llmRes.content) : null;
  if (parsed) {
    const rawAvoid = Array.isArray(parsed.avoid)
      ? parsed.avoid
          .map((item) => String(item ?? "").trim())
          .filter(Boolean)
          .slice(0, 3)
      : [];
    const rawAlts = Array.isArray(parsed.alternatives)
      ? parsed.alternatives
          .map((alt): AlternativeRouteOption | null => {
            if (!alt || typeof alt !== "object") return null;
            const a = alt as Record<string, unknown>;
            const title = String(a.title ?? "").trim();
            const whyBetter = String(a.whyBetter ?? "").trim();
            const NON_MANUFACTURING_CITIES = new Set(["nyc", "buffalo", "london", "toronto"]);
            const rawStops = Array.isArray(a.stops) ? a.stops : [];
            const validStops: Array<{ id: string; role: RouteStopRole }> = [];
            const seenIds = new Set<string>();
            for (const st of rawStops) {
              if (!st || typeof st !== "object") continue;
              const sObj = st as Record<string, unknown>;
              const id = String(sObj.id ?? "").trim();
              if (!id || seenIds.has(id) || !VALID_JURISDICTION_IDS.has(id)) continue;
              seenIds.add(id);
              const roleRaw = String(sObj.role ?? "sell").trim();
              let role: RouteStopRole =
                roleRaw === "origin" ||
                roleRaw === "assemble" ||
                roleRaw === "transit" ||
                roleRaw === "use" ||
                roleRaw === "sell"
                  ? roleRaw
                  : "sell";
              // Never mark a consumer destination city like NYC as the manufacturing origin
              if (role === "origin" && NON_MANUFACTURING_CITIES.has(id)) {
                role = "sell";
              }
              validStops.push({ id, role });
            }
            if (!validStops.some((s) => s.role === "origin")) {
              const defaultOrigin = effectiveProducts.some((p) => p.type === "semiconductor")
                ? "tw"
                : "vn";
              if (!seenIds.has(defaultOrigin)) {
                validStops.unshift({ id: defaultOrigin, role: "origin" });
              }
            }
            if (!title || !whyBetter || validStops.length < 2) return null;
            return { title, whyBetter, stops: validStops };
          })
          .filter((x): x is AlternativeRouteOption => Boolean(x))
          .slice(0, 3)
      : [];
    const parsedProse = typeof parsed.prose === "string" ? parsed.prose.trim() : "";

    if (rawAlts.length > 0) {
      alternatives = rawAlts;
      if (rawAvoid.length > 0) avoid = rawAvoid;
      if (parsedProse) prose = parsedProse;
    } else {
      modelUsed = "grounded-fallback";
    }
  } else {
    modelUsed = "grounded-fallback";
  }

  void octoClient.recordOtelSpan({
    name: "chat.alternatives",
    startTimeMs: traceStartMs,
    endTimeMs: Date.now(),
    spanKind: "LLM",
    attributes: {
      "llm.model_name": modelUsed,
      "grc.provider": modelUsed === "grounded-fallback" ? "deterministic-fallback" : llmRes.provider,
      "grc.stops": normalizedStops.map((s) => `${s.id}:${s.role}`).join(","),
      "grc.products": effectiveProducts.map((p) => p.name).join(","),
    },
    ok: true,
  });

  res.json({
    avoid,
    alternatives,
    prose,
    modelUsed,
  });
});

app.post("/api/graph-walk/script", async (req, res) => {
  const traceStartMs = Date.now();
  const facts = normalizeFactsInput(req.body?.facts);
  const normalizedStops = orderStopsForGraphWalk(normalizeRouteStops(req.body?.routeStops));
  const effectiveProducts = normalizeProductsInput(req.body?.products, facts.salesChannel);
  const history = Array.isArray(req.body?.history)
    ? (req.body.history as Array<{ role?: string; content?: string }>)
        .slice(-6)
        .filter((m) => m && typeof m.content === "string" && m.content.trim())
        .map((m) => `${m.role === "user" ? "User" : "Guide"}: ${String(m.content).trim().slice(0, 340)}`)
    : [];

  const assessed = await runMarketAssessment({
    sessionId: `walk_${Date.now()}`,
    product: effectiveProducts[0],
    facts,
    jurisdictionIds: normalizedStops.map((s) => s.id),
  });

  const roleStops = buildRoleAwareStops({
    products: effectiveProducts,
    stops: normalizedStops,
    reports: assessed.reports,
    facts,
  });

  const baselineStops = buildBaselineGraphWalkStops({
    products: effectiveProducts,
    stops: normalizedStops,
    reports: assessed.reports,
    roleStops,
  });

  const asOfDate = new Date().toISOString().slice(0, 10);
  const corridorSummaryLines = CORE_CHOKEPOINT_IDS.map((cid) => {
    const f = computeCorridorForecastBundle(cid, asOfDate).forecast;
    const driver = f.drivers?.[0] ?? "";
    return `- ${f.corridorId}: ~${Math.round(f.disruptionProb30d * 100)}% 30d disruption risk${driver ? ` (${driver})` : ""}`;
  });

  const routeContext = buildRouteRoleContext(roleStops, { omitInternalCodes: false });
  const systemPrompt = [
    "You build a high-signal interactive Route Briefing Tour for a global trade & supply-chain workspace.",
    "Use the user's ACTUAL conversation goal, product, stop roles ('Source / Made here', 'Assemble here', 'Transit', 'Use / Operate here', 'Sell here'), live corridor risks, and tariff/permit realities.",
    "NEVER write generic boilerplate like 'where it is made and sold' or ignore self-operated / assembly use cases.",
    "Distinguish database-verified obligations from rough background estimates honestly (and state clearly if supplier screening has not run yet).",
    "For each stop in exact order, return:",
    "- `headline`: crisp 5-9 word title naming concrete stop role & focus",
    "- `spokenScript`: 2-3 substantive, natural spoken sentences explaining exact customs/duty/permit/corridor tradeoffs for this stop",
    "- `highlights`: 2-3 short concrete bullets (duties, permits, shipping bottleneck, or action step — max 75 chars each)",
    "- `corridorNote`: optional short 1-line freight corridor note referencing real live chokepoint risk %",
    "- `fullMarkdown`: crisp markdown brief with `###` heading and 3-4 actionable bullets",
    'Return ONLY valid JSON: { "stops": [{ "id": "...", "role": "origin|assemble|transit|use|sell", "headline": "...", "spokenScript": "...", "highlights": ["...", "..."], "corridorNote": "...", "fullMarkdown": "..." }] }',
  ].join("\n");

  const userPrompt = [
    `Products: ${effectiveProducts.map((p) => p.name).join(", ")}`,
    `Sales channel: ${facts.salesChannel}, Condition: ${facts.isRefurbished ? "refurbished" : "new"}`,
    history.length > 0 ? `Recent user conversation:\n${history.join("\n")}` : "",
    `Live maritime corridor risk signals:\n${corridorSummaryLines.join("\n")}`,
    `Ordered stops:\n${routeContext}`,
    `Expected stop keys in exact order: ${baselineStops.map((s) => `${s.id}:${s.role}`).join(", ")}`,
  ]
    .filter(Boolean)
    .join("\n\n");

  const llmMessages = [
    { role: "system" as const, content: systemPrompt },
    { role: "user" as const, content: userPrompt },
  ];

  let rawContent = "";
  let modelUsed = chatRoute || "vibe/glm-5.3";
  let provider = "litellm";

  if (chatRoute) {
    try {
      rawContent = await fleetBlueprint(chatRoute, llmMessages);
    } catch {
      rawContent = "";
    }
  }

  let parsed = rawContent ? extractJsonObject(rawContent) : null;
  if (!parsed || !Array.isArray(parsed.stops)) {
    const llmRes = await callChatModelChain({
      messages: llmMessages,
      temperature: 0.25,
      maxTokens: 1600,
      inferhubTimeoutMs: 6000,
    });
    rawContent = llmRes.content;
    modelUsed = llmRes.modelUsed;
    provider = llmRes.provider;
    parsed = rawContent ? extractJsonObject(rawContent) : null;
  }

  let finalStops: GraphWalkStop[] = baselineStops;

  if (parsed && Array.isArray(parsed.stops)) {
    const llmStops = parsed.stops as Array<Record<string, unknown>>;
    finalStops = baselineStops.map((base, idx) => {
      const matched =
        llmStops.find(
          (item) =>
            String(item?.id ?? "").trim() === base.id &&
            String(item?.role ?? "").trim() === base.role
        ) ?? llmStops[idx];
      if (!matched || typeof matched !== "object") return base;
      const headline = String(matched.headline ?? "").trim();
      const spokenScript = String(matched.spokenScript ?? "").trim();
      const fullMarkdown = String(matched.fullMarkdown ?? "").trim();
      const highlights = Array.isArray(matched.highlights)
        ? matched.highlights.map((x) => String(x ?? "").trim()).filter(Boolean).slice(0, 4)
        : base.highlights;
      const corridorNote = String(matched.corridorNote ?? "").trim() || undefined;
      return {
        ...base,
        headline: headline || base.headline,
        spokenScript: spokenScript ? sanitizeSpokenText(spokenScript) : base.spokenScript,
        highlights: highlights && highlights.length > 0 ? highlights : base.highlights,
        corridorNote,
        fullMarkdown: fullMarkdown || base.fullMarkdown,
      };
    });
  } else {
    modelUsed = "grounded-fallback";
    provider = "deterministic-fallback";
  }

  void octoClient.recordOtelSpan({
    name: "graph_walk.script",
    startTimeMs: traceStartMs,
    endTimeMs: Date.now(),
    spanKind: "CHAIN",
    attributes: {
      "llm.model_name": modelUsed,
      "grc.provider": provider,
      "grc.stops": normalizedStops.map((s) => `${s.id}:${s.role}`).join(","),
      "grc.products": effectiveProducts.map((p) => p.name).join(","),
      "grc.stop_count": String(finalStops.length),
    },
    ok: true,
  });

  res.json({
    stops: finalStops,
    modelUsed,
    provider,
    reports: assessed.reports,
  });
});

app.post("/api/tts/speak", async (req, res) => {
  const text = String(req.body?.text ?? "").trim();
  const voice = String(req.body?.voice ?? "").trim() || "af_heart";

  if (!text) {
    res.status(200).json({ fallback: "browser_speech" });
    return;
  }

  const kokoroUrl = process.env.KOKORO_URL ?? "http://localhost:8880/v1/audio/speech";
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 2500);

  try {
    const kokoroRes = await fetch(kokoroUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "kokoro",
        input: text.slice(0, 800),
        voice,
        response_format: "mp3",
      }),
      signal: controller.signal,
    });

    if (kokoroRes.ok) {
      const audioBuf = Buffer.from(await kokoroRes.arrayBuffer());
      if (audioBuf.length > 0) {
        res.setHeader("Content-Type", "audio/mpeg");
        res.status(200).send(audioBuf);
        return;
      }
    }
  } catch {
    // Kokoro unavailable or timed out — fall back cleanly
  } finally {
    clearTimeout(timer);
  }

  res.status(200).json({ fallback: "browser_speech" });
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

app.post(
  "/api/projects/ingest",
  projectUpload.array("files", 40),
  async (req, res) => {
    const uploaded = (req.files as Express.Multer.File[] | undefined) ?? [];
    if (uploaded.length === 0) {
      res.status(400).json({ error: "Please attach at least one PDF, photo, document, or ZIP file." });
      return;
    }

    const sessionId = typeof req.body?.sessionId === "string" ? req.body.sessionId.trim() : "";
    const userNote = typeof req.body?.note === "string" ? req.body.note.trim() : "";
    const destinationCountry =
      typeof req.body?.destinationCountry === "string"
        ? req.body.destinationCountry.trim().toLowerCase()
        : undefined;
    let facts: Partial<ClarifyingFacts> = {};
    if (typeof req.body?.facts === "string") {
      try {
        facts = JSON.parse(req.body.facts) as Partial<ClarifyingFacts>;
      } catch {
        facts = {};
      }
    }

    try {
      const result = await ingestUploadedFiles({
        files: uploaded.map((f) => ({
          originalname: f.originalname,
          mimetype: f.mimetype,
          buffer: f.buffer,
          size: f.size,
        })),
        userNote,
        facts,
        sessionId: sessionId || undefined,
        destinationCountry: destinationCountry || undefined,
      });

      res.json(result);

      if (sessionId) {
        void (async () => {
          try {
            const fileNames = uploaded.map((f) => f.originalname).join(", ");
            await storage.addMessage({
              id: `msg_${Date.now()}_upload_u`,
              sessionId,
              role: "user",
              kind: "text",
              content: userNote
                ? `Uploaded ${fileNames}: ${userNote}`
                : `Uploaded project files: ${fileNames}`,
              createdAt: new Date().toISOString(),
            });
            await storage.addMessage({
              id: `msg_${Date.now() + 1}_upload_a`,
              sessionId,
              role: "assistant",
              kind: "text",
              content: result.summaryMarkdown,
              createdAt: new Date().toISOString(),
            });
            const existingSession = await storage.getSession(sessionId);
            if (existingSession) {
              await storage.saveSession({
                ...existingSession,
                title: result.projectTitle.slice(0, 72),
                selectedProduct: result.productSpec ?? existingSession.selectedProduct,
                selectedLocations:
                  result.routeStops.length > 0
                    ? result.routeStops.map((s) => s.id)
                    : existingSession.selectedLocations,
                updatedAt: new Date().toISOString(),
              });
            }
          } catch {
            // Non-blocking persistence
          }
        })();
      }
    } catch (err) {
      res.status(500).json({
        error:
          err instanceof Error
            ? err.message
            : "Could not process the uploaded files.",
      });
    }
  }
);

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

app.post("/api/review-queue/:id/decision", requireAdminAuth, async (req, res) => {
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

const SCORECARD_ANOMALY_RING_LIMIT = 100;
const scorecardAnomalySignatureSet = new Set<string>();
const scorecardAnomalySignatureOrder: string[] = [];
const scorecardAnomalyMemoryEvents: BiEvent[] = [];

const ALLOWED_ANOMALY_CODES = new Set([
  "duty_contradiction",
  "us_law_leak",
  "wrong_ocean_chokepoint",
  "unscreened_fake_score",
  "empty_rules_unlabeled_high_score",
]);
const ALLOWED_PILLAR_KEYS = new Set(["legal", "tariff", "esg", "geopolitical", "sanctions"]);
const ALLOWED_GAP_DOMAINS = new Set(["legal", "tariffs", "sanctions"]);
const ALLOWED_STOP_ROLES = new Set(["origin", "assemble", "transit", "use", "sell"]);

function sanitizeTelemetryText(raw: unknown, maxLen: number): string {
  if (typeof raw !== "string") return "";
  return raw
    .replace(/[\u0000-\u001f\u007f]+/g, " ")
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "[redacted]")
    .trim()
    .slice(0, maxLen);
}

app.post("/api/scorecard-anomalies", async (req, res) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const signature = sanitizeTelemetryText(body.signature, 80);
  const rawAnomalies = Array.isArray(body.anomalies) ? body.anomalies : [];
  const rawGaps = Array.isArray(body.missingCoverage) ? body.missingCoverage : [];

  const anomalies = rawAnomalies.slice(0, 20).flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const rec = item as Record<string, unknown>;
    const code = sanitizeTelemetryText(rec.code, 64);
    const pillarKey = sanitizeTelemetryText(rec.pillarKey, 32);
    if (!ALLOWED_ANOMALY_CODES.has(code) || !ALLOWED_PILLAR_KEYS.has(pillarKey)) return [];
    const severity = rec.severity === "error" ? "error" : "warning";
    const message = sanitizeTelemetryText(rec.message, 240);
    return [{ code, severity, pillarKey, message }];
  });

  const missingCoverage = rawGaps.slice(0, 12).flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const rec = item as Record<string, unknown>;
    const domain = sanitizeTelemetryText(rec.domain, 24);
    if (!ALLOWED_GAP_DOMAINS.has(domain)) return [];
    const destinationId = sanitizeTelemetryText(rec.destinationId, 32).toLowerCase() || "global";
    const productName = sanitizeTelemetryText(rec.productName, 120) || "unspecified_product";
    const reason = sanitizeTelemetryText(rec.reason, 220);
    return [{ domain, destinationId, productName, reason }];
  });

  if (anomalies.length === 0 && missingCoverage.length === 0) {
    res.json({ recorded: false, reason: "no_anomalies_or_gaps" });
    return;
  }

  const routeStops = (Array.isArray(body.routeStops) ? body.routeStops : [])
    .slice(0, 10)
    .flatMap((s) => {
      if (!s || typeof s !== "object") return [];
      const rec = s as Record<string, unknown>;
      const id = sanitizeTelemetryText(rec.id, 32).toLowerCase();
      const role = sanitizeTelemetryText(rec.role, 16).toLowerCase();
      if (!id || !ALLOWED_STOP_ROLES.has(role)) return [];
      return [{ id, role }];
    });

  const productName = sanitizeTelemetryText(body.productName, 120) || "unspecified_product";
  const productId = sanitizeTelemetryText(body.productId, 64) || null;
  const sessionId = sanitizeTelemetryText(body.sessionId, 80) || null;
  const jurisdictionId =
    routeStops.find((s) => s.role === "sell" || s.role === "use")?.id ??
    routeStops[routeStops.length - 1]?.id ??
    missingCoverage[0]?.destinationId ??
    null;

  const dedupeKey =
    signature ||
    `${jurisdictionId ?? "global"}::${productName.toLowerCase()}::${anomalies
      .map((a) => a.code)
      .sort()
      .join(",")}::${missingCoverage
      .map((g) => g.domain)
      .sort()
      .join(",")}`.slice(0, 160);

  if (scorecardAnomalySignatureSet.has(dedupeKey)) {
    res.json({ recorded: false, deduplicated: true, signature: dedupeKey });
    return;
  }

  scorecardAnomalySignatureSet.add(dedupeKey);
  scorecardAnomalySignatureOrder.push(dedupeKey);
  if (scorecardAnomalySignatureOrder.length > SCORECARD_ANOMALY_RING_LIMIT) {
    const oldest = scorecardAnomalySignatureOrder.shift();
    if (oldest) scorecardAnomalySignatureSet.delete(oldest);
  }

  const event: BiEvent = {
    id: `bi-sca-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    eventType: "scorecard_gap_or_anomaly" as BiEvent["eventType"],
    sessionId,
    jurisdictionId,
    productId,
    outcome: anomalies.length > 0 ? "anomaly" : "coverage_gap",
    metadata: {
      signature: dedupeKey,
      anomalies,
      missingCoverage,
      productName,
      routeStops,
    },
    createdAt: new Date().toISOString(),
  };

  scorecardAnomalyMemoryEvents.unshift(event);
  if (scorecardAnomalyMemoryEvents.length > SCORECARD_ANOMALY_RING_LIMIT) {
    scorecardAnomalyMemoryEvents.length = SCORECARD_ANOMALY_RING_LIMIT;
  }

  try {
    await storage.recordBiEvent(event);
    res.json({ recorded: true, persisted: true, id: event.id, signature: dedupeKey });
  } catch {
    res.json({ recorded: true, persisted: false, id: event.id, signature: dedupeKey });
  }
});

app.get("/api/scorecard-anomalies", async (_req, res) => {
  try {
    const all = await storage.listBiEvents();
    const events = all.filter(
      (ev) => (ev.eventType as string) === "scorecard_gap_or_anomaly"
    );
    res.json({ events, count: events.length });
  } catch {
    res.json({
      events: scorecardAnomalyMemoryEvents,
      count: scorecardAnomalyMemoryEvents.length,
    });
  }
});

// ============================================================================
// Milestone 3: Public /v1/* Global Risk Data API & /v1/mcp JSON-RPC 2.0 Server
// ============================================================================

function wrapV1Envelope<T>(
  data: T,
  provenance: SourceProvenance[],
  unknownGaps: string[],
  asOfDate?: string
): ApiEnvelope<T> {
  return {
    schemaVersion: "v1.0.0",
    asOfDate: asOfDate || new Date().toISOString().slice(0, 10),
    generatedAt: new Date().toISOString(),
    nonCommercialFeedsEnabled: process.env.ENABLE_NC_RESEARCH_FEEDS === "true",
    data,
    provenance,
    unknownGaps,
  };
}

async function executeV1RegulationsSearch(params: {
  q: string;
  jurisdiction?: string;
  domain?: ScoreDomain;
  modality?: AssetModality;
  asOfDate?: string;
  allowLiveFallback?: boolean;
  limit?: number;
}): Promise<ApiEnvelope<V1RegulationsSearchResponse>> {
  const q = params.q.trim();
  const limit = Math.min(Math.max(Number(params.limit ?? 12), 1), 30);
  const jFilter = params.jurisdiction?.trim().toLowerCase();
  const stops: RouteStop[] = jFilter ? [{ id: jFilter, role: "sell" }] : [];
  const fakeProduct: ProductSpec = {
    id: `v1-q-${Date.now()}`,
    name: q.slice(0, 64),
    type: "custom",
    salesChannel: "online",
  };

  const [catalog, ragResult] = await Promise.all([
    loadComplianceCatalogWithLive(),
    retrieveRerankedRagChunks({ question: q, products: [fakeProduct], stops }),
  ]);

  let liveFallbackTriggered = false;
  let liveSnippets: HydratedColdStartSnippet[] = [];
  if (params.allowLiveFallback && ragResult.chunks.length === 0) {
    liveFallbackTriggered = true;
    liveSnippets = await runColdStartWebLookup({
      products: [fakeProduct],
      roleStops: stops.map((s) => ({
        jurisdictionId: s.id,
        name: getVerifiedPortalForJurisdiction(s.id)?.name ?? s.id.toUpperCase(),
        role: s.role,
        roleLabel: "Sell here",
        coverage: "unreviewed",
        summary: "",
        rules: [],
      })),
      question: q,
    });
    for (const snip of liveSnippets) {
      if (!snip.verifiedOfficial || !snip.url) continue;
      const jId = snip.jurisdictionId || jFilter || "us";
      const portal = getVerifiedPortalForJurisdiction(jId);
      ingestLiveDiscoveryAsync({
        title: snip.title,
        url: snip.url,
        fullText: snip.fullText || snip.snippet,
        jurisdictionId: jId,
        jurisdictionName: portal?.name ?? jId.toUpperCase(),
        productType: "custom",
        publisher: portal?.primaryAgencies[0] ?? "Official Government Portal",
      });
    }
  }

  const qTerms = q.toLowerCase().split(/\s+/).filter((t) => t.length >= 2);
  const termMatches = (hay: string, term: string): boolean => {
    if (term.length <= 3) {
      const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      return new RegExp(`\\b${escaped}\\b`, "i").test(hay);
    }
    return hay.includes(term);
  };
  const activeRules: V1RegulationsSearchResponse["activeRules"] = [];
  const pendingProposals: V1RegulationsSearchResponse["pendingProposals"] = [];
  const enforcementAndRecalls: V1RegulationsSearchResponse["enforcementAndRecalls"] = [];
  const unverifiedResearchLeads: NonNullable<V1RegulationsSearchResponse["unverifiedResearchLeads"]> = [];
  const provenance: SourceProvenance[] = [];
  const seen = new Set<string>();

  for (const r of catalog.records) {
    if (jFilter && r.jurisdictionId.toLowerCase() !== jFilter) continue;
    if (r.id.startsWith("preview-") || r.statusText.toLowerCase().includes("quarantined")) continue;
    const hay = `${r.title} ${r.summary} ${r.requiredStandardCode ?? ""} ${r.jurisdictionName}`.toLowerCase();
    if (qTerms.length > 0 && !qTerms.some((t) => termMatches(hay, t))) continue;
    const meta = extractMultiDomainMetadata(r.summary, r.title);
    if (params.domain && meta.scoreDomain !== params.domain) continue;
    if (params.modality && meta.modality !== params.modality) continue;
    if (seen.has(r.id)) continue;
    seen.add(r.id);

    const perspective = (
      r.liveSynced ? "ai_research" : "policy_owner"
    ) as "policy_owner" | "legal_counsel" | "ai_research";
    const portal = getVerifiedPortalForJurisdiction(r.jurisdictionId);
    provenance.push({
      sourceId: r.id,
      title: r.sourceTitle || r.title,
      url: r.sourceUrl,
      publisher: portal?.primaryAgencies[0] ?? r.sourceTitle,
      jurisdictionId: r.jurisdictionId,
      perspective,
      licenseTier: portal?.licenseTier ?? "open_attribution",
      attributionText: portal?.attributionText ?? r.sourceTitle,
      retrievedAt: new Date().toISOString(),
      effectiveDate: r.effectiveDate,
    });

    if (r.kind === "pending_bill") {
      pendingProposals.push({
        docId: r.id,
        title: r.title,
        jurisdictionId: r.jurisdictionId,
        scoreDomain: meta.scoreDomain,
        introducedDate: r.introducedDate,
        statusText: r.statusText,
        excerpt: r.summary.slice(0, 400),
        sourceUrl: r.sourceUrl,
      });
    } else if (r.kind === "safety_alert" || r.kind === "enforcement_action" || r.kind === "civil_litigation") {
      enforcementAndRecalls.push({
        docId: r.id,
        title: r.title,
        kind: r.kind === "enforcement_action" || r.kind === "civil_litigation" ? r.kind : "safety_alert",
        jurisdictionId: r.jurisdictionId,
        scoreDomain: meta.scoreDomain,
        date: r.effectiveDate ?? r.introducedDate,
        excerpt: r.summary.slice(0, 400),
        sourceUrl: r.sourceUrl,
      });
    } else if (perspective === "policy_owner" || perspective === "legal_counsel") {
      activeRules.push({
        docId: r.id,
        title: r.title,
        jurisdictionId: r.jurisdictionId,
        scoreDomain: meta.scoreDomain,
        modality: meta.modality,
        perspective,
        standards: r.requiredStandardCode ? [r.requiredStandardCode, ...meta.standards] : meta.standards,
        effectiveDate: r.effectiveDate,
        excerpt: r.summary.slice(0, 400),
        sourceUrl: r.sourceUrl,
        rerankScore: null,
      });
    } else {
      unverifiedResearchLeads.push({
        docId: r.id,
        title: r.title,
        jurisdictionId: r.jurisdictionId,
        scoreDomain: meta.scoreDomain,
        modality: meta.modality,
        perspective: "ai_research",
        standards: meta.standards,
        effectiveDate: r.effectiveDate,
        excerpt: r.summary.slice(0, 400),
        sourceUrl: r.sourceUrl,
        rerankScore: null,
      });
    }
  }

  for (const ch of ragResult.chunks.slice(0, limit)) {
    const docId = `rag-${ch.documentId}`;
    if (seen.has(docId)) continue;
    seen.add(docId);
    const meta = extractMultiDomainMetadata(ch.content, ch.title);
    unverifiedResearchLeads.push({
      docId,
      title: ch.title,
      jurisdictionId: ch.jurisdictionId ?? jFilter ?? "global",
      scoreDomain: meta.scoreDomain,
      modality: meta.modality,
      perspective: "ai_research",
      standards: meta.standards,
      effectiveDate: null,
      excerpt: ch.content.slice(0, 400),
      sourceUrl: ch.sourceUrl ?? "",
      rerankScore: ch.rerankScore ?? ch.similarity ?? null,
    });
  }

  if (qTerms.length > 0) {
    const titleScore = (title: string, standards: string[]) => {
      const hay = `${title} ${standards.join(" ")}`.toLowerCase();
      return qTerms.reduce((acc, t) => acc + (termMatches(hay, t) ? 1 : 0), 0);
    };
    activeRules.sort(
      (a, b) => titleScore(b.title, b.standards) - titleScore(a.title, a.standards)
    );
  }

  const unknownGaps: string[] = [];
  if (activeRules.length === 0 && pendingProposals.length === 0 && enforcementAndRecalls.length === 0) {
    unknownGaps.push(`No verified statutes or RAG passages matched "${q}"${jFilter ? ` in ${jFilter}` : ""}.`);
  }
  if (unverifiedResearchLeads.length > 0) {
    unknownGaps.push(
      `${unverifiedResearchLeads.length} unapproved ai_research lead(s) held in unverifiedResearchLeads[] outside activeRules[].`
    );
  }

  return wrapV1Envelope(
    {
      query: q,
      ragReranked: ragResult.reranked,
      liveFallbackTriggered,
      activeRules: activeRules.slice(0, limit),
      pendingProposals: pendingProposals.slice(0, limit),
      enforcementAndRecalls: enforcementAndRecalls.slice(0, limit),
      unverifiedResearchLeads: unverifiedResearchLeads.slice(0, limit),
    },
    provenance.slice(0, 20),
    unknownGaps,
    params.asOfDate
  );
}

app.get("/v1/regulations/search", async (req, res) => {
  const q = String(req.query.q ?? "").trim();
  if (!q) {
    res.status(400).json({ error: "Query parameter 'q' is required" });
    return;
  }
  const envelope = await executeV1RegulationsSearch({
    q,
    jurisdiction: req.query.jurisdiction ? String(req.query.jurisdiction) : undefined,
    domain: req.query.domain ? (String(req.query.domain) as ScoreDomain) : undefined,
    modality: req.query.modality ? (String(req.query.modality) as AssetModality) : undefined,
    asOfDate: req.query.asOfDate ? String(req.query.asOfDate) : undefined,
    allowLiveFallback: req.query.allowLiveFallback === "true",
    limit: req.query.limit ? Number(req.query.limit) : undefined,
  });
  res.json(envelope);
});

app.get("/v1/tariffs/lookup", (req, res) => {
  const origin = String(req.query.origin ?? "").trim().toLowerCase();
  const destination = String(req.query.destination ?? "").trim().toLowerCase();
  if (!origin || !destination) {
    res.status(400).json({ error: "'origin' and 'destination' query parameters are required" });
    return;
  }
  const hsCode = req.query.hsCode ? String(req.query.hsCode) : undefined;
  const asOfDate = req.query.asOfDate ? String(req.query.asOfDate) : undefined;
  const tariffs = queryEffectiveLaneTariffs({ hs6Code: hsCode, originId: origin, destinationId: destination, asOfDate });
  const gaps = tariffs.length === 0
    ? [`No verified tariff schedule cached yet for ${origin.toUpperCase()} -> ${destination.toUpperCase()}${hsCode ? ` (HS ${hsCode})` : ""}.`]
    : [];
  const prov: SourceProvenance[] = tariffs.flatMap((t) =>
    t.sourceUrls.map((url) => ({
      sourceId: `tariff-${t.hs6Code}-${t.originId}-${t.destinationId}`,
      title: `Official Tariff Schedule HS ${t.hs6Code} (${t.originId.toUpperCase()} -> ${t.destinationId.toUpperCase()})`,
      url,
      publisher: t.destinationId === "us" ? "USITC / USTR" : "Official Customs Authority",
      jurisdictionId: t.destinationId,
      perspective: "policy_owner",
      licenseTier: t.destinationId === "us" ? "public_domain" : "open_attribution",
      attributionText: t.destinationId === "us" ? "USITC / USTR (Public Domain)" : "Official Customs Portal",
      retrievedAt: new Date().toISOString(),
      effectiveDate: t.latestEffectiveDate,
    }))
  );
  res.json(wrapV1Envelope({ origin, destination, hsCode: hsCode ?? null, tariffs }, prov, gaps, asOfDate));
});

app.get("/v1/datasets/manifests", (_req, res) => {
  const manifests = getAllDatasetManifests();
  const gaps =
    manifests.length === 0
      ? ["No bulk DatasetManifests synced yet; lookups fall back to unverified coverage status."]
      : [];
  res.json(wrapV1Envelope({ manifests }, [], gaps));
});

interface BenchmarkSnapshot {
  generatedAt: string;
  totalDocsAndRecords: number;
  sanctionsRows: number;
  tariffRows: number;
  ragPassages: number;
  compression: {
    rawMb: number;
    zstdMb: number;
    ratio: number;
    r2FreePct: number;
    durationMs: number;
  };
  incrementalSkipSavingsPct: number;
  ragQuantization: {
    bruteForceVectors: number;
    selectiveVectors: number;
    bruteForceFloat32Mb: number;
    selectiveInt8Mb: number;
    vectorMemorySavingsFactor: number;
  };
  latencyMs: {
    entityScreening32k: { p50Ms: number; p95Ms: number; p99Ms: number };
    tariffLookup5kWindow: { p50Ms: number; p95Ms: number; p99Ms: number };
    corridorForecast360d: { p50Ms: number; p95Ms: number; p99Ms: number };
  };
  walkForwardBacktest: {
    corridorId: string;
    horizonDays: number;
    samples: number;
    brierModel: number;
    brierBaseline: number;
    brierSkillScore: number;
  };
}

function readBenchmarkReportSnapshot(): BenchmarkSnapshot | null {
  try {
    const mdPath = path.resolve(process.cwd(), "docs/BENCHMARK_REPORT.md");
    const raw = fs.readFileSync(mdPath, "utf8");
    const match = raw.match(/```json\s*([\s\S]*?)```/);
    if (!match) return null;
    return JSON.parse(match[1]) as BenchmarkSnapshot;
  } catch {
    return null;
  }
}

let cachedGoldenSuite: { at: number; report: GoldenSuiteReport } | null = null;
const GOLDEN_SUITE_TTL_MS = 60_000;

app.get("/api/benchmarks/golden-suite", async (req, res) => {
  const forceRefresh = req.query.refresh === "true";
  const now = Date.now();
  if (!forceRefresh && cachedGoldenSuite && now - cachedGoldenSuite.at < GOLDEN_SUITE_TTL_MS) {
    res.json(cachedGoldenSuite.report);
    return;
  }
  try {
    const report = await runGoldenVerificationSuite();
    cachedGoldenSuite = { at: now, report };
    res.json(report);
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : "Failed to execute golden verification suite",
    });
  }
});

app.get("/api/benchmarks/golden-packets/:id/download", (req, res) => {
  const packetId = String(req.params.id ?? "").trim();
  const zip = buildGoldenPacketZip(packetId);
  if (!zip) {
    res.status(404).json({ error: "Unknown or sealed golden packet ID" });
    return;
  }
  res.setHeader("Content-Type", "application/zip");
  res.setHeader("Content-Disposition", `attachment; filename="${zip.filename}"`);
  res.setHeader("Content-Length", String(zip.buffer.byteLength));
  res.send(zip.buffer);
});

app.get("/v1/benchmarks", (_req, res) => {
  const snapshot = readBenchmarkReportSnapshot();
  const gaps = snapshot
    ? []
    : ["Benchmark snapshot has not been generated yet; run benchmark script first."];
  res.json(wrapV1Envelope(snapshot, [], gaps));
});

app.get("/v1/entities/screen", (req, res) => {
  const name = String(req.query.name ?? "").trim();
  if (!name) {
    res.status(400).json({ error: "Query parameter 'name' is required" });
    return;
  }
  const hits = screenEntitiesLocally({
    name,
    country: req.query.country ? String(req.query.country) : undefined,
    minScore: req.query.minScore ? Number(req.query.minScore) : 0.6,
  });
  const coverage = getSanctionsCoverageStatus();
  const gaps: string[] = [];
  if (hits.length === 0 && !coverage.verifiedFull) {
    gaps.push(
      `Sanctions screening returned 0 hits with incomplete dataset coverage: ${coverage.missingDatasets.join(", ")}.`
    );
  }
  const prov: SourceProvenance[] = hits.map((h) => ({
    sourceId: h.entityId,
    title: `${h.canonicalName} (${h.effectiveProgram})`,
    url: h.sourceUrl,
    publisher: "Trade.gov Consolidated Screening List",
    jurisdictionId: h.countryCode ?? "us",
    perspective: "policy_owner",
    licenseTier: h.licenseTier,
    attributionText: "Trade.gov CSL (Public Domain)",
    retrievedAt: new Date().toISOString(),
  }));
  res.json(
    wrapV1Envelope(
      {
        query: name,
        normalizedTokens: normalizeEntityTokens(name),
        coverageStatus: coverage.verifiedFull ? "verified_full" : "unverified_coverage",
        hits,
      },
      prov,
      gaps
    )
  );
});

app.get("/v1/corridors/pulse", (req, res) => {
  const target = String(req.query.target ?? "").trim();
  if (!target) {
    res.status(400).json({ error: "Query parameter 'target' is required" });
    return;
  }
  const windowDays: 7 | 30 = Number(req.query.windowDays) === 7 ? 7 : 30;
  const asOfDate = req.query.asOfDate ? String(req.query.asOfDate) : undefined;
  const pulse = queryCorridorPulseRollup({ target, windowDays, asOfDate });
  const provenance: SourceProvenance[] = (pulse.provenanceSources ?? []).map((src) => ({
    sourceId: src.eventId,
    title: src.title,
    url: src.url,
    publisher: src.provider,
    jurisdictionId: pulse.targetId,
    perspective: "policy_owner",
    licenseTier: src.licenseTier,
    attributionText: src.provider,
    retrievedAt: src.occurredAt,
  }));
  const gaps =
    pulse.verifiedIncidentsCount === 0 && pulse.mediaSpikesCount === 0
      ? [`No verified corridor disruption notices recorded for '${target}' in the ${windowDays}-day window ending ${asOfDate ?? "today"}.`]
      : [];
  res.json(wrapV1Envelope(pulse, provenance, gaps, asOfDate));
});

function computeCorridorForecastBundle(target: string, asOfDate: string) {
  const events = getCorridorEventsForTarget(target);
  const dailyByDate = new Map<string, CorridorDailyObservation>();

  // Seed with 180-day leak-free IMF PortWatch history so Online Logistic ML can calibrate
  for (const row of getCorridorDailyHistory(target)) {
    if (!row.date || row.date > asOfDate) continue;
    dailyByDate.set(row.date, { ...row });
  }

  for (const ev of events) {
    const date = ev.occurredAt.slice(0, 10);
    if (!date || date > asOfDate) continue;
    const prev = dailyByDate.get(date) ?? {
      date,
      gdeltVolume: 0,
      gdeltTone: 0,
      portwatchTransitDeltaPct: null,
      officialAdvisoryActive: false,
    };
    if (ev.provider === "gdelt_v2") {
      prev.gdeltVolume = Math.max(prev.gdeltVolume, ev.severityScore);
      if (typeof ev.toneScore === "number") prev.gdeltTone = ev.toneScore;
    }
    if (ev.provider === "imf_portwatch" && typeof ev.transitDeltaPct === "number") {
      prev.portwatchTransitDeltaPct = ev.transitDeltaPct;
    }
    if (ev.verifiedTier === "official_notice" || ev.verifiedTier === "verified_incident") {
      const expiresMs = ev.expiresAt ? Date.parse(ev.expiresAt) : Number.NaN;
      const asOfMs = Date.parse(`${asOfDate}T23:59:59.999Z`);
      if (!ev.expiresAt || (Number.isFinite(expiresMs) && expiresMs >= asOfMs)) {
        prev.officialAdvisoryActive = true;
      }
    }
    dailyByDate.set(date, prev);
  }

  const activeOfficialAdvisoriesCount = events.filter((ev) => {
    if (ev.verifiedTier !== "official_notice") return false;
    const occurredDate = ev.occurredAt.slice(0, 10);
    if (occurredDate > asOfDate) return false;
    if (!ev.expiresAt) return true;
    return ev.expiresAt.slice(0, 10) >= asOfDate;
  }).length;

  const forecast = forecastCorridor30d({
    corridorId: target,
    asOfDate,
    dailyHistory: Array.from(dailyByDate.values()),
    activeOfficialAdvisoriesCount,
  });

  const provenance: SourceProvenance[] = events
    .filter((ev) => Boolean(ev.sourceUrl) && ev.occurredAt.slice(0, 10) <= asOfDate)
    .map((ev) => ({
      sourceId: ev.eventId,
      title: `${ev.actorPrimary ?? ev.provider}: ${ev.eventCategory.replace(/_/g, " ")}`,
      url: ev.sourceUrl as string,
      publisher: ev.provider,
      jurisdictionId: target.toLowerCase(),
      perspective: "policy_owner",
      licenseTier: ev.licenseTier,
      attributionText: ev.attributionText,
      retrievedAt: ev.occurredAt,
    }));

  return { forecast, provenance };
}

app.get("/v1/corridors/forecasts", (req, res) => {
  const asOfDate = req.query.asOfDate
    ? String(req.query.asOfDate).slice(0, 10)
    : new Date().toISOString().slice(0, 10);
  const bundles = CORE_CHOKEPOINT_IDS.map((cid) =>
    computeCorridorForecastBundle(cid, asOfDate)
  );
  const forecasts = bundles.map((b) => b.forecast);
  const provenance = bundles.flatMap((b) => b.provenance).slice(0, 36);
  const gaps = Array.from(new Set(forecasts.flatMap((f) => f.unknownGaps)));
  res.json(wrapV1Envelope({ forecasts }, provenance, gaps, asOfDate));
});

app.get("/v1/corridors/forecast", (req, res) => {
  const target = String(req.query.target ?? "").trim();
  if (!target) {
    res.status(400).json({ error: "Query parameter 'target' is required" });
    return;
  }
  const asOfDate = req.query.asOfDate
    ? String(req.query.asOfDate).slice(0, 10)
    : new Date().toISOString().slice(0, 10);
  const { forecast, provenance } = computeCorridorForecastBundle(target, asOfDate);
  res.json(wrapV1Envelope(forecast, provenance, forecast.unknownGaps, asOfDate));
});

app.post("/api/elt/run", requireAdminAuth, async (_req, res) => {
  const summary = await runFullEltCycle();
  res.json(summary);
});

async function executeV1RouteEvaluate(
  body: V1RouteEvaluateRequest
): Promise<ApiEnvelope<V1RouteEvaluateResponse>> {
  const asOfDate = body.asOfDate || new Date().toISOString().slice(0, 10);
  const modality: AssetModality = body.modality ?? "hardware";
  const stops = normalizeRouteStops(body.stops, { allowEmpty: true });
  const product: ProductSpec = {
    id: `v1-prod-${Date.now()}`,
    name: body.productName.trim(),
    type: /chip|semi|gpu/i.test(body.productName)
      ? "semiconductor"
      : /battery/i.test(body.productName)
      ? "replacement_battery"
      : /e-?bike/i.test(body.productName)
      ? "ebike"
      : "custom",
    salesChannel: body.salesChannel ?? "online",
  };
  const facts: ClarifyingFacts = {
    ...DEFAULT_FACTS,
    salesChannel: body.salesChannel ?? "online",
    asOfDate,
  };

  const reports = await ensureAssessedReports({ products: [product], stops, facts });
  const originStops = stops.filter((s) => s.role === "origin");
  const sellStops = stops.filter(
    (s) => s.role === "sell" || s.role === "use" || s.role === "assemble"
  );
  const tariffs: EffectiveLaneTariff[] = [];
  for (const orig of originStops) {
    for (const dest of sellStops) {
      tariffs.push(
        ...queryEffectiveLaneTariffs({
          hs6Code: body.hs6Code,
          originId: orig.id,
          destinationId: dest.id,
          asOfDate,
        })
      );
    }
  }

  const entityHits: EntityScreeningHit[] = [];
  for (const sup of body.suppliers ?? []) {
    entityHits.push(...screenEntitiesLocally({ name: sup.name, country: sup.countryId }));
  }

  const corridorIds = new Set<string>(stops.map((s) => s.id));
  if (stops.some((s) => s.id === "tw" || s.id === "cn")) corridorIds.add("taiwan_strait");
  if (stops.some((s) => s.id === "eu" || s.id === "de" || s.id === "nl")) corridorIds.add("red_sea_suez");
  const corridorPulses = Array.from(corridorIds).map((target) =>
    queryCorridorPulseRollup({ target, windowDays: 30, asOfDate })
  );

  const activeRegFindings: string[] = [];
  const upcomingProposals: string[] = [];
  let passedChecks = 0;
  let totalChecks = 0;
  const unknownGaps: string[] = [];
  const provenance: SourceProvenance[] = [];
  const whatAffectsWhat: CausalPropagationPath[] = [];

  // Query ArcadeDB causal graph for real multi-hop regulatory/supply-chain edges
  const stopKeys = stops.map((s) => `'${s.id.replace(/[^a-z0-9_-]/gi, "")}'`).join(", ");
  let graphCausalOk = false;
  try {
    const graphRes = await octoClient.queryGraph<{
      fromKey?: string;
      relType?: string;
      toKey?: string;
      title?: string;
      sourceUrl?: string;
    }>(
      `SELECT @type AS relType, out.key AS fromKey, in.key AS toKey, out.title AS title, out.sourceUrl AS sourceUrl FROM E WHERE out.key IN [${stopKeys}] OR in.key IN [${stopKeys}] LIMIT 25`,
      "sql",
      "default"
    );
    graphCausalOk = graphRes.ok;
    if (graphRes.ok && Array.isArray(graphRes.rows)) {
      for (const row of graphRes.rows.slice(0, 6)) {
        if (!row.fromKey || !row.toKey) continue;
        whatAffectsWhat.push({
          triggerNodeType: "LegalInstrument",
          triggerLabel: String(row.title ?? row.fromKey),
          hops: [
            {
              relation: String(row.relType ?? "APPLIES_TO"),
              targetNodeType: "Jurisdiction",
              targetLabel: String(row.toKey).toUpperCase(),
            },
          ],
          impactSummary: `Graph edge ${row.fromKey} -> ${row.relType ?? "APPLIES_TO"} -> ${row.toKey}.`,
          mitigationLever: null,
          sourceUrl: row.sourceUrl ? String(row.sourceUrl) : null,
        });
      }
    }
  } catch {
    graphCausalOk = false;
  }
  if (!graphCausalOk) {
    unknownGaps.push("causal_graph_unavailable");
  }

  for (const rep of reports) {
    if (!rep.reviewedChecklist) {
      unknownGaps.push(`Jurisdiction '${rep.jurisdictionName}' has no reviewed compliance checklist yet.`);
    }
    for (const prop of rep.upcomingProposals) {
      upcomingProposals.push(`${rep.jurisdictionName}: ${prop.title}`);
    }
    for (const item of rep.activeChecks) {
      totalChecks += 1;
      if (item.outcome === "pass") passedChecks += 1;
      else activeRegFindings.push(`${rep.jurisdictionName}: ${item.title}`);
    }
    for (const [idx, src] of rep.sources.slice(0, 3).entries()) {
      provenance.push({
        sourceId: `${rep.jurisdictionId}-src-${idx + 1}`,
        title: src.title,
        url: src.url,
        publisher: src.publisher,
        jurisdictionId: rep.jurisdictionId,
        perspective: rep.reviewedChecklist ? "policy_owner" : "ai_research",
        licenseTier: "open_attribution",
        attributionText: src.publisher,
        retrievedAt: new Date().toISOString(),
      });
    }
  }

  for (const t of tariffs) {
    if (t.stackedNonFtaPct > 0) {
      whatAffectsWhat.push({
        triggerNodeType: "TariffRule",
        triggerLabel: `HS ${t.hs6Code} (${t.originId.toUpperCase()} -> ${t.destinationId.toUpperCase()}) ${t.stackedNonFtaPct}%`,
        hops: [
          { relation: "APPLIES_TO_LANE", targetNodeType: "Jurisdiction", targetLabel: t.destinationId.toUpperCase() },
        ],
        impactSummary: `Stacked non-FTA duty is ${t.stackedNonFtaPct}%${t.ftaProgram ? ` (vs ${t.bestFtaPct}% under ${t.ftaProgram})` : ""}.`,
        mitigationLever: t.ftaProgram ? `Qualify under ${t.ftaProgram} (${t.requiredRvcPct ?? 50}% RVC)` : null,
        sourceUrl: t.sourceUrls[0] ?? null,
      });
    }
  }
  for (const h of entityHits) {
    whatAffectsWhat.push({
      triggerNodeType: "SanctionedEntity",
      triggerLabel: `${h.canonicalName} (${h.effectiveProgram})`,
      hops: [
        {
          relation: h.inheritedViaOwnershipContagion ? "OWNED_50_PCT_BY" : "LISTED_UNDER",
          targetNodeType: "SanctionProgram",
          targetLabel: h.effectiveProgram,
        },
      ],
      impactSummary: `Supplier matched ${h.canonicalName} (${h.effectiveRestriction}).`,
      mitigationLever: "Replace supplier with non-listed alternate before export filing.",
      sourceUrl: h.sourceUrl,
    });
  }

  const maxDuty = tariffs.length > 0 ? Math.max(...tariffs.map((t) => t.stackedNonFtaPct)) : null;
  const maxCorridorSev = corridorPulses
    .map((c) => c.verifiedMeanSeverity)
    .filter((v): v is number => v !== null);
  const sanctionsCoverage = getSanctionsCoverageStatus();
  const primaryOrigin = originStops[0]?.id ?? "";
  const primarySell = sellStops[0]?.id ?? "";
  const tariffCoverage =
    primaryOrigin && primarySell
      ? getTariffCoverageStatus(primaryOrigin, primarySell)
      : { verifiedFull: false, missingDatasets: ["missing_origin_or_sell_stop"] };

  if ((body.suppliers?.length ?? 0) > 0 && entityHits.length === 0 && !sanctionsCoverage.verifiedFull) {
    unknownGaps.push(
      `Sanctions screening coverage incomplete: ${sanctionsCoverage.missingDatasets.join(", ")}.`
    );
  }
  if (maxDuty === 0 && !tariffCoverage.verifiedFull) {
    unknownGaps.push(
      `Zero-duty tariff verification incomplete: ${tariffCoverage.missingDatasets.join(", ")}.`
    );
  }

  const pillars: Record<RiskPillarKey, RiskPillarMeasure> = {
    regulatory_and_enforcement: {
      pillar: "regulatory_and_enforcement",
      label: "Regulatory & Enforcement",
      status: totalChecks === 0 ? "unknown" : activeRegFindings.length > 0 ? "action_required" : "verified_clear",
      numerator: totalChecks > 0 ? passedChecks : null,
      denominator: totalChecks > 0 ? totalChecks : null,
      measuredUnit: "reviewed active checks passed",
      headlineValue: totalChecks > 0 ? `${passedChecks} of ${totalChecks} active checks passed` : "Unknown (no reviewed stops)",
      activeFindings: activeRegFindings,
      upcomingProposals,
      evidenceCount: provenance.length,
    },
    tariffs_and_origin: {
      pillar: "tariffs_and_origin",
      label: "Tariffs & Origin",
      status:
        maxDuty === null
          ? "unknown"
          : maxDuty >= 20
          ? "action_required"
          : maxDuty > 0
          ? "duty_applicable"
          : tariffCoverage.verifiedFull
          ? "verified_clear"
          : "unverified_coverage",
      numerator: maxDuty,
      denominator: maxDuty !== null ? 100 : null,
      measuredUnit: "stacked duty %",
      headlineValue: maxDuty !== null ? `${maxDuty}% peak stacked duty` : "Unknown (no HS/lane tariff matched)",
      activeFindings: tariffs.map((t) => `HS ${t.hs6Code} ${t.originId.toUpperCase()}->${t.destinationId.toUpperCase()}: ${t.stackedNonFtaPct}%`),
      upcomingProposals: [],
      evidenceCount: tariffs.length,
    },
    geopolitical_and_corridor: {
      pillar: "geopolitical_and_corridor",
      label: "Geopolitical & Corridor",
      status: maxCorridorSev.length === 0 ? "unknown" : Math.max(...maxCorridorSev) >= 7 ? "action_required" : "advisory_signal",
      numerator: maxCorridorSev.length > 0 ? Math.max(...maxCorridorSev) : null,
      denominator: maxCorridorSev.length > 0 ? 10 : null,
      measuredUnit: "verified severity (0-10)",
      headlineValue: maxCorridorSev.length > 0 ? `Peak corridor severity ${Math.max(...maxCorridorSev)}/10` : "Unknown (no active corridor notices)",
      activeFindings: corridorPulses.filter((c) => c.verifiedIncidentsCount > 0).map((c) => `${c.targetId}: ${c.verifiedIncidentsCount} verified notices`),
      upcomingProposals: [],
      evidenceCount: corridorPulses.reduce((s, c) => s + c.verifiedIncidentsCount, 0),
    },
    supplier_and_entity: {
      pillar: "supplier_and_entity",
      label: "Supplier & Entity Screening",
      status:
        (body.suppliers?.length ?? 0) === 0
          ? "unknown"
          : entityHits.length > 0
          ? "safety_or_sanction_block"
          : sanctionsCoverage.verifiedFull
          ? "verified_clear"
          : "unverified_coverage",
      numerator: (body.suppliers?.length ?? 0) > 0 ? entityHits.length : null,
      denominator: (body.suppliers?.length ?? 0) > 0 ? body.suppliers!.length : null,
      measuredUnit: "CSL restricted hits",
      headlineValue:
        (body.suppliers?.length ?? 0) === 0
          ? "Unknown (no suppliers provided)"
          : entityHits.length > 0
          ? `${entityHits.length} restricted-party hits`
          : sanctionsCoverage.verifiedFull
          ? "0 restricted-party hits (verified full coverage)"
          : "0 hits (unverified coverage — bulk sanctions manifests incomplete)",
      activeFindings: entityHits.map((h) => `${h.canonicalName} (${h.effectiveProgram})`),
      upcomingProposals: [],
      evidenceCount: entityHits.length,
    },
    tech_ai_and_capital: {
      pillar: "tech_ai_and_capital",
      label: "Tech, AI & Cross-Border Capital",
      status: body.eccnCode || body.ventureContext ? "advisory_signal" : "unknown",
      numerator: null,
      denominator: null,
      measuredUnit: "export / OISP screening",
      headlineValue: body.eccnCode
        ? `ECCN ${body.eccnCode} export review`
        : body.ventureContext
        ? `Cross-border VC (${body.ventureContext.investorCountryId.toUpperCase()} -> ${body.ventureContext.targetCountryId.toUpperCase()})`
        : "Unknown (no ECCN or VC context provided)",
      activeFindings: body.eccnCode ? [`Check EAR/dual-use license requirements for ${body.eccnCode}`] : [],
      upcomingProposals: modality === "ai_model" ? ["EU AI Act (2024/1689) high-risk deadlines"] : [],
      evidenceCount: 0,
    },
  };

  if ((body.suppliers?.length ?? 0) === 0) unknownGaps.push("No suppliers provided for restricted-party screening.");
  if (tariffs.length === 0) unknownGaps.push("No cached tariff schedule matched the requested origin/destination/HS6.");

  const riskProfile: FivePillarRiskProfile = {
    scopeVersion: "grc-5pillar-v1",
    asOfDate,
    modality,
    pillars,
    whatAffectsWhat,
  };

  return wrapV1Envelope(
    {
      productName: body.productName,
      modality,
      stops: stops.map((s) => ({
        id: s.id,
        name: getVerifiedPortalForJurisdiction(s.id)?.name ?? s.id.toUpperCase(),
        role: s.role,
        coverage: JURISDICTION_ATLAS.find((j) => j.id === s.id)?.reviewedChecklist ? "reviewed" : "unreviewed",
      })),
      riskProfile,
      tariffs,
      entityHits,
      corridorPulses,
    },
    provenance.slice(0, 20),
    unknownGaps,
    asOfDate
  );
}

app.post("/v1/routes/evaluate", async (req, res) => {
  const body = (req.body ?? {}) as Partial<V1RouteEvaluateRequest>;
  if (!body.productName || !Array.isArray(body.stops) || body.stops.length === 0) {
    res.status(400).json({ error: "'productName' and non-empty 'stops' array are required" });
    return;
  }
  const envelope = await executeV1RouteEvaluate(body as V1RouteEvaluateRequest);
  res.json(envelope);
});

app.get("/v1/openapi.json", (_req, res) => {
  res.json({
    openapi: "3.1.0",
    info: {
      title: "Global Risk Classifier Open Data API",
      version: "1.0.0",
      description:
        "Free & open-source global regulatory, customs/tariff, restricted-party sanctions, and corridor disruption API + JSON-RPC 2.0 MCP server.",
    },
    servers: [{ url: "/" }],
    "x-coverage": {
      jurisdictionsTotal: VERIFIED_JURISDICTION_PORTALS.length,
      scoreBenchmarkMarkets: VERIFIED_JURISDICTION_PORTALS.filter((p) => p.isScoreBenchmarkMarket).length,
      nonCommercialFeedsEnabled: process.env.ENABLE_NC_RESEARCH_FEEDS === "true",
      mcpToolsCount: V1_MCP_TOOL_DEFINITIONS.length,
    },
    paths: {
      "/v1/regulations/search": {
        get: {
          operationId: "search_regulations",
          summary: "Search primary-source-cited active laws, pending bills, and enforcement alerts",
          parameters: [
            { name: "q", in: "query", required: true, schema: { type: "string" } },
            { name: "jurisdiction", in: "query", schema: { type: "string" } },
            { name: "domain", in: "query", schema: { type: "string" } },
            { name: "modality", in: "query", schema: { type: "string" } },
            { name: "asOfDate", in: "query", schema: { type: "string" } },
            { name: "allowLiveFallback", in: "query", schema: { type: "boolean" } },
            { name: "limit", in: "query", schema: { type: "integer" } },
          ],
          responses: { "200": { description: "Envelope with activeRules, pendingProposals, enforcementAndRecalls, provenance, and unknownGaps" } },
        },
      },
      "/v1/tariffs/lookup": {
        get: {
          operationId: "lookup_route_tariffs",
          summary: "Look up stacked non-FTA duties vs FTA preferential rates by trade lane and HS6 code",
          parameters: [
            { name: "origin", in: "query", required: true, schema: { type: "string" } },
            { name: "destination", in: "query", required: true, schema: { type: "string" } },
            { name: "hsCode", in: "query", schema: { type: "string" } },
            { name: "asOfDate", in: "query", schema: { type: "string" } },
          ],
          responses: { "200": { description: "EffectiveLaneTariff[] envelope" } },
        },
      },
      "/v1/entities/screen": {
        get: {
          operationId: "screen_restricted_party",
          summary: "Screen suppliers, funds, or counterparties against sanctions lists with 50% ownership contagion",
          parameters: [
            { name: "name", in: "query", required: true, schema: { type: "string" } },
            { name: "country", in: "query", schema: { type: "string" } },
            { name: "minScore", in: "query", schema: { type: "number" } },
          ],
          responses: { "200": { description: "EntityScreeningHit[] envelope" } },
        },
      },
      "/v1/corridors/pulse": {
        get: {
          operationId: "get_corridor_pulse",
          summary: "Retrieve rolling 7-day or 30-day geopolitical and maritime corridor disruption rollups",
          parameters: [
            { name: "target", in: "query", required: true, schema: { type: "string" } },
            { name: "windowDays", in: "query", schema: { type: "integer", enum: [7, 30] } },
            { name: "asOfDate", in: "query", schema: { type: "string" } },
          ],
          responses: { "200": { description: "CorridorPulseRollup envelope" } },
        },
      },
      "/v1/corridors/forecast": {
        get: {
          operationId: "get_corridor_forecast",
          summary: "Retrieve calibrated point-in-time 30-day statistical corridor disruption forecast",
          parameters: [
            { name: "target", in: "query", required: true, schema: { type: "string" } },
            { name: "asOfDate", in: "query", schema: { type: "string" } },
          ],
          responses: { "200": { description: "CorridorDisruptionForecast envelope (kind: statistical_forecast)" } },
        },
      },
      "/v1/datasets/manifests": {
        get: {
          operationId: "list_dataset_manifests",
          summary: "Inspect DuckLake dataset manifests and completeness statuses",
          responses: { "200": { description: "DatasetManifest[] envelope" } },
        },
      },
      "/v1/routes/evaluate": {
        post: {
          operationId: "evaluate_global_risk",
          summary: "Evaluate transparent 5-Pillar risk profile and multi-hop causal propagation paths",
          responses: { "200": { description: "V1RouteEvaluateResponse envelope" } },
        },
      },
      "/v1/mcp": {
        post: {
          operationId: "mcp_jsonrpc",
          summary: "Model Context Protocol (MCP) JSON-RPC 2.0 endpoint exposing 5 global risk tools",
          responses: { "200": { description: "JSON-RPC 2.0 response" } },
        },
      },
    },
  });
});

app.post("/v1/mcp", async (req, res) => {
  const rpc = (req.body ?? {}) as {
    jsonrpc?: string;
    id?: string | number | null;
    method?: string;
    params?: Record<string, unknown>;
  };
  const id = rpc.id ?? null;
  const method = String(rpc.method ?? "").trim();

  if (method === "initialize") {
    res.json({
      jsonrpc: "2.0",
      id,
      result: {
        protocolVersion: "2024-11-05",
        capabilities: { tools: {} },
        serverInfo: { name: "global-risk-classifier-mcp", version: "1.0.0" },
      },
    });
    return;
  }

  if (method === "notifications/initialized") {
    res.json({ jsonrpc: "2.0", id, result: { ok: true } });
    return;
  }

  if (method === "tools/list") {
    res.json({
      jsonrpc: "2.0",
      id,
      result: {
        tools: V1_MCP_TOOL_DEFINITIONS.map((t) => ({
          name: t.name,
          description: t.description,
          inputSchema: t.inputSchema,
        })),
      },
    });
    return;
  }

  if (method === "tools/call") {
    const toolName = String(rpc.params?.name ?? "").trim();
    const args = (rpc.params?.arguments ?? {}) as Record<string, unknown>;
    try {
      let payload: unknown;
      if (toolName === "search_regulations") {
        const q = String(args.q ?? "").trim();
        if (!q) {
          res.status(400).json({ jsonrpc: "2.0", id, error: { code: -32602, message: "'q' is required" } });
          return;
        }
        payload = await executeV1RegulationsSearch({
          q,
          jurisdiction: args.jurisdiction ? String(args.jurisdiction) : undefined,
          domain: args.domain ? (String(args.domain) as ScoreDomain) : undefined,
          modality: args.modality ? (String(args.modality) as AssetModality) : undefined,
          asOfDate: args.asOfDate ? String(args.asOfDate) : undefined,
          allowLiveFallback: Boolean(args.allowLiveFallback),
        });
      } else if (toolName === "lookup_route_tariffs") {
        const origin = String(args.origin ?? "").trim().toLowerCase();
        const destination = String(args.destination ?? "").trim().toLowerCase();
        if (!origin || !destination) {
          res.status(400).json({ jsonrpc: "2.0", id, error: { code: -32602, message: "'origin' and 'destination' are required" } });
          return;
        }
        const hsCode = args.hsCode ? String(args.hsCode) : undefined;
        const asOfDate = args.asOfDate ? String(args.asOfDate) : undefined;
        const tariffs = queryEffectiveLaneTariffs({ hs6Code: hsCode, originId: origin, destinationId: destination, asOfDate });
        payload = wrapV1Envelope(
          { origin, destination, hsCode: hsCode ?? null, tariffs },
          [],
          tariffs.length === 0 ? [`No verified tariff schedule cached yet for ${origin.toUpperCase()} -> ${destination.toUpperCase()}.`] : [],
          asOfDate
        );
      } else if (toolName === "screen_restricted_party") {
        const name = String(args.name ?? "").trim();
        if (!name) {
          res.status(400).json({ jsonrpc: "2.0", id, error: { code: -32602, message: "'name' is required" } });
          return;
        }
        const hits = screenEntitiesLocally({
          name,
          country: args.country ? String(args.country) : undefined,
        });
        payload = wrapV1Envelope({ query: name, normalizedTokens: normalizeEntityTokens(name), hits }, [], []);
      } else if (toolName === "get_corridor_pulse") {
        const target = String(args.target ?? "").trim();
        if (!target) {
          res.status(400).json({ jsonrpc: "2.0", id, error: { code: -32602, message: "'target' is required" } });
          return;
        }
        const windowDays: 7 | 30 = Number(args.windowDays) === 7 ? 7 : 30;
        const pulse = queryCorridorPulseRollup({ target, windowDays });
        payload = wrapV1Envelope(pulse, [], []);
      } else if (toolName === "evaluate_global_risk") {
        const evalReq = args as unknown as Partial<V1RouteEvaluateRequest>;
        if (!evalReq.productName || !Array.isArray(evalReq.stops) || evalReq.stops.length === 0) {
          res.status(400).json({ jsonrpc: "2.0", id, error: { code: -32602, message: "'productName' and non-empty 'stops' are required" } });
          return;
        }
        payload = await executeV1RouteEvaluate(evalReq as V1RouteEvaluateRequest);
      } else {
        res.status(404).json({ jsonrpc: "2.0", id, error: { code: -32601, message: `Unknown MCP tool: ${toolName}` } });
        return;
      }

      res.json({
        jsonrpc: "2.0",
        id,
        result: {
          content: [{ type: "text", text: JSON.stringify(payload, null, 2) }],
          structuredContent: payload,
        },
      });
      return;
    } catch (err) {
      res.status(500).json({
        jsonrpc: "2.0",
        id,
        error: { code: -32603, message: err instanceof Error ? err.message : String(err) },
      });
      return;
    }
  }

  res.status(400).json({
    jsonrpc: "2.0",
    id,
    error: { code: -32601, message: `Unsupported MCP method: ${method}` },
  });
});

// Serve built frontend in production (never cache index.html so Refresh always loads the newest build!)
const distDir = path.resolve(process.cwd(), "dist");
app.use(
  express.static(distDir, {
    setHeaders: (res, filePath) => {
      if (filePath.endsWith(".html")) {
        res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
      } else if (filePath.includes(`${path.sep}assets${path.sep}`)) {
        res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
      }
    },
  })
);
app.get("*", (req, res, next) => {
  if (req.path.startsWith("/api") || req.path.startsWith("/v1")) {
    next();
    return;
  }
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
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
      startEltScheduler();
      app.listen(port, () => {
        console.log(
          `Global Risk Classifier API listening on http://localhost:${port} (storage: ${mode})`
        );
        if (process.env.NODE_ENV !== "test") {
          void hydrateCorridorEventsFromGraph()
            .then((hydrated) => {
              if (hydrated > 0) {
                console.log(`Hydrated ${hydrated} corridor events from Octo graph`);
              }
            })
            .catch((err) => console.warn("Corridor graph hydration skipped:", err))
            .finally(() => {
              warmUpLiveFeedsOnStartup().catch((err) =>
                console.warn("Startup live-feed warm-up failed:", err)
              );
            });
        }
      });
    })
    .catch((err) => {
      console.error("Startup error:", err);
      process.exit(1);
    });
}

export { app };
