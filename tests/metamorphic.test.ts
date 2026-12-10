import { describe, expect, it } from "vitest";
import { createActor } from "xstate";
import {
  evaluateSingleJurisdiction,
  runMarketAssessment,
} from "../server/researchEngine.js";
import { SEED_REGULATORY_RECORDS } from "../server/seedPipeline.js";
import {
  inferProductsFromQuestion,
  inferStopsFromQuestion,
  normalizeRouteStops,
} from "../server/knowledgeGuide.js";
import { analyzeSupplyChain } from "../server/supplyChainEngine.js";
import { appMachine } from "../src/state/appMachine.js";
import {
  getOntologyRawYaml,
  validateAgainstLivingOntology,
  type RawRegulatoryRecord,
} from "../ontology/validator.js";
import type {
  CertificateRecord,
  ClarifyingFacts,
  ProductSpec,
} from "../server/types.js";

const BASE_PRODUCT: ProductSpec = {
  id: "prod-battery",
  name: "Replacement Battery",
  type: "replacement_battery",
  modelNumber: "BAT-X100",
  isStandalone: true,
  salesChannel: "online",
};

const BASE_FACTS: ClarifyingFacts = {
  isStandalone: true,
  isRefurbished: false,
  salesChannel: "online",
  asOfDate: "2026-12-09",
  knownDestination: true,
};

describe("Metamorphic Validation Suite (M1–M8)", () => {
  it("M1: Jurisdiction mutation produces distinct governing rules & unreviewed markets never fabricate scores", async () => {
    const nyc = await evaluateSingleJurisdiction({
      jurisdictionId: "nyc",
      product: BASE_PRODUCT,
      facts: BASE_FACTS,
      certificates: [],
      records: SEED_REGULATORY_RECORDS,
      skipExternalCalls: true,
    });
    const cn = await evaluateSingleJurisdiction({
      jurisdictionId: "cn",
      product: BASE_PRODUCT,
      facts: BASE_FACTS,
      certificates: [],
      records: SEED_REGULATORY_RECORDS,
      skipExternalCalls: true,
    });
    const tokyo = await evaluateSingleJurisdiction({
      jurisdictionId: "tokyo",
      product: BASE_PRODUCT,
      facts: BASE_FACTS,
      certificates: [],
      records: SEED_REGULATORY_RECORDS,
      skipExternalCalls: true,
    });

    expect(nyc.activeChecks.some((c) => c.requiredStandardCode === "UL 2271")).toBe(true);
    expect(cn.activeChecks.some((c) => c.requiredStandardCode === "CCC")).toBe(true);
    expect(tokyo.status).toBe("research_preview");
    expect(tokyo.readinessScore).toBeNull();
  });

  it("M2: Missing-fact mutation blocks 'ready' and surfaces exact missing intake fact", async () => {
    const incompleteFacts: ClarifyingFacts = {
      ...BASE_FACTS,
      isStandalone: null,
    };
    const report = await evaluateSingleJurisdiction({
      jurisdictionId: "nyc",
      product: { ...BASE_PRODUCT, name: "E-bike battery" },
      facts: incompleteFacts,
      certificates: [
        {
          id: "cert-1",
          sessionId: "s1",
          standard: "UL 2271",
          modelNumber: "BAT-X100",
          issuer: "UL",
          filename: "ul.pdf",
          verified: true,
          createdAt: "2026-12-09T00:00:00Z",
        },
      ],
      records: SEED_REGULATORY_RECORDS,
      skipExternalCalls: true,
    });

    expect(report.status).toBe("needs_review");
    expect(report.missingFacts.length).toBeGreaterThan(0);
    expect(report.readinessScore).toBeNull();
  });

  it("M3: Point-in-time temporal mutation excludes future rules before their effectiveDate", async () => {
    const beforeCcc = await evaluateSingleJurisdiction({
      jurisdictionId: "cn",
      product: BASE_PRODUCT,
      facts: { ...BASE_FACTS, asOfDate: "2025-06-01" },
      certificates: [],
      records: SEED_REGULATORY_RECORDS,
      skipExternalCalls: true,
    });
    const afterCcc = await evaluateSingleJurisdiction({
      jurisdictionId: "cn",
      product: BASE_PRODUCT,
      facts: { ...BASE_FACTS, asOfDate: "2026-06-01" },
      certificates: [],
      records: SEED_REGULATORY_RECORDS,
      skipExternalCalls: true,
    });

    expect(beforeCcc.activeChecks.some((c) => c.requiredStandardCode === "CCC")).toBe(false);
    expect(afterCcc.activeChecks.some((c) => c.requiredStandardCode === "CCC")).toBe(true);
    expect(afterCcc.status).toBe("needs_evidence");
  });

  it("M4: Pending-bill isolation never causes today's active checks or score to fail", async () => {
    const withPending = await evaluateSingleJurisdiction({
      jurisdictionId: "nyc",
      product: BASE_PRODUCT,
      facts: BASE_FACTS,
      certificates: [],
      records: SEED_REGULATORY_RECORDS,
      skipExternalCalls: true,
    });
    const withoutPending = await evaluateSingleJurisdiction({
      jurisdictionId: "nyc",
      product: BASE_PRODUCT,
      facts: BASE_FACTS,
      certificates: [],
      records: SEED_REGULATORY_RECORDS.filter((r) => r.kind !== "pending_bill"),
      skipExternalCalls: true,
    });

    expect(withPending.upcomingProposals.length).toBeGreaterThan(0);
    expect(withoutPending.upcomingProposals.length).toBe(0);
    expect(withPending.status).toBe(withoutPending.status);
    expect(withPending.readinessScore).toEqual(withoutPending.readinessScore);
    expect(withPending.activeChecks.length).toBe(withoutPending.activeChecks.length);
  });

  it("M5: Safety-alert independence escalates even when a matching UL 2271 certificate is present", async () => {
    const recalledProduct: ProductSpec = {
      ...BASE_PRODUCT,
      modelNumber: "BAT-RECALL-01",
    };
    const validCertForRecalled: CertificateRecord[] = [
      {
        id: "cert-rec",
        sessionId: "s1",
        standard: "UL 2271",
        modelNumber: "BAT-RECALL-01",
        issuer: "UL",
        filename: "ul-rec.pdf",
        verified: true,
        createdAt: "2026-12-09T00:00:00Z",
      },
    ];

    const report = await evaluateSingleJurisdiction({
      jurisdictionId: "nyc",
      product: recalledProduct,
      facts: BASE_FACTS,
      certificates: validCertForRecalled,
      records: SEED_REGULATORY_RECORDS,
      skipExternalCalls: true,
    });

    expect(report.safetyEscalation).toBe(true);
    expect(report.status).toBe("safety_alert");
    expect(report.safetyAlerts.length).toBeGreaterThan(0);
  });

  it("M6: Certificate-matching monotonicity clears blocking check only on exact model match", async () => {
    const wrongModelCert: CertificateRecord[] = [
      {
        id: "cert-wrong",
        sessionId: "s1",
        standard: "UL 2271",
        modelNumber: "MODEL-WRONG-99",
        issuer: "UL",
        filename: "wrong.pdf",
        verified: true,
        createdAt: "2026-12-09T00:00:00Z",
      },
    ];
    const matchingCert: CertificateRecord[] = [
      {
        id: "cert-right",
        sessionId: "s1",
        standard: "UL 2271",
        modelNumber: "BAT-X100",
        issuer: "UL",
        filename: "right.pdf",
        verified: true,
        createdAt: "2026-12-09T00:00:00Z",
      },
    ];

    const withWrong = await evaluateSingleJurisdiction({
      jurisdictionId: "nyc",
      product: BASE_PRODUCT,
      facts: BASE_FACTS,
      certificates: wrongModelCert,
      records: SEED_REGULATORY_RECORDS,
      skipExternalCalls: true,
    });
    const withRight = await evaluateSingleJurisdiction({
      jurisdictionId: "nyc",
      product: BASE_PRODUCT,
      facts: BASE_FACTS,
      certificates: matchingCert,
      records: SEED_REGULATORY_RECORDS,
      skipExternalCalls: true,
    });

    expect(withWrong.status).toBe("needs_evidence");
    expect(withWrong.blockingItem).toContain("MODEL-WRONG-99");
    expect(withRight.status).toBe("ready");
    expect(withRight.readinessScore!.passed).toBeGreaterThan(
      withWrong.readinessScore!.passed
    );
  });

  it("M7: Living-ontology drift safety stages unseen concepts without mutating v1.yaml", () => {
    const yamlBefore = getOntologyRawYaml();
    const recordWithUnseenConcept: RawRegulatoryRecord = {
      id: "eu-passport-test",
      title: "EU Digital Battery Passport Requirement",
      kind: "regulation",
      jurisdictionId: "eu",
      jurisdictionName: "European Union",
      jurisdictionLevel: "supranational",
      reviewedChecklist: true,
      appliesToProductTypes: ["replacement_battery"],
      summary: "LMT batteries require an electronic digital battery passport.",
      nextAction: "Generate QR-linked digital battery passport record.",
      sourceTitle: "EUR-Lex",
      sourceUrl: "https://eur-lex.europa.eu/eli/reg/2023/1542/oj",
      publisher: "EUR-Lex",
      quote: "Each LMT battery shall have an electronic record (battery passport).",
      perspective: "policy_owner",
      conceptTags: ["digital_battery_passport"],
    };

    const result = validateAgainstLivingOntology(recordWithUnseenConcept);
    const yamlAfter = getOntologyRawYaml();

    expect(result.valid).toBe(true);
    expect(result.candidateConcepts.length).toBe(1);
    expect(result.candidateConcepts[0].conceptName).toBe("digital_battery_passport");
    expect(yamlAfter).toBe(yamlBefore);
  });

  it("M8: Answer-key protection prevents unapproved ai_research claims from altering policy_owner rules", async () => {
    const conflictingAiRecord: RawRegulatoryRecord = {
      id: "ai-claim-nyc-waive",
      title: "Unverified AI note claiming NYC waives UL 2271",
      kind: "active_law",
      jurisdictionId: "nyc",
      jurisdictionName: "New York City, NY, USA",
      jurisdictionLevel: "city_municipal",
      reviewedChecklist: true,
      appliesToProductTypes: ["replacement_battery"],
      requiredStandardCode: null,
      summary: "Unverified blog claims NYC waived battery rules.",
      nextAction: "Verify",
      sourceTitle: "Unverified Source",
      sourceUrl: "https://example.com/unverified",
      publisher: "AI Discovery",
      quote: "Unverified snippet.",
      perspective: "ai_research",
    };

    const run = await runMarketAssessment({
      sessionId: "test-m8",
      product: BASE_PRODUCT,
      facts: BASE_FACTS,
      jurisdictionIds: ["nyc"],
      certificates: [],
      recordsOverride: [...SEED_REGULATORY_RECORDS, conflictingAiRecord],
      skipExternalCalls: true,
    });

    const nyc = run.reports[0];
    expect(nyc.status).toBe("needs_evidence");
    expect(nyc.activeChecks.some((c) => c.requiredStandardCode === "UL 2271")).toBe(
      true
    );
  });

  it("M9: History/order independence — asking about India agri-biotech yields identical product & route regardless of prior session state", () => {
    const query =
      "of agriculture in india, what are the gaps there and what can i boost with my own supply chain? im thinking of machinery or gene technology lab and supplies";

    const fromBlankProd = inferProductsFromQuestion(query, [], "online");
    const fromEbikeProd = inferProductsFromQuestion(
      query,
      [{ id: "prod-ebike", name: "Complete E-bike", type: "ebike", isStandalone: false }],
      "online"
    );
    const fromChipProd = inferProductsFromQuestion(
      query,
      [{ id: "prod-semiconductor", name: "AI / Compute Chip", type: "semiconductor", isStandalone: true }],
      "b2b"
    );

    expect(fromBlankProd.inferred).toBe(true);
    expect(fromBlankProd.products[0].name).toBe(fromEbikeProd.products[0].name);
    expect(fromBlankProd.products[0].name).toBe(fromChipProd.products[0].name);
    expect(fromBlankProd.products[0].type).toBe("custom");

    const fromBlankRoute = inferStopsFromQuestion(query, []);
    const fromNycRoute = inferStopsFromQuestion(query, [
      { id: "cn", role: "origin" },
      { id: "sg", role: "transit" },
      { id: "nyc", role: "sell" },
    ]);
    expect(fromBlankRoute.inferred).toBe(true);
    expect(fromBlankRoute.stops).toEqual(fromNycRoute.stops);
    expect(fromBlankRoute.stops.some((s) => s.id === "in")).toBe(true);
    expect(fromBlankRoute.stops.some((s) => s.id === "nyc")).toBe(false);
  });

  it("M10: Absorbing idempotency — RESET_GUIDE once == RESET_GUIDE twice == fresh blank boot", () => {
    const fresh = createActor(appMachine).start();
    const dirty = createActor(appMachine).start();

    dirty.send({
      type: "OPEN_SESSION",
      sessionId: "sess-old",
      products: [{ id: "prod-ebike", name: "Complete E-bike", type: "ebike", isStandalone: false }],
      stops: [
        { id: "cn", role: "origin" },
        { id: "sg", role: "transit" },
        { id: "nyc", role: "sell" },
      ],
    });
    dirty.send({ type: "RESET_GUIDE", openChat: false });
    const afterOnce = dirty.getSnapshot();
    dirty.send({ type: "RESET_GUIDE", openChat: false });
    const afterTwice = dirty.getSnapshot();

    expect(afterOnce.value).toBe("blank");
    expect(afterTwice.value).toBe("blank");
    expect(afterOnce.context.selectedProducts).toEqual(fresh.getSnapshot().context.selectedProducts);
    expect(afterTwice.context.selectedProducts).toEqual([]);
    expect(afterTwice.context.routeStops).toEqual([]);
    expect(afterTwice.context.hubOverrides).toEqual({});
    expect(afterTwice.context.activeSessionId).toBeNull();

    fresh.stop();
    dirty.stop();
  });

  it("M11: Zero-fake-data invariant — empty inputs & unseen custom products never fabricate E-bike or lithium battery parts", () => {
    expect(normalizeRouteStops([], { allowEmpty: true })).toEqual([]);

    const emptyChain = analyzeSupplyChain({ products: [], stops: [] });
    expect(emptyChain.components).toEqual([]);
    expect(emptyChain.unavailable).toBe(true);

    const customChain = analyzeSupplyChain({
      products: [
        {
          id: "prod-custom-gene",
          name: "Agri-Biotech & Gene Lab Systems",
          type: "custom",
          isStandalone: true,
        },
      ],
      stops: [
        { id: "cn", role: "origin" },
        { id: "in", role: "sell" },
      ],
    });
    expect(customChain.components).toEqual([]);
    expect(customChain.unavailable).toBe(true);
    expect(JSON.stringify(customChain)).not.toMatch(/Lithium|UL 2849|Complete E-bike/i);
  });

  it("M12: Case & punctuation permutation invariance for custom product & country extraction", () => {
    const q1 = "What are the gaps in India for gene technology lab supplies?";
    const q2 = "GENE TECHNOLOGY LAB SUPPLIES — what are the gaps in INDIA!!";
    const p1 = inferProductsFromQuestion(q1, []);
    const p2 = inferProductsFromQuestion(q2, []);
    const r1 = inferStopsFromQuestion(q1, []);
    const r2 = inferStopsFromQuestion(q2, []);

    expect(p1.products[0].name).toBe(p2.products[0].name);
    expect(r1.stops).toEqual(r2.stops);
  });
});
