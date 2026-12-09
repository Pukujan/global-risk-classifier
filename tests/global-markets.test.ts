import { describe, expect, it } from "vitest";
import { runMarketAssessment } from "../server/researchEngine.js";
import { SEED_REGULATORY_RECORDS } from "../server/seedPipeline.js";
import type { CertificateRecord, ClarifyingFacts, ProductSpec } from "../server/types.js";

const BATTERY_PRODUCT: ProductSpec = {
  id: "prod-battery",
  name: "Replacement Battery",
  type: "replacement_battery",
  modelNumber: "BAT-X100",
  isStandalone: true,
};

const SEMI_PRODUCT: ProductSpec = {
  id: "prod-semiconductor",
  name: "AI / Advanced Semiconductor Chip",
  type: "semiconductor",
  modelNumber: "CHIP-H200-ADV",
  isStandalone: true,
};

const FACTS_2026: ClarifyingFacts = {
  isStandalone: true,
  isRefurbished: false,
  salesChannel: "online",
  asOfDate: "2026-12-09",
  knownDestination: true,
};

describe("Global Battery & Semiconductor Cross-Region Comparison", () => {
  it("Battery (BAT-X100) with UL 2271 + UN 38.3 clears US markets (NYC, CA, TX) while flagging Asia, EU, and Middle East country-specific standards", async () => {
    const certs: CertificateRecord[] = [
      {
        id: "cert-ul",
        sessionId: "cmp",
        standard: "UL 2271",
        modelNumber: "BAT-X100",
        issuer: "UL",
        filename: "ul2271.pdf",
        verified: true,
        createdAt: "2026-12-09T00:00:00Z",
      },
      {
        id: "cert-un",
        sessionId: "cmp",
        standard: "UN 38.3",
        modelNumber: "BAT-X100",
        issuer: "Lab",
        filename: "un383.pdf",
        verified: true,
        createdAt: "2026-12-09T00:00:00Z",
      },
    ];

    const run = await runMarketAssessment({
      sessionId: "cmp-bat",
      product: BATTERY_PRODUCT,
      facts: FACTS_2026,
      jurisdictionIds: ["nyc", "ca", "tx", "cn", "kr", "jp", "de", "fr", "ae", "sa"],
      certificates: certs,
      recordsOverride: SEED_REGULATORY_RECORDS,
      skipExternalCalls: true,
    });

    const byId = new Map(run.reports.map((r) => [r.jurisdictionId, r]));
    expect(byId.get("nyc")?.status).toBe("ready");
    expect(byId.get("ca")?.status).toBe("ready");
    expect(byId.get("tx")?.status).toBe("ready");

    expect(byId.get("cn")?.status).toBe("needs_evidence");
    expect(byId.get("kr")?.status).toBe("needs_evidence");
    expect(byId.get("jp")?.status).toBe("needs_evidence");
    expect(byId.get("de")?.status).toBe("needs_evidence");
    expect(byId.get("fr")?.status).toBe("needs_evidence");
    expect(byId.get("ae")?.status).toBe("needs_evidence");
    expect(byId.get("sa")?.status).toBe("needs_evidence");
  });

  it("Semiconductor (CHIP-H200-ADV) isolates export-control licenses cleanly across US, Asia, EU, and Middle East", async () => {
    const run = await runMarketAssessment({
      sessionId: "cmp-semi",
      product: SEMI_PRODUCT,
      facts: { ...FACTS_2026, salesChannel: "b2b" },
      jurisdictionIds: ["ca", "cn", "tw", "kr", "jp", "sg", "nl", "de", "ae", "sa"],
      certificates: [],
      recordsOverride: SEED_REGULATORY_RECORDS,
      skipExternalCalls: true,
    });

    const byId = new Map(run.reports.map((r) => [r.jurisdictionId, r]));
    expect(byId.get("ca")?.activeChecks.some((c) => c.requiredStandardCode === "BIS-ECCN-LICENSE")).toBe(true);
    expect(byId.get("nl")?.activeChecks.some((c) => c.requiredStandardCode === "NL-CDI-LICENSE")).toBe(true);
    expect(byId.get("nl")?.activeChecks.some((c) => c.requiredStandardCode === "EU-DUALUSE-2021-821")).toBe(true);
    expect(byId.get("tw")?.activeChecks.some((c) => c.requiredStandardCode === "TW-SHTC-PERMIT")).toBe(true);
    expect(byId.get("sg")?.activeChecks.some((c) => c.requiredStandardCode === "SG-STGC-PERMIT")).toBe(true);
    expect(byId.get("ae")?.activeChecks.some((c) => c.requiredStandardCode === "UAE-EOCN-BIS-LICENSE")).toBe(true);
    expect(byId.get("sa")?.activeChecks.some((c) => c.requiredStandardCode === "SA-CST-BIS-LICENSE")).toBe(true);
  });
});
