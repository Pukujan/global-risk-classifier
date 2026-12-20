import fs from "node:fs";
import { execSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import {
  buildModularOntologySummary,
  evaluateCandidateForAutoPromotion,
} from "../server/ontologyPromotion.js";
import { parseImfPortWatchDailyHistory } from "../server/feeds/maritimeAndStatutes.js";
import { OFFICIAL_SOURCE_REGISTRY } from "../server/prefetchPipeline.js";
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
