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
  alternateOriginName: string;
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

const EBIKE_COMPONENTS: ComponentOriginItem[] = [
  {
    id: "comp-cells",
    component: "Lithium-Ion Battery Pack",
    shape: "box",
    shareNote: "~85% global cell capacity in East Asia",
    whereToSource: "Ningde / Shenzhen (China), Cheonan (South Korea), Osaka (Japan)",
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
    shape: "cylinder",
    shareNote: "Core drivetrain & BMS electronics",
    whereToSource: "Suzhou / Shenzhen (China), Taichung (Taiwan)",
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
    shape: "frame",
    shareNote: "Welded 6061 frame, fork, hydraulic brakes",
    whereToSource: "Taichung (Taiwan), Haiphong / Binh Duong (Vietnam)",
    primaryOriginId: "tw",
    primaryOriginName: "Taiwan",
    alternateOriginName: "Vietnam",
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
    detail: "Cells are matched, spot-welded into battery modules with a BMS, sealed into packs, and certified for international transport.",
  },
  {
    step: 2,
    title: "Hydroforming, frame welding & wheel sub-assembly",
    locationId: "vn",
    locationName: "Vietnam / Taiwan",
    detail: "Aluminum frames are TIG-welded, heat-treated, painted, and pre-kitted with forks, brakes, and drivetrain mounts.",
  },
  {
    step: 3,
    title: "Final mechanical & electrical assembly + UL 2849 system sign-off",
    locationId: "mx",
    locationName: "Mexico / Vietnam",
    detail: "Motor, controller, charger, and battery pack are mated onto the frame, tested as one complete UL 2849 system, and packed for U.S. shipment.",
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
    id: "comp-osat",
    component: "OSAT Packaging & HBM Integration",
    shape: "plate",
    shareNote: "CoWoS / substrate packaging, testing, HBM stacking",
    whereToSource: "Penang (Malaysia), Kaohsiung (Taiwan), Singapore",
    primaryOriginId: "my",
    primaryOriginName: "Malaysia",
    alternateOriginName: "Taiwan / Singapore",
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
    alternateOriginName: "Malaysia / Mexico",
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
    detail: "Silicon wafers undergo lithography, etching, and wafer probe testing under Taiwan MOEA export controls.",
  },
  {
    step: 2,
    title: "OSAT packaging, HBM stacking & burn-in test",
    locationId: "my",
    locationName: "Malaysia (Penang) / Singapore",
    detail: "Logic dies and memory stacks are bonded onto ABF substrates, encapsulated, and thermally tested outside mainland China.",
  },
  {
    step: 3,
    title: "SMT board assembly & final enclosure integration",
    locationId: "mx",
    locationName: "Mexico (Guadalajara) / Vietnam",
    detail: "Packaged chips are mounted onto multi-layer PCBs with power and thermal hardware, then shipped into U.S. markets under clean origin rules.",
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
          alternateOriginName: "Taiwan / Mexico",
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
          alternateOriginName: "Malaysia / South Korea",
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
          alternateOriginName: "Japan / China",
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
          detail: "Control boards, sensors, and power modules undergo functional test and firmware burn-in prior to kitting.",
        },
        {
          step: 2,
          title: "Structural housing & sub-assembly integration",
          locationId: "vn",
          locationName: "Vietnam / Mexico",
          detail: "Mechanical chassis, actuators, and wiring harnesses are assembled and sealed to IP environmental ratings.",
        },
        {
          step: 3,
          title: "Final QA, compliance labeling & export packing",
          locationId: "vn",
          locationName: "Vietnam / Mexico",
          detail: "Finished units pass electrical safety, RF/FCC, and shipping safety sign-off before entering target markets.",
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
          alternateOriginName: "Vietnam",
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
          detail: "One crisp sentence on what happens in this stage.",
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
        return {
          id: String(c.id ?? `part-${idx + 1}`),
          component: String(c.component ?? `Module ${idx + 1}`),
          shape: shapes.has(shapeRaw) ? shapeRaw : "plate",
          shareNote: String(c.shareNote ?? "Core physical module"),
          whereToSource: String(c.whereToSource ?? `${String(c.primaryOriginName ?? "Asia")} industrial hub`),
          primaryOriginId: safeOriginId(c.primaryOriginId, "cn"),
          primaryOriginName: String(c.primaryOriginName ?? "China"),
          alternateOriginName: String(c.alternateOriginName ?? "Vietnam / Mexico"),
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
      return {
        step: idx + 1,
        title: String(so.title ?? `Stage ${idx + 1}`),
        locationId: safeOriginId(so.locationId, "vn"),
        locationName: String(so.locationName ?? "Regional hub"),
        detail: String(so.detail ?? ""),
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
