import AdmZip from "adm-zip";
import { afterEach, describe, expect, it } from "vitest";
import {
  buildGoldenPacketZip,
  PUBLIC_GOLDEN_PACKETS,
  runGoldenVerificationSuite,
} from "../server/goldenBenchmark.js";
import { extractStructuredPdfFields, ingestUploadedFiles } from "../server/projectIngest.js";
import {
  fetchIndiaCbicTariffSchedule,
  parseEuTaricHeading,
} from "../server/feeds/tariffFeeds.js";
import {
  resetEltCaches,
  upsertEntityCache,
  upsertTariffCache,
} from "../server/prefetchPipeline.js";

afterEach(() => {
  resetEltCaches();
});

async function seedRealisticCachesForGoldenSuite() {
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
      tariffId: "seed-us-850760-cn-mfn",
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
      tariffId: "seed-us-850760-cn-s301",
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
  ]);

  upsertEntityCache([
    {
      entityId: "csl-huawei-1",
      canonicalName: "Huawei Technologies Co., Ltd. (Huawei)",
      normalizedTokens: "huawei technologies huawei",
      aliases: ["Huawei"],
      entityKind: "company",
      countryCode: "CN",
      listProgram: "BIS_ENTITY_LIST",
      restrictionEffect: "license_presumption_denial",
      parentEntityId: null,
      ownershipStakePct: null,
      sourceUrl: "https://www.trade.gov/consolidated-screening-list",
      licenseTier: "public_domain",
      attributionText: "Trade.gov CSL",
      validFrom: "2019-05-16",
      validTo: null,
      ingestedAt: nowIso,
    },
    {
      entityId: "csl-hisilicon-1",
      canonicalName: "HiSilicon Technologies Co., Ltd. (HiSilicon)",
      normalizedTokens: "hisilicon technologies hisilicon",
      aliases: ["HiSilicon"],
      entityKind: "company",
      countryCode: "CN",
      listProgram: "BIS_ENTITY_LIST",
      restrictionEffect: "license_presumption_denial",
      parentEntityId: "csl-huawei-1",
      ownershipStakePct: 100,
      sourceUrl: "https://www.trade.gov/consolidated-screening-list",
      licenseTier: "public_domain",
      attributionText: "Trade.gov CSL",
      validFrom: "2019-05-16",
      validTo: null,
      ingestedAt: nowIso,
    },
  ]);
}

describe("Golden Multi-File BOM, Point-in-Time Expiry & Sealed Hidden Holdout Suite", () => {
  it("parses quoted CSV and TSV BOM spreadsheets accurately", () => {
    const csv = [
      'Part Name,Origin Country,Supplier,HS Code,Part Number',
      '"Lithium-Ion Pack, 48V",CN,"Contemporary Amperex, Co.",850760,BAT-48V',
      'Smart Charger,VN,Delta Power Ltd,850440,CHG-12',
    ].join("\n");
    const csvParsed = extractStructuredPdfFields(csv, "bom.csv");
    expect(csvParsed.bomParts).toHaveLength(2);
    expect(csvParsed.bomParts[0]).toMatchObject({
      name: "Lithium-Ion Pack, 48V",
      originCountry: "CN",
      supplier: "Contemporary Amperex, Co.",
      hsCode: "850760",
      partNumber: "BAT-48V",
    });

    const tsv = [
      "Part Name\tOrigin Country\tSupplier\tHS Code",
      "Optical Analyzer\tJP\tShimadzu Corp\t902750",
    ].join("\n");
    const tsvParsed = extractStructuredPdfFields(tsv, "lab.tsv");
    expect(tsvParsed.bomParts).toHaveLength(1);
    expect(tsvParsed.bomParts[0]).toMatchObject({
      name: "Optical Analyzer",
      originCountry: "JP",
      supplier: "Shimadzu Corp",
      hsCode: "902750",
    });
  });

  it("builds valid downloadable ZIP archives for all 4 public packets and blocks unknown/hidden IDs", () => {
    expect(PUBLIC_GOLDEN_PACKETS).toHaveLength(4);
    for (const pkt of PUBLIC_GOLDEN_PACKETS) {
      const built = buildGoldenPacketZip(pkt.id);
      expect(built).toBeTruthy();
      expect(built!.filename).toBe(`${pkt.id}.zip`);
      const zip = new AdmZip(built!.buffer);
      const entryNames = zip.getEntries().map((e) => e.entryName);
      expect(entryNames).toContain("ANSWER_KEY.md");
      expect(entryNames.length).toBeGreaterThanOrEqual(3);
    }
    expect(buildGoldenPacketZip("H7")).toBeNull();
    expect(buildGoldenPacketZip("nonexistent-id")).toBeNull();
  });

  it("passes 100% across all 4 public multi-file packets and all 6 sealed hidden holdout tracks (H7–H12)", async () => {
    await seedRealisticCachesForGoldenSuite();
    const report = await runGoldenVerificationSuite();

    const failing = [
      ...report.publicPackets.flatMap((p) => p.checks.filter((c) => !c.passed)),
      ...report.hiddenHoldoutSummary.tracks.filter((t) => !t.allPassed),
    ];
    expect(failing, `Unexpected failing golden checks: ${JSON.stringify(failing, null, 2)}`).toEqual([]);

    expect(report.passRatePct).toBe(100);
    expect(report.publicPackets.every((p) => p.allPassed)).toBe(true);
    expect(report.hiddenHoldoutSummary.trackCount).toBe(6);
    expect(report.hiddenHoldoutSummary.passedTracks).toBe(6);
  });

  it("skips ANSWER_KEY.md in uploaded ZIPs, preserves quoted commas, and shows parts & alerts in fallback summaries", async () => {
    const sanctionsZip = buildGoldenPacketZip("sanctions-and-corrupt-pdf")!;
    const sanctionsRes = await ingestUploadedFiles({
      files: [
        {
          originalname: sanctionsZip.filename,
          mimetype: "application/zip",
          buffer: sanctionsZip.buffer,
          size: sanctionsZip.buffer.byteLength,
        },
      ],
      asOfDate: "2026-12-20",
      skipExternalCalls: true,
    });
    expect(sanctionsRes.filesProcessed.some((f) => /ANSWER_KEY\.md/i.test(f.name))).toBe(false);
    expect(sanctionsRes.extractedParts).toHaveLength(4);
    const radio = sanctionsRes.extractedParts.find((p) => p.name === "Radio Telemetry Module");
    expect(radio).toMatchObject({
      originCountry: "CN",
      supplier: "Huawei Technologies Co., Ltd.",
      hsCode: "851762",
      partNumber: "RF-5G",
    });
    expect(sanctionsRes.summaryMarkdown).toContain("6-Axis Robotic Arm");
    expect(sanctionsRes.summaryMarkdown).toContain("Huawei Technologies Co., Ltd.");
    expect(sanctionsRes.summaryMarkdown).toContain("851762");
    expect(sanctionsRes.summaryMarkdown).toContain("corrupt-cert.pdf");

    const trapZip = buildGoldenPacketZip("cert-trap-bitemporal")!;
    const trapRes = await ingestUploadedFiles({
      files: [
        {
          originalname: trapZip.filename,
          mimetype: "application/zip",
          buffer: trapZip.buffer,
          size: trapZip.buffer.byteLength,
        },
      ],
      asOfDate: "2026-12-20",
      skipExternalCalls: true,
    });
    expect(trapRes.filesProcessed.some((f) => /ANSWER_KEY\.md/i.test(f.name))).toBe(false);
    expect(trapRes.summaryMarkdown).toContain("UL 2271");
    expect(trapRes.summaryMarkdown).toContain("UL 2849");
    expect(trapRes.summaryMarkdown).toContain("BAT-X200");
    expect(trapRes.summaryMarkdown).toContain("WRONG-999");
    expect(trapRes.summaryMarkdown).toContain("ul2271-expired.pdf");
    expect(trapRes.summaryMarkdown).toMatch(/expired/i);
  });
});
