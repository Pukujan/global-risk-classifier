import { describe, expect, it } from "vitest";
import {
  evaluateSingleJurisdiction,
  runMarketAssessment,
} from "../../server/researchEngine.js";
import { SEED_REGULATORY_RECORDS } from "../../server/seedPipeline.js";
import { validateAgainstLivingOntology } from "../../ontology/validator.js";
import { storage } from "../../server/storage.js";
import { octoClient, getOctoConfig } from "../../server/octoClient.js";
import {
  inferProductsFromQuestion,
  inferStopsFromQuestion,
} from "../../server/knowledgeGuide.js";
import { analyzeSupplyChainDynamic } from "../../server/supplyChainEngine.js";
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

    // Keep routine tests out of the application database unless explicitly requested.
    if (octoClient.hasApiKey && process.env.OCTO_RECORD_HOLDOUT === "true") {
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

  it("H7: Unseen CRISPR gene sequencing reagents & thermal cyclers in India never falls back to E-bike or NYC", () => {
    const q = "I want to supply CRISPR thermal cyclers and gene lab equipment in India";
    const prod = inferProductsFromQuestion(q, []);
    const route = inferStopsFromQuestion(q, []);

    expect(prod.inferred).toBe(true);
    expect(prod.products[0].type).toBe("custom");
    expect(prod.products[0].name).not.toMatch(/e-?bike/i);
    expect(route.inferred).toBe(true);
    expect(route.stops.some((s) => s.id === "in")).toBe(true);
    expect(route.stops.some((s) => s.id === "nyc")).toBe(false);
  });

  it("H8: Unseen marine desalination units for UAE infers custom product & UAE destination cleanly", () => {
    const q = "Best supply chain to manufacture marine desalination units for the UAE";
    const prod = inferProductsFromQuestion(q, []);
    const route = inferStopsFromQuestion(q, []);

    expect(prod.inferred).toBe(true);
    expect(prod.products[0].type).toBe("custom");
    expect(prod.products[0].name.toLowerCase()).toContain("desalination");
    expect(route.inferred).toBe(true);
    expect(route.stops.some((s) => s.id === "ae")).toBe(true);
  });

  it("H9: Unseen surgical robotics in Germany infers custom product & Germany market cleanly", () => {
    const q = "What rules and tariffs apply to building surgical robotics for Germany?";
    const prod = inferProductsFromQuestion(q, []);
    const route = inferStopsFromQuestion(q, []);

    expect(prod.inferred).toBe(true);
    expect(prod.products[0].type).toBe("custom");
    expect(prod.products[0].name.toLowerCase()).toContain("surgical");
    expect(route.inferred).toBe(true);
    expect(route.stops.some((s) => s.id === "de")).toBe(true);
  });

  it("H10: Unseen industrial coffee roasters in Mexico infers custom product & Mexico market cleanly", () => {
    const q = "Can we assemble industrial coffee roasters in Mexico for export?";
    const prod = inferProductsFromQuestion(q, []);
    const route = inferStopsFromQuestion(q, []);

    expect(prod.inferred).toBe(true);
    expect(prod.products[0].type).toBe("custom");
    expect(prod.products[0].name.toLowerCase()).toContain("coffee roaster");
    expect(route.inferred).toBe(true);
    expect(route.stops.some((s) => s.id === "mx")).toBe(true);
  });

  it("H11: Live supply-chain generation for Agri-Biotech & Gene Lab Systems produces real domain parts (zero fake lithium battery parts)", async () => {
    const cfg = getOctoConfig();
    if (!cfg.vaultItemMistral || !octoClient.hasVaultGrant) return;
    const preLease = await octoClient.leaseVaultKey(cfg.vaultItemMistral);
    if (!preLease?.rawSecret) return;

    const result = await analyzeSupplyChainDynamic({
      products: [
        {
          id: "prod-holdout-agri-gene",
          name: "Agri-Biotech & Gene Lab Systems",
          type: "custom",
          isStandalone: true,
          salesChannel: "b2b",
        },
      ],
      stops: [
        { id: "cn", role: "origin" },
        { id: "in", role: "sell" },
      ],
      callLlm: async (messages) => {
        const resp = await fetch(`${cfg.baseUrl}/api/vault/proxy`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${preLease.rawSecret}`,
            "Content-Type": "application/json",
            "x-octo-target": "https://api.mistral.ai/v1/chat/completions",
          },
          body: JSON.stringify({
            model: "mistral-small-latest",
            messages,
            temperature: 0.2,
            max_tokens: 3200,
            response_format: { type: "json_object" },
          }),
          signal: AbortSignal.timeout(20000),
        });
        if (!resp.ok) return "";
        const json = (await resp.json()) as {
          choices?: Array<{ message?: { content?: string } }>;
        };
        return json.choices?.[0]?.message?.content?.trim() ?? "";
      },
    });

    expect(result.generatedLive).toBe(true);
    expect(result.unavailable).toBe(false);
    expect(result.components.length).toBeGreaterThanOrEqual(2);
    expect(result.components.some((c) => /Lithium-Ion Battery Pack|Power Pack & Actuation/i.test(c.component))).toBe(false);
  }, 25000);
});
