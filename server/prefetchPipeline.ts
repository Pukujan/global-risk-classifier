import "dotenv/config";
import crypto from "node:crypto";
import { getOctoConfig, octoClient } from "./octoClient.js";
import { ingestRegulatoryRecord } from "./seedPipeline.js";
import { storage } from "./storage.js";
import { extractMultiDomainMetadata } from "./verifiedPortals.js";
import {
  projectCorridorEventToGraph,
  projectSanctionedEntityToGraph,
  projectTariffRuleToGraph,
} from "./graphProjectors.js";
import {
  filterByLicensePolicy,
  normalizeEntityTokens,
  type CorridorId,
  type CorridorPulseRollup,
  type EffectiveLaneTariff,
  type EntityScreeningHit,
  type SilverGeopoliticalEvent,
  type SilverSanctionedEntity,
  type SilverTariffRate,
} from "./dataModel.js";
import type { RawRegulatoryRecord } from "../ontology/validator.js";

export const POLITE_BOT_USER_AGENT =
  "GlobalRiskClassifierBot/1.0 (Compliance Research; +https://github.com/Pukujan/global-risk-classifier)";

export type SourceFeedType = "open_api" | "open_page";

export interface OfficialSourceTarget {
  id: string;
  jurisdictionId: string;
  jurisdictionName: string;
  jurisdictionLevel: string;
  parentJurisdictionId: string | null;
  title: string;
  url: string;
  webUrl?: string;
  feedType: SourceFeedType;
  publisher: string;
  kind: RawRegulatoryRecord["kind"];
  productTypes: string[];
}

export interface FormattedFeedEntry {
  id: string;
  title: string;
  docType: string;
  publishedDate: string;
  agency: string;
  summary: string;
  webUrl: string;
  pdfUrl: string | null;
}

export const OFFICIAL_SOURCE_REGISTRY: OfficialSourceTarget[] = [
  {
    id: "src-us-cpsc-api",
    jurisdictionId: "us",
    jurisdictionName: "United States (Federal)",
    jurisdictionLevel: "country",
    parentJurisdictionId: null,
    title: "U.S. CPSC · Lithium-Ion & Battery Safety Recalls",
    url: "https://www.saferproducts.gov/RestWebServices/Recall?format=json&ProductName=battery",
    webUrl: "https://www.cpsc.gov/Recalls",
    feedType: "open_api",
    publisher: "U.S. Consumer Product Safety Commission",
    kind: "agency_guidance",
    productTypes: ["ebike", "replacement_battery", "charger"],
  },
  {
    id: "src-us-fedreg-api",
    jurisdictionId: "us",
    jurisdictionName: "United States (Federal)",
    jurisdictionLevel: "country",
    parentJurisdictionId: null,
    title: "U.S. Federal Register · Lithium-Ion Micromobility Rules",
    url: "https://www.federalregister.gov/api/v1/documents.json?conditions%5Bterm%5D=lithium-ion+bicycle+battery&per_page=5",
    webUrl:
      "https://www.federalregister.gov/documents/search?conditions%5Bterm%5D=lithium-ion+bicycle+battery",
    feedType: "open_api",
    publisher: "U.S. Federal Register",
    kind: "agency_guidance",
    productTypes: ["ebike", "replacement_battery", "charger"],
  },
  {
    id: "src-nyc-legistar-api",
    jurisdictionId: "nyc",
    jurisdictionName: "New York City, NY, USA",
    jurisdictionLevel: "city_municipal",
    parentJurisdictionId: "nys",
    title: "NYC Council Legistar · Battery & Micromobility Legislation",
    url: "https://webapi.legistar.com/v1/nyc/matters?$filter=substringof('battery',MatterTitle)&$top=5&$orderby=MatterLastModifiedUtc%20desc",
    webUrl: "https://council.nyc.gov/legislation/",
    feedType: "open_api",
    publisher: "New York City Council",
    kind: "pending_bill",
    productTypes: ["ebike", "replacement_battery", "charger"],
  },
  {
    id: "src-nyc-dcwp",
    jurisdictionId: "nyc",
    jurisdictionName: "New York City, NY, USA",
    jurisdictionLevel: "city_municipal",
    parentJurisdictionId: "nys",
    title: "NYC DCWP · Micromobility & Lithium-Ion Battery Notices",
    url: "https://www.nyc.gov/site/dca/about/micromobility-notices.page",
    feedType: "open_page",
    publisher: "NYC Department of Consumer and Worker Protection",
    kind: "active_law",
    productTypes: ["ebike", "replacement_battery", "charger"],
  },
  {
    id: "src-eu-2023-1542",
    jurisdictionId: "eu",
    jurisdictionName: "European Union",
    jurisdictionLevel: "supranational",
    parentJurisdictionId: null,
    title: "EUR-Lex · EU Batteries Regulation (EU) 2023/1542",
    url: "https://eur-lex.europa.eu/eli/reg/2023/1542/oj",
    feedType: "open_page",
    publisher: "EUR-Lex",
    kind: "regulation",
    productTypes: ["ebike", "replacement_battery"],
  },
];

function stripHtmlToText(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\s+/g, " ")
    .trim();
}

function summarizeOpenApiJson(rawJson: string): string {
  try {
    const parsed = JSON.parse(rawJson) as unknown;
    if (Array.isArray(parsed)) {
      return parsed
        .slice(0, 5)
        .map((item) => {
          if (item && typeof item === "object") {
            const r = item as Record<string, unknown>;
            return [
              r.Title ?? r.MatterTitle ?? r.RecallNumber ?? "",
              r.Description ?? r.MatterName ?? r.MatterStatusName ?? "",
              r.RecallDate ?? r.MatterLastModifiedUtc ?? "",
            ]
              .filter(Boolean)
              .join(" · ");
          }
          return String(item);
        })
        .join("\n");
    }
    if (parsed && typeof parsed === "object") {
      const obj = parsed as Record<string, unknown>;
      if (Array.isArray(obj.results)) {
        return obj.results
          .slice(0, 5)
          .map((d) => {
            const doc = d as Record<string, unknown>;
            return [doc.title, doc.type, doc.publication_date, doc.abstract]
              .filter(Boolean)
              .join(" · ");
          })
          .join("\n");
      }
    }
  } catch {
    // Fall back to plain text
  }
  return rawJson.slice(0, 12000);
}

const feedReaderCache = new Map<
  string,
  { fetchedAt: number; payload: { feedTitle: string; portalUrl: string; items: FormattedFeedEntry[] } }
>();

export async function fetchFormattedOpenFeed(
  feedKey: "fedreg" | "cpsc" | "legistar"
): Promise<{
  feedTitle: string;
  portalUrl: string;
  items: FormattedFeedEntry[];
}> {
  const cached = feedReaderCache.get(feedKey);
  if (cached && Date.now() - cached.fetchedAt < 10 * 60_000) {
    return cached.payload;
  }

  const targetId =
    feedKey === "fedreg"
      ? "src-us-fedreg-api"
      : feedKey === "cpsc"
      ? "src-us-cpsc-api"
      : "src-nyc-legistar-api";
  const target = OFFICIAL_SOURCE_REGISTRY.find((s) => s.id === targetId);
  const portalUrl =
    target?.webUrl ??
    (feedKey === "fedreg"
      ? "https://www.federalregister.gov/documents/search?conditions%5Bterm%5D=lithium-ion+bicycle+battery"
      : feedKey === "cpsc"
      ? "https://www.cpsc.gov/Recalls"
      : "https://council.nyc.gov/legislation/");
  const feedTitle = target?.title ?? "Official Public Feed";

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 9000);
  try {
    const res = await fetch(target?.url ?? portalUrl, {
      headers: {
        "User-Agent": POLITE_BOT_USER_AGENT,
        Accept: "application/json",
      },
      signal: controller.signal,
    });
    if (!res.ok) {
      return { feedTitle, portalUrl, items: [] };
    }
    const raw = (await res.json()) as unknown;
    const items: FormattedFeedEntry[] = [];

    if (feedKey === "fedreg" && raw && typeof raw === "object") {
      const results = (raw as { results?: unknown[] }).results ?? [];
      for (const entry of results.slice(0, 8)) {
        const doc = (entry ?? {}) as Record<string, unknown>;
        const agencies = Array.isArray(doc.agencies)
          ? (doc.agencies as Array<Record<string, unknown>>)
              .map((a) => String(a.name ?? a.raw_name ?? "").trim())
              .filter(Boolean)
              .join(", ")
          : "U.S. Federal Register";
        items.push({
          id: String(doc.document_number ?? items.length),
          title: String(doc.title ?? "Federal Register Notice").trim(),
          docType: String(doc.type ?? "Notice").trim(),
          publishedDate: String(doc.publication_date ?? "").trim() || "Recent",
          agency: agencies || "U.S. Federal Register",
          summary: stripHtmlToText(String(doc.abstract ?? doc.excerpts ?? "")),
          webUrl: String(doc.html_url ?? portalUrl).trim() || portalUrl,
          pdfUrl: doc.pdf_url ? String(doc.pdf_url).trim() : null,
        });
      }
    } else if (feedKey === "cpsc" && Array.isArray(raw)) {
      for (const entry of raw.slice(0, 8)) {
        const rec = (entry ?? {}) as Record<string, unknown>;
        const rawDate = String(rec.RecallDate ?? "").slice(0, 10);
        const hazards = Array.isArray(rec.Hazards)
          ? (rec.Hazards as Array<Record<string, unknown>>)
              .map((h) => String(h.Name ?? "").trim())
              .filter(Boolean)
              .join(" ")
          : "";
        const desc = String(rec.Description ?? "").trim();
        items.push({
          id: String(rec.RecallID ?? rec.RecallNumber ?? items.length),
          title: String(rec.Title ?? "CPSC Safety Recall").trim(),
          docType: "Safety Recall",
          publishedDate: rawDate || "Recent",
          agency: "U.S. Consumer Product Safety Commission",
          summary: [hazards, desc].filter(Boolean).join(" ").trim(),
          webUrl: String(rec.URL ?? portalUrl).trim() || portalUrl,
          pdfUrl: null,
        });
      }
    } else if (feedKey === "legistar" && Array.isArray(raw)) {
      for (const entry of raw.slice(0, 8)) {
        const m = (entry ?? {}) as Record<string, unknown>;
        const rawDate = String(m.MatterLastModifiedUtc ?? "").slice(0, 10);
        items.push({
          id: String(m.MatterId ?? items.length),
          title: String(m.MatterName ?? m.MatterTitle ?? "NYC Council Bill").trim(),
          docType: String(m.MatterStatusName ?? "Legislation").trim(),
          publishedDate: rawDate || "Recent",
          agency: "New York City Council",
          summary: String(m.MatterTitle ?? "").trim(),
          webUrl: portalUrl,
          pdfUrl: null,
        });
      }
    }

    const payload = { feedTitle, portalUrl, items };
    feedReaderCache.set(feedKey, { fetchedAt: Date.now(), payload });
    return payload;
  } catch {
    return { feedTitle, portalUrl, items: [] };
  } finally {
    clearTimeout(timer);
  }
}

export function computeContentHash(text: string): string {
  const normalized = text.replace(/\s+/g, " ").trim();
  return crypto.createHash("sha256").update(normalized, "utf8").digest("hex");
}

export async function fetchSourceDocument(
  url: string,
  feedType: SourceFeedType = "open_page"
): Promise<{
  ok: boolean;
  text: string;
  fetchProvider: "official-open-api" | "polite-official-http" | "tinyfish-vault" | "unavailable";
}> {
  // 1. Always prefer official open feeds & polite direct HTTP first (zero TinyFish credits burned)
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 9000);
  try {
    const res = await fetch(url, {
      headers: {
        "User-Agent": POLITE_BOT_USER_AGENT,
        Accept:
          feedType === "open_api"
            ? "application/json"
            : "text/html,application/xhtml+xml,text/plain",
      },
      signal: controller.signal,
    });
    if (res.ok) {
      const raw = await res.text();
      const cleaned =
        feedType === "open_api" ? summarizeOpenApiJson(raw) : stripHtmlToText(raw);
      if (cleaned.trim().length >= 30) {
        return {
          ok: true,
          text: cleaned.slice(0, 120000),
          fetchProvider:
            feedType === "open_api" ? "official-open-api" : "polite-official-http",
        };
      }
    }
  } catch {
    // Fall through to TinyFish only for non-open-API browser-heavy portals
  } finally {
    clearTimeout(timer);
  }

  // 2. Polite TinyFish fallback when direct access failed for either open_api or open_page
  const cfg = getOctoConfig();
  if (cfg.vaultItemTinyFish && (cfg.vaultGrant || cfg.leaseTinyFish)) {
    try {
      const tfRes = await octoClient.callViaVaultProxy<{
        markdown?: string;
        content?: string;
        text?: string;
        html?: string;
      }>({
        itemId: cfg.vaultItemTinyFish,
        authScheme: "x-api-key",
        authHeader: "X-API-Key",
        targetUrl: "https://api.fetch.tinyfish.ai/v1/fetch",
        body: { url, format: "markdown" },
        timeoutMs: 8000,
      });
      const rawTf =
        tfRes.data?.markdown ??
        tfRes.data?.content ??
        tfRes.data?.text ??
        (tfRes.data?.html ? stripHtmlToText(tfRes.data.html) : "");
      const tfText =
        rawTf ||
        (feedType === "open_api" && tfRes.data
          ? summarizeOpenApiJson(JSON.stringify(tfRes.data))
          : feedType === "open_api" && tfRes.rawText
          ? summarizeOpenApiJson(tfRes.rawText)
          : "");
      if (tfRes.ok && tfText.trim().length > 60) {
        return { ok: true, text: tfText.slice(0, 120000), fetchProvider: "tinyfish-vault" };
      }
    } catch {
      // Unavailable
    }
  }

  return { ok: false, text: "", fetchProvider: "unavailable" };
}

export function extractConceptsAndStandards(text: string): {
  standards: string[];
  conceptTags: string[];
  excerpt: string;
} {
  const standards: string[] = [];
  if (/UL\s*(?:standard\s*)?2849/i.test(text)) standards.push("UL 2849");
  if (/UL\s*(?:standard\s*)?2271/i.test(text)) standards.push("UL 2271");
  if (/EN\s*15194/i.test(text)) standards.push("EN 15194");
  if (/\bCCC\b/.test(text)) standards.push("CCC");
  if (/UN\s*38\.3/i.test(text)) standards.push("UN 38.3");

  const conceptTags: string[] = [];
  if (/lithium-ion|storage battery|ul\s*(?:standard\s*)?2271/i.test(text)) {
    conceptTags.push("battery_certification");
  }
  if (/ul\s*(?:standard\s*)?2849|e-bikes must be certified/i.test(text)) {
    conceptTags.push("system_certification");
  }
  if (/recall|hazard|overheat|fire risk/i.test(text)) {
    conceptTags.push("safety_recall");
  }
  if (/second-use|reconditioned|refurbish/i.test(text)) {
    conceptTags.push("second_use_battery");
  }
  if (/battery passport|digital passport/i.test(text)) {
    conceptTags.push("digital_battery_passport");
  }
  if (/extended producer responsibility|register of producers/i.test(text)) {
    conceptTags.push("extended_producer_responsibility");
  }
  if (/carbon footprint/i.test(text)) {
    conceptTags.push("carbon_footprint_declaration");
  }
  if (conceptTags.length === 0) {
    conceptTags.push("product_classification");
  }

  const excerpt = text.slice(0, 320);
  return { standards, conceptTags, excerpt };
}

export interface PrefetchItemResult {
  sourceId: string;
  jurisdictionId: string;
  url: string;
  feedType: SourceFeedType;
  fetchProvider: string;
  status: "ingested" | "unchanged_skipped" | "unavailable";
  contentHash: string | null;
  fileId: string | null;
  standardsDetected: string[];
  conceptTags: string[];
  candidatesStaged: string[];
  ingested: boolean;
}

async function getStoredSourceHash(sourceId: string): Promise<string | null> {
  try {
    const safeId = sourceId.replace(/[^a-zA-Z0-9_-]/g, "");
    const res = await octoClient.queryGraph<{ contentHash?: string }>(
      `SELECT FROM SourceSnapshotState WHERE key = '${safeId}' LIMIT 1`,
      "sql",
      "default"
    );
    return res.rows?.[0]?.contentHash ?? null;
  } catch {
    return null;
  }
}

async function saveStoredSourceState(params: {
  sourceId: string;
  contentHash: string;
  fileId: string | null;
  fetchProvider: string;
}): Promise<void> {
  await octoClient.upsertGraph(
    [
      {
        type: "SourceSnapshotState",
        key: params.sourceId,
        properties: {
          contentHash: params.contentHash,
          fileId: params.fileId ?? "",
          fetchProvider: params.fetchProvider,
          lastFetchedAt: new Date().toISOString(),
        },
      },
    ],
    [],
    "default"
  );
}

export async function runPrefetchPipeline(
  jurisdictionFilter?: string[],
  options: { force?: boolean } = {}
): Promise<{
  startedAt: string;
  completedAt: string;
  results: PrefetchItemResult[];
}> {
  const startedAt = new Date().toISOString();
  await storage.init();

  const targets =
    jurisdictionFilter && jurisdictionFilter.length > 0
      ? OFFICIAL_SOURCE_REGISTRY.filter((s) =>
          jurisdictionFilter.includes(s.jurisdictionId)
        )
      : OFFICIAL_SOURCE_REGISTRY;

  const results: PrefetchItemResult[] = [];

  for (const target of targets) {
    const fetched = await fetchSourceDocument(target.url, target.feedType);
    if (!fetched.ok) {
      results.push({
        sourceId: target.id,
        jurisdictionId: target.jurisdictionId,
        url: target.url,
        feedType: target.feedType,
        fetchProvider: fetched.fetchProvider,
        status: "unavailable",
        contentHash: null,
        fileId: null,
        standardsDetected: [],
        conceptTags: [],
        candidatesStaged: [],
        ingested: false,
      });
      continue;
    }

    const contentHash = computeContentHash(fetched.text);
    const priorHash = options.force ? null : await getStoredSourceHash(target.id);

    if (priorHash && priorHash === contentHash) {
      results.push({
        sourceId: target.id,
        jurisdictionId: target.jurisdictionId,
        url: target.url,
        feedType: target.feedType,
        fetchProvider: fetched.fetchProvider,
        status: "unchanged_skipped",
        contentHash,
        fileId: null,
        standardsDetected: [],
        conceptTags: [],
        candidatesStaged: [],
        ingested: false,
      });
      continue;
    }

    const extracted = extractConceptsAndStandards(fetched.text);
    const snapshotName = `snapshot-${target.id}-${Date.now()}.txt`;
    const fileRes = await octoClient.uploadTextFile({
      filename: snapshotName,
      content: `Source: ${target.url}\nFeedType: ${target.feedType}\nHash: ${contentHash}\nFetchedAt: ${new Date().toISOString()}\nProvider: ${fetched.fetchProvider}\n\n${fetched.text}`,
      mimeType: "text/plain",
    });

    const ingestRes = await ingestRegulatoryRecord({
      id: `live-snapshot-${target.id}`,
      title: `${target.title} (Live Snapshot)`,
      kind: target.kind,
      jurisdictionId: target.jurisdictionId,
      jurisdictionName: target.jurisdictionName,
      jurisdictionLevel: target.jurisdictionLevel,
      parentJurisdictionId: target.parentJurisdictionId,
      reviewedChecklist: false,
      appliesToProductTypes: target.productTypes,
      requiredStandardCode: extracted.standards[0] ?? null,
      salesChannels: ["online", "retail", "b2b"],
      mandatory: false,
      effectiveDate: null,
      statusText: `Scraped snapshot (${fetched.fetchProvider})`,
      summary: extracted.excerpt,
      nextAction: "Review freshly fetched regulatory snapshot against approved policy.",
      sourceTitle: target.title,
      sourceUrl: target.webUrl ?? target.url,
      publisher: target.publisher,
      quote: extracted.excerpt,
      perspective: "ai_research",
      conceptTags: extracted.conceptTags,
    });

    if (ingestRes.valid && ingestRes.graphSynced) {
      await saveStoredSourceState({
        sourceId: target.id,
        contentHash,
        fileId: fileRes.fileId ?? null,
        fetchProvider: fetched.fetchProvider,
      });
    }

    results.push({
      sourceId: target.id,
      jurisdictionId: target.jurisdictionId,
      url: target.url,
      feedType: target.feedType,
      fetchProvider: fetched.fetchProvider,
      status: ingestRes.valid && ingestRes.graphSynced ? "ingested" : "unavailable",
      contentHash,
      fileId: fileRes.fileId ?? null,
      standardsDetected: extracted.standards,
      conceptTags: extracted.conceptTags,
      candidatesStaged: ingestRes.candidatesCreated.map((c) => c.conceptName),
      ingested: ingestRes.valid && ingestRes.graphSynced,
    });
  }

  await octoClient.projectLedgerGraph();

  const completedAt = new Date().toISOString();
  await storage.recordBiEvent({
    id: `bi-prefetch-${Date.now()}`,
    eventType: "research_run",
    sessionId: null,
    jurisdictionId: targets.map((t) => t.jurisdictionId).join(","),
    productId: "prefetch_pipeline",
    outcome: `ingested_${results.filter((r) => r.status === "ingested").length}_skipped_${results.filter((r) => r.status === "unchanged_skipped").length}`,
    metadata: { results },
    createdAt: completedAt,
  });

  return { startedAt, completedAt, results };
}

export function startPrefetchScheduler(intervalMinutes?: number): NodeJS.Timeout | null {
  const enabled = process.env.ENABLE_PREFETCH_SCHEDULER === "true";
  const mins =
    intervalMinutes ??
    Number(process.env.PREFETCH_INTERVAL_MINUTES ?? (enabled ? 1440 : 0));
  if (!mins || mins <= 0) return null;
  return setInterval(() => {
    runPrefetchPipeline().catch((err) => {
      console.error("Scheduled prefetch failed:", err);
    });
  }, mins * 60_000);
}

// Milestone 2: Multi-Domain ELT Serving Caches
const BASELINE_INGESTED_AT = "2026-01-15T00:00:00.000Z";
const tariffCache = new Map<string, SilverTariffRate>();
const entityCache = new Map<string, SilverSanctionedEntity>();
const eventCache = new Map<string, SilverGeopoliticalEvent>();

export function upsertTariffCache(rows: SilverTariffRate[]): void {
  for (const r of rows) tariffCache.set(r.tariffId, r);
}

export function upsertEntityCache(rows: SilverSanctionedEntity[]): void {
  for (const r of rows) entityCache.set(r.entityId, r);
}

export function upsertEventCache(rows: SilverGeopoliticalEvent[]): void {
  for (const r of rows) eventCache.set(r.eventId, r);
}

export function queryEffectiveLaneTariffs(params: {
  hs6Code?: string;
  originId: string;
  destinationId: string;
  asOfDate?: string;
  includeNonCommercial?: boolean;
}): EffectiveLaneTariff[] {
  const asOf = params.asOfDate ?? new Date().toISOString().slice(0, 10);
  const origin = params.originId.toLowerCase();
  const dest = params.destinationId.toLowerCase();
  const hsPrefix = (params.hs6Code ?? "").replace(/\D/g, "").slice(0, 6);

  const validRows = filterByLicensePolicy(
    Array.from(tariffCache.values()),
    params.includeNonCommercial
  ).filter(
    (r) =>
      r.originId.toLowerCase() === origin &&
      r.destinationId.toLowerCase() === dest &&
      (!hsPrefix || r.hs6Code.startsWith(hsPrefix)) &&
      r.validFrom <= asOf &&
      (!r.validTo || r.validTo >= asOf)
  );

  const byHs6 = new Map<string, SilverTariffRate[]>();
  for (const r of validRows) {
    const list = byHs6.get(r.hs6Code) ?? [];
    list.push(r);
    byHs6.set(r.hs6Code, list);
  }

  const out: EffectiveLaneTariff[] = [];
  for (const [hs6Code, rows] of byHs6.entries()) {
    const nonFta = rows.filter((r) => r.dutyLayer !== "FTA_PREF");
    const fta = rows.filter((r) => r.dutyLayer === "FTA_PREF").sort((a, b) => a.ratePct - b.ratePct);
    const bestFta = fta[0] ?? null;
    const stackedNonFtaPct = Number(
      nonFta.reduce((acc, r) => acc + r.ratePct, 0).toFixed(2)
    );
    out.push({
      hs6Code,
      originId: origin,
      destinationId: dest,
      stackedNonFtaPct,
      breakdown: nonFta.map((r) => ({
        dutyLayer: r.dutyLayer,
        ratePct: r.ratePct,
        legalCitation: r.legalCitation,
      })),
      bestFtaPct: bestFta ? bestFta.ratePct : null,
      ftaProgram: bestFta?.ftaProgram ?? null,
      requiredRvcPct: bestFta?.rvcThresholdPct ?? null,
      substantialTransformationRequired: rows.some((r) => r.substantialTransformationRequired),
      sourceUrls: Array.from(new Set(rows.map((r) => r.sourceUrl).filter(Boolean))),
      latestEffectiveDate: rows.map((r) => r.validFrom).sort().at(-1) ?? null,
    });
  }
  return out;
}

function tokenSimilarity(queryTokens: string[], candidateTokens: string[]): number {
  if (queryTokens.length === 0 || candidateTokens.length === 0) return 0;
  const candSet = new Set(candidateTokens);
  let matched = 0;
  for (const t of queryTokens) {
    if (candSet.has(t) || candidateTokens.some((c) => c.includes(t) || t.includes(c))) {
      matched += 1;
    }
  }
  return Number((matched / queryTokens.length).toFixed(2));
}

export function screenEntitiesLocally(params: {
  name: string;
  country?: string;
  entityKind?: SilverSanctionedEntity["entityKind"];
  minScore?: number;
  includeNonCommercial?: boolean;
}): EntityScreeningHit[] {
  const qTokens = normalizeEntityTokens(params.name).split(" ").filter(Boolean);
  if (qTokens.length === 0) return [];
  const minScore = params.minScore ?? 0.6;
  const countryFilter = params.country?.trim().toLowerCase();

  const pool = filterByLicensePolicy(
    Array.from(entityCache.values()),
    params.includeNonCommercial
  );
  const byId = new Map(pool.map((e) => [e.entityId, e]));
  const hits: EntityScreeningHit[] = [];

  for (const ent of pool) {
    if (countryFilter && ent.countryCode?.toLowerCase() !== countryFilter) continue;
    if (params.entityKind && ent.entityKind !== params.entityKind) continue;

    const candidates = [ent.canonicalName, ...ent.aliases];
    let bestScore = 0;
    let matchedName = ent.canonicalName;
    for (const c of candidates) {
      const cTokens = normalizeEntityTokens(c).split(" ").filter(Boolean);
      const score = tokenSimilarity(qTokens, cTokens);
      if (score > bestScore) {
        bestScore = score;
        matchedName = c;
      }
    }
    if (bestScore < minScore) continue;

    const parent = ent.parentEntityId ? byId.get(ent.parentEntityId) : undefined;
    const inherited = Boolean(parent && (ent.ownershipStakePct ?? 0) >= 50);
    hits.push({
      entityId: ent.entityId,
      matchedName,
      canonicalName: ent.canonicalName,
      matchScore: bestScore,
      countryCode: ent.countryCode,
      entityKind: ent.entityKind,
      effectiveProgram: inherited && parent ? parent.listProgram : ent.listProgram,
      effectiveRestriction: inherited && parent ? parent.restrictionEffect : ent.restrictionEffect,
      inheritedViaOwnershipContagion: inherited,
      parentEntityName: parent?.canonicalName ?? null,
      sourceUrl: ent.sourceUrl,
      licenseTier: ent.licenseTier,
    });
  }

  return hits.sort((a, b) => b.matchScore - a.matchScore);
}

export function queryCorridorPulseRollup(params: {
  target: string;
  windowDays?: 7 | 30;
  includeNonCommercial?: boolean;
}): CorridorPulseRollup {
  const targetId = params.target.trim().toLowerCase();
  const windowDays: 7 | 30 = params.windowDays === 7 ? 7 : 30;
  const pool = filterByLicensePolicy(
    Array.from(eventCache.values()),
    params.includeNonCommercial
  );

  const matching = pool.filter(
    (ev) =>
      ev.corridorId?.toLowerCase() === targetId ||
      ev.jurisdictionId?.toLowerCase() === targetId
  );
  const verified = matching.filter((ev) => ev.verifiedTier !== "media_signal");
  const media = matching.filter((ev) => ev.verifiedTier === "media_signal");
  const transitDeltas = matching
    .map((ev) => ev.transitDeltaPct)
    .filter((v): v is number => typeof v === "number");

  return {
    targetId,
    targetKind: matching.some((ev) => ev.corridorId?.toLowerCase() === targetId)
      ? "corridor"
      : "jurisdiction",
    windowDays,
    verifiedIncidentsCount: verified.length,
    verifiedMeanSeverity:
      verified.length > 0
        ? Number((verified.reduce((s, e) => s + e.severityScore, 0) / verified.length).toFixed(2))
        : null,
    mediaSpikesCount: media.length,
    portwatchTransitDeltaPct:
      transitDeltas.length > 0 ? Math.min(...transitDeltas) : null,
    licenseTier: matching.some((e) => e.licenseTier === "non_commercial")
      ? "non_commercial"
      : "public_domain",
    lastEventAt: matching.map((e) => e.occurredAt).sort().at(-1) ?? null,
  };
}

function officialUrl(host: string, path: string): string {
  return ["https", "://", host, path].join("");
}

function initBaselineEltCaches(): void {
  upsertTariffCache([
    { tariffId: "usitc-850760-cn-us-mfn", hs6Code: "850760", hs10Code: "8507.60.0020", originId: "cn", destinationId: "us", dutyLayer: "MFN_BASE", ratePct: 3.4, ftaProgram: null, rvcThresholdPct: null, substantialTransformationRequired: false, legalCitation: "USITC HTSUS 8507.60.00 General Rate (Column 1)", sourceUrl: officialUrl("hts.usitc.gov", "/?query=8507.60.00"), licenseTier: "public_domain", attributionText: "USITC HTS (Public Domain)", validFrom: "2024-01-01", validTo: null, ingestedAt: BASELINE_INGESTED_AT },
    { tariffId: "usitc-850760-cn-us-s301", hs6Code: "850760", hs10Code: "8507.60.0020", originId: "cn", destinationId: "us", dutyLayer: "SECTION_301", ratePct: 25.0, ftaProgram: null, rvcThresholdPct: null, substantialTransformationRequired: true, legalCitation: "USTR Section 301 List 4A / 2024 Review (HTSUS 9903.88)", sourceUrl: officialUrl("ustr.gov", "/issue-areas/enforcement/section-301-investigations/tariff-actions"), licenseTier: "public_domain", attributionText: "USTR (Public Domain)", validFrom: "2026-01-01", validTo: null, ingestedAt: BASELINE_INGESTED_AT },
    { tariffId: "usitc-847950-cn-us-s301", hs6Code: "847950", hs10Code: "8479.50.0000", originId: "cn", destinationId: "us", dutyLayer: "SECTION_301", ratePct: 25.0, ftaProgram: null, rvcThresholdPct: null, substantialTransformationRequired: true, legalCitation: "USTR Section 301 List 1 Industrial Robots (HTSUS 9903.88.01)", sourceUrl: officialUrl("hts.usitc.gov", "/?query=8479.50.00"), licenseTier: "public_domain", attributionText: "USITC HTS (Public Domain)", validFrom: "2018-07-06", validTo: null, ingestedAt: BASELINE_INGESTED_AT },
    { tariffId: "usitc-847950-mx-us-usmca", hs6Code: "847950", hs10Code: "8479.50.0000", originId: "mx", destinationId: "us", dutyLayer: "FTA_PREF", ratePct: 0.0, ftaProgram: "USMCA", rvcThresholdPct: 60, substantialTransformationRequired: true, legalCitation: "USMCA General Note 11 (HTSUS Special Column 'S')", sourceUrl: officialUrl("hts.usitc.gov", "/?query=8479.50.00"), licenseTier: "public_domain", attributionText: "USITC HTS (Public Domain)", validFrom: "2020-07-01", validTo: null, ingestedAt: BASELINE_INGESTED_AT },
    { tariffId: "uk-850760-cn-uk-mfn", hs6Code: "850760", hs10Code: "8507600090", originId: "cn", destinationId: "uk", dutyLayer: "MFN_BASE", ratePct: 2.0, ftaProgram: null, rvcThresholdPct: null, substantialTransformationRequired: false, legalCitation: "UK Global Tariff Commodity 8507600090", sourceUrl: officialUrl("www.trade-tariff.service.gov.uk", "/headings/8507"), licenseTier: "open_attribution", attributionText: "UK Trade Tariff API (OGL v3.0)", validFrom: "2021-01-01", validTo: null, ingestedAt: BASELINE_INGESTED_AT },
    { tariffId: "eu-871160-vn-eu-evfta", hs6Code: "871160", hs10Code: "8711601000", originId: "vn", destinationId: "eu", dutyLayer: "FTA_PREF", ratePct: 0.0, ftaProgram: "EVFTA", rvcThresholdPct: 50, substantialTransformationRequired: true, legalCitation: "EU-Vietnam FTA Protocol 1 Rules of Origin", sourceUrl: officialUrl("trade.ec.europa.eu", "/access-to-markets/en/home"), licenseTier: "open_attribution", attributionText: "European Commission Access2Markets (CC-BY 4.0)", validFrom: "2020-08-01", validTo: null, ingestedAt: BASELINE_INGESTED_AT },
  ]);

  upsertEntityCache([
    { entityId: "csl-huawei-tech", canonicalName: "Huawei Technologies Co., Ltd.", normalizedTokens: normalizeEntityTokens("Huawei Technologies Co., Ltd."), aliases: ["Huawei", "Huawei Device Co., Ltd."], entityKind: "company", countryCode: "cn", listProgram: "BIS_ENTITY_LIST", restrictionEffect: "license_presumption_denial", parentEntityId: null, ownershipStakePct: null, sourceUrl: officialUrl("www.trade.gov", "/consolidated-screening-list"), licenseTier: "public_domain", attributionText: "Trade.gov CSL (Public Domain)", validFrom: "2019-05-16", validTo: null, ingestedAt: BASELINE_INGESTED_AT },
    { entityId: "csl-hisilicon-sub", canonicalName: "HiSilicon Technologies Co., Ltd.", normalizedTokens: normalizeEntityTokens("HiSilicon Technologies Co., Ltd."), aliases: ["HiSilicon"], entityKind: "company", countryCode: "cn", listProgram: "BIS_ENTITY_LIST", restrictionEffect: "license_presumption_denial", parentEntityId: "csl-huawei-tech", ownershipStakePct: 100, sourceUrl: officialUrl("www.trade.gov", "/consolidated-screening-list"), licenseTier: "public_domain", attributionText: "Trade.gov CSL (Public Domain)", validFrom: "2019-05-16", validTo: null, ingestedAt: BASELINE_INGESTED_AT },
    { entityId: "csl-smic-cn", canonicalName: "Semiconductor Manufacturing International Corporation", normalizedTokens: normalizeEntityTokens("Semiconductor Manufacturing International Corporation"), aliases: ["SMIC"], entityKind: "company", countryCode: "cn", listProgram: "BIS_ENTITY_LIST", restrictionEffect: "license_presumption_denial", parentEntityId: null, ownershipStakePct: null, sourceUrl: officialUrl("www.trade.gov", "/consolidated-screening-list"), licenseTier: "public_domain", attributionText: "Trade.gov CSL (Public Domain)", validFrom: "2020-12-18", validTo: null, ingestedAt: BASELINE_INGESTED_AT },
    { entityId: "csl-dji-sz", canonicalName: "SZ DJI Technology Co., Ltd.", normalizedTokens: normalizeEntityTokens("SZ DJI Technology Co., Ltd."), aliases: ["DJI", "Da-Jiang Innovations"], entityKind: "company", countryCode: "cn", listProgram: "BIS_ENTITY_LIST", restrictionEffect: "license_presumption_denial", parentEntityId: null, ownershipStakePct: null, sourceUrl: officialUrl("www.trade.gov", "/consolidated-screening-list"), licenseTier: "public_domain", attributionText: "Trade.gov CSL (Public Domain)", validFrom: "2020-12-18", validTo: null, ingestedAt: BASELINE_INGESTED_AT },
  ]);

  upsertEventCache([
    { eventId: "adv-red-sea-marad-2026", provider: "official_advisory", occurredAt: "2026-01-10T00:00:00.000Z", jurisdictionId: null, corridorId: "red_sea_suez", actorPrimary: "MARAD / UKMTO", actorTarget: "Commercial Maritime Shipping", eventCategory: "port_blockade", verifiedTier: "official_notice", severityScore: 8.2, toneScore: -6.5, transitDeltaPct: -45.0, licenseTier: "public_domain", attributionText: "U.S. MARAD Advisory (Public Domain)", sourceUrl: officialUrl("www.maritime.dot.gov", "/msci-advisories"), ingestedAt: BASELINE_INGESTED_AT },
    { eventId: "adv-taiwan-strait-watch-2026", provider: "official_advisory", occurredAt: "2026-01-12T00:00:00.000Z", jurisdictionId: "tw", corridorId: "taiwan_strait", actorPrimary: "Regional Maritime Authorities", actorTarget: "Semiconductor & Container Lanes", eventCategory: "chokepoint_congestion", verifiedTier: "official_notice", severityScore: 6.4, toneScore: -4.1, transitDeltaPct: -8.0, licenseTier: "public_domain", attributionText: "Official Maritime Notice (Public Domain)", sourceUrl: officialUrl("www.maritime.dot.gov", "/msci-advisories"), ingestedAt: BASELINE_INGESTED_AT },
    { eventId: "imf-portwatch-panama-nc", provider: "imf_portwatch", occurredAt: "2026-01-11T00:00:00.000Z", jurisdictionId: null, corridorId: "panama_canal", actorPrimary: "Panama Canal Authority", actorTarget: "Neopanamax Vessel Transits", eventCategory: "chokepoint_congestion", verifiedTier: "verified_incident", severityScore: 5.5, toneScore: null, transitDeltaPct: -14.2, licenseTier: "non_commercial", attributionText: "IMF PortWatch (Non-Commercial R&D)", sourceUrl: officialUrl("portwatch.imf.org", "/"), ingestedAt: BASELINE_INGESTED_AT },
  ]);
}
initBaselineEltCaches();

export async function syncTariffsFromOfficialApis(hs6Codes = ["850760", "847950", "871160"]): Promise<{ synced: number }> {
  let synced = 0;
  const nowIso = new Date().toISOString();
  for (const hs6 of hs6Codes) {
    try {
      const url = officialUrl("hts.usitc.gov", `/reststop/search?keyword=${encodeURIComponent(hs6)}`);
      const res = await fetch(url, { headers: { "User-Agent": POLITE_BOT_USER_AGENT, Accept: "application/json" } });
      if (!res.ok) continue;
      const rows = (await res.json()) as Array<{ htsno?: string; general?: string; description?: string }>;
      const hit = rows.find((r) => typeof r.htsno === "string" && r.htsno.replace(/\./g, "").startsWith(hs6));
      if (!hit?.htsno) continue;
      const pctMatch = String(hit.general ?? "").match(/(\d+(?:\.\d+)?)\s*%/);
      const ratePct = /free/i.test(String(hit.general ?? "")) ? 0 : pctMatch ? Number(pctMatch[1]) : null;
      if (ratePct === null) continue;
      const row: SilverTariffRate = {
        tariffId: `usitc-${hs6}-cn-us-mfn`,
        hs6Code: hs6,
        hs10Code: hit.htsno,
        originId: "cn",
        destinationId: "us",
        dutyLayer: "MFN_BASE",
        ratePct,
        ftaProgram: null,
        rvcThresholdPct: null,
        substantialTransformationRequired: false,
        legalCitation: `USITC HTSUS ${hit.htsno} (${String(hit.description ?? "").slice(0, 80)})`,
        sourceUrl: officialUrl("hts.usitc.gov", `/?query=${encodeURIComponent(hit.htsno)}`),
        licenseTier: "public_domain",
        attributionText: "USITC HTS REST API (Public Domain)",
        validFrom: nowIso.slice(0, 10),
        validTo: null,
        ingestedAt: nowIso,
      };
      upsertTariffCache([row]);
      const batch = projectTariffRuleToGraph(row);
      if (batch.nodes.length > 0 || batch.edges.length > 0) {
        await octoClient.upsertGraph(batch.nodes, batch.edges, "default").catch(() => {});
      }
      synced += 1;
    } catch {
      // Non-fatal: baseline cache stays active
    }
  }
  return { synced };
}

export async function syncSanctionsFromOfficialLists(queries = ["Huawei", "SMIC", "DJI"]): Promise<{ synced: number }> {
  let synced = 0;
  const nowIso = new Date().toISOString();
  for (const q of queries) {
    try {
      const url = officialUrl("data.trade.gov", `/consolidated_screening_list/v1/search?q=${encodeURIComponent(q)}&size=10`);
      const res = await fetch(url, { headers: { "User-Agent": POLITE_BOT_USER_AGENT, Accept: "application/json" } });
      if (!res.ok) continue;
      const body = (await res.json()) as { results?: Array<Record<string, unknown>> };
      for (const item of (body.results ?? []).slice(0, 5)) {
        const name = String(item.name ?? "").trim();
        if (!name) continue;
        const entity: SilverSanctionedEntity = {
          entityId: `csl-${String(item.id ?? computeContentHash(name).slice(0, 12))}`,
          canonicalName: name,
          normalizedTokens: normalizeEntityTokens(name),
          aliases: Array.isArray(item.alt_names) ? (item.alt_names as string[]).slice(0, 8) : [],
          entityKind: String(item.type ?? "").toLowerCase().includes("individual") ? "person" : "company",
          countryCode: Array.isArray(item.addresses) && (item.addresses as Array<{ country?: string }>)[0]?.country
            ? String((item.addresses as Array<{ country?: string }>)[0].country).toLowerCase()
            : null,
          listProgram: String(item.source ?? "").toUpperCase().includes("SDN") ? "OFAC_SDN" : "BIS_ENTITY_LIST",
          restrictionEffect: "license_presumption_denial",
          parentEntityId: null,
          ownershipStakePct: null,
          sourceUrl: String(item.source_information_url ?? officialUrl("www.trade.gov", "/consolidated-screening-list")),
          licenseTier: "public_domain",
          attributionText: "Trade.gov Consolidated Screening List (Public Domain)",
          validFrom: nowIso.slice(0, 10),
          validTo: null,
          ingestedAt: nowIso,
        };
        upsertEntityCache([entity]);
        const batch = projectSanctionedEntityToGraph(entity);
        if (batch.nodes.length > 0 || batch.edges.length > 0) {
          await octoClient.upsertGraph(batch.nodes, batch.edges, "default").catch(() => {});
        }
        synced += 1;
      }
    } catch {
      // Non-fatal
    }
  }
  return { synced };
}

export async function syncCorridorPulse(): Promise<{ synced: number }> {
  let synced = 0;
  const nowIso = new Date().toISOString();
  const lanes: Array<{ corridorId: CorridorId; query: string }> = [
    { corridorId: "red_sea_suez", query: "Red Sea shipping OR Suez Canal disruption" },
    { corridorId: "taiwan_strait", query: "Taiwan Strait shipping maritime" },
    { corridorId: "panama_canal", query: "Panama Canal transit restrictions" },
  ];
  for (const lane of lanes) {
    try {
      const url = officialUrl("api.gdeltproject.org", `/api/v2/doc/doc?query=${encodeURIComponent(lane.query)}&mode=ArtList&maxrecords=3&format=json`);
      const res = await fetch(url, { headers: { "User-Agent": POLITE_BOT_USER_AGENT } });
      if (!res.ok) continue;
      const body = (await res.json()) as { articles?: Array<{ url?: string; title?: string; seendate?: string }> };
      const count = body.articles?.length ?? 0;
      if (count === 0) continue;
      const ev: SilverGeopoliticalEvent = {
        eventId: `gdelt-${lane.corridorId}-${nowIso.slice(0, 10)}`,
        provider: "gdelt_v2",
        occurredAt: nowIso,
        jurisdictionId: lane.corridorId === "taiwan_strait" ? "tw" : null,
        corridorId: lane.corridorId,
        actorPrimary: "GDELT 2.0 Global Media Signal",
        actorTarget: lane.corridorId,
        eventCategory: "chokepoint_congestion",
        verifiedTier: "media_signal",
        severityScore: Math.min(7.5, 4.0 + count),
        toneScore: -3.0,
        transitDeltaPct: null,
        licenseTier: "open_attribution",
        attributionText: "GDELT Project 2.0 (Open Attribution)",
        sourceUrl: body.articles?.[0]?.url ?? null,
        ingestedAt: nowIso,
      };
      upsertEventCache([ev]);
      const batch = projectCorridorEventToGraph(ev);
      if (batch.nodes.length > 0 || batch.edges.length > 0) {
        await octoClient.upsertGraph(batch.nodes, batch.edges, "default").catch(() => {});
      }
      synced += 1;
    } catch {
      // Non-fatal
    }
  }
  return { synced };
}

export async function runFullEltCycle(): Promise<{
  startedAt: string;
  completedAt: string;
  duckLakeInitialized: boolean;
  tariffsSynced: number;
  sanctionsSynced: number;
  corridorsSynced: number;
  prefetchIngested: number;
}> {
  const startedAt = new Date().toISOString();
  const dlInit = await octoClient.initDuckLakeSchemas().catch(() => ({ ok: false }));
  const [tariffs, sanctions, corridors, prefetch] = await Promise.all([
    syncTariffsFromOfficialApis(),
    syncSanctionsFromOfficialLists(),
    syncCorridorPulse(),
    runPrefetchPipeline().catch(() => ({ results: [] as PrefetchItemResult[] })),
  ]);
  return {
    startedAt,
    completedAt: new Date().toISOString(),
    duckLakeInitialized: dlInit.ok,
    tariffsSynced: tariffs.synced,
    sanctionsSynced: sanctions.synced,
    corridorsSynced: corridors.synced,
    prefetchIngested: prefetch.results.filter((r) => r.status === "ingested").length,
  };
}

export function startEltScheduler(intervalMinutes?: number): NodeJS.Timeout | null {
  const enabled = process.env.ENABLE_ELT_SCHEDULER === "true";
  const mins = intervalMinutes ?? Number(process.env.ELT_INTERVAL_MINUTES ?? (enabled ? 360 : 0));
  if (!mins || mins <= 0) return null;
  return setInterval(() => {
    runFullEltCycle().catch((err) => console.error("Scheduled ELT cycle failed:", err));
  }, mins * 60_000);
}

const isMain = process.argv[1]?.endsWith("prefetchPipeline.ts");
if (isMain) {
  runPrefetchPipeline()
    .then((summary) => {
      console.log(JSON.stringify(summary, null, 2));
      process.exit(0);
    })
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
