import fs from "node:fs";
import { execSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import {
  buildModularOntologySummary,
  evaluateCandidateForAutoPromotion,
  isNoisyGenericConcept,
} from "../server/ontologyPromotion.js";
import { parseImfPortWatchDailyHistory } from "../server/feeds/maritimeAndStatutes.js";
import {
  getTariffBridgeStats,
  OFFICIAL_SOURCE_REGISTRY,
  queryEffectiveLaneTariffs,
} from "../server/prefetchPipeline.js";
import {
  getJurisdictionHierarchyLadders,
  resolveJurisdictionChain,
} from "../server/catalog.js";
import {
  projectJurisdictionHierarchyToGraph,
  projectTariffRuleToGraph,
} from "../server/graphProjectors.js";
import type { ReviewQueueItem } from "../server/types.js";

function makeCandidate(overrides: Partial<ReviewQueueItem> & { conceptName: string; sourceUrl: string }): ReviewQueueItem {
  return {
    id: overrides.id ?? `cand-tag-${overrides.conceptName}-${overrides.jurisdictionId ?? "us"}`,
    itemType: "ontology_candidate",
    jurisdictionId: overrides.jurisdictionId ?? "us",
    title: overrides.title ?? `Proposed ontology concept: ${overrides.conceptName}`,
    payload: {
      conceptName: overrides.conceptName,
      sourceUrl: overrides.sourceUrl,
      ...(overrides.payload ?? {}),
    },
    status: overrides.status ?? "pending",
    reviewerRole: overrides.reviewerRole ?? null,
    decisionNote: overrides.decisionNote ?? null,
    createdAt: "2026-12-19T00:00:00.000Z",
    resolvedAt: overrides.resolvedAt ?? null,
  };
}

describe("confidence-gated ontology auto-promotion", () => {
  it("auto-promotes vetted multi-domain concepts backed by verified official portals", () => {
    const bis = makeCandidate({
      conceptName: "export_controls",
      jurisdictionId: "us",
      sourceUrl: "https://www.bis.gov/",
    });
    const eu = makeCandidate({
      conceptName: "machinery_safety",
      jurisdictionId: "eu",
      sourceUrl: "https://eur-lex.europa.eu/eli/reg/2023/1230/oj",
    });
    const india = makeCandidate({
      conceptName: "bis_crs",
      jurisdictionId: "in",
      sourceUrl: "https://www.bis.gov.in/",
    });

    for (const cand of [bis, eu, india]) {
      const verdict = evaluateCandidateForAutoPromotion(cand, [bis, eu, india]);
      expect(verdict.promote).toBe(true);
      expect(verdict.confidence).toBeGreaterThanOrEqual(0.9);
    }
  });

  it("auto-promotes novel concepts only when corroborated across >= 2 distinct official URLs", () => {
    const c1 = makeCandidate({
      id: "cand-tag-rare_earth_quota-cn",
      conceptName: "rare_earth_quota",
      jurisdictionId: "cn",
      sourceUrl: "https://www.samr.gov.cn/",
    });
    const c2 = makeCandidate({
      id: "cand-tag-rare_earth_quota-eu",
      conceptName: "rare_earth_quota",
      jurisdictionId: "eu",
      sourceUrl: "https://eur-lex.europa.eu/eli/reg/2021/821/oj",
    });

    expect(evaluateCandidateForAutoPromotion(c1, [c1]).promote).toBe(false);
    expect(evaluateCandidateForAutoPromotion(c1, [c1, c2]).promote).toBe(true);
    expect(evaluateCandidateForAutoPromotion(c1, [c1, c2]).confidence).toBeGreaterThanOrEqual(0.9);
  });

  it("rejects unverified domains and builds modular geography + domain summary", () => {
    const unverified = makeCandidate({
      conceptName: "export_controls",
      sourceUrl: "https://random-blog.example.com/article",
    });
    expect(evaluateCandidateForAutoPromotion(unverified, [unverified]).promote).toBe(false);

    const autoApproved = makeCandidate({
      conceptName: "dual_use_control",
      jurisdictionId: "eu",
      sourceUrl: "https://eur-lex.europa.eu/eli/reg/2021/821/oj",
      status: "approved",
      reviewerRole: "auto_verified_gate",
    });
    const summary = buildModularOntologySummary([unverified, autoApproved], "1.0.0");
    expect(summary.coreSchemaVersion).toBe("1.0.0");
    expect(summary.autoPromotedCount).toBe(1);
    expect(summary.pendingCount).toBe(1);
    expect(summary.geographies.some((g) => g.jurisdictionId === "eu")).toBe(true);
    expect(summary.domainPacks.some((p) => p.domain === "export_controls")).toBe(true);
  });
});

describe("IMF PortWatch daily historical series & leak-free labels", () => {
  it("computes daily rolling YoY deltas and leaves the latest 30 days unlabeled", () => {
    const startMs = Date.parse("2024-01-01T00:00:00.000Z");
    const features = [];
    // Build 550 consecutive daily observations: normal year 1, -25% drop across recent 60 days
    for (let d = 0; d < 550; d += 1) {
      const dateMs = startMs + d * 86_400_000;
      const nTotal = d >= 490 ? 75 : 100;
      features.push({
        attributes: {
          portid: "chokepoint5",
          portname: "Malacca Strait",
          date: dateMs,
          n_total: nTotal,
        },
      });
    }

    const history = parseImfPortWatchDailyHistory(features, {
      windowDays: 30,
      historyDays: 180,
      disruptionThresholdPct: -15,
    });
    const malacca = history.strait_of_malacca;
    expect(malacca).toBeDefined();
    expect(malacca.length).toBeGreaterThanOrEqual(120);

    // Latest 30 days MUST have no forward label (zero lookahead leakage)
    for (const tail of malacca.slice(-30)) {
      expect(tail.disruptionOccurredNext30d).toBeUndefined();
    }

    // Earlier matured days should have boolean labels
    const labeled = malacca.filter((o) => typeof o.disruptionOccurredNext30d === "boolean");
    expect(labeled.length).toBeGreaterThanOrEqual(90);
    expect(labeled.some((o) => o.disruptionOccurredNext30d === true)).toBe(true);
    expect(labeled.some((o) => o.disruptionOccurredNext30d === false)).toBe(true);
  });
});

describe("multi-industry living ontology feeds & core schema protection", () => {
  it("expands OFFICIAL_SOURCE_REGISTRY across US, EU, India, UK, Japan, and China", () => {
    expect(OFFICIAL_SOURCE_REGISTRY.length).toBeGreaterThanOrEqual(12);
    const jurisdictions = new Set(OFFICIAL_SOURCE_REGISTRY.map((s) => s.jurisdictionId));
    for (const jId of ["us", "eu", "in", "london", "jp", "cn"]) {
      expect(jurisdictions.has(jId), `missing feed for ${jId}`).toBe(true);
    }
    const cpsc = OFFICIAL_SOURCE_REGISTRY.find((s) => s.id === "src-us-cpsc-api");
    expect(cpsc?.url).not.toContain("ProductName=battery");
  });

  it("keeps core ontology/v1.yaml untouched", () => {
    expect(fs.existsSync("ontology/v1.yaml")).toBe(true);
    const diff = execSync("git diff -- ontology/v1.yaml", { encoding: "utf8" }).trim();
    expect(diff).toBe("");
  });
});

describe("Living Ontology noise filtering, Place-Tree inheritance & HS6 bridges", () => {
  it("blocks generic administrative labels even with multiple verified official URLs", () => {
    const noisyLabels = ["federal", "national", "municipal", "law", "multi"];
    const pool = noisyLabels.flatMap((label) => [
      makeCandidate({
        id: `cand-jlevel-${label}-1`,
        conceptName: label,
        jurisdictionId: "us",
        sourceUrl: "https://www.federalregister.gov/",
      }),
      makeCandidate({
        id: `cand-jlevel-${label}-2`,
        conceptName: label,
        jurisdictionId: "eu",
        sourceUrl: "https://eur-lex.europa.eu/eli/reg/2023/1230/oj",
      }),
    ]);

    for (const cand of pool) {
      expect(isNoisyGenericConcept(String(cand.payload?.conceptName))).toBe(true);
      const verdict = evaluateCandidateForAutoPromotion(cand, pool);
      expect(verdict.promote).toBe(false);
    }

    const cleanApproved = makeCandidate({
      conceptName: "export_controls",
      jurisdictionId: "us",
      sourceUrl: "https://www.bis.gov/",
      status: "approved",
      reviewerRole: "auto_verified_gate",
    });
    const dupApproved = makeCandidate({
      id: "cand-tag-export_controls-us-dup",
      conceptName: "export_controls",
      jurisdictionId: "us",
      sourceUrl: "https://www.bis.gov/",
      status: "approved",
      reviewerRole: "auto_verified_gate",
    });

    const summary = buildModularOntologySummary(
      [...pool, cleanApproved, dupApproved],
      "1.0.0",
      {
        jurisdictionHierarchy: getJurisdictionHierarchyLadders(),
        bridgedHs6Count: 4,
        activeTariffLanesCount: 6,
      }
    );
    expect(summary.autoPromotedCount).toBe(1);
    expect(summary.pendingCount).toBe(0);
    expect(summary.bridgedHs6Count).toBe(4);
    expect(summary.jurisdictionHierarchy?.some((l) => l.parentId === "us")).toBe(true);
  });

  it("resolves Place-Tree inheritance chains cleanly while keeping unreviewed Japan nodes isolated", () => {
    expect(resolveJurisdictionChain("nyc")).toEqual(["nyc", "nys", "us"]);
    expect(resolveJurisdictionChain("london")).toEqual(["london", "uk"]);
    expect(resolveJurisdictionChain("de")).toEqual(["de", "eu"]);
    expect(resolveJurisdictionChain("toronto")).toEqual(["toronto", "ca_country"]);
    expect(resolveJurisdictionChain("tokyo")).toEqual(["tokyo"]);
    expect(resolveJurisdictionChain("osaka")).toEqual(["osaka"]);
  });

  it("inherits official tariffs upward through the Place Tree (NYC -> US, London -> UK, DE -> EU)", () => {
    const nycBattery = queryEffectiveLaneTariffs({
      originId: "cn",
      destinationId: "nyc",
      hs6Code: "850760",
    });
    expect(nycBattery.length).toBeGreaterThanOrEqual(1);
    expect(nycBattery[0].stackedNonFtaPct).toBeCloseTo(28.4, 1);
    expect(nycBattery[0].breakdown[0].legalCitation).toContain("inherited from US");

    const londonBattery = queryEffectiveLaneTariffs({
      originId: "cn",
      destinationId: "london",
      hs6Code: "850760",
    });
    expect(londonBattery.length).toBeGreaterThanOrEqual(1);
    expect(londonBattery[0].stackedNonFtaPct).toBeCloseTo(2.0, 1);
    expect(londonBattery[0].breakdown[0].legalCitation).toContain("inherited from UK");

    const deEbike = queryEffectiveLaneTariffs({
      originId: "vn",
      destinationId: "de",
      hs6Code: "871160",
    });
    expect(deEbike.length).toBeGreaterThanOrEqual(1);
    expect(deEbike[0].bestFtaPct).toBe(0);
    expect(deEbike[0].ftaProgram).toBe("EVFTA");

    expect(getTariffBridgeStats().bridgedHs6Count).toBeGreaterThanOrEqual(3);
  });

  it("projects PART_OF Place-Tree edges and HS6 GOVERNED_BY_TARIFF bridges into the graph", () => {
    const hierarchy = projectJurisdictionHierarchyToGraph();
    const edgeKeys = new Set(
      hierarchy.edges.map((e) => `${e.type}:${e.fromKey}->${e.toKey}`)
    );
    expect(edgeKeys.has("PART_OF:nyc->nys")).toBe(true);
    expect(edgeKeys.has("PART_OF:nys->us")).toBe(true);
    expect(edgeKeys.has("PART_OF:de->eu")).toBe(true);
    expect(edgeKeys.has("PART_OF:london->uk")).toBe(true);
    expect(edgeKeys.has("PART_OF:tokyo->jp_unreviewed")).toBe(false);

    const tariffBridge = projectTariffRuleToGraph({
      tariffId: "test-850760-cn-us",
      hs6Code: "850760",
      hs10Code: "8507.60.0020",
      originId: "cn",
      destinationId: "us",
      dutyLayer: "MFN_BASE",
      ratePct: 3.4,
      ftaProgram: null,
      rvcThresholdPct: null,
      substantialTransformationRequired: false,
      legalCitation: "USITC HTS 8507.60",
      sourceUrl: "https://hts.usitc.gov/",
      licenseTier: "public_domain",
      attributionText: "USITC",
      validFrom: "2024-01-01",
      validTo: null,
      ingestedAt: "2026-12-19T00:00:00.000Z",
    });
    expect(
      tariffBridge.edges.some(
        (e) =>
          e.type === "GOVERNED_BY_TARIFF" &&
          e.fromKey === "hs6:850760" &&
          e.toKey === "test-850760-cn-us"
      )
    ).toBe(true);
  });
});
