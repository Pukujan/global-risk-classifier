import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { CorridorDisruptionForecast } from "../server/dataModel.js";
import {
  applyFivePillarHubGuardrails,
  type AssemblyHubScore,
  type SupplyChainAnalysis,
} from "../server/supplyChainEngine.js";
import type { RouteStop } from "../server/types.js";
import type { ComplianceAnalyticsData } from "../src/components/AnalyticsDropdown.js";
import {
  buildFivePillarScorecard,
  filterCorridorsForRoute,
} from "../src/lib/analyticsPivot.js";
import { validateScorecardConsistency } from "../src/lib/scorecardValidator.js";

function makeCorridor(
  corridorId: string,
  disruptionProb30d: number,
  baselineRate30d: number
): CorridorDisruptionForecast {
  return {
    kind: "statistical_forecast",
    corridorId,
    asOfDate: "2026-12-18",
    horizonDays: 30,
    disruptionProb30d,
    confidenceBand: {
      low: Math.max(0, disruptionProb30d - 0.08),
      high: Math.min(1, disruptionProb30d + 0.08),
    },
    baselineRate30d,
    gdeltZVol: 0.5,
    gdeltTone7d: -0.4,
    portwatchTransitDeltaPct: -2,
    activeOfficialAdvisories: disruptionProb30d >= 0.4 ? 1 : 0,
    drivers: [],
    modelVersion: "grc-corridor-online-logreg-v2",
    nonCommercialFeaturesUsed: false,
    unknownGaps: [],
  };
}

const ALL_CORRIDORS: CorridorDisruptionForecast[] = [
  makeCorridor("strait_of_hormuz", 0.65, 0.25),
  makeCorridor("bab_el_mandeb", 0.46, 0.22),
  makeCorridor("red_sea_suez", 0.44, 0.2),
  makeCorridor("panama_canal", 0.35, 0.18),
  makeCorridor("strait_of_malacca", 0.28, 0.14),
  makeCorridor("taiwan_strait", 0.22, 0.12),
];

function emptyAnalytics(): ComplianceAnalyticsData {
  return {
    totals: { activeRules: 0, incidents: 0, upcoming: 0, reviewedMarkets: 2 },
    byRegion: [],
    byCategory: [],
    historyTimeline: [],
    incidents: [],
    futureOutlook: [],
    activeRulesList: [],
  };
}

function makeHub(overrides: Partial<AssemblyHubScore>): AssemblyHubScore {
  return {
    id: "hub-1",
    name: "Shanghai, China",
    jurisdictionId: "cn",
    destinationId: "jp",
    destinationName: "Tokyo, Japan",
    estimatedTariffPct: 0,
    transitDaysToUs: 7,
    transitDaysToDestination: 7,
    costEfficiency: 85,
    regulatoryEase: 82,
    esgRiskScore: 75,
    geopoliticalRiskScore: 80,
    sanctionsExposure: "medium",
    legalNotes: "RCEP CO needed for 0% duty; MOFCOM dual-use screening for sensor electronics.",
    esgNotes: "Screen aluminum and copper sub-tiers for forced-labor traceability (UFLPA/OECD).",
    geopoliticalNotes: "Shanghai to Tokyo takes ~7 days with no Red Sea/Suez exposure on this corridor.",
    overallScore: 82,
    tradeoff: "Fast regional lane",
    ...overrides,
  };
}

function makeSupplyChain(hub: AssemblyHubScore): SupplyChainAnalysis {
  return {
    productCategory: "Sample Carousel Rotor Assembly",
    modelPreset: "procedural",
    generatedLive: true,
    upstreamRequired: false,
    components: [],
    assemblySteps: [],
    hubComparisons: [hub],
    recommendedSummary: "Direct regional supply lane.",
  };
}

describe("Scorecard accuracy, route scoping, and closed-loop validation (#58 #59 #60)", () => {
  it("keeps 0% duty intact, scrubs UFLPA on CN -> Tokyo, marks unscreened Sanctions, and uses Taiwan Strait only", () => {
    const stops: RouteStop[] = [
      { id: "cn", role: "origin" },
      { id: "tokyo", role: "sell" },
    ];
    const guarded = applyFivePillarHubGuardrails({
      hubComparisons: [makeHub({ estimatedTariffPct: 0 })],
      stops,
      productName: "Sample Carousel Rotor Assembly",
    });
    expect(guarded.hubComparisons[0].estimatedTariffPct).toBe(0);
    expect(guarded.hubComparisons[0].esgNotes).not.toMatch(/\bUFLPA\b/i);

    const scorecard = buildFivePillarScorecard({
      supplyChain: makeSupplyChain(guarded.hubComparisons[0]),
      filteredAnalytics: emptyAnalytics(),
      corridorForecasts: ALL_CORRIDORS,
      routeStops: stops,
      hasUploadedDocs: false,
      screenedSupplierCount: 0,
    });

    const legal = scorecard.find((p) => p.key === "legal")!;
    const esg = scorecard.find((p) => p.key === "esg")!;
    const sanctions = scorecard.find((p) => p.key === "sanctions")!;
    const tariffs = scorecard.find((p) => p.key === "tariff")!;
    const geo = scorecard.find((p) => p.key === "geopolitical")!;

    expect(legal.provenance).toBe("estimated");
    expect(legal.headline).toMatch(/search-matched check/i);
    expect(tariffs.headline).toMatch(/0%/);
    expect(tariffs.score).toBe(100);
    expect(esg.detail).not.toMatch(/\bUFLPA\b/i);
    expect(sanctions.score).toBeNull();
    expect(sanctions.riskLevel).toBe("Unscreened");
    expect(sanctions.provenanceLabel).toBe("Not screened");
    expect(geo.headline).toContain("Taiwan Strait");
    expect(geo.headline).not.toMatch(/Hormuz|Red Sea|Bab el-Mandeb/i);

    const report = validateScorecardConsistency({
      scorecard,
      routeStops: stops,
      productName: "Sample Carousel Rotor Assembly",
      hasUploadedDocs: false,
      screenedSupplierCount: 0,
    });
    expect(report.ok).toBe(true);
    expect(report.anomalies).toEqual([]);
    expect(report.missingCoverage.length).toBeGreaterThanOrEqual(2);
    expect(report.signature).toMatch(/^scv-/);
  });

  it("validates corridor filtering across CN->TYO, CN->IN, VN->DE, MX->US, and TW->SG", () => {
    const ids = (stops: RouteStop[]) =>
      filterCorridorsForRoute(ALL_CORRIDORS, stops).map((c) => c.corridorId);

    expect(ids([{ id: "cn", role: "origin" }, { id: "tokyo", role: "sell" }])).toEqual([
      "taiwan_strait",
    ]);
    expect(ids([{ id: "mx", role: "origin" }, { id: "us", role: "sell" }])).toEqual([]);
    const vnDe = ids([{ id: "vn", role: "origin" }, { id: "de", role: "sell" }]);
    expect(vnDe).toContain("red_sea_suez");
    expect(vnDe).toContain("strait_of_malacca");
    const cnIn = ids([{ id: "cn", role: "origin" }, { id: "in", role: "sell" }]);
    expect(cnIn).toContain("strait_of_malacca");
    expect(cnIn).not.toContain("strait_of_hormuz");
    const twSg = ids([{ id: "tw", role: "origin" }, { id: "sg", role: "sell" }]);
    expect(twSg).toContain("taiwan_strait");
    expect(twSg).not.toContain("strait_of_hormuz");
  });

  it("flags all five cross-card contradictions in validateScorecardConsistency", () => {
    const stops: RouteStop[] = [
      { id: "cn", role: "origin" },
      { id: "tokyo", role: "sell" },
    ];
    const broken = buildFivePillarScorecard({
      supplyChain: null,
      filteredAnalytics: emptyAnalytics(),
      corridorForecasts: ALL_CORRIDORS,
      routeStops: stops,
    }).map((p) => {
      if (p.key === "legal") {
        return {
          ...p,
          score: 86,
          provenance: "verified" as const,
          riskLevel: "Low" as const,
          headline: "0 active rules · RCEP CO needed for 0% duty",
        };
      }
      if (p.key === "tariff") {
        return { ...p, headline: "Best landed hub duty ~8%" };
      }
      if (p.key === "esg") {
        return { ...p, detail: "Check UFLPA and US CBP rules." };
      }
      if (p.key === "sanctions") {
        return { ...p, score: 66, riskLevel: "Watch" as const, headline: "Screen dual-use & sub-tiers" };
      }
      if (p.key === "geopolitical") {
        return { ...p, headline: "Peak 30d chokepoint risk 65% (Strait of Hormuz)" };
      }
      return p;
    });

    const report = validateScorecardConsistency({
      scorecard: broken,
      routeStops: stops,
      productName: "Sample Carousel Rotor Assembly",
      hasUploadedDocs: false,
      screenedSupplierCount: 0,
    });
    const codes = report.anomalies.map((a) => a.code);
    expect(report.ok).toBe(false);
    expect(codes).toContain("duty_contradiction");
    expect(codes).toContain("us_law_leak");
    expect(codes).toContain("wrong_ocean_chokepoint");
    expect(codes).toContain("unscreened_fake_score");
    expect(codes).toContain("empty_rules_unlabeled_high_score");
  });

  it("allows UFLPA wording on Mexico -> US routes and never injects UFLPA on non-US routes", () => {
    const usStops: RouteStop[] = [
      { id: "mx", role: "origin" },
      { id: "us", role: "sell" },
    ];
    const usScorecard = buildFivePillarScorecard({
      supplyChain: makeSupplyChain(
        makeHub({
          jurisdictionId: "mx",
          destinationId: "us",
          destinationName: "United States",
          esgNotes: "Check UFLPA traceability for raw alloys.",
        })
      ),
      filteredAnalytics: emptyAnalytics(),
      corridorForecasts: ALL_CORRIDORS,
      routeStops: usStops,
    });
    expect(usScorecard.find((p) => p.key === "esg")?.detail).toMatch(/UFLPA/i);

    for (const dest of ["tokyo", "in", "de", "sg"]) {
      const stops: RouteStop[] = [
        { id: "cn", role: "origin" },
        { id: dest, role: "sell" },
      ];
      const sc = buildFivePillarScorecard({
        supplyChain: makeSupplyChain(makeHub({ destinationId: dest })),
        filteredAnalytics: emptyAnalytics(),
        corridorForecasts: ALL_CORRIDORS,
        routeStops: stops,
      });
      expect(sc.find((p) => p.key === "esg")?.detail).not.toMatch(/\bUFLPA\b/i);
    }
  });

  it("keeps visual declutter fixes in place (borderless icons, single-row Graph filters, Ask bar hidden on inspector)", () => {
    const instruments = readFileSync("src/components/spatial/Instruments.tsx", "utf8");
    expect(instruments).toContain("border-transparent bg-transparent");

    const graph = readFileSync("src/components/spatial/GraphWorkspace.tsx", "utf8");
    expect(graph).toContain("SlidersHorizontal");
    expect(graph).toContain('aria-label="Graph view filters"');
    expect(graph).toContain("onInspectorOpenChange");

    const blueprint = readFileSync("src/components/spatial/BlueprintWorkspace.tsx", "utf8");
    expect(blueprint).toContain("onInspectorOpenChange");

    const app = readFileSync("src/App.tsx", "utf8");
    expect(app).toContain("subInspectorOpen");
    expect(app).toContain("onInspectorOpenChange={setSubInspectorOpen}");

    const analytics = readFileSync("src/components/spatial/AnalyticsWorkspace.tsx", "utf8");
    expect(analytics).toContain("pb-36");
    expect(analytics).toContain("md:pb-36");
    expect(analytics).toContain("/api/scorecard-anomalies");
  });

  it("keeps compact corner Chat, removes Brand Board, closes drawer before Ontology, and shows true blank states (#62)", () => {
    const drawer = readFileSync("src/components/ProjectChatDrawer.tsx", "utf8");
    expect(drawer).not.toContain("Brand Board");
    expect(drawer).not.toContain("/moodboard.html");

    const instruments = readFileSync("src/components/spatial/Instruments.tsx", "utf8");
    expect(instruments).toContain('"corner"');
    expect(instruments).toContain("corner:");

    const app = readFileSync("src/App.tsx", "utf8");
    expect(app).toContain("isPhone");
    expect(app).toContain('max-width: 639px');
    expect(app).toContain(': "corner"');
    expect(app).toMatch(/onOpenOntology[\s\S]{0,160}CLOSE_PANEL/);

    const hubSub = readFileSync("src/components/spatial/HubSubViews.tsx", "utf8");
    expect(hubSub).toContain("No trade route searched yet");
    expect(hubSub).not.toMatch(/defaultOrigin[\s\S]{0,140}"cn"/);
    expect(hubSub).not.toMatch(/defaultDest[\s\S]{0,120}"us"/);

    const analytics = readFileSync("src/components/spatial/AnalyticsWorkspace.tsx", "utf8");
    expect(analytics).toContain("Start a search in Chat to map your route");
    expect(analytics).toContain("Browse global rule catalog");

    const shellNav = readFileSync("src/components/spatial/WorkspaceShellNav.tsx", "utf8");
    expect(shellNav).not.toContain('aria-label="Research chat"');
    expect(app).toContain("hidden md:inline-flex fixed right-4 bottom-4");
  });
});
