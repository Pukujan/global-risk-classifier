import "dotenv/config";
import crypto from "node:crypto";
import { getOctoConfig, octoClient } from "./octoClient.js";
import { ingestRegulatoryRecord } from "./seedPipeline.js";
import { storage } from "./storage.js";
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
    webUrl: "https://legistar.council.nyc.gov/Legislation.aspx",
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
      : "https://legistar.council.nyc.gov/Legislation.aspx");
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
