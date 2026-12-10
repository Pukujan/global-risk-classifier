import type { ProductSpec, RouteStop } from "./types.js";

export type HoloPartShape = "plate" | "box" | "cylinder" | "ring" | "core" | "frame";

export interface RawMaterialItem {
  name: string;
  origin: string;
  originId: string;
  riskLevel: "low" | "medium" | "high";
}

export interface ComponentOriginItem {
  id: string;
  component: string;
  shape: HoloPartShape;
  shareNote: string;
  whereToSource: string;
  primaryOriginId: string;
  primaryOriginName: string;
  alternateOriginId: string;
  alternateOriginName: string;
  primaryTariffPct: number;
  alternateTariffPct: number;
  primaryTransitDays: number;
  alternateTransitDays: number;
  primaryCostTier: string;
  alternateCostTier: string;
  differenceSummary: string;
  tariffNote: string;
  logisticsNote: string;
  rawMaterials: RawMaterialItem[];
}

export interface AssemblyStepItem {
  step: number;
  title: string;
  locationId: string;
  locationName: string;
  detail: string;
  partId?: string;
  typicalLeadTime?: string;
  keyChecks?: string[];
  whyThisHub?: string;
}

export interface AssemblyHubScore {
  id: string;
  name: string;
  jurisdictionId: string;
  estimatedTariffPct: number;
  transitDaysToUs: number;
  costEfficiency: number;
  regulatoryEase: number;
  overallScore: number;
  tradeoff: string;
}

export interface SupplyChainAnalysis {
  productCategory: string;
  modelPreset: "ebike" | "semiconductor" | "procedural";
  generatedLive: boolean;
  upstreamRequired: boolean;
  components: ComponentOriginItem[];
  assemblySteps: AssemblyStepItem[];
  hubComparisons: AssemblyHubScore[];
  recommendedSummary: string;
}

const VALID_ORIGIN_IDS = new Set([
  "cn", "tw", "kr", "jp", "vn", "mx", "my", "in", "sg", "de", "fr", "nl", "ca", "tx", "nj", "nyc", "london", "toronto", "ae", "sa",
]);

function safeOriginId(raw: unknown, fallback = "cn"): string {
  const id = String(raw ?? "").trim().toLowerCase();
  return VALID_ORIGIN_IDS.has(id) ? id : fallback;
}

function inferOriginIdFromName(name: string, fallback = "vn"): string {
  const lower = name.toLowerCase();
  if (lower.includes("korea") || lower.includes("seoul")) return "kr";
  if (lower.includes("japan") || lower.includes("osaka") || lower.includes("tokyo")) return "jp";
  if (lower.includes("taiwan") || lower.includes("hsinchu") || lower.includes("taichung")) return "tw";
  if (lower.includes("vietnam") || lower.includes("haiphong") || lower.includes("ho chi minh")) return "vn";
  if (lower.includes("mexico") || lower.includes("monterrey") || lower.includes("guadalajara")) return "mx";
  if (lower.includes("malaysia") || lower.includes("penang")) return "my";
  if (lower.includes("singapore")) return "sg";
  if (lower.includes("india")) return "in";
  if (lower.includes("germany")) return "de";
  if (lower.includes("netherlands") || lower.includes("rotterdam")) return "nl";
  if (lower.includes("france")) return "fr";
  if (lower.includes("china") || lower.includes("shenzhen")) return "cn";
  if (lower.includes("california")) return "ca";
  if (lower.includes("texas")) return "tx";
  return fallback;
}

const EBIKE_COMPONENTS: ComponentOriginItem[] = [
  {
    id: "comp-cells",
    component: "Lithium-Ion Battery Pack",
    shape: "box",
    shareNote: "~85% global cell capacity in East Asia",
    whereToSource: "Ningde / Shenzhen (China), Cheonan (South Korea), Osaka (Japan)",
    primaryOriginId: "cn",
    primaryOriginName: "China",
    alternateOriginId: "kr",
    alternateOriginName: "South Korea / Japan",
    primaryTariffPct: 25,
    alternateTariffPct: 3,
    primaryTransitDays: 26,
    alternateTransitDays: 18,
    primaryCostTier: "Lowest cell cost",
    alternateCostTier: "+12–18% cell cost",
    differenceSummary:
      "South Korea or Japan cells cut U.S. duty from ~25% to ~3.4% and shave ~8 days off ocean transit, offsetting higher ex-factory cell prices.",
    tariffNote: "U.S. Section 301 duty ~25%+ from China vs ~3.4% from Korea/Japan",
    logisticsNote: "Class 9 hazmat ocean/air freight; UN 38.3 transport test mandatory",
    rawMaterials: [
      { name: "Lithium Carbonate / Hydroxide", origin: "China (Refining)", originId: "cn", riskLevel: "high" },
      { name: "NMC / LFP Cathode Powder", origin: "China / South Korea", originId: "kr", riskLevel: "high" },
      { name: "Synthetic Graphite Anode", origin: "China", originId: "cn", riskLevel: "high" },
      { name: "Electrolyte & Separator Film", origin: "Japan / South Korea", originId: "jp", riskLevel: "medium" },
    ],
  },
  {
    id: "comp-motor",
    component: "Hub Motor & Controller",
    shape: "cylinder",
    shareNote: "Core drivetrain & BMS electronics",
    whereToSource: "Suzhou / Shenzhen (China), Taichung (Taiwan)",
    primaryOriginId: "cn",
    primaryOriginName: "China",
    alternateOriginId: "tw",
    alternateOriginName: "Taiwan",
    primaryTariffPct: 25,
    alternateTariffPct: 6,
    primaryTransitDays: 26,
    alternateTransitDays: 20,
    primaryCostTier: "Lowest motor cost",
    alternateCostTier: "+10–15% motor cost",
    differenceSummary:
      "Taiwan motors bypass China Section 301 duties (~6% vs ~25%) with mature bike drivetrain QC, though rare-earth magnets still originate upstream in China.",
    tariffNote: "Section 301 tariff applies if imported directly from mainland China",
    logisticsNote: "Standard container freight; 22–30 days ocean to U.S. West Coast",
    rawMaterials: [
      { name: "Neodymium Rare-Earth Magnets", origin: "China", originId: "cn", riskLevel: "high" },
      { name: "Copper Stator Windings", origin: "China / Taiwan", originId: "tw", riskLevel: "medium" },
      { name: "MOSFET Power Semiconductors", origin: "Taiwan / Japan", originId: "tw", riskLevel: "medium" },
    ],
  },
  {
    id: "comp-frame",
    component: "Alloy Frame & Mechanicals",
    shape: "frame",
    shareNote: "Welded 6061 frame, fork, hydraulic brakes",
    whereToSource: "Taichung (Taiwan), Haiphong / Binh Duong (Vietnam)",
    primaryOriginId: "tw",
    primaryOriginName: "Taiwan",
    alternateOriginId: "vn",
    alternateOriginName: "Vietnam",
    primaryTariffPct: 6,
    alternateTariffPct: 11,
    primaryTransitDays: 20,
    alternateTransitDays: 22,
    primaryCostTier: "Mid precision cost",
    alternateCostTier: "-12% assembly cost",
    differenceSummary:
      "Vietnam lowers welding and assembly labor ~12% and bundles easily with final bike kitting, while Taiwan offers tighter high-end hydroforming tolerances.",
    tariffNote: "Avoids China Section 301 (~5.5%–11% standard MFN duty)",
    logisticsNote: "High volume cargo; pairs well with regional CKD assembly",
    rawMaterials: [
      { name: "6061-T6 Aluminum Tubing", origin: "Taiwan / Vietnam", originId: "vn", riskLevel: "low" },
      { name: "Chromoly Steel Fasteners", origin: "Taiwan", originId: "tw", riskLevel: "low" },
      { name: "Rubber Tires & Hydraulic Seals", origin: "Vietnam / Taiwan", originId: "vn", riskLevel: "low" },
    ],
  },
];

const EBIKE_ASSEMBLY: AssemblyStepItem[] = [
  {
    step: 1,
    title: "Cell welding, BMS integration & UN 38.3 pack testing",
    locationId: "cn",
    locationName: "China / South Korea",
    partId: "comp-cells",
    typicalLeadTime: "2–3 weeks",
    detail:
      "Individual lithium-ion cells are voltage-matched, spot-welded with nickel busbars into modules, wired to a Battery Management System (BMS), potted inside a flame-retardant enclosure, and tested before shipping.",
    keyChecks: [
      "Cell internal-resistance and capacity matching to prevent imbalance",
      "BMS overcharge, over-discharge, and thermal cut-off calibration",
      "Mandatory UN 38.3 shock, vibration, altitude, and thermal transport tests",
    ],
    whyThisHub:
      "Over 80% of global lithium-ion cell lines and pack integrators cluster in China and South Korea, keeping cell matching tight and transport certification fast.",
  },
  {
    step: 2,
    title: "Hydroforming, frame welding & wheel sub-assembly",
    locationId: "vn",
    locationName: "Vietnam / Taiwan",
    partId: "comp-frame",
    typicalLeadTime: "2–4 weeks",
    detail:
      "6061 aluminum tubes are hydroformed, TIG-welded on precision jigs, T6 heat-treated for strength, powder-coated, and pre-kitted with forks, wheels, and hydraulic brake mounts.",
    keyChecks: [
      "Weld alignment and fatigue load testing (ISO 4210 frame safety)",
      "Heat-treatment hardness verification and corrosion salt-spray check",
      "Fork steering-tube torque and hydraulic brake pressure leak tests",
    ],
    whyThisHub:
      "Taiwan holds the deepest precision frame engineering expertise, while Vietnam pairs mature OEM welding lines with lower labor costs and avoidance of China Section 301 tariffs.",
  },
  {
    step: 3,
    title: "Final mechanical & electrical assembly + UL 2849 system sign-off",
    locationId: "mx",
    locationName: "Mexico / Vietnam",
    partId: "comp-motor",
    typicalLeadTime: "5–10 days",
    detail:
      "The hub motor, controller, wiring harness, charger, and battery pack are mated onto the painted frame, flashed with firmware, tested together as one complete electrical system, and boxed for retail delivery.",
    keyChecks: [
      "Complete electrical system UL 2849 certification covering bike, pack, and charger together",
      "Dynamometer torque, speed-class limiter, and braking cut-off verification",
      "Retail safety labeling, serial tracking, and Class 9 hazmat outer packaging",
    ],
    whyThisHub:
      "Running final assembly in Mexico (for USMCA) or Vietnam establishes clean country-of-origin outside China tariffs and cuts final trucking to U.S. warehouses to under a week from Mexico.",
  },
];

const EBIKE_HUBS: AssemblyHubScore[] = [
  {
    id: "hub-vn",
    name: "Vietnam (OEM Hub)",
    jurisdictionId: "vn",
    estimatedTariffPct: 11,
    transitDaysToUs: 22,
    costEfficiency: 88,
    regulatoryEase: 82,
    overallScore: 87,
    tradeoff:
      "Lower labor cost and major e-bike OEM cluster outside China Section 301 tariffs; cells still import from China/Korea.",
  },
  {
    id: "hub-mx",
    name: "Mexico (USMCA)",
    jurisdictionId: "mx",
    estimatedTariffPct: 4,
    transitDaysToUs: 6,
    costEfficiency: 80,
    regulatoryEase: 84,
    overallScore: 86,
    tradeoff:
      "Fast 4–7 day trucking to TX/CA/NJ/NYC and low duty if USMCA regional value thresholds are met; inbound Asian cells still incur component logistics.",
  },
  {
    id: "hub-tw",
    name: "Taiwan (Precision OEM)",
    jurisdictionId: "tw",
    estimatedTariffPct: 11,
    transitDaysToUs: 20,
    costEfficiency: 76,
    regulatoryEase: 86,
    overallScore: 83,
    tradeoff:
      "Top bicycle engineering quality and mature drivetrain suppliers; higher labor cost than Vietnam.",
  },
  {
    id: "hub-cn",
    name: "China Direct",
    jurisdictionId: "cn",
    estimatedTariffPct: 28,
    transitDaysToUs: 26,
    costEfficiency: 70,
    regulatoryEase: 66,
    overallScore: 70,
    tradeoff:
      "Deepest supplier density and lowest ex-factory price, offset by steep U.S. Section 301 tariffs.",
  },
];

const SEMI_COMPONENTS: ComponentOriginItem[] = [
  {
    id: "comp-wafer",
    component: "Silicon Wafers & Logic Die",
    shape: "core",
    shareNote: "Leading-edge foundry fabrication",
    whereToSource: "Hsinchu / Tainan (Taiwan), Pyeongtaek (South Korea)",
    primaryOriginId: "tw",
    primaryOriginName: "Taiwan",
    alternateOriginId: "kr",
    alternateOriginName: "South Korea",
    primaryTariffPct: 3,
    alternateTariffPct: 3,
    primaryTransitDays: 5,
    alternateTransitDays: 5,
    primaryCostTier: "Leading-edge yield",
    alternateCostTier: "Strong HBM pairing",
    differenceSummary:
      "Both carry minimal U.S. duty (~3%) and air-freight in ~5 days; South Korea simplifies co-sourcing HBM memory, while Taiwan leads on advanced logic yields.",
    tariffNote: "Low MFN import duty into U.S.; governed by export licensing",
    logisticsNote: "Air freight temperature-controlled; Taiwan MOEA SHTC screening",
    rawMaterials: [
      { name: "Ultra-Pure 300mm Silicon Ingots", origin: "Japan / Taiwan", originId: "jp", riskLevel: "medium" },
      { name: "EUV Photoresist & Etch Gases", origin: "Japan / South Korea", originId: "jp", riskLevel: "high" },
      { name: "EUV Lithography Tooling", origin: "Netherlands", originId: "nl", riskLevel: "high" },
    ],
  },
  {
    id: "comp-osat",
    component: "OSAT Packaging & HBM Integration",
    shape: "plate",
    shareNote: "CoWoS / substrate packaging, testing, HBM stacking",
    whereToSource: "Penang (Malaysia), Kaohsiung (Taiwan), Singapore",
    primaryOriginId: "my",
    primaryOriginName: "Malaysia",
    alternateOriginId: "sg",
    alternateOriginName: "Taiwan / Singapore",
    primaryTariffPct: 3,
    alternateTariffPct: 2,
    primaryTransitDays: 19,
    alternateTransitDays: 16,
    primaryCostTier: "Lower OSAT cost",
    alternateCostTier: "+15% faster CoWoS",
    differenceSummary:
      "Malaysia offers lower packaging cost outside China export controls, while Taiwan/Singapore sit closer to advanced CoWoS lines and trim ~3 transit days.",
    tariffNote: "Substantial transformation outside China lowers U.S. duty exposure",
    logisticsNote: "4–6 days air freight or 18–24 days ocean to U.S. hubs",
    rawMaterials: [
      { name: "HBM High-Bandwidth Memory Stacks", origin: "South Korea", originId: "kr", riskLevel: "high" },
      { name: "ABF Build-Up Film Substrate", origin: "Japan / Taiwan", originId: "tw", riskLevel: "high" },
    ],
  },
  {
    id: "comp-pcb",
    component: "PCB, Enclosures & Thermal Chassis",
    shape: "box",
    shareNote: "Board-level hardware, power delivery & thermal heatsink",
    whereToSource: "Shenzhen (China), Penang (Malaysia), Guadalajara (Mexico)",
    primaryOriginId: "cn",
    primaryOriginName: "China",
    alternateOriginId: "mx",
    alternateOriginName: "Malaysia / Mexico",
    primaryTariffPct: 25,
    alternateTariffPct: 3,
    primaryTransitDays: 22,
    alternateTransitDays: 6,
    primaryCostTier: "Lowest board cost",
    alternateCostTier: "+10% board cost",
    differenceSummary:
      "Shifting final board assembly to Mexico or Malaysia avoids 25% China Section 301 tariffs and BIS/MOFCOM bottlenecks while cutting U.S. delivery to ~6 days.",
    tariffNote: "U.S. Section 301 tariffs (25%+) on Chinese-origin boards/assemblies",
    logisticsNote: "Keep final integration outside China to avoid BIS/MOFCOM bottlenecks",
    rawMaterials: [
      { name: "Copper Clad Laminate & Prepreg", origin: "Taiwan / China", originId: "tw", riskLevel: "medium" },
      { name: "CNC Aluminum Thermal Heatsink", origin: "Vietnam / China", originId: "vn", riskLevel: "low" },
      { name: "MLCC Capacitors & Power Inductors", origin: "Japan / South Korea", originId: "jp", riskLevel: "low" },
    ],
  },
];

const SEMI_ASSEMBLY: AssemblyStepItem[] = [
  {
    step: 1,
    title: "Wafer fabrication & die singulation",
    locationId: "tw",
    locationName: "Taiwan (Hsinchu / Tainan)",
    partId: "comp-wafer",
    typicalLeadTime: "8–12 weeks",
    detail:
      "Ultra-pure 300mm silicon wafers run through EUV lithography, deposition, and etching across hundreds of cleanroom steps before wafer probing and laser dicing into individual logic dies.",
    keyChecks: [
      "Wafer-level electrical probe yield and defect-density metrology",
      "Taiwan MOEA Strategic High-Tech Commodity (SHTC) export screening",
      "U.S. BIS performance-density threshold classification (ECCN 3A090)",
    ],
    whyThisHub:
      "Taiwan's leading-edge foundries combine the highest sub-5nm logic yields with mature EUV cleanroom supply chains.",
  },
  {
    step: 2,
    title: "OSAT packaging, HBM stacking & burn-in test",
    locationId: "my",
    locationName: "Malaysia (Penang) / Singapore",
    partId: "comp-osat",
    typicalLeadTime: "2–4 weeks",
    detail:
      "Known-good logic dies and High-Bandwidth Memory (HBM) stacks are bonded onto ABF substrates, underfilled, lidded with heat spreaders, and stressed under elevated heat and voltage.",
    keyChecks: [
      "X-ray solder-bump inspection and high-speed signal-integrity validation",
      "Thermal burn-in stress testing to catch early infant-mortality failures",
      "Clean substantial-transformation origin records outside China export bottlenecks",
    ],
    whyThisHub:
      "Penang and Singapore provide world-class OSAT packaging and test capacity while avoiding mainland China dual-use bottlenecks and U.S. Section 301 tariffs.",
  },
  {
    step: 3,
    title: "SMT board assembly & final enclosure integration",
    locationId: "mx",
    locationName: "Mexico (Guadalajara) / Vietnam",
    partId: "comp-pcb",
    typicalLeadTime: "1–2 weeks",
    detail:
      "Packaged chips, voltage regulators, connectors, and heatsinks are surface-mounted onto multi-layer PCBs, flashed with signed firmware, and validated inside server or device enclosures.",
    keyChecks: [
      "Automated optical inspection (AOI), flying-probe, and full load thermal testing",
      "FCC / CE electromagnetic compatibility and RoHS material compliance",
      "End-user compliance screening and USMCA origin documentation",
    ],
    whyThisHub:
      "Guadalajara sits right next to U.S. data-center corridors with 3–6 day land transit and low USMCA duties for final electronics integration.",
  },
];

const SEMI_HUBS: AssemblyHubScore[] = [
  {
    id: "hub-my",
    name: "Malaysia (Penang)",
    jurisdictionId: "my",
    estimatedTariffPct: 3,
    transitDaysToUs: 19,
    costEfficiency: 89,
    regulatoryEase: 86,
    overallScore: 90,
    tradeoff:
      "World-class OSAT and electronics assembly cluster avoiding U.S. Section 301 tariffs and China dual-use bottlenecks.",
  },
  {
    id: "hub-mx-semi",
    name: "Mexico (Guadalajara)",
    jurisdictionId: "mx",
    estimatedTariffPct: 2,
    transitDaysToUs: 5,
    costEfficiency: 82,
    regulatoryEase: 88,
    overallScore: 88,
    tradeoff:
      "Fast 3–6 day land shipping into U.S. tech hubs with USMCA tariff advantages for final board/box assembly.",
  },
  {
    id: "hub-tw-semi",
    name: "Taiwan End-to-End",
    jurisdictionId: "tw",
    estimatedTariffPct: 3,
    transitDaysToUs: 16,
    costEfficiency: 76,
    regulatoryEase: 88,
    overallScore: 85,
    tradeoff:
      "Tightest silicon-to-board integration with zero extra border hops before U.S. export.",
  },
  {
    id: "hub-cn-semi",
    name: "China Assembly",
    jurisdictionId: "cn",
    estimatedTariffPct: 25,
    transitDaysToUs: 22,
    costEfficiency: 64,
    regulatoryEase: 40,
    overallScore: 52,
    tradeoff:
      "Low local hardware cost, but assembling Taiwan silicon in China for U.S. sale triggers steep tariffs and dual U.S. BIS / China MOFCOM controls.",
  },
];

const dynamicCache = new Map<string, SupplyChainAnalysis>();

export function analyzeSupplyChain(params: {
  products: ProductSpec[];
  stops: RouteStop[];
}): SupplyChainAnalysis {
  const primary = params.products[0];
  const key = (primary?.name ?? "").trim().toLowerCase();
  const cached = dynamicCache.get(key);
  if (cached) return cached;

  if (primary?.type === "semiconductor") {
    return {
      productCategory: primary.name,
      modelPreset: "semiconductor",
      generatedLive: false,
      upstreamRequired: true,
      components: SEMI_COMPONENTS,
      assemblySteps: SEMI_ASSEMBLY,
      hubComparisons: SEMI_HUBS,
      recommendedSummary:
        "Fabricate silicon in Taiwan, run OSAT packaging in Malaysia/Singapore, and assemble final hardware in Malaysia, Vietnam, or Mexico to avoid U.S. Section 301 tariffs and China dual-use bottlenecks.",
    };
  }

  if (primary?.type === "custom") {
    const label = primary.name;
    return {
      productCategory: label,
      modelPreset: "procedural",
      generatedLive: false,
      upstreamRequired: true,
      components: [
        {
          id: "part-chassis",
          component: `${label} Structural Chassis`,
          shape: "frame",
          shareNote: "Primary structural housing & mechanical frame",
          whereToSource: "Taichung (Taiwan), Ho Chi Minh City (Vietnam), Monterrey (Mexico)",
          primaryOriginId: "vn",
          primaryOriginName: "Vietnam",
          alternateOriginId: "mx",
          alternateOriginName: "Taiwan / Mexico",
          primaryTariffPct: 10,
          alternateTariffPct: 4,
          primaryTransitDays: 22,
          alternateTransitDays: 6,
          primaryCostTier: "Lower molding cost",
          alternateCostTier: "+8% cost, faster US truck",
          differenceSummary:
            "Mexico trims U.S. transit from ~22 days to ~6 days and qualifies for ~4% USMCA duties, while Vietnam keeps tooling and labor costs lower.",
          tariffNote: "Avoids China Section 301 when formed and finished in Vietnam or Mexico",
          logisticsNote: "Standard containerized freight; 18–24 days ocean or 5–7 days land from Mexico",
          rawMaterials: [
            { name: "Carbon Composite / 6061 Aluminum", origin: "Taiwan / Japan", originId: "tw", riskLevel: "medium" },
            { name: "Precision Molded Polymers & Seals", origin: "Vietnam / Taiwan", originId: "vn", riskLevel: "low" },
          ],
        },
        {
          id: "part-electronics",
          component: "Main Control Board & Sensors",
          shape: "plate",
          shareNote: "Embedded compute, RF transceiver & sensor array",
          whereToSource: "Hsinchu (Taiwan), Penang (Malaysia), Shenzhen (China)",
          primaryOriginId: "tw",
          primaryOriginName: "Taiwan",
          alternateOriginId: "my",
          alternateOriginName: "Malaysia / South Korea",
          primaryTariffPct: 4,
          alternateTariffPct: 3,
          primaryTransitDays: 5,
          alternateTransitDays: 6,
          primaryCostTier: "Tight silicon ecosystem",
          alternateCostTier: "-8% SMT assembly cost",
          differenceSummary:
            "Malaysia lowers board assembly overhead with similar low U.S. tariffs, while Taiwan keeps design engineering closer to silicon suppliers.",
          tariffNote: "Low MFN duties from Taiwan/Malaysia; FCC & export screening applies",
          logisticsNote: "Air freight recommended for high-value SMT boards (4–6 days)",
          rawMaterials: [
            { name: "Microcontrollers & RF Chips", origin: "Taiwan / South Korea", originId: "tw", riskLevel: "high" },
            { name: "Multi-Layer PCB & Passives", origin: "Taiwan / Japan", originId: "jp", riskLevel: "medium" },
          ],
        },
        {
          id: "part-power",
          component: "Power Pack & Actuation Module",
          shape: "cylinder",
          shareNote: "High-density power cells, BMS & drive actuators",
          whereToSource: "Shenzhen (China), Cheonan (South Korea), Osaka (Japan)",
          primaryOriginId: "kr",
          primaryOriginName: "South Korea",
          alternateOriginId: "jp",
          alternateOriginName: "Japan / China",
          primaryTariffPct: 4,
          alternateTariffPct: 4,
          primaryTransitDays: 18,
          alternateTransitDays: 17,
          primaryCostTier: "Balanced duty & cost",
          alternateCostTier: "+5% Japan / -15% China",
          differenceSummary:
            "Korea and Japan both stay clear of China's ~25% battery tariff; China lowers ex-factory pack prices but adds steeper U.S. customs exposure.",
          tariffNote: "Korea/Japan cells avoid ~25% China Section 301 battery tariffs",
          logisticsNote: "UN 38.3 hazmat testing mandatory for lithium cells in transit",
          rawMaterials: [
            { name: "Lithium Cells & Cathode Material", origin: "South Korea / China", originId: "kr", riskLevel: "high" },
            { name: "Neodymium Magnets & Copper Windings", origin: "China / Japan", originId: "cn", riskLevel: "high" },
          ],
        },
      ],
      assemblySteps: [
        {
          step: 1,
          title: `Component fabrication & SMT board testing for ${label}`,
          locationId: "tw",
          locationName: "Taiwan / Malaysia",
          partId: "part-electronics",
          typicalLeadTime: "2–3 weeks",
          detail: "Control boards, sensors, and power modules undergo functional test and firmware burn-in prior to kitting.",
          keyChecks: [
            "Automated optical inspection and in-circuit electrical testing",
            "Firmware flashing and wireless/sensor calibration checks",
          ],
          whyThisHub: "Taiwan and Malaysia pair dense electronics suppliers with clean U.S. tariff treatment.",
        },
        {
          step: 2,
          title: "Structural housing & sub-assembly integration",
          locationId: "vn",
          locationName: "Vietnam / Mexico",
          partId: "part-chassis",
          typicalLeadTime: "1–2 weeks",
          detail: "Mechanical chassis, actuators, and wiring harnesses are assembled and sealed to IP environmental ratings.",
          keyChecks: [
            "Mechanical fit, fastener torque, and vibration durability verification",
            "Ingress protection (dust/water sealing) and thermal dissipation check",
          ],
          whyThisHub: "Vietnam and Mexico offer competitive enclosure tooling and sub-assembly outside China Section 301 duties.",
        },
        {
          step: 3,
          title: "Final QA, compliance labeling & export packing",
          locationId: "vn",
          locationName: "Vietnam / Mexico",
          partId: "part-power",
          typicalLeadTime: "5–7 days",
          detail: "Finished units pass electrical safety, RF/FCC, and shipping safety sign-off before entering target markets.",
          keyChecks: [
            "End-of-line functional burn-in and safety certification marking check",
            "Battery transport paperwork (UN 38.3) and destination customs packing",
          ],
          whyThisHub: "Finalizing assembly in Vietnam or Mexico keeps country-of-origin clean and trims shipping time into North America.",
        },
      ],
      hubComparisons: EBIKE_HUBS,
      recommendedSummary: `Source control electronics from Taiwan/Malaysia and power cells from Korea/Japan, with final assembly of ${label} in Vietnam or Mexico to minimize U.S. duties and transit time.`,
    };
  }

  return {
    productCategory: primary?.name ?? "Complete E-bike",
    modelPreset: "ebike",
    generatedLive: false,
    upstreamRequired: true,
    components: EBIKE_COMPONENTS,
    assemblySteps: EBIKE_ASSEMBLY,
    hubComparisons: EBIKE_HUBS,
    recommendedSummary:
      "Even when selling across the U.S., cells and hub motors originate primarily in China, South Korea, or Taiwan—pair Asian cells with Vietnam or Mexico final assembly to lower U.S. duties and transit lead times.",
  };
}

export async function analyzeSupplyChainDynamic(params: {
  products: ProductSpec[];
  stops: RouteStop[];
  callLlm?: (messages: Array<{ role: "system" | "user"; content: string }>) => Promise<string>;
}): Promise<SupplyChainAnalysis> {
  const primary = params.products[0];
  const base = analyzeSupplyChain(params);
  if (!primary || primary.type !== "custom" || !params.callLlm) {
    return base;
  }

  const cacheKey = primary.name.trim().toLowerCase();
  const hit = dynamicCache.get(cacheKey);
  if (hit) return hit;

  const validIds = Array.from(VALID_ORIGIN_IDS).join(", ");
  const systemPrompt = [
    "You are a hardware supply-chain and manufacturing engineer.",
    `Break down the product "${primary.name}" into 4 real physical sub-assemblies, where to source each part globally, raw materials required, a 3-step manufacturing & final assembly sequence, and 4 candidate assembly hubs.`,
    `Valid location IDs (ONLY use IDs from this exact list): ${validIds}`,
    "Valid 3D part shapes: 'plate', 'box', 'cylinder', 'ring', 'core', 'frame'.",
    "Return ONLY strict JSON matching this exact shape:",
    JSON.stringify({
      components: [
        {
          id: "part-1",
          component: "Part Name",
          shape: "plate",
          shareNote: "Short role note",
          whereToSource: "City / Cluster (Country), Alternate City (Country)",
          primaryOriginId: "tw",
          primaryOriginName: "Taiwan",
          alternateOriginId: "vn",
          alternateOriginName: "Vietnam",
          primaryTariffPct: 6,
          alternateTariffPct: 10,
          primaryTransitDays: 18,
          alternateTransitDays: 22,
          primaryCostTier: "Mid unit cost",
          alternateCostTier: "-10% unit cost",
          differenceSummary: "One crisp sentence comparing tariff, speed, and cost between primary and alternate.",
          tariffNote: "Concise tariff note",
          logisticsNote: "Concise freight note",
          rawMaterials: [
            { name: "Raw Material", origin: "Country", originId: "cn", riskLevel: "high" },
          ],
        },
      ],
      assemblySteps: [
        {
          step: 1,
          title: "Step title",
          locationId: "cn",
          locationName: "China / Taiwan",
          partId: "part-1",
          typicalLeadTime: "1–2 weeks",
          detail: "One crisp sentence on what happens in this stage.",
          keyChecks: ["Key safety or QA check 1", "Key check 2"],
          whyThisHub: "Short sentence explaining why this hub is chosen.",
        },
      ],
      hubComparisons: [
        {
          id: "hub-1",
          name: "Vietnam",
          jurisdictionId: "vn",
          estimatedTariffPct: 8,
          transitDaysToUs: 20,
          costEfficiency: 86,
          regulatoryEase: 82,
          overallScore: 86,
          tradeoff: "Short plain-English tradeoff.",
        },
      ],
      recommendedSummary: "One clear summary sentence.",
    }),
  ].join("\n");

  try {
    const raw = await params.callLlm([
      { role: "system", content: systemPrompt },
      {
        role: "user",
        content: `Generate the complete parts breakdown, supplier hubs, raw materials, and assembly process for: ${primary.name}`,
      },
    ]);
    const match = raw.match(/\{[\s\S]*\}/);
    if (!match) return base;
    const parsed = JSON.parse(match[0]) as Record<string, unknown>;
    const rawComps = Array.isArray(parsed.components) ? parsed.components : [];
    const shapes = new Set<HoloPartShape>(["plate", "box", "cylinder", "ring", "core", "frame"]);

    const components: ComponentOriginItem[] = rawComps
      .slice(0, 5)
      .map((item, idx) => {
        const c = (item ?? {}) as Record<string, unknown>;
        const shapeRaw = String(c.shape ?? "plate") as HoloPartShape;
        const rawMats = Array.isArray(c.rawMaterials) ? c.rawMaterials : [];
        const primaryOriginId = safeOriginId(c.primaryOriginId, "cn");
        const primaryOriginName = String(c.primaryOriginName ?? "China");
        const alternateOriginName = String(c.alternateOriginName ?? "Vietnam / Mexico");
        const alternateOriginId = safeOriginId(
          c.alternateOriginId,
          inferOriginIdFromName(alternateOriginName, primaryOriginId === "cn" ? "vn" : "tw")
        );
        const primaryTariffPct =
          Number.isFinite(Number(c.primaryTariffPct)) && Number(c.primaryTariffPct) >= 0
            ? Math.round(Number(c.primaryTariffPct))
            : primaryOriginId === "cn"
            ? 25
            : 8;
        const alternateTariffPct =
          Number.isFinite(Number(c.alternateTariffPct)) && Number(c.alternateTariffPct) >= 0
            ? Math.round(Number(c.alternateTariffPct))
            : alternateOriginId === "cn"
            ? 25
            : alternateOriginId === "mx"
            ? 4
            : 6;
        const primaryTransitDays =
          Number.isFinite(Number(c.primaryTransitDays)) && Number(c.primaryTransitDays) > 0
            ? Math.round(Number(c.primaryTransitDays))
            : primaryOriginId === "mx"
            ? 6
            : 22;
        const alternateTransitDays =
          Number.isFinite(Number(c.alternateTransitDays)) && Number(c.alternateTransitDays) > 0
            ? Math.round(Number(c.alternateTransitDays))
            : alternateOriginId === "mx"
            ? 6
            : 18;
        return {
          id: String(c.id ?? `part-${idx + 1}`),
          component: String(c.component ?? `Module ${idx + 1}`),
          shape: shapes.has(shapeRaw) ? shapeRaw : "plate",
          shareNote: String(c.shareNote ?? "Core physical module"),
          whereToSource: String(c.whereToSource ?? `${primaryOriginName} industrial hub`),
          primaryOriginId,
          primaryOriginName,
          alternateOriginId,
          alternateOriginName,
          primaryTariffPct,
          alternateTariffPct,
          primaryTransitDays,
          alternateTransitDays,
          primaryCostTier: String(c.primaryCostTier ?? "Primary hub pricing"),
          alternateCostTier: String(c.alternateCostTier ?? "Alternate hub pricing"),
          differenceSummary:
            String(c.differenceSummary ?? "").trim() ||
            `Switching from ${primaryOriginName} (~${primaryTariffPct}% est. duty) to ${alternateOriginName} (~${alternateTariffPct}% est. duty) changes customs exposure and transit lead time.`,
          tariffNote: String(c.tariffNote ?? "Standard customs duties apply."),
          logisticsNote: String(c.logisticsNote ?? "Ocean or air freight depending on weight."),
          rawMaterials: rawMats.slice(0, 4).map((m): RawMaterialItem => {
            const mo = (m ?? {}) as Record<string, unknown>;
            const rl = String(mo.riskLevel ?? "medium");
            const riskLevel: RawMaterialItem["riskLevel"] =
              rl === "high" || rl === "low" ? rl : "medium";
            return {
              name: String(mo.name ?? "Base alloy"),
              origin: String(mo.origin ?? "Global"),
              originId: safeOriginId(mo.originId, "cn"),
              riskLevel,
            };
          }),
        };
      })
      .filter((c) => c.component.trim().length > 0);

    const rawSteps = Array.isArray(parsed.assemblySteps) ? parsed.assemblySteps : [];
    const assemblySteps: AssemblyStepItem[] = rawSteps.slice(0, 4).map((s, idx) => {
      const so = (s ?? {}) as Record<string, unknown>;
      const checks = Array.isArray(so.keyChecks)
        ? so.keyChecks.map((x) => String(x).trim()).filter(Boolean).slice(0, 3)
        : [];
      const linkedPart =
        typeof so.partId === "string" && components.some((c) => c.id === so.partId)
          ? so.partId
          : components[idx % Math.max(1, components.length)]?.id;
      return {
        step: idx + 1,
        title: String(so.title ?? `Stage ${idx + 1}`),
        locationId: safeOriginId(so.locationId, "vn"),
        locationName: String(so.locationName ?? "Regional hub"),
        detail: String(so.detail ?? ""),
        partId: linkedPart,
        typicalLeadTime: String(so.typicalLeadTime ?? "1–2 weeks"),
        keyChecks:
          checks.length > 0
            ? checks
            : [
                "Incoming component tolerances and material verification",
                "End-of-stage functional and safety quality check",
              ],
        whyThisHub:
          String(so.whyThisHub ?? "").trim() ||
          `${String(so.locationName ?? "This hub")} offers an established supplier cluster for this manufacturing stage.`,
      };
    });

    const rawHubs = Array.isArray(parsed.hubComparisons) ? parsed.hubComparisons : [];
    const hubComparisons: AssemblyHubScore[] = rawHubs.slice(0, 4).map((h, idx) => {
      const ho = (h ?? {}) as Record<string, unknown>;
      return {
        id: String(ho.id ?? `hub-${idx + 1}`),
        name: String(ho.name ?? `Hub ${idx + 1}`),
        jurisdictionId: safeOriginId(ho.jurisdictionId, "vn"),
        estimatedTariffPct: Number(ho.estimatedTariffPct ?? 10) || 10,
        transitDaysToUs: Number(ho.transitDaysToUs ?? 18) || 18,
        costEfficiency: Math.min(100, Math.max(20, Number(ho.costEfficiency ?? 75) || 75)),
        regulatoryEase: Math.min(100, Math.max(20, Number(ho.regulatoryEase ?? 75) || 75)),
        overallScore: Math.min(100, Math.max(20, Number(ho.overallScore ?? 78) || 78)),
        tradeoff: String(ho.tradeoff ?? ""),
      };
    });

    if (components.length >= 2) {
      const generated: SupplyChainAnalysis = {
        productCategory: primary.name,
        modelPreset: "procedural",
        generatedLive: true,
        upstreamRequired: true,
        components,
        assemblySteps: assemblySteps.length > 0 ? assemblySteps : base.assemblySteps,
        hubComparisons: hubComparisons.length > 0 ? hubComparisons : base.hubComparisons,
        recommendedSummary:
          String(parsed.recommendedSummary ?? "").trim() || base.recommendedSummary,
      };
      dynamicCache.set(cacheKey, generated);
      return generated;
    }
  } catch {
    // Fall back gracefully
  }

  return base;
}
