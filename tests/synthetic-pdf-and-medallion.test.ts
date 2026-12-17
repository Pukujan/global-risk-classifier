import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { projectCorridorEventToGraph } from "../server/graphProjectors.js";
import { spatialInstructions } from "../server/spatialPrompt.js";
import { detectNavigationIntent } from "../server/tanstackAiStream.js";
import {
  computeIdfWeights,
  jaroWinkler,
  resolveOwnershipContagion,
  scoreEntityMatch,
  screenEntityPool,
} from "../server/feeds/entityResolution.js";
import {
  parseDhsUflpaHtml,
  parseEuFsfCsv,
  parseTradeGovCslCsv,
  parseUkFcdoXml,
} from "../server/feeds/sanctionsFeeds.js";
import {
  applyChapter99OverlaysToTariffs,
  buildChapter99OverlayIndex,
  parseUkTradeTariffV2Commodity,
  parseUsitcHtsJson,
} from "../server/feeds/tariffFeeds.js";
import {
  fetchImfPortWatchChokepoints,
  ingestStructuredStatuteCandidates,
  parseCpscRecallsJson,
  parseEurLexCellarXhtml,
  parseFederalRegisterDocumentsJson,
  parseImfPortWatchFeatures,
  parseJapanEgovLawsJson,
  parseMaradMsciHtml,
  parseUkLegislationAtom,
} from "../server/feeds/maritimeAndStatutes.js";
import {
  extractStructuredPdfFields,
  ingestUploadedFiles,
} from "../server/projectIngest.js";
import {
  queryEffectiveLaneTariffs,
  resetEltCaches,
  upsertTariffCache,
} from "../server/prefetchPipeline.js";
import {
  enrichComponentsWithOfficialTariffs,
  type ComponentOriginItem,
} from "../server/supplyChainEngine.js";
import type { IngestResult } from "../server/seedPipeline.js";

/**
 * Pure TypeScript minimal PDF 1.4 generator producing genuine byte-valid PDF files
 * readable by `unpdf` / PDF.js (zero external binaries required).
 */
function buildSyntheticPdfBuffer(lines: string[]): Buffer {
  const escapePdfText = (s: string): string =>
    s.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");

  const streamOps = [
    "BT",
    "/F1 11 Tf",
    "40 750 Td",
    "15 TL",
    ...lines.flatMap((line, i) =>
      i === 0 ? [`(${escapePdfText(line)}) Tj`] : [`T* (${escapePdfText(line)}) Tj`]
    ),
    "ET",
  ].join("\n");

  const objects: string[] = [
    "1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n",
    "2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n",
    "3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n",
    `4 0 obj\n<< /Length ${Buffer.byteLength(streamOps, "utf8")} >>\nstream\n${streamOps}\nendstream\nendobj\n`,
    "5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n",
  ];

  const header = "%PDF-1.4\n";
  const parts: Buffer[] = [Buffer.from(header, "utf8")];
  const offsets: number[] = [0];
  let cursor = Buffer.byteLength(header, "utf8");

  for (const obj of objects) {
    offsets.push(cursor);
    const buf = Buffer.from(obj, "utf8");
    parts.push(buf);
    cursor += buf.byteLength;
  }

  const xrefStart = cursor;
  const xrefLines = [
    `xref\n0 ${objects.length + 1}\n`,
    "0000000000 65535 f \n",
    ...offsets.slice(1).map((off) => `${String(off).padStart(10, "0")} 00000 n \n`),
  ];
  const trailer = `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;
  parts.push(Buffer.from(xrefLines.join("") + trailer, "utf8"));
  return Buffer.concat(parts);
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  resetEltCaches();
});

describe("Phase 2 Synthetic Business PDFs & Structured Extraction", () => {
  it("PDF 1 & 2: distinguishes a matching UL 2271 certificate from a wrong-model UL 2271 certificate", { timeout: 15_000 }, async () => {
    const validPdf = buildSyntheticPdfBuffer([
      "CERTIFICATE OF COMPLIANCE",
      "Compliance Standard: UL 2271",
      "Covered Model: GRC-PACK-48V",
      "Testing Lab: UL Solutions (OSHA NRTL)",
      "Issue Date: 2025-11-01",
      "Expiry Date: 2028-11-01",
      "Status: Active Listing",
    ]);

    const mismatchPdf = buildSyntheticPdfBuffer([
      "CERTIFICATE OF COMPLIANCE",
      "Compliance Standard: UL 2271",
      "Covered Model: LEGACY-36V-PACK",
      "Testing Lab: Intertek ETL",
      "Issue Date: 2024-03-10",
      "Expiry Date: 2027-03-10",
    ]);

    const validRes = await ingestUploadedFiles({
      files: [
        {
          originalname: "ul2271-valid.pdf",
          mimetype: "application/pdf",
          buffer: validPdf,
          size: validPdf.byteLength,
        },
      ],
    });
    expect(validRes.filesProcessed[0].status).toBe("read");
    expect(validRes.certificatesFound).toContain("UL 2271");
    expect(validRes.extractedCertificates[0]).toMatchObject({
      standard: "UL 2271",
      modelNumber: "GRC-PACK-48V",
      issueDate: "2025-11-01",
      expiryDate: "2028-11-01",
    });
    expect(validRes.extractedCertificates[0].accreditationLab).toContain("UL Solutions");

    const mismatchRes = await ingestUploadedFiles({
      files: [
        {
          originalname: "ul2271-wrong-model.pdf",
          mimetype: "application/pdf",
          buffer: mismatchPdf,
          size: mismatchPdf.byteLength,
        },
      ],
    });
    expect(mismatchRes.certificatesFound).toContain("UL 2271");
    const certModel = mismatchRes.extractedCertificates[0]?.modelNumber;
    expect(certModel).toBe("LEGACY-36V-PACK");
    // Expected hold verification check: model differs from target GRC-PACK-48V
    expect(certModel).not.toBe("GRC-PACK-48V");
  });

  it("PDF 3: extracts multi-part robotic arm BOM + checks GLEIF contagion & USITC/Ch99 tariff cross-check", { timeout: 15_000 }, async () => {
    const bomPdf = buildSyntheticPdfBuffer([
      "Industrial Articulated Robotic Arm BOM (6-Axis)",
      "Part: Harmonic Drive Actuator | Origin: CN | Supplier: Shenzhen Servo Sub Ltd | HS: 8479.50.00.00",
      "Part: Lithium Ion Control Battery | Origin: VN | Supplier: HaiPhong Power Co | HS: 8507.60.00.30",
      "Target Market: United States",
    ]);

    const ingestRes = await ingestUploadedFiles({
      files: [
        {
          originalname: "robotic-arm-bom.pdf",
          mimetype: "application/pdf",
          buffer: bomPdf,
          size: bomPdf.byteLength,
        },
      ],
    });

    expect(ingestRes.extractedParts).toHaveLength(2);
    expect(ingestRes.extractedParts[0]).toMatchObject({
      name: "Harmonic Drive Actuator",
      originCountry: "CN",
      supplier: "Shenzhen Servo Sub Ltd",
      hsCode: "8479.50.00.00",
    });

    // Combine with parsed USITC + Chapter 99 + GLEIF contagion
    const usitcSample = [
      {
        htsno: "8507.60.00",
        indent: "1",
        description: "Lithium-ion batteries",
        general: "3.4%",
        special: "Free (A,AU,S,SG)",
        footnotes: [],
      },
      {
        htsno: "8507.60.00.30",
        indent: "3",
        description: "Battery energy storage systems",
        general: "",
        special: "",
        footnotes: [],
      },
      {
        htsno: "8479.50.00",
        indent: "1",
        description: "Industrial robots, not elsewhere specified or included",
        general: "2.5%",
        special: "Free (A,S)",
        footnotes: [{ value: "See 9903.88.01", columns: ["general"] }],
      },
    ];
    const parsed = parseUsitcHtsJson(usitcSample);
    const overlays = buildChapter99OverlayIndex([]);
    const withCh99 = applyChapter99OverlaysToTariffs(parsed.tariffRows, overlays);
    upsertTariffCache(withCh99);

    const robotTariff = queryEffectiveLaneTariffs({
      hs6Code: "847950",
      originId: "cn",
      destinationId: "us",
    })[0];
    expect(robotTariff).toBeDefined();
    expect(robotTariff.stackedNonFtaPct).toBeCloseTo(27.5, 1);

    const baseComponents: ComponentOriginItem[] = [
      {
        id: "comp-1",
        component: "Harmonic Drive Actuator",
        hs6Code: "847950",
        shape: "cylinder",
        shareNote: "Joint actuator",
        whereToSource: "Shenzhen (CN)",
        primaryOriginId: "cn",
        primaryOriginName: "China",
        alternateOriginId: "mx",
        alternateOriginName: "Mexico",
        primaryTariffPct: 12, // wrong LLM guess — must be overridden by official DuckLake rate
        alternateTariffPct: 9,
        primaryTransitDays: 22,
        alternateTransitDays: 5,
        primaryCostTier: "Base",
        alternateCostTier: "+5%",
        differenceSummary: "Switch to USMCA Mexico avoids Sec 301",
        tariffNote: "Test",
        logisticsNote: "Ocean",
        rawMaterials: [],
      },
      {
        id: "comp-2",
        component: "Custom Titanium End-Effector",
        hs6Code: "810890", // Not in local USITC subset -> stays inferred_estimate
        shape: "box",
        shareNote: "Tooling",
        whereToSource: "Osaka (JP)",
        primaryOriginId: "jp",
        primaryOriginName: "Japan",
        alternateOriginId: "tw",
        alternateOriginName: "Taiwan",
        primaryTariffPct: 5.5,
        alternateTariffPct: 6.0,
        primaryTransitDays: 18,
        alternateTransitDays: 19,
        primaryCostTier: "High",
        alternateCostTier: "Mid",
        differenceSummary: "Tooling comparison",
        tariffNote: "Estimate",
        logisticsNote: "Air",
        rawMaterials: [],
      },
    ];

    const enriched = enrichComponentsWithOfficialTariffs(baseComponents, "us");
    expect(enriched[0].primaryTariffSource).toBe("verified_official");
    expect(enriched[0].primaryTariffPct).toBe(27.5);
    expect(enriched[0].alternateTariffSource).toBe("verified_official");
    expect(enriched[0].alternateTariffPct).toBe(0);
    expect(enriched[0].tariffCitation).toContain("USITC");
    expect(enriched[1].primaryTariffSource).toBe("inferred_estimate");
    expect(enriched[1].primaryTariffPct).toBe(5.5);
  });

  it("PDF 4: handles corrupted PDF files honestly without fabricating parts or certificates", async () => {
    const corrupt = Buffer.from("%PDF-1.4\n%%corrupt-binary-garbage\x00\xff", "utf8");
    const res = await ingestUploadedFiles({
      files: [
        {
          originalname: "corrupted-file.pdf",
          mimetype: "application/pdf",
          buffer: corrupt,
          size: corrupt.byteLength,
        },
      ],
    });

    expect(res.filesProcessed[0].status).not.toBe("read");
    expect(res.extractedParts).toHaveLength(0);
    expect(res.extractedCertificates).toHaveLength(0);
    expect(res.gapsAndRisks.length).toBeGreaterThan(0);
    expect(res.gapsAndRisks[0]).toMatch(/corrupt|unreadable|selectable text/i);
  });

  it("extractStructuredPdfFields handles BOM lines cleanly", () => {
    const res = extractStructuredPdfFields(
      "Compliance Standard: IEC 62133\nModel: BAT-48\n1 | Cell Array | KR | LG Energy Solution | 8507.60.00.10"
    );
    expect(res.extractedCertificates[0].standard).toBe("IEC 62133");
    expect(res.bomParts[0]).toMatchObject({
      name: "Cell Array",
      originCountry: "KR",
      supplier: "LG Energy Solution",
      hsCode: "8507.60.00.10",
    });
  });
});

describe("Phase 2 Medallion Parsers, Entity Resolution & GLEIF Contagion", () => {
  it("parses Trade.gov CSL CSV, EU FSF CSV, UK FCDO XML, and DHS UFLPA HTML accurately", () => {
    const cslCsv = [
      "_id,source,entity_number,type,programs,name,title,addresses,federal_register_notice,start_date,end_date,standard_order,license_requirement,license_policy,call_sign,vessel_type,gross_tonnage,gross_registered_tonnage,vessel_flag,vessel_owner,remarks,source_list_url,alt_names,citizenships,dates_of_birth,nationalities,places_of_birth,source_information_url,ids",
      '"csl1","Entity List (EL) - Bureau of Industry and Security","9988","Entity","EL","Huawei Technologies Co., Ltd.","","Bantian, Longgang, Shenzhen, CN","84 FR 22961","2019-05-16","","N","All items subject to the EAR","Presumption of denial","","","","","","","Parent entity","https://www.bis.gov","Huawei Device; Futurewei","","","","","https://www.trade.gov/csl/1","LEI: 549300HUAWEI00000001"',
    ].join("\n");
    const csl = parseTradeGovCslCsv(cslCsv);
    expect(csl).toHaveLength(1);
    expect(csl[0]).toMatchObject({
      entityId: "csl:csl1",
      canonicalName: "Huawei Technologies Co., Ltd.",
      countryCode: "cn",
      listProgram: "BIS_ENTITY_LIST",
      lei: "549300HUAWEI00000001",
      federalRegisterCitation: "84 FR 22961",
      licenseTier: "public_domain",
    });
    expect(csl[0].aliases).toEqual(["Huawei Device", "Futurewei"]);

    const euCsv = [
      "Entity_LogicalId;Entity_SubjectType_ClassificationCode;Entity_Regulation_PublicationUrl;Entity_Regulation_EntryIntoForceDate;NameAlias_WholeName;Address_CountryIso2Code;Citizenship_CountryIso2Code",
      "7701;E;https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX:32022R0328;2022-02-26;VTB Bank PJSC;RU;",
      "7701;E;https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX:32022R0328;2022-02-26;Bank VTB;RU;",
    ].join("\n");
    const eu = parseEuFsfCsv(euCsv);
    expect(eu).toHaveLength(1);
    expect(eu[0]).toMatchObject({
      entityId: "eu-fsf:7701",
      canonicalName: "VTB Bank PJSC",
      countryCode: "ru",
      listProgram: "EU_FSF",
      restrictionEffect: "prohibited",
      licenseTier: "open_attribution",
    });
    expect(eu[0].aliases).toEqual(["Bank VTB"]);

    const ukXml = `
      <Designations>
        <Designation>
          <UniqueID>RUS1234</UniqueID>
          <IndividualEntityShip>Entity</IndividualEntityShip>
          <DateDesignated>2022-03-01</DateDesignated>
          <Names>
            <Name><Name6>Sberbank of Russia</Name6></Name>
            <Name><Name6>Sberbank PJSC</Name6></Name>
          </Names>
          <Addresses><Address><AddressCountry>Russia</AddressCountry></Address></Addresses>
        </Designation>
      </Designations>`;
    const uk = parseUkFcdoXml(ukXml);
    expect(uk).toHaveLength(1);
    expect(uk[0]).toMatchObject({
      entityId: "uk-fcdo:RUS1234",
      canonicalName: "Sberbank of Russia",
      countryCode: "ru",
      listProgram: "UK_OFSI",
    });
    expect(uk[0].aliases).toEqual(["Sberbank PJSC"]);

    const dhsHtml = `
      <table>
        <thead><tr><th>Entity Name</th><th>Effective Date</th></tr></thead>
        <tbody>
          <tr><td>Xinjiang Hoshine Silicon Industry Co., Ltd. (also known as Hoshine Silicon; Hesheng Silicon)</td><td>June 21, 2022</td></tr>
        </tbody>
      </table>`;
    const uflpa = parseDhsUflpaHtml(dhsHtml);
    expect(uflpa).toHaveLength(1);
    expect(uflpa[0]).toMatchObject({
      canonicalName: "Xinjiang Hoshine Silicon Industry Co., Ltd.",
      listProgram: "DHS_UFLPA",
      restrictionEffect: "customs_detention_hold",
      licenseTier: "public_domain",
      validFrom: "2022-06-21",
    });
    expect(uflpa[0].aliases).toContain("Hoshine Silicon");
  });

  it("prevents short-token false positives, applies country penalty, and honors GLEIF Level 2 contagion & gaps", async () => {
    const pool = parseTradeGovCslCsv(
      [
        "_id,source,type,name,alt_names,addresses,license_policy,source_information_url,ids",
        '"1","Entity List","Entity","Horizon AI Solutions Ltd.","","Tokyo, JP","Presumption of denial","https://www.trade.gov/1",""',
        '"2","Entity List","Entity","Huawei Technologies Co., Ltd.","Huawei","Shenzhen, CN","Presumption of denial","https://www.trade.gov/2","LEI: 549300HUAWEI00000001"',
        '"3","SDN","Entity","Acme Tech International LLC","","Beijing, CN","Prohibited","https://www.trade.gov/3",""',
        '"4","Entity List","Entity","Shanghai Technologies Corp","","Shanghai, CN","Presumption of denial","https://www.trade.gov/4",""',
      ].join("\n")
    );
    const idf = computeIdfWeights(pool);

    // Unrelated company sharing only generic short token "AI" and "Tech" (< 5 chars) must score far below 0.75
    const falsePosDetail = scoreEntityMatch({
      queryName: "Summit AI Tech Corp",
      candidate: pool[0],
      idfWeights: idf,
    });
    expect(falsePosDetail.score).toBeLessThan(0.5);
    expect(falsePosDetail.verdict).toBe("no_match");

    // Short-token substring trap: "ai" inside "shanghai" and "tech" inside "technologies" must NOT match
    const substringTrap = scoreEntityMatch({
      queryName: "AI Tech Corp",
      candidate: pool[3],
      idfWeights: idf,
    });
    expect(substringTrap.score).toBeLessThan(0.5);
    expect(substringTrap.verdict).toBe("no_match");

    // Same name but different country incurs 0.85 multiplier
    const sameCountry = scoreEntityMatch({
      queryName: "Huawei Technologies",
      queryCountry: "cn",
      candidate: pool[1],
      idfWeights: idf,
    });
    const wrongCountry = scoreEntityMatch({
      queryName: "Huawei Technologies",
      queryCountry: "de",
      candidate: pool[1],
      idfWeights: idf,
    });
    expect(sameCountry.score).toBe(1);
    expect(wrongCountry.countryPenaltyApplied).toBe(true);
    expect(wrongCountry.score).toBe(0.85);
    expect(jaroWinkler("huawei", "huawei")).toBe(1);

    // Exact LEI match scores 1.0 even without full company name
    const leiHits = screenEntityPool({
      name: "Unknown Alias",
      lei: "549300HUAWEI00000001",
      pool,
      idfWeights: idf,
    });
    expect(leiHits).toHaveLength(1);
    expect(leiHits[0].matchScore).toBe(1);

    // GLEIF contagion when direct parent is sanctioned in pool
    const contagion = await resolveOwnershipContagion({
      entityName: "Shenzhen Cloud Silicon Subsidiary Ltd",
      country: "cn",
      sanctionPool: pool,
      idfWeights: idf,
      lookupOwnership: async () => ({
        queryName: "Shenzhen Cloud Silicon Subsidiary Ltd",
        lei: "549300CHILDSUB000001",
        legalName: "Shenzhen Cloud Silicon Subsidiary Ltd",
        countryCode: "cn",
        directParentLei: "549300HUAWEI00000001",
        directParentName: "Huawei Technologies Co., Ltd.",
        ultimateParentLei: null,
        ultimateParentName: null,
        ownershipStakePct: 100,
        reportingException: null,
        ownershipEvaluated: true,
        missingReason: null,
        sourceUrl: "https://api.gleif.org/api/v1/lei-records/549300CHILDSUB000001",
        retrievedAt: "2026-12-16T00:00:00.000Z",
      }),
    });
    expect(contagion.hits[0]).toMatchObject({
      inheritedViaOwnershipContagion: true,
      parentEntityName: "Huawei Technologies Co., Ltd.",
      verdict: "confirmed_match",
    });
    expect(contagion.graphEdges[0].type).toBe("OWNS_STAKE");

    // Honest missing parent coverage when GLEIF discloses no parent
    const missingParent = await resolveOwnershipContagion({
      entityName: "Clean Private Startup Inc",
      country: "us",
      sanctionPool: pool,
      idfWeights: idf,
      lookupOwnership: async () => ({
        queryName: "Clean Private Startup Inc",
        lei: null,
        legalName: null,
        countryCode: null,
        directParentLei: null,
        directParentName: null,
        ultimateParentLei: null,
        ultimateParentName: null,
        ownershipStakePct: null,
        reportingException: null,
        ownershipEvaluated: false,
        missingReason: "gleif_lei_not_found",
        sourceUrl: "https://api.gleif.org/api/v1/lei-records",
        retrievedAt: "2026-12-16T00:00:00.000Z",
      }),
    });
    expect(missingParent.hits).toHaveLength(0);
    expect(missingParent.ownershipEvaluated).toBe(false);
    expect(missingParent.unknownGaps).toContain("ownershipGraphCoverage:gleif_lei_not_found");
  });

  it("inherits USITC 10-digit rates from 8-digit parents, preserves HS6 ranges, and parses UK Tariff v2 JSON:API", () => {
    const usitcRows = [
      {
        htsno: "8507.60.00",
        indent: "1",
        description: "Lithium-ion batteries",
        general: "3.4%",
        special: "Free (A,AU,S,SG)",
        footnotes: [],
      },
      {
        htsno: "8507.60.00.10",
        indent: "3",
        description: "Used in electric vehicles",
        general: "",
        special: "",
        footnotes: [],
      },
      {
        htsno: "8507.60.00.30",
        indent: "3",
        description: "Battery energy storage systems",
        general: "",
        special: "",
        footnotes: [],
      },
    ];
    const parsed = parseUsitcHtsJson(usitcRows);
    const evMfn = parsed.tariffRows.find((r) => r.hs10Code === "8507.60.00.10" && r.dutyLayer === "MFN_BASE");
    const bessMfn = parsed.tariffRows.find((r) => r.hs10Code === "8507.60.00.30" && r.dutyLayer === "MFN_BASE");
    const usmcaFta = parsed.tariffRows.find((r) => r.hs10Code === "8507.60.00.30" && r.originId === "mx" && r.dutyLayer === "FTA_PREF");
    expect(evMfn?.ratePct).toBe(3.4);
    expect(bessMfn?.ratePct).toBe(3.4);
    expect(usmcaFta?.ftaProgram).toBe("USMCA");
    expect(usmcaFta?.ratePct).toBe(0);

    const withCh99 = applyChapter99OverlaysToTariffs(parsed.tariffRows, buildChapter99OverlayIndex([]));
    upsertTariffCache(withCh99);
    const hs6Lane = queryEffectiveLaneTariffs({
      hs6Code: "850760",
      originId: "cn",
      destinationId: "us",
    })[0];
    expect(hs6Lane.resolutionLevel).toBe("hs6_range");
    expect(hs6Lane.childLinesCount).toBeGreaterThanOrEqual(2);
    expect(hs6Lane.minStackedRatePct).toBeCloseTo(28.4, 1);
    expect(hs6Lane.maxStackedRatePct).toBeCloseTo(28.4, 1);
    expect(hs6Lane.stackedNonFtaPct).toBeCloseTo(28.4, 1);

    const ukJsonApi = {
      data: {
        id: "8507600030",
        type: "commodity",
        relationships: {
          import_measures: {
            data: [
              { id: "m103", type: "measure" },
              { id: "m142", type: "measure" },
              { id: "m551", type: "measure" },
            ],
          },
        },
      },
      included: [
        {
          id: "m103",
          type: "measure",
          attributes: { validity_start_date: "2024-01-01", validity_end_date: null },
          relationships: {
            measure_type: { data: { id: "103", type: "measure_type" } },
            duty_expression: { data: { id: "e103", type: "duty_expression" } },
            geographical_area: { data: { id: "1011", type: "geographical_area" } },
          },
        },
        {
          id: "m142",
          type: "measure",
          attributes: { validity_start_date: "2024-01-01", validity_end_date: null },
          relationships: {
            measure_type: { data: { id: "142", type: "measure_type" } },
            duty_expression: { data: { id: "e142", type: "duty_expression" } },
            geographical_area: { data: { id: "VN", type: "geographical_area" } },
          },
        },
        {
          id: "m551",
          type: "measure",
          attributes: { validity_start_date: "2024-06-01", validity_end_date: null },
          relationships: {
            measure_type: { data: { id: "551", type: "measure_type" } },
            duty_expression: { data: { id: "e551", type: "duty_expression" } },
            geographical_area: { data: { id: "CN", type: "geographical_area" } },
          },
        },
        { id: "e103", type: "duty_expression", attributes: { verbose_duty: "<span>2.70%</span>" } },
        { id: "e142", type: "duty_expression", attributes: { verbose_duty: "<span>0.00%</span>" } },
        { id: "e551", type: "duty_expression", attributes: { verbose_duty: "<span>18.50%</span>" } },
      ],
    };
    const ukTariffs = parseUkTradeTariffV2Commodity(ukJsonApi, "8507600030");
    expect(ukTariffs).toHaveLength(3);
    expect(ukTariffs.find((t) => t.dutyLayer === "MFN_BASE")?.ratePct).toBe(2.7);
    expect(ukTariffs.find((t) => t.dutyLayer === "FTA_PREF")).toMatchObject({ originId: "vn", ratePct: 0 });
    expect(ukTariffs.find((t) => t.dutyLayer === "AD_CVD")?.ratePct).toBe(18.5);
  });

  it("parses MARAD MSCI, IMF PortWatch YoY delta (strictly NC-gated), and WAP-gates structured statutes", async () => {
    const maradHtml = `
      <table>
        <tr>
          <td><a href="/msci-advisories/2026-001">2026-001</a></td>
          <td>Southern Red Sea and Bab el-Mandeb Strait missile attack threat</td>
          <td>2026-12-01</td>
        </tr>
      </table>`;
    const marad = parseMaradMsciHtml(maradHtml);
    expect(marad).toHaveLength(1);
    expect(marad[0]).toMatchObject({
      corridorId: "bab_el_mandeb",
      verifiedTier: "official_notice",
      licenseTier: "public_domain",
    });
    expect(marad[0].expiresAt).toBeTruthy();

    // IMF PortWatch commercial-clean gate: must refuse fetch when disabled
    const disabledPortWatch = await fetchImfPortWatchChokepoints({
      includeNonCommercial: false,
    });
    expect(disabledPortWatch.disabledByLicensePolicy).toBe(true);
    expect(disabledPortWatch.events).toHaveLength(0);

    // IMF PortWatch genuine YoY calculation (-50% drop from 40 -> 20 calls)
    const recentTs = Date.parse("2026-12-06T00:00:00.000Z");
    const yoyTs = recentTs - 365 * 86_400_000;
    const pwEvents = parseImfPortWatchFeatures(
      [
        { attributes: { portid: "chokepoint1", portname: "Suez Canal", date: yoyTs - 86_400_000, n_total: 40 } },
        { attributes: { portid: "chokepoint1", portname: "Suez Canal", date: yoyTs, n_total: 40 } },
        { attributes: { portid: "chokepoint1", portname: "Suez Canal", date: recentTs - 86_400_000, n_total: 20 } },
        { attributes: { portid: "chokepoint1", portname: "Suez Canal", date: recentTs, n_total: 20 } },
      ],
      { windowDays: 30 }
    );
    expect(pwEvents).toHaveLength(1);
    expect(pwEvents[0]).toMatchObject({
      corridorId: "red_sea_suez",
      transitDeltaPct: -50,
      licenseTier: "non_commercial",
    });

    // Structured statutory parsers + WAP quarantine behavior
    const frDocs = parseFederalRegisterDocumentsJson({
      results: [
        {
          document_number: "2026-12345",
          title: "BIS Commerce Control List Update for Advanced Semiconductors",
          abstract:
            "Pursuant to 15 CFR Part 774 and BIS Export Administration Regulations, ECCN 3A090 licensing controls apply to advanced integrated circuits exported to destinations of concern. This rule implements mandatory export license requirements across the semiconductor manufacturing supply chain and clarifies due diligence procedures for foundries and exporters worldwide.",
          html_url: "https://www.federalregister.gov/d/2026-12345",
          effective_on: "2026-12-01",
          agencies: [{ name: "Bureau of Industry and Security" }],
          cfr_references: [{ title: 15, part: 774 }],
        },
      ],
    });
    const eurDoc = parseEurLexCellarXhtml(
      `<html><head><title>Regulation (EU) 2023/1542</title></head><body><p>Checking your browser before accessing... verify that you are not a robot.</p></body></html>`,
      "32023R1542"
    );
    const ukAtom = parseUkLegislationAtom(
      `<feed><entry><title>EPA Proposed Hydrofluorocarbon Allowance Allocation</title><id>https://www.legislation.gov.uk/id/uksi/2026/10</id><link href="https://www.legislation.gov.uk/uksi/2026/10"/><updated>2026-12-01T00:00:00Z</updated><summary>${"Refrigerant reporting rule details unrelated to electronics or customs duties. ".repeat(8)}</summary></entry></feed>`
    );
    const cpsc = parseCpscRecallsJson([
      { RecallID: 1, RecallDate: "2026-11-15", Title: "Lithium-Ion Battery Fire Recall", Description: "d", URL: "https://www.cpsc.gov/Recalls/1" },
    ]);
    const jp = parseJapanEgovLawsJson({
      laws: [{ law_info: { law_id: "L1", law_num: "Act 1", promulgation_date: "2026-01-01" }, revision_info: { law_title: "METI Export" } }],
    });
    expect(cpsc).toHaveLength(1);
    expect(jp).toHaveLength(1);

    const mockIngest = vi.fn(async (): Promise<IngestResult> => ({
      recordId: "fr-2026-12345",
      valid: true,
      ingested: true,
      quarantineReason: null,
      errors: [],
      candidatesCreated: [],
      ragSynced: true,
      epistemicSynced: true,
      graphSynced: true,
      quorumMet: true,
      failedStores: [],
    }));

    const wapSummary = await ingestStructuredStatuteCandidates(
      [...frDocs, eurDoc, ...ukAtom],
      { ingestFn: mockIngest }
    );
    expect(wapSummary.acceptedByWap).toBe(1);
    expect(wapSummary.quarantinedBotOrThin).toBe(1);
    expect(wapSummary.quarantinedIrrelevant).toBe(1);
    expect(wapSummary.quorumIngested).toBe(1);
    expect(mockIngest).toHaveBeenCalledTimes(1);
  });

  it("preserves full corridor event fields in graph projection and guards 3D key cues to 3D Studio", () => {
    const withDelta = projectCorridorEventToGraph({
      eventId: "imf-portwatch-bab-el-mandeb-2026-12-13",
      provider: "imf_portwatch",
      occurredAt: "2026-12-13T00:00:00.000Z",
      jurisdictionId: null,
      corridorId: "bab_el_mandeb",
      actorPrimary: "IMF PortWatch (Bab el-Mandeb Strait)",
      actorTarget: "Bab el-Mandeb Strait",
      eventCategory: "chokepoint_congestion",
      verifiedTier: "verified_incident",
      severityScore: 4.7,
      toneScore: null,
      transitDeltaPct: -22.1,
      licenseTier: "non_commercial",
      attributionText: "IMF PortWatch Daily Chokepoints (Non-Commercial R&D)",
      sourceUrl: "https://portwatch.imf.org/",
      ingestedAt: "2026-12-17T00:00:00.000Z",
    });
    expect(withDelta.nodes[0]?.properties).toMatchObject({
      eventId: "imf-portwatch-bab-el-mandeb-2026-12-13",
      corridorId: "bab_el_mandeb",
      transitDeltaPct: -22.1,
    });

    const withoutDelta = projectCorridorEventToGraph({
      eventId: "adv-null-delta",
      provider: "official_advisory",
      occurredAt: "2026-12-13T00:00:00.000Z",
      jurisdictionId: "tw",
      corridorId: "taiwan_strait",
      actorPrimary: "MARAD",
      actorTarget: "Taiwan Strait",
      eventCategory: "chokepoint_congestion",
      verifiedTier: "official_notice",
      severityScore: 6.0,
      toneScore: null,
      transitDeltaPct: null,
      licenseTier: "public_domain",
      attributionText: "MARAD",
      sourceUrl: "https://www.maritime.dot.gov/msci-advisories",
      ingestedAt: "2026-12-17T00:00:00.000Z",
    });
    expect(withoutDelta.nodes[0]?.properties?.transitDeltaPct).toBeNull();

    const cockpitSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/spatial/SpatialCockpit.tsx"),
      "utf8"
    );
    expect(cockpitSrc).toContain("is3DWorkspace");
    expect(cockpitSrc).toContain("if (overviewOpen || !is3DWorkspace) return;");
  });

  it("routes natural-language navigation, mode switches, and PDF export deterministically while enforcing prompt honesty", () => {
    expect(detectNavigationIntent("show blueprint")).toEqual({ switchWorkspace: "blueprint" });
    expect(detectNavigationIntent("open suppliers")).toEqual({
      switchWorkspace: "analytics",
      hubTab: "suppliers",
    });
    expect(detectNavigationIntent("open tariffs")).toEqual({
      switchWorkspace: "analytics",
      hubTab: "tariffs",
    });
    expect(detectNavigationIntent("export pdf report")).toEqual({ openReportExport: true });
    expect(detectNavigationIntent("switch to friendly mode")).toEqual({ surfaceMode: "friendly" });
    expect(detectNavigationIntent("switch to technical mode")).toEqual({ surfaceMode: "technical" });
    expect(detectNavigationIntent("is it profitable and what are competitor revenues?")).toEqual({});

    const joinedPrompt = spatialInstructions.join("\n");
    expect(joinedPrompt).toMatch(/rough background estimates/i);
    expect(joinedPrompt).toMatch(/NEVER claim suppliers, factories, or certificates were 'screened'/i);
    expect(joinedPrompt).toMatch(/Never output raw ```mermaid/i);
    expect(joinedPrompt).toMatch(/Starting example assumed/i);
  });
});
