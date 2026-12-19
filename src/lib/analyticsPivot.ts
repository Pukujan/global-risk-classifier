import {
  JURISDICTION_ATLAS,
  resolveJurisdictionChain,
} from "../../server/catalog.js";
import type { CorridorDisruptionForecast } from "../../server/dataModel.js";
import type { SupplyChainAnalysis } from "../../server/supplyChainEngine.js";
import type { ProductSpec, RouteStop } from "../../server/types.js";
import type { ComplianceAnalyticsData } from "../components/AnalyticsDropdown.js";

export type AnalyticsScope = "active" | "global";

export interface FivePillarScorecardItem {
  key: "legal" | "tariff" | "esg" | "geopolitical" | "sanctions";
  label: string;
  shortLabel: string;
  score: number | null; // 0-100 readiness / resilience (higher = lower risk), or null if unscreened/unloaded
  riskLevel: "Low" | "Watch" | "Elevated" | "Unscreened";
  provenance: "verified" | "estimated" | "unscreened";
  provenanceLabel: string; // "Verified" | "Estimated" | "Not screened" | "Not loaded"
  directionLabel: string; // "Low risk" | "Watch" | "Needs review" | "Not screened" | "Not verified"
  headline: string;
  detail: string;
  anomalies?: string[];
}

const US_OR_NA_ID = new Set(["us", "nyc", "ny", "ca", "tx", "nj", "mx", "ca_prov", "toronto", "canada"]);

const BATTERY_CONSUMER_RE =
  /\b(battery|batteries|ebike|e-bike|e-bikes|micromobility|lithium|charger|heated|ororo|vest|jacket|garment|helmet|speaker|chair|reclin|coin battery|power bank|scooter)\b/i;

function dedupeByTitleAndJurisdiction<T extends { title: string; jurisdictionName: string }>(
  items: T[]
): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const item of items) {
    const key = `${item.jurisdictionName.trim().toLowerCase()}::${item.title.trim().toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }
  return out;
}

function collectActiveJurisdictionTokens(routeStops: RouteStop[]): {
  chainIds: Set<string>;
  countryNames: Set<string>;
  includesUs: boolean;
} {
  const chainIds = new Set<string>();
  const countryNames = new Set<string>();

  for (const stop of routeStops) {
    const id = stop.id.trim().toLowerCase();
    chainIds.add(id);
    for (const cid of resolveJurisdictionChain(id)) {
      chainIds.add(cid.toLowerCase());
    }
    const loc = JURISDICTION_ATLAS.find((j) => j.id.toLowerCase() === id);
    if (loc) {
      countryNames.add(loc.name.toLowerCase());
      for (const part of loc.name.split(",")) {
        const clean = part.trim().toLowerCase();
        if (clean.length >= 2) countryNames.add(clean);
      }
    }
    const chainNames = resolveJurisdictionChain(id)
      .map((cid) => JURISDICTION_ATLAS.find((j) => j.id.toLowerCase() === cid.toLowerCase())?.name)
      .filter((n): n is string => Boolean(n));
    for (const cn of chainNames) {
      countryNames.add(cn.toLowerCase());
    }
  }

  const includesUs = Array.from(chainIds).some((id) => US_OR_NA_ID.has(id));
  return { chainIds, countryNames, includesUs };
}

function matchesRouteJurisdiction(
  jurisdictionId: string | undefined,
  jurisdictionName: string,
  active: ReturnType<typeof collectActiveJurisdictionTokens>
): boolean {
  if (active.chainIds.size === 0) return true;
  if (jurisdictionId && active.chainIds.has(jurisdictionId.trim().toLowerCase())) {
    return true;
  }
  const jLower = jurisdictionName.trim().toLowerCase();
  for (const cname of active.countryNames) {
    if (cname && (jLower.includes(cname) || cname.includes(jLower))) {
      return true;
    }
  }
  if (jLower === "united states (federal)" || jLower.includes("united states")) {
    return active.includesUs;
  }
  return false;
}

function isProductBatteryFocused(products: ProductSpec[]): boolean {
  return products.some(
    (p) =>
      p.type === "ebike" ||
      p.type === "replacement_battery" ||
      p.type === "charger" ||
      BATTERY_CONSUMER_RE.test(p.name)
  );
}

export function dedupeComplianceAnalytics(
  analytics: ComplianceAnalyticsData
): ComplianceAnalyticsData {
  const activeRulesList = dedupeByTitleAndJurisdiction(analytics.activeRulesList ?? []);
  const incidents = dedupeByTitleAndJurisdiction(analytics.incidents ?? []);
  const futureOutlook = dedupeByTitleAndJurisdiction(analytics.futureOutlook ?? []);
  return {
    ...analytics,
    totals: {
      ...analytics.totals,
      activeRules: Math.min(analytics.totals?.activeRules ?? activeRulesList.length, activeRulesList.length || (analytics.totals?.activeRules ?? 0)),
      incidents: incidents.length,
      upcoming: futureOutlook.length,
    },
    activeRulesList,
    incidents,
    futureOutlook,
  };
}

export function filterAnalyticsForResearch(
  rawAnalytics: ComplianceAnalyticsData | null,
  params: {
    products: ProductSpec[];
    routeStops: RouteStop[];
    scope: AnalyticsScope;
  }
): ComplianceAnalyticsData | null {
  if (!rawAnalytics) return null;
  const deduped = dedupeComplianceAnalytics(rawAnalytics);
  const hasResearch = params.products.length > 0 || params.routeStops.length > 0;
  if (params.scope === "global" || !hasResearch) {
    return deduped;
  }

  const activeJurisdictions = collectActiveJurisdictionTokens(params.routeStops);
  const batteryRelevant = isProductBatteryFocused(params.products);
  const activeProdNames = params.products.map((p) => p.name.toLowerCase());
  const includeSemiconductorRules = activeProdNames.some((n) =>
    /\b(chip|semiconductor|asic|gpu|silicon|processor|ai|compute|robot|controller|drone|pcb)\b/i.test(n)
  );

  const filteredRules = deduped.activeRulesList.filter((r) => {
    const jMatch = matchesRouteJurisdiction(r.jurisdictionId, r.jurisdictionName, activeJurisdictions);
    if (!jMatch) return false;
    if (params.products.length === 0 || !r.productTypes || r.productTypes.length === 0) return true;
    const pTypes = new Set(r.productTypes);
    if (pTypes.has("custom")) return true;
    if (batteryRelevant && (pTypes.has("ebike") || pTypes.has("replacement_battery") || pTypes.has("charger"))) {
      return true;
    }
    if (includeSemiconductorRules && pTypes.has("semiconductor")) return true;
    return params.products.some((p) => pTypes.has(p.type));
  });

  const filteredIncidents = deduped.incidents.filter((inc) => {
    const jMatch = matchesRouteJurisdiction(undefined, inc.jurisdictionName, activeJurisdictions);
    if (!jMatch) return false;
    // Never leak unrelated consumer battery/apparel/speaker CPSC recalls into non-battery hardware research
    if (params.products.length > 0 && !batteryRelevant && BATTERY_CONSUMER_RE.test(`${inc.title} ${inc.summary}`)) {
      return false;
    }
    return true;
  });

  const filteredFuture = deduped.futureOutlook.filter((fut) => {
    const jLower = fut.jurisdictionName.toLowerCase();
    if (
      params.products.length > 0 &&
      !batteryRelevant &&
      BATTERY_CONSUMER_RE.test(`${fut.title} ${fut.impact ?? ""}`)
    ) {
      return false;
    }
    if (jLower.includes("global") && includeSemiconductorRules) return true;
    if (!batteryRelevant && /battery passport/i.test(fut.title)) {
      return matchesRouteJurisdiction("eu", fut.jurisdictionName, activeJurisdictions);
    }
    return matchesRouteJurisdiction(undefined, fut.jurisdictionName, activeJurisdictions);
  });

  const regionOrder = ["Americas", "Europe", "Middle East", "Asia"] as const;
  const regionMap = new Map<string, { region: string; rules: number; upcoming: number; incidents: number }>();
  for (const reg of regionOrder) {
    regionMap.set(reg, { region: reg, rules: 0, upcoming: 0, incidents: 0 });
  }
  for (const r of filteredRules) {
    const bucket = regionMap.get(r.region ?? "Americas") ?? regionMap.get("Americas")!;
    bucket.rules += 1;
  }
  for (const inc of filteredIncidents) {
    const loc = JURISDICTION_ATLAS.find((j) =>
      inc.jurisdictionName.toLowerCase().includes(j.name.toLowerCase())
    );
    const reg =
      loc?.region === "europe"
        ? "Europe"
        : loc?.region === "middle_east"
        ? "Middle East"
        : loc?.region === "asia"
        ? "Asia"
        : "Americas";
    regionMap.get(reg)!.incidents += 1;
  }
  for (const fut of filteredFuture) {
    const loc = JURISDICTION_ATLAS.find((j) =>
      fut.jurisdictionName.toLowerCase().includes(j.name.toLowerCase())
    );
    const reg =
      loc?.region === "europe"
        ? "Europe"
        : loc?.region === "middle_east"
        ? "Middle East"
        : loc?.region === "asia"
        ? "Asia"
        : "Americas";
    regionMap.get(reg)!.upcoming += 1;
  }

  const domainCounts = { safety: 0, trade: 0, export: 0, env: 0 };
  for (const r of filteredRules) {
    const doms = r.domains && r.domains.length > 0 ? r.domains : ["safety" as const];
    for (const d of doms) {
      domainCounts[d] += 1;
    }
  }

  const filteredRuleTitles = new Set(filteredRules.map((r) => r.title.toLowerCase()));
  const filteredIncidentTitles = new Set(filteredIncidents.map((i) => i.title.toLowerCase()));
  const filteredUpcomingTitles = new Set(filteredFuture.map((u) => u.title.toLowerCase()));

  let runningTotal = 0;
  let runningBattery = 0;
  let runningChips = 0;
  const filteredHistory = (deduped.historyTimeline ?? []).map((pt) => {
    const events = pt.events.filter((ev) => {
      const k = ev.title.toLowerCase();
      if (ev.kind === "rule") return filteredRuleTitles.has(k);
      if (ev.kind === "incident") return filteredIncidentTitles.has(k);
      return filteredUpcomingTitles.has(k);
    });
    const newRules = events.filter((e) => e.kind === "rule").length;
    const incidents = events.filter((e) => e.kind === "incident").length;
    const upcoming = events.filter((e) => e.kind === "upcoming").length;
    runningTotal += newRules;
    runningBattery += Math.min(newRules, pt.batteryRules > 0 ? 1 : 0);
    runningChips += Math.min(newRules, pt.chipRules > 0 ? 1 : 0);
    return {
      ...pt,
      newRules,
      cumulativeRules: pt.isForecast ? runningTotal + upcoming : runningTotal,
      batteryRules: runningBattery,
      chipRules: runningChips,
      incidents,
      upcoming,
      events,
    };
  });

  return {
    ...deduped,
    totals: {
      activeRules: filteredRules.length,
      incidents: filteredIncidents.length,
      upcoming: filteredFuture.length,
      reviewedMarkets:
        activeJurisdictions.chainIds.size > 0
          ? Math.max(1, params.routeStops.length)
          : deduped.totals.reviewedMarkets,
    },
    byRegion: Array.from(regionMap.values()),
    byCategory: [
      { key: "safety", category: "Safety & Certs", count: domainCounts.safety },
      { key: "trade", category: "Trade & Origin", count: domainCounts.trade },
      { key: "export", category: "Tech & Export", count: domainCounts.export },
      { key: "env", category: "Energy & Env", count: domainCounts.env },
    ],
    historyTimeline: filteredHistory,
    incidents: filteredIncidents,
    futureOutlook: filteredFuture,
    activeRulesList: filteredRules,
  };
}

const EAST_ASIA_IDS = new Set(["cn", "jp", "tokyo", "osaka", "kr", "tw", "hk"]);
const SOUTH_SE_ASIA_IDS = new Set(["in", "sg", "vn", "my", "th", "id", "ph"]);
const EUROPE_IDS = new Set(["de", "nl", "uk", "gb", "fr", "eu", "es", "it", "pl", "london"]);
const MIDDLE_EAST_IDS = new Set(["ae", "sa", "om", "qa", "eg", "il", "tr"]);
const US_EAST_IDS = new Set(["us", "nyc", "ny", "nj", "tx"]);
const US_WEST_IDS = new Set(["ca"]);
const NA_OVERLAND_IDS = new Set(["mx", "ca_prov", "toronto", "canada"]);
const ALL_NA_IDS = new Set([...US_EAST_IDS, ...US_WEST_IDS, ...NA_OVERLAND_IDS]);
const JAPAN_IDS = new Set(["jp", "tokyo", "osaka"]);
const OFFICIAL_TARIFF_DEST_IDS = new Set(["us", "nyc", "ny", "ca", "tx", "nj", "uk", "gb"]);

const CORRIDOR_LABELS: Record<string, string> = {
  taiwan_strait: "Taiwan Strait",
  strait_of_malacca: "Strait of Malacca",
  red_sea_suez: "Red Sea / Suez",
  bab_el_mandeb: "Bab el-Mandeb",
  strait_of_hormuz: "Strait of Hormuz",
  panama_canal: "Panama Canal",
  bosporus: "Bosporus",
  cape_of_good_hope: "Cape of Good Hope",
  us_mx_land_border: "US–Mexico Land Border",
  transpacific_container: "Trans-Pacific",
};

export function formatCorridorName(corridorId: string): string {
  const key = corridorId.trim().toLowerCase();
  if (CORRIDOR_LABELS[key]) return CORRIDOR_LABELS[key];
  return key
    .split(/[_\s]+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

export function filterCorridorsForRoute(
  corridors: CorridorDisruptionForecast[],
  routeStops: RouteStop[]
): CorridorDisruptionForecast[] {
  if (!routeStops || routeStops.length === 0) return corridors;

  const stopIds = routeStops.map((s) => s.id.trim().toLowerCase()).filter(Boolean);
  if (stopIds.length === 0) return corridors;

  const hasEastAsia = stopIds.some((id) => EAST_ASIA_IDS.has(id));
  const hasSouthSeAsia = stopIds.some((id) => SOUTH_SE_ASIA_IDS.has(id));
  const hasEurope = stopIds.some((id) => EUROPE_IDS.has(id));
  const hasMiddleEast = stopIds.some((id) => MIDDLE_EAST_IDS.has(id));
  const hasUsEast = stopIds.some((id) => US_EAST_IDS.has(id));
  const hasUsWest = stopIds.some((id) => US_WEST_IDS.has(id));
  const hasAnyAsia = hasEastAsia || hasSouthSeAsia;

  const allEastAsia = stopIds.every((id) => EAST_ASIA_IDS.has(id));
  const allNa = stopIds.every((id) => ALL_NA_IDS.has(id));
  const uniqueStopIds = new Set(stopIds);

  // Overland North America or single intra-country pair
  if (allNa) return [];

  // Intra-East Asia ONLY: never include Hormuz, Bab el-Mandeb, or Red Sea / Suez
  if (allEastAsia) {
    if (uniqueStopIds.size === 1) return [];
    return corridors.filter((c) => c.corridorId.toLowerCase() === "taiwan_strait");
  }

  const allowed = new Set<string>();

  if (hasMiddleEast) {
    allowed.add("strait_of_hormuz");
    allowed.add("bab_el_mandeb");
    allowed.add("red_sea_suez");
    if (hasAnyAsia) allowed.add("strait_of_malacca");
  }

  if (hasEurope && hasAnyAsia) {
    allowed.add("red_sea_suez");
    allowed.add("bab_el_mandeb");
    allowed.add("strait_of_malacca");
    if (hasEastAsia) allowed.add("taiwan_strait");
  }

  if (hasAnyAsia && hasUsEast) {
    allowed.add("panama_canal");
    if (hasEastAsia) allowed.add("taiwan_strait");
    if (hasSouthSeAsia) allowed.add("strait_of_malacca");
  }

  if (hasAnyAsia && hasUsWest) {
    if (hasEastAsia) allowed.add("taiwan_strait");
    if (hasSouthSeAsia) allowed.add("strait_of_malacca");
  }

  if (hasSouthSeAsia && hasEastAsia) {
    allowed.add("strait_of_malacca");
    allowed.add("taiwan_strait");
  }

  // Fallback for single-stop or unmatched combinations without dumping Middle East risk on East Asia
  if (allowed.size === 0) {
    if (stopIds.every((id) => EUROPE_IDS.has(id))) return [];
    if (stopIds.every((id) => SOUTH_SE_ASIA_IDS.has(id))) {
      return uniqueStopIds.size === 1
        ? []
        : corridors.filter((c) => c.corridorId.toLowerCase() === "strait_of_malacca");
    }
    if (hasMiddleEast) {
      allowed.add("strait_of_hormuz");
      allowed.add("bab_el_mandeb");
      allowed.add("red_sea_suez");
    } else if (hasSouthSeAsia) {
      allowed.add("strait_of_malacca");
    } else if (hasEastAsia) {
      allowed.add("taiwan_strait");
    } else if (hasEurope && uniqueStopIds.size > 1) {
      allowed.add("red_sea_suez");
    } else {
      return [];
    }
  }

  return corridors.filter((c) => allowed.has(c.corridorId.toLowerCase()));
}

function toRiskLevel(score: number): "Low" | "Watch" | "Elevated" {
  if (score >= 76) return "Low";
  if (score >= 56) return "Watch";
  return "Elevated";
}

function toDirectionLabel(level: "Low" | "Watch" | "Elevated" | "Unscreened"): string {
  if (level === "Low") return "Low risk";
  if (level === "Watch") return "Watch";
  if (level === "Elevated") return "Needs review";
  return "Not screened";
}

function clamp100(n: number): number {
  if (!Number.isFinite(n)) return 70;
  return Math.round(Math.max(10, Math.min(100, n)));
}

function pickZeroSafeTariff(values: Array<number | null | undefined>, fallback: number): number {
  const valid = values.filter(
    (v): v is number => typeof v === "number" && Number.isFinite(v) && v >= 0
  );
  if (valid.length === 0) return fallback;
  return Math.min(...valid);
}

function scrubUsOnlyReferences(
  text: string,
  includesUs: boolean,
  hasJapan: boolean,
  hasEurope: boolean
): string {
  if (!text || includesUs) return text;
  if (!/\b(UFLPA|US CBP|U\.S\. CBP)\b/i.test(text)) return text;
  const esgFallback = hasJapan
    ? "OECD due diligence & Japan METI human-rights supply-chain guidelines"
    : hasEurope
    ? "EU CSDDD / CSRD supply-chain due diligence"
    : "OECD supply-chain due diligence and destination traceability checks";
  const customsFallback = hasJapan
    ? "Japan Customs"
    : hasEurope
    ? "EU/UK customs"
    : "destination customs";
  return text
    .replace(/\bUFLPA\b/gi, esgFallback)
    .replace(/\bU\.?S\.?\s+CBP\b/gi, customsFallback);
}

function scrubUnrelatedChokepoints(
  text: string,
  includesMiddleEast: boolean,
  includesEurope: boolean
): string {
  if (!text || includesMiddleEast || includesEurope) return text;
  const sentences = text
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const kept = sentences.filter((s) => {
    const mentionsMeChokepoint = /\b(hormuz|bab[\s-]?el[\s-]?mandeb|red sea|suez)\b/i.test(s);
    if (!mentionsMeChokepoint) return true;
    const isNegation = /\b(no|zero|without|bypasses?|avoids?|excludes?|outside|not via)\b/i.test(s);
    return isNegation;
  });
  return kept.join(" ").trim();
}

export function buildFivePillarScorecard(params: {
  supplyChain: SupplyChainAnalysis | null;
  filteredAnalytics: ComplianceAnalyticsData | null;
  corridorForecasts?: CorridorDisruptionForecast[];
  routeStops: RouteStop[];
  hasUploadedDocs?: boolean;
  screenedSupplierCount?: number;
}): FivePillarScorecardItem[] {
  const hubs = params.supplyChain?.hubComparisons ?? [];
  const topHub = hubs[0];
  const ruleCount = params.filteredAnalytics?.totals.activeRules ?? 0;
  const incidentCount = params.filteredAnalytics?.totals.incidents ?? 0;

  const activeTokens = collectActiveJurisdictionTokens(params.routeStops);
  const stopIdsLower = params.routeStops.map((s) => s.id.trim().toLowerCase());
  const includesUs = activeTokens.includesUs;
  const hasJapan = stopIdsLower.some((id) => JAPAN_IDS.has(id)) || Array.from(activeTokens.chainIds).some((id) => JAPAN_IDS.has(id));
  const hasEurope = stopIdsLower.some((id) => EUROPE_IDS.has(id)) || Array.from(activeTokens.chainIds).some((id) => EUROPE_IDS.has(id));
  const hasMiddleEast = stopIdsLower.some((id) => MIDDLE_EAST_IDS.has(id)) || Array.from(activeTokens.chainIds).some((id) => MIDDLE_EAST_IDS.has(id));
  const hasAnyRoute = params.routeStops.length > 0;

  // 01 Legal & Certifications
  const avgRegulatory =
    hubs.length > 0
      ? hubs.reduce((acc, h) => acc + h.regulatoryEase, 0) / hubs.length
      : null;

  let legalItem: FivePillarScorecardItem;
  if (ruleCount > 0 || incidentCount > 0) {
    const score = avgRegulatory !== null ? clamp100(avgRegulatory) : clamp100(Math.max(48, 86 - ruleCount * 2 - incidentCount * 5));
    const level = toRiskLevel(score);
    legalItem = {
      key: "legal",
      label: "Legal & Certifications",
      shortLabel: "Legal",
      score,
      riskLevel: level,
      provenance: "verified",
      provenanceLabel: "Verified",
      directionLabel: toDirectionLabel(level),
      headline: `${ruleCount} verified rule${ruleCount === 1 ? "" : "s"} · ${incidentCount} recall${incidentCount === 1 ? "" : "s"}`,
      detail: scrubUsOnlyReferences(
        topHub?.legalNotes ||
          "Destination safety marks, product approvals, and customs import licensing readiness.",
        includesUs,
        hasJapan,
        hasEurope
      ),
    };
  } else if (topHub?.legalNotes?.trim()) {
    const checkCount = Math.max(
      1,
      topHub.legalNotes
        .split(/[;•\n]+/)
        .map((x) => x.trim())
        .filter(Boolean).length
    );
    const score = hubs.length > 0 && avgRegulatory !== null ? clamp100(avgRegulatory) : null;
    const level = score == null ? "Unscreened" : toRiskLevel(score);
    legalItem = {
      key: "legal",
      label: "Legal & Certifications",
      shortLabel: "Legal",
      score,
      riskLevel: level,
      provenance: "estimated",
      provenanceLabel: "Estimated",
      directionLabel: score == null ? "Not verified" : toDirectionLabel(level),
      headline: `${checkCount} search-matched check${checkCount === 1 ? "" : "s"} · no official rules loaded yet`,
      detail: scrubUsOnlyReferences(topHub.legalNotes, includesUs, hasJapan, hasEurope),
    };
  } else {
    legalItem = {
      key: "legal",
      label: "Legal & Certifications",
      shortLabel: "Legal",
      score: null,
      riskLevel: "Unscreened",
      provenance: "unscreened",
      provenanceLabel: "Not loaded",
      directionLabel: "Not verified",
      headline: "No verified rules loaded for this search yet",
      detail: "Official catalog rules for this product and destination have not been loaded yet.",
    };
  }

  // 04 Tariffs & Origin
  const destIsOfficial = Array.from(activeTokens.chainIds).some((id) =>
    OFFICIAL_TARIFF_DEST_IDS.has(id)
  ) || stopIdsLower.some((id) => OFFICIAL_TARIFF_DEST_IDS.has(id));
  const hasOfficialTariff = Boolean(
    params.supplyChain?.components?.some(
      (c) =>
        c.primaryTariffSource === "verified_official" ||
        c.alternateTariffSource === "verified_official"
    )
  );
  const tariffVerified = destIsOfficial && hasOfficialTariff;

  let bestTariff =
    hubs.length > 0
      ? pickZeroSafeTariff(hubs.map((h) => h.estimatedTariffPct), 10)
      : params.supplyChain?.components?.length
      ? pickZeroSafeTariff(
          params.supplyChain.components.flatMap((c) => [c.primaryTariffPct, c.alternateTariffPct]),
          10
        )
      : 10;

  const tariffAnomalies: string[] = [];
  if (
    !tariffVerified &&
    bestTariff >= 5 &&
    topHub?.legalNotes &&
    /\b0%\s*duty\b|\bduty[- ]?free\b/i.test(topHub.legalNotes)
  ) {
    bestTariff = 0;
    tariffAnomalies.push("reconciled_duty_zero_from_legal_note");
  }

  const tariffScore = clamp100(100 - bestTariff * 2.2);
  const tariffLevel = toRiskLevel(tariffScore);
  const tariffItem: FivePillarScorecardItem = {
    key: "tariff",
    label: "Tariffs & Origin",
    shortLabel: "Tariffs",
    score: tariffScore,
    riskLevel: tariffLevel,
    provenance: tariffVerified ? "verified" : "estimated",
    provenanceLabel: tariffVerified ? "Verified" : "Estimated",
    directionLabel: toDirectionLabel(tariffLevel),
    headline:
      Math.round(bestTariff) === 0
        ? "Best landed hub duty ~0% (duty-free / FTA)"
        : `Best landed hub duty ~${Math.round(bestTariff)}%`,
    detail: topHub
      ? `${topHub.name} leads cost & duty performance (~${topHub.transitDaysToDestination ?? topHub.transitDaysToUs}d transit to ${topHub.destinationName ?? "market"}).`
      : "MFN base duty, overlay surcharges, and preferential FTA rules of origin exposure.",
    ...(tariffAnomalies.length > 0 ? { anomalies: tariffAnomalies } : {}),
  };

  // 02 Ethics / ESG & Forced Labor
  const esgAvg =
    hubs.length > 0
      ? hubs.reduce((acc, h) => acc + (h.esgRiskScore ?? 72), 0) / hubs.length
      : params.routeStops.some((s) => s.id.toLowerCase() === "cn")
      ? 58
      : 78;
  const esgScore = clamp100(esgAvg);
  const esgLevel = toRiskLevel(esgScore);
  const defaultEsgDetail = includesUs
    ? "Forced-labor traceability (UFLPA), chemical disclosures, and supplier labor audits."
    : hasJapan
    ? "OECD due diligence & Japan METI human-rights supply-chain guidelines."
    : hasEurope
    ? "EU CSDDD / CSRD supply-chain due diligence."
    : "OECD supply-chain due diligence and destination traceability checks.";
  const esgDetail = scrubUsOnlyReferences(
    topHub?.esgNotes || defaultEsgDetail,
    includesUs,
    hasJapan,
    hasEurope
  );
  const esgItem: FivePillarScorecardItem = {
    key: "esg",
    label: "ESG & Forced Labor",
    shortLabel: "ESG",
    score: esgScore,
    riskLevel: esgLevel,
    provenance: params.hasUploadedDocs ? "verified" : "estimated",
    provenanceLabel: params.hasUploadedDocs ? "Verified" : "Estimated",
    directionLabel: toDirectionLabel(esgLevel),
    headline: esgScore >= 75 ? "Lower tier-2 origin exposure" : "Sub-tier material audits needed",
    detail: esgDetail,
  };

  // 03 Sanctions & Export Controls
  const screenedCount = params.screenedSupplierCount ?? 0;
  const hasHighSanctions = hubs.some((h) => h.sanctionsExposure === "high");
  const hasMediumSanctions =
    hubs.some((h) => h.sanctionsExposure === "medium") ||
    params.routeStops.some((s) => s.id.toLowerCase() === "cn");

  const sanctionsDetail = hasJapan && !includesUs
    ? "Upload suppliers or BOM sheets to screen against Japan METI / FEFTA export-control lists, EU FSF, and global ownership records."
    : hasEurope && !includesUs
    ? "Upload suppliers or BOM sheets to screen against EU FSF, UK FCDO, and dual-use export-control lists."
    : includesUs
    ? "Upload suppliers or BOM sheets to screen against US Consolidated Screening List (CSL), DHS UFLPA, EU FSF, and GLEIF ownership checks."
    : "Upload suppliers or BOM sheets to screen against global CSL, EU FSF, and UK FCDO screening lists.";

  let sanctionsItem: FivePillarScorecardItem;
  if (!params.hasUploadedDocs && screenedCount === 0 && !hasHighSanctions) {
    sanctionsItem = {
      key: "sanctions",
      label: "Sanctions & Export Controls",
      shortLabel: "Sanctions",
      score: null,
      riskLevel: "Unscreened",
      provenance: "unscreened",
      provenanceLabel: "Not screened",
      directionLabel: "Not screened",
      headline: "No suppliers uploaded or screened yet",
      detail: sanctionsDetail,
    };
  } else {
    const sanctionsScore = hasHighSanctions ? 42 : hasMediumSanctions ? 66 : 88;
    const sanctionsLevel = toRiskLevel(sanctionsScore);
    sanctionsItem = {
      key: "sanctions",
      label: "Sanctions & Export Controls",
      shortLabel: "Sanctions",
      score: sanctionsScore,
      riskLevel: sanctionsLevel,
      provenance: "verified",
      provenanceLabel: "Verified",
      directionLabel: toDirectionLabel(sanctionsLevel),
      headline: hasHighSanctions
        ? "Restricted party hit"
        : hasMediumSanctions
        ? "Screen dual-use & sub-tiers"
        : "No direct restricted entity hit",
      detail: includesUs
        ? "US Consolidated Screening List, UK FCDO, EU FSF, DHS UFLPA, and GLEIF parent ownership checks."
        : hasJapan
        ? "Japan METI / FEFTA end-user lists, EU FSF, UK FCDO, and GLEIF parent ownership checks."
        : "EU FSF, UK FCDO, destination export-control lists, and GLEIF parent ownership checks.",
    };
  }

  // 05 Logistics / Geopolitical & Chokepoints
  const routeCorridors = filterCorridorsForRoute(params.corridorForecasts ?? [], params.routeStops);
  const geoHubAvg =
    hubs.length > 0
      ? hubs.reduce((acc, h) => acc + (h.geopoliticalRiskScore ?? 74), 0) / hubs.length
      : null;
  const scrubbedGeoNote = scrubUnrelatedChokepoints(
    topHub?.geopoliticalNotes ?? "",
    hasMiddleEast,
    hasEurope
  );

  let geoItem: FivePillarScorecardItem;
  if (routeCorridors.length === 0) {
    if (hasAnyRoute) {
      const maxCorridorProb = 0.08;
      const geoScore = geoHubAvg !== null ? clamp100(geoHubAvg) : clamp100(100 - maxCorridorProb * 100);
      const geoLevel = toRiskLevel(geoScore);
      geoItem = {
        key: "geopolitical",
        label: "Geopolitical & Chokepoints",
        shortLabel: "Geopolitics",
        score: geoScore,
        riskLevel: geoLevel,
        provenance: "verified",
        provenanceLabel: "Verified",
        directionLabel: toDirectionLabel(geoLevel),
        headline: "Direct / overland corridor (low chokepoint risk)",
        detail: scrubbedGeoNote || "No major maritime chokepoints on this direct corridor.",
      };
    } else {
      const maxCorridorProb = 0.25;
      const geoScore = clamp100(100 - maxCorridorProb * 100);
      const geoLevel = toRiskLevel(geoScore);
      geoItem = {
        key: "geopolitical",
        label: "Geopolitical & Chokepoints",
        shortLabel: "Geopolitics",
        score: geoScore,
        riskLevel: geoLevel,
        provenance: "estimated",
        provenanceLabel: "Estimated",
        directionLabel: toDirectionLabel(geoLevel),
        headline: "Global baseline corridor risk ~25%",
        detail:
          "Maritime corridor disruption probability, IMF PortWatch vessel trends, and GDELT news signals.",
      };
    }
  } else {
    const peak = routeCorridors.reduce((best, curr) =>
      curr.disruptionProb30d > best.disruptionProb30d ? curr : best
    );
    const peakProb = peak.disruptionProb30d;
    const corridorScore = 100 - peakProb * 100;
    const geoScore =
      geoHubAvg !== null ? clamp100((geoHubAvg + corridorScore) / 2) : clamp100(corridorScore);
    const geoLevel = toRiskLevel(geoScore);
    geoItem = {
      key: "geopolitical",
      label: "Geopolitical & Chokepoints",
      shortLabel: "Geopolitics",
      score: geoScore,
      riskLevel: geoLevel,
      provenance: "verified",
      provenanceLabel: "Verified",
      directionLabel: toDirectionLabel(geoLevel),
      headline: `Route chokepoint risk ${Math.round(peakProb * 100)}% (${formatCorridorName(peak.corridorId)})`,
      detail:
        scrubbedGeoNote ||
        `Tracked 30-day advisory risk along ${formatCorridorName(peak.corridorId)} based on IMF PortWatch and GDELT signals.`,
    };
  }

  return [legalItem, tariffItem, esgItem, geoItem, sanctionsItem];
}

export function filterLocationMetricsForResearch<
  T extends {
    totalRules: number;
    incidentsCount: number;
    upcomingCount: number;
    rules?: Array<{
      id: string;
      code: string;
      title: string;
      summary: string;
      effectiveDate: string;
      productTypes: string[];
      domains?: Array<"safety" | "trade" | "export" | "env">;
      sourceTitle: string;
      sourceUrl: string;
    }>;
    incidents: Array<{
      title: string;
      date: string;
      summary?: string;
      sourceTitle?: string;
      sourceUrl: string;
    }>;
    upcoming: Array<{
      title: string;
      timeline: string;
      summary?: string;
      sourceTitle?: string;
      sourceUrl: string;
    }>;
  }
>(
  metrics: T | null,
  activeProducts: ProductSpec[]
): {
  rules: NonNullable<T["rules"]>;
  incidents: T["incidents"];
  upcoming: T["upcoming"];
  rawTotals: { rules: number; incidents: number; upcoming: number };
  isFiltered: boolean;
} {
  if (!metrics) {
    return {
      rules: [],
      incidents: [],
      upcoming: [],
      rawTotals: { rules: 0, incidents: 0, upcoming: 0 },
      isFiltered: false,
    };
  }

  const rawRules = metrics.rules ?? [];
  const rawIncidents = metrics.incidents ?? [];
  const rawUpcoming = metrics.upcoming ?? [];
  const rawTotals = {
    rules: rawRules.length,
    incidents: rawIncidents.length,
    upcoming: rawUpcoming.length,
  };

  if (activeProducts.length === 0 || isProductBatteryFocused(activeProducts)) {
    return {
      rules: rawRules,
      incidents: rawIncidents,
      upcoming: rawUpcoming,
      rawTotals,
      isFiltered: false,
    };
  }

  const rules = rawRules.filter((r) => {
    const types = (r.productTypes ?? []).map((t) => t.toLowerCase());
    const onlyMobilityType =
      types.length > 0 &&
      types.every((t) => t === "ebike" || t === "replacement_battery" || t === "charger");
    if (onlyMobilityType) return false;
    return !BATTERY_CONSUMER_RE.test(`${r.title} ${r.summary}`);
  });

  const incidents = rawIncidents.filter(
    (inc) => !BATTERY_CONSUMER_RE.test(`${inc.title} ${inc.summary ?? ""}`)
  );

  const upcoming = rawUpcoming.filter(
    (u) => !BATTERY_CONSUMER_RE.test(`${u.title} ${u.summary ?? ""}`)
  );

  return {
    rules,
    incidents,
    upcoming,
    rawTotals,
    isFiltered: true,
  };
}
