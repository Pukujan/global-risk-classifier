import AdmZip from "adm-zip";
import { afterEach, describe, expect, it } from "vitest";
import {
  buildGoldenPacketZip,
  buildMultiPagePdf,
  PUBLIC_GOLDEN_PACKETS,
  runGoldenVerificationSuite,
} from "../server/goldenBenchmark.js";
import {
  clearSessionDocuments,
  extractStructuredPdfFields,
  ingestUploadedFiles,
  retrieveRelevantSessionChunks,
} from "../server/projectIngest.js";
import { buildXlsxBuffer, parseXlsxBuffer } from "../server/xlsxParser.js";
import {
  buildEntitySearchIndex,
  screenEntityPool,
} from "../server/feeds/entityResolution.js";
import type { SilverSanctionedEntity } from "../server/dataModel.js";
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

  it("builds valid downloadable ZIP archives for all 5 public packets and blocks unknown/hidden IDs", () => {
    expect(PUBLIC_GOLDEN_PACKETS).toHaveLength(5);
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

  it("round-trips multi-sheet Excel (.xlsx) workbooks with sparse columns, numbers, and XML entities", () => {
    const buf = buildXlsxBuffer([
      {
        name: "Electronics",
        rows: [
          ["Part Number", "Part Name", "Supplier", "Origin", "HS Code", "Qty", "Notes"],
          ["MCU-1", 'Chip "Pro" & <Sensor>', "Bosch & Co.", "", "854231", 12, "Sparse origin cell"],
        ],
      },
      {
        name: "Mechanical",
        rows: [
          ["Part Number", "Part Name", "Qty"],
          ["FRM-9", "Carbon Frame", 2],
        ],
      },
    ]);
    const parsed = parseXlsxBuffer(buf);
    expect(parsed).toHaveLength(2);
    expect(parsed[0].name).toBe("Electronics");
    expect(parsed[0].rows[1]).toEqual([
      "MCU-1",
      'Chip "Pro" & <Sensor>',
      "Bosch & Co.",
      "",
      "854231",
      "12",
      "Sparse origin cell",
    ]);
    expect(parsed[1].name).toBe("Mechanical");
    expect(parsed[1].rows[1]).toEqual(["FRM-9", "Carbon Frame", "2"]);
  });

  it("passes 100% across all 5 public multi-file packets and all 6 sealed hidden holdout tracks (H7–H12)", async () => {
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
      destinationCountry: "us",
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
      destinationCountry: "us",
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

  it("ingests the full-scale 85-part Excel BOM and 6-page PDF dossier without truncation or cross-page bleed", async () => {
    await seedRealisticCachesForGoldenSuite();
    const fullZip = buildGoldenPacketZip("full-scale-drone-bom-dossier")!;
    const res = await ingestUploadedFiles({
      files: [
        {
          originalname: fullZip.filename,
          mimetype: "application/zip",
          buffer: fullZip.buffer,
          size: fullZip.buffer.byteLength,
        },
      ],
      asOfDate: "2026-12-20",
      destinationCountry: "us",
      skipExternalCalls: true,
    });

    expect(res.filesProcessed.some((f) => /ANSWER_KEY\.md/i.test(f.name))).toBe(false);
    const xlsxMeta = res.filesProcessed.find((f) => f.name === "agri-drone-master-bom.xlsx");
    const pdfMeta = res.filesProcessed.find((f) => f.name === "compliance-dossier-multipage.pdf");
    expect(xlsxMeta).toMatchObject({ status: "read", sheetCount: 2, rowCount: 85 });
    expect(pdfMeta).toMatchObject({ status: "read", pageCount: 6 });

    expect(res.extractedParts).toHaveLength(85);
    const row54 = res.extractedParts.find((p) => p.rowNumber === 54);
    const row78 = res.extractedParts.find((p) => p.rowNumber === 78);
    expect(row54).toMatchObject({
      name: "5G Telemetry Modem",
      partNumber: "RF-5G-MOD",
      sourceSheet: "Propulsion_Chassis_Payload",
      supplier: "Huawei Technologies Co., Ltd.",
      sanctionsVerdict: "confirmed_match",
    });
    expect(row78).toMatchObject({
      name: "Edge Vision Co-Processor",
      partNumber: "AI-NPU-910",
      sourceSheet: "Propulsion_Chassis_Payload",
      supplier: "HiSilicon",
      sanctionsVerdict: "confirmed_match",
    });
    expect(res.bomScreeningSummary?.sanctionsHitsCount).toBe(2);
    expect(res.bomScreeningSummary?.confirmedSanctionsHitsCount).toBe(2);
    expect(res.bomScreeningSummary?.reviewSanctionsHitsCount).toBe(0);
    expect(res.bomScreeningSummary?.dutyDestination).toBe("US");
    expect(res.bomScreeningSummary?.dutiesMatchedCount).toBeGreaterThanOrEqual(1);
    expect(res.bomScreeningSummary?.highDutyPartsCount).toBeGreaterThanOrEqual(1);
    const cnBatteryPack = res.extractedParts.find((p) => p.partNumber === "PACK-AS-22AH");
    expect(cnBatteryPack?.dutyPct).toBeCloseTo(28.4, 1);
    expect(res.gapsAndRisks.some((g) => /row 54/i.test(g) && /huawei/i.test(g))).toBe(true);
    expect(res.gapsAndRisks.some((g) => /row 78/i.test(g) && /hisilicon/i.test(g))).toBe(true);
    expect(res.gapsAndRisks.some((g) => /FCC PART 15/i.test(g) && /page 4/i.test(g) && /expired/i.test(g))).toBe(true);

    const p2 = res.extractedCertificates.find((c) => c.standard === "UL 2271" && c.pageNumber === 2);
    const p3 = res.extractedCertificates.find((c) => c.standard === "UN 38.3" && c.pageNumber === 3);
    const p4 = res.extractedCertificates.find((c) => c.standard === "FCC PART 15" && c.pageNumber === 4);
    const p5 = res.extractedCertificates.find((c) => c.standard === "EU 2023/1542" && c.pageNumber === 5);
    expect(p2).toMatchObject({ modelNumber: "AS-BAT-22AH", expiryDate: "2028-05-15" });
    expect(p3).toMatchObject({ modelNumber: "AS-BAT-22AH", expiryDate: "2028-05-20" });
    expect(p4).toMatchObject({ modelNumber: "AS-RF-900", expiryDate: "2025-06-01" });
    expect(p5).toMatchObject({ modelNumber: "AS-BAT-22AH", expiryDate: "2029-07-01" });

    // Confirm documentContext preserves buried alerts for follow-up Chat queries
    expect(res.documentContext).toContain("Huawei Technologies Co., Ltd.");
    expect(res.documentContext).toContain("HiSilicon");
    expect(res.documentContext).toContain("FCC PART 15");
    expect(res.summaryMarkdown).toContain("and **73** more parts");
  });

  it("matches linear sanctions screening exactly via buildEntitySearchIndex and screens 63 suppliers fast", () => {
    const nowIso = "2026-12-20T00:00:00Z";
    const syntheticPool: SilverSanctionedEntity[] = [
      {
        entityId: "ent-huawei",
        canonicalName: "Huawei Technologies Co., Ltd. (Huawei)",
        normalizedTokens: "huawei technologies huawei",
        aliases: ["Huawei Device Co."],
        entityKind: "company",
        countryCode: "CN",
        lei: "549300HUAWEI00000001",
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
        entityId: "ent-hisilicon",
        canonicalName: "HiSilicon Technologies Co., Ltd. (HiSilicon)",
        normalizedTokens: "hisilicon technologies hisilicon",
        aliases: ["HiSilicon"],
        entityKind: "company",
        countryCode: "CN",
        listProgram: "BIS_ENTITY_LIST",
        restrictionEffect: "license_presumption_denial",
        parentEntityId: "ent-huawei",
        ownershipStakePct: 100,
        sourceUrl: "https://www.trade.gov/consolidated-screening-list",
        licenseTier: "public_domain",
        attributionText: "Trade.gov CSL",
        validFrom: "2019-05-16",
        validTo: null,
        ingestedAt: nowIso,
      },
    ];
    for (let i = 0; i < 4998; i += 1) {
      syntheticPool.push({
        entityId: `ent-noise-${i}`,
        canonicalName: `Generic Vendor Alpha${i} Industrial Corp`,
        normalizedTokens: `generic vendor alpha${i} industrial`,
        aliases: [],
        entityKind: "company",
        countryCode: i % 2 === 0 ? "DE" : "JP",
        listProgram: "EU_FSF",
        restrictionEffect: "prohibited",
        parentEntityId: null,
        ownershipStakePct: null,
        sourceUrl: "https://example.invalid/entity",
        licenseTier: "public_domain",
        attributionText: "Test",
        validFrom: "2020-01-01",
        validTo: null,
        ingestedAt: nowIso,
      });
    }

    const index = buildEntitySearchIndex(syntheticPool);
    const probes = [
      { name: "Huawei Technologies Co., Ltd.", country: "CN" },
      { name: "HiSilicon", country: "CN" },
      { name: "Huawey", country: "CN" },
      { name: "HiSillicon", country: "CN" },
      { name: "549300HUAWEI00000001", lei: "549300HUAWEI00000001" },
      { name: "Bosch GmbH", country: "DE" },
    ];

    for (const q of probes) {
      const linear = screenEntityPool({ ...q, pool: syntheticPool, idfWeights: index.idfWeights });
      const indexed = screenEntityPool({ ...q, pool: syntheticPool, idfWeights: index.idfWeights, searchIndex: index });
      expect(indexed).toEqual(linear);
    }

    const t0 = Date.now();
    for (let i = 0; i < 63; i += 1) {
      screenEntityPool({
        name: i === 12 ? "Huawei Technologies Co., Ltd." : i === 44 ? "HiSilicon" : `Clean Supplier Beta${i} GmbH`,
        country: i === 12 || i === 44 ? "CN" : "DE",
        pool: syntheticPool,
        searchIndex: index,
      });
    }
    expect(Date.now() - t0).toBeLessThan(500);
  });

  it("indexes every page of a 20-page PDF and retrieves page 19 verbatim clauses accurately", async () => {
    const pages = Array.from({ length: 20 }, (_, i) => {
      const pageNum = i + 1;
      if (pageNum === 19) {
        return {
          heading: `Section 19 — Separator Material Qualification`,
          lines: [
            "Clause 19.4: Ceramic separator thickness 4.2 microns — Lot ZETA-991 verified by laser profilometry.",
            "Thermal shrinkage at 150C measured under 1.2 percent across both machine and transverse directions.",
          ],
        };
      }
      return {
        heading: `Section ${pageNum} — General Assembly Notes`,
        lines: [
          `Routine production inspection checklist for assembly batch ${pageNum}00 covering torque and housing fit.`,
          "Standard packaging, warehousing humidity limits, and incoming visual quality verification apply.",
        ],
      };
    });
    const pdfBuf = buildMultiPagePdf(pages);
    const sid = "sess-20p-test";
    const ingestRes = await ingestUploadedFiles({
      files: [
        {
          originalname: "battery-manual-20p.pdf",
          mimetype: "application/pdf",
          buffer: pdfBuf,
          size: pdfBuf.byteLength,
        },
      ],
      sessionId: sid,
      skipExternalCalls: true,
    });
    expect(ingestRes.indexedPageCount).toBe(20);

    // Re-uploading the same file replaces its indexed pages cleanly (stays at 20, not 40)
    const reuploadRes = await ingestUploadedFiles({
      files: [
        {
          originalname: "battery-manual-20p.pdf",
          mimetype: "application/pdf",
          buffer: pdfBuf,
          size: pdfBuf.byteLength,
        },
      ],
      sessionId: sid,
      skipExternalCalls: true,
    });
    expect(reuploadRes.indexedPageCount).toBe(20);

    // Verify CN -> DE EU TARIC duty math (850760 = 2.7%)
    await seedRealisticCachesForGoldenSuite();
    const deZip = buildGoldenPacketZip("full-scale-drone-bom-dossier")!;
    const deRes = await ingestUploadedFiles({
      files: [
        {
          originalname: deZip.filename,
          mimetype: "application/zip",
          buffer: deZip.buffer,
          size: deZip.buffer.byteLength,
        },
      ],
      asOfDate: "2026-12-20",
      destinationCountry: "de",
      skipExternalCalls: true,
    });
    const deBattery = deRes.extractedParts.find((p) => p.partNumber === "PACK-AS-22AH");
    expect(deRes.bomScreeningSummary?.dutyDestination).toBe("DE");
    expect(deBattery?.dutyPct).toBeCloseTo(2.7, 1);

    const byClause = retrieveRelevantSessionChunks(sid, "ceramic separator thickness");
    expect(byClause[0]?.pageNumber).toBe(19);
    expect(byClause[0]?.excerpt).toContain("4.2 microns");
    expect(byClause[0]?.excerpt).toContain("ZETA-991");

    const byPageNum = retrieveRelevantSessionChunks(sid, "What does page 19 say?");
    expect(byPageNum[0]?.pageNumber).toBe(19);
    expect(byPageNum[0]?.excerpt).toContain("4.2 microns");

    clearSessionDocuments(sid);
    expect(retrieveRelevantSessionChunks(sid, "ceramic separator thickness")).toEqual([]);
  });
});
