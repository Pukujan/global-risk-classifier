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
  score: number; // 0-100 readiness / resilience (higher = lower risk)
  riskLevel: "Low" | "Watch" | "Elevated";
  headline: string;
  detail: string;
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

function toRiskLevel(score: number): "Low" | "Watch" | "Elevated" {
  if (score >= 76) return "Low";
  if (score >= 56) return "Watch";
  return "Elevated";
}

function clamp100(n: number): number {
  if (!Number.isFinite(n)) return 70;
  return Math.round(Math.max(10, Math.min(100, n)));
}

export function buildFivePillarScorecard(params: {
  supplyChain: SupplyChainAnalysis | null;
  filteredAnalytics: ComplianceAnalyticsData | null;
  corridorForecasts?: CorridorDisruptionForecast[];
  routeStops: RouteStop[];
}): FivePillarScorecardItem[] {
  const hubs = params.supplyChain?.hubComparisons ?? [];
  const topHub = hubs[0];
  const ruleCount = params.filteredAnalytics?.totals.activeRules ?? 0;
  const incidentCount = params.filteredAnalytics?.totals.incidents ?? 0;

  const avgRegulatory =
    hubs.length > 0
      ? hubs.reduce((acc, h) => acc + h.regulatoryEase, 0) / hubs.length
      : Math.max(48, 86 - ruleCount * 2 - incidentCount * 5);

  const bestTariff =
    hubs.length > 0
      ? Math.min(...hubs.map((h) => h.estimatedTariffPct))
      : params.supplyChain?.components?.length
      ? Math.min(
          ...params.supplyChain.components.map((c) =>
            Math.min(c.primaryTariffPct, c.alternateTariffPct)
          )
        )
      : 10;
  const tariffScore = clamp100(100 - bestTariff * 2.2);

  const esgAvg =
    hubs.length > 0
      ? hubs.reduce((acc, h) => acc + (h.esgRiskScore ?? 72), 0) / hubs.length
      : params.routeStops.some((s) => s.id.toLowerCase() === "cn")
      ? 58
      : 78;

  const maxCorridorProb =
    params.corridorForecasts && params.corridorForecasts.length > 0
      ? Math.max(...params.corridorForecasts.map((c) => c.disruptionProb30d))
      : 0.25;
  const geoHubAvg =
    hubs.length > 0
      ? hubs.reduce((acc, h) => acc + (h.geopoliticalRiskScore ?? 74), 0) / hubs.length
      : 100 - maxCorridorProb * 100;

  const hasHighSanctions = hubs.some((h) => h.sanctionsExposure === "high");
  const hasMediumSanctions =
    hubs.some((h) => h.sanctionsExposure === "medium") ||
    params.routeStops.some((s) => s.id.toLowerCase() === "cn");
  const sanctionsScore = hasHighSanctions ? 42 : hasMediumSanctions ? 66 : 88;

  const legalScore = clamp100(avgRegulatory);
  const esgScore = clamp100(esgAvg);
  const geoScore = clamp100(geoHubAvg);

  return [
    {
      key: "legal",
      label: "Legal & Certifications",
      shortLabel: "Legal",
      score: legalScore,
      riskLevel: toRiskLevel(legalScore),
      headline: `${ruleCount} active rules · ${incidentCount} matching recalls`,
      detail:
        topHub?.legalNotes ||
        "Destination safety marks, product approvals, and customs import licensing readiness.",
    },
    {
      key: "tariff",
      label: "Tariffs & Origin",
      shortLabel: "Tariffs",
      score: tariffScore,
      riskLevel: toRiskLevel(tariffScore),
      headline: `Best landed hub duty ~${Math.round(bestTariff)}%`,
      detail:
        topHub
          ? `${topHub.name} leads cost & duty performance (~${topHub.transitDaysToDestination ?? topHub.transitDaysToUs}d transit to ${topHub.destinationName ?? "market"}).`
          : "MFN base duty, Chapter 99 overlays, and preferential FTA rules of origin exposure.",
    },
    {
      key: "esg",
      label: "ESG & Forced Labor",
      shortLabel: "ESG",
      score: esgScore,
      riskLevel: toRiskLevel(esgScore),
      headline: esgScore >= 75 ? "Lower tier-2 origin exposure" : "Sub-tier material audits needed",
      detail:
        topHub?.esgNotes ||
        "Forced-labor traceability (UFLPA), chemical disclosures, and supplier labor audits.",
    },
    {
      key: "geopolitical",
      label: "Geopolitical & Chokepoints",
      shortLabel: "Geopolitics",
      score: geoScore,
      riskLevel: toRiskLevel(geoScore),
      headline: `Peak 30d chokepoint risk ${Math.round(maxCorridorProb * 100)}%`,
      detail:
        topHub?.geopoliticalNotes ||
        "Maritime corridor disruption probability, IMF PortWatch vessel trends, and GDELT news signals.",
    },
    {
      key: "sanctions",
      label: "Sanctions & Export Controls",
      shortLabel: "Sanctions",
      score: sanctionsScore,
      riskLevel: toRiskLevel(sanctionsScore),
      headline: hasHighSanctions
        ? "Restricted party hit"
        : hasMediumSanctions
        ? "Screen dual-use & sub-tiers"
        : "No direct restricted entity hit",
      detail:
        "US Consolidated Screening List, UK FCDO, EU FSF, DHS UFLPA, and GLEIF parent ownership checks.",
    },
  ];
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
