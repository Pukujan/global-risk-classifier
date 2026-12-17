import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { app } from "../server/index.js";
import { octoClient } from "../server/octoClient.js";
import * as prefetch from "../server/prefetchPipeline.js";
import { ingestLiveDiscoveryAsync, ingestRegulatoryRecord } from "../server/seedPipeline.js";
import { storage } from "../server/storage.js";
import * as verifiedPortals from "../server/verifiedPortals.js";

describe("Phase 1 Red-First Data Integrity Suite (R1-R7)", () => {
  let server: Server;
  let baseUrl = "";

  beforeAll(async () => {
    vi.spyOn(storage, "saveResearchRun").mockResolvedValue(undefined);
    vi.spyOn(storage, "recordBiEvent").mockResolvedValue(undefined);
    vi.spyOn(storage, "saveReviewItem").mockResolvedValue(undefined);
    vi.spyOn(storage, "upsertRegulatoryRecordInGraph").mockResolvedValue(undefined);
    await new Promise<void>((resolve) => {
      server = app.listen(0, "127.0.0.1", () => {
        const addr = server.address() as AddressInfo;
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    delete process.env.ADMIN_API_TOKEN;
    (prefetch as Record<string, unknown> & { clearDatasetManifests?: () => void }).clearDatasetManifests?.();
    (prefetch as Record<string, unknown> & { resetEltCaches?: () => void }).resetEltCaches?.();
    (prefetch as Record<string, unknown> & { initTestBaselineEltCaches?: () => void }).initTestBaselineEltCaches?.();
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => {
      server.close(() => resolve());
    });
  });

  it("R1: enforces temporal windowDays vs asOfDate and populates non-empty provenance on /v1/corridors/pulse", async () => {
    (prefetch as { resetEltCaches?: () => void }).resetEltCaches?.();
    prefetch.upsertEventCache([
      {
        eventId: "jan-red-sea-event",
        provider: "official_advisory",
        occurredAt: "2026-01-10T00:00:00.000Z",
        jurisdictionId: null,
        corridorId: "red_sea_suez",
        actorPrimary: "MARAD",
        actorTarget: "Red Sea Shipping",
        eventCategory: "port_blockade",
        verifiedTier: "official_notice",
        severityScore: 8.2,
        toneScore: -6.5,
        transitDeltaPct: -45,
        licenseTier: "public_domain",
        attributionText: "U.S. MARAD",
        sourceUrl: "https://www.maritime.dot.gov/msci-advisories/2026-001",
        ingestedAt: "2026-01-15T00:00:00.000Z",
      },
    ]);

    const roll30 = (
      prefetch.queryCorridorPulseRollup as (p: {
        target: string;
        windowDays?: 7 | 30;
        asOfDate?: string;
      }) => ReturnType<typeof prefetch.queryCorridorPulseRollup>
    )({
      target: "red_sea_suez",
      windowDays: 30,
      asOfDate: "2026-12-12",
    });

    expect(roll30.verifiedIncidentsCount).toBe(0);
    expect(roll30.verifiedMeanSeverity).toBeNull();

    prefetch.upsertEventCache([
      {
        eventId: "dec-red-sea-event",
        provider: "official_advisory",
        occurredAt: "2026-12-10T00:00:00.000Z",
        jurisdictionId: null,
        corridorId: "red_sea_suez",
        actorPrimary: "MARAD",
        actorTarget: "Red Sea Shipping",
        eventCategory: "port_blockade",
        verifiedTier: "official_notice",
        severityScore: 7.4,
        toneScore: -5.0,
        transitDeltaPct: null,
        licenseTier: "public_domain",
        attributionText: "U.S. MARAD",
        sourceUrl: "https://www.maritime.dot.gov/msci-advisories/2026-099",
        ingestedAt: "2026-12-10T00:00:00.000Z",
      },
    ]);

    const res = await fetch(
      `${baseUrl}/v1/corridors/pulse?target=red_sea_suez&windowDays=7&asOfDate=2026-12-12`
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      data: { verifiedIncidentsCount: number };
      provenance: Array<{ url: string }>;
    };
    expect(body.data.verifiedIncidentsCount).toBe(1);
    expect(body.provenance.length).toBeGreaterThan(0);
    expect(body.provenance.some((p) => p.url.includes("maritime.dot.gov"))).toBe(true);
  });

  it("R2: never emits false verified_clear for unverified sanctions coverage or non-zero (<20%) duty", async () => {
    (prefetch as { clearDatasetManifests?: () => void }).clearDatasetManifests?.();
    (prefetch as { resetEltCaches?: () => void }).resetEltCaches?.();
    prefetch.upsertTariffCache([
      {
        tariffId: "test-mfn-only-3-4",
        hs6Code: "850760",
        hs10Code: "8507.60.0030",
        originId: "kr",
        destinationId: "us",
        dutyLayer: "MFN_BASE",
        ratePct: 3.4,
        ftaProgram: null,
        rvcThresholdPct: null,
        substantialTransformationRequired: false,
        legalCitation: "USITC HTSUS 8507.60.00",
        sourceUrl: "https://hts.usitc.gov/?query=8507.60.00",
        licenseTier: "public_domain",
        attributionText: "USITC",
        validFrom: "2024-01-01",
        validTo: null,
        ingestedAt: "2026-12-12T00:00:00.000Z",
      },
    ]);

    const res = await fetch(`${baseUrl}/v1/routes/evaluate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        productName: "Industrial Battery Storage Unit",
        modality: "hardware",
        hs6Code: "850760",
        stops: [
          { id: "kr", role: "origin" },
          { id: "us", role: "sell" },
        ],
        suppliers: [{ name: "Unlisted Precision GmbH", countryId: "de" }],
        asOfDate: "2026-12-12",
      }),
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      data: {
        riskProfile: {
          pillars: {
            supplier_and_entity: { status: string };
            tariffs_and_origin: { status: string };
          };
        };
      };
      unknownGaps: string[];
    };

    expect(body.data.riskProfile.pillars.supplier_and_entity.status).toBe("unverified_coverage");
    expect(body.data.riskProfile.pillars.tariffs_and_origin.status).toBe("duty_applicable");
    expect(body.unknownGaps.some((g) => /sanction|manifest|coverage/i.test(g))).toBe(true);
  });

  it("R3: WAP gate rejects anti-bot pages and off-topic rules instead of defaulting to product_safety + hardware", async () => {
    const evaluateWapGate = (verifiedPortals as Record<string, unknown>).evaluateWapGate as
      | ((text: string, title?: string) => {
          accepted: boolean;
          quarantineReason: string | null;
          scoreDomain: string | null;
          modality: string | null;
        })
      | undefined;

    expect(typeof evaluateWapGate).toBe("function");

    const hfcText =
      "Environmental Protection Agency proposed rulemaking under the Clean Air Act AIM Act regarding hydrofluorocarbon HFC phasedown allowances for refrigeration and foam blowing agents across domestic HVAC facilities. ".repeat(
        4
      );
    const usVisitText =
      "Department of Homeland Security US-VISIT biometric enrollment program requiring digital fingerprints and photographs at ports of entry for international non-immigrant visitors entering under visa waiver rules. ".repeat(
        4
      );
    const botWallText =
      "Please verify that you're not a robot. JavaScript is disabled in your browser. Enable JavaScript and cookies to continue accessing eur-lex.europa.eu. Cloudflare Ray ID: 98ab1234. ".repeat(
        4
      );

    const rHfc = evaluateWapGate!(hfcText, "2021 EPA Hydrofluorocarbon Allowance Proposed Rule");
    const rVisit = evaluateWapGate!(usVisitText, "2008 DHS US-VISIT Biometric Enrollment");
    const rBot = evaluateWapGate!(botWallText, "EUR-Lex Access Verification");

    expect(rHfc.accepted).toBe(false);
    expect(rHfc.quarantineReason).toBe("quarantined_irrelevant");
    expect(rHfc.scoreDomain).toBeNull();
    expect(rHfc.modality).toBeNull();

    expect(rVisit.accepted).toBe(false);
    expect(rVisit.quarantineReason).toBe("quarantined_irrelevant");

    expect(rBot.accepted).toBe(false);
    expect(rBot.quarantineReason).toBe("bot_wall_or_thin_content");

    const upsertSpy = vi.spyOn(octoClient, "upsertGraph");
    const liveRes = await ingestLiveDiscoveryAsync({
      title: "2021 EPA Hydrofluorocarbon Allowance Proposed Rule",
      url: "https://www.federalregister.gov/documents/2021/test-hfc",
      fullText: hfcText,
      jurisdictionId: "us",
      jurisdictionName: "United States",
      publisher: "EPA",
      productType: "semiconductor",
    });
    expect(liveRes).toBeTruthy();
    expect((liveRes as { ingested?: boolean; valid: boolean }).valid).toBe(false);
    expect(upsertSpy).not.toHaveBeenCalled();
  });

  it("R4: enforces Quint Invariant 1 (never places unapproved ai_research RAG chunks or preview-* rows in activeRules)", async () => {
    vi.spyOn(octoClient, "hasApiKey", "get").mockReturnValue(true);
    vi.spyOn(octoClient, "queryRag").mockResolvedValue({
      ok: true,
      reranked: true,
      matches: [
        {
          documentId: "unapproved-ai-lead-1",
          title: "Unreviewed AI Blog Summary on Battery Rules",
          content: "UL 2271 applies to standalone batteries in NYC according to unreviewed AI extraction.",
          similarity: 0.91,
          rerankScore: 0.92,
          metadata: {
            jurisdictionId: "nyc",
            sourceUrl: "https://www.nyc.gov/example-lead",
          },
        },
      ],
    });

    const res = await fetch(`${baseUrl}/v1/regulations/search?q=battery&jurisdiction=nyc`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      data: {
        activeRules: Array<{ docId: string; perspective: string }>;
        unverifiedResearchLeads?: Array<{ docId: string; perspective: string }>;
      };
      unknownGaps: string[];
    };

    expect(body.data.activeRules.some((r) => r.perspective === "ai_research")).toBe(false);
    expect(body.data.activeRules.some((r) => r.docId.startsWith("rag-"))).toBe(false);
    expect(body.data.activeRules.some((r) => r.docId.startsWith("preview-"))).toBe(false);
    expect(body.data.unverifiedResearchLeads?.some((r) => r.docId === "rag-unapproved-ai-lead-1")).toBe(
      true
    );
  });

  it("R5: enforces 3-store write quorum (failed upsertGraph yields graphSynced=false and quorumMet=false)", async () => {
    vi.spyOn(octoClient, "upsertGraph").mockResolvedValue({ ok: false, data: null, error: "500" });
    vi.spyOn(octoClient, "recordEpistemic").mockResolvedValue({
      ok: true,
      data: { claim: { id: "c1" }, entity: { id: "e1" }, evidence: { id: "ev1" }, perspective: { id: "p1" } },
    });
    vi.spyOn(octoClient, "ingestRagDocument").mockResolvedValue({ ok: true, status: 200, data: {} });

    const res = await ingestRegulatoryRecord(
      {
        id: "test-quorum-ul2271",
        title: "NYC UL 2271 Safety Standard",
        kind: "active_law",
        jurisdictionId: "nyc",
        jurisdictionName: "New York City, NY, USA",
        jurisdictionLevel: "city_municipal",
        parentJurisdictionId: "nys",
        reviewedChecklist: true,
        appliesToProductTypes: ["replacement_battery"],
        requiredStandardCode: "UL 2271",
        salesChannels: ["online", "retail"],
        mandatory: true,
        effectiveDate: "2023-09-16",
        statusText: "Active",
        summary: "NYC Local Law 39 requires UL 2271 certification for standalone micromobility lithium-ion batteries.",
        nextAction: "Attach accredited UL 2271 certificate.",
        sourceTitle: "NYC Local Law 39",
        sourceUrl: "https://www.nyc.gov/site/dca/businesses/ul2271",
        publisher: "NYC DCWP",
        quote: "Powered mobility devices and storage batteries must be certified to UL 2271 or UL 2849.",
        perspective: "policy_owner",
      },
      {
        fullText:
          "New York City Local Law 39 of 2023 requires third-party UL 2271 certification for standalone lithium-ion storage batteries sold, leased, or distributed in New York City. ".repeat(
            4
          ),
      }
    );

    expect(res.graphSynced).toBe(false);
    expect((res as { quorumMet?: boolean }).quorumMet).toBe(false);
    expect((res as { failedStores?: string[] }).failedStores).toContain("graph");
  });

  it("R6: protects mutating admin routes with ADMIN_API_TOKEN auth", async () => {
    process.env.ADMIN_API_TOKEN = "test-admin-secret";
    const endpoints = [
      "/api/elt/run",
      "/api/pipeline/prefetch",
      "/api/ontology/promote/nonexistent",
      "/api/review-queue/nonexistent/decision",
    ];
    for (const ep of endpoints) {
      const noAuth = await fetch(`${baseUrl}${ep}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      expect([401, 403]).toContain(noAuth.status);

      const badAuth = await fetch(`${baseUrl}${ep}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer wrong-token",
        },
        body: "{}",
      });
      expect([401, 403]).toContain(badAuth.status);
    }
  });

  it("R7: derives causal propagation in POST /v1/routes/evaluate from octoClient.queryGraph and flags missing graph", async () => {
    const querySpy = vi
      .spyOn(octoClient, "queryGraph")
      .mockResolvedValue({ ok: false, rows: [], error: "graph_timeout" });

    const res = await fetch(`${baseUrl}/v1/routes/evaluate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        productName: "Standalone Lithium Battery Pack",
        modality: "hardware",
        hs6Code: "850760",
        stops: [
          { id: "cn", role: "origin" },
          { id: "us", role: "sell" },
        ],
        suppliers: [],
        asOfDate: "2026-12-12",
      }),
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { unknownGaps: string[] };
    expect(querySpy).toHaveBeenCalled();
    expect(body.unknownGaps).toContain("causal_graph_unavailable");
  });
});
