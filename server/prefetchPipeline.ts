import "dotenv/config";
import crypto from "node:crypto";
import { getOctoConfig, octoClient } from "./octoClient.js";
import { publishObservations, type Observation } from "./riskAnalytics.js";
import { ingestRegulatoryRecord, SEED_REGULATORY_RECORDS } from "./seedPipeline.js";
import { autoPromoteVerifiedOntologyCandidates } from "./ontologyPromotion.js";
import { resolveJurisdictionChain } from "./catalog.js";
import { storage } from "./storage.js";
import { extractMultiDomainMetadata } from "./verifiedPortals.js";
import {
  projectCorridorEventToGraph,
  projectJurisdictionHierarchyToGraph,
  projectSanctionedEntityToGraph,
  projectTariffRuleToGraph,
} from "./graphProjectors.js";
import {
  filterByLicensePolicy,
  normalizeEntityTokens,
  type CorridorDailyObservation,
  type CorridorId,
  type CorridorPulseRollup,
  type DatasetManifest,
  type DatasetSlug,
  type EffectiveLaneTariff,
  type EntityScreeningHit,
  type EventVerificationTier,
  type LicenseTier,
  type SilverGeopoliticalEvent,
  type SilverSanctionedEntity,
  type SilverTariffRate,
} from "./dataModel.js";
import type { RawRegulatoryRecord } from "../ontology/validator.js";
import {
  buildEntitySearchIndex,
  screenEntityPool,
  type EntityMatchVerdict,
  type EntitySearchIndex,
} from "./feeds/entityResolution.js";
import { syncAllSanctionsFeeds } from "./feeds/sanctionsFeeds.js";
import {
  applyChapter99OverlaysToTariffs,
  buildChapter99OverlayIndex,
  fetchEuTaricBulkSchedule,
  fetchIndiaCbicTariffSchedule,
  fetchUkTradeTariffV2,
  fetchUsitcFullSchedule,
  hasVerifiedChapter99Overlay,
  type Chapter99OverlayEntry,
} from "./feeds/tariffFeeds.js";
import {
  fetchImfPortWatchChokepoints,
  fetchMaradMsciAdvisories,
  syncStructuredStatutes,
} from "./feeds/maritimeAndStatutes.js";
import { fetchGdeltCorridorTimeline } from "./feeds/corridorForecaster.js";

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
    title: "U.S. CPSC · Product Safety & Equipment Recalls",
    url: "https://www.saferproducts.gov/RestWebServices/Recall?format=json&RecallDateStart=2025-01-01",
    webUrl: "https://www.cpsc.gov/Recalls",
    feedType: "open_api",
    publisher: "U.S. Consumer Product Safety Commission",
    kind: "safety_alert",
    productTypes: ["custom", "ebike", "replacement_battery", "charger"],
  },
  {
    id: "src-us-bis-export",
    jurisdictionId: "us",
    jurisdictionName: "United States (Federal)",
    jurisdictionLevel: "country",
    parentJurisdictionId: null,
    title: "U.S. BIS · Export Controls & Dual-Use Technology Rules",
    url: "https://www.federalregister.gov/api/v1/documents.json?conditions%5Bagencies%5D%5B%5D=industry-and-security-bureau&conditions%5Btype%5D%5B%5D=RULE&per_page=10",
    webUrl: "https://www.bis.gov/",
    feedType: "open_api",
    publisher: "U.S. Bureau of Industry and Security",
    kind: "regulation",
    productTypes: ["custom", "semiconductor"],
  },
  {
    id: "src-us-ustr-tariffs",
    jurisdictionId: "us",
    jurisdictionName: "United States (Federal)",
    jurisdictionLevel: "country",
    parentJurisdictionId: null,
    title: "U.S. USTR · Section 301 & Trade Tariff Actions",
    url: "https://www.federalregister.gov/api/v1/documents.json?conditions%5Bagencies%5D%5B%5D=trade-representative-office-of-united-states&per_page=10",
    webUrl: "https://ustr.gov/issue-areas/enforcement/section-301-investigations/tariff-actions",
    feedType: "open_api",
    publisher: "Office of the U.S. Trade Representative",
    kind: "regulation",
    productTypes: ["custom", "semiconductor", "ebike"],
  },
  {
    id: "src-us-fcc-faa-api",
    jurisdictionId: "us",
    jurisdictionName: "United States (Federal)",
    jurisdictionLevel: "country",
    parentJurisdictionId: null,
    title: "U.S. FCC & FAA · Radio, Wireless & Drone Rules",
    url: "https://www.federalregister.gov/api/v1/documents.json?conditions%5Bagencies%5D%5B%5D=federal-communications-commission&conditions%5Bagencies%5D%5B%5D=federal-aviation-administration&conditions%5Btype%5D%5B%5D=RULE&per_page=10",
    webUrl: "https://www.federalregister.gov/",
    feedType: "open_api",
    publisher: "U.S. FCC & FAA",
    kind: "regulation",
    productTypes: ["custom"],
  },
  {
    id: "src-nyc-legistar-api",
    jurisdictionId: "nyc",
    jurisdictionName: "New York City, NY, USA",
    jurisdictionLevel: "city_municipal",
    parentJurisdictionId: "nys",
    title: "NYC Council Legistar · Local Hardware & Safety Legislation",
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
    title: "NYC DCWP · Micromobility & Consumer Safety Notices",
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
  {
    id: "src-eu-2023-1230-machinery",
    jurisdictionId: "eu",
    jurisdictionName: "European Union",
    jurisdictionLevel: "supranational",
    parentJurisdictionId: null,
    title: "EUR-Lex · EU Machinery Regulation (EU) 2023/1230",
    url: "https://eur-lex.europa.eu/eli/reg/2023/1230/oj",
    feedType: "open_page",
    publisher: "EUR-Lex",
    kind: "regulation",
    productTypes: ["custom"],
  },
  {
    id: "src-eu-2024-1689-ai-act",
    jurisdictionId: "eu",
    jurisdictionName: "European Union",
    jurisdictionLevel: "supranational",
    parentJurisdictionId: null,
    title: "EUR-Lex · EU Artificial Intelligence Act (EU) 2024/1689",
    url: "https://eur-lex.europa.eu/eli/reg/2024/1689/oj",
    feedType: "open_page",
    publisher: "EUR-Lex",
    kind: "regulation",
    productTypes: ["custom", "semiconductor"],
  },
  {
    id: "src-eu-2023-0956-cbam",
    jurisdictionId: "eu",
    jurisdictionName: "European Union",
    jurisdictionLevel: "supranational",
    parentJurisdictionId: null,
    title: "EUR-Lex · EU Carbon Border Adjustment (CBAM) 2023/956",
    url: "https://eur-lex.europa.eu/eli/reg/2023/956/oj",
    feedType: "open_page",
    publisher: "EUR-Lex",
    kind: "regulation",
    productTypes: ["custom"],
  },
  {
    id: "src-eu-2021-0821-dual-use",
    jurisdictionId: "eu",
    jurisdictionName: "European Union",
    jurisdictionLevel: "supranational",
    parentJurisdictionId: null,
    title: "EUR-Lex · EU Dual-Use Export Control (EU) 2021/821",
    url: "https://eur-lex.europa.eu/eli/reg/2021/821/oj",
    feedType: "open_page",
    publisher: "EUR-Lex",
    kind: "regulation",
    productTypes: ["custom", "semiconductor"],
  },
  {
    id: "src-in-bis-crs",
    jurisdictionId: "in",
    jurisdictionName: "India",
    jurisdictionLevel: "country",
    parentJurisdictionId: null,
    title: "India BIS · Compulsory Registration Scheme & Quality Orders",
    url: "https://www.bis.gov.in/",
    feedType: "open_page",
    publisher: "Bureau of Indian Standards",
    kind: "regulation",
    productTypes: ["custom", "charger"],
  },
  {
    id: "src-in-dgft-ftp",
    jurisdictionId: "in",
    jurisdictionName: "India",
    jurisdictionLevel: "country",
    parentJurisdictionId: null,
    title: "India DGFT · Foreign Trade Policy & IEC Import Licensing",
    url: "https://www.dgft.gov.in/",
    feedType: "open_page",
    publisher: "Directorate General of Foreign Trade",
    kind: "regulation",
    productTypes: ["custom"],
  },
  {
    id: "src-in-dgca-drones",
    jurisdictionId: "in",
    jurisdictionName: "India",
    jurisdictionLevel: "country",
    parentJurisdictionId: null,
    title: "India DGCA · Unmanned Aircraft & Drone Airspace Rules",
    url: "https://www.dgca.gov.in/",
    feedType: "open_page",
    publisher: "Directorate General of Civil Aviation (India)",
    kind: "regulation",
    productTypes: ["custom"],
  },
  {
    id: "src-uk-legislation-atom",
    jurisdictionId: "london",
    jurisdictionName: "United Kingdom",
    jurisdictionLevel: "country",
    parentJurisdictionId: null,
    title: "UK Legislation · Newly Published Statutes & Instruments",
    url: "https://www.legislation.gov.uk/new/data.feed",
    webUrl: "https://www.legislation.gov.uk/",
    feedType: "open_api",
    publisher: "The National Archives (UK)",
    kind: "regulation",
    productTypes: ["custom"],
  },
  {
    id: "src-jp-egov-laws",
    jurisdictionId: "jp",
    jurisdictionName: "Japan",
    jurisdictionLevel: "country",
    parentJurisdictionId: null,
    title: "Japan e-Gov · National Laws & Regulatory Revisions",
    url: "https://laws.e-gov.go.jp/api/2/laws?limit=20",
    webUrl: "https://laws.e-gov.go.jp/",
    feedType: "open_api",
    publisher: "Digital Agency Japan",
    kind: "regulation",
    productTypes: ["custom"],
  },
  {
    id: "src-cn-samr-ccc",
    jurisdictionId: "cn",
    jurisdictionName: "China",
    jurisdictionLevel: "country",
    parentJurisdictionId: null,
    title: "China SAMR · Mandatory Certification & Market Supervision",
    url: "https://www.samr.gov.cn/",
    feedType: "open_page",
    publisher: "State Administration for Market Regulation (China)",
    kind: "regulation",
    productTypes: ["custom", "ebike", "replacement_battery", "charger"],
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
  options: { force?: boolean; observations?: Observation[] } = {}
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

    options.observations?.push({
      record_id: target.id, source_kind: "regulatory", source_url: target.url,
      jurisdiction: target.jurisdictionId, payload: fetched.text,
    });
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
  await autoPromoteVerifiedOntologyCandidates().catch(() => null);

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
const tariffByDestHs6 = new Map<string, Map<string, SilverTariffRate>>();
const tariffByDest = new Map<string, Map<string, SilverTariffRate>>();
const entityCache = new Map<string, SilverSanctionedEntity>();
const eventCache = new Map<string, SilverGeopoliticalEvent>();
const corridorDailyHistoryCache = new Map<string, CorridorDailyObservation[]>();
const datasetManifests = new Map<DatasetSlug, DatasetManifest>();

export function getCorridorDailyHistory(corridorId: string): CorridorDailyObservation[] {
  return corridorDailyHistoryCache.get(corridorId.trim().toLowerCase()) ?? [];
}

export function setDatasetManifest(manifest: DatasetManifest): void {
  datasetManifests.set(manifest.dataset, manifest);
}

export function getDatasetManifest(dataset: DatasetSlug): DatasetManifest | null {
  return datasetManifests.get(dataset) ?? null;
}

export function getAllDatasetManifests(): DatasetManifest[] {
  if (!datasetManifests.has("grc-regulatory-inventory")) {
    const syncedAt = new Date().toISOString();
    datasetManifests.set("grc-regulatory-inventory", {
      dataset: "grc-regulatory-inventory",
      versionId: `seed-${syncedAt.slice(0, 10)}`,
      snapshotId: "seed-inventory",
      sha256: computeContentHash(`seed-inventory-${SEED_REGULATORY_RECORDS.length}`),
      rowCount: SEED_REGULATORY_RECORDS.length,
      minRowCountThreshold: 20,
      syncedAt,
      maxAgeHours: 168,
      sourceUrl: "https://www.federalregister.gov/",
      licenseTier: "public_domain",
      duckdbVerifiedJobId: "seed-baseline",
      completenessStatus: "verified_full",
    });
  }
  return Array.from(datasetManifests.values());
}

export function clearDatasetManifests(): void {
  datasetManifests.clear();
}

export function getSanctionsCoverageStatus(): {
  verifiedFull: boolean;
  missingDatasets: string[];
} {
  const required: DatasetSlug[] = [
    "grc-sanctions-csl",
    "grc-sanctions-eu-fsf",
    "grc-sanctions-uk-fcdo",
    "grc-sanctions-dhs-uflpa",
  ];
  const missingDatasets: string[] = [];
  for (const slug of required) {
    const m = datasetManifests.get(slug);
    if (!m || m.completenessStatus !== "verified_full") {
      missingDatasets.push(`${slug} (${m?.completenessStatus ?? "unverified"})`);
    }
  }
  return { verifiedFull: missingDatasets.length === 0, missingDatasets };
}

export function getTariffCoverageStatus(
  originId: string,
  destinationId: string
): { verifiedFull: boolean; missingDatasets: string[] } {
  const dest = destinationId.trim().toLowerCase();
  const orig = originId.trim().toLowerCase();
  const destChain = resolveJurisdictionChain(dest).map(normalizeTariffTerritory);
  const missingDatasets: string[] = [];
  if (destChain.includes("us")) {
    const usitc = datasetManifests.get("grc-tariffs-usitc");
    if (!usitc || usitc.completenessStatus !== "verified_full") {
      missingDatasets.push(`grc-tariffs-usitc (${usitc?.completenessStatus ?? "unverified"})`);
    }
    if (orig === "cn") {
      const ch99 = datasetManifests.get("grc-tariffs-us-ch99-overlays");
      if (!ch99 || ch99.completenessStatus !== "verified_full") {
        missingDatasets.push(
          `grc-tariffs-us-ch99-overlays (${ch99?.completenessStatus ?? "unverified"})`
        );
      }
    }
  } else if (destChain.includes("uk")) {
    const uk = datasetManifests.get("grc-tariffs-uk-v2");
    if (!uk || uk.completenessStatus !== "verified_full") {
      missingDatasets.push(`grc-tariffs-uk-v2 (${uk?.completenessStatus ?? "unverified"})`);
    }
  } else if (destChain.includes("eu")) {
    const eu = datasetManifests.get("grc-tariffs-eu-taric");
    if (!eu || eu.completenessStatus !== "verified_full") {
      missingDatasets.push(`grc-tariffs-eu-taric (${eu?.completenessStatus ?? "unverified"})`);
    }
  } else if (destChain.includes("in")) {
    const inCbic = datasetManifests.get("grc-tariffs-in-cbic");
    if (!inCbic || inCbic.completenessStatus !== "verified_full") {
      missingDatasets.push(`grc-tariffs-in-cbic (${inCbic?.completenessStatus ?? "unverified"})`);
    }
  } else {
    missingDatasets.push(`national-tariff-schedule-${dest} (unverified)`);
  }
  return { verifiedFull: missingDatasets.length === 0, missingDatasets };
}

let cachedIdfWeights: Map<string, number> | undefined;
let cachedEntityIndex: EntitySearchIndex | undefined;
let cachedCh99Overlays: Chapter99OverlayEntry[] = [];

export function resetEltCaches(): void {
  tariffCache.clear();
  tariffByDestHs6.clear();
  tariffByDest.clear();
  entityCache.clear();
  eventCache.clear();
  cachedIdfWeights = undefined;
  cachedEntityIndex = undefined;
  cachedCh99Overlays = [];
}

export function upsertTariffCache(rows: SilverTariffRate[]): void {
  for (const r of rows) {
    tariffCache.set(r.tariffId, r);
    const dKey = normalizeTariffTerritory(r.destinationId);
    let destMap = tariffByDest.get(dKey);
    if (!destMap) {
      destMap = new Map<string, SilverTariffRate>();
      tariffByDest.set(dKey, destMap);
    }
    destMap.set(r.tariffId, r);

    const dhKey = `${dKey}|${r.hs6Code}`;
    let dhMap = tariffByDestHs6.get(dhKey);
    if (!dhMap) {
      dhMap = new Map<string, SilverTariffRate>();
      tariffByDestHs6.set(dhKey, dhMap);
    }
    dhMap.set(r.tariffId, r);
  }
}

export function upsertEntityCache(rows: SilverSanctionedEntity[]): void {
  for (const r of rows) entityCache.set(r.entityId, r);
  cachedEntityIndex = buildEntitySearchIndex(Array.from(entityCache.values()));
  cachedIdfWeights = cachedEntityIndex.idfWeights;
}

export function upsertEventCache(rows: SilverGeopoliticalEvent[]): void {
  for (const r of rows) eventCache.set(r.eventId, r);
}

const VALID_CORRIDOR_PROVIDERS = new Set(["gdelt_v2", "imf_portwatch", "official_advisory"]);

export async function hydrateCorridorEventsFromGraph(): Promise<number> {
  if (process.env.NODE_ENV === "test") return 0;
  try {
    const res = await octoClient.queryGraph<Record<string, unknown>>(
      "SELECT FROM GeopoliticalEvent ORDER BY occurredAt DESC LIMIT 500"
    );
    if (!res.ok || !Array.isArray(res.rows) || res.rows.length === 0) {
      return 0;
    }

    const hydrated: SilverGeopoliticalEvent[] = [];
    for (const row of res.rows) {
      const p =
        row.properties && typeof row.properties === "object"
          ? (row.properties as Record<string, unknown>)
          : row;
      const eventId = String(p.eventId ?? row.key ?? "").trim();
      const provider = String(p.provider ?? "").trim();
      const occurredAt = String(p.occurredAt ?? "").trim();
      const rawCorridor = String(p.corridorId ?? "").trim();
      const rawJurisdiction = String(p.jurisdictionId ?? "").trim();
      if (
        !eventId ||
        !occurredAt ||
        !VALID_CORRIDOR_PROVIDERS.has(provider) ||
        (!rawCorridor && !rawJurisdiction)
      ) {
        continue;
      }

      hydrated.push({
        eventId,
        provider: provider as SilverGeopoliticalEvent["provider"],
        occurredAt,
        expiresAt: String(p.expiresAt ?? "").trim() || null,
        corridorId: (rawCorridor || null) as CorridorId | null,
        jurisdictionId: rawJurisdiction || null,
        actorPrimary: String(p.actorPrimary ?? "").trim() || null,
        actorTarget: String(p.actorTarget ?? "").trim() || null,
        eventCategory: (String(p.eventCategory ?? "").trim() ||
          "chokepoint_congestion") as SilverGeopoliticalEvent["eventCategory"],
        verifiedTier: (String(p.verifiedTier ?? "").trim() ||
          "verified_incident") as EventVerificationTier,
        severityScore:
          typeof p.severityScore === "number" && Number.isFinite(p.severityScore)
            ? p.severityScore
            : 5.0,
        toneScore:
          typeof p.toneScore === "number" && Number.isFinite(p.toneScore)
            ? p.toneScore
            : null,
        transitDeltaPct:
          typeof p.transitDeltaPct === "number" && Number.isFinite(p.transitDeltaPct)
            ? p.transitDeltaPct
            : null,
        licenseTier: (String(p.licenseTier ?? "").trim() || "public_domain") as LicenseTier,
        attributionText: String(p.attributionText ?? "").trim() || provider,
        sourceUrl: String(p.sourceUrl ?? "").trim() || null,
        ingestedAt: String(p.ingestedAt ?? "").trim() || occurredAt,
      });
    }

    if (hydrated.length > 0) {
      upsertEventCache(hydrated);
    }
    return hydrated.length;
  } catch {
    return 0;
  }
}

export function setChapter99Overlays(overlays: Chapter99OverlayEntry[]): void {
  cachedCh99Overlays = overlays;
}

export function hasVerifiedCh99CoverageForLane(
  hs6Code: string,
  originId: string
): boolean {
  if (cachedCh99Overlays.length === 0) {
    cachedCh99Overlays = buildChapter99OverlayIndex([]);
  }
  return hasVerifiedChapter99Overlay(hs6Code, originId, cachedCh99Overlays);
}

export interface TariffBridgeDirectoryItem {
  hs6Code: string;
  description: string;
  destinations: Array<{
    destinationId: string;
    minRatePct: number;
    maxRatePct: number;
    hasFta: boolean;
    ftaPrograms: string[];
    sampleCitation: string;
    sampleUrl: string;
    layers: Array<{
      originId: string;
      dutyLayer: SilverTariffRate["dutyLayer"];
      ratePct: number;
      ftaProgram: string | null;
      citation: string;
    }>;
  }>;
}

function cleanTariffDescription(citation: string, hs6: string): string {
  const openIdx = citation.indexOf("(");
  if (openIdx >= 0) {
    let depth = 0;
    let closeIdx = -1;
    for (let i = openIdx; i < citation.length; i += 1) {
      if (citation[i] === "(") depth += 1;
      else if (citation[i] === ")") {
        depth -= 1;
        if (depth === 0) {
          closeIdx = i;
          break;
        }
      }
    }
    if (closeIdx > openIdx + 4) {
      const inner = citation.slice(openIdx + 1, closeIdx).trim();
      if (!/^measure\s+\d+$/i.test(inner)) {
        return inner.replace(/^Measure\s+\d+\s*[—-]\s*/i, "").trim().slice(0, 140);
      }
    }
  }
  return citation
    .replace(/^(USITC HTSUS|EU TARIC|UK Trade Tariff v2 Commodity|India CBIC)\s*[\d.]+\s*[—-]?\s*/i, "")
    .trim() || `HS ${hs6} commodity`;
}

export function getTariffBridgeStats(): {
  bridgedHs6Count: number;
  activeTariffLanesCount: number;
  byDestination: Array<{ destinationId: string; hs6Count: number; laneCount: number }>;
} {
  const uniqueHs6 = new Set<string>();
  const destLaneCounts = new Map<string, number>();
  const destHs6Sets = new Map<string, Set<string>>();
  for (const row of tariffCache.values()) {
    if (row.hs6Code) uniqueHs6.add(row.hs6Code);
    const dest = normalizeTariffTerritory(row.destinationId);
    destLaneCounts.set(dest, (destLaneCounts.get(dest) ?? 0) + 1);
    let set = destHs6Sets.get(dest);
    if (!set) {
      set = new Set<string>();
      destHs6Sets.set(dest, set);
    }
    if (row.hs6Code) set.add(row.hs6Code);
  }
  const byDestination = Array.from(destLaneCounts.entries())
    .map(([destinationId, laneCount]) => ({
      destinationId,
      hs6Count: destHs6Sets.get(destinationId)?.size ?? 0,
      laneCount,
    }))
    .sort((a, b) => b.laneCount - a.laneCount);

  return {
    bridgedHs6Count: uniqueHs6.size,
    activeTariffLanesCount: tariffCache.size,
    byDestination,
  };
}

export function getTariffBridgeDirectory(params?: {
  q?: string;
  destinationId?: string;
  limit?: number;
}): {
  totalMatchingHs6: number;
  byDestination: Array<{ destinationId: string; hs6Count: number; laneCount: number }>;
  items: TariffBridgeDirectoryItem[];
} {
  const stats = getTariffBridgeStats();
  const q = (params?.q ?? "").trim().toLowerCase();
  const qDigits = q.replace(/\D/g, "");
  const destFilterRaw = (params?.destinationId ?? "all").trim().toLowerCase();
  const allowedDestSet =
    destFilterRaw && destFilterRaw !== "all"
      ? new Set(resolveJurisdictionChain(destFilterRaw).map(normalizeTariffTerritory))
      : null;
  const maxItems = Math.min(Math.max(Number(params?.limit ?? 24) || 24, 1), 60);

  const grouped = new Map<
    string,
    { description: string; byDest: Map<string, SilverTariffRate[]> }
  >();

  for (const row of tariffCache.values()) {
    const dest = normalizeTariffTerritory(row.destinationId);
    if (allowedDestSet && !allowedDestSet.has(dest)) continue;
    let bucket = grouped.get(row.hs6Code);
    if (!bucket) {
      bucket = {
        description: cleanTariffDescription(row.legalCitation, row.hs6Code),
        byDest: new Map<string, SilverTariffRate[]>(),
      };
      grouped.set(row.hs6Code, bucket);
    } else if (
      bucket.description.startsWith("HS ") &&
      row.legalCitation.length > 10
    ) {
      bucket.description = cleanTariffDescription(row.legalCitation, row.hs6Code);
    } else if (dest === "in" && row.dutyLayer === "MFN_BASE") {
      // Prefer concise CBIC description when present
      const clean = cleanTariffDescription(row.legalCitation, row.hs6Code);
      if (clean && !clean.startsWith("HS ")) bucket.description = clean;
    }
    let arr = bucket.byDest.get(dest);
    if (!arr) {
      arr = [];
      bucket.byDest.set(dest, arr);
    }
    arr.push(row);
  }

  const matched: Array<{ hs6Code: string; destCount: number; description: string; byDest: Map<string, SilverTariffRate[]> }> = [];
  for (const [hs6Code, bucket] of grouped.entries()) {
    if (q) {
      const codeHit = qDigits.length >= 2 && hs6Code.startsWith(qDigits);
      const descHit = bucket.description.toLowerCase().includes(q);
      const citHit = !codeHit && !descHit
        ? Array.from(bucket.byDest.values()).some((rows) =>
            rows.some((r) => r.legalCitation.toLowerCase().includes(q))
          )
        : false;
      if (!codeHit && !descHit && !citHit) continue;
    }
    matched.push({
      hs6Code,
      destCount: bucket.byDest.size,
      description: bucket.description,
      byDest: bucket.byDest,
    });
  }

  matched.sort((a, b) => {
    if (b.destCount !== a.destCount) return b.destCount - a.destCount;
    return a.hs6Code.localeCompare(b.hs6Code);
  });

  const destOrder = new Map<string, number>([
    ["us", 0],
    ["eu", 1],
    ["uk", 2],
    ["in", 3],
  ]);

  const items: TariffBridgeDirectoryItem[] = matched.slice(0, maxItems).map((m) => {
    const destinations = Array.from(m.byDest.entries())
      .map(([destinationId, rows]) => {
        const nonFta = rows.filter((r) => r.dutyLayer !== "FTA_PREF");
        const fta = rows.filter((r) => r.dutyLayer === "FTA_PREF");
        const rates = nonFta.map((r) => r.ratePct);
        const minRatePct = rates.length > 0 ? Math.min(...rates) : 0;
        const maxRatePct = (() => {
          // For India / single-code entries, sum universal MFN_BASE + SWS layers
          if (destinationId === "in") {
            const mfn = nonFta.find((r) => r.dutyLayer === "MFN_BASE")?.ratePct ?? 0;
            const sws = nonFta
              .filter((r) => r.dutyLayer !== "MFN_BASE" && r.originId === "mfn")
              .reduce((acc, r) => acc + r.ratePct, 0);
            return Number((mfn + sws).toFixed(2));
          }
          const byLine = new Map<string, number>();
          for (const r of nonFta) {
            const k = r.hs10Code ?? r.hs6Code;
            byLine.set(k, Number(((byLine.get(k) ?? 0) + r.ratePct).toFixed(2)));
          }
          const totals = Array.from(byLine.values());
          return totals.length > 0 ? Math.max(...totals) : 0;
        })();

        const sample = nonFta[0] ?? rows[0];
        const ftaPrograms = Array.from(
          new Set(fta.map((r) => r.ftaProgram).filter((p): p is string => Boolean(p)))
        );
        return {
          destinationId,
          minRatePct,
          maxRatePct,
          hasFta: fta.length > 0,
          ftaPrograms: ftaPrograms.slice(0, 4),
          sampleCitation: sample?.legalCitation ?? "",
          sampleUrl: sample?.sourceUrl ?? "",
          layers: rows.slice(0, 8).map((r) => ({
            originId: r.originId,
            dutyLayer: r.dutyLayer,
            ratePct: r.ratePct,
            ftaProgram: r.ftaProgram,
            citation: r.legalCitation,
          })),
        };
      })
      .sort((a, b) => (destOrder.get(a.destinationId) ?? 99) - (destOrder.get(b.destinationId) ?? 99));

    return {
      hs6Code: m.hs6Code,
      description: m.description,
      destinations,
    };
  });

  return {
    totalMatchingHs6: matched.length,
    byDestination: stats.byDestination,
    items,
  };
}

function normalizeTariffTerritory(id: string): string {
  const clean = id.trim().toLowerCase();
  if (clean === "gb") return "uk";
  if (clean === "ca_country") return "ca";
  return clean;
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
  const hsDigits = (params.hs6Code ?? "").replace(/\D/g, "");
  const hsPrefix = hsDigits.slice(0, 6);

  // Place-Tree inheritance: NYC -> NY -> US, London -> UK, Germany -> EU
  const originChain = resolveJurisdictionChain(origin).map(normalizeTariffTerritory);
  const destChain = resolveJurisdictionChain(dest).map(normalizeTariffTerritory);
  const originRank = new Map<string, number>();
  originChain.forEach((id, idx) => {
    if (!originRank.has(id)) originRank.set(id, idx);
  });
  const destRank = new Map<string, number>();
  destChain.forEach((id, idx) => {
    if (!destRank.has(id)) destRank.set(id, idx);
  });

  const candidateRows: SilverTariffRate[] = [];
  const seenTariffIds = new Set<string>();
  const addFromBucket = (bucket?: Map<string, SilverTariffRate>) => {
    if (!bucket) return;
    for (const row of bucket.values()) {
      if (seenTariffIds.has(row.tariffId)) continue;
      seenTariffIds.add(row.tariffId);
      candidateRows.push(row);
    }
  };
  for (const dKey of destChain) {
    if (hsPrefix.length === 6) {
      addFromBucket(tariffByDestHs6.get(`${dKey}|${hsPrefix}`));
    } else {
      addFromBucket(tariffByDest.get(dKey));
    }
  }

  const validRows = filterByLicensePolicy(
    candidateRows,
    params.includeNonCommercial
  ).filter((r) => {
    const rOrig = normalizeTariffTerritory(r.originId);
    const rDest = normalizeTariffTerritory(r.destinationId);
    return (
      (originRank.has(rOrig) || rOrig === "mfn") &&
      destRank.has(rDest) &&
      (!hsPrefix || r.hs6Code.startsWith(hsPrefix)) &&
      r.validFrom <= asOf &&
      (!r.validTo || r.validTo >= asOf)
    );
  });

  const byHs6 = new Map<string, { bestDestRank: number; rows: SilverTariffRate[] }>();
  for (const r of validRows) {
    const rDest = normalizeTariffTerritory(r.destinationId);
    const dRank = destRank.get(rDest) ?? 99;
    const existing = byHs6.get(r.hs6Code);
    if (!existing || dRank < existing.bestDestRank) {
      byHs6.set(r.hs6Code, { bestDestRank: dRank, rows: [r] });
    } else if (dRank === existing.bestDestRank) {
      existing.rows.push(r);
    }
  }

  // Filter out generic "mfn" MFN_BASE when an origin-specific MFN_BASE exists at the same destination rank,
  // while preserving universal surcharges (e.g. India SWS) and exact-origin surcharges/FTA preferences.
  for (const [hs6Code, bucket] of byHs6.entries()) {
    const hasExactOriginMfn = bucket.rows.some(
      (r) => r.dutyLayer === "MFN_BASE" && originRank.has(normalizeTariffTerritory(r.originId))
    );
    if (hasExactOriginMfn) {
      bucket.rows = bucket.rows.filter(
        (r) => r.dutyLayer !== "MFN_BASE" || originRank.has(normalizeTariffTerritory(r.originId))
      );
    }
    byHs6.set(hs6Code, bucket);
  }

  const out: EffectiveLaneTariff[] = [];
  for (const [hs6Code, { rows }] of byHs6.entries()) {
    const matchedDest = normalizeTariffTerritory(rows[0]?.destinationId ?? dest);
    const inheritedNote =
      matchedDest !== normalizeTariffTerritory(dest)
        ? ` (inherited from ${matchedDest.toUpperCase()})`
        : "";
    const nonFta = rows.filter((r) => r.dutyLayer !== "FTA_PREF");
    const fta = rows.filter((r) => r.dutyLayer === "FTA_PREF").sort((a, b) => a.ratePct - b.ratePct);
    const bestFta = fta[0] ?? null;

    const distinctHs10 = Array.from(
      new Set(rows.map((r) => r.hs10Code).filter((c): c is string => Boolean(c)))
    );
    const byLine = new Map<string, { total: number; rows: SilverTariffRate[] }>();
    const lineDesc = new Map<string, string>();
    for (const r of nonFta) {
      const code = r.hs10Code ?? r.hs6Code;
      const entry = byLine.get(code) ?? { total: 0, rows: [] };
      entry.total = Number((entry.total + r.ratePct).toFixed(2));
      entry.rows.push(r);
      byLine.set(code, entry);
      if (!lineDesc.has(code)) lineDesc.set(code, r.legalCitation);
    }

    const lineEntries = Array.from(byLine.entries());
    const exactLine =
      hsDigits.length >= 8
        ? lineEntries.find(([code]) => code.replace(/\D/g, "").startsWith(hsDigits))
        : undefined;
    const lineRates = lineEntries.map(([, v]) => v.total);
    const minStackedRatePct = lineRates.length > 0 ? Math.min(...lineRates) : 0;
    const maxStackedRatePct = lineRates.length > 0 ? Math.max(...lineRates) : 0;
    const stackedNonFtaPct = exactLine ? exactLine[1].total : maxStackedRatePct;
    const representativeRows =
      exactLine?.[1].rows ??
      lineEntries.find(([, v]) => v.total === maxStackedRatePct)?.[1].rows ??
      nonFta;

    const resolutionLevel: "hs6_range" | "hs10_exact" =
      hsDigits.length >= 8 || distinctHs10.length <= 1 ? "hs10_exact" : "hs6_range";

    out.push({
      hs6Code,
      originId: origin,
      destinationId: dest,
      stackedNonFtaPct,
      resolutionLevel,
      minStackedRatePct,
      maxStackedRatePct,
      childLinesCount: Math.max(1, distinctHs10.length),
      discriminators: lineEntries
        .slice(0, 6)
        .map(([hs10Code, info]) => ({
          hs10Code,
          description: lineDesc.get(hs10Code) ?? hs10Code,
          ratePct: info.total,
        })),
      breakdown: representativeRows.map((r) => ({
        dutyLayer: r.dutyLayer,
        ratePct: r.ratePct,
        legalCitation: `${r.legalCitation}${inheritedNote}`,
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

export function screenEntitiesLocally(params: {
  name: string;
  country?: string;
  entityKind?: SilverSanctionedEntity["entityKind"];
  lei?: string;
  minScore?: number;
  includeNonCommercial?: boolean;
}): Array<EntityScreeningHit & { verdict: EntityMatchVerdict }> {
  return screenEntityPool({
    name: params.name,
    country: params.country,
    entityKind: params.entityKind,
    lei: params.lei,
    minScore: params.minScore ?? 0.75,
    includeNonCommercial: params.includeNonCommercial,
    pool: cachedEntityIndex?.pool ?? Array.from(entityCache.values()),
    idfWeights: cachedIdfWeights,
    searchIndex: cachedEntityIndex,
  });
}

export function queryCorridorPulseRollup(params: {
  target: string;
  windowDays?: 7 | 30;
  asOfDate?: string;
  includeNonCommercial?: boolean;
}): CorridorPulseRollup {
  const targetId = params.target.trim().toLowerCase();
  const windowDays: 7 | 30 = params.windowDays === 7 ? 7 : 30;
  const asOfAnchor = (params.asOfDate ?? new Date().toISOString().slice(0, 10)).slice(0, 10);
  const asOfEndMs = Date.parse(`${asOfAnchor}T23:59:59.999Z`);
  const asOfStartMs = Date.parse(`${asOfAnchor}T00:00:00.000Z`);
  const windowStartMs = asOfEndMs - windowDays * 86_400_000;

  const pool = filterByLicensePolicy(
    Array.from(eventCache.values()),
    params.includeNonCommercial
  );

  const matching = pool.filter((ev) => {
    const matchesTarget =
      ev.corridorId?.toLowerCase() === targetId ||
      ev.jurisdictionId?.toLowerCase() === targetId;
    if (!matchesTarget) return false;
    const occurredMs = Date.parse(ev.occurredAt);
    if (!Number.isFinite(occurredMs)) return false;
    const inRollingWindow = occurredMs >= windowStartMs && occurredMs <= asOfEndMs;
    const expiresMs = ev.expiresAt ? Date.parse(ev.expiresAt) : Number.NaN;
    const activeAdvisory =
      Number.isFinite(expiresMs) && occurredMs <= asOfEndMs && expiresMs >= asOfStartMs;
    return inRollingWindow || activeAdvisory;
  });
  const verified = matching.filter((ev) => ev.verifiedTier !== "media_signal");
  const media = matching.filter((ev) => ev.verifiedTier === "media_signal");
  const transitDeltas = matching
    .map((ev) => ev.transitDeltaPct)
    .filter((v): v is number => typeof v === "number");
  const provenanceSources = matching
    .filter((ev) => Boolean(ev.sourceUrl))
    .map((ev) => ({
      eventId: ev.eventId,
      title: `${ev.actorPrimary ?? ev.provider}: ${ev.eventCategory.replace(/_/g, " ")}`,
      url: ev.sourceUrl as string,
      provider: ev.provider,
      occurredAt: ev.occurredAt,
      licenseTier: ev.licenseTier,
    }));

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
    provenanceSources,
  };
}

export const CORE_CHOKEPOINT_IDS: CorridorId[] = [
  "red_sea_suez",
  "taiwan_strait",
  "panama_canal",
  "strait_of_hormuz",
  "bab_el_mandeb",
  "strait_of_malacca",
];

function normalizeCorridorLookupId(raw: string): string {
  const s = raw.trim().toLowerCase().replace(/[\s/-]+/g, "_");
  if (s.includes("bab") || s.includes("mandeb")) return "bab_el_mandeb";
  if (s.includes("hormuz")) return "strait_of_hormuz";
  if (s.includes("malacca")) return "strait_of_malacca";
  if (s.includes("taiwan")) return "taiwan_strait";
  if (s.includes("panama")) return "panama_canal";
  if (s.includes("red_sea") || s.includes("suez")) return "red_sea_suez";
  return raw.trim().toLowerCase();
}

export function getCorridorEventsForTarget(
  target: string,
  includeNonCommercial = process.env.ENABLE_NC_RESEARCH_FEEDS === "true"
): SilverGeopoliticalEvent[] {
  const targetId = target.trim().toLowerCase();
  const normalizedTarget = normalizeCorridorLookupId(target);
  return filterByLicensePolicy(
    Array.from(eventCache.values()),
    includeNonCommercial
  ).filter((ev) => {
    const cId = ev.corridorId?.toLowerCase() ?? "";
    const jId = ev.jurisdictionId?.toLowerCase() ?? "";
    return (
      cId === targetId ||
      cId === normalizedTarget ||
      jId === targetId ||
      jId === normalizedTarget
    );
  });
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
export function initTestBaselineEltCaches(): void {
  initBaselineEltCaches();
}

if (process.env.NODE_ENV === "test") {
  initBaselineEltCaches();
}

async function persistGraphBatchesAndApply<T>(
  items: T[],
  projectFn: (item: T) => ReturnType<typeof projectTariffRuleToGraph>,
  onBatchSuccess: (batchItems: T[]) => void,
  batchSize = 200
): Promise<number> {
  let synced = 0;
  for (let i = 0; i < items.length; i += batchSize) {
    const slice = items.slice(i, i + batchSize);
    const nodes: ReturnType<typeof projectTariffRuleToGraph>["nodes"] = [];
    const edges: ReturnType<typeof projectTariffRuleToGraph>["edges"] = [];
    const seenNodeKeys = new Set<string>();
    for (const item of slice) {
      const projected = projectFn(item);
      for (const n of projected.nodes) {
        const k = `${n.type}:${n.key}`;
        if (!seenNodeKeys.has(k)) {
          seenNodeKeys.add(k);
          nodes.push(n);
        }
      }
      edges.push(...projected.edges);
    }
    if (nodes.length > 0 || edges.length > 0) {
      const res = await octoClient.upsertGraph(nodes, edges, "default");
      if (!res.ok) continue;
    }
    onBatchSuccess(slice);
    synced += slice.length;
  }
  return synced;
}

export async function syncTariffsFromOfficialApis(
  hs6Codes?: string[],
  observations?: Observation[]
): Promise<{ synced: number }> {
  // Explicit targeted query path (preserves deterministic per-HS6 behavior and tests)
  if (Array.isArray(hs6Codes)) {
    let synced = 0;
    const nowIso = new Date().toISOString();
    const overlays = buildChapter99OverlayIndex([], [], nowIso);
    for (const hs6 of hs6Codes) {
      try {
        const url = officialUrl("hts.usitc.gov", `/reststop/search?keyword=${encodeURIComponent(hs6)}`);
        const res = await fetch(url, { headers: { "User-Agent": POLITE_BOT_USER_AGENT, Accept: "application/json" } });
        if (!res.ok) continue;
        const rows = (await res.json()) as Array<{ htsno?: string; general?: string; description?: string }>;
        if (!Array.isArray(rows)) continue;
        observations?.push({ record_id: `usitc-${hs6}`, source_kind: "tariff", source_url: url, jurisdiction: "us", payload: JSON.stringify(rows) });
        const hit = rows.find((r) => typeof r.htsno === "string" && r.htsno.replace(/\./g, "").startsWith(hs6));
        if (!hit?.htsno) continue;
        const pctMatch = String(hit.general ?? "").match(/(\d+(?:\.\d+)?)\s*%/);
        const ratePct = /free/i.test(String(hit.general ?? "")) ? 0 : pctMatch ? Number(pctMatch[1]) : null;
        if (ratePct === null) continue;
        const baseRow: SilverTariffRate = {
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
        const withOverlays = applyChapter99OverlaysToTariffs([baseRow], overlays, nowIso);
        const batch = projectTariffRuleToGraph(baseRow);
        if (batch.nodes.length > 0 || batch.edges.length > 0) {
          if (!(await octoClient.upsertGraph(batch.nodes, batch.edges, "default")).ok) continue;
        }
        upsertTariffCache(withOverlays);
        synced += 1;
      } catch {
        // Non-fatal: baseline cache stays active
      }
    }
    return { synced };
  }

  // Bulk Bronze -> Silver -> Gold USITC + Chapter 99 + UK Trade Tariff v2 + EU TARIC + India CBIC ingestion (sequential to bound peak heap)
  const usitcRes = await fetchUsitcFullSchedule();
  const ukRes = await fetchUkTradeTariffV2();
  const euRes = await fetchEuTaricBulkSchedule();
  const inRes = await fetchIndiaCbicTariffSchedule();

  if (usitcRes.usitcManifest) setDatasetManifest(usitcRes.usitcManifest);
  if (usitcRes.ch99Manifest) setDatasetManifest(usitcRes.ch99Manifest);
  if (usitcRes.ch99Overlays.length > 0) setChapter99Overlays(usitcRes.ch99Overlays);
  if (ukRes.manifest) setDatasetManifest(ukRes.manifest);
  if (euRes.manifest) setDatasetManifest(euRes.manifest);
  if (inRes.manifest) setDatasetManifest(inRes.manifest);

  const allTariffs = [
    ...usitcRes.tariffRows,
    ...ukRes.tariffRows,
    ...euRes.tariffRows,
    ...inRes.tariffRows,
  ];
  if (observations && allTariffs.length > 0) {
    observations.push({
      record_id: `tariffs-bulk-summary-${Date.now()}`,
      source_kind: "tariff",
      source_url: officialUrl("hts.usitc.gov", "/reststop/exportList?format=JSON&from=0101&to=9999&styles=false"),
      jurisdiction: "us,uk,eu,in",
      payload: JSON.stringify({
        usitcRows: usitcRes.tariffRows.length,
        ch99Overlays: usitcRes.ch99Overlays.length,
        ukV2Rows: ukRes.tariffRows.length,
        euTaricRows: euRes.tariffRows.length,
        inCbicRows: inRes.tariffRows.length,
      }),
    });
  }

  if (allTariffs.length > 0) {
    upsertTariffCache(allTariffs);
  }
  const causalSubset = [
    ...allTariffs.filter((r) => r.destinationId === "in").slice(0, 40),
    ...allTariffs.filter((r) => r.destinationId === "eu").slice(0, 40),
    ...allTariffs.filter((r) => r.destinationId === "uk").slice(0, 30),
    ...allTariffs
      .filter((r) => r.destinationId === "us" && r.dutyLayer !== "MFN_BASE")
      .slice(0, 50),
  ];
  await persistGraphBatchesAndApply(
    causalSubset,
    projectTariffRuleToGraph,
    () => {},
    60
  );
  return { synced: allTariffs.length };
}

export async function syncSanctionsFromOfficialLists(
  queries?: string[],
  observations?: Observation[]
): Promise<{ synced: number }> {
  if (Array.isArray(queries)) {
    let synced = 0;
    const nowIso = new Date().toISOString();
    for (const q of queries) {
      try {
        const url = officialUrl("data.trade.gov", `/consolidated_screening_list/v1/search?q=${encodeURIComponent(q)}&size=10`);
        const res = await fetch(url, { headers: { "User-Agent": POLITE_BOT_USER_AGENT, Accept: "application/json" } });
        if (!res.ok) continue;
        const body = (await res.json()) as { results?: Array<Record<string, unknown>> };
        if (!Array.isArray(body.results)) continue;
        observations?.push({ record_id: `csl-${q}`, source_kind: "sanctions", source_url: url, jurisdiction: "us", payload: JSON.stringify(body) });
        for (const item of body.results.slice(0, 5)) {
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
          const batch = projectSanctionedEntityToGraph(entity);
          if (batch.nodes.length > 0 || batch.edges.length > 0) {
            if (!(await octoClient.upsertGraph(batch.nodes, batch.edges, "default")).ok) continue;
          }
          upsertEntityCache([entity]);
          synced += 1;
        }
      } catch {
        // Non-fatal
      }
    }
    return { synced };
  }

  const bulk = await syncAllSanctionsFeeds();
  for (const manifest of bulk.manifests) {
    setDatasetManifest(manifest);
  }
  if (observations && bulk.entities.length > 0) {
    observations.push({
      record_id: `sanctions-bulk-summary-${Date.now()}`,
      source_kind: "sanctions",
      source_url: officialUrl("www.trade.gov", "/consolidated-screening-list"),
      jurisdiction: "us,eu,uk",
      payload: JSON.stringify(
        bulk.results.map((r) => ({
          dataset: r.dataset,
          count: r.entities.length,
          skippedUnchanged: r.skippedUnchanged,
          error: r.error ?? null,
        }))
      ),
    });
  }

  if (bulk.entities.length > 0) {
    upsertEntityCache(bulk.entities);
  }
  const causalAnchors = bulk.entities
    .filter((e) => Boolean(e.parentEntityId || e.lei || e.listProgram === "DHS_UFLPA"))
    .slice(0, 100);
  await persistGraphBatchesAndApply(
    causalAnchors,
    projectSanctionedEntityToGraph,
    () => {},
    50
  );
  return { synced: bulk.entities.length };
}

let corridorSyncInFlight: Promise<{ synced: number }> | null = null;

async function runSyncCorridorPulse(observations?: Observation[]): Promise<{ synced: number }> {
  const [maradRes, portWatchRes] = await Promise.all([
    fetchMaradMsciAdvisories(),
    fetchImfPortWatchChokepoints(),
  ]);

  if (maradRes.manifest) setDatasetManifest(maradRes.manifest);
  if (portWatchRes.manifest) setDatasetManifest(portWatchRes.manifest);

  if (portWatchRes.dailyHistoryByCorridor) {
    for (const [corridorId, rows] of Object.entries(portWatchRes.dailyHistoryByCorridor)) {
      if (rows.length > 0) {
        corridorDailyHistoryCache.set(corridorId.toLowerCase(), rows);
      }
    }
  }

  const immediateEvents: SilverGeopoliticalEvent[] = [
    ...maradRes.events,
    ...portWatchRes.events,
  ];
  // Populate live PortWatch & maritime advisories immediately before sequential GDELT calls
  if (immediateEvents.length > 0) {
    upsertEventCache(immediateEvents);
  }

  const collectedEvents: SilverGeopoliticalEvent[] = [...immediateEvents];

  // Secondary media signal via GDELT 2.0 90-day timelinevol with circuit-breaker
  const nowIso = new Date().toISOString();
  const lanes: Array<{ corridorId: CorridorId; query: string }> = [
    { corridorId: "red_sea_suez", query: "Red Sea Suez shipping" },
    { corridorId: "taiwan_strait", query: "Taiwan Strait shipping" },
    { corridorId: "panama_canal", query: "Panama Canal shipping" },
    { corridorId: "strait_of_hormuz", query: "Strait of Hormuz shipping" },
    { corridorId: "bab_el_mandeb", query: "Bab el-Mandeb Red Sea shipping" },
    { corridorId: "strait_of_malacca", query: "Strait of Malacca shipping" },
  ];
  const dailyGdeltBatch: SilverGeopoliticalEvent[] = [];
  const gdeltThrottleMs = process.env.NODE_ENV === "test" ? 0 : 5500;
  for (let i = 0; i < lanes.length; i += 1) {
    const lane = lanes[i];
    if (i > 0 && gdeltThrottleMs > 0) {
      await new Promise((r) => setTimeout(r, gdeltThrottleMs));
    }
    try {
      const gdeltRes = await fetchGdeltCorridorTimeline(lane.corridorId, lane.query, {
        throttleMs: gdeltThrottleMs,
      });
      if (!gdeltRes.ok || gdeltRes.timelineVol.length === 0) continue;

      const toneByDay = new Map<string, number>();
      for (const tp of gdeltRes.timelineTone) {
        const d8 = tp.date.slice(0, 8);
        if (/^\d{8}$/.test(d8)) {
          toneByDay.set(d8, tp.value);
        }
      }
      for (const vp of gdeltRes.timelineVol.slice(-90)) {
        const d8 = vp.date.slice(0, 8);
        if (!/^\d{8}$/.test(d8)) continue;
        const isoDay = `${d8.slice(0, 4)}-${d8.slice(4, 6)}-${d8.slice(6, 8)}`;
        const toneVal = toneByDay.get(d8) ?? gdeltRes.anomaly?.meanTone7d ?? null;
        dailyGdeltBatch.push({
          eventId: `gdelt-daily-${lane.corridorId}-${isoDay}`,
          provider: "gdelt_v2",
          occurredAt: `${isoDay}T00:00:00.000Z`,
          jurisdictionId: lane.corridorId === "taiwan_strait" ? "tw" : null,
          corridorId: lane.corridorId,
          actorPrimary: "GDELT 2.0 Daily Corridor Signal",
          actorTarget: lane.corridorId,
          eventCategory: "chokepoint_congestion",
          verifiedTier: "media_signal",
          severityScore: Number(vp.value) || 0,
          toneScore: toneVal,
          transitDeltaPct: null,
          licenseTier: "open_attribution",
          attributionText: "GDELT Project 2.0 (Open Attribution)",
          sourceUrl: gdeltRes.sourceUrl,
          ingestedAt: nowIso,
        });
      }

      if (gdeltRes.anomaly) {
        const severityScore = Number(
          Math.max(1.0, Math.min(9.0, 4.0 + gdeltRes.anomaly.zVol * 1.25)).toFixed(2)
        );
        collectedEvents.push({
          eventId: `gdelt-zscore-${lane.corridorId}-${nowIso.slice(0, 10)}`,
          provider: "gdelt_v2",
          occurredAt: nowIso,
          jurisdictionId: lane.corridorId === "taiwan_strait" ? "tw" : null,
          corridorId: lane.corridorId,
          actorPrimary: "GDELT 2.0 90d Baseline Z-Score",
          actorTarget: lane.corridorId,
          eventCategory: "chokepoint_congestion",
          verifiedTier: "media_signal",
          severityScore,
          toneScore: gdeltRes.anomaly.meanTone7d,
          transitDeltaPct: null,
          licenseTier: "open_attribution",
          attributionText: "GDELT Project 2.0 (Open Attribution)",
          sourceUrl: gdeltRes.sourceUrl,
          ingestedAt: nowIso,
        });
      }
    } catch {
      // Circuit breaker: preserve official advisories + PortWatch without fabricating scores
    }
  }
  if (dailyGdeltBatch.length > 0) {
    upsertEventCache(dailyGdeltBatch);
    setDatasetManifest({
      dataset: "grc-corridors-gdelt-90d",
      versionId: `gdelt-${nowIso.slice(0, 10)}`,
      snapshotId: `gdelt-${dailyGdeltBatch.length}`,
      sha256: computeContentHash(`gdelt-${dailyGdeltBatch.length}-${nowIso.slice(0, 10)}`),
      rowCount: dailyGdeltBatch.length,
      minRowCountThreshold: 200,
      syncedAt: nowIso,
      maxAgeHours: 48,
      sourceUrl: "https://www.gdeltproject.org/",
      licenseTier: "open_attribution",
      duckdbVerifiedJobId: "live-gdelt-sync",
      completenessStatus: dailyGdeltBatch.length >= 200 ? "verified_full" : "partial_sample",
    });
  }
  if (collectedEvents.length > 0) {
    upsertEventCache(collectedEvents);
  }

  if (observations && collectedEvents.length > 0) {
    observations.push({
      record_id: `corridors-summary-${Date.now()}`,
      source_kind: "corridor",
      source_url: officialUrl("www.maritime.dot.gov", "/msci-advisories"),
      jurisdiction: "global",
      payload: JSON.stringify({
        maradCount: maradRes.events.length,
        portwatchCount: portWatchRes.events.length,
        portwatchDisabledByLicense: portWatchRes.disabledByLicensePolicy,
        totalEvents: collectedEvents.length,
      }),
    });
  }

  let persisted = 0;
  try {
    persisted = await persistGraphBatchesAndApply(
      collectedEvents,
      projectCorridorEventToGraph,
      (batch) => upsertEventCache(batch),
      100
    );
  } catch {
    // Keep serving live in-memory events even if Octo graph persistence fails temporarily
  }
  return { synced: Math.max(persisted, collectedEvents.length) + dailyGdeltBatch.length };
}

export async function syncCorridorPulse(observations?: Observation[]): Promise<{ synced: number }> {
  if (corridorSyncInFlight) return corridorSyncInFlight;
  corridorSyncInFlight = runSyncCorridorPulse(observations).finally(() => {
    corridorSyncInFlight = null;
  });
  return corridorSyncInFlight;
}

const POLITE_UA_FALLBACK = POLITE_BOT_USER_AGENT;

export async function runFullEltCycle(): Promise<{
  startedAt: string;
  completedAt: string;
  duckLakeInitialized: boolean;
  duckLakeSnapshot: Awaited<ReturnType<typeof publishObservations>> | null;
  duckLakeError: string | null;
  tariffsSynced: number;
  sanctionsSynced: number;
  corridorsSynced: number;
  statutesSynced: number;
  prefetchIngested: number;
}> {
  const startedAt = new Date().toISOString();
  // Only archive what was actually fetched this cycle. Never export the in-memory baseline.
  const observations: Observation[] = [];
  const tariffs = await syncTariffsFromOfficialApis(undefined, observations);
  const sanctions = await syncSanctionsFromOfficialLists(undefined, observations);
  const corridors = await syncCorridorPulse(observations);
  const statutes = await syncStructuredStatutes().catch(() => ({ quorumIngested: 0 }));
  const prefetch = await runPrefetchPipeline(undefined, { observations }).catch(() => ({
    results: [] as PrefetchItemResult[],
  }));
  const regNowIso = new Date().toISOString();
  setDatasetManifest({
    dataset: "grc-regulatory-inventory",
    versionId: `elt-${regNowIso.slice(0, 10)}`,
    snapshotId: `reg-${SEED_REGULATORY_RECORDS.length + statutes.quorumIngested}`,
    sha256: computeContentHash(`reg-${SEED_REGULATORY_RECORDS.length + statutes.quorumIngested}`),
    rowCount: SEED_REGULATORY_RECORDS.length + statutes.quorumIngested,
    minRowCountThreshold: 20,
    syncedAt: regNowIso,
    maxAgeHours: 168,
    sourceUrl: "https://www.federalregister.gov/",
    licenseTier: "public_domain",
    duckdbVerifiedJobId: "live-elt-statutes",
    completenessStatus: "verified_full",
  });
  await autoPromoteVerifiedOntologyCandidates().catch(() => null);
  let duckLakeSnapshot = null;
  let duckLakeError = null;
  try {
    duckLakeSnapshot = await publishObservations(octoClient, "grc-feed-observations", observations);
  } catch (error) {
    duckLakeError = error instanceof Error ? error.message : "Snapshot verification failed";
  }
  return {
    startedAt,
    completedAt: new Date().toISOString(),
    duckLakeInitialized: duckLakeSnapshot !== null,
    duckLakeSnapshot,
    duckLakeError,
    tariffsSynced: tariffs.synced,
    sanctionsSynced: sanctions.synced,
    corridorsSynced: corridors.synced,
    statutesSynced: statutes.quorumIngested,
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

/**
 * Non-blocking startup warm-up so sanctions, tariffs, daily shipping histories,
 * structured multi-industry statutes, and verified ontology promotions are populated
 * right after every deploy/restart instead of waiting for the 12-hour timer.
 */
export async function warmUpLiveFeedsOnStartup(): Promise<void> {
  const t0 = Date.now();
  // Project Place-Tree inheritance edges (City -> State -> Country -> Trade Bloc) into graph
  try {
    const hierarchyBatch = projectJurisdictionHierarchyToGraph();
    if (hierarchyBatch.nodes.length > 0 || hierarchyBatch.edges.length > 0) {
      await octoClient.upsertGraph(hierarchyBatch.nodes, hierarchyBatch.edges, "default");
    }
  } catch (err) {
    console.warn(
      "Startup warm-up hierarchy projection failed:",
      err instanceof Error ? err.message : String(err)
    );
  }

  let sanctionsSynced = 0;
  let tariffsSynced = 0;
  let corridorsSynced = 0;
  let statutesSynced = 0;

  try {
    sanctionsSynced = (await syncSanctionsFromOfficialLists()).synced;
  } catch (err) {
    console.warn("Startup warm-up sanctions failed:", err instanceof Error ? err.message : String(err));
  }
  try {
    tariffsSynced = (await syncTariffsFromOfficialApis()).synced;
  } catch (err) {
    console.warn("Startup warm-up tariffs failed:", err instanceof Error ? err.message : String(err));
  }
  try {
    corridorsSynced = (await syncCorridorPulse()).synced;
  } catch (err) {
    console.warn("Startup warm-up corridors failed:", err instanceof Error ? err.message : String(err));
  }
  try {
    statutesSynced = (await syncStructuredStatutes()).quorumIngested;
  } catch (err) {
    console.warn("Startup warm-up statutes failed:", err instanceof Error ? err.message : String(err));
  }

  const warmNowIso = new Date().toISOString();
  setDatasetManifest({
    dataset: "grc-regulatory-inventory",
    versionId: `warmup-${warmNowIso.slice(0, 10)}`,
    snapshotId: `warmup-${SEED_REGULATORY_RECORDS.length + statutesSynced}`,
    sha256: computeContentHash(`warmup-${SEED_REGULATORY_RECORDS.length + statutesSynced}`),
    rowCount: SEED_REGULATORY_RECORDS.length + statutesSynced,
    minRowCountThreshold: 20,
    syncedAt: warmNowIso,
    maxAgeHours: 168,
    sourceUrl: "https://www.federalregister.gov/",
    licenseTier: "public_domain",
    duckdbVerifiedJobId: "startup-warmup",
    completenessStatus: "verified_full",
  });

  const promoRes = await autoPromoteVerifiedOntologyCandidates().catch(() => ({
    evaluated: 0,
    promoted: 0,
    keptPending: 0,
    rejectedNoise: 0,
    promotedIds: [] as string[],
  }));

  const elapsedSec = ((Date.now() - t0) / 1000).toFixed(1);
  const rssMb = Math.round(process.memoryUsage().rss / 1024 / 1024);
  console.log(
    `Startup warm-up finished (${elapsedSec}s, rss=${rssMb}MB): sanctions=${sanctionsSynced} tariffs=${tariffsSynced} corridors=${corridorsSynced} statutes=${statutesSynced} autoPromoted=${promoRes.promoted}/${promoRes.evaluated} rejectedNoise=${promoRes.rejectedNoise}`
  );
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
