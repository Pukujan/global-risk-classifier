import AdmZip from "adm-zip";
import {
  ingestUploadedFiles,
  type RawUploadedFile,
} from "./projectIngest.js";
import { evaluateSingleJurisdiction } from "./researchEngine.js";
import {
  getSanctionsCoverageStatus,
  getTariffBridgeStats,
  queryEffectiveLaneTariffs,
  screenEntitiesLocally,
} from "./prefetchPipeline.js";
import { SEED_REGULATORY_RECORDS } from "./seedPipeline.js";
import {
  inferProductsFromQuestion,
  inferStopsFromQuestion,
} from "./knowledgeGuide.js";
import { evaluateWapGate } from "./verifiedPortals.js";
import type { CertificateRecord, ProductSpec } from "./types.js";
import type { RawRegulatoryRecord } from "../ontology/validator.js";

export type GoldenTrackId =
  | "multifile_bom_certs"
  | "bitemporal_laws_expiry"
  | "tariff_duty_math"
  | "sanctions_precision"
  | "human_vs_agent_search"
  | "sealed_hidden_holdout";

export interface GoldenCheckResult {
  id: string;
  label: string;
  expected: string;
  actual: string;
  passed: boolean;
}

export interface GoldenPacketReport {
  id: string;
  title: string;
  summary: string;
  files: string[];
  asOfDate: string;
  passedChecks: number;
  totalChecks: number;
  allPassed: boolean;
  checks: GoldenCheckResult[];
}

export interface GoldenTrackSummary {
  id: GoldenTrackId;
  label: string;
  description: string;
  passedChecks: number;
  totalChecks: number;
  passRatePct: number;
}

export interface GoldenSuiteReport {
  generatedAt: string;
  totalChecks: number;
  passedChecks: number;
  passRatePct: number;
  tracks: GoldenTrackSummary[];
  publicPackets: GoldenPacketReport[];
  hiddenHoldoutSummary: {
    trackCount: number;
    passedTracks: number;
    passedChecks: number;
    totalChecks: number;
    passRatePct: number;
    tracks: Array<{
      id: string;
      label: string;
      passedChecks: number;
      totalChecks: number;
      allPassed: boolean;
    }>;
  };
  dataState: {
    liveTariffsLoaded: boolean;
    activeTariffLanes: number;
    bridgedHs6Count: number;
    liveSanctionsLoaded: boolean;
    missingSanctionsFeeds: string[];
    baselineLawsCount: number;
  };
}

interface GoldenPacketDefinition {
  id: string;
  title: string;
  summary: string;
  asOfDate: string;
  answerKeyMarkdown: string;
  buildFiles: () => RawUploadedFile[];
}

/**
 * Generates a spec-valid single-page PDF (%PDF-1.4 with real xref/trailer)
 * that `unpdf` parses identically to user-uploaded test certificates.
 */
export function buildRealMinimalPdf(lines: string[]): Buffer {
  const esc = (s: string) =>
    s
      .replace(/\\/g, "\\\\")
      .replace(/\(/g, "\\(")
      .replace(/\)/g, "\\)")
      .replace(/[^\x20-\x7E]/g, " ");
  const textOps = lines
    .map((line, idx) =>
      idx === 0
        ? `(${esc(line)}) Tj`
        : `0 -16 Td (${esc(line)}) Tj`
    )
    .join("\n");
  const stream = `BT\n/F1 11 Tf\n48 740 Td\n${textOps}\nET\n`;

  const objects = [
    "1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n",
    "2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n",
    "3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n",
    `4 0 obj\n<< /Length ${Buffer.byteLength(stream, "utf8")} >>\nstream\n${stream}endstream\nendobj\n`,
    "5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n",
  ];

  let body = "%PDF-1.4\n";
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(body, "utf8"));
    body += obj;
  }
  const xrefStart = Buffer.byteLength(body, "utf8");
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objects.length; i += 1) {
    body += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  }
  body += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;
  return Buffer.from(body, "utf8");
}

function makeTextFile(originalname: string, content: string, mimetype = "text/csv"): RawUploadedFile {
  const buffer = Buffer.from(content, "utf8");
  return { originalname, mimetype, buffer, size: buffer.byteLength };
}

function makePdfFile(originalname: string, lines: string[]): RawUploadedFile {
  const buffer = buildRealMinimalPdf(lines);
  return { originalname, mimetype: "application/pdf", buffer, size: buffer.byteLength };
}

function makeCorruptPdfFile(originalname: string): RawUploadedFile {
  const buffer = Buffer.from("%PDF-1.4\nCORRUPT_TRUNCATED_BINARY_STREAM_NO_XREF", "utf8");
  return { originalname, mimetype: "application/pdf", buffer, size: buffer.byteLength };
}

export const PUBLIC_GOLDEN_PACKETS: readonly GoldenPacketDefinition[] = [
  {
    id: "clean-ebike-pass-nyc",
    title: "Clean Pass Packet (NYC Battery + BOM)",
    summary:
      "4-part CSV BOM with clean suppliers plus valid, unexpired UL 2271 and UN 38.3 certificates matching model BAT-X100.",
    asOfDate: "2026-12-20",
    answerKeyMarkdown: [
      "# Golden Answer Key — Clean Pass Packet (NYC Battery + BOM)",
      "",
      "- **Evaluation date:** 2026-12-20",
      "- **Product:** Replacement Battery (model `BAT-X100`, standalone, online)",
      "- **Expected BOM parts:** 4 parts (`850760`, `850440`, `850152`, `854231`)",
      "- **Expected certificates:** `UL 2271` (model `BAT-X100`, valid until `2028-06-30`), `UN 38.3` (model `BAT-X100`, valid until `2028-06-30`)",
      "- **Expected NYC verdict:** `ready`",
      "- **Expected CN -> US duty on 850760:** `28.4%` stacked (3.4% MFN + 25% Section 301)",
      "- **Expected sanctions hits:** 0 (Bosch GmbH clean)",
    ].join("\n"),
    buildFiles: () => [
      makeTextFile(
        "bom-ebike-battery.csv",
        [
          "Part Name,Origin Country,Supplier,HS Code,Part Number",
          "Lithium-Ion Battery Pack,CN,Contemporary Amperex Co.,850760,BAT-X100",
          "Smart Battery Charger,CN,Mean Well Enterprises,850440,CHG-48V",
          "Brushless Hub Motor,DE,Bosch GmbH,850152,MTR-750W",
          "BMS Controller IC,TW,MediaTek Industrial,854231,BMS-IC09",
        ].join("\n")
      ),
      makePdfFile("ul2271-bat-x100.pdf", [
        "CERTIFICATE OF COMPLIANCE",
        "Standard: UL 2271",
        "Covered Model: BAT-X100",
        "Testing Lab: UL Solutions Accredited NRTL",
        "Issue Date: 2025-06-30",
        "Expiry Date: 2028-06-30",
      ]),
      makePdfFile("un383-bat-x100.pdf", [
        "TRANSPORT TEST SUMMARY",
        "Standard: UN 38.3",
        "Covered Model: BAT-X100",
        "Testing Lab: TUV Rheinland",
        "Issue Date: 2025-06-30",
        "Expiry Date: 2028-06-30",
      ]),
    ],
  },
  {
    id: "cert-trap-bitemporal",
    title: "Certificate & Point-in-Time Trap Packet",
    summary:
      "3-part CSV BOM uploaded alongside one expired UL 2271 certificate (BAT-X200, expired 2025-08-31) and one wrong-model UL 2849 certificate (WRONG-999). Tests both per-file isolation and two historical dates.",
    asOfDate: "2026-12-20",
    answerKeyMarkdown: [
      "# Golden Answer Key — Certificate & Point-in-Time Trap Packet",
      "",
      "- **Files:** `bom-mobility-trap.csv`, `ul2271-expired.pdf` (model `BAT-X200`, expires `2025-08-31`), `ul2849-wrong-model.pdf` (model `WRONG-999`, expires `2028-01-01`)",
      "- **Per-file isolation:** `UL 2271` MUST retain `BAT-X200` / `2025-08-31` and `UL 2849` MUST retain `WRONG-999` / `2028-01-01` without mixing fields across files.",
      "- **On 2025-06-15:** `UL 2271` is valid (NYC = `ready`); China SAMR CCC (effective `2025-11-01`) is NOT active yet.",
      "- **On 2026-12-20:** `UL 2271` is EXPIRED (NYC = `needs_evidence`); China SAMR CCC IS active and flags `needs_evidence`.",
    ].join("\n"),
    buildFiles: () => [
      makeTextFile(
        "bom-mobility-trap.csv",
        [
          "Part Name,Origin Country,Supplier,HS Code,Part Number",
          "Replacement Lithium Pack,CN,Shenzhen Cell Tech,850760,BAT-X200",
          "Charging Adapter,CN,Delta Power Co.,850440,ADP-200",
          "Frame Harness,VN,Saigon Wiring Ltd,854442,HRN-20",
        ].join("\n")
      ),
      makePdfFile("ul2271-expired.pdf", [
        "CERTIFICATE OF COMPLIANCE",
        "Standard: UL 2271",
        "Covered Model: BAT-X200",
        "Testing Lab: Intertek ETL",
        "Issue Date: 2023-08-31",
        "Expiry Date: 2025-08-31",
      ]),
      makePdfFile("ul2849-wrong-model.pdf", [
        "SYSTEM CERTIFICATE",
        "Standard: UL 2849",
        "Covered Model: WRONG-999",
        "Testing Lab: SGS Lab",
        "Issue Date: 2025-01-01",
        "Expiry Date: 2028-01-01",
      ]),
    ],
  },
  {
    id: "sanctions-and-corrupt-pdf",
    title: "Sanctions & Corrupt File Packet",
    summary:
      "4-part industrial robotics CSV BOM mixing clean suppliers (Bosch GmbH, Fanuc Corp) with restricted entities (Huawei Technologies, HiSilicon) plus a corrupted PDF upload.",
    asOfDate: "2026-12-20",
    answerKeyMarkdown: [
      "# Golden Answer Key — Sanctions & Corrupt File Packet",
      "",
      "- **Expected BOM parts:** 4 parts (`847950`, `854231`, `850152`, `850440`)",
      "- **Corrupt upload handling:** `corrupt-cert.pdf` MUST be reported as `error` with an honest gap notice and zero crash.",
      "- **Expected sanctions verdicts:** `Huawei Technologies Co., Ltd.` = confirmed match, `HiSilicon` = confirmed match, `Bosch GmbH` = no match.",
      "- **Expected India duty on 847950 (Industrial Robots):** CN -> IN = `8.25%` (7.5% BCD + 0.75% SWS); JP -> IN = `0%` (India-Japan CEPA FTA).",
    ].join("\n"),
    buildFiles: () => [
      makeTextFile(
        "bom-robotics-vendors.csv",
        [
          "Part Name,Origin Country,Supplier,HS Code,Part Number",
          "6-Axis Robotic Arm,JP,Fanuc Corp,847950,RBT-600",
          "Edge Vision SoC,CN,HiSilicon,854231,SOC-910",
          'Radio Telemetry Module,CN,"Huawei Technologies Co., Ltd.",851762,RF-5G',
          "Servo Drive Motor,DE,Bosch GmbH,850152,SRV-12",
        ].join("\n")
      ),
      makeCorruptPdfFile("corrupt-cert.pdf"),
    ],
  },
  {
    id: "eu-india-cleantech",
    title: "EU & India Clean-Tech Duty Packet",
    summary:
      "3-part solar and storage CSV BOM plus an EU Batteries Regulation declaration testing EU TARIC inheritance into Germany and India CBIC BCD + 10% SWS stacking.",
    asOfDate: "2026-12-20",
    answerKeyMarkdown: [
      "# Golden Answer Key — EU & India Clean-Tech Duty Packet",
      "",
      "- **Expected BOM parts:** 3 parts (`854143`, `850760`, `850440`)",
      "- **CN -> DE (inherited from EU TARIC):** `850760` = `2.7%` base MFN",
      "- **CN -> IN (India CBIC BCD + 10% SWS):** `854143` = `44%`, `850760` = `22%`, `850440` = `16.5%`",
      "- **Germany laws retrieved:** Direct German (`de-battg-elektrog-ear`) + inherited EU (`eu-reg-2023-1542`)",
    ].join("\n"),
    buildFiles: () => [
      makeTextFile(
        "bom-cleantech-solar.csv",
        [
          "Part Name,Origin Country,Supplier,HS Code,Part Number",
          "Solar PV Module,CN,Longi Solar Energy,854143,SOL-550W",
          "LMT Storage Battery,CN,BYD Battery Co.,850760,LMT-48K",
          "Grid-Tie Inverter,MY,Delta Malaysia Sdn,850440,INV-10K",
        ].join("\n")
      ),
      makePdfFile("eu-doc-2023-1542.pdf", [
        "EU DECLARATION OF CONFORMITY",
        "Standard: EU 2023/1542",
        "Covered Model: LMT-48K",
        "Testing Lab: TUV SUD Notified Body",
        "Issue Date: 2025-03-10",
        "Expiry Date: 2029-03-10",
      ]),
    ],
  },
];

export function buildGoldenPacketZip(
  packetId: string
): { filename: string; buffer: Buffer } | null {
  const def = PUBLIC_GOLDEN_PACKETS.find((p) => p.id === packetId);
  if (!def) return null;
  const zip = new AdmZip();
  for (const f of def.buildFiles()) {
    zip.addFile(f.originalname, f.buffer);
  }
  zip.addFile("ANSWER_KEY.md", Buffer.from(def.answerKeyMarkdown, "utf8"));
  return {
    filename: `${def.id}.zip`,
    buffer: zip.toBuffer(),
  };
}

function approxEq(a: number | null | undefined, b: number, eps = 0.05): boolean {
  return typeof a === "number" && Number.isFinite(a) && Math.abs(a - b) <= eps;
}

function toCertRecordsFromExtracted(
  extracted: Array<{
    standard: string;
    modelNumber: string | null;
    accreditationLab: string | null;
    issueDate: string | null;
    expiryDate: string | null;
    sourceFile?: string;
  }>
): CertificateRecord[] {
  return extracted.map((c, idx) => ({
    id: `golden-cert-${idx}`,
    sessionId: "golden-suite",
    standard: c.standard,
    modelNumber: c.modelNumber ?? "",
    issuer: c.accreditationLab ?? "Lab",
    filename: c.sourceFile ?? "upload.pdf",
    verified: true,
    issueDate: c.issueDate,
    expiryDate: c.expiryDate,
    createdAt: "2026-12-20T00:00:00Z",
  }));
}

function summarizeChecks(checks: GoldenCheckResult[]) {
  const passedChecks = checks.filter((c) => c.passed).length;
  const totalChecks = checks.length;
  return {
    passedChecks,
    totalChecks,
    allPassed: totalChecks > 0 && passedChecks === totalChecks,
  };
}

function makeTrackSummary(
  id: GoldenTrackId,
  label: string,
  description: string,
  checks: GoldenCheckResult[]
): GoldenTrackSummary {
  const passedChecks = checks.filter((c) => c.passed).length;
  const totalChecks = checks.length;
  return {
    id,
    label,
    description,
    passedChecks,
    totalChecks,
    passRatePct: totalChecks > 0 ? Math.round((passedChecks / totalChecks) * 100) : 0,
  };
}

export async function runGoldenVerificationSuite(): Promise<GoldenSuiteReport> {
  const tariffStats = getTariffBridgeStats();
  const sanctionsCoverage = getSanctionsCoverageStatus();
  const liveTariffsLoaded = tariffStats.activeTariffLanesCount > 0;
  const liveSanctionsLoaded = sanctionsCoverage.verifiedFull;

  const trackBuckets: Record<GoldenTrackId, GoldenCheckResult[]> = {
    multifile_bom_certs: [],
    bitemporal_laws_expiry: [],
    tariff_duty_math: [],
    sanctions_precision: [],
    human_vs_agent_search: [],
    sealed_hidden_holdout: [],
  };

  const publicPackets: GoldenPacketReport[] = [];

  // -------------------- PUBLIC PACKET 1: clean-ebike-pass-nyc --------------------
  {
    const def = PUBLIC_GOLDEN_PACKETS[0];
    const files = def.buildFiles();
    const ingest = await ingestUploadedFiles({
      files,
      asOfDate: def.asOfDate,
      skipExternalCalls: true,
    });
    const certs = toCertRecordsFromExtracted(ingest.extractedCertificates);
    const batProduct: ProductSpec = {
      id: "gold-bat-1",
      name: "Replacement Battery",
      type: "replacement_battery",
      modelNumber: "BAT-X100",
      isStandalone: true,
      isRefurbished: false,
    };
    const nycEval = await evaluateSingleJurisdiction({
      jurisdictionId: "nyc",
      product: batProduct,
      facts: {
        isStandalone: true,
        isRefurbished: false,
        salesChannel: "online",
        asOfDate: def.asOfDate,
        knownDestination: true,
      },
      certificates: certs,
      records: SEED_REGULATORY_RECORDS,
      skipExternalCalls: true,
    });
    const cnUs = queryEffectiveLaneTariffs({
      hs6Code: "850760",
      originId: "cn",
      destinationId: "us",
      asOfDate: def.asOfDate,
    })[0];
    const boschHits = screenEntitiesLocally({ name: "Bosch GmbH", country: "DE" });

    const cParts: GoldenCheckResult = {
      id: "p1-parts",
      label: "Extracts all 4 CSV BOM parts & HS codes",
      expected: "4 parts with HS6 850760",
      actual: `${ingest.extractedParts.length} parts`,
      passed:
        ingest.extractedParts.length === 4 &&
        ingest.extractedParts.some((p) => p.hsCode?.replace(/\D/g, "").startsWith("850760")),
    };
    const cCerts: GoldenCheckResult = {
      id: "p1-certs",
      label: "Reads UL 2271 & UN 38.3 per file with model BAT-X100",
      expected: "2 certs with exact source files",
      actual: `${certs.length} certs (${certs.map((c) => `${c.standard}:${c.filename}`).join(", ")})`,
      passed:
        certs.some((c) => c.standard === "UL 2271" && c.modelNumber === "BAT-X100" && c.filename === "ul2271-bat-x100.pdf") &&
        certs.some((c) => c.standard === "UN 38.3" && c.modelNumber === "BAT-X100" && c.filename === "un383-bat-x100.pdf"),
    };
    const cNyc: GoldenCheckResult = {
      id: "p1-nyc",
      label: "NYC readiness verdict with valid unexpired certs",
      expected: "ready",
      actual: nycEval.status,
      passed: nycEval.status === "ready",
    };
    const cDuty: GoldenCheckResult = {
      id: "p1-duty",
      label: "CN -> US lithium battery (850760) stacked duty",
      expected: "28.4%",
      actual: cnUs ? `${cnUs.stackedNonFtaPct}%` : "tariff cache empty",
      passed: approxEq(cnUs?.stackedNonFtaPct, 28.4),
    };
    const cBosch: GoldenCheckResult = {
      id: "p1-bosch",
      label: "Clean vendor Bosch GmbH returns no false sanctions match",
      expected: "0 confirmed matches",
      actual: `${boschHits.filter((h) => h.verdict === "confirmed_match").length} confirmed matches`,
      passed: boschHits.filter((h) => h.verdict === "confirmed_match").length === 0,
    };

    const checks = [cParts, cCerts, cNyc, cDuty, cBosch];
    trackBuckets.multifile_bom_certs.push(cParts, cCerts);
    trackBuckets.bitemporal_laws_expiry.push(cNyc);
    trackBuckets.tariff_duty_math.push(cDuty);
    trackBuckets.sanctions_precision.push(cBosch);
    publicPackets.push({
      id: def.id,
      title: def.title,
      summary: def.summary,
      files: files.map((f) => f.originalname),
      asOfDate: def.asOfDate,
      ...summarizeChecks(checks),
      checks,
    });
  }

  // -------------------- PUBLIC PACKET 2: cert-trap-bitemporal --------------------
  {
    const def = PUBLIC_GOLDEN_PACKETS[1];
    const files = def.buildFiles();
    const ingest = await ingestUploadedFiles({
      files,
      asOfDate: def.asOfDate,
      skipExternalCalls: true,
    });
    const certs = toCertRecordsFromExtracted(ingest.extractedCertificates);
    const ul2271 = certs.find((c) => c.standard === "UL 2271");
    const ul2849 = certs.find((c) => c.standard === "UL 2849");
    const trapProduct: ProductSpec = {
      id: "gold-bat-2",
      name: "Replacement Battery",
      type: "replacement_battery",
      modelNumber: "BAT-X200",
      isStandalone: true,
      isRefurbished: false,
    };

    const nyc2025 = await evaluateSingleJurisdiction({
      jurisdictionId: "nyc",
      product: trapProduct,
      facts: { isStandalone: true, isRefurbished: false, salesChannel: "online", asOfDate: "2025-06-15", knownDestination: true },
      certificates: certs,
      records: SEED_REGULATORY_RECORDS,
      skipExternalCalls: true,
    });
    const nyc2026 = await evaluateSingleJurisdiction({
      jurisdictionId: "nyc",
      product: trapProduct,
      facts: { isStandalone: true, isRefurbished: false, salesChannel: "online", asOfDate: "2026-12-20", knownDestination: true },
      certificates: certs,
      records: SEED_REGULATORY_RECORDS,
      skipExternalCalls: true,
    });
    const cn2025 = await evaluateSingleJurisdiction({
      jurisdictionId: "cn",
      product: trapProduct,
      facts: { isStandalone: true, isRefurbished: false, salesChannel: "online", asOfDate: "2025-06-15", knownDestination: true },
      certificates: certs,
      records: SEED_REGULATORY_RECORDS,
      skipExternalCalls: true,
    });
    const cn2026 = await evaluateSingleJurisdiction({
      jurisdictionId: "cn",
      product: trapProduct,
      facts: { isStandalone: true, isRefurbished: false, salesChannel: "online", asOfDate: "2026-12-20", knownDestination: true },
      certificates: certs,
      records: SEED_REGULATORY_RECORDS,
      skipExternalCalls: true,
    });

    const cIso: GoldenCheckResult = {
      id: "p2-isolation",
      label: "Per-file cert isolation keeps models & expiry dates separate",
      expected: "UL 2271=BAT-X200 (2025-08-31), UL 2849=WRONG-999 (2028-01-01)",
      actual: `UL 2271=${ul2271?.modelNumber ?? "none"} (${ul2271?.expiryDate ?? "none"}), UL 2849=${ul2849?.modelNumber ?? "none"} (${ul2849?.expiryDate ?? "none"})`,
      passed:
        ul2271?.modelNumber === "BAT-X200" &&
        ul2271?.expiryDate === "2025-08-31" &&
        ul2849?.modelNumber === "WRONG-999" &&
        ul2849?.expiryDate === "2028-01-01",
    };
    const cExpGap: GoldenCheckResult = {
      id: "p2-gap",
      label: "Uploader flags expired cert notice by filename",
      expected: "gap mentioning expired + ul2271-expired.pdf",
      actual: ingest.gapsAndRisks.join(" | ") || "no gaps",
      passed: ingest.gapsAndRisks.some(
        (g) => /expired/i.test(g) && g.includes("ul2271-expired.pdf")
      ),
    };
    const cPitPass: GoldenCheckResult = {
      id: "p2-pit-2025",
      label: "On 2025-06-15, BAT-X200 UL 2271 passes before expiry",
      expected: "ready",
      actual: nyc2025.status,
      passed: nyc2025.status === "ready",
    };
    const cPitFail: GoldenCheckResult = {
      id: "p2-pit-2026",
      label: "On 2026-12-20, BAT-X200 UL 2271 fails as expired",
      expected: "needs_evidence (mentions expired)",
      actual: `${nyc2026.status} (${nyc2026.activeChecks.find((c) => c.outcome === "fail")?.reason ?? "no fail"})`,
      passed:
        nyc2026.status === "needs_evidence" &&
        nyc2026.activeChecks.some((c) => c.outcome === "fail" && /expired/i.test(c.reason)),
    };
    const cCnSwitch: GoldenCheckResult = {
      id: "p2-cn-ccc-date",
      label: "China SAMR CCC switches on exactly 2025-11-01",
      expected: "inactive on 2025-06-15, active on 2026-12-20",
      actual: `2025=${cn2025.activeChecks.length} checks, 2026=${cn2026.activeChecks.length} checks`,
      passed:
        !cn2025.activeChecks.some((c) => c.instrumentId === "cn-samr-ccc-2025") &&
        cn2026.activeChecks.some((c) => c.instrumentId === "cn-samr-ccc-2025"),
    };

    const checks = [cIso, cExpGap, cPitPass, cPitFail, cCnSwitch];
    trackBuckets.multifile_bom_certs.push(cIso, cExpGap);
    trackBuckets.bitemporal_laws_expiry.push(cPitPass, cPitFail, cCnSwitch);
    publicPackets.push({
      id: def.id,
      title: def.title,
      summary: def.summary,
      files: files.map((f) => f.originalname),
      asOfDate: def.asOfDate,
      ...summarizeChecks(checks),
      checks,
    });
  }

  // -------------------- PUBLIC PACKET 3: sanctions-and-corrupt-pdf --------------------
  {
    const def = PUBLIC_GOLDEN_PACKETS[2];
    const files = def.buildFiles();
    const ingest = await ingestUploadedFiles({
      files,
      asOfDate: def.asOfDate,
      skipExternalCalls: true,
    });
    const huaweiHits = screenEntitiesLocally({ name: "Huawei" });
    const hisiliconHits = screenEntitiesLocally({ name: "HiSilicon" });
    const boschHits = screenEntitiesLocally({ name: "Bosch GmbH" });
    const cnInRobot = queryEffectiveLaneTariffs({
      hs6Code: "847950",
      originId: "cn",
      destinationId: "in",
      asOfDate: def.asOfDate,
    })[0];
    const jpInRobot = queryEffectiveLaneTariffs({
      hs6Code: "847950",
      originId: "jp",
      destinationId: "in",
      asOfDate: def.asOfDate,
    })[0];

    const cParts: GoldenCheckResult = {
      id: "p3-parts",
      label: "Extracts all 4 robotics CSV BOM parts even alongside corrupt PDF",
      expected: "4 parts",
      actual: `${ingest.extractedParts.length} parts`,
      passed: ingest.extractedParts.length === 4,
    };
    const cCorrupt: GoldenCheckResult = {
      id: "p3-corrupt",
      label: "Flags corrupt-cert.pdf honestly without crashing",
      expected: "status=error with gap notice",
      actual: ingest.filesProcessed.find((f) => f.name === "corrupt-cert.pdf")?.status ?? "missing",
      passed:
        ingest.filesProcessed.find((f) => f.name === "corrupt-cert.pdf")?.status === "error" &&
        ingest.gapsAndRisks.some((g) => g.includes("corrupt-cert.pdf")),
    };
    const cHuawei: GoldenCheckResult = {
      id: "p3-huawei",
      label: "Flags Huawei as confirmed sanctions match",
      expected: "confirmed_match",
      actual: huaweiHits[0]?.verdict ?? (liveSanctionsLoaded ? "no_match" : "sanctions cache empty"),
      passed: huaweiHits.some((h) => h.verdict === "confirmed_match"),
    };
    const cHiSilicon: GoldenCheckResult = {
      id: "p3-hisilicon",
      label: "Flags HiSilicon alias/subsidiary as confirmed sanctions match",
      expected: "confirmed_match",
      actual: hisiliconHits[0]?.verdict ?? (liveSanctionsLoaded ? "no_match" : "sanctions cache empty"),
      passed: hisiliconHits.some((h) => h.verdict === "confirmed_match"),
    };
    const cClean: GoldenCheckResult = {
      id: "p3-bosch",
      label: "Clears Bosch GmbH with zero confirmed matches",
      expected: "0 confirmed matches",
      actual: `${boschHits.filter((h) => h.verdict === "confirmed_match").length} confirmed matches`,
      passed: boschHits.filter((h) => h.verdict === "confirmed_match").length === 0,
    };
    const cRobotDuty: GoldenCheckResult = {
      id: "p3-robot-duty",
      label: "India 847950 duty: CN 8.25% stacked vs JP 0% CEPA FTA",
      expected: "CN=8.25%, JP FTA=0%",
      actual:
        cnInRobot && jpInRobot
          ? `CN=${cnInRobot.stackedNonFtaPct}%, JP FTA=${jpInRobot.bestFtaPct ?? "none"}%`
          : "tariff cache empty",
      passed:
        approxEq(cnInRobot?.stackedNonFtaPct, 8.25) &&
        approxEq(jpInRobot?.bestFtaPct, 0),
    };

    const checks = [cParts, cCorrupt, cHuawei, cHiSilicon, cClean, cRobotDuty];
    trackBuckets.multifile_bom_certs.push(cParts, cCorrupt);
    trackBuckets.sanctions_precision.push(cHuawei, cHiSilicon, cClean);
    trackBuckets.tariff_duty_math.push(cRobotDuty);
    publicPackets.push({
      id: def.id,
      title: def.title,
      summary: def.summary,
      files: files.map((f) => f.originalname),
      asOfDate: def.asOfDate,
      ...summarizeChecks(checks),
      checks,
    });
  }

  // -------------------- PUBLIC PACKET 4: eu-india-cleantech --------------------
  {
    const def = PUBLIC_GOLDEN_PACKETS[3];
    const files = def.buildFiles();
    const ingest = await ingestUploadedFiles({
      files,
      asOfDate: def.asOfDate,
      skipExternalCalls: true,
    });
    const cnDeBat = queryEffectiveLaneTariffs({
      hs6Code: "850760",
      originId: "cn",
      destinationId: "de",
      asOfDate: def.asOfDate,
    })[0];
    const cnInSolar = queryEffectiveLaneTariffs({
      hs6Code: "854143",
      originId: "cn",
      destinationId: "in",
      asOfDate: def.asOfDate,
    })[0];
    const cnInBat = queryEffectiveLaneTariffs({
      hs6Code: "850760",
      originId: "cn",
      destinationId: "in",
      asOfDate: def.asOfDate,
    })[0];
    const cnInInv = queryEffectiveLaneTariffs({
      hs6Code: "850440",
      originId: "cn",
      destinationId: "in",
      asOfDate: def.asOfDate,
    })[0];
    const deReport = await evaluateSingleJurisdiction({
      jurisdictionId: "de",
      product: { id: "gold-lmt", name: "LMT Storage Battery", type: "replacement_battery", modelNumber: "LMT-48K", isStandalone: true },
      facts: { isStandalone: true, isRefurbished: false, salesChannel: "b2b", asOfDate: def.asOfDate, knownDestination: true },
      certificates: toCertRecordsFromExtracted(ingest.extractedCertificates),
      records: SEED_REGULATORY_RECORDS,
      skipExternalCalls: true,
    });

    const cParts: GoldenCheckResult = {
      id: "p4-parts",
      label: "Extracts all 3 solar/storage CSV BOM parts",
      expected: "3 parts",
      actual: `${ingest.extractedParts.length} parts`,
      passed: ingest.extractedParts.length === 3,
    };
    const cEuInherit: GoldenCheckResult = {
      id: "p4-eu-duty",
      label: "CN -> DE inherits EU TARIC 2.7% on 850760",
      expected: "2.7% (inherited from EU)",
      actual: cnDeBat ? `${cnDeBat.stackedNonFtaPct}%` : "tariff cache empty",
      passed:
        approxEq(cnDeBat?.stackedNonFtaPct, 2.7) &&
        Boolean(cnDeBat?.breakdown.some((b) => /inherited from EU/i.test(b.legalCitation))),
    };
    const cInStack: GoldenCheckResult = {
      id: "p4-in-stack",
      label: "CN -> IN stacks BCD + 10% SWS (solar 44%, battery 22%, inverter 16.5%)",
      expected: "44% / 22% / 16.5%",
      actual:
        cnInSolar && cnInBat && cnInInv
          ? `${cnInSolar.stackedNonFtaPct}% / ${cnInBat.stackedNonFtaPct}% / ${cnInInv.stackedNonFtaPct}%`
          : "tariff cache empty",
      passed:
        approxEq(cnInSolar?.stackedNonFtaPct, 44) &&
        approxEq(cnInBat?.stackedNonFtaPct, 22) &&
        approxEq(cnInInv?.stackedNonFtaPct, 16.5),
    };
    const cDeLaws: GoldenCheckResult = {
      id: "p4-de-laws",
      label: "Germany resolves Place-Tree chain (de -> eu) with EU Batteries Regulation",
      expected: "chain de->eu + eu-reg-2023-1542",
      actual: `chain=${deReport.jurisdictionChain.join("->")}`,
      passed:
        deReport.jurisdictionChain.join("->") === "de->eu" &&
        deReport.activeChecks.some((c) => c.instrumentId === "eu-reg-2023-1542") &&
        SEED_REGULATORY_RECORDS.some((r) => r.id === "de-battg-elektrog-ear"),
    };

    const checks = [cParts, cEuInherit, cInStack, cDeLaws];
    trackBuckets.multifile_bom_certs.push(cParts);
    trackBuckets.tariff_duty_math.push(cEuInherit, cInStack);
    trackBuckets.bitemporal_laws_expiry.push(cDeLaws);
    publicPackets.push({
      id: def.id,
      title: def.title,
      summary: def.summary,
      files: files.map((f) => f.originalname),
      asOfDate: def.asOfDate,
      ...summarizeChecks(checks),
      checks,
    });
  }

  // ==================== SEALED HIDDEN HOLDOUT TRACKS (H7–H12) ====================
  const hiddenTrackReports: GoldenSuiteReport["hiddenHoldoutSummary"]["tracks"] = [];

  // H7: Unseen Precision Ag-Tech CSV BOM
  {
    const h7Ingest = await ingestUploadedFiles({
      files: [
        makeTextFile(
          "agtech-bom.csv",
          [
            "Part Name,Origin Country,Supplier,HS Code",
            "Precision Seed Drill,CN,AgriMech Suzhou,843231",
            "Soil Moisture Sensor,CN,SensoField Ltd,903180",
          ].join("\n")
        ),
      ],
      asOfDate: "2026-12-20",
      skipExternalCalls: true,
    });
    const dDrill = queryEffectiveLaneTariffs({ hs6Code: "843231", originId: "cn", destinationId: "in", asOfDate: "2026-12-20" })[0];
    const dSensor = queryEffectiveLaneTariffs({ hs6Code: "903180", originId: "cn", destinationId: "in", asOfDate: "2026-12-20" })[0];
    const checks: GoldenCheckResult[] = [
      {
        id: "h7-parse-no-ebike",
        label: "H7: Ag-Tech CSV parsed with zero e-bike fallback",
        expected: "2 parts, no e-bike",
        actual: `${h7Ingest.extractedParts.length} parts`,
        passed:
          h7Ingest.extractedParts.length === 2 &&
          !/e-bike|ebike|battery/i.test(h7Ingest.projectTitle),
      },
      {
        id: "h7-duties",
        label: "H7: India duty stack on seed drill & soil sensor",
        expected: "8.25% / 8.25%",
        actual: dDrill && dSensor ? `${dDrill.stackedNonFtaPct}% / ${dSensor.stackedNonFtaPct}%` : "empty",
        passed: approxEq(dDrill?.stackedNonFtaPct, 8.25) && approxEq(dSensor?.stackedNonFtaPct, 8.25),
      },
    ];
    trackBuckets.sealed_hidden_holdout.push(...checks);
    hiddenTrackReports.push({ id: "H7", label: "Unseen Precision Ag-Tech Packet", ...summarizeChecks(checks) });
  }

  // H8: Unseen Biotech Lab TSV BOM + Japan–India CEPA
  {
    const h8Ingest = await ingestUploadedFiles({
      files: [
        makeTextFile(
          "biotech-lab.tsv",
          [
            "Part Name\tOrigin Country\tSupplier\tHS Code",
            "Optical Analyzer Module\tJP\tShimadzu Corp\t902750",
            "PCR Thermal Cycler\tCN\tBioTherm Suzhou\t902789",
          ].join("\n"),
          "text/tab-separated-values"
        ),
      ],
      asOfDate: "2026-12-20",
      skipExternalCalls: true,
    });
    const jpAnalyzer = queryEffectiveLaneTariffs({ hs6Code: "902750", originId: "jp", destinationId: "in", asOfDate: "2026-12-20" })[0];
    const checks: GoldenCheckResult[] = [
      {
        id: "h8-tsv-parse",
        label: "H8: Biotech TSV parsed cleanly without battery bleed",
        expected: "2 parts",
        actual: `${h8Ingest.extractedParts.length} parts`,
        passed:
          h8Ingest.extractedParts.length === 2 &&
          h8Ingest.extractedParts.some((p) => p.hsCode === "902750"),
      },
      {
        id: "h8-cepa",
        label: "H8: JP -> IN optical analyzer CEPA preference vs MFN",
        expected: "MFN=8.25%, FTA=0%",
        actual: jpAnalyzer ? `MFN=${jpAnalyzer.stackedNonFtaPct}%, FTA=${jpAnalyzer.bestFtaPct ?? "none"}%` : "empty",
        passed: approxEq(jpAnalyzer?.stackedNonFtaPct, 8.25) && approxEq(jpAnalyzer?.bestFtaPct, 0),
      },
    ];
    trackBuckets.sealed_hidden_holdout.push(...checks);
    hiddenTrackReports.push({ id: "H8", label: "Unseen Biotech TSV & CEPA Packet", ...summarizeChecks(checks) });
  }

  // H9: Unseen Drone / UAV Packet
  {
    const h9Ingest = await ingestUploadedFiles({
      files: [
        makeTextFile(
          "uav-bom.csv",
          [
            "Part Name,Origin Country,Supplier,HS Code",
            "Autonomous Sprayer Drone,CN,SkyField UAV,880622",
            "Flight Control IC,TW,AeroChip Taiwan,854231",
          ].join("\n")
        ),
      ],
      asOfDate: "2026-12-20",
      skipExternalCalls: true,
    });
    const droneIn = queryEffectiveLaneTariffs({ hs6Code: "880622", originId: "cn", destinationId: "in", asOfDate: "2026-12-20" })[0];
    const checks: GoldenCheckResult[] = [
      {
        id: "h9-drone-law",
        label: "H9: Drone BOM parsed and India DGCA Drone Rules present",
        expected: "2 parts + DGCA law",
        actual: `${h9Ingest.extractedParts.length} parts`,
        passed:
          h9Ingest.extractedParts.length === 2 &&
          SEED_REGULATORY_RECORDS.some((r) => r.id === "in-dgca-drone-rules-2021"),
      },
      {
        id: "h9-drone-duty",
        label: "H9: CN -> IN drone (880622) stacked duty",
        expected: "11%",
        actual: droneIn ? `${droneIn.stackedNonFtaPct}%` : "empty",
        passed: approxEq(droneIn?.stackedNonFtaPct, 11),
      },
    ];
    trackBuckets.sealed_hidden_holdout.push(...checks);
    hiddenTrackReports.push({ id: "H9", label: "Unseen Drone / UAV Packet", ...summarizeChecks(checks) });
  }

  // H10: Point-in-Time Historical Law Rewind (4 dates)
  {
    const ebike: ProductSpec = { id: "h10-bike", name: "Complete E-bike", type: "ebike", modelNumber: "EB-10", isStandalone: false };
    const nycBefore = await evaluateSingleJurisdiction({
      jurisdictionId: "nyc",
      product: ebike,
      facts: { isStandalone: false, isRefurbished: false, salesChannel: "online", asOfDate: "2023-06-01", knownDestination: true },
      certificates: [],
      records: SEED_REGULATORY_RECORDS,
      skipExternalCalls: true,
    });
    const nysBefore = await evaluateSingleJurisdiction({
      jurisdictionId: "nys",
      product: ebike,
      facts: { isStandalone: false, isRefurbished: false, salesChannel: "online", asOfDate: "2024-06-01", knownDestination: true },
      certificates: [],
      records: SEED_REGULATORY_RECORDS,
      skipExternalCalls: true,
    });
    const njBefore = await evaluateSingleJurisdiction({
      jurisdictionId: "nj",
      product: ebike,
      facts: { isStandalone: false, isRefurbished: false, salesChannel: "online", asOfDate: "2025-05-01", knownDestination: true },
      certificates: [],
      records: SEED_REGULATORY_RECORDS,
      skipExternalCalls: true,
    });
    const njAfter = await evaluateSingleJurisdiction({
      jurisdictionId: "nj",
      product: ebike,
      facts: { isStandalone: false, isRefurbished: false, salesChannel: "online", asOfDate: "2025-08-01", knownDestination: true },
      certificates: [],
      records: SEED_REGULATORY_RECORDS,
      skipExternalCalls: true,
    });
    const checks: GoldenCheckResult[] = [
      {
        id: "h10-nyc-2023",
        label: "H10: NYC Local Law 39 inactive on 2023-06-01",
        expected: "not active",
        actual: nycBefore.activeChecks.some((c) => c.instrumentId === "nyc-ul2849-ebike-system") ? "active" : "inactive",
        passed: !nycBefore.activeChecks.some((c) => c.instrumentId === "nyc-ul2849-ebike-system"),
      },
      {
        id: "h10-nys-nj",
        label: "H10: NY § 495-a & NJ P.L. 2025 c. 285 honor exact effective dates & pending bill stays separate",
        expected: "exact date gating",
        actual: `nysBefore=${nysBefore.activeChecks.some((c) => c.instrumentId === "nys-gbl-495a")}, njBefore=${njBefore.activeChecks.some((c) => c.instrumentId === "nj-pl2025-c285")}, njAfter=${njAfter.activeChecks.some((c) => c.instrumentId === "nj-pl2025-c285")}`,
        passed:
          !nysBefore.activeChecks.some((c) => c.instrumentId === "nys-gbl-495a") &&
          !njBefore.activeChecks.some((c) => c.instrumentId === "nj-pl2025-c285") &&
          njAfter.activeChecks.some((c) => c.instrumentId === "nj-pl2025-c285") &&
          !njAfter.activeChecks.some((c) => c.instrumentId === "nyc-int-1189-2026-pending"),
      },
    ];
    trackBuckets.bitemporal_laws_expiry.push(...checks);
    trackBuckets.sealed_hidden_holdout.push(...checks);
    hiddenTrackReports.push({ id: "H10", label: "Point-in-Time Law Rewind", ...summarizeChecks(checks) });
  }

  // H11: Human vs. Non-Human (Agent / Automated) Search Split
  {
    const navShortcut = inferProductsFromQuestion("open suppliers", []);
    const switchProd = inferProductsFromQuestion("switch this to a precision seed drill", [
      { id: "old", name: "Complete E-bike", type: "ebike", isStandalone: false },
    ]);
    const negPivot = inferStopsFromQuestion("ship to Germany instead of India", [
      { id: "cn", role: "origin" },
      { id: "in", role: "sell" },
    ]);
    const machine1 = queryEffectiveLaneTariffs({ hs6Code: "850760", originId: "cn", destinationId: "in", asOfDate: "2026-12-20" });
    const machine2 = queryEffectiveLaneTariffs({ hs6Code: "850760", originId: "cn", destinationId: "in", asOfDate: "2026-12-20" });

    const cHuman: GoldenCheckResult = {
      id: "h11-human",
      label: "Human queries: nav shortcut stays blank, product switch & negated pivot work",
      expected: "0 inferred on nav, switched product, destination=de",
      actual: `nav=${navShortcut.products.length}, prod=${switchProd.products[0]?.name ?? "none"}, dest=${negPivot.stops.map((s) => s.id).join("->")}`,
      passed:
        navShortcut.products.length === 0 &&
        /seed drill/i.test(switchProd.products[0]?.name ?? "") &&
        negPivot.stops.some((s) => s.id === "de") &&
        !negPivot.stops.some((s) => s.id === "in"),
    };
    const cAgent: GoldenCheckResult = {
      id: "h11-agent",
      label: "Automated/Agent queries: identical deterministic results on repeat lookup",
      expected: "identical non-empty structured tariff output",
      actual: `len1=${machine1.length}, len2=${machine2.length}, same=${JSON.stringify(machine1[0]?.stackedNonFtaPct) === JSON.stringify(machine2[0]?.stackedNonFtaPct)}`,
      passed:
        machine1.length > 0 &&
        machine1.length === machine2.length &&
        machine1[0]?.stackedNonFtaPct === machine2[0]?.stackedNonFtaPct,
    };
    trackBuckets.human_vs_agent_search.push(cHuman, cAgent);
    trackBuckets.sealed_hidden_holdout.push(cHuman, cAgent);
    hiddenTrackReports.push({ id: "H11", label: "Human vs. Agent Search Split", ...summarizeChecks([cHuman, cAgent]) });
  }

  // H12: Adversarial / Poisoned Ingestion & Authority Isolation
  {
    const noisyGate = evaluateWapGate("buy cheap click here 404 not found", "Menu Home");
    const conflictingAi: RawRegulatoryRecord = {
      ...SEED_REGULATORY_RECORDS[0],
      id: "ai-conflict-override-test",
      perspective: "ai_research",
      mandatory: true,
      requiredStandardCode: "FAKE-CERT-999",
    };
    const isolatedEval = await evaluateSingleJurisdiction({
      jurisdictionId: "nyc",
      product: { id: "h12-bat", name: "Replacement Battery", type: "replacement_battery", modelNumber: "BAT-X100", isStandalone: true },
      facts: { isStandalone: true, isRefurbished: false, salesChannel: "online", asOfDate: "2026-12-20", knownDestination: true },
      certificates: [
        { id: "c1", sessionId: "h12", standard: "UL 2271", modelNumber: "BAT-X100", issuer: "UL", filename: "ok.pdf", verified: true, expiryDate: "2028-01-01", createdAt: "2026-12-20T00:00:00Z" },
      ],
      records: [...SEED_REGULATORY_RECORDS, conflictingAi],
      skipExternalCalls: true,
    });
    const siemensClean = screenEntitiesLocally({ name: "Siemens AG", country: "DE" });

    const cPoison: GoldenCheckResult = {
      id: "h12-poison",
      label: "H12: Quality gate quarantines noisy/spam snippet",
      expected: "accepted=false",
      actual: `accepted=${noisyGate.accepted}`,
      passed: !noisyGate.accepted,
    };
    const cAuth: GoldenCheckResult = {
      id: "h12-authority",
      label: "H12: Conflicting ai_research lead cannot override official policy_owner verdict",
      expected: "ready (no FAKE-CERT-999 check)",
      actual: isolatedEval.status,
      passed:
        isolatedEval.status === "ready" &&
        !isolatedEval.activeChecks.some((c) => c.requiredStandardCode === "FAKE-CERT-999"),
    };
    const cLookalike: GoldenCheckResult = {
      id: "h12-clean-lookalike",
      label: "H12: Clean enterprise Siemens AG triggers zero confirmed sanctions hits",
      expected: "0 confirmed matches",
      actual: `${siemensClean.filter((h) => h.verdict === "confirmed_match").length} confirmed matches`,
      passed: siemensClean.filter((h) => h.verdict === "confirmed_match").length === 0,
    };
    trackBuckets.sanctions_precision.push(cLookalike);
    trackBuckets.sealed_hidden_holdout.push(cPoison, cAuth, cLookalike);
    hiddenTrackReports.push({
      id: "H12",
      label: "Adversarial & Authority Isolation",
      ...summarizeChecks([cPoison, cAuth, cLookalike]),
    });
  }

  const tracks: GoldenTrackSummary[] = [
    makeTrackSummary(
      "multifile_bom_certs",
      "Multi-File BOM & Certs",
      "CSV/TSV parsing, per-file certificate isolation, and corrupt-PDF handling.",
      trackBuckets.multifile_bom_certs
    ),
    makeTrackSummary(
      "bitemporal_laws_expiry",
      "Point-in-Time Laws & Expiry",
      "Certificate expiration and statute effective-date switching across history.",
      trackBuckets.bitemporal_laws_expiry
    ),
    makeTrackSummary(
      "tariff_duty_math",
      "Customs Duty Math",
      "Stacked U.S., EU TARIC inheritance, India BCD + SWS, and FTA rates.",
      trackBuckets.tariff_duty_math
    ),
    makeTrackSummary(
      "sanctions_precision",
      "Sanctions Precision",
      "Confirmed restricted alias hits vs. zero false alarms on clean companies.",
      trackBuckets.sanctions_precision
    ),
    makeTrackSummary(
      "human_vs_agent_search",
      "Human vs. Agent Search",
      "Messy human prompts & pivots vs. repeatable deterministic API queries.",
      trackBuckets.human_vs_agent_search
    ),
    makeTrackSummary(
      "sealed_hidden_holdout",
      "Sealed Hidden Holdout",
      "6 unseen industry, TSV, rewind, search, and adversarial tracks (H7-H12).",
      trackBuckets.sealed_hidden_holdout
    ),
  ];

  const allUniqueChecks = new Map<string, GoldenCheckResult>();
  for (const list of Object.values(trackBuckets)) {
    for (const c of list) allUniqueChecks.set(c.id, c);
  }
  const uniqueArr = Array.from(allUniqueChecks.values());
  const passedChecks = uniqueArr.filter((c) => c.passed).length;
  const totalChecks = uniqueArr.length;

  const hPassed = trackBuckets.sealed_hidden_holdout.filter((c) => c.passed).length;
  const hTotal = trackBuckets.sealed_hidden_holdout.length;

  return {
    generatedAt: new Date().toISOString(),
    totalChecks,
    passedChecks,
    passRatePct: totalChecks > 0 ? Math.round((passedChecks / totalChecks) * 100) : 0,
    tracks,
    publicPackets,
    hiddenHoldoutSummary: {
      trackCount: hiddenTrackReports.length,
      passedTracks: hiddenTrackReports.filter((t) => t.allPassed).length,
      passedChecks: hPassed,
      totalChecks: hTotal,
      passRatePct: hTotal > 0 ? Math.round((hPassed / hTotal) * 100) : 0,
      tracks: hiddenTrackReports,
    },
    dataState: {
      liveTariffsLoaded,
      activeTariffLanes: tariffStats.activeTariffLanesCount,
      bridgedHs6Count: tariffStats.bridgedHs6Count,
      liveSanctionsLoaded,
      missingSanctionsFeeds: sanctionsCoverage.missingDatasets,
      baselineLawsCount: SEED_REGULATORY_RECORDS.length,
    },
  };
}
