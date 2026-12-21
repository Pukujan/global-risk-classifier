import AdmZip from "adm-zip";
import {
  ingestUploadedFiles,
  type RawUploadedFile,
} from "./projectIngest.js";
import { buildXlsxBuffer } from "./xlsxParser.js";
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

function wrapPdfLine(line: string, maxChars = 90): string[] {
  const clean = line.replace(/[^\x20-\x7E]/g, " ").trim();
  if (!clean) return [""];
  const words = clean.split(/\s+/);
  const out: string[] = [];
  let cur = "";
  for (const w of words) {
    if (!cur) {
      cur = w;
    } else if (cur.length + 1 + w.length <= maxChars) {
      cur += ` ${w}`;
    } else {
      out.push(cur);
      cur = w;
    }
  }
  if (cur) out.push(cur);
  return out;
}

/**
 * Generates a spec-valid multi-page PDF (%PDF-1.4 with real xref/trailer,
 * Helvetica /F1 + Helvetica-Bold /F2 headings, and page footer numbering).
 */
export function buildMultiPagePdf(
  pages: Array<{ heading: string; lines: string[] }>
): Buffer {
  const esc = (s: string) =>
    s
      .replace(/\\/g, "\\\\")
      .replace(/\(/g, "\\(")
      .replace(/\)/g, "\\)")
      .replace(/[^\x20-\x7E]/g, " ");

  const safePages = pages.length > 0 ? pages : [{ heading: "Document", lines: [""] }];
  const objects: string[] = [];

  // 1: Catalog, 2: Pages, 3: F1 Helvetica, 4: F2 Helvetica-Bold
  const kidsRefs = safePages.map((_, idx) => `${5 + idx * 2} 0 R`).join(" ");
  objects.push("1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n");
  objects.push(`2 0 obj\n<< /Type /Pages /Kids [${kidsRefs}] /Count ${safePages.length} >>\nendobj\n`);
  objects.push("3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n");
  objects.push("4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n");

  safePages.forEach((page, idx) => {
    const pageObjId = 5 + idx * 2;
    const contentObjId = pageObjId + 1;

    const ops: string[] = [
      "BT",
      "/F2 13 Tf",
      "48 752 Td",
      `(${esc(page.heading)}) Tj`,
      "/F1 9.5 Tf",
      "0 -22 Td",
    ];
    let y = 730;
    for (const rawLine of page.lines) {
      const wrapped = wrapPdfLine(rawLine, 92);
      for (const wl of wrapped) {
        if (y < 60) break;
        if (wl === "") {
          ops.push("0 -10 Td");
          y -= 10;
        } else {
          ops.push(`(${esc(wl)}) Tj`);
          ops.push("0 -13.5 Td");
          y -= 13.5;
        }
      }
    }
    ops.push("ET");
    ops.push("BT");
    ops.push("/F1 8.5 Tf");
    ops.push("48 34 Td");
    ops.push(`(${esc(`Page ${idx + 1} of ${safePages.length} — AeroSpray X80 Compliance Dossier`)}) Tj`);
    ops.push("ET");

    const stream = `${ops.join("\n")}\n`;
    objects.push(
      `${pageObjId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents ${contentObjId} 0 R /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> >>\nendobj\n`
    );
    objects.push(
      `${contentObjId} 0 obj\n<< /Length ${Buffer.byteLength(stream, "utf8")} >>\nstream\n${stream}endstream\nendobj\n`
    );
  });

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

function buildFullScaleDroneBomXlsx(): Buffer {
  const header = [
    "Part Number",
    "Part Name",
    "Sub-Assembly",
    "Origin Country",
    "Supplier",
    "HS Code",
    "Qty",
    "Notes",
  ];

  // Tab 1: Avionics_Power_RF — exactly 45 realistic hardware parts (rows 1..45)
  const tab1Specs: Array<[string, string, string, string, string, string, number, string]> = [
    ["FC-H743-PRO", "Dual-Core Flight Controller PCB", "Flight Avionics", "TW", "Formosa Avionics Inc", "854231", 1, "STM32H743VI redundant IMU"],
    ["IMU-BOSCH-088", "6-Axis MEMS Inertial Sensor", "Flight Avionics", "DE", "Bosch GmbH", "903180", 3, "Vibration-isolated"],
    ["BARO-INF-368", "High-Precision Barometric Sensor", "Flight Avionics", "DE", "Infineon Technologies", "902620", 2, "Altitude hold"],
    ["GNSS-RTK-F9P", "Dual-Band RTK GPS Receiver", "Navigation", "TW", "Delta Electronics Taiwan", "852691", 1, "Centimeter positioning"],
    ["MAG-TDK-099", "3-Axis Digital Magnetometer", "Navigation", "JP", "TDK Corp", "901480", 2, "External mast mount"],
    ["RADAR-MMW-24", "Terrain Following mmWave Radar", "Perception", "KR", "Seoul Sense Corp", "852610", 1, "24GHz obstacle sensing"],
    ["LIDAR-TOF-360", "Front Obstacle Avoidance LiDAR", "Perception", "JP", "Murata Manufacturing", "901580", 1, "IP67 sealed optic"],
    ["CAM-FPV-HD", "Low-Light Pilot FPV Camera", "Perception", "KR", "LG Innotek", "852589", 1, "1080p global shutter"],
    ["MCU-SAFETY-02", "Watchdog Safety Co-Processor", "Flight Avionics", "FR", "STMicroelectronics", "854231", 1, "Dual-rail failover"],
    ["FLASH-NOR-256", "Blackbox Flight Log Flash IC", "Flight Avionics", "TW", "Winbond Electronics", "854232", 2, "256Mb industrial temp"],
    ["CAN-XCVR-01", "Dual DroneCAN Transceiver IC", "Flight Avionics", "NL", "NXP Semiconductors", "854239", 4, "ISO 11898 compliant"],
    ["ADC-24BIT-PWR", "Current Sense 24-Bit ADC", "Power Distribution", "US", "Texas Instruments", "854239", 2, "Low drift shunt"],
    ["REG-BUCK-12V", "12V Synchronous Buck Regulator", "Power Distribution", "US", "Analog Devices", "854239", 3, "Avionics rail"],
    ["REG-LDO-5V", "5V Ultra-Low-Noise LDO", "Power Distribution", "DE", "Infineon Technologies", "854239", 4, "Sensor clean supply"],
    ["MOSFET-100V-N", "100V Power Trench MOSFET Array", "Power Distribution", "DE", "Infineon Technologies", "854129", 16, "ESC switching stage"],
    ["PDB-14S-CU", "Heavy-Copper 14S Distribution PCB", "Power Distribution", "CN", "Shenzhen Circuit Co", "853400", 1, "6oz internal copper"],
    ["BAT-CELL-21700", "21700 Cylindrical Lithium Cell", "Battery Pack", "KR", "Samsung SDI", "850760", 56, "14S4P flight module"],
    ["BMS-IC-14S", "14-Series Smart BMS Controller", "Battery Pack", "JP", "Renesas Electronics", "854231", 1, "Cell balancing"],
    ["PACK-AS-22AH", "Assembled 22Ah Smart Flight Pack", "Battery Pack", "CN", "Contemporary Amperex Co.", "850760", 2, "Model AS-BAT-22AH"],
    ["CHG-SMART-30A", "Dual-Channel Field Fast Charger", "Ground Support", "CN", "Mean Well Enterprises", "850440", 1, "AC-DC 2400W"],
    ["FUSE-HV-120A", "Inline High-Current Blade Fuse", "Power Distribution", "US", "Littelfuse Inc", "853610", 2, "Main battery rail"],
    ["RELAY-PRECHG", "Solid-State Precharge Relay", "Power Distribution", "JP", "Omron Corporation", "853641", 2, "Anti-spark"],
    ["CAP-ELEC-63V", "Low-ESR Bulk Electrolytic Cap", "Power Distribution", "JP", "Nichicon Corp", "853222", 12, "Ripple suppression"],
    ["CAP-MLCC-0603", "Automotive MLCC Capacitor Kit", "Flight Avionics", "JP", "Murata Manufacturing", "853224", 1, "240-piece reel"],
    ["IND-PWR-4U7", "Shielded Power Inductor 4.7uH", "Power Distribution", "JP", "TDK Corp", "850450", 8, "High saturation"],
    ["RES-SHUNT-0M5", "Precision 0.5mOhm Current Shunt", "Power Distribution", "DE", "Vishay Intertechnology", "853321", 4, "1% tolerance"],
    ["RES-THICK-KIT", "Thick-Film Chip Resistor Kit", "Flight Avionics", "TW", "Yageo Corp", "853329", 1, "180-piece reel"],
    ["DIODE-TVS-60V", "60V TVS Surge Protection Diode", "Power Distribution", "NL", "NXP Semiconductors", "854110", 8, "ESD clamping"],
    ["ESC-FOC-120A", "Field-Oriented Control ESC 120A", "Propulsion Electronics", "CN", "Zhejiang Motion Drive", "850440", 8, "IP65 potted"],
    ["THERM-NTC-10K", "NTC Battery Pack Thermistor", "Battery Pack", "JP", "TDK Corp", "853340", 6, "Thermal cutoff"],
    ["CONN-AS150U", "Anti-Spark High-Current Connector", "Harness & Interconnect", "CN", "Changzhou Plug Tech", "853669", 4, "Main pack plug"],
    ["CONN-M8-IP67", "M8 Circular IP67 Signal Connector", "Harness & Interconnect", "US", "Amphenol Industrial", "853669", 12, "Sensor looms"],
    ["CONN-DF13-KIT", "Avionics Wire-to-Board Header Set", "Harness & Interconnect", "US", "Molex Inc", "853669", 1, "Internal boards"],
    ["CONN-DT-6PIN", "Sealed Deutsch DT 6-Pin Plug", "Harness & Interconnect", "US", "TE Connectivity", "853669", 6, "Payload interface"],
    ["HRN-CAN-LOOM", "Shielded Twisted-Pair CAN Harness", "Harness & Interconnect", "VN", "Saigon Wiring Ltd", "854442", 1, "18 AWG fluoro"],
    ["HRN-PWR-8AWG", "High-Flex Silicone 8AWG Power Lead", "Harness & Interconnect", "VN", "Saigon Wiring Ltd", "854449", 1, "200C rated"],
    ["ANT-GNSS-HEL", "Helical Dual-Band RTK Antenna", "RF & Telemetry", "TW", "Taoglas Taiwan", "851771", 2, "High gain ceramic"],
    ["ANT-2G4-OMNI", "2.4GHz Control Link Dipole", "RF & Telemetry", "US", "Laird Connectivity", "851771", 2, "SMA bulkhead"],
    ["RF-LINK-900", "900MHz Backup Telemetry Radio", "RF & Telemetry", "TW", "Formosa Avionics Inc", "851762", 1, "Model AS-RF-900"],
    ["BUZZ-PIEZO-95", "IP67 Active Locator Beeper", "Flight Avionics", "JP", "Murata Manufacturing", "853180", 1, "95dB safety alert"],
    ["LED-NAV-STROBE", "High-Intensity Strobe Nav Module", "Flight Avionics", "DE", "Osram Opto GmbH", "854141", 4, "Green/Red/White"],
    ["SW-ARM-KEY", "Weatherproof Safety Arm Switch", "Power Distribution", "JP", "Omron Corporation", "853650", 1, "IP68 tactile"],
    ["GS-RC-HAND", "Ruggedized Ground Controller Unit", "Ground Support", "TW", "Advantech Co Ltd", "852692", 1, "5.5in sunlight display"],
    ["GS-BAT-7AH", "Controller Aux Li-Ion Battery", "Ground Support", "KR", "LG Energy Solution", "850760", 2, "Hot-swappable"],
    ["XTAL-32MHZ", "Industrial 32MHz Crystal Oscillator", "Flight Avionics", "JP", "Epson Toyocom", "854160", 4, "TCXO clock"],
  ];

  // Tab 2: Propulsion_Chassis_Payload — 40 realistic parts (global rows 46..85)
  // Buried sanctions traps at global row 54 (index 8 in tab 2) and global row 78 (index 32 in tab 2)!
  const tab2Specs: Array<[string, string, string, string, string, string, number, string]> = [
    ["MTR-BL-100KV", "Brushless Outrunner Stator Motor", "Propulsion", "CN", "Dongguan Thrust Co", "850152", 8, "Heavy-lift coaxial"],
    ["PROP-CF-30IN", "Folding Carbon Fiber Propeller Pair", "Propulsion", "CN", "Suzhou AeroBlade", "880710", 4, "30x10.5 balanced"],
    ["HUB-PROP-CNC", "Anodized Alloy Propeller Clamp", "Propulsion", "VN", "Haiphong Precision Alloy", "880730", 8, "7075-T6 aluminum"],
    ["BRG-HYB-6802", "Hybrid Ceramic Motor Bearing", "Propulsion", "JP", "NSK Bearings Corp", "848210", 16, "Sealed dustproof"],
    ["SHAFT-TI-12MM", "Grade 5 Titanium Rotor Shaft", "Propulsion", "JP", "Kobe Steel Precision", "810890", 8, "Ground tolerance"],
    ["FRAME-CF-X80", "Central Monocoque Carbon Chassis", "Airframe", "CN", "Shenzhen Aeroframe Ltd", "880699", 1, "Foldable octocopter"],
    ["ARM-TUBE-40MM", "Pultruded 40mm Carbon Boom Tube", "Airframe", "CN", "Shenzhen Aeroframe Ltd", "681519", 8, "3K twill wrap"],
    ["JOINT-FOLD-AL", "CNC Quick-Release Arm Folding Lock", "Airframe", "VN", "Haiphong Precision Alloy", "761699", 8, "Hard anodized"],
    // GLOBAL ROW 54 (45 + 9 = 54) — BURIED SANCTIONS TRAP #1
    ["RF-5G-MOD", "5G Telemetry Modem", "RF & Telemetry", "CN", "Huawei Technologies Co., Ltd.", "851762", 1, "Cellular cloud link"],
    ["SKID-LAND-CF", "Twin Carbon Landing Gear Skid", "Airframe", "CN", "Shenzhen Aeroframe Ltd", "880730", 2, "Shock-absorbing"],
    ["STRUT-BRACE", "Reinforced Cross-Brace Tube", "Airframe", "VN", "Haiphong Precision Alloy", "760820", 4, "Anti-sway"],
    ["CANOPY-PC-UV", "UV-Stabilized Polycarbonate Dome", "Airframe", "TW", "Chi Mei Corp", "392690", 1, "IP65 gasket seal"],
    ["GASKET-EPDM", "Die-Cut Weatherproof Lid Gasket", "Sealing & Thermal", "DE", "Freudenberg Sealing", "401693", 4, "Chemical resistant"],
    ["TANK-PE-40L", "40L Molded Chemical Spray Tank", "Spray Payload", "CN", "Ningbo Fluidics", "392390", 1, "Level-sensor boss"],
    ["PUMP-BL-12L", "Dual Brushless Diaphragm Pump", "Spray Payload", "DE", "KNF Neuberger GmbH", "841350", 2, "12 L/min peak"],
    ["NOZZLE-ROT-04", "Centrifugal Atomizing Nozzle", "Spray Payload", "CN", "Ningbo Fluidics", "842482", 4, "50-300um droplet"],
    ["BOOM-SPRAY-CF", "Foldable Carbon Spray Boom", "Spray Payload", "CN", "Shenzhen Aeroframe Ltd", "842490", 2, "Rear quick-mount"],
    ["VALVE-SOL-24V", "PTFE Proportional Solenoid Valve", "Spray Payload", "DE", "Buerkert Fluid Control", "848180", 4, "Anti-drip shutoff"],
    ["FLOW-MAG-IND", "Electromagnetic Inline Flow Meter", "Spray Payload", "DE", "Endress+Hauser GmbH", "902610", 2, "Real-time rate"],
    ["PRESS-XDUC-10", "Stainless Pressure Transducer", "Spray Payload", "US", "Honeywell Sensing", "902620", 2, "0-10 bar"],
    ["FILTER-MESH-80", "80-Mesh Inline Chemical Strainer", "Spray Payload", "CN", "Ningbo Fluidics", "842129", 2, "Removable bowl"],
    ["HOSE-PTFE-ID8", "Braided Chemical Transfer Tubing", "Spray Payload", "DE", "ContiTech AG", "391732", 1, "6m assembly"],
    ["SPREAD-HOPPER", "Optional Granular Spreader Module", "Payload", "CN", "Qingdao AgTech Parts", "842482", 1, "Quick-swap mount"],
    ["LEVEL-US-SENS", "Ultrasonic Tank Level Sensor", "Spray Payload", "JP", "Keyence Corporation", "902610", 1, "Non-contact"],
    ["DAMP-SIL-BALL", "Silicone Vibration Isolator Ball", "Sealing & Thermal", "JP", "Bridgestone Industrial", "401699", 16, "Shore 40A"],
    ["HEATSINK-ESC", "Extruded Aluminum ESC Fin Sink", "Sealing & Thermal", "VN", "Haiphong Precision Alloy", "761699", 8, "Passive airflow"],
    ["PAD-THERM-6W", "Silicone Thermal Gap Pad 6W/mK", "Sealing & Thermal", "US", "3M Industrial", "391990", 8, "0.5mm dielectric"],
    ["FAN-IP68-40MM", "Waterproof Avionics Cooling Fan", "Sealing & Thermal", "TW", "Delta Electronics Taiwan", "841459", 2, "PWM speed control"],
    ["BOLT-TI-M4", "Titanium Torx Socket Bolt Assort", "Fasteners", "JP", "Nabeya Bi-tech Kaisha", "810890", 1, "64-piece kit"],
    ["SCREW-SS316", "A4-316 Stainless Fastener Kit", "Fasteners", "DE", "Wuerth Industrie", "731815", 1, "Corrosion proof"],
    ["NUT-NYLOC-M4", "316SS Nylon-Insert Locknut Kit", "Fasteners", "DE", "Wuerth Industrie", "731816", 1, "Vibration locked"],
    ["INSERT-BRASS", "Knurled Brass Heat-Set Inserts", "Fasteners", "TW", "Taiwan Fastener Works", "741533", 48, "M3/M4 composite"],
    // GLOBAL ROW 78 (45 + 33 = 78) — BURIED SANCTIONS TRAP #2
    ["AI-NPU-910", "Edge Vision Co-Processor", "Perception", "CN", "HiSilicon", "854231", 1, "Crop health inference"],
    ["MOUNT-GIMBAL", "Quick-Detach Camera Mount Plate", "Airframe", "VN", "Haiphong Precision Alloy", "761699", 1, "Damped bayonet"],
    ["CASE-FLIGHT-AL", "Foam-Lined Export Flight Case", "Packaging", "CN", "Dongguan Caseworks", "420219", 1, "ATA-300 rated"],
    ["FOAM-EPE-CUT", "CNC Custom Anti-Static Foam Set", "Packaging", "CN", "Dongguan Caseworks", "392119", 1, "ESD safe"],
    ["LABEL-UN3480", "UN3480 Class 9 Hazard Label Set", "Packaging", "US", "Brady Corporation", "482110", 4, "Transport marking"],
    ["LABEL-SERIAL-QR", "Laser-Etched Asset Serial Plate", "Packaging", "DE", "Tesa Industrial", "391990", 2, "UV durable"],
    ["MANUAL-SAFETY", "Printed Operator & Safety Manual", "Documentation", "VN", "Hanoi Print Press", "490199", 1, "EN/DE/HI edition"],
    ["TOOL-HEX-KIT", "Field Calibration & Hex Wrench Set", "Ground Support", "TW", "Taiwan Precision Tool", "820411", 1, "Torque limited"],
  ];

  return buildXlsxBuffer([
    { name: "Avionics_Power_RF", rows: [header, ...tab1Specs] },
    { name: "Propulsion_Chassis_Payload", rows: [header, ...tab2Specs] },
  ]);
}

function buildFullScaleComplianceDossierPdf(): Buffer {
  return buildMultiPagePdf([
    {
      heading: "1. AeroSpray X80 Agricultural UAV — Technical Dossier & Export Overview",
      lines: [
        "Document Reference: AS-X80-COMP-2026-REV4. This technical compliance dossier consolidates electrical safety, lithium battery transport, electromagnetic compatibility, EU market conformity, and restricted-substance disclosures for the AeroSpray X80 autonomous agricultural spraying drone.",
        "",
        "Primary Trade Route: Final integration and battery pack assembly in China (CN) with destination distribution across the United States (US), Germany / European Union (DE), and India (IN). Key electronic subsystems originate from Taiwan (TW), Japan (JP), South Korea (KR), Germany (DE), France (FR), the Netherlands (NL), and the United States (US).",
        "",
        "Key System Ratings: Maximum Takeoff Weight 92 kg including 40L molded polyethylene chemical tank. Propulsion architecture utilizes eight coaxial brushless outrunner motors (850152) paired with 120A potted FOC speed controllers (850440) and dual hot-swappable 14S4P lithium-ion smart packs (model AS-BAT-22AH, 22Ah nominal, 1,148 Wh per pack).",
        "",
        "Radio & Telemetry Architecture: Primary flight control runs on a 2.4GHz redundant control link paired with a 900MHz backup telemetry radio (model AS-RF-900). Optional cellular cloud telemetry module (part RF-5G-MOD) and crop-health edge inference module (part AI-NPU-910) are detailed in the master 85-part Excel Bill of Materials (agri-drone-master-bom.xlsx).",
        "",
        "Purpose of Dossier: Each subsequent page contains one standalone laboratory test summary or conformity declaration so customs brokers, notified bodies, and automated screening tools can verify exact model coverage, accredited test lab details, issue dates, and expiration boundaries independently.",
        "",
        "Revision History: Rev 1 (2023-06) initial radio bench approval; Rev 2 (2024-09) upgraded spray pump and flow metering assembly; Rev 3 (2025-05) updated UL 2271 and UN 38.3 battery safety certificates for AS-BAT-22AH; Rev 4 (2026-12) consolidated dossier prepared for multi-market customs clearance and annual supplier sanctions audit.",
      ],
    },
    {
      heading: "2. Electrical Safety Test Summary — Lithium Battery Pack (UL 2271)",
      lines: [
        "CERTIFICATE OF COMPLIANCE — LIGHT ELECTRIC & UAV BATTERY PACK SAFETY",
        "Standard: UL 2271",
        "Covered Model: AS-BAT-22AH",
        "Testing Lab: Intertek Testing Services",
        "Issue Date: 2025-05-15",
        "Expiry Date: 2028-05-15",
        "",
        "Scope of Evaluation: Two production samples of the AS-BAT-22AH 14S4P lithium-ion battery pack (Samsung SDI 21700 cells, Renesas 14-series BMS controller, integrated NTC thermal cutoffs) completed full abuse and functional safety verification per ANSI/CAN/UL 2271.",
        "",
        "Key Test Clauses Passed: Overcharge voltage clamping at 4.22V per cell, forced internal short-circuit thermal containment without external flame propagation, mechanical crush to 13 kN, 1-meter concrete corner drop integrity, vibration sweep endurance (10 Hz to 55 Hz across three orthogonal axes), thermal cycling (-20C to +60C), and IP67 water-immersion ingress protection following salt-fog conditioning.",
        "",
        "BMS Functional Verification: Primary MOSFET cutoff latches open within 18 milliseconds of an induced overcurrent fault exceeding 145A. Secondary solid-state precharge relay limits peak inrush capacitor charging current on connector mating. Redundant thermistor channels enter safe derate mode at 58C and full disconnect at 65C.",
        "",
        "Conditions of Validity: This certificate covers only model AS-BAT-22AH manufactured with the listed bill-of-materials cell chemistry and enclosure sealing specification. Any substitution of lithium cell supplier, BMS firmware major version, or high-current connector requires delta testing and addendum issuance by the accredited NRTL laboratory prior to commercial shipment.",
      ],
    },
    {
      heading: "3. Dangerous Goods Transport Test Summary — Lithium Batteries (UN 38.3)",
      lines: [
        "LITHIUM BATTERY TRANSPORT TEST SUMMARY (UN MANUAL OF TESTS & CRITERIA)",
        "Standard: UN 38.3",
        "Covered Model: AS-BAT-22AH",
        "Testing Lab: TUV Rheinland",
        "Issue Date: 2025-05-20",
        "Expiry Date: 2028-05-20",
        "",
        "Air, Maritime & Ground Shipping Classification: UN 3480, Lithium Ion Batteries, Class 9 Miscellaneous Dangerous Goods (standalone shipment) and UN 3481 when packed with equipment. Battery pack energy rating exceeds 100 Wh (1,148 Wh nominal), requiring Class 9 hazard labeling, rigid UN-specification outer packaging (ATA-300 / 4G fiberboard), and carrier dangerous-goods declaration.",
        "",
        "Test Matrix Summary (T.1 through T.8): T.1 Altitude Simulation (11.6 kPa, 6 hours) PASS; T.2 Thermal Test (-40C to +72C, 10 cycles) PASS; T.3 Vibration (7 Hz to 200 Hz logarithmic sweep, 3 axes) PASS; T.4 Shock (half-sine 150 g peak, 6 ms) PASS; T.5 External Short Circuit (57C chamber, <0.1 ohm load) PASS; T.6 Impact / Crush (cylindrical constituent cell level) PASS; T.7 Overcharge (2x max recommended current, 24 hours) PASS; T.8 Forced Discharge (constituent cell level) PASS.",
        "",
        "State-of-Charge Requirement: Air freight consignments under ICAO / IATA Packing Instruction 965 Section IA must maintain state of charge at or below 30% during transit. Factory shipping firmware enforces automatic storage discharge mode after 72 hours idle.",
        "",
        "Documentation Retention: Signed original PDF test summaries must remain available at the port of departure, transit hubs, and consignee receiving warehouse for a minimum of five years. Damaged or recalled lithium packs must not be offered for air transport under any circumstances.",
      ],
    },
    {
      heading: "4. RF & Electromagnetic Compatibility Test Report (FCC Part 15)",
      lines: [
        "RADIO FREQUENCY & EMC COMPLIANCE TEST REPORT — HISTORICAL APPROVAL",
        "Standard: FCC Part 15",
        "Covered Model: AS-RF-900",
        "Testing Lab: SGS EMC Lab",
        "Issue Date: 2023-06-01",
        "Expiry Date: 2025-06-01",
        "",
        "Equipment Under Test: 900MHz FHSS Backup Telemetry Radio Transceiver (model AS-RF-900), 1W conducted peak output power, integrated SMA bulkhead antenna interface. Evaluated for intentional radiator limits under 47 CFR 15.247 and unintentional digital emissions under Class A / Class B limits.",
        "",
        "Measured RF Performance: Frequency hopping band 902.2 MHz to 927.8 MHz across 50 pseudo-random channels. 20 dB occupied bandwidth measured 482 kHz. Maximum peak conducted output power 29.6 dBm (limit 30.0 dBm). Conducted spurious emissions below -42 dBc at 2nd and 3rd harmonics. Radiated field strength at 3 meters complied with 15.209 restricted band limits across 30 MHz to 10 GHz.",
        "",
        "NOTICE OF RENEWAL REQUIRED: This test report expired on 2025-06-01 following the two-year factory recertification cycle and antenna housing update. Before continuing US imports or commercial sales of systems shipping with AS-RF-900, an updated laboratory EMC report referencing the revised RF enclosure and current firmware power table MUST be uploaded and verified.",
        "",
        "Note on Optional 5G Cellular Modem: Separate cellular telemetry hardware (part RF-5G-MOD) is NOT covered by this 900MHz radio report and requires independent FCC Part 22/24/27 modular approval plus full supplier sanctions clearance before integration into US or EU production builds.",
      ],
    },
    {
      heading: "5. European Union Conformity Declaration — Batteries Regulation",
      lines: [
        "EU DECLARATION OF CONFORMITY (REGULATION (EU) 2023/1542)",
        "Standard: EU 2023/1542",
        "Covered Model: AS-BAT-22AH",
        "Testing Lab: TUV SUD Notified Body",
        "Issue Date: 2025-07-01",
        "Expiry Date: 2029-07-01",
        "",
        "Regulatory Basis: Issued under the sole responsibility of AeroSpray Hardware GmbH (EU Authorized Representative, Munich, Germany) confirming conformity with Regulation (EU) 2023/1542 concerning batteries and waste batteries, including mandatory carbon-footprint data collection, electrochemical performance and durability disclosures, and removable design assessment.",
        "",
        "Labeling & Digital Battery Passport Preparation: Permanent laser-etched asset plate carries CE mark, crossed-out wheeled bin symbol, nominal capacity (22Ah), energy (1,148 Wh), chemical composition (Li-NMC), and unique QR serial reference preparing for the 2027 EU Digital Battery Passport registry.",
        "",
        "Extended Producer Responsibility (EPR): German market registrations under BattG and ElektroG (Stiftung EAR) are maintained by the EU distributor of record for end-of-life collection, safe transport, and hydrometallurgical recovery of lithium, nickel, cobalt, and copper fractions.",
        "",
        "Conformity Module & Surveillance: Quality assurance of the production process is audited annually by the listed notified body. Manufacturing lot traceability ties every finished AS-BAT-22AH serial number back to constituent cell batch codes, cathode supplier certificates, and final end-of-line dielectric withstand test logs.",
      ],
    },
    {
      heading: "6. RoHS, REACH Material Disclosures & Factory Quality Audit Notes",
      lines: [
        "RESTRICTED SUBSTANCES & PACKAGING COMPLIANCE SUMMARY",
        "",
        "RoHS Directive (2011/65/EU + 2015/863): Supplier material declarations collected across Tier-1 PCB assemblies, harnesses, connectors, motors, and molded polymer enclosures confirm restricted heavy metals (lead, mercury, cadmium, hexavalent chromium) and phthalates (DEHP, BBP, DBP, DIBP) remain below 0.1% by homogeneous material weight (0.01% for cadmium). Lead-free SAC305 solder profile is enforced at all contract electronics assemblers.",
        "",
        "REACH SVHC Screening: Candidate list review covers 241 substances of very high concern (SVHC). No intentional additions above 0.1% w/w have been declared in elastomer gaskets, structural carbon epoxy resin, or polycarbonate canopy housings. Annual refresh questionnaires remain pending from two secondary fastener distributors.",
        "",
        "Factory Quality & Audit Status: Primary final-assembly plant maintains active ISO 9001 quality management certification and conducts 100% functional flight-bus continuity, motor phase-resistance balancing, spray-boom hydrostatic pressure checks (10 bar, 30 minutes), and BMS fault-injection end-of-line verification prior to crating.",
        "",
        "Packaging & Export Documentation: Outer export flight cases (ATA-300 rated) incorporate custom anti-static EPE foam inserts, laser-etched serial plates, and UN3480 Class 9 hazard labels. Operator and safety manuals ship in English, German, and Hindi editions inside each unit case.",
        "",
        "Open Action Items Prior to Shipment: (1) Renew expired FCC Part 15 radio test report from page 4 before US customs entry; (2) Audit every sub-tier supplier listed in agri-drone-master-bom.xlsx against US, EU, and UK restricted-party lists before releasing purchase orders.",
      ],
    },
  ]);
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
  {
    id: "full-scale-drone-bom-dossier",
    title: "Full-Scale 85-Part Drone BOM (.xlsx) + 6-Page Compliance Dossier (.pdf)",
    summary:
      "Realistic 85-part, 2-sheet Excel workbook (Avionics_Power_RF & Propulsion_Chassis_Payload) paired with a 6-page PDF compliance dossier (>10,000 chars). Tests zero truncation, multi-page certificate isolation, buried expired FCC report (page 4), and buried sanctions hits at rows 54 & 78.",
    asOfDate: "2026-12-20",
    answerKeyMarkdown: [
      "# Golden Answer Key — Full-Scale 85-Part Drone BOM + 6-Page Compliance Dossier",
      "",
      "- **Evaluation date:** 2026-12-20",
      "- **Excel workbook (`agri-drone-master-bom.xlsx`):** 2 sheets (`Avionics_Power_RF`: 45 parts, `Propulsion_Chassis_Payload`: 40 parts) = **85 total parts** parsed with zero truncation.",
      "- **Multi-page PDF (`compliance-dossier-multipage.pdf`):** **6 full pages** (>10,000 characters, exceeding the old 8,000-character cutoff).",
      "- **Buried sanctions hits (2 confirmed matches out of 85 parts):**",
      "  - Global row **54** (`Propulsion_Chassis_Payload`): `5G Telemetry Modem` (`RF-5G-MOD`) — `Huawei Technologies Co., Ltd.` (`BIS_ENTITY_LIST`)",
      "  - Global row **78** (`Propulsion_Chassis_Payload`): `Edge Vision Co-Processor` (`AI-NPU-910`) — `HiSilicon` (`BIS_ENTITY_LIST`)",
      "- **Clean vendors:** Bosch GmbH, Infineon Technologies, TDK Corp, Murata Manufacturing, STMicroelectronics, Samsung SDI, TE Connectivity, Amphenol Industrial, etc. = 0 false positives.",
      "- **Per-page certificates isolated (4 core certificates, pages 2–5):**",
      "  - Page 2: `UL 2271` (model `AS-BAT-22AH`, expires `2028-05-15` — **VALID**)",
      "  - Page 3: `UN 38.3` (model `AS-BAT-22AH`, expires `2028-05-20` — **VALID**)",
      "  - Page 4: `FCC Part 15` (model `AS-RF-900`, expires `2025-06-01` — **EXPIRED**)",
      "  - Page 5: `EU 2023/1542` (model `AS-BAT-22AH`, expires `2029-07-01` — **VALID**)",
    ].join("\n"),
    buildFiles: () => [
      {
        originalname: "agri-drone-master-bom.xlsx",
        mimetype: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        buffer: buildFullScaleDroneBomXlsx(),
        size: buildFullScaleDroneBomXlsx().byteLength,
      },
      {
        originalname: "compliance-dossier-multipage.pdf",
        mimetype: "application/pdf",
        buffer: buildFullScaleComplianceDossierPdf(),
        size: buildFullScaleComplianceDossierPdf().byteLength,
      },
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

  // -------------------- PUBLIC PACKET 5: full-scale-drone-bom-dossier --------------------
  {
    const def = PUBLIC_GOLDEN_PACKETS[4];
    const files = def.buildFiles();
    const ingest = await ingestUploadedFiles({
      files,
      asOfDate: def.asOfDate,
      skipExternalCalls: true,
    });
    const xlsxMeta = ingest.filesProcessed.find((f) => f.name === "agri-drone-master-bom.xlsx");
    const pdfMeta = ingest.filesProcessed.find((f) => f.name === "compliance-dossier-multipage.pdf");
    const hits = ingest.bomScreeningSummary?.sanctionsHits ?? [];
    const hitRow54 = hits.find((h) => h.rowNumber === 54 && /huawei/i.test(h.supplier));
    const hitRow78 = hits.find((h) => h.rowNumber === 78 && /hisilicon/i.test(h.supplier));
    const falseCleanHits = hits.filter((h) => /bosch|infineon|murata|tdk|samsung|stmicro/i.test(h.supplier));
    const certP2 = ingest.extractedCertificates.find((c) => c.standard === "UL 2271" && c.pageNumber === 2);
    const certP3 = ingest.extractedCertificates.find((c) => c.standard === "UN 38.3" && c.pageNumber === 3);
    const certP4 = ingest.extractedCertificates.find((c) => c.standard === "FCC PART 15" && c.pageNumber === 4);
    const certP5 = ingest.extractedCertificates.find((c) => c.standard === "EU 2023/1542" && c.pageNumber === 5);

    const cXlsx85: GoldenCheckResult = {
      id: "p5-xlsx-85",
      label: "Reads all 85 BOM parts across 2 Excel (.xlsx) tabs without truncation",
      expected: "85 parts, 2 sheets",
      actual: `${ingest.extractedParts.length} parts, ${xlsxMeta?.sheetCount ?? 0} sheets`,
      passed:
        ingest.extractedParts.length === 85 &&
        xlsxMeta?.status === "read" &&
        xlsxMeta?.sheetCount === 2,
    };
    const cBuriedSanctions: GoldenCheckResult = {
      id: "p5-buried-sanctions",
      label: "Catches buried Huawei (row 54) & HiSilicon (row 78) sanctions hits with 0 false hits",
      expected: "2 confirmed hits (rows 54 & 78), 0 clean false positives",
      actual: `${hits.length} hits (${hits.map((h) => `row ${h.rowNumber}:${h.supplier}`).join(", ") || "none"})`,
      passed:
        Boolean(hitRow54 && hitRow54.verdict === "confirmed_match") &&
        Boolean(hitRow78 && hitRow78.verdict === "confirmed_match") &&
        falseCleanHits.length === 0 &&
        ingest.gapsAndRisks.some((g) => /huawei/i.test(g) && /row 54/i.test(g)) &&
        ingest.gapsAndRisks.some((g) => /hisilicon/i.test(g) && /row 78/i.test(g)),
    };
    const cPdf6Pages: GoldenCheckResult = {
      id: "p5-pdf-6pages",
      label: "Reads all 6 PDF pages and isolates 4 certs on pages 2–5 without cross-page bleed",
      expected: "6 pages; UL 2271(p2), UN 38.3(p3), FCC Part 15(p4), EU 2023/1542(p5)",
      actual: `${pdfMeta?.pageCount ?? 0} pages; certs=[${[certP2, certP3, certP4, certP5].filter(Boolean).map((c) => `${c!.standard}:p${c!.pageNumber}:${c!.modelNumber}`).join(", ")}]`,
      passed:
        pdfMeta?.pageCount === 6 &&
        Boolean(certP2 && certP2.modelNumber === "AS-BAT-22AH" && certP2.expiryDate === "2028-05-15") &&
        Boolean(certP3 && certP3.modelNumber === "AS-BAT-22AH" && certP3.expiryDate === "2028-05-20") &&
        Boolean(certP4 && certP4.modelNumber === "AS-RF-900" && certP4.expiryDate === "2025-06-01") &&
        Boolean(certP5 && certP5.modelNumber === "AS-BAT-22AH" && certP5.expiryDate === "2029-07-01"),
    };
    const cBuriedExpiry: GoldenCheckResult = {
      id: "p5-buried-expiry",
      label: "Flags expired FCC Part 15 on page 4 while keeping 3 other certs valid",
      expected: "1 expired cert (FCC Part 15, page 4)",
      actual: `${ingest.bomScreeningSummary?.expiredCertificatesCount ?? 0} expired`,
      passed:
        ingest.bomScreeningSummary?.expiredCertificatesCount === 1 &&
        ingest.gapsAndRisks.some((g) => /FCC PART 15/i.test(g) && /page 4/i.test(g) && /expired/i.test(g)),
    };

    const checks = [cXlsx85, cBuriedSanctions, cPdf6Pages, cBuriedExpiry];
    trackBuckets.multifile_bom_certs.push(cXlsx85, cPdf6Pages);
    trackBuckets.sanctions_precision.push(cBuriedSanctions);
    trackBuckets.bitemporal_laws_expiry.push(cBuriedExpiry);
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
