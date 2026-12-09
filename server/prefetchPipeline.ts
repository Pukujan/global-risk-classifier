import "dotenv/config";
import { getOctoConfig, octoClient } from "./octoClient.js";
import { ingestRegulatoryRecord } from "./seedPipeline.js";
import { storage } from "./storage.js";
import type { RawRegulatoryRecord } from "../ontology/validator.js";

export interface OfficialSourceTarget {
  id: string;
  jurisdictionId: string;
  jurisdictionName: string;
  jurisdictionLevel: string;
  parentJurisdictionId: string | null;
  title: string;
  url: string;
  publisher: string;
  kind: RawRegulatoryRecord["kind"];
  productTypes: string[];
}

export const OFFICIAL_SOURCE_REGISTRY: OfficialSourceTarget[] = [
  {
    id: "src-nyc-dcwp",
    jurisdictionId: "nyc",
    jurisdictionName: "New York City, NY, USA",
    jurisdictionLevel: "city_municipal",
    parentJurisdictionId: "nys",
    title: "NYC DCWP · Micromobility & Lithium-Ion Battery Notices",
    url: "https://www.nyc.gov/site/dca/about/micromobility-notices.page",
    publisher: "NYC Department of Consumer and Worker Protection",
    kind: "active_law",
    productTypes: ["ebike", "replacement_battery", "charger"],
  },
  {
    id: "src-nys-495a",
    jurisdictionId: "nys",
    jurisdictionName: "New York State, USA",
    jurisdictionLevel: "state_province",
    parentJurisdictionId: "us",
    title: "New York State Senate · GBL § 495-a Lithium-Ion Batteries",
    url: "https://www.nysenate.gov/legislation/laws/GBS/495-A",
    publisher: "New York State Senate",
    kind: "active_law",
    productTypes: ["ebike", "replacement_battery"],
  },
  {
    id: "src-eu-2023-1542",
    jurisdictionId: "eu",
    jurisdictionName: "European Union",
    jurisdictionLevel: "supranational",
    parentJurisdictionId: null,
    title: "EUR-Lex · EU Batteries Regulation (EU) 2023/1542",
    url: "https://eur-lex.europa.eu/eli/reg/2023/1542/oj",
    publisher: "EUR-Lex",
    kind: "regulation",
    productTypes: ["ebike", "replacement_battery"],
  },
  {
    id: "src-us-cpsc",
    jurisdictionId: "us",
    jurisdictionName: "United States (Federal)",
    jurisdictionLevel: "country",
    parentJurisdictionId: null,
    title: "U.S. CPSC · Micromobility & Lithium-Ion Battery Safety",
    url: "https://www.cpsc.gov/Safety-Education/Safety-Education-Centers/Micromobility-Information-Center",
    publisher: "U.S. Consumer Product Safety Commission",
    kind: "agency_guidance",
    productTypes: ["ebike", "replacement_battery", "charger"],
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

export async function fetchSourceDocument(url: string): Promise<{
  ok: boolean;
  text: string;
  fetchProvider: "tinyfish-vault" | "direct-official-http" | "unavailable";
}> {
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
      const tfText =
        tfRes.data?.markdown ??
        tfRes.data?.content ??
        tfRes.data?.text ??
        (tfRes.data?.html ? stripHtmlToText(tfRes.data.html) : "");
      if (tfRes.ok && tfText.trim().length > 60) {
        return { ok: true, text: tfText.slice(0, 18000), fetchProvider: "tinyfish-vault" };
      }
    } catch {
      // Fall through to direct official fetch
    }
  }

  // Fallback: direct HTTP fetch of the official government/agency page
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 9000);
  try {
    const res = await fetch(url, {
      headers: {
        "User-Agent": "Mozilla/5.0 (compatible; GlobalRiskClassifierBot/1.0)",
        Accept: "text/html,application/xhtml+xml,text/plain",
      },
      signal: controller.signal,
    });
    if (!res.ok) {
      return { ok: false, text: "", fetchProvider: "unavailable" };
    }
    const raw = await res.text();
    const cleaned = stripHtmlToText(raw);
    if (cleaned.length < 40) {
      return { ok: false, text: "", fetchProvider: "unavailable" };
    }
    return {
      ok: true,
      text: cleaned.slice(0, 120000),
      fetchProvider: "direct-official-http",
    };
  } catch {
    return { ok: false, text: "", fetchProvider: "unavailable" };
  } finally {
    clearTimeout(timer);
  }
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
  fetchProvider: string;
  fileId: string | null;
  standardsDetected: string[];
  conceptTags: string[];
  candidatesStaged: string[];
  ingested: boolean;
}

export async function runPrefetchPipeline(
  jurisdictionFilter?: string[]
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
    const fetched = await fetchSourceDocument(target.url);
    if (!fetched.ok) {
      results.push({
        sourceId: target.id,
        jurisdictionId: target.jurisdictionId,
        url: target.url,
        fetchProvider: fetched.fetchProvider,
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
      content: `Source: ${target.url}\nFetchedAt: ${new Date().toISOString()}\nProvider: ${fetched.fetchProvider}\n\n${fetched.text}`,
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
      sourceUrl: target.url,
      publisher: target.publisher,
      quote: extracted.excerpt,
      perspective: "ai_research",
      conceptTags: extracted.conceptTags,
    });

    results.push({
      sourceId: target.id,
      jurisdictionId: target.jurisdictionId,
      url: target.url,
      fetchProvider: fetched.fetchProvider,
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
    outcome: `fetched_${results.filter((r) => r.ingested).length}_of_${results.length}`,
    metadata: { results },
    createdAt: completedAt,
  });

  return { startedAt, completedAt, results };
}

export function startPrefetchScheduler(intervalMinutes?: number): NodeJS.Timeout | null {
  const mins = intervalMinutes ?? Number(process.env.PREFETCH_INTERVAL_MINUTES ?? 0);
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
