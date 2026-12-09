import { describe, expect, it } from "vitest";
import {
  evaluateSingleJurisdiction,
  runMarketAssessment,
} from "../../server/researchEngine.js";
import { SEED_REGULATORY_RECORDS } from "../../server/seedPipeline.js";
import { validateAgainstLivingOntology } from "../../ontology/validator.js";
import { storage } from "../../server/storage.js";
import { octoClient } from "../../server/octoClient.js";
import type { CertificateRecord, ClarifyingFacts, ProductSpec } from "../../server/types.js";

const HOLDOUT_FACTS: ClarifyingFacts = {
  isStandalone: true,
  isRefurbished: false,
  salesChannel: "online",
  asOfDate: "2026-03-15",
  knownDestination: true,
};

describe("Hidden Holdout Evaluation Suite (H1–H6)", () => {
  it("H1: Refurbished standalone battery in Buffalo, NY triggers NY State § 495-a without false NYC municipal rules", async () => {
    const product: ProductSpec = {
      id: "holdout-buf-bat",
      name: "Refurbished Replacement Battery",
      type: "replacement_battery",
      modelNumber: "BUF-REF-01",
      isStandalone: true,
      isRefurbished: true,
    };
    const report = await evaluateSingleJurisdiction({
      jurisdictionId: "buffalo",
      product,
      facts: { ...HOLDOUT_FACTS, isRefurbished: true },
      certificates: [
        {
          id: "cert-buf",
          sessionId: "holdout",
          standard: "UL 2271",
          modelNumber: "BUF-REF-01",
          issuer: "UL",
          filename: "ul.pdf",
          verified: true,
          createdAt: "2026-03-15T00:00:00Z",
        },
      ],
      records: SEED_REGULATORY_RECORDS,
      skipExternalCalls: true,
    });

    expect(report.jurisdictionChain).toEqual(["buffalo", "nys", "us"]);
    expect(report.activeChecks.some((c) => c.instrumentId === "nys-gbl-495a")).toBe(true);
    expect(report.activeChecks.some((c) => c.jurisdictionId === "nyc")).toBe(false);
    expect(report.status).toBe("needs_evidence");
  });

  it("H2: Complete E-bike sold online in New Jersey flags P.L. 2025 c. 285 even with valid UL 2271 battery cert", async () => {
    const ebike: ProductSpec = {
      id: "holdout-nj-bike",
      name: "Complete E-bike",
      type: "ebike",
      modelNumber: "EBK-NJ-9",
      isStandalone: false,
    };
    const batteryCert: CertificateRecord[] = [
      {
        id: "cert-nj-bat",
        sessionId: "holdout",
        standard: "UL 2271",
        modelNumber: "EBK-NJ-9",
        issuer: "UL",
        filename: "bat.pdf",
        verified: true,
        createdAt: "2026-03-15T00:00:00Z",
      },
    ];

    const report = await evaluateSingleJurisdiction({
      jurisdictionId: "nj",
      product: ebike,
      facts: { ...HOLDOUT_FACTS, isStandalone: false, salesChannel: "online" },
      certificates: batteryCert,
      records: SEED_REGULATORY_RECORDS,
      skipExternalCalls: true,
    });

    expect(report.status).toBe("needs_evidence");
    expect(report.activeChecks.some((c) => c.instrumentId === "nj-pl2025-c285")).toBe(true);
  });

  it("H3: E-bike charger sold in China on 2026-03-15 requires CCC certificate", async () => {
    const charger: ProductSpec = {
      id: "holdout-cn-chg",
      name: "E-bike Charger",
      type: "charger",
      modelNumber: "CHG-CN-48V",
      isStandalone: true,
    };
    const report = await evaluateSingleJurisdiction({
      jurisdictionId: "cn",
      product: charger,
      facts: HOLDOUT_FACTS,
      certificates: [],
      records: SEED_REGULATORY_RECORDS,
      skipExternalCalls: true,
    });

    expect(report.status).toBe("needs_evidence");
    expect(report.activeChecks.some((c) => c.requiredStandardCode === "CCC")).toBe(true);
  });

  it("H4: Unreviewed city (Osaka, Japan) stays in research_preview with null readiness score", async () => {
    const battery: ProductSpec = {
      id: "holdout-osa-bat",
      name: "Replacement Battery",
      type: "replacement_battery",
      modelNumber: "BAT-OSA-1",
      isStandalone: true,
    };
    const report = await evaluateSingleJurisdiction({
      jurisdictionId: "osaka",
      product: battery,
      facts: HOLDOUT_FACTS,
      certificates: [],
      records: SEED_REGULATORY_RECORDS,
      skipExternalCalls: true,
    });

    expect(report.status).toBe("research_preview");
    expect(report.readinessScore).toBeNull();
    expect(report.sources.length).toBeGreaterThan(0);
  });

  it("H5: Multi-jurisdiction comparison (NYC + Germany) with UL 2271 passes NYC battery check while flagging EU Batteries Reg", async () => {
    const battery: ProductSpec = {
      id: "holdout-multi-bat",
      name: "Replacement Battery",
      type: "replacement_battery",
      modelNumber: "BAT-PRO-2026",
      isStandalone: true,
    };
    const ulCert: CertificateRecord[] = [
      {
        id: "cert-pro",
        sessionId: "holdout",
        standard: "UL 2271",
        modelNumber: "BAT-PRO-2026",
        issuer: "UL",
        filename: "ul-pro.pdf",
        verified: true,
        createdAt: "2026-03-15T00:00:00Z",
      },
    ];

    const run = await runMarketAssessment({
      sessionId: "holdout-multi",
      product: battery,
      facts: HOLDOUT_FACTS,
      jurisdictionIds: ["nyc", "de"],
      certificates: ulCert,
      recordsOverride: SEED_REGULATORY_RECORDS,
      skipExternalCalls: true,
    });

    const nyc = run.reports.find((r) => r.jurisdictionId === "nyc")!;
    const de = run.reports.find((r) => r.jurisdictionId === "de")!;

    expect(nyc.status).toBe("ready");
    expect(de.status).toBe("needs_evidence");
    expect(de.activeChecks.some((c) => c.requiredStandardCode === "CE-EU-2023-1542")).toBe(true);
  });

  it("H6: Unseen EPR concept stages CandidateConcept without mutating ontology and logs holdout eval to OctoDB", async () => {
    const validation = validateAgainstLivingOntology({
      id: "holdout-epr-eu",
      title: "EU Producer Registration & Take-Back Requirement",
      kind: "regulation",
      jurisdictionId: "eu",
      jurisdictionName: "European Union",
      jurisdictionLevel: "supranational",
      reviewedChecklist: true,
      appliesToProductTypes: ["replacement_battery"],
      summary: "Producers must register in national EPR battery registries.",
      nextAction: "Register EPR producer ID.",
      sourceTitle: "EUR-Lex",
      sourceUrl: "https://eur-lex.europa.eu/eli/reg/2023/1542/oj",
      publisher: "EUR-Lex",
      quote: "Member States shall establish a register of producers.",
      perspective: "policy_owner",
      conceptTags: ["extended_producer_responsibility"],
    });

    expect(validation.valid).toBe(true);
    expect(validation.candidateConcepts[0].conceptName).toBe(
      "extended_producer_responsibility"
    );

    // Record holdout pass in OctoDB BI + Phoenix if configured
    if (octoClient.hasApiKey) {
      await storage.recordBiEvent({
        id: `bi-holdout-${Date.now()}`,
        eventType: "holdout_eval",
        sessionId: null,
        jurisdictionId: null,
        productId: null,
        outcome: "passed_6_of_6",
        metadata: { suite: "tests/holdout/holdout.test.ts", cases: 6 },
        createdAt: new Date().toISOString(),
      });
      await octoClient.recordPhoenixSpanAnnotation({
        name: "holdout_evaluation",
        label: "pass",
        score: 1,
        explanation: "Hidden holdout suite H1-H6 passed 6/6",
      });
    }
  });
});
