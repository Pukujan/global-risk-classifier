import type {
  CorridorDailyObservation,
  CorridorId,
  DatasetManifest,
  SilverGeopoliticalEvent,
} from "../dataModel.js";
import { ingestRegulatoryRecord, type IngestResult } from "../seedPipeline.js";
import {
  chunkLegalDocumentForRag,
  evaluateWapGate,
} from "../verifiedPortals.js";
import {
  archiveFeedAndBuildManifest,
  chunkRecordsAsObservations,
  decodeXmlEntities,
  fetchWithTimeout,
  sha256Hex,
  stripHtmlToText,
} from "./feedUtils.js";

const POLITE_UA =
  "GlobalRiskClassifierBot/1.0 (Compliance Research; +https://github.com/Pukujan/global-risk-classifier)";

export const MARAD_MSCI_URL = "https://www.maritime.dot.gov/msci-advisories";
export const IMF_PORTWATCH_DAILY_URL =
  "https://services9.arcgis.com/weJ1QsnbMYJlCHdG/arcgis/rest/services/Daily_Chokepoints_Data/FeatureServer/0/query";
export const FEDERAL_REGISTER_API_URL =
  "https://www.federalregister.gov/api/v1/documents.json";
export const UK_LEGISLATION_ATOM_URL = "https://www.legislation.gov.uk/new/data.feed";
export const CPSC_RECALLS_API_URL =
  "https://www.saferproducts.gov/RestWebServices/Recall?format=json&RecallDateStart=2025-01-01";
export const JAPAN_EGOV_V2_URL = "https://laws.e-gov.go.jp/api/2/laws?limit=20";

export const PORTWATCH_CHOKEPOINT_MAP: Record<
  string,
  { corridorId: CorridorId; portName: string; jurisdictionId: string | null }
> = {
  chokepoint1: { corridorId: "red_sea_suez", portName: "Suez Canal", jurisdictionId: null },
  chokepoint2: { corridorId: "panama_canal", portName: "Panama Canal", jurisdictionId: null },
  chokepoint3: { corridorId: "bosporus", portName: "Bosporus Strait", jurisdictionId: null },
  chokepoint4: { corridorId: "bab_el_mandeb", portName: "Bab el-Mandeb Strait", jurisdictionId: null },
  chokepoint5: { corridorId: "strait_of_malacca", portName: "Malacca Strait", jurisdictionId: "sg" },
  chokepoint6: { corridorId: "strait_of_hormuz", portName: "Strait of Hormuz", jurisdictionId: null },
  chokepoint7: { corridorId: "cape_of_good_hope", portName: "Cape of Good Hope", jurisdictionId: null },
  chokepoint11: { corridorId: "taiwan_strait", portName: "Taiwan Strait", jurisdictionId: "tw" },
};

function inferCorridorFromText(text: string): CorridorId | null {
  const lower = text.toLowerCase();
  if (lower.includes("bab el-mandeb") || lower.includes("bab al-mandab")) {
    return "bab_el_mandeb";
  }
  if (lower.includes("red sea") || lower.includes("suez") || lower.includes("aden")) {
    return "red_sea_suez";
  }
  if (lower.includes("hormuz") || lower.includes("persian gulf") || lower.includes("arabian gulf")) {
    return "strait_of_hormuz";
  }
  if (lower.includes("taiwan")) return "taiwan_strait";
  if (lower.includes("panama")) return "panama_canal";
  if (lower.includes("malacca") || lower.includes("singapore strait")) return "strait_of_malacca";
  if (lower.includes("bosporus") || lower.includes("black sea")) return "bosporus";
  if (lower.includes("cape of good hope")) return "cape_of_good_hope";
  return null;
}

/**
 * Pure parser for U.S. MARAD Maritime Security Communications with Industry (MSCI) HTML page.
 */
export function parseMaradMsciHtml(
  htmlText: string,
  nowIso = new Date().toISOString()
): SilverGeopoliticalEvent[] {
  const out: SilverGeopoliticalEvent[] = [];
  const seenIds = new Set<string>();

  const rows = htmlText.match(/<tr\b[^>]*>[\s\S]*?<\/tr>/gi) ?? [];
  for (const row of rows) {
    if (/<th\b/i.test(row) && !/<td\b/i.test(row)) continue;
    const linkMatch = row.match(/<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/i);
    const cells = Array.from(row.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)).map((m) =>
      stripHtmlToText(m[1] ?? "")
    );
    const rowText = cells.join(" ") || stripHtmlToText(row);
    const advMatch = rowText.match(/\b(20\d{2}-\d{3}[A-Z]?)\b/);
    if (!advMatch && !linkMatch) continue;

    const code = advMatch?.[1] ?? sha256Hex(rowText).slice(0, 10);
    const eventId = `marad-msci-${code}`;
    if (seenIds.has(eventId)) continue;
    seenIds.add(eventId);

    const hrefRaw = linkMatch?.[1] ?? "";
    const sourceUrl = hrefRaw.startsWith("http")
      ? hrefRaw
      : hrefRaw.startsWith("/")
      ? `https://www.maritime.dot.gov${hrefRaw}`
      : MARAD_MSCI_URL;

    const corridorId = inferCorridorFromText(rowText);
    const dateMatch = rowText.match(
      /\b(\d{4}-\d{2}-\d{2}|(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{1,2},\s+20\d{2})\b/i
    );
    const parsedDate =
      dateMatch?.[1] && !Number.isNaN(Date.parse(dateMatch[1]))
        ? new Date(dateMatch[1]).toISOString()
        : nowIso;
    const expiresAt = new Date(Date.parse(parsedDate) + 90 * 86_400_000).toISOString();

    const highKinetic = /\b(attack|missile|drone|seizure|mining|blockade|hostile)\b/i.test(
      rowText
    );

    out.push({
      eventId,
      provider: "official_advisory",
      occurredAt: parsedDate,
      expiresAt,
      jurisdictionId: corridorId === "taiwan_strait" ? "tw" : null,
      corridorId,
      actorPrimary: "U.S. Maritime Administration (MARAD MSCI)",
      actorTarget: corridorId ?? "Global Maritime Corridors",
      eventCategory: highKinetic ? "port_blockade" : "chokepoint_congestion",
      verifiedTier: "official_notice",
      severityScore: highKinetic ? 8.2 : 6.0,
      toneScore: null,
      transitDeltaPct: null,
      licenseTier: "public_domain",
      attributionText: "U.S. MARAD MSCI Advisories (Public Domain)",
      sourceUrl,
      ingestedAt: nowIso,
    });
  }

  return out;
}

async function fetchMaradFederalRegisterFallback(
  nowIso: string
): Promise<{ events: SilverGeopoliticalEvent[]; digestInput: string }> {
  const url = `${FEDERAL_REGISTER_API_URL}?conditions%5Bterm%5D=maritime%20advisory%20OR%20%22Red%20Sea%22%20OR%20%22Strait%20of%20Hormuz%22%20OR%20%22Panama%20Canal%22%20OR%20%22Taiwan%20Strait%22&per_page=25`;
  const res = await fetchWithTimeout(url, {
    timeoutMs: 12_000,
    headers: { "User-Agent": POLITE_UA, Accept: "application/json" },
  });
  if (!res.ok) {
    return { events: [], digestInput: "" };
  }
  const body = (await res.json()) as {
    results?: Array<{
      document_number?: string;
      title?: string;
      abstract?: string | null;
      html_url?: string;
      publication_date?: string;
    }>;
  };
  const docs = Array.isArray(body.results) ? body.results : [];
  const events: SilverGeopoliticalEvent[] = [];
  for (const doc of docs) {
    const combined = `${doc.title ?? ""} ${doc.abstract ?? ""}`.trim();
    const corridorId = inferCorridorFromText(combined);
    if (!corridorId) continue;

    const pubMs =
      doc.publication_date && !Number.isNaN(Date.parse(doc.publication_date))
        ? Date.parse(doc.publication_date)
        : Date.parse(nowIso);
    const occurredAt = new Date(pubMs).toISOString();
    const expiresAt = new Date(pubMs + 90 * 86_400_000).toISOString();
    const highKinetic = /\b(attack|missile|drone|seizure|mining|blockade|hostile|threat|security)\b/i.test(
      combined
    );
    const docId = (doc.document_number ?? sha256Hex(combined).slice(0, 10)).trim();
    events.push({
      eventId: `marad-fr-${docId}`,
      provider: "official_advisory",
      occurredAt,
      expiresAt,
      jurisdictionId: corridorId === "taiwan_strait" ? "tw" : null,
      corridorId,
      actorPrimary: "U.S. Maritime Administration (Federal Register)",
      actorTarget: corridorId,
      eventCategory: highKinetic ? "port_blockade" : "chokepoint_congestion",
      verifiedTier: "official_notice",
      severityScore: highKinetic ? 8.2 : 6.0,
      toneScore: null,
      transitDeltaPct: null,
      licenseTier: "public_domain",
      attributionText: "Federal Register MARAD Notices (Public Domain)",
      sourceUrl: doc.html_url || MARAD_MSCI_URL,
      ingestedAt: nowIso,
    });
  }
  return { events, digestInput: JSON.stringify(docs) };
}

export async function fetchMaradMsciAdvisories(options?: {
  archiveToDuckLake?: boolean;
}): Promise<{
  events: SilverGeopoliticalEvent[];
  manifest: DatasetManifest | null;
  error?: string;
}> {
  const nowIso = new Date().toISOString();
  try {
    let events: SilverGeopoliticalEvent[] = [];
    let rawForDigest = "";
    let usedFallback = false;

    try {
      const res = await fetchWithTimeout(MARAD_MSCI_URL, {
        timeoutMs: 15_000,
        headers: { "User-Agent": POLITE_UA, Accept: "text/html" },
      });
      if (res.ok) {
        const html = await res.text();
        rawForDigest = html;
        events = parseMaradMsciHtml(html, nowIso);
      }
    } catch {
      // Fall through to official Federal Register MARAD query below
    }

    if (events.length === 0) {
      const fallback = await fetchMaradFederalRegisterFallback(nowIso).catch(() => ({
        events: [] as SilverGeopoliticalEvent[],
        digestInput: "",
      }));
      events = fallback.events;
      if (fallback.digestInput) {
        rawForDigest = fallback.digestInput;
        usedFallback = true;
      }
    }

    if (options?.archiveToDuckLake === false) {
      return { events, manifest: null };
    }

    const sourceUsed = usedFallback ? FEDERAL_REGISTER_API_URL : MARAD_MSCI_URL;
    const obs = chunkRecordsAsObservations(events, {
      prefix: "marad-msci",
      sourceKind: "corridor_advisory",
      sourceUrl: sourceUsed,
      jurisdiction: "us",
      chunkSize: 100,
    });
    const { manifest } = await archiveFeedAndBuildManifest({
      dataset: "grc-corridors-advisories",
      observations: obs,
      domainRowCount: events.length,
      minRowCountThreshold: 0,
      maxAgeHours: 24,
      sourceUrl: sourceUsed,
      licenseTier: "public_domain",
      syncedAt: nowIso,
      rawDigest: sha256Hex(rawForDigest || nowIso),
    });
    return { events, manifest };
  } catch (err) {
    return {
      events: [],
      manifest: null,
      error: err instanceof Error ? err.message : "MARAD fetch failed",
    };
  }
}

export interface ImfPortWatchRawFeature {
  attributes?: {
    portid?: string;
    portname?: string;
    date?: number | string;
    n_total?: number;
    n_container?: number;
    n_tanker?: number;
    capacity?: number;
  };
}

function normalizePortWatchDateMs(raw: number | string | undefined): number | null {
  if (typeof raw === "number" && Number.isFinite(raw)) return raw;
  if (typeof raw === "string" && raw.trim()) {
    const ms = Date.parse(raw);
    if (Number.isFinite(ms)) return ms;
  }
  return null;
}

/**
 * Computes genuine rolling-window vs. prior-year same-window YoY `transitDeltaPct`
 * from IMF PortWatch `Daily_Chokepoints_Data` features (`licenseTier: "non_commercial"`).
 */
export function parseImfPortWatchFeatures(
  features: ImfPortWatchRawFeature[],
  options?: { windowDays?: 7 | 30; nowIso?: string }
): SilverGeopoliticalEvent[] {
  const windowDays = options?.windowDays ?? 30;
  const nowIso = options?.nowIso ?? new Date().toISOString();

  const grouped = new Map<
    string,
    Array<{ dateMs: number; nTotal: number; portName: string }>
  >();

  for (const f of features) {
    const a = f.attributes;
    if (!a?.portid) continue;
    const mapping = PORTWATCH_CHOKEPOINT_MAP[a.portid];
    if (!mapping) continue;
    const dateMs = normalizePortWatchDateMs(a.date);
    const nTotal = Number(a.n_total);
    if (dateMs === null || !Number.isFinite(nTotal)) continue;

    const list = grouped.get(a.portid) ?? [];
    list.push({
      dateMs,
      nTotal,
      portName: a.portname || mapping.portName,
    });
    grouped.set(a.portid, list);
  }

  const out: SilverGeopoliticalEvent[] = [];
  for (const [portId, series] of grouped.entries()) {
    const mapping = PORTWATCH_CHOKEPOINT_MAP[portId];
    if (!mapping || series.length === 0) continue;

    series.sort((a, b) => a.dateMs - b.dateMs);
    const latestMs = series[series.length - 1].dateMs;
    const recentStartMs = latestMs - windowDays * 86_400_000;
    const yoyEndMs = latestMs - 365 * 86_400_000;
    const yoyStartMs = yoyEndMs - windowDays * 86_400_000;

    const recentSlice = series.filter((p) => p.dateMs >= recentStartMs && p.dateMs <= latestMs);
    const yoySlice = series.filter((p) => p.dateMs >= yoyStartMs && p.dateMs <= yoyEndMs);

    const meanRecent =
      recentSlice.length > 0
        ? recentSlice.reduce((s, p) => s + p.nTotal, 0) / recentSlice.length
        : null;
    const meanYoy =
      yoySlice.length > 0
        ? yoySlice.reduce((s, p) => s + p.nTotal, 0) / yoySlice.length
        : null;

    const transitDeltaPct =
      meanRecent !== null && meanYoy !== null && meanYoy > 0
        ? Number((((meanRecent - meanYoy) / meanYoy) * 100).toFixed(1))
        : null;

    // Severity rises symmetrically when vessel volume drops sharply YoY (congestion/rerouting)
    const dropPct = transitDeltaPct !== null && transitDeltaPct < 0 ? Math.abs(transitDeltaPct) : 0;
    const severityScore = Number(Math.min(9.5, Math.max(2.0, 2.5 + dropPct / 10)).toFixed(1));
    const latestDateIso = new Date(latestMs).toISOString();

    out.push({
      eventId: `imf-portwatch-${mapping.corridorId}-${latestDateIso.slice(0, 10)}`,
      provider: "imf_portwatch",
      occurredAt: latestDateIso,
      jurisdictionId: mapping.jurisdictionId,
      corridorId: mapping.corridorId,
      actorPrimary: `IMF PortWatch (${mapping.portName})`,
      actorTarget: mapping.portName,
      eventCategory: dropPct >= 30 ? "port_blockade" : "chokepoint_congestion",
      verifiedTier: "verified_incident",
      severityScore,
      toneScore: null,
      transitDeltaPct,
      licenseTier: "non_commercial",
      attributionText: "IMF PortWatch Daily Chokepoints (Non-Commercial R&D)",
      sourceUrl: `https://portwatch.imf.org/pages/portwatch-data-and-methodology`,
      ingestedAt: nowIso,
    });
  }

  return out;
}

/**
 * Derives up to `historyDays` (default 180) daily rolling YoY transit delta observations
 * per corridor from raw IMF PortWatch `Daily_Chokepoints_Data` rows, assigning strictly
 * leak-free `disruptionOccurredNext30d` labels only once the full 30-day forward window
 * has matured (`date + 30d <= latestDate`).
 */
export function parseImfPortWatchDailyHistory(
  features: ImfPortWatchRawFeature[],
  options?: { windowDays?: number; historyDays?: number; disruptionThresholdPct?: number }
): Record<string, CorridorDailyObservation[]> {
  const windowDays = options?.windowDays ?? 30;
  const historyDays = options?.historyDays ?? 180;
  const thresholdPct = options?.disruptionThresholdPct ?? -15;

  const grouped = new Map<string, Array<{ dateMs: number; nTotal: number }>>();
  for (const f of features) {
    const a = f.attributes;
    if (!a?.portid) continue;
    const mapping = PORTWATCH_CHOKEPOINT_MAP[a.portid];
    if (!mapping) continue;
    const dateMs = normalizePortWatchDateMs(a.date);
    const nTotal = Number(a.n_total);
    if (dateMs === null || !Number.isFinite(nTotal)) continue;
    const list = grouped.get(mapping.corridorId) ?? [];
    list.push({ dateMs, nTotal });
    grouped.set(mapping.corridorId, list);
  }

  const out: Record<string, CorridorDailyObservation[]> = {};

  for (const [corridorId, rawSeries] of grouped.entries()) {
    rawSeries.sort((a, b) => a.dateMs - b.dateMs);
    if (rawSeries.length < 30) continue;

    // Dedupe by UTC day
    const dayMap = new Map<string, { dateMs: number; nTotal: number }>();
    for (const pt of rawSeries) {
      const iso = new Date(pt.dateMs).toISOString().slice(0, 10);
      dayMap.set(iso, pt);
    }
    const series = Array.from(dayMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([iso, pt]) => ({ iso, dateMs: pt.dateMs, nTotal: pt.nTotal }));

    const latestMs = series[series.length - 1].dateMs;
    const earliestNeededMs = latestMs - historyDays * 86_400_000;

    // Precompute rolling YoY delta for each day that has prior-year comparable data
    const yoyByDay: Array<{ iso: string; dateMs: number; deltaPct: number | null }> = [];
    for (const pt of series) {
      if (pt.dateMs < earliestNeededMs) continue;
      const recentStart = pt.dateMs - windowDays * 86_400_000;
      const yoyEnd = pt.dateMs - 365 * 86_400_000;
      const yoyStart = yoyEnd - windowDays * 86_400_000;
      const recent = series.filter((s) => s.dateMs >= recentStart && s.dateMs <= pt.dateMs);
      const yoy = series.filter((s) => s.dateMs >= yoyStart && s.dateMs <= yoyEnd);

      const meanRecent =
        recent.length >= 5
          ? recent.reduce((acc, s) => acc + s.nTotal, 0) / recent.length
          : null;
      const meanYoy =
        yoy.length >= 5
          ? yoy.reduce((acc, s) => acc + s.nTotal, 0) / yoy.length
          : null;

      const deltaPct =
        meanRecent !== null && meanYoy !== null && meanYoy > 0
          ? Number((((meanRecent - meanYoy) / meanYoy) * 100).toFixed(1))
          : null;
      yoyByDay.push({ iso: pt.iso, dateMs: pt.dateMs, deltaPct });
    }

    const dailyObs: CorridorDailyObservation[] = [];
    for (const day of yoyByDay) {
      const obs: CorridorDailyObservation = {
        date: day.iso,
        gdeltVolume: 0,
        gdeltTone: 0,
        portwatchTransitDeltaPct: day.deltaPct,
        officialAdvisoryActive: false,
      };

      // Strictly leak-free delayed label: only assign when full +30d window has matured
      if (day.dateMs + 30 * 86_400_000 <= latestMs) {
        const fwd = yoyByDay.filter(
          (f) => f.dateMs > day.dateMs && f.dateMs <= day.dateMs + 30 * 86_400_000 && f.deltaPct !== null
        );
        if (fwd.length >= 10) {
          const meanFwdDelta =
            fwd.reduce((acc, f) => acc + (f.deltaPct as number), 0) / fwd.length;
          obs.disruptionOccurredNext30d = meanFwdDelta <= thresholdPct;
        }
      }

      dailyObs.push(obs);
    }

    if (dailyObs.length > 0) {
      out[corridorId] = dailyObs;
    }
  }

  return out;
}

export async function fetchImfPortWatchChokepoints(options?: {
  includeNonCommercial?: boolean;
  archiveToDuckLake?: boolean;
}): Promise<{
  events: SilverGeopoliticalEvent[];
  dailyHistoryByCorridor?: Record<string, CorridorDailyObservation[]>;
  manifest: DatasetManifest | null;
  disabledByLicensePolicy: boolean;
  error?: string;
}> {
  const allowed =
    options?.includeNonCommercial ??
    process.env.ENABLE_NC_RESEARCH_FEEDS === "true";

  if (!allowed) {
    return {
      events: [],
      dailyHistoryByCorridor: {},
      manifest: null,
      disabledByLicensePolicy: true,
    };
  }

  const nowIso = new Date().toISOString();
  try {
    const portIds = Object.keys(PORTWATCH_CHOKEPOINT_MAP)
      .map((id) => `'${id}'`)
      .join(",");
    const where = encodeURIComponent(`portid IN (${portIds})`);
    const url = `${IMF_PORTWATCH_DAILY_URL}?where=${where}&outFields=portid,portname,date,n_total,n_container,n_tanker,capacity&orderByFields=date%20DESC&resultRecordCount=4800&f=json`;

    const res = await fetchWithTimeout(url, {
      timeoutMs: 20_000,
      headers: { "User-Agent": POLITE_UA, Accept: "application/json" },
    });
    if (!res.ok) {
      return {
        events: [],
        dailyHistoryByCorridor: {},
        manifest: null,
        disabledByLicensePolicy: false,
        error: `IMF PortWatch HTTP ${res.status}`,
      };
    }

    const body = (await res.json()) as { features?: ImfPortWatchRawFeature[] };
    const features = Array.isArray(body.features) ? body.features : [];
    const events = parseImfPortWatchFeatures(features, { windowDays: 30, nowIso });
    const dailyHistoryByCorridor = parseImfPortWatchDailyHistory(features, {
      windowDays: 30,
      historyDays: 180,
    });

    if (options?.archiveToDuckLake === false) {
      return {
        events,
        dailyHistoryByCorridor,
        manifest: null,
        disabledByLicensePolicy: false,
      };
    }

    const obs = chunkRecordsAsObservations(events, {
      prefix: "portwatch",
      sourceKind: "corridor_portwatch_nc",
      sourceUrl: "https://portwatch.imf.org/",
      jurisdiction: "global",
      chunkSize: 50,
    });
    const { manifest } = await archiveFeedAndBuildManifest({
      dataset: "grc-corridors-portwatch-nc",
      observations: obs,
      domainRowCount: features.length,
      minRowCountThreshold: 200,
      maxAgeHours: 192,
      sourceUrl: "https://portwatch.imf.org/",
      licenseTier: "non_commercial",
      syncedAt: nowIso,
    });

    return {
      events,
      dailyHistoryByCorridor,
      manifest,
      disabledByLicensePolicy: false,
    };
  } catch (err) {
    return {
      events: [],
      dailyHistoryByCorridor: {},
      manifest: null,
      disabledByLicensePolicy: false,
      error: err instanceof Error ? err.message : "IMF PortWatch fetch failed",
    };
  }
}

// ============================================================================
// Structured Statutory Feeds (WAP Gate -> Section-Chunked RAG -> 3-Store Quorum)
// ============================================================================

export interface StructuredStatuteCandidate {
  id: string;
  jurisdictionId: string;
  jurisdictionName: string;
  title: string;
  agencyOrPublisher: string;
  effectiveDate: string | null;
  sourceUrl: string;
  text: string;
  licenseTier: "public_domain" | "open_attribution";
  attributionText: string;
}

export function parseFederalRegisterDocumentsJson(body: {
  results?: Array<{
    document_number?: string;
    title?: string;
    abstract?: string;
    html_url?: string;
    effective_on?: string | null;
    publication_date?: string;
    agencies?: Array<{ name?: string }>;
    cfr_references?: Array<{ title?: number; part?: number }>;
  }>;
}): StructuredStatuteCandidate[] {
  const results = Array.isArray(body.results) ? body.results : [];
  return results
    .filter((d) => d.title && d.html_url)
    .map((d) => {
      const docNum = d.document_number ?? sha256Hex(d.title ?? "").slice(0, 10);
      const agency = d.agencies?.map((a) => a.name).filter(Boolean).join("; ") || "Federal Register";
      const cfr = (d.cfr_references ?? [])
        .map((c) => `${c.title ?? ""} CFR ${c.part ?? ""}`.trim())
        .filter(Boolean)
        .join(", ");
      const text = [
        d.title ?? "",
        cfr ? `CFR References: ${cfr}.` : "",
        `Agency: ${agency}.`,
        d.abstract ?? "",
      ]
        .filter(Boolean)
        .join("\n\n");

      return {
        id: `fr-${docNum}`,
        jurisdictionId: "us",
        jurisdictionName: "United States",
        title: d.title ?? docNum,
        agencyOrPublisher: agency,
        effectiveDate: d.effective_on ?? d.publication_date ?? null,
        sourceUrl: d.html_url!,
        text,
        licenseTier: "public_domain" as const,
        attributionText: "U.S. Federal Register API v1 (Public Domain)",
      };
    });
}

export function parseEurLexCellarXhtml(
  xhtml: string,
  celex: string
): StructuredStatuteCandidate {
  const titleMatch = xhtml.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = stripHtmlToText(titleMatch?.[1] ?? `EU CELEX ${celex}`) || `EU CELEX ${celex}`;
  const cleanText = stripHtmlToText(xhtml).slice(0, 18_000);
  return {
    id: `eurlex-${celex.toLowerCase()}`,
    jurisdictionId: "eu",
    jurisdictionName: "European Union",
    title,
    agencyOrPublisher: "EUR-Lex / Publications Office of the EU",
    effectiveDate: null,
    sourceUrl: `https://publications.europa.eu/resource/celex/${encodeURIComponent(celex)}`,
    text: cleanText,
    licenseTier: "open_attribution",
    attributionText: "EUR-Lex CELLAR (CC-BY 4.0)",
  };
}

export function parseUkLegislationAtom(xmlText: string): StructuredStatuteCandidate[] {
  const entries = xmlText.match(/<entry\b[^>]*>[\s\S]*?<\/entry>/gi) ?? [];
  const out: StructuredStatuteCandidate[] = [];
  for (const entry of entries) {
    const tag = (name: string): string => {
      const m = entry.match(new RegExp(`<${name}\\b[^>]*>([\\s\\S]*?)<\\/${name}>`, "i"));
      return m?.[1] ? decodeXmlEntities(m[1]).trim() : "";
    };
    const linkMatch = entry.match(/<link\b[^>]*href=["']([^"']+)["']/i);
    const title = stripHtmlToText(tag("title"));
    const summary = stripHtmlToText(tag("summary") || tag("content"));
    const updated = tag("updated").slice(0, 10) || null;
    const url = linkMatch?.[1] || tag("id");
    if (!title || !url) continue;
    out.push({
      id: `uk-leg-${sha256Hex(url).slice(0, 12)}`,
      jurisdictionId: "uk",
      jurisdictionName: "United Kingdom",
      title,
      agencyOrPublisher: "legislation.gov.uk (The National Archives)",
      effectiveDate: updated,
      sourceUrl: url,
      text: `${title}\n\n${summary}`,
      licenseTier: "open_attribution",
      attributionText: "UK Legislation Atom Feed (OGL v3.0)",
    });
  }
  return out;
}

export function parseCpscRecallsJson(
  items: Array<{
    RecallID?: number;
    RecallDate?: string;
    Title?: string;
    Description?: string;
    URL?: string;
    Hazards?: Array<{ Name?: string }>;
    Products?: Array<{ Name?: string }>;
  }>
): StructuredStatuteCandidate[] {
  if (!Array.isArray(items)) return [];
  return items
    .filter((it) => it.Title && it.URL)
    .map((it) => {
      const hazards = (it.Hazards ?? []).map((h) => h.Name).filter(Boolean).join("; ");
      const products = (it.Products ?? []).map((p) => p.Name).filter(Boolean).join("; ");
      const text = [
        `CPSC Safety Recall: ${it.Title}`,
        products ? `Products: ${products}` : "",
        hazards ? `Hazards: ${hazards}` : "",
        it.Description ?? "",
      ]
        .filter(Boolean)
        .join("\n\n");
      return {
        id: `cpsc-${it.RecallID ?? sha256Hex(it.Title ?? "").slice(0, 10)}`,
        jurisdictionId: "us",
        jurisdictionName: "United States",
        title: it.Title!,
        agencyOrPublisher: "U.S. Consumer Product Safety Commission (CPSC)",
        effectiveDate: it.RecallDate?.slice(0, 10) ?? null,
        sourceUrl: it.URL!,
        text,
        licenseTier: "public_domain" as const,
        attributionText: "U.S. CPSC SaferProducts REST API (Public Domain)",
      };
    });
}

export function parseJapanEgovLawsJson(body: {
  laws?: Array<{
    law_info?: { law_id?: string; law_num?: string; promulgation_date?: string };
    revision_info?: { law_title?: string };
  }>;
}): StructuredStatuteCandidate[] {
  const laws = Array.isArray(body.laws) ? body.laws : [];
  return laws
    .filter((l) => l.law_info?.law_id && l.revision_info?.law_title)
    .map((l) => {
      const lawId = l.law_info!.law_id!;
      const title = l.revision_info!.law_title!;
      const lawNum = l.law_info?.law_num ?? lawId;
      return {
        id: `jp-egov-${lawId}`,
        jurisdictionId: "jp",
        jurisdictionName: "Japan",
        title: `${title} (${lawNum})`,
        agencyOrPublisher: "e-Gov Law API v2 (Digital Agency Japan)",
        effectiveDate: l.law_info?.promulgation_date ?? null,
        sourceUrl: `https://laws.e-gov.go.jp/law/${encodeURIComponent(lawId)}`,
        text: `${title} (${lawNum}) — Promulgated ${l.law_info?.promulgation_date ?? "unknown"}`,
        licenseTier: "open_attribution" as const,
        attributionText: "Japan e-Gov Law API v2 (Open Government Data)",
      };
    });
}

export interface StatuteSyncSummary {
  fetchedCandidates: number;
  acceptedByWap: number;
  quarantinedBotOrThin: number;
  quarantinedIrrelevant: number;
  quorumIngested: number;
  results: Array<{
    id: string;
    accepted: boolean;
    quarantineReason: string | null;
    chunksGenerated: number;
    quorumMet: boolean;
  }>;
}

/**
 * Evaluates structured statutes through WAP Gate -> Section-Chunked RAG -> 3-Store Quorum.
 * Defaults to `perspective: "ai_research"` so live feeds never promote unreviewed laws into active policy.
 */
export async function ingestStructuredStatuteCandidates(
  candidates: StructuredStatuteCandidate[],
  options?: {
    perspective?: "ai_research" | "legal_counsel";
    ingestFn?: typeof ingestRegulatoryRecord;
  }
): Promise<StatuteSyncSummary> {
  const perspective = options?.perspective ?? "ai_research";
  const ingest = options?.ingestFn ?? ingestRegulatoryRecord;
  const nowIso = new Date().toISOString();

  let acceptedByWap = 0;
  let quarantinedBotOrThin = 0;
  let quarantinedIrrelevant = 0;
  let quorumIngested = 0;
  const results: StatuteSyncSummary["results"] = [];

  for (const cand of candidates) {
    const gate = evaluateWapGate(cand.text, cand.title);
    if (!gate.accepted || !gate.scoreDomain || !gate.modality) {
      if (gate.quarantineReason === "bot_wall_or_thin_content") quarantinedBotOrThin += 1;
      else quarantinedIrrelevant += 1;
      results.push({
        id: cand.id,
        accepted: false,
        quarantineReason: gate.quarantineReason,
        chunksGenerated: 0,
        quorumMet: false,
      });
      continue;
    }

    acceptedByWap += 1;
    const kind = cand.id.startsWith("cpsc-") ? ("safety_alert" as const) : ("regulation" as const);
    const chunks = chunkLegalDocumentForRag({
      title: cand.title,
      text: gate.cleanPassage,
      jurisdictionName: cand.jurisdictionName,
      scoreDomain: gate.scoreDomain,
      modality: gate.modality,
      kind,
      effectiveDate: cand.effectiveDate,
      sourceUrl: cand.sourceUrl,
    });

    const ingestRes: IngestResult = await ingest(
      {
        id: cand.id,
        kind,
        title: cand.title.slice(0, 160),
        jurisdictionId: cand.jurisdictionId,
        jurisdictionName: cand.jurisdictionName,
        jurisdictionLevel: cand.jurisdictionId === "eu" ? "supranational" : "country",
        parentJurisdictionId: null,
        reviewedChecklist: false,
        appliesToProductTypes: ["custom"],
        effectiveDate: cand.effectiveDate,
        enactedDate: cand.effectiveDate ?? nowIso.slice(0, 10),
        statusText: cand.effectiveDate ? "Enacted — monitor effective date" : "Active notice",
        summary: chunks[0].slice(0, 500),
        nextAction: "Review statutory obligations against target BOM & SKUs.",
        sourceTitle: cand.title.slice(0, 160),
        sourceUrl: cand.sourceUrl,
        publisher: cand.agencyOrPublisher,
        quote: gate.cleanPassage.slice(0, 380),
        perspective,
        conceptTags: [gate.scoreDomain, gate.modality],
      },
      { fullText: chunks.join("\n\n---\n\n"), skipIfDuplicateHash: true }
    );

    const quorumMet = Boolean(ingestRes.quorumMet);
    if (quorumMet) quorumIngested += 1;

    results.push({
      id: cand.id,
      accepted: true,
      quarantineReason: ingestRes.quarantineReason ?? null,
      chunksGenerated: chunks.length,
      quorumMet,
    });
  }

  return {
    fetchedCandidates: candidates.length,
    acceptedByWap,
    quarantinedBotOrThin,
    quarantinedIrrelevant,
    quorumIngested,
    results,
  };
}

export async function syncStructuredStatutes(options?: {
  celexIds?: string[];
  perspective?: "ai_research" | "legal_counsel";
}): Promise<StatuteSyncSummary> {
  const candidates: StructuredStatuteCandidate[] = [];

  const frQuery =
    `${FEDERAL_REGISTER_API_URL}?per_page=15` +
    `&conditions[agencies][]=industry-and-security-bureau` +
    `&conditions[agencies][]=trade-representative-office-of-united-states` +
    `&conditions[agencies][]=consumer-product-safety-commission` +
    `&conditions[agencies][]=federal-communications-commission` +
    `&conditions[agencies][]=federal-aviation-administration` +
    `&conditions[agencies][]=customs-and-border-protection` +
    `&conditions[type][]=RULE`;

  const celexList = options?.celexIds ?? [
    "32023R1542", // EU Batteries Regulation
    "32023R1230", // EU Machinery Regulation
    "32024R1689", // EU AI Act
    "32023R0956", // EU CBAM
    "32021R0821", // EU Dual-Use Export Control
  ];

  const tasks = [
    fetchWithTimeout(frQuery, {
      timeoutMs: 12_000,
      headers: { Accept: "application/json", "User-Agent": POLITE_UA },
    })
      .then((r) => (r.ok ? r.json() : { results: [] }))
      .then((b) => parseFederalRegisterDocumentsJson(b as Record<string, unknown>)),
    ...celexList.map((celex) =>
      fetchWithTimeout(
        `https://publications.europa.eu/resource/celex/${encodeURIComponent(celex)}`,
        {
          timeoutMs: 15_000,
          headers: {
            Accept: "application/xhtml+xml",
            "Accept-Language": "en",
            "User-Agent": POLITE_UA,
          },
        }
      )
        .then((r) => (r.ok ? r.text() : ""))
        .then((xhtml) => (xhtml ? [parseEurLexCellarXhtml(xhtml, celex)] : []))
    ),
    fetchWithTimeout(UK_LEGISLATION_ATOM_URL, {
      timeoutMs: 12_000,
      headers: { Accept: "application/atom+xml, application/xml", "User-Agent": POLITE_UA },
    })
      .then((r) => (r.ok ? r.text() : ""))
      .then((xml) => (xml ? parseUkLegislationAtom(xml).slice(0, 6) : [])),
    fetchWithTimeout(CPSC_RECALLS_API_URL, {
      timeoutMs: 12_000,
      headers: { Accept: "application/json", "User-Agent": POLITE_UA },
    })
      .then((r) => (r.ok ? r.json() : []))
      .then((arr) =>
        Array.isArray(arr) ? parseCpscRecallsJson(arr).slice(0, 5) : []
      ),
    fetchWithTimeout(JAPAN_EGOV_V2_URL, {
      timeoutMs: 12_000,
      headers: { Accept: "application/json", "User-Agent": POLITE_UA },
    })
      .then((r) => (r.ok ? r.json() : { laws: [] }))
      .then((b) => parseJapanEgovLawsJson(b as Record<string, unknown>).slice(0, 5)),
  ];

  const settled = await Promise.allSettled(tasks);
  for (const res of settled) {
    if (res.status === "fulfilled") {
      candidates.push(...res.value);
    }
  }

  return ingestStructuredStatuteCandidates(candidates, {
    perspective: options?.perspective ?? "ai_research",
  });
}
