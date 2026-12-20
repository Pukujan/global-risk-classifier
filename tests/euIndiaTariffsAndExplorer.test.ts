import { describe, expect, it } from "vitest";
import {
  fetchIndiaCbicTariffSchedule,
  OFFICIAL_INDIA_CBIC_FIRST_SCHEDULE_CORE,
  parseEuTaricHeading,
} from "../server/feeds/tariffFeeds.js";
import {
  getTariffBridgeDirectory,
  queryEffectiveLaneTariffs,
  resetEltCaches,
  upsertTariffCache,
} from "../server/prefetchPipeline.js";
import { SEED_REGULATORY_RECORDS } from "../server/seedPipeline.js";
import { JURISDICTION_ATLAS } from "../server/catalog.js";

const EXPECTED_NEW_LAW_IDS = [
  "de-battg-elektrog-ear",
  "de-lksg-supply-chain",
  "de-awv-bafa-export",
  "fr-agec-repairability-index",
  "nl-nvwa-product-safety",
  "uk-psti-2022-cyber",
  "uk-reach-chemicals",
  "ca-bill-s211-forced-labor",
  "jp-jmoss-rohs",
  "jp-telec-giteki-radio",
  "kr-ecoas-rohs",
  "kr-msit-rra-emc",
  "tw-bsmi-commodity-inspection",
  "tw-ncc-rf-approval",
  "sg-cpsr-safety-mark",
  "sg-imda-telecom-reg",
  "cn-miit-srrc-rohs2",
  "cn-cac-pipl-dsl",
  "ae-tdra-type-approval",
  "sa-saso-rohs",
  "au-acma-rcm-eess",
  "br-inmetro-anatel-lgpd",
  "id-sni-djid-tkdn",
];

describe("EU TARIC & India CBIC tariff schedules + bridge directory", () => {
  it("parses EU TARIC heading leaf commodities with measure 103 MFN rates", () => {
    const sampleHeadingPayload = {
      data: { id: "h-8507", type: "heading" },
      included: [
        {
          id: "c-parent",
          type: "commodity",
          attributes: {
            leaf: false,
            goods_nomenclature_item_id: "8507600000",
            description: "Lithium-ion",
          },
          relationships: {
            overview_measures: { data: [] },
          },
        },
        {
          id: "c-leaf-1",
          type: "commodity",
          attributes: {
            leaf: true,
            goods_nomenclature_item_id: "8507600030",
            description: "Cylindrical lithium-ion accumulator or module",
          },
          relationships: {
            overview_measures: { data: [{ id: "m-1", type: "measure" }] },
          },
        },
        {
          id: "m-1",
          type: "measure",
          relationships: {
            measure_type: { data: { id: "103", type: "measure_type" } },
            duty_expression: { data: { id: "de-1", type: "duty_expression" } },
          },
        },
        {
          id: "de-1",
          type: "duty_expression",
          attributes: { base: "<span>2.70</span> %" },
        },
      ],
    };

    const parsed = parseEuTaricHeading(sampleHeadingPayload, "8507", "2026-12-20T00:00:00Z");
    expect(parsed).toHaveLength(1);
    expect(parsed[0]).toMatchObject({
      hs6Code: "850760",
      hs10Code: "8507600030",
      originId: "mfn",
      destinationId: "eu",
      dutyLayer: "MFN_BASE",
      ratePct: 2.7,
      licenseTier: "open_attribution",
    });
    expect(parsed[0].sourceUrl).toContain("/xi/commodities/8507600030");
  });

  it("emits verified India CBIC First Schedule BCD + 10% SWS + FTA duties", async () => {
    const res = await fetchIndiaCbicTariffSchedule({ archiveToDuckLake: false });
    expect(OFFICIAL_INDIA_CBIC_FIRST_SCHEDULE_CORE.length).toBeGreaterThanOrEqual(35);
    expect(res.tariffRows.length).toBeGreaterThanOrEqual(60);

    for (const hs6 of ["850760", "854143", "843231", "880622", "847950", "902789"]) {
      const mfn = res.tariffRows.find(
        (r) => r.hs6Code === hs6 && r.dutyLayer === "MFN_BASE" && r.destinationId === "in"
      );
      expect(mfn).toBeTruthy();
      expect(mfn?.legalCitation).toContain("India CBIC");
      expect(mfn?.sourceUrl).toBe("https://www.cbic.gov.in/");
    }

    const liIonSws = res.tariffRows.find(
      (r) => r.hs6Code === "850760" && r.dutyLayer === "AD_CVD" && r.originId === "mfn"
    );
    expect(liIonSws?.ratePct).toBe(2);
  });

  it("resolves EU Place-Tree inheritance, India BCD+SWS+FTA stacking, exact US precedence, and HS6 directory search", async () => {
    resetEltCaches();
    const nowIso = "2026-12-20T00:00:00Z";
    const euRows = parseEuTaricHeading(
      {
        included: [
          {
            id: "c-eu-850760",
            type: "commodity",
            attributes: {
              leaf: true,
              goods_nomenclature_item_id: "8507600030",
              description: "Lithium-ion accumulator",
            },
            relationships: {
              overview_measures: { data: [{ id: "m-eu-1", type: "measure" }] },
            },
          },
          {
            id: "m-eu-1",
            type: "measure",
            relationships: {
              measure_type: { data: { id: "103", type: "measure_type" } },
              duty_expression: { data: { id: "de-eu-1", type: "duty_expression" } },
            },
          },
          {
            id: "de-eu-1",
            type: "duty_expression",
            attributes: { base: "2.70 %" },
          },
        ],
      },
      "8507",
      nowIso
    );
    const inRes = await fetchIndiaCbicTariffSchedule({ archiveToDuckLake: false });
    upsertTariffCache([
      ...euRows,
      ...inRes.tariffRows,
      {
        tariffId: "test-us-850760-cn-mfn",
        hs6Code: "850760",
        hs10Code: "8507.60.00.30",
        originId: "cn",
        destinationId: "us",
        dutyLayer: "MFN_BASE",
        ratePct: 3.4,
        ftaProgram: null,
        rvcThresholdPct: null,
        substantialTransformationRequired: false,
        legalCitation: "USITC HTSUS 8507.60.00.30 (Lithium-ion batteries)",
        sourceUrl: "https://hts.usitc.gov/?query=8507.60.00.30",
        licenseTier: "public_domain",
        attributionText: "USITC",
        validFrom: "2026-01-01",
        validTo: null,
        ingestedAt: nowIso,
      },
      {
        tariffId: "test-us-850760-cn-s301",
        hs6Code: "850760",
        hs10Code: "8507.60.00.30",
        originId: "cn",
        destinationId: "us",
        dutyLayer: "SECTION_301",
        ratePct: 25,
        ftaProgram: null,
        rvcThresholdPct: null,
        substantialTransformationRequired: true,
        legalCitation: "HTSUS Ch. 99 U.S. Note 20 — Section 301",
        sourceUrl: "https://hts.usitc.gov/?query=9903.88.15",
        licenseTier: "public_domain",
        attributionText: "USITC",
        validFrom: "2026-01-01",
        validTo: null,
        ingestedAt: nowIso,
      },
      // Universal MFN row that should yield to exact-origin CN row for US
      {
        tariffId: "test-us-850760-mfn-shadow",
        hs6Code: "850760",
        hs10Code: "8507.60.00.30",
        originId: "mfn",
        destinationId: "us",
        dutyLayer: "MFN_BASE",
        ratePct: 99,
        ftaProgram: null,
        rvcThresholdPct: null,
        substantialTransformationRequired: false,
        legalCitation: "Shadow MFN",
        sourceUrl: "https://hts.usitc.gov/",
        licenseTier: "public_domain",
        attributionText: "USITC",
        validFrom: "2026-01-01",
        validTo: null,
        ingestedAt: nowIso,
      },
    ]);

    const cnDe = queryEffectiveLaneTariffs({
      hs6Code: "850760",
      originId: "cn",
      destinationId: "de",
      asOfDate: "2026-12-20",
    });
    expect(cnDe[0]?.stackedNonFtaPct).toBe(2.7);
    expect(cnDe[0]?.breakdown[0]?.legalCitation).toContain("inherited from EU");

    const usFr = queryEffectiveLaneTariffs({
      hs6Code: "850760",
      originId: "us",
      destinationId: "fr",
      asOfDate: "2026-12-20",
    });
    expect(usFr[0]?.stackedNonFtaPct).toBe(2.7);

    const cnIn = queryEffectiveLaneTariffs({
      hs6Code: "850760",
      originId: "cn",
      destinationId: "in",
      asOfDate: "2026-12-20",
    });
    expect(cnIn[0]?.stackedNonFtaPct).toBe(22);

    const jpIn = queryEffectiveLaneTariffs({
      hs6Code: "850760",
      originId: "jp",
      destinationId: "in",
      asOfDate: "2026-12-20",
    });
    expect(jpIn[0]?.stackedNonFtaPct).toBe(22);
    expect(jpIn[0]?.bestFtaPct).toBe(10);
    expect(jpIn[0]?.ftaProgram).toBe("India-Japan CEPA");

    const cnUs = queryEffectiveLaneTariffs({
      hs6Code: "850760",
      originId: "cn",
      destinationId: "us",
      asOfDate: "2026-12-20",
    });
    expect(cnUs[0]?.stackedNonFtaPct).toBe(28.4);

    // Bridge directory tests
    const dir850760 = getTariffBridgeDirectory({ q: "850760" });
    expect(dir850760.items[0]?.hs6Code).toBe("850760");
    expect(dir850760.items[0]?.destinations.map((d) => d.destinationId)).toEqual(
      expect.arrayContaining(["us", "eu", "in"])
    );

    const dirSolar = getTariffBridgeDirectory({ q: "solar", destinationId: "in" });
    expect(dirSolar.items.some((i) => i.hs6Code === "854143")).toBe(true);

    const dirRobot = getTariffBridgeDirectory({ q: "robot", destinationId: "in" });
    expect(dirRobot.items.some((i) => i.hs6Code === "847950")).toBe(true);

    resetEltCaches();
  });

  it("registers all 23 expanded verified country baseline laws with valid atlas markets and official HTTPS links", () => {
    const atlasIds = new Set(JURISDICTION_ATLAS.map((j) => j.id));
    for (const id of ["au", "br", "id"]) {
      expect(atlasIds.has(id)).toBe(true);
    }

    const byId = new Map(SEED_REGULATORY_RECORDS.map((r) => [r.id, r]));
    for (const id of EXPECTED_NEW_LAW_IDS) {
      const rec = byId.get(id);
      expect(rec, `Missing baseline law ${id}`).toBeTruthy();
      expect(rec?.sourceUrl.startsWith("https://")).toBe(true);
      expect(atlasIds.has(rec?.jurisdictionId ?? "")).toBe(true);
      expect(rec?.mandatory).toBe(false);
      expect(rec?.requiredStandardCode).toBeNull();
      expect(rec?.appliesToProductTypes).toEqual(["custom"]);
    }
  });
});
