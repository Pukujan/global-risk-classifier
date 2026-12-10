import type { ProductSpec, RouteStop } from "./types.js";

export interface RawMaterialItem {
  name: string;
  origin: string;
  originId: string;
  riskLevel: "low" | "medium" | "high";
}

export interface ComponentOriginItem {
  id: string;
  component: string;
  shareNote: string;
  primaryOriginId: string;
  primaryOriginName: string;
  alternateOriginName: string;
  tariffNote: string;
  logisticsNote: string;
  rawMaterials: RawMaterialItem[];
}

export interface AssemblyHubScore {
  id: string;
  name: string;
  jurisdictionId: string;
  estimatedTariffPct: number;
  transitDaysToUs: number;
  costEfficiency: number; // 0-100 (higher = cheaper landed cost)
  regulatoryEase: number; // 0-100 (higher = smoother compliance)
  overallScore: number; // 0-100
  tradeoff: string;
}

export interface SupplyChainAnalysis {
  productCategory: string;
  upstreamRequired: boolean;
  components: ComponentOriginItem[];
  hubComparisons: AssemblyHubScore[];
  recommendedSummary: string;
}

const EBIKE_COMPONENTS: ComponentOriginItem[] = [
  {
    id: "comp-cells",
    component: "Lithium-Ion Battery Pack",
    shareNote: "~85% global cell capacity in East Asia",
    primaryOriginId: "cn",
    primaryOriginName: "China",
    alternateOriginName: "South Korea / Japan",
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
    shareNote: "Core drivetrain & BMS electronics",
    primaryOriginId: "cn",
    primaryOriginName: "China",
    alternateOriginName: "Taiwan",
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
    shareNote: "Welded 6061 frame, fork, hydraulic brakes",
    primaryOriginId: "tw",
    primaryOriginName: "Taiwan",
    alternateOriginName: "Vietnam",
    tariffNote: "Avoids China Section 301 (~5.5%–11% standard MFN duty)",
    logisticsNote: "High volume cargo; pairs well with regional CKD assembly",
    rawMaterials: [
      { name: "6061-T6 Aluminum Tubing", origin: "Taiwan / Vietnam", originId: "tw", riskLevel: "low" },
      { name: "Chromoly Steel Fasteners", origin: "Taiwan", originId: "tw", riskLevel: "low" },
      { name: "Rubber Tires & Hydraulic Seals", origin: "Taiwan / SE Asia", originId: "sg", riskLevel: "low" },
    ],
  },
];

const EBIKE_HUBS: AssemblyHubScore[] = [
  {
    id: "hub-tw-vn",
    name: "Taiwan / Vietnam",
    jurisdictionId: "tw",
    estimatedTariffPct: 11,
    transitDaysToUs: 21,
    costEfficiency: 84,
    regulatoryEase: 82,
    overallScore: 86,
    tradeoff:
      "Mature e-bike OEM ecosystem with much lower U.S. duties than China direct; still requires UN 38.3 for cells and UL 2849/2271 for U.S. retail.",
  },
  {
    id: "hub-us-ca",
    name: "California (US Assembly)",
    jurisdictionId: "ca",
    estimatedTariffPct: 14,
    transitDaysToUs: 5,
    costEfficiency: 58,
    regulatoryEase: 78,
    overallScore: 76,
    tradeoff:
      "Fastest domestic shipping to TX/NJ/NYC, but cells and motors still ship from China/Korea/Taiwan with inbound duties and higher U.S. assembly labor.",
  },
  {
    id: "hub-cn",
    name: "China Direct",
    jurisdictionId: "cn",
    estimatedTariffPct: 28,
    transitDaysToUs: 26,
    costEfficiency: 72,
    regulatoryEase: 68,
    overallScore: 71,
    tradeoff:
      "Lowest factory unit cost and deepest supplier density, offset by steep U.S. Section 301 tariffs and longer ocean lead times.",
  },
  {
    id: "hub-eu-de",
    name: "Germany (EU Hub)",
    jurisdictionId: "de",
    estimatedTariffPct: 6,
    transitDaysToUs: 16,
    costEfficiency: 52,
    regulatoryEase: 74,
    overallScore: 68,
    tradeoff:
      "Strong for EU retail under Regulation (EU) 2023/1542, but uneconomical as an export base to the U.S.",
  },
];

const SEMI_COMPONENTS: ComponentOriginItem[] = [
  {
    id: "comp-wafer",
    component: "Silicon Wafers & Logic Die",
    shareNote: "Leading-edge foundry fabrication",
    primaryOriginId: "tw",
    primaryOriginName: "Taiwan",
    alternateOriginName: "South Korea",
    tariffNote: "Low MFN import duty into U.S.; governed by export licensing",
    logisticsNote: "Air freight temperature-controlled; Taiwan MOEA SHTC screening",
    rawMaterials: [
      { name: "Ultra-Pure 300mm Silicon Ingots", origin: "Japan / Taiwan", originId: "jp", riskLevel: "medium" },
      { name: "EUV Photoresist & Etch Gases", origin: "Japan / South Korea", originId: "jp", riskLevel: "high" },
      { name: "EUV Lithography Tooling", origin: "Netherlands", originId: "nl", riskLevel: "high" },
    ],
  },
  {
    id: "comp-pcb",
    component: "PCB, Enclosures & Passive Hardware",
    shareNote: "Board-level hardware & thermal chassis",
    primaryOriginId: "cn",
    primaryOriginName: "China",
    alternateOriginName: "Taiwan / Singapore",
    tariffNote: "U.S. Section 301 tariffs (25%+) on Chinese-origin boards/assemblies",
    logisticsNote: "Integrating advanced silicon inside China triggers BIS/MOFCOM friction",
    rawMaterials: [
      { name: "ABF Substrate & Copper Clad Laminate", origin: "Japan / Taiwan", originId: "tw", riskLevel: "medium" },
      { name: "CNC Aluminum Thermal Heatsink", origin: "China / Vietnam", originId: "cn", riskLevel: "medium" },
      { name: "MLCC Capacitors & Power Inductors", origin: "Japan / China", originId: "jp", riskLevel: "low" },
    ],
  },
  {
    id: "comp-osat",
    component: "OSAT Packaging & Final Board Assembly",
    shareNote: "Testing, SMT, final system build",
    primaryOriginId: "sg",
    primaryOriginName: "Singapore / SE Asia",
    alternateOriginName: "Taiwan / Japan",
    tariffNote: "Substantial transformation outside China lowers U.S. duty exposure",
    logisticsNote: "4–6 days air freight or 18–24 days ocean to U.S. hubs",
    rawMaterials: [
      { name: "HBM High-Bandwidth Memory Stacks", origin: "South Korea", originId: "kr", riskLevel: "high" },
      { name: "Lead-Free Solder & Epoxy Underfill", origin: "Japan / Singapore", originId: "sg", riskLevel: "low" },
    ],
  },
];

const SEMI_HUBS: AssemblyHubScore[] = [
  {
    id: "hub-sg-sea",
    name: "Singapore / SE Asia",
    jurisdictionId: "sg",
    estimatedTariffPct: 4,
    transitDaysToUs: 18,
    costEfficiency: 86,
    regulatoryEase: 84,
    overallScore: 88,
    tradeoff:
      "Best balance for Taiwan silicon + non-China final integration: avoids U.S. Section 301 tariffs and China dual-use bottlenecks while keeping fast air/ocean lanes.",
  },
  {
    id: "hub-tw",
    name: "Taiwan End-to-End",
    jurisdictionId: "tw",
    estimatedTariffPct: 3,
    transitDaysToUs: 16,
    costEfficiency: 78,
    regulatoryEase: 88,
    overallScore: 86,
    tradeoff:
      "Tightest silicon-to-system engineering quality and zero extra cross-border chip transfers before U.S. shipment; slightly higher assembly cost than Southeast Asia.",
  },
  {
    id: "hub-jp",
    name: "Japan EMS",
    jurisdictionId: "jp",
    estimatedTariffPct: 3,
    transitDaysToUs: 14,
    costEfficiency: 68,
    regulatoryEase: 82,
    overallScore: 79,
    tradeoff:
      "High reliability and clean U.S. trade alignment under METI FEFTA, at higher factory labor cost.",
  },
  {
    id: "hub-cn-semi",
    name: "China Assembly",
    jurisdictionId: "cn",
    estimatedTariffPct: 25,
    transitDaysToUs: 22,
    costEfficiency: 64,
    regulatoryEase: 42,
    overallScore: 54,
    tradeoff:
      "Low local hardware cost, but combining Taiwan silicon in China for U.S. sale triggers steep U.S. Section 301 tariffs and dual U.S. BIS / China MOFCOM export-control hurdles.",
  },
];

export function analyzeSupplyChain(params: {
  products: ProductSpec[];
  stops: RouteStop[];
}): SupplyChainAnalysis {
  const primary = params.products[0];
  const isSemi = primary?.type === "semiconductor";

  if (isSemi) {
    return {
      productCategory: primary.name,
      upstreamRequired: true,
      components: SEMI_COMPONENTS,
      hubComparisons: SEMI_HUBS,
      recommendedSummary:
        "Keep silicon fabrication in Taiwan and do final board/system assembly in Southeast Asia (Malaysia/Vietnam/Singapore) or Taiwan to avoid U.S. Section 301 tariffs and China re-export controls, while sourcing non-controlled mechanical hardware cleanly.",
    };
  }

  return {
    productCategory: primary?.name ?? "Complete E-bike",
    upstreamRequired: true,
    components: EBIKE_COMPONENTS,
    hubComparisons: EBIKE_HUBS,
    recommendedSummary:
      "Even with U.S. final assembly (such as California), lithium-ion cells and hub motors still originate primarily in China, South Korea, or Taiwan—so upstream UN 38.3 hazmat transport and component tariffs apply before domestic distribution to TX, NJ, and NYC.",
  };
}
