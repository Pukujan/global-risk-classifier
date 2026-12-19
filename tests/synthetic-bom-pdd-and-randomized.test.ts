import fs from "node:fs";
import path from "node:path";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  analyzeSupplyChainDynamic,
  applyFivePillarHubGuardrails,
  blueprintKey,
  buildSupplyChainPromptContext,
  parseSolids,
  type AssemblyHubScore,
} from "../server/supplyChainEngine.js";
import { parseOpenSanctionsEuFsfCsv } from "../server/feeds/sanctionsFeeds.js";
import {
  buildFivePillarScorecard,
  dedupeComplianceAnalytics,
  filterAnalyticsForResearch,
} from "../src/lib/analyticsPivot.js";
import {
  buildBlueprintModel,
  finishes,
  renderPart,
} from "../src/components/spatial/machinery.js";
import type { ComponentOriginItem } from "../server/supplyChainEngine.js";
import type { ComplianceAnalyticsData } from "../src/components/AnalyticsDropdown.js";
import type { ProductSpec, RouteStop } from "../server/types.js";

function makeSyntheticCatalogAnalytics(): ComplianceAnalyticsData {
  return {
    totals: {
      activeRules: 6,
      incidents: 4,
      upcoming: 3,
      reviewedMarkets: 6,
    },
    byRegion: [
      { region: "Americas", rules: 2, upcoming: 1, incidents: 4 },
      { region: "Europe", rules: 2, upcoming: 1, incidents: 0 },
      { region: "Middle East", rules: 0, upcoming: 0, incidents: 0 },
      { region: "Asia", rules: 2, upcoming: 1, incidents: 0 },
    ],
    byCategory: [
      { key: "safety", category: "Safety & Certs", count: 3 },
      { key: "trade", category: "Trade & Origin", count: 2 },
      { key: "export", category: "Tech & Export", count: 1 },
      { key: "env", category: "Energy & Env", count: 1 },
    ],
    historyTimeline: [
      {
        year: "2026",
        isForecast: false,
        newRules: 3,
        cumulativeRules: 6,
        batteryRules: 1,
        chipRules: 1,
        incidents: 2,
        upcoming: 1,
        events: [
          {
            id: "ev-in-1",
            title: "India BIS-CRS & DGCA Type Approval",
            code: "BIS-2026",
            kind: "rule",
            date: "2026-03-01",
            jurisdictionName: "India",
            sourceUrl: "https://example.test/in-bis",
          },
          {
            id: "ev-us-rec-1",
            title: "Ororo Recalls Rechargeable Heated Jackets Due to Burn Hazards",
            code: "CPSC-1",
            kind: "incident",
            date: "2026-04-01",
            jurisdictionName: "United States (Federal)",
            sourceUrl: "https://example.test/cpsc-ororo",
          },
        ],
      },
    ],
    incidents: [
      {
        id: "inc-ororo-1",
        title: "Ororo Recalls Rechargeable Heated Jackets Due to Burn Hazards",
        jurisdictionName: "United States (Federal)",
        date: "2026-04-01",
        summary: "Lithium-ion battery pack inside apparel pocket can overheat.",
        sourceTitle: "CPSC",
        sourceUrl: "https://example.test/ororo-1",
        feedKey: "cpsc",
      },
      {
        id: "inc-ororo-dup",
        title: "Ororo Recalls Rechargeable Heated Jackets Due to Burn Hazards",
        jurisdictionName: "United States (Federal)",
        date: "2026-04-01",
        summary: "Duplicate copy from mirror feed.",
        sourceTitle: "CPSC",
        sourceUrl: "https://example.test/ororo-2",
        feedKey: "cpsc",
      },
      {
        id: "inc-bose",
        title: "Bose Recalls Acoustimass Lithium Speaker Systems",
        jurisdictionName: "United States (Federal)",
        date: "2026-05-01",
        summary: "Power supply lithium battery fire risk.",
        sourceTitle: "CPSC",
        sourceUrl: "https://example.test/bose",
        feedKey: "cpsc",
      },
      {
        id: "inc-a2batt",
        title: "A2batt Recalls EEMB Lithium Coin Battery Packs",
        jurisdictionName: "United States (Federal)",
        date: "2026-06-01",
        summary: "Ingestion and lithium burn hazard.",
        sourceTitle: "CPSC",
        sourceUrl: "https://example.test/a2batt",
        feedKey: "cpsc",
      },
    ],
    futureOutlook: [
      {
        id: "fut-in-pli",
        title: "India Drone PLI & Component Localization Phase 2",
        jurisdictionName: "India",
        timeline: "2027 Q1",
        impact: "Higher domestic value-add threshold for agricultural UAS subsidies.",
        sourceTitle: "DGCA India",
        sourceUrl: "https://example.test/in-pli",
      },
      {
        id: "fut-eu-battery",
        title: "EU Battery Passport QR Mandate",
        jurisdictionName: "Germany",
        timeline: "2027 Q2",
        impact: "Requires carbon footprint & CoC QR code for industrial battery packs.",
        sourceTitle: "EUR-Lex",
        sourceUrl: "https://example.test/eu-batt",
      },
      {
        id: "fut-jp-meti",
        title: "METI Lab Diagnostics Export Modernization",
        jurisdictionName: "Japan",
        timeline: "2027 Q3",
        impact: "Updated dual-use biological instrumentation screening.",
        sourceTitle: "METI",
        sourceUrl: "https://example.test/jp-meti",
      },
    ],
    activeRulesList: [
      {
        id: "rule-in-drone",
        code: "IN-UAS-2026",
        title: "India DGCA Unmanned Aircraft & Nozzle Spray Registration",
        jurisdictionId: "in",
        jurisdictionName: "India",
        region: "Asia",
        productTypes: ["custom"],
        domains: ["safety", "trade"],
        effectiveDate: "2026-01-15",
        sourceTitle: "DGCA",
        sourceUrl: "https://example.test/dgca",
      },
      {
        id: "rule-cn-export",
        code: "CN-DUAL-2026",
        title: "China Export Control Notice on High-Thrust UAV Propulsion",
        jurisdictionId: "cn",
        jurisdictionName: "China",
        region: "Asia",
        productTypes: ["custom", "semiconductor"],
        domains: ["export"],
        effectiveDate: "2026-02-01",
        sourceTitle: "MOFCOM",
        sourceUrl: "https://example.test/mofcom",
      },
      {
        id: "rule-de-machinery",
        code: "EU-MD-2027",
        title: "EU Machinery Regulation 2023/1230 & CE Laser Safety",
        jurisdictionId: "de",
        jurisdictionName: "Germany",
        region: "Europe",
        productTypes: ["custom"],
        domains: ["safety"],
        effectiveDate: "2026-03-01",
        sourceTitle: "EUR-Lex",
        sourceUrl: "https://example.test/eu-md",
      },
      {
        id: "rule-tw-semi",
        code: "TW-HIGH-TECH",
        title: "Taiwan Strategic High-Tech Commodities Export Rules",
        jurisdictionId: "tw",
        jurisdictionName: "Taiwan",
        region: "Asia",
        productTypes: ["semiconductor", "custom"],
        domains: ["export", "trade"],
        effectiveDate: "2026-01-20",
        sourceTitle: "BOFT",
        sourceUrl: "https://example.test/tw-boft",
      },
      {
        id: "rule-jp-pmda",
        code: "JP-METI-BIO",
        title: "Japan METI Precision Bio-Optic Conformity & PSE Check",
        jurisdictionId: "jp",
        jurisdictionName: "Japan",
        region: "Asia",
        productTypes: ["custom"],
        domains: ["safety", "export"],
        effectiveDate: "2026-04-01",
        sourceTitle: "METI",
        sourceUrl: "https://example.test/jp-pse",
      },
      {
        id: "rule-us-uflpa",
        code: "US-UFLPA-301",
        title: "US CBP UFLPA & Section 301 Solar Inverter Origin Audit",
        jurisdictionId: "us",
        jurisdictionName: "United States (Federal)",
        region: "Americas",
        productTypes: ["custom", "semiconductor", "ebike"],
        domains: ["trade", "env"],
        effectiveDate: "2026-02-15",
        sourceTitle: "CBP",
        sourceUrl: "https://example.test/us-uflpa",
      },
    ],
  };
}

function makeBiasedNorthAmericaHubs(): AssemblyHubScore[] {
  return [
    {
      id: "hub-bad-mx",
      name: "Mexico (Monterrey / USMCA)",
      jurisdictionId: "mx",
      estimatedTariffPct: 0,
      transitDaysToUs: 5,
      costEfficiency: 88,
      regulatoryEase: 84,
      overallScore: 86,
      tradeoff: "Zero duty under USMCA when finishing assembly in Mexico.",
    },
    {
      id: "hub-bad-ca",
      name: "Canada (Toronto)",
      jurisdictionId: "toronto",
      estimatedTariffPct: 2,
      transitDaysToUs: 4,
      costEfficiency: 75,
      regulatoryEase: 86,
      overallScore: 80,
      tradeoff: "Close overland freight into US Midwest under USMCA.",
    },
  ];
}

describe("Synthetic BOM PDD Fixtures & Randomized Verification", () => {
  it("Fixture 1: India Agricultural Drone Sprayer (CN -> IN) removes MX/CA bias, builds real 3D drone geometry, and isolates India/China analytics", async () => {
    const products: ProductSpec[] = [
      { id: "bom-drone", name: "Agricultural Drone Sprayer & Precision Nozzles", type: "custom" },
    ];
    const stops: RouteStop[] = [
      { id: "cn", role: "origin" },
      { id: "in", role: "sell" },
    ];

    const ctx = buildSupplyChainPromptContext({
      primaryName: products[0].name,
      stops,
    });
    expect(ctx.destinationId).toBe("in");
    expect(ctx.isNorthAmericaDestination).toBe(false);
    expect(ctx.routeSignature).toBe("cn:origin>in:sell");
    expect(blueprintKey(products[0].name, true, "in", ctx.routeSignature)).not.toBe(
      blueprintKey(products[0].name, true, "us", "cn:origin>us:sell")
    );

    const mockAnalysisPayload = {
      productCategory: "Agricultural Drone Sprayer",
      recommendedSummary: "Localize final spray tank assembly in India or ASEAN while sourcing motors selectively.",
      components: [
        {
          id: "c-frame",
          component: "Carbon-Fiber X-Frame & Arms",
          family: "chassis",
          shape: "frame",
          primaryOriginId: "cn",
          alternateOriginId: "in",
          primaryTariffPct: 12,
          alternateTariffPct: 0,
          primaryTransitDays: 14,
          alternateTransitDays: 3,
          solids: [
            { form: "box", size: [0.65, 0.08, 0.42], center: [0, 0, 0], finish: "carbon" },
            { form: "cylinder", size: [0.06, 1.15, 0.06], center: [0.3, 0.02, 0.3], rot: [0, 0, 1.57], finish: "carbon" },
          ],
        },
        {
          id: "c-motor",
          component: "Brushless Quad-Rotor Propulsion",
          family: "rotor",
          shape: "cylinder",
          primaryOriginId: "cn",
          alternateOriginId: "vn",
          primaryTariffPct: 10,
          alternateTariffPct: 4,
          primaryTransitDays: 15,
          alternateTransitDays: 10,
        },
        {
          id: "c-nozzle",
          component: "Pressurized Spray Tank & Fan Nozzles",
          family: "nozzle",
          shape: "cylinder",
          primaryOriginId: "cn",
          alternateOriginId: "mx",
          primaryTariffPct: 12,
          alternateTariffPct: 5,
          primaryTransitDays: 14,
          alternateTransitDays: 18,
          solids: [
            { form: "cone", size: [0.22, 0.35, 0.22], center: [0, -0.25, 0], rot: [3.14, 0, 0], finish: "steel" },
          ],
        },
      ],
      assemblySteps: [
        { step: 1, title: "Mount Carbon X-Frame", componentIds: ["c-frame"], suggestedHubId: "in", reason: "Local airframe assembly", whyThisHub: "Meets India PLI localization" },
      ],
      hubComparisons: makeBiasedNorthAmericaHubs(),
    };

    const result = await analyzeSupplyChainDynamic({
      products,
      exactProduct: true,
      stops,
      bypassCache: true,
      callLlm: async () => JSON.stringify(mockAnalysisPayload),
    });

    expect(result.unavailable).not.toBe(true);
    expect(result.hubComparisons.length).toBeGreaterThanOrEqual(2);
    for (const hub of result.hubComparisons) {
      expect(["mx", "ca", "toronto"]).not.toContain(hub.jurisdictionId);
      expect(`${hub.name} ${hub.tradeoff}`).not.toMatch(/\b(mexico|usmca|canada|toronto)\b/i);
      expect(hub.destinationId).toBe("in");
      expect(hub.transitDaysToDestination).toBeGreaterThan(0);
      expect(hub.legalNotes?.trim().length).toBeGreaterThan(10);
      expect(hub.esgNotes?.trim().length).toBeGreaterThan(10);
      expect(hub.geopoliticalNotes?.trim().length).toBeGreaterThan(10);
    }
    // Alternate Mexico origin in component should also be replaced away from Mexico on CN->IN
    expect(result.components[2]?.alternateOriginId).not.toBe("mx");

    // 3D blueprint geometry verifies drone arms, rotor array, and spray cone render cleanly
    const model = buildBlueprintModel(result.modelPreset, result.components);
    expect(model.parts).toHaveLength(3);
    for (const part of model.parts) {
      expect(part.hitMeshes.length).toBeGreaterThan(0);
      for (const style of finishes) renderPart(part, style, null);
    }
    model.dispose();

    // Analytics pivot isolates India/China rules and excludes all US Ororo/Bose/A2batt recalls
    const globalCatalog = makeSyntheticCatalogAnalytics();
    const dedupedGlobal = dedupeComplianceAnalytics(globalCatalog);
    expect(dedupedGlobal.incidents).toHaveLength(3); // Ororo duplicate collapsed

    const activeAnalytics = filterAnalyticsForResearch(globalCatalog, {
      products,
      routeStops: stops,
      scope: "active",
    });
    expect(activeAnalytics).not.toBeNull();
    expect(activeAnalytics!.activeRulesList.map((r) => r.jurisdictionId)).toEqual(["in", "cn"]);
    expect(activeAnalytics!.incidents).toHaveLength(0);
    expect(activeAnalytics!.futureOutlook.map((f) => f.jurisdictionName)).toEqual(["India"]);

    const scorecard = buildFivePillarScorecard({
      supplyChain: result,
      filteredAnalytics: activeAnalytics,
      routeStops: stops,
    });
    expect(scorecard).toHaveLength(5);
    for (const item of scorecard) {
      if (item.score == null) {
        expect(item.riskLevel).toBe("Unscreened");
      } else {
        expect(item.score).toBeGreaterThanOrEqual(10);
        expect(item.score).toBeLessThanOrEqual(100);
        expect(["Low", "Watch", "Elevated"]).toContain(item.riskLevel);
      }
    }
  });

  it("Fixture 2: Germany Industrial CNC & Laser Assembly (TW -> DE) rejects North America hubs and pivots EU rules", () => {
    const products: ProductSpec[] = [
      { id: "bom-cnc", name: "Precision 5-Axis CNC Laser Cutting Head", type: "custom" },
    ];
    const stops: RouteStop[] = [
      { id: "tw", role: "origin" },
      { id: "de", role: "sell" },
    ];

    const guarded = applyFivePillarHubGuardrails({
      hubComparisons: makeBiasedNorthAmericaHubs(),
      stops,
      productName: products[0].name,
    });
    expect(guarded.hubComparisons.some((h) => h.jurisdictionId === "de")).toBe(true);
    for (const hub of guarded.hubComparisons) {
      expect(["mx", "ca", "toronto"]).not.toContain(hub.jurisdictionId);
      expect(hub.destinationId).toBe("de");
      expect(hub.legalNotes).toBeTruthy();
      expect(hub.esgNotes).toBeTruthy();
      expect(hub.geopoliticalNotes).toBeTruthy();
    }

    const active = filterAnalyticsForResearch(makeSyntheticCatalogAnalytics(), {
      products,
      routeStops: stops,
      scope: "active",
    });
    expect(active!.activeRulesList.map((r) => r.jurisdictionId)).toEqual(["de", "tw"]);
    expect(active!.incidents).toHaveLength(0);
  });

  it("Fixture 3: Japan Gene Sequencing Thermal Cycler (CN -> JP) filters to JP/CN rules with zero battery recall leak", () => {
    const products: ProductSpec[] = [
      { id: "bom-pcr", name: "Automated qPCR Gene Sequencing Thermal Cycler", type: "custom" },
    ];
    const stops: RouteStop[] = [
      { id: "cn", role: "origin" },
      { id: "jp", role: "sell" },
    ];
    const ctx = buildSupplyChainPromptContext({ primaryName: products[0].name, stops });
    expect(ctx.destinationId).toBe("jp");
    expect(ctx.isNorthAmericaDestination).toBe(false);

    const guarded = applyFivePillarHubGuardrails({
      hubComparisons: makeBiasedNorthAmericaHubs(),
      stops,
      productName: products[0].name,
    });
    for (const hub of guarded.hubComparisons) {
      expect(["mx", "ca", "toronto"]).not.toContain(hub.jurisdictionId);
      expect(hub.destinationId).toBe("jp");
    }

    const active = filterAnalyticsForResearch(makeSyntheticCatalogAnalytics(), {
      products,
      routeStops: stops,
      scope: "active",
    });
    expect(active!.activeRulesList.map((r) => r.jurisdictionId)).toEqual(["cn", "jp"]);
    expect(active!.incidents).toHaveLength(0);
    expect(active!.futureOutlook.map((f) => f.jurisdictionName)).toEqual(["Japan"]);
  });

  it("Fixture 4: US Solar Micro-Inverter (CN -> US) allows NA nearshoring and surfaces high sanctions risk", () => {
    const products: ProductSpec[] = [
      { id: "bom-inv", name: "Grid-Tied Solar Micro-Inverter", type: "custom" },
    ];
    const stops: RouteStop[] = [
      { id: "cn", role: "origin" },
      { id: "us", role: "sell" },
    ];
    const ctx = buildSupplyChainPromptContext({ primaryName: products[0].name, stops });
    expect(ctx.destinationId).toBe("us");
    expect(ctx.isNorthAmericaDestination).toBe(true);
    expect(ctx.esgSanctionsContext).toMatch(/UFLPA|forced-labor/i);

    const guarded = applyFivePillarHubGuardrails({
      hubComparisons: [
        ...makeBiasedNorthAmericaHubs(),
        {
          id: "hub-cn-flagged",
          name: "China (OEM Tier-1)",
          jurisdictionId: "cn",
          estimatedTariffPct: 35,
          transitDaysToUs: 24,
          costEfficiency: 85,
          regulatoryEase: 52,
          sanctionsExposure: "high",
          overallScore: 60,
          tradeoff: "High Section 301 & sub-tier sanctions screening load.",
        },
      ],
      stops,
      productName: products[0].name,
    });
    // US destination SHOULD allow Mexico USMCA nearshoring
    expect(guarded.hubComparisons.some((h) => h.jurisdictionId === "mx")).toBe(true);
    const scorecard = buildFivePillarScorecard({
      supplyChain: {
        productCategory: products[0].name,
        modelPreset: "procedural",
        generatedLive: true,
        upstreamRequired: false,
        components: [],
        assemblySteps: [],
        hubComparisons: guarded.hubComparisons,
        recommendedSummary: "Use USMCA finishing.",
      },
      filteredAnalytics: filterAnalyticsForResearch(makeSyntheticCatalogAnalytics(), {
        products,
        routeStops: stops,
        scope: "active",
      }),
      routeStops: stops,
    });
    const sanctionsPillar = scorecard.find((s) => s.key === "sanctions");
    expect(sanctionsPillar?.score).toBe(42);
    expect(sanctionsPillar?.riskLevel).toBe("Elevated");
  });

  it("Randomized Property 1: Non-North-America routes NEVER emit Mexico/Canada/USMCA hubs even when injected", () => {
    const nonNaDests = ["in", "de", "jp", "fr", "nl", "sg", "vn", "kr", "tw", "ae", "sa", "london"] as const;
    const origins = ["cn", "tw", "kr", "jp", "vn", "de"] as const;

    fc.assert(
      fc.property(
        fc.constantFrom(...origins),
        fc.constantFrom(...nonNaDests),
        fc.string({ minLength: 4, maxLength: 32 }).filter((s) => /[a-z]/i.test(s)),
        (origin, dest, productName) => {
          const stops: RouteStop[] = [
            { id: origin, role: "origin" },
            { id: dest, role: "sell" },
          ];
          const res = applyFivePillarHubGuardrails({
            hubComparisons: makeBiasedNorthAmericaHubs(),
            stops,
            productName,
          });
          expect(res.hubComparisons.length).toBeGreaterThanOrEqual(2);
          for (const h of res.hubComparisons) {
            expect(["mx", "ca", "toronto"]).not.toContain(h.jurisdictionId);
            expect(`${h.name} ${h.tradeoff}`).not.toMatch(/\b(mexico|usmca|canada|toronto)\b/i);
            expect(h.destinationId).toBe(dest);
            expect(h.transitDaysToDestination).toBeGreaterThan(0);
            expect(h.esgRiskScore).toBeGreaterThanOrEqual(15);
            expect(h.esgRiskScore).toBeLessThanOrEqual(100);
            expect(h.geopoliticalRiskScore).toBeGreaterThanOrEqual(15);
            expect(h.geopoliticalRiskScore).toBeLessThanOrEqual(100);
            expect(["low", "medium", "high"]).toContain(h.sanctionsExposure);
          }
        }
      ),
      { numRuns: 60 }
    );
  });

  it("Randomized Property 2: Cache keys never collide across distinct destinations or routes", () => {
    const allDests = ["us", "in", "de", "jp", "fr", "sg", "vn", "ae"] as const;
    fc.assert(
      fc.property(
        fc.string({ minLength: 3, maxLength: 24 }).filter((s) => s.trim().length >= 2),
        fc.constantFrom(...allDests),
        fc.constantFrom(...allDests),
        (prod, d1, d2) => {
          fc.pre(d1 !== d2);
          expect(blueprintKey(prod, true, d1, `cn:origin>${d1}:sell`)).not.toBe(
            blueprintKey(prod, true, d2, `cn:origin>${d2}:sell`)
          );
        }
      ),
      { numRuns: 60 }
    );
  });

  it("Randomized Property 3: Analytics pivot is monotonically bounded by global catalog & blocks US consumer battery recall leakage", () => {
    const nonNaDests = ["in", "de", "jp", "fr", "nl", "sg"] as const;
    const nonBatteryProds = [
      "Agricultural Nozzle Sprayer",
      "CNC Laser Spindle",
      "DNA Thermal Cycler",
      "Optical Lens Actuator",
      "Industrial Valve Body",
    ] as const;

    const catalog = makeSyntheticCatalogAnalytics();
    const globalDeduped = dedupeComplianceAnalytics(catalog);

    fc.assert(
      fc.property(
        fc.constantFrom(...nonNaDests),
        fc.constantFrom(...nonBatteryProds),
        (dest, prodName) => {
          const filtered = filterAnalyticsForResearch(catalog, {
            products: [{ id: "rand", name: prodName, type: "custom" }],
            routeStops: [
              { id: "cn", role: "origin" },
              { id: dest, role: "sell" },
            ],
            scope: "active",
          });
          expect(filtered).not.toBeNull();
          expect(filtered!.totals.activeRules).toBeLessThanOrEqual(globalDeduped.totals.activeRules);
          expect(filtered!.totals.incidents).toBeLessThanOrEqual(globalDeduped.totals.incidents);
          expect(filtered!.totals.upcoming).toBeLessThanOrEqual(globalDeduped.totals.upcoming);
          for (const inc of filtered!.incidents) {
            expect(inc.title).not.toMatch(/Ororo|Bose|A2batt/i);
          }

          const scorecard = buildFivePillarScorecard({
            supplyChain: null,
            filteredAnalytics: filtered,
            routeStops: [{ id: dest, role: "sell" }],
          });
          expect(scorecard).toHaveLength(5);
          for (const pillar of scorecard) {
            if (pillar.score == null) {
              expect(pillar.riskLevel).toBe("Unscreened");
            } else {
              expect(Number.isFinite(pillar.score)).toBe(true);
              expect(pillar.score).toBeGreaterThanOrEqual(10);
              expect(pillar.score).toBeLessThanOrEqual(100);
            }
          }
        }
      ),
      { numRuns: 60 }
    );
  });

  it("Randomized Property 4: parseSolids validates cone forms & Euler rotations cleanly within bounds", () => {
    fc.assert(
      fc.property(
        fc.constantFrom("box", "cylinder", "sphere", "cone"),
        fc.double({ min: 0.05, max: 0.6, noNaN: true }),
        fc.double({ min: -3.14, max: 3.14, noNaN: true }),
        fc.double({ min: -0.3, max: 0.3, noNaN: true }),
        (form, dim, rx, pos) => {
          const parsed = parseSolids([
            {
              form,
              size: [dim, dim, dim],
              center: [pos, 0, pos],
              rot: [rx, 0, rx],
              finish: "steel",
            },
          ]);
          expect(parsed).toHaveLength(1);
          expect(parsed[0].form).toBe(form);
          expect(parsed[0].rot).toEqual([rx, 0, rx]);
        }
      ),
      { numRuns: 60 }
    );
  });

  it("OpenSanctions EU FSF CSV parser marks CC-BY-NC-SA records non_commercial and deduplicates entity IDs", () => {
    const csv = [
      "id,schema,name,aliases,countries,identifiers,first_seen",
      'eu-1,Company,"ACME Dual-Use Systems","ACME Ltd;ACME Dual-Use Systems",RU,"LEI:5493001KJTIIGC8Y1R12",2024-02-01',
      'eu-1,Company,"ACME Dual-Use Systems","",RU,"",2024-02-01',
      'eu-2,Person,"Ivan Petrov","Vanya Petrov",BY,"",2025-01-10',
      ',Company,"Missing Id Should Skip","",CN,"",2025-01-10',
    ].join("\n");

    const parsed = parseOpenSanctionsEuFsfCsv(csv);
    expect(parsed).toHaveLength(2);
    expect(parsed[0]).toMatchObject({
      entityId: "eu-fsf:eu-1",
      canonicalName: "ACME Dual-Use Systems",
      listProgram: "EU_FSF",
      licenseTier: "non_commercial",
      countryCode: "ru",
      lei: "5493001KJTIIGC8Y1R12",
    });
    expect(parsed[0].aliases).toEqual(["ACME Ltd"]);
    expect(parsed[1].entityKind).toBe("person");
  });

  it("UI Invariants: keeps floating workspace wings & Hands & voice strictly inside 360 VR, enforces Studio Kit hybrid navigation shell, and removes duplicate chrome", () => {
    const cockpitSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/spatial/SpatialCockpit.tsx"),
      "utf8"
    );
    expect(cockpitSrc).toContain("const showPeripherals = false;");

    const appSrc = fs.readFileSync(path.resolve(process.cwd(), "src/App.tsx"), "utf8");
    expect(appSrc).toMatch(/\{overviewOpen\s*&&\s*\([\s\S]*?<HandDesk/);
    expect(appSrc).not.toMatch(/overlay === "examples"/);
    expect(appSrc).toContain("WorkspaceShellNav");
    expect(appSrc).not.toContain("Enable VR gyroscope");

    const analyticsSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/spatial/AnalyticsWorkspace.tsx"),
      "utf8"
    );
    expect(analyticsSrc).toContain("ChartContainer");
    expect(analyticsSrc).toContain("ChartTooltipContent");
    expect(analyticsSrc).toContain("ChartLegendContent");
    expect(analyticsSrc).toContain("HoverCard");
    expect(analyticsSrc).toContain("surface-clarity");
    expect(analyticsSrc).not.toContain("<span>/v1 API</span>");

    const hubSubViewsSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/spatial/HubSubViews.tsx"),
      "utf8"
    );
    expect(hubSubViewsSrc).toContain("ThreeTierTruthRibbon");
    expect(hubSubViewsSrc).toContain("SuppliersView");
    expect(hubSubViewsSrc).toContain("TariffsView");
    expect(hubSubViewsSrc).toContain("RulingsView");
    expect(hubSubViewsSrc).toContain("LogisticsView");
    expect(hubSubViewsSrc).toContain("UploadsView");

    const vrSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/spatial/VRRoom360.tsx"),
      "utf8"
    );
    expect(vrSrc).toContain("Exit VR Lab");
    expect(vrSrc).toContain("#78D5E3");

    const workshopSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/spatial/Workshop.tsx"),
      "utf8"
    );
    expect(workshopSrc).toContain("Exit VR Lab");

    const serverIdxSrc = fs.readFileSync(
      path.resolve(process.cwd(), "server/index.ts"),
      "utf8"
    );
    expect(serverIdxSrc).toContain('app.get("/v1/benchmarks"');

    const dockerfileSrc = fs.readFileSync(
      path.resolve(process.cwd(), "Dockerfile"),
      "utf8"
    );
    expect(dockerfileSrc).toContain("BENCHMARK_REPORT.md");

    const hubViewsSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/spatial/HubSubViews.tsx"),
      "utf8"
    );
    expect(hubViewsSrc).toContain("DataBenchmarksView");
    expect(hubViewsSrc).toContain("/v1/benchmarks");

    const instrumentsSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/spatial/Instruments.tsx"),
      "utf8"
    );
    expect(instrumentsSrc).toContain("data-panel-tone");

    expect(appSrc).not.toContain("<ApiMcpShowcasePanel");
  });

  it("Studio 3D Industrial Silhouettes: renders all 8 Astra procedural hardware assemblies cleanly across all finishes", () => {
    const partNames = [
      "Carbon X-Frame Drone Airframe",
      "Quad Brushless Propulsion Rotor Array",
      "Agricultural Spray Tank & Nozzle Boom",
      "LiDAR Optical Gimbal Sensor",
      "High-Pressure Hydraulic Valve Manifold",
      "Robotic Harmonic Servo Actuator",
      "Grid-Tied Solar Inverter Power Module",
      "Precision qPCR Thermal Cycler Block",
    ];
    const syntheticComps: ComponentOriginItem[] = partNames.map((component, i) => ({
      id: `studio-part-${i}`,
      component,
      family: "custom",
      solids: [],
      shape: "frame",
      shareNote: "Studio verification assembly",
      whereToSource: "Shenzhen (China)",
      primaryOriginId: "cn",
      primaryOriginName: "China",
      alternateOriginId: "in",
      alternateOriginName: "India",
      primaryTariffPct: 10,
      alternateTariffPct: 0,
      primaryTransitDays: 14,
      alternateTransitDays: 3,
      primaryCostTier: "Baseline",
      alternateCostTier: "+5%",
      differenceSummary: "Studio verification part",
      tariffNote: "MFN duty",
      logisticsNote: "Standard lane",
      rawMaterials: [],
    }));

    const model = buildBlueprintModel("procedural", syntheticComps);
    expect(model.parts).toHaveLength(partNames.length);
    for (const part of model.parts) {
      expect(part.hitMeshes.length).toBeGreaterThan(0);
      for (const mesh of part.hitMeshes) {
        const pos = mesh.geometry.getAttribute("position");
        expect(pos).toBeDefined();
        expect(pos.count).toBeGreaterThan(12);
      }
      for (const style of finishes) {
        renderPart(part, style, null);
      }
    }
    model.dispose();
  });
});
