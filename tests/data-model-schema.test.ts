import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
  V1_MCP_TOOL_DEFINITIONS,
  filterByLicensePolicy,
  isCommercialCleanTier,
  normalizeEntityTokens,
  type LicenseTier,
} from "../server/dataModel.js";
import {
  DUCKLAKE_SCHEMA_DDL,
  DUCKLAKE_SCHEMA_VERSION,
  buildDuckLakeMaintenanceSql,
} from "../server/ducklakeSchema.js";
import {
  GRAPH_V2_EDGE_RELATIONS,
  GRAPH_V2_VERTEX_TYPES,
  projectSanctionedEntityToGraph,
  projectTariffRuleToGraph,
} from "../server/graphProjectors.js";
import {
  VERIFIED_JURISDICTION_PORTALS,
  buildVerifiedLiveSearchQuery,
  extractMultiDomainMetadata,
  getScoreBenchmarkMarkets,
  matchVerifiedOfficialUrl,
} from "../server/verifiedPortals.js";
import {
  queryCorridorPulseRollup,
  queryEffectiveLaneTariffs,
  screenEntitiesLocally,
} from "../server/prefetchPipeline.js";
import { storage } from "../server/storage.js";
import { app } from "../server/index.js";
import {
  SCORE_DOMAIN_META,
  VALID_SCORE_DOMAINS,
  validateWorkspaceSearch,
} from "../src/routeUtils.js";
import { appMachine } from "../src/state/appMachine.js";
import { createActor } from "xstate";

const buildUrl = (scheme: string, host: string, path: string): string =>
  [scheme, "://", host, path].join("");

describe("Milestone 4 — Canonical Data Model, DuckLake DDL, SCORE Portals & /v1 API + MCP Contracts", () => {
  it("matches all 22 SCOREalytics benchmark jurisdictions and 33 total verified portals with official URL validation", () => {
    expect(VERIFIED_JURISDICTION_PORTALS).toHaveLength(33);
    expect(getScoreBenchmarkMarkets()).toHaveLength(22);

    const usitcCheck = matchVerifiedOfficialUrl(buildUrl("https", "hts.usitc.gov", "/?query=8507.60.00"));
    expect(usitcCheck.verified).toBe(true);
    expect(usitcCheck.portal?.jurisdictionId).toBe("us");

    const eurLexCheck = matchVerifiedOfficialUrl(buildUrl("https", "eur-lex.europa.eu", "/eli/reg/2023/1542/oj"));
    expect(eurLexCheck.verified).toBe(true);
    expect(eurLexCheck.portal?.jurisdictionId).toBe("eu");

    const blogCheck = matchVerifiedOfficialUrl(buildUrl("https", "random-seo-blog.invalid", "/tariffs"));
    expect(blogCheck.verified).toBe(false);
  });

  it("buildVerifiedLiveSearchQuery preserves caller question tokens (Servo Controller, Section 232) and never injects hardcoded lithium-ion battery terms", () => {
    const built = buildVerifiedLiveSearchQuery({
      question: "How does Section 232 affect industrial Servo Controller imports from Japan?",
      products: [
        {
          id: "prod-robot-arm",
          name: "6-Axis Industrial Robot Arm",
          type: "custom",
          salesChannel: "b2b",
        },
      ],
      stops: [
        { id: "jp", role: "origin" },
        { id: "us", role: "sell" },
      ],
      includeSiteFilter: true,
    });

    expect(built.searchQuery).toMatch(/Section 232/i);
    expect(built.searchQuery).toMatch(/Servo/i);
    expect(built.searchQuery).toContain("site:");
    expect(built.searchQuery.toLowerCase()).not.toContain("lithium-ion");
    expect(built.searchQuery.toLowerCase()).not.toContain("battery");
  });

  it("enforces two-lane commercial-clean vs non-commercial R&D license filtering", () => {
    const sampleRows: Array<{ id: string; licenseTier: LicenseTier }> = [
      { id: "usitc", licenseTier: "public_domain" },
      { id: "eurlex", licenseTier: "open_attribution" },
      { id: "portwatch", licenseTier: "non_commercial" },
    ];

    expect(isCommercialCleanTier("public_domain")).toBe(true);
    expect(isCommercialCleanTier("open_attribution")).toBe(true);
    expect(isCommercialCleanTier("non_commercial")).toBe(false);

    expect(filterByLicensePolicy(sampleRows, false).map((r) => r.id)).toEqual([
      "usitc",
      "eurlex",
    ]);
    expect(filterByLicensePolicy(sampleRows, true).map((r) => r.id)).toEqual([
      "usitc",
      "eurlex",
      "portwatch",
    ]);

    const cleanPanama = queryCorridorPulseRollup({
      target: "panama_canal",
      windowDays: 30,
      asOfDate: "2026-01-20",
      includeNonCommercial: false,
    });
    expect(cleanPanama.verifiedIncidentsCount).toBe(0);
    expect(cleanPanama.portwatchTransitDeltaPct).toBeNull();

    const rdPanama = queryCorridorPulseRollup({
      target: "panama_canal",
      windowDays: 30,
      asOfDate: "2026-01-20",
      includeNonCommercial: true,
    });
    expect(rdPanama.verifiedIncidentsCount).toBe(1);
    expect(rdPanama.portwatchTransitDeltaPct).toBe(-14.2);
    expect(rdPanama.licenseTier).toBe("non_commercial");
  });

  it("extractMultiDomainMetadata classifies COINS Act VC NPRMs, EU AI Act, Section 232, and retains up to 10,000 clean chars", () => {
    const coinsMeta = extractMultiDomainMetadata(
      "Notice of Proposed Rulemaking under 31 CFR Part 850 and the COINS Act expanding Treasury Outbound Investment Security Program venture capital notifications for AI and quantum semiconductors.",
      "Treasury OISP COINS Act Proposed Rule"
    );
    expect(coinsMeta.scoreDomain).toBe("corporate_governance_pe_vc");
    expect(coinsMeta.modality).toBe("venture_capital");
    expect(coinsMeta.inferredKind).toBe("pending_bill");
    expect(coinsMeta.standards).toContain("TREASURY-OISP-850");

    const aiMeta = extractMultiDomainMetadata(
      "Final Rule implementing EU AI Act Regulation (EU) 2024/1689 obligations for general-purpose AI model weights and systemic risk evaluations.",
      "Regulation (EU) 2024/1689 GPAI Enforcement"
    );
    expect(aiMeta.scoreDomain).toBe("cybersecurity_ai_privacy");
    expect(aiMeta.modality).toBe("ai_model");
    expect(aiMeta.standards).toContain("EU-AI-ACT-2024-1689");

    const longBody = `${"Section 232 tariff proclamation on steel and derivative robotics assemblies. ".repeat(200)}`;
    const tariffMeta = extractMultiDomainMetadata(longBody, "Section 232 Derivative Tariffs");
    expect(tariffMeta.scoreDomain).toBe("customs_tariffs");
    expect(tariffMeta.cleanPassage.length).toBeGreaterThan(3_000);
    expect(tariffMeta.cleanPassage.length).toBeLessThanOrEqual(10_000);
  });

  it("screens restricted entities with FollowTheMoney token normalization + >=50% parent ownership contagion and stacks lane tariffs", () => {
    expect(normalizeEntityTokens("HiSilicon Technologies Co., Ltd.")).toBe(
      "hisilicon technologies"
    );

    const hits = screenEntitiesLocally({ name: "HiSilicon Technologies Limited" });
    expect(hits.length).toBeGreaterThanOrEqual(1);
    expect(hits[0].canonicalName).toContain("HiSilicon");
    expect(hits[0].inheritedViaOwnershipContagion).toBe(true);
    expect(hits[0].parentEntityName).toBe("Huawei Technologies Co., Ltd.");
    expect(hits[0].effectiveProgram).toBe("BIS_ENTITY_LIST");

    const cnUsBattery = queryEffectiveLaneTariffs({
      originId: "cn",
      destinationId: "us",
      hs6Code: "850760",
      asOfDate: "2026-12-01",
    });
    expect(cnUsBattery).toHaveLength(1);
    expect(cnUsBattery[0].stackedNonFtaPct).toBe(28.4);

    const mxUsRobot = queryEffectiveLaneTariffs({
      originId: "mx",
      destinationId: "us",
      hs6Code: "847950",
      asOfDate: "2026-12-01",
    });
    expect(mxUsRobot).toHaveLength(1);
    expect(mxUsRobot[0].bestFtaPct).toBe(0);
    expect(mxUsRobot[0].ftaProgram).toBe("USMCA");
    expect(mxUsRobot[0].requiredRvcPct).toBe(60);
  });

  it("validates DuckLake ZSTD DDL, compaction maintenance SQL, and Graph v2 causal projectors without touching ontology/v1.yaml", () => {
    expect(DUCKLAKE_SCHEMA_VERSION).toBeTruthy();
    expect(DUCKLAKE_SCHEMA_DDL.join("\n")).toMatch(/zstd/i);
    expect(buildDuckLakeMaintenanceSql("octo_lake", 30).join("\n")).toMatch(/merge_adjacent_files|expire_snapshots/i);

    expect(GRAPH_V2_VERTEX_TYPES.length).toBe(15);
    expect(Object.keys(GRAPH_V2_EDGE_RELATIONS).length).toBe(17);

    const tariffGraph = projectTariffRuleToGraph({
      tariffId: "test-s301",
      hs6Code: "847950",
      hs10Code: "8479.50.0000",
      originId: "cn",
      destinationId: "us",
      dutyLayer: "SECTION_301",
      ratePct: 25,
      ftaProgram: null,
      rvcThresholdPct: null,
      substantialTransformationRequired: true,
      legalCitation: "HTSUS 9903.88.01",
      sourceUrl: buildUrl("https", "hts.usitc.gov", "/?query=8479.50.00"),
      licenseTier: "public_domain",
      attributionText: "USITC",
      validFrom: "2024-01-01",
      validTo: null,
      ingestedAt: "2026-01-15T00:00:00.000Z",
    });
    expect(tariffGraph.nodes.length).toBeGreaterThan(0);
    expect(tariffGraph.edges.length).toBeGreaterThan(0);

    const entityGraph = projectSanctionedEntityToGraph({
      entityId: "csl-hisilicon-sub",
      canonicalName: "HiSilicon Technologies Co., Ltd.",
      normalizedTokens: "hisilicon technologies",
      aliases: ["HiSilicon"],
      entityKind: "company",
      countryCode: "cn",
      listProgram: "BIS_ENTITY_LIST",
      restrictionEffect: "license_presumption_denial",
      parentEntityId: "csl-huawei-tech",
      ownershipStakePct: 100,
      sourceUrl: buildUrl("https", "www.trade.gov", "/consolidated-screening-list"),
      licenseTier: "public_domain",
      attributionText: "Trade.gov CSL",
      validFrom: "2019-05-16",
      validTo: null,
      ingestedAt: "2026-01-15T00:00:00.000Z",
    });
    expect(entityGraph.edges.some((e) => e.type === "OWNED_BY")).toBe(true);
  });

  describe("Live /v1/* Open Data REST Endpoints & /v1/mcp JSON-RPC 2.0 Server", () => {
    let server: Server;
    let baseUrl = "";

    beforeAll(async () => {
      // Exercise live HTTP and retrieval without creating orphan runs or review items.
      vi.spyOn(storage, "saveResearchRun").mockResolvedValue(undefined);
      vi.spyOn(storage, "recordBiEvent").mockResolvedValue(undefined);
      vi.spyOn(storage, "saveReviewItem").mockResolvedValue(undefined);
      await new Promise<void>((resolve) => {
        server = app.listen(0, "127.0.0.1", () => {
          const addr = server.address() as AddressInfo;
          baseUrl = buildUrl("http", "127.0.0.1", `:${addr.port}`).replace("/:", ":");
          resolve();
        });
      });
    });

    afterAll(async () => {
      vi.restoreAllMocks();
      await new Promise<void>((resolve) => {
        server.close(() => resolve());
      });
    });

    it("serves GET /v1/openapi.json with 33 jurisdictions, 22 SCORE benchmark markets, and 5 MCP tools", async () => {
      const res = await fetch(`${baseUrl}/v1/openapi.json`);
      expect(res.status).toBe(200);
      const spec = (await res.json()) as {
        openapi: string;
        "x-coverage": {
          jurisdictionsTotal: number;
          scoreBenchmarkMarkets: number;
          mcpToolsCount: number;
        };
        paths: Record<string, unknown>;
      };
      expect(spec.openapi).toBe("3.1.0");
      expect(spec["x-coverage"].jurisdictionsTotal).toBe(33);
      expect(spec["x-coverage"].scoreBenchmarkMarkets).toBe(22);
      expect(spec["x-coverage"].mcpToolsCount).toBe(V1_MCP_TOOL_DEFINITIONS.length);
      expect(Object.keys(spec.paths)).toEqual(
        expect.arrayContaining([
          "/v1/regulations/search",
          "/v1/tariffs/lookup",
          "/v1/entities/screen",
          "/v1/corridors/pulse",
          "/v1/routes/evaluate",
          "/v1/mcp",
        ])
      );
    });

    it("serves GET /v1/regulations/search with pending_bill strictly isolated from activeRules", async () => {
      const res = await fetch(
        `${baseUrl}/v1/regulations/search?q=battery&jurisdiction=nyc`
      );
      expect(res.status).toBe(200);
      const env = (await res.json()) as {
        schemaVersion: string;
        data: {
          activeRules: Array<{ docId: string }>;
          pendingProposals: Array<{ docId: string }>;
        };
      };
      expect(env.schemaVersion).toBe("v1.0.0");
      expect(
        env.data.activeRules.some((r) => r.docId === "nyc-ul2271-storage-battery")
      ).toBe(true);
      expect(
        env.data.activeRules.some((r) => r.docId === "nyc-int-1189-2026-pending")
      ).toBe(false);
      expect(
        env.data.pendingProposals.some(
          (p) => p.docId === "nyc-int-1189-2026-pending"
        )
      ).toBe(true);
    });

    it("serves GET /v1/tariffs/lookup, GET /v1/entities/screen, GET /v1/corridors/pulse, and POST /v1/routes/evaluate", async () => {
      const tariffRes = await fetch(
        `${baseUrl}/v1/tariffs/lookup?origin=cn&destination=us&hsCode=850760`
      );
      expect(tariffRes.status).toBe(200);
      const tariffEnv = (await tariffRes.json()) as {
        data: { tariffs: Array<{ stackedNonFtaPct: number }> };
      };
      expect(tariffEnv.data.tariffs[0]?.stackedNonFtaPct).toBe(28.4);

      const screenRes = await fetch(
        `${baseUrl}/v1/entities/screen?name=HiSilicon`
      );
      expect(screenRes.status).toBe(200);
      const screenEnv = (await screenRes.json()) as {
        data: { hits: Array<{ inheritedViaOwnershipContagion: boolean }> };
      };
      expect(screenEnv.data.hits[0]?.inheritedViaOwnershipContagion).toBe(true);

      const pulseRes = await fetch(
        `${baseUrl}/v1/corridors/pulse?target=red_sea_suez&windowDays=30&asOfDate=2026-01-20`
      );
      expect(pulseRes.status).toBe(200);
      const pulseEnv = (await pulseRes.json()) as {
        data: { verifiedIncidentsCount: number; verifiedMeanSeverity: number };
      };
      expect(pulseEnv.data.verifiedIncidentsCount).toBeGreaterThanOrEqual(1);
      expect(pulseEnv.data.verifiedMeanSeverity).toBeGreaterThan(7);

      const evalRes = await fetch(`${baseUrl}/v1/routes/evaluate`, {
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
          suppliers: [{ name: "HiSilicon Technologies", countryId: "cn" }],
          asOfDate: "2026-12-09",
        }),
      });
      expect(evalRes.status).toBe(200);
      const evalEnv = (await evalRes.json()) as {
        data: {
          riskProfile: {
            scopeVersion: string;
            pillars: Record<string, { status: string; headlineValue: string }>;
            whatAffectsWhat: Array<{ triggerNodeType: string }>;
          };
        };
      };
      expect(evalEnv.data.riskProfile.scopeVersion).toBe("grc-5pillar-v1");
      expect(evalEnv.data.riskProfile.pillars.tariffs_and_origin.headlineValue).toContain(
        "28.4%"
      );
      expect(evalEnv.data.riskProfile.pillars.supplier_and_entity.status).toBe(
        "safety_or_sanction_block"
      );
      expect(
        evalEnv.data.riskProfile.whatAffectsWhat.map((p) => p.triggerNodeType)
      ).toEqual(expect.arrayContaining(["TariffRule", "SanctionedEntity"]));
    });

    it("serves POST /v1/mcp JSON-RPC 2.0 initialize, tools/list, and tools/call across MCP tools", async () => {
      const initRes = await fetch(`${baseUrl}/v1/mcp`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize" }),
      });
      expect(initRes.status).toBe(200);
      const initJson = (await initRes.json()) as {
        result: { serverInfo: { name: string } };
      };
      expect(initJson.result.serverInfo.name).toBe(
        "global-risk-classifier-mcp"
      );

      const listRes = await fetch(`${baseUrl}/v1/mcp`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/list" }),
      });
      const listJson = (await listRes.json()) as {
        result: { tools: Array<{ name: string }> };
      };
      expect(listJson.result.tools.map((t) => t.name)).toEqual([
        "search_regulations",
        "lookup_route_tariffs",
        "screen_restricted_party",
        "get_corridor_pulse",
        "evaluate_global_risk",
      ]);

      const callRes = await fetch(`${baseUrl}/v1/mcp`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 3,
          method: "tools/call",
          params: {
            name: "lookup_route_tariffs",
            arguments: { origin: "mx", destination: "us", hsCode: "847950" },
          },
        }),
      });
      expect(callRes.status).toBe(200);
      const callJson = (await callRes.json()) as {
        result: {
          structuredContent: {
            data: { tariffs: Array<{ ftaProgram: string; bestFtaPct: number }> };
          };
        };
      };
      expect(
        callJson.result.structuredContent.data.tariffs[0]?.ftaProgram
      ).toBe("USMCA");
      expect(
        callJson.result.structuredContent.data.tariffs[0]?.bestFtaPct
      ).toBe(0);
    });
  });

  describe("Milestone 5 — 3D Showcase URL-Synced 7-Domain Filter & /v1 API Drawer State", () => {
    it("exposes all 7 SCORE domains with Live Wedge badge on customs_tariffs and validates URL search params cleanly", () => {
      expect(VALID_SCORE_DOMAINS).toHaveLength(7);
      expect(SCORE_DOMAIN_META).toHaveLength(7);
      const customsMeta = SCORE_DOMAIN_META.find((d) => d.id === "customs_tariffs");
      expect(customsMeta?.wedgeBadge).toBe("Live Wedge");

      expect(validateWorkspaceSearch({})).toEqual({});
      expect(validateWorkspaceSearch({ domain: "customs_tariffs" })).toEqual({
        domain: "customs_tariffs",
      });
      expect(
        validateWorkspaceSearch({
          session: "sess-123",
          domain: "cybersecurity_ai_privacy",
        })
      ).toEqual({
        session: "sess-123",
        domain: "cybersecurity_ai_privacy",
      });
      expect(validateWorkspaceSearch({ domain: "not_a_real_domain" })).toEqual({});
    });

    it("toggles activePanel 'api' cleanly in XState appMachine without mutating blank initial context", () => {
      const actor = createActor(appMachine);
      actor.start();
      expect(actor.getSnapshot().context.activePanel).toBe("none");
      expect(actor.getSnapshot().context.selectedProducts).toEqual([]);
      expect(actor.getSnapshot().context.routeStops).toEqual([]);

      actor.send({ type: "TOGGLE_PANEL", panel: "api" });
      expect(actor.getSnapshot().context.activePanel).toBe("api");

      actor.send({ type: "TOGGLE_PANEL", panel: "api" });
      expect(actor.getSnapshot().context.activePanel).toBe("none");
      actor.stop();
    });
  });
});
