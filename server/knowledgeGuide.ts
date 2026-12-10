import { JURISDICTION_ATLAS } from "./catalog.js";
import { getOctoConfig, octoClient } from "./octoClient.js";
import type {
  ClarifyingFacts,
  ColdStartSnippet,
  GraphWalkStop,
  MarketAssessmentReport,
  ProductSpec,
  RouteStop,
  RouteStopRole,
  VisualBlock,
  VisualStopRule,
  VisualStopSummary,
  VisualWhiteboardEdge,
  VisualWhiteboardNode,
} from "./types.js";

const EXPORT_STANDARD_CODES = new Set([
  "UN 38.3",
  "TW-SHTC-PERMIT",
  "JP-FEFTA-PERMIT",
  "US-BIS-EAR",
  "EU-DUAL-USE-2021-821",
  "NL-EXPORT-SEMI",
  "KR-MOTIE-SEMI",
  "CN-MOFCOM-SEMI",
]);

const TRANSIT_STANDARD_CODES = new Set([
  "SG-STGC-SEMI",
  "JP-FEFTA-PERMIT",
  "EU-DUAL-USE-2021-821",
  "NL-EXPORT-SEMI",
  "UN 38.3",
]);

const PURE_KNOWLEDGE_BY_CODE: Record<string, { title: string; whatItIs: string }> = {
  "UL 2849": {
    title: "NYC Local Law 39 · Complete E-bike Electrical System Safety",
    whatItIs:
      "Evaluates the e-bike battery, charger, and drive system together as one complete electrical unit. Required by New York City Local Law 39 for selling complete e-bikes in the city.",
  },
  "UL 2271": {
    title: "Lithium-Ion Battery Pack Safety Standard",
    whatItIs:
      "Tests standalone lithium-ion battery packs for thermal safety, electrical protection, and enclosure durability. Required under New York State General Business Law § 495-a and California e-bike battery rules.",
  },
  "CE-EU-2023-1542": {
    title: "European Union Batteries Regulation (EU) 2023/1542",
    whatItIs:
      "Sets safety, CE conformity, labeling, and producer registration requirements for Light Means of Transport batteries sold inside Germany and across the European Union.",
  },
  CCC: {
    title: "China Compulsory Certification (SAMR)",
    whatItIs:
      "China's domestic market safety certification required by the State Administration for Market Regulation for e-bike lithium-ion batteries and chargers sold inside mainland China.",
  },
  "UN 38.3": {
    title: "United Nations Lithium Battery Transport Safety",
    whatItIs:
      "International transport testing (altitude, thermal, vibration, shock, and short-circuit checks) required by air, ocean, and road carriers before shipping lithium-ion batteries across borders.",
  },
  "PSE-CIRCLE": {
    title: "Japan DENAN Circular PSE Mark",
    whatItIs:
      "Japan's Electrical Appliances and Materials Safety Act mark for lithium-ion batteries and power supplies sold to consumers in Japan.",
  },
  "KC-62133-2": {
    title: "South Korea KC Safety Certification",
    whatItIs:
      "Mandatory Korean safety certification (KC 62133-2) for portable and micromobility lithium-ion battery packs sold inside South Korea.",
  },
  "ECAS-IEC-62133": {
    title: "UAE MoIAT ECAS Conformity",
    whatItIs:
      "Emirates Conformity Assessment Scheme safety review for regulated electrical and battery products placed on the United Arab Emirates market.",
  },
  "SASO-SABER": {
    title: "Saudi Arabia SASO / SABER Conformity",
    whatItIs:
      "Product conformity registration required through Saudi Arabia's SABER platform before importing and selling regulated electrical goods.",
  },
  "FR-TRIMAN-EPR": {
    title: "France Triman & Extended Producer Responsibility",
    whatItIs:
      "French consumer recycling signage and producer registration required when selling batteries or electronics to buyers in France.",
  },
  "NJ-CLASS-COMPLIANT": {
    title: "New Jersey P.L. 2025, c. 285 E-bike Classification",
    whatItIs:
      "New Jersey's statutory classification law for electric motorized bicycles, which restricts direct online sales depending on vehicle class.",
  },
  "TW-SHTC-PERMIT": {
    title: "Taiwan MOEA Strategic High-Tech Commodities Export Control",
    whatItIs:
      "Taiwan's Ministry of Economic Affairs export licensing framework governing cross-border shipment of advanced semiconductors and strategic high-tech goods.",
  },
  "JP-FEFTA-PERMIT": {
    title: "Japan METI Foreign Exchange and Foreign Trade Act (FEFTA)",
    whatItIs:
      "Japan's export and catch-all trade control law administered by METI, covering advanced semiconductor equipment, chips, and controlled transshipments.",
  },
  "US-BIS-EAR": {
    title: "U.S. Export Administration Regulations (BIS)",
    whatItIs:
      "Federal export control rules administered by the U.S. Bureau of Industry and Security governing advanced computing chips, destinations, and end-use screening.",
  },
  "EU-DUAL-USE-2021-821": {
    title: "EU Dual-Use Export Control Regulation (EU) 2021/821",
    whatItIs:
      "European Union framework regulating exports, brokering, and transit of dual-use semiconductors and controlled technologies.",
  },
  "NL-EXPORT-SEMI": {
    title: "Netherlands National Semiconductor Export Controls",
    whatItIs:
      "Dutch national licensing rules alongside EU Dual-Use controls for advanced semiconductor manufacturing and compute hardware.",
  },
  "KR-MOTIE-SEMI": {
    title: "South Korea MOTIE Strategic Items Export Control",
    whatItIs:
      "Export control regime overseen by South Korea's Ministry of Trade, Industry and Energy for strategic semiconductor goods.",
  },
  "CN-MOFCOM-SEMI": {
    title: "China MOFCOM Dual-Use Export Controls",
    whatItIs:
      "Export licensing administered by China's Ministry of Commerce for controlled dual-use technologies and semiconductor-related items.",
  },
  "SG-STGC-SEMI": {
    title: "Singapore Strategic Goods (Control) Act",
    whatItIs:
      "Singapore Customs framework screening export, transshipment, and transit of strategic semiconductors and controlled electronics through Singapore.",
  },
  "AE-EOCN-BIS": {
    title: "UAE EOCN & Regional Advanced Computing Controls",
    whatItIs:
      "United Arab Emirates Executive Office for Control & Non-Proliferation rules alongside U.S. BIS regional licensing requirements for advanced AI compute chips.",
  },
};

export function roleLabelFor(role: RouteStopRole): string {
  if (role === "origin") return "Made here";
  if (role === "transit") return "Transit";
  return "Sell here";
}

export function inferProductsFromQuestion(
  question: string,
  fallbackProducts: ProductSpec[],
  salesChannel: ClarifyingFacts["salesChannel"] = "online"
): { products: ProductSpec[]; inferred: boolean } {
  const q = question.toLowerCase();

  const mentionsChip =
    /\b(silicon|chip|chips|semiconductor|semiconductors|gpu|gpus|processor|processors|asic|fpga|wafer|ai compute|compute chip)\b/.test(
      q
    );
  const mentionsEbike =
    /\b(e-?bike|e-?bikes|electric bike|electric bikes|micromobility|scooter)\b/.test(
      q
    );
  const mentionsBattery =
    /\b(battery|batteries|lithium|li-ion|battery pack|cells)\b/.test(q);
  const mentionsCharger = /\b(charger|chargers|charging adapter)\b/.test(q);

  const inferred: ProductSpec[] = [];
  if (mentionsChip) {
    inferred.push({
      id: "prod-semiconductor",
      name: /\bhardware\b/.test(q)
        ? "Silicon Chips & Hardware"
        : "AI / Compute Chip",
      type: "semiconductor",
      modelNumber: "CHIP-H200-ADV",
      isStandalone: true,
      salesChannel,
    });
  }
  if (mentionsEbike) {
    inferred.push({
      id: "prod-ebike",
      name: "Complete E-bike",
      type: "ebike",
      modelNumber: "EBK-2026",
      isStandalone: false,
      salesChannel,
    });
  }
  if (mentionsBattery && !mentionsEbike) {
    inferred.push({
      id: "prod-battery",
      name: "Battery Pack",
      type: "replacement_battery",
      modelNumber: "BAT-X100",
      isStandalone: true,
      salesChannel,
    });
  }
  if (mentionsCharger) {
    inferred.push({
      id: "prod-charger",
      name: "E-bike Charger",
      type: "charger",
      modelNumber: "CHG-42V",
      isStandalone: true,
      salesChannel,
    });
  }

  if (inferred.length > 0) {
    return { products: inferred, inferred: true };
  }

  // Catch custom unseen products & industrial equipment cleanly so any user query works end-to-end
  if (
    /\b(gene\s*tech\w*|genomic\w*|biotech\w*|bio-?lab|crispr|laboratory|lab\s+supplies)\b/.test(
      q
    )
  ) {
    const label = /\bagricultur|\bfarm|\bseed|\bcrop/.test(q)
      ? "Agri-Biotech & Gene Lab Systems"
      : "Biotech & Gene Lab Equipment";
    return {
      products: [
        {
          id: `prod-custom-${label.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
          name: label,
          type: "custom",
          isStandalone: true,
          salesChannel,
        },
      ],
      inferred: true,
    };
  }

  if (
    /\b(agricultur\w*|farm(?:ing)?|agritech|agri-?tech|precision\s+farm\w*|harvest\w*|crop)\b/.test(
      q
    )
  ) {
    const label = /\bdrone/.test(q)
      ? "Agricultural Drones"
      : /\birrigation\b/.test(q)
      ? "Smart Irrigation Systems"
      : /\bharvester\b/.test(q)
      ? "Solar-Electric Harvesters"
      : /\bcold[- ]?chain|storage\b/.test(q)
      ? "Agri Cold-Chain Systems"
      : "Agricultural Machinery";
    return {
      products: [
        {
          id: `prod-custom-${label.toLowerCase().replace(/\s+/g, "-")}`,
          name: label,
          type: "custom",
          isStandalone: true,
          salesChannel,
        },
      ],
      inferred: true,
    };
  }

  const customMatch = q.match(
    /\b(agricultural machinery|farm equipment|industrial machinery|food processing machinery|cold[- ]?chain equipment|cold[- ]?chain vaccine freezers?|vaccine freezers?|desalination units?|marine desalination|surgical robotics?|surgical robots?|coffee roasters?|thermal cyclers?|sequencing reagents?|construction equipment|machinery|tractors?|harvesters?|drones?|robotics?|robots?|solar panels?|solar inverters?|wind turbines?|heat pumps?|ev chargers?|electric vehicles?|smartwatch(?:es)?|smart glasses|wearables?|medical devices?|diagnostic equipment|ultrasound|biotech|lab equipment|espresso machines?|coffee machines?|electric skateboards?|consumer electronics|hardware|servers?|pcb|laptops?|phones?|sensors?|3d printers?|vr headsets?|smart irrigation|water purification|textiles|pharmaceuticals?)\b/
  );
  if (customMatch) {
    const label = customMatch[1]
      .split(/\s+/)
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
      .join(" ");
    return {
      products: [
        {
          id: `prod-custom-${customMatch[1].replace(/\s+/g, "-")}`,
          name: label,
          type: "custom",
          isStandalone: true,
          salesChannel,
        },
      ],
      inferred: true,
    };
  }

  // Catch phrasing like "build/make/sell/bring/export <custom product> in/to ..."
  const verbPhrase = q.match(
    /\b(?:build|make|manufacture|assemble|sell|ship|import|export|source|bring|supply)\s+(?:a\s+|an\s+|my\s+|our\s+|advanced\s+|affordable\s+|modern\s+)?([a-z0-9][a-z0-9 -]{2,32}?)\s+(?:from|in|to|into|across|for)\b/
  );
  if (verbPhrase) {
    const candidate = verbPhrase[1].trim();
    if (
      candidate.length >= 3 &&
      !/^(them|it|this|that|goods|items|products|things|units|stock|inventory|company|business|pipeline|route|best pipeline)$/.test(
        candidate
      )
    ) {
      const label = candidate.charAt(0).toUpperCase() + candidate.slice(1);
      return {
        products: [
          {
            id: `prod-custom-${candidate.replace(/\s+/g, "-")}`,
            name: label,
            type: "custom",
            isStandalone: true,
            salesChannel,
          },
        ],
        inferred: true,
      };
    }
  }

  return { products: fallbackProducts, inferred: false };
}

export function inferStopsFromQuestion(
  question: string,
  fallbackStops: RouteStop[]
): { stops: RouteStop[]; inferred: boolean } {
  const q = question.toLowerCase();

  // Multi-state USA pipeline (e.g. "build and sell e bikes in usa in multiple states")
  if (
    (/\b(usa|u\.s\.|us|united states)\b/.test(q) &&
      /\b(multiple states|multi[- ]?state|several states|across states|all states|states)\b/.test(q)) ||
    /\bmultiple us states\b/.test(q)
  ) {
    const buildInUs = /\b(build|make|manufacture|assemble)\b/.test(q);
    return {
      stops: buildInUs
        ? [
            { id: "cn", role: "origin" },
            { id: "ca", role: "transit" },
            { id: "tx", role: "sell" },
            { id: "nj", role: "sell" },
            { id: "nyc", role: "sell" },
          ]
        : [
            { id: fallbackStops[0]?.id ?? "cn", role: "origin" },
            { id: "ca", role: "sell" },
            { id: "tx", role: "sell" },
            { id: "nj", role: "sell" },
            { id: "nyc", role: "sell" },
          ],
      inferred: true,
    };
  }

  // Multi-country Europe pipeline
  if (/\b(europe|eu)\b/.test(q) && /\b(multiple|several|across|countries|markets)\b/.test(q)) {
    const buildInEu = /\b(build|make|manufacture|assemble)\b/.test(q) && !/\bchina\b/.test(q);
    return {
      stops: buildInEu
        ? [
            { id: "de", role: "origin" },
            { id: "fr", role: "sell" },
            { id: "nl", role: "sell" },
          ]
        : [
            { id: fallbackStops[0]?.id ?? "cn", role: "origin" },
            { id: "de", role: "sell" },
            { id: "fr", role: "sell" },
            { id: "nl", role: "sell" },
          ],
      inferred: true,
    };
  }

  // Explicit place mentions in the question
  const placePatterns: Array<[RegExp, string]> = [
    [/\bchina\b/, "cn"],
    [/\btaiwan\b/, "tw"],
    [/\bsingapore\b/, "sg"],
    [/\bgermany\b/, "de"],
    [/\bfrance\b/, "fr"],
    [/\bnetherlands\b|\bdutch\b/, "nl"],
    [/\bjapan\b|\btokyo\b/, "jp"],
    [/\bosaka\b/, "osaka"],
    [/\bsouth korea\b|\bkorea\b/, "kr"],
    [/\buae\b|\bdubai\b|\bemirates\b/, "ae"],
    [/\bsaudi\b/, "sa"],
    [/\bnew york city\b|\bnyc\b|\bnew york\b/, "nyc"],
    [/\bnew jersey\b|\bnj\b/, "nj"],
    [/\bcalifornia\b/, "ca"],
    [/\btexas\b/, "tx"],
    [/\btoronto\b|\bcanada\b/, "toronto"],
    [/\blondon\b|\buk\b/, "london"],
    [/\bvietnam\b|\bhaiphong\b|\bho chi minh\b/, "vn"],
    [/\bmexico\b|\bmonterrey\b|\bguadalajara\b/, "mx"],
    [/\bmalaysia\b|\bpenang\b/, "my"],
    [/\bindia\b|\bbengaluru\b|\bchennai\b/, "in"],
  ];

  const found: Array<{ id: string; pos: number }> = [];
  for (const [re, id] of placePatterns) {
    const m = re.exec(q);
    if (m && !found.some((f) => f.id === id)) {
      found.push({ id, pos: m.index });
    }
  }

  // Catch generic USA / United States mentions if no specific US state/city was already matched
  const hasUsStop = found.some((f) => ["nyc", "nj", "ca", "tx"].includes(f.id));
  if (!hasUsStop) {
    const usMatch = /\b(usa|u\.s\.a\.|u\.s\.|united states|america)\b/.exec(q);
    if (usMatch) {
      found.push({ id: "nyc", pos: usMatch.index });
    }
  }

  found.sort((a, b) => a.pos - b.pos);

  if (found.length >= 2) {
    const isCompare = /\b(compare|vs|versus)\b/.test(q);
    if (isCompare) {
      return {
        stops: found.map((f) => ({ id: f.id, role: "sell" as RouteStopRole })),
        inferred: true,
      };
    }
    const hasSupplyChainWords =
      /\b(through|via|transit|combine|combines|hardware|assembl|factory|manufactur|route|pipeline|supply chain)\b/.test(
        q
      );
    return {
      stops: found.map((f, idx) => ({
        id: f.id,
        role:
          idx === 0
            ? "origin"
            : idx === found.length - 1
            ? "sell"
            : hasSupplyChainWords
            ? "transit"
            : "sell",
      })),
      inferred: true,
    };
  }

  if (found.length === 1) {
    const targetId = found[0].id;
    const alreadyInFallback = fallbackStops.some((s) => s.id === targetId);
    const looksLikeNewRouteIntent =
      /\b(start|launch|import|export|ship|bring|sell|supply chain|business|machinery|build|manufacture|source|to|into|in|gaps?|boost|recommend|market|agricultur\w*|farm\w*|lab|biotech|tech\w*|product|opportunit\w*|innovat\w*|strategy)\b/.test(
        q
      );
    if (!alreadyInFallback && looksLikeNewRouteIntent) {
      const originCue = new RegExp(
        `\\b(from|made in|manufactured in|sourced from|export(?:ing)? from)\\s+[a-z\\s]{0,18}${q.slice(found[0].pos, found[0].pos + 4)}`
      ).test(q);
      if (originCue) {
        const existingSells = fallbackStops.filter(
          (s) => s.role === "sell" && s.id !== targetId
        );
        return {
          stops: [
            { id: targetId, role: "origin" },
            ...(existingSells.length > 0
              ? existingSells
              : [{ id: targetId === "nyc" ? "de" : "nyc", role: "sell" as const }]),
          ],
          inferred: true,
        };
      }
      const defaultOrigin = targetId === "cn" ? "jp" : "cn";
      return {
        stops: [
          { id: defaultOrigin, role: "origin" },
          { id: targetId, role: "sell" },
        ],
        inferred: true,
      };
    }
  }

  return { stops: fallbackStops, inferred: false };
}

export function normalizeRouteStops(
  raw: unknown,
  options?: { allowEmpty?: boolean }
): RouteStop[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    if (options?.allowEmpty) return [];
    return [
      { id: "cn", role: "origin" },
      { id: "nyc", role: "sell" },
    ];
  }
  const out: RouteStop[] = [];
  raw.forEach((entry, idx) => {
    if (typeof entry === "string" && entry.trim()) {
      const role: RouteStopRole =
        raw.length === 1
          ? "sell"
          : idx === 0
          ? "origin"
          : idx === raw.length - 1
          ? "sell"
          : "transit";
      out.push({ id: entry.trim(), role });
    } else if (entry && typeof entry === "object" && "id" in entry) {
      const id = String((entry as { id: unknown }).id ?? "").trim();
      const rawRole = String((entry as { role?: unknown }).role ?? "sell");
      const role: RouteStopRole =
        rawRole === "origin" || rawRole === "transit" || rawRole === "sell"
          ? rawRole
          : idx === 0
          ? "origin"
          : "sell";
      if (id) out.push({ id, role });
    }
  });
  if (out.length > 0) return out;
  return options?.allowEmpty ? [] : [{ id: "nyc", role: "sell" }];
}

function isBatteryOrMobility(products: ProductSpec[]): boolean {
  return products.some(
    (p) =>
      p.type === "ebike" ||
      p.type === "replacement_battery" ||
      p.type === "charger" ||
      /battery|e-?bike|scooter|lithium|charger/i.test(p.name)
  );
}

function isSemiconductor(products: ProductSpec[]): boolean {
  return products.some(
    (p) =>
      p.type === "semiconductor" ||
      /chip|semi|gpu|accelerator|processor|transceiver|wafer/i.test(p.name)
  );
}

export function buildRoleAwareStops(params: {
  products: ProductSpec[];
  stops: RouteStop[];
  reports: MarketAssessmentReport[];
  facts: ClarifyingFacts;
}): VisualStopSummary[] {
  const byJurisdiction = new Map(params.reports.map((r) => [r.jurisdictionId, r]));
  const hasBattery = isBatteryOrMobility(params.products);
  const hasSemi = isSemiconductor(params.products);

  return params.stops.map((stop) => {
    const rep = byJurisdiction.get(stop.id);
    const atlasEntry = JURISDICTION_ATLAS.find((j) => j.id === stop.id);
    const name = rep?.jurisdictionName ?? atlasEntry?.name ?? stop.id;
    const shortName = name.split(",")[0];
    const roleLabel = roleLabelFor(stop.role);

    if (stop.role === "origin") {
      const exportRules: VisualStopRule[] = [];
      for (const chk of rep?.activeChecks ?? []) {
        const code = chk.requiredStandardCode ?? "";
        if (code && EXPORT_STANDARD_CODES.has(code)) {
          const pure = PURE_KNOWLEDGE_BY_CODE[code];
          exportRules.push({
            code,
            title: pure?.title ?? chk.title,
            whatItIs: pure?.whatItIs ?? chk.title,
            sourceTitle: chk.sourceTitle,
            sourceUrl: chk.sourceUrl,
          });
        }
      }

      if (hasBattery && !exportRules.some((r) => r.code === "UN 38.3")) {
        exportRules.push({
          code: "UN 38.3",
          title: PURE_KNOWLEDGE_BY_CODE["UN 38.3"].title,
          whatItIs: PURE_KNOWLEDGE_BY_CODE["UN 38.3"].whatItIs,
          sourceTitle: "UNECE · Manual of Tests and Criteria (UN 38.3)",
          sourceUrl: "https://unece.org/transport/dangerous-goods",
        });
      }

      const domesticNote =
        stop.id === "cn" && hasBattery
          ? `Because this item is only manufactured in ${shortName} for export, domestic Chinese store-shelf certification (CCC) does not apply. International carriers require United Nations lithium-battery transport testing (UN 38.3) and standard export customs paperwork.`
          : exportRules.length > 0
          ? `Leaving ${shortName} as the origin focuses on export controls and international shipping safety rather than local retail laws.`
          : `Exporting from ${shortName} requires standard customs export documentation and carrier safety declarations; domestic retail laws only apply if you also sell locally.`;

      return {
        jurisdictionId: stop.id,
        name,
        role: stop.role,
        roleLabel,
        summary: domesticNote,
        coverage: "reviewed",
        rules: exportRules,
      };
    }

    if (stop.role === "transit") {
      const transitRules: VisualStopRule[] = [];
      for (const chk of rep?.activeChecks ?? []) {
        const code = chk.requiredStandardCode ?? "";
        if (code && TRANSIT_STANDARD_CODES.has(code)) {
          const pure = PURE_KNOWLEDGE_BY_CODE[code];
          transitRules.push({
            code,
            title: pure?.title ?? chk.title,
            whatItIs: pure?.whatItIs ?? chk.title,
            sourceTitle: chk.sourceTitle,
            sourceUrl: chk.sourceUrl,
          });
        }
      }

      const transitSummary =
        hasSemi && transitRules.length > 0
          ? `Passing controlled electronics through ${shortName} triggers strategic-goods transshipment and re-export screening, even when the shipment is not sold locally.`
          : `Bonded cargo passing through ${shortName} in transit does not trigger local store-shelf certification. Standard transit customs manifests and carrier dangerous-goods acceptance apply.`;

      return {
        jurisdictionId: stop.id,
        name,
        role: stop.role,
        roleLabel,
        summary: transitSummary,
        coverage: "reviewed",
        rules: transitRules,
      };
    }

    // Sell here (Destination Market)
    const sellRules: VisualStopRule[] = (rep?.activeChecks ?? []).map((chk) => {
      const code = chk.requiredStandardCode ?? "LOCAL";
      const pure = chk.requiredStandardCode
        ? PURE_KNOWLEDGE_BY_CODE[chk.requiredStandardCode]
        : undefined;
      return {
        code,
        title: pure?.title ?? chk.title,
        whatItIs:
          pure?.whatItIs ??
          (chk.title.toLowerCase().includes("online")
            ? "Requires online product listings in this market to publicly display valid safety certification details."
            : `Local market regulation governing how this product may be imported or sold in ${shortName}.`),
        sourceTitle: chk.sourceTitle,
        sourceUrl: chk.sourceUrl,
      };
    });

    if (sellRules.length === 0) {
      return {
        jurisdictionId: stop.id,
        name,
        role: stop.role,
        roleLabel,
        summary: `We have not reviewed product-specific retail rules for this item in ${shortName} yet. Local import and consumer safety agencies still apply.`,
        coverage: "unreviewed",
        rules: [],
      };
    }

    const stdNames = sellRules
      .map((r) => r.code)
      .filter((c) => c !== "LOCAL")
      .join(" and ");

    return {
      jurisdictionId: stop.id,
      name,
      role: stop.role,
      roleLabel,
      summary: stdNames
        ? `Selling to buyers in ${shortName} brings local import and retail rules into play, including ${stdNames}.`
        : `Selling in ${shortName} brings local consumer and retail regulations into play.`,
      coverage: "reviewed",
      rules: sellRules,
    };
  });
}

export function buildVisualKnowledgeResponse(params: {
  question: string;
  products: ProductSpec[];
  stops: RouteStop[];
  reports: MarketAssessmentReport[];
  facts: ClarifyingFacts;
  liveSnippets?: ColdStartSnippet[];
}): {
  prose: string;
  visual: VisualBlock;
  sources: Array<{ title: string; url: string }>;
  roleStops: VisualStopSummary[];
} {
  const roleStops = buildRoleAwareStops(params);
  const q = params.question.toLowerCase();
  const productList = params.products.map((p) => p.name).join(" and ");

  const seenUrls = new Set<string>();
  const sources: Array<{ title: string; url: string }> = [];
  for (const s of roleStops) {
    for (const r of s.rules) {
      if (r.sourceUrl && !seenUrls.has(r.sourceUrl)) {
        seenUrls.add(r.sourceUrl);
        sources.push({ title: r.sourceTitle, url: r.sourceUrl });
      }
    }
  }
  for (const rep of params.reports) {
    for (const s of rep.sources.slice(0, 2)) {
      if (s.url && !seenUrls.has(s.url)) {
        seenUrls.add(s.url);
        sources.push({ title: s.title, url: s.url });
      }
    }
  }
  for (const snip of params.liveSnippets ?? []) {
    if (snip.url && !seenUrls.has(snip.url)) {
      seenUrls.add(snip.url);
      sources.push({ title: snip.title, url: snip.url });
    }
  }

  // 1. Online vs Wholesale / B2B branch
  if (
    (q.includes("wholesale") || q.includes("b2b")) &&
    (q.includes("online") || q.includes("retail") || q.includes("channel"))
  ) {
    return {
      prose: [
        `### Product safety stays the same; storefront rules change`,
        `Whether you sell **${productList}** directly online or wholesale to retail dealers, the underlying hardware safety standards in your selling markets remain the same. What shifts is how disclosures are presented and which channel-specific sales laws apply.`,
      ].join("\n\n"),
      visual: {
        type: "branch",
        title: "Online vs Wholesale",
        branch: {
          options: [
            {
              id: "online",
              label: "Online",
              explanation:
                "Direct online listings in markets like New York City must display certification details publicly on the product page, and states like New Jersey place specific statutory restrictions on online e-bike sales.",
            },
            {
              id: "wholesale",
              label: "Wholesale",
              explanation:
                "Wholesale distributors and retail store buyers review model-specific test reports and conformity declarations before accepting stock, while the retailer handles local storefront disclosures.",
            },
          ],
        },
      },
      sources,
      roleStops,
    };
  }

  // 2. UL 2849 / specific system explanation
  if (q.includes("ul 2849") || q.includes("ul2849")) {
    return {
      prose: [
        `### Testing the entire e-bike as one electrical system`,
        `Many e-bike fires happen not because a battery cell fails in isolation, but because a mismatched charger overcharges the pack or a motor controller draws unsafe current. **UL 2849** evaluates the battery, charger, and drive system working together as one paired electrical system, and New York City Local Law 39 requires complete e-bikes sold in the city to meet it.`,
      ].join("\n\n"),
      visual: {
        type: "anatomy",
        title: "UL 2849 System Scope",
        anatomy: {
          parts: [
            {
              id: "battery",
              label: "Battery",
              code: "Pack",
              explanation:
                "Checks thermal runaway protection, overcharge cutoffs, and physical enclosure durability inside the lithium-ion pack.",
            },
            {
              id: "charger",
              label: "Charger",
              code: "Input",
              explanation:
                "Verifies the external charger terminates cleanly at full charge and protects users from electrical shock.",
            },
            {
              id: "drive",
              label: "Drive",
              code: "Motor",
              explanation:
                "Tests the wiring harness, controller limits, and motor load together so the whole bike operates within safe electrical bounds.",
            },
          ],
        },
      },
      sources,
      roleStops,
    };
  }

  // 3. Side-by-side comparison
  if (q.includes("compare") || /\bvs\b/.test(q)) {
    const compareStops = roleStops.filter((s) => s.role === "sell");
    const target = compareStops.length >= 2 ? compareStops : roleStops;
    const proseParts = [
      `### Comparing your stops side by side`,
      target
        .map((s) => `**${s.name.split(",")[0]} (${s.roleLabel}):** ${s.summary}`)
        .join("\n\n"),
    ];
    return {
      prose: proseParts.join("\n\n"),
      visual: {
        type: "comparison",
        title: "Market Comparison",
        comparison: target.map((s) => ({
          name: s.name.split(",")[0],
          roleLabel: s.roleLabel,
          code:
            s.rules[0]?.code ??
            (s.coverage === "unreviewed" ? "Not reviewed" : s.roleLabel),
          explanation: s.rules[0]?.whatItIs ?? s.summary,
          coverage: s.coverage,
          sourceTitle: s.rules[0]?.sourceTitle,
          sourceUrl: s.rules[0]?.sourceUrl,
        })),
      },
      sources,
      roleStops,
    };
  }

  // 4. Default: Interactive Route Whiteboard + Calm Role-Aware Prose
  const nodes: VisualWhiteboardNode[] = [];
  const edges: VisualWhiteboardEdge[] = [];

  const origins = roleStops.filter((s) => s.role === "origin");
  const transits = roleStops.filter((s) => s.role === "transit");
  const sells = roleStops.filter((s) => s.role === "sell");

  const colOrigin = 0;
  const colTransit = origins.length > 0 ? 1 : 0;
  const colSell =
    origins.length > 0 && transits.length > 0
      ? 2
      : origins.length > 0 || transits.length > 0
      ? 1
      : 0;

  origins.forEach((s) => {
    const primaryCode = s.rules[0]?.code;
    nodes.push({
      id: `stop-${s.jurisdictionId}-origin`,
      column: colOrigin,
      title: s.name.split(",")[0],
      subtitle: primaryCode ? `Made · ${primaryCode}` : "Made here",
      tone: "origin",
      details: s.summary,
      sourceTitle: s.rules[0]?.sourceTitle,
      sourceUrl: s.rules[0]?.sourceUrl,
    });
  });

  transits.forEach((s) => {
    const primaryCode = s.rules[0]?.code;
    nodes.push({
      id: `stop-${s.jurisdictionId}-transit`,
      column: colTransit,
      title: s.name.split(",")[0],
      subtitle: primaryCode ? `Transit · ${primaryCode}` : "Transit",
      tone: "transit",
      details: s.summary,
      sourceTitle: s.rules[0]?.sourceTitle,
      sourceUrl: s.rules[0]?.sourceUrl,
    });
  });

  sells.forEach((s) => {
    const primaryCode = s.rules[0]?.code;
    nodes.push({
      id: `stop-${s.jurisdictionId}-sell`,
      column: colSell,
      title: s.name.split(",")[0],
      subtitle:
        s.coverage === "unreviewed"
          ? "Not reviewed yet"
          : primaryCode
          ? `Sell · ${primaryCode}`
          : "Sell here",
      tone: s.coverage === "unreviewed" ? "unreviewed" : "sell",
      details:
        s.rules.length > 0
          ? `${s.summary} ${s.rules.map((r) => `${r.code}: ${r.whatItIs}`).join(" ")}`
          : s.summary,
      sourceTitle: s.rules[0]?.sourceTitle,
      sourceUrl: s.rules[0]?.sourceUrl,
    });
  });

  // Connect spine or fan-out cleanly
  if (origins.length > 0 && transits.length > 0) {
    edges.push({
      from: `stop-${origins[0].jurisdictionId}-origin`,
      to: `stop-${transits[0].jurisdictionId}-transit`,
    });
    for (let i = 0; i < transits.length - 1; i++) {
      edges.push({
        from: `stop-${transits[i].jurisdictionId}-transit`,
        to: `stop-${transits[i + 1].jurisdictionId}-transit`,
      });
    }
    const lastTransitId = `stop-${transits[transits.length - 1].jurisdictionId}-transit`;
    sells.forEach((s) => {
      edges.push({ from: lastTransitId, to: `stop-${s.jurisdictionId}-sell` });
    });
  } else if (origins.length > 0 && sells.length > 0) {
    const originId = `stop-${origins[0].jurisdictionId}-origin`;
    sells.forEach((s) => {
      edges.push({ from: originId, to: `stop-${s.jurisdictionId}-sell` });
    });
  } else {
    for (let i = 0; i < nodes.length - 1; i++) {
      edges.push({ from: nodes[i].id, to: nodes[i + 1].id });
    }
  }

  const prose = [
    `### ${productList} across your stops`,
    roleStops
      .map((s) => `**${s.name.split(",")[0]} (${s.roleLabel}):** ${s.summary}`)
      .join("\n\n"),
  ].join("\n\n");

  return {
    prose,
    visual: {
      type: "whiteboard",
      title: "Route whiteboard",
      whiteboard: { nodes, edges },
    },
    sources,
    roleStops,
  };
}

const COLD_START_UA =
  "GlobalRiskClassifierBot/1.0 (Compliance Research; +https://github.com/Pukujan/global-risk-classifier)";

function clipSnippet(text: string, maxLen = 260): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, maxLen - 1).trimEnd()}…`;
}

/**
 * Fast, non-blocking live lookup on official public feeds (Federal Register, CPSC Recalls,
 * and optional TinyFish search) for custom products or unreviewed stops. Never throws.
 */
export async function runColdStartWebLookup(params: {
  products: ProductSpec[];
  roleStops: VisualStopSummary[];
  question?: string;
}): Promise<ColdStartSnippet[]> {
  const customProds = params.products.filter((p) => p.type === "custom" && p.name.trim());
  const unreviewedStops = params.roleStops.filter((s) => s.coverage === "unreviewed");
  const primaryProduct = customProds[0]?.name.trim() || params.products[0]?.name.trim() || "";
  if (!primaryProduct && unreviewedStops.length === 0) return [];

  const stopPhrase = unreviewedStops[0]?.name.split(",")[0]?.trim() ?? "";
  const searchTerm =
    customProds.length > 0
      ? primaryProduct
      : [stopPhrase, primaryProduct].filter(Boolean).join(" ");

  const US_IDS = new Set(["us", "nyc", "nys", "ca", "tx", "nj"]);
  const hasUsStop = params.roleStops.some((s) => US_IDS.has(s.jurisdictionId));

  const GENERIC_WORDS = new Set([
    "machinery",
    "machine",
    "equipment",
    "device",
    "devices",
    "system",
    "systems",
    "product",
    "products",
    "tool",
    "tools",
    "hardware",
    "smart",
    "complete",
    "custom",
    "technology",
    "industrial",
  ]);
  const distinctiveWords = (primaryProduct || "")
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !GENERIC_WORDS.has(w));
  const cpscKeyword = distinctiveWords[0] ?? "";

  const isSnippetRelevant = (title: string, snippet: string): boolean => {
    if (distinctiveWords.length === 0) return false;
    const hay = `${title} ${snippet}`.toLowerCase();
    return distinctiveWords.some((w) => hay.includes(w));
  };

  const controller = new AbortController();
  const outerAbortTimer = setTimeout(() => controller.abort(), 4700);

  const fedRegTask = async (): Promise<ColdStartSnippet[]> => {
    if (!hasUsStop || distinctiveWords.length === 0) return [];
    try {
      const url = `https://www.federalregister.gov/api/v1/documents.json?conditions%5Bterm%5D=${encodeURIComponent(
        searchTerm
      )}&per_page=3`;
      const res = await fetch(url, {
        headers: { "User-Agent": COLD_START_UA, Accept: "application/json" },
        signal: controller.signal,
      });
      if (!res.ok) return [];
      const json = (await res.json()) as {
        results?: Array<{
          title?: string;
          html_url?: string;
          abstract?: string;
          type?: string;
          publication_date?: string;
        }>;
      };
      return (json.results ?? [])
        .filter(
          (d) =>
            d.title &&
            d.html_url &&
            isSnippetRelevant(d.title, d.abstract || "")
        )
        .slice(0, 2)
        .map((d) => ({
          title: `Federal Register · ${d.title}`,
          url: String(d.html_url),
          snippet: clipSnippet(
            [d.type, d.publication_date, d.abstract || d.title].filter(Boolean).join(" — ")
          ),
          source: "U.S. Federal Register Open API",
        }));
    } catch {
      return [];
    }
  };

  const cpscTask = async (): Promise<ColdStartSnippet[]> => {
    if (!hasUsStop || !cpscKeyword) return [];
    try {
      const url = `https://www.saferproducts.gov/RestWebServices/Recall?format=json&ProductName=${encodeURIComponent(
        cpscKeyword
      )}`;
      const res = await fetch(url, {
        headers: { "User-Agent": COLD_START_UA, Accept: "application/json" },
        signal: controller.signal,
      });
      if (!res.ok) return [];
      const arr = (await res.json()) as Array<{
        Title?: string;
        URL?: string;
        Description?: string;
        RecallDate?: string;
      }>;
      if (!Array.isArray(arr)) return [];
      return arr
        .filter(
          (r) =>
            r.Title &&
            r.URL &&
            isSnippetRelevant(r.Title, r.Description || "")
        )
        .slice(0, 1)
        .map((r) => ({
          title: `CPSC Recall Notice · ${r.Title}`,
          url: String(r.URL),
          snippet: clipSnippet(
            [r.RecallDate, r.Description || r.Title].filter(Boolean).join(" — ")
          ),
          source: "U.S. CPSC Recalls Open Data",
        }));
    } catch {
      return [];
    }
  };

  const tinyFishTask = async (): Promise<ColdStartSnippet[]> => {
    const cfg = getOctoConfig();
    if (!cfg.vaultItemTinyFish || !(cfg.vaultGrant || cfg.leaseTinyFish)) return [];
    try {
      const res = await octoClient.callViaVaultProxy<{
        results?: Array<{ title?: string; url?: string; snippet?: string }>;
        data?: Array<{ title?: string; url?: string; snippet?: string }>;
      }>({
        itemId: cfg.vaultItemTinyFish,
        authScheme: "x-api-key",
        authHeader: "X-API-Key",
        targetUrl: "https://api.search.tinyfish.ai/v1/search",
        body: {
          query: `${searchTerm} product safety import compliance official`,
          limit: 2,
        },
        timeoutMs: 4200,
      });
      const hits = res.data?.results ?? res.data?.data ?? [];
      if (!res.ok || hits.length === 0) return [];
      return hits
        .filter((h) => h.title && h.url)
        .slice(0, 2)
        .map((h) => ({
          title: String(h.title),
          url: String(h.url),
          snippet: clipSnippet(h.snippet || String(h.title)),
          source: "TinyFish Live Search",
        }));
    } catch {
      return [];
    }
  };

  try {
    const lookupPromise = Promise.allSettled([
      tinyFishTask(),
      cpscTask(),
      fedRegTask(),
    ]).then((settled) => {
      const collected: ColdStartSnippet[] = [];
      const seenUrls = new Set<string>();
      for (const item of settled) {
        if (item.status !== "fulfilled") continue;
        for (const snip of item.value) {
          if (snip.url && !seenUrls.has(snip.url)) {
            seenUrls.add(snip.url);
            collected.push(snip);
          }
        }
      }
      return collected.slice(0, 2);
    });

    const timeoutPromise = new Promise<ColdStartSnippet[]>((resolve) =>
      setTimeout(() => resolve([]), 5000)
    );

    return await Promise.race([lookupPromise, timeoutPromise]);
  } catch {
    return [];
  } finally {
    clearTimeout(outerAbortTimer);
  }
}

const ROLE_ORDER: Record<RouteStopRole, number> = {
  origin: 0,
  transit: 1,
  sell: 2,
};

export function orderStopsForGraphWalk(stops: RouteStop[]): RouteStop[] {
  return [...stops].sort((a, b) => ROLE_ORDER[a.role] - ROLE_ORDER[b.role]);
}

const SPOKEN_RULE_PHRASE_BY_CODE: Record<string, string> = {
  "UL 2849": "full electrical system safety testing covering the battery, charger, and motor drive",
  "UL 2271": "independent thermal and electrical safety testing for standalone lithium-ion battery packs",
  "CE-EU-2023-1542": "European Union battery conformity, safety marking, and producer registration",
  CCC: "China's domestic store-shelf safety certification",
  "UN 38.3": "international lithium battery dangerous-goods transport testing",
  "PSE-CIRCLE": "Japan's electrical appliance safety mark and importer notification",
  PSE: "Japan's electrical appliance safety mark and importer notification",
  "KC-62133-2": "South Korea's national battery safety certification held by a local importer",
  "KC 62133-2": "South Korea's national battery safety certification held by a local importer",
  "ECAS-IEC-62133": "United Arab Emirates national product conformity certification",
  ECAS: "United Arab Emirates national product conformity certification",
  "SASO-SABER": "Saudi Arabia's product and shipment conformity registration with bilingual labels",
  "FR-TRIMAN-EPR": "France's consumer recycling label and national producer registration",
  "FR-EPR-TRIMAN": "France's consumer recycling label and national producer registration",
  "NJ-CLASS-COMPLIANT": "New Jersey's e-bike classification rules and online sales limits",
  "TW-SHTC-PERMIT": "Taiwan's strategic high-tech export licensing",
  "JP-FEFTA-PERMIT": "Japan's national security export control authorization",
  "US-BIS-EAR": "United States federal advanced computing export controls and end-user screening",
  "BIS-ECCN-LICENSE": "United States federal export classification and licensing",
  "EU-DUAL-USE-2021-821": "European Union dual-use export screening",
  "EU-DUALUSE-2021-821": "European Union dual-use export screening",
  "NL-EXPORT-SEMI": "Dutch national licensing for advanced semiconductor hardware",
  "NL-CDI-LICENSE": "Dutch national export licensing for advanced semiconductor hardware",
  "KR-MOTIE-SEMI": "South Korea's strategic semiconductor export clearance",
  "KR-STRATEGIC-CLEARANCE": "South Korea's strategic semiconductor clearance",
  "CN-MOFCOM-SEMI": "China's dual-use customs and export clearance",
  "CN-DUALUSE-CLEARANCE": "China's dual-use customs and export clearance",
  "SG-STGC-SEMI": "Singapore's strategic goods transshipment and transit screening",
  "SG-STGC-PERMIT": "Singapore's strategic goods transshipment and transit permit",
  "AE-EOCN-BIS": "dual United Arab Emirates and United States strategic computing approvals",
  "UAE-EOCN-BIS-LICENSE": "dual United Arab Emirates and United States strategic computing approvals",
  "SA-CST-BIS-LICENSE": "dual Saudi telecom and United States strategic computing authorizations",
};

function buildSpokenStopScript(params: {
  index: number;
  total: number;
  stop: VisualStopSummary;
  productList: string;
  hasBattery: boolean;
  hasSemi: boolean;
}): string {
  const shortName = params.stop.name.split(",")[0];
  const opener =
    params.index === 0
      ? "First"
      : params.index === params.total - 1
      ? "Finally"
      : "Next";

  const plainRuleDescriptions = Array.from(
    new Set(
      params.stop.rules
        .map((r) => SPOKEN_RULE_PHRASE_BY_CODE[r.code])
        .filter((x): x is string => Boolean(x))
    )
  );

  if (params.stop.role === "origin") {
    if (params.stop.jurisdictionId === "cn" && params.hasBattery) {
      return `${opener}, we start in ${shortName}, where your ${params.productList} is manufactured. Because the items are only made here for export, China's domestic store-shelf certification does not apply. International carriers simply require United Nations lithium battery transport safety testing and standard export customs paperwork.`;
    }
    if (plainRuleDescriptions.length > 0) {
      return `${opener}, we begin in ${shortName}, where your ${params.productList} is made. Leaving this origin brings ${plainRuleDescriptions.slice(0, 2).join(" and ")} into play, rather than local retail store rules.`;
    }
    return `${opener}, we begin in ${shortName}, where your ${params.productList} is produced. Exporting from here focuses on customs export declarations and safe carrier transport documentation, while domestic store rules only apply if you also sell locally.`;
  }

  if (params.stop.role === "transit") {
    if (params.hasSemi && plainRuleDescriptions.length > 0) {
      return `${opener}, your shipment passes through ${shortName} as a transit hub. Even though you are not selling to local buyers there, moving controlled electronics through this hub triggers ${plainRuleDescriptions[0]}.`;
    }
    return `${opener}, your shipment moves through ${shortName} on its way to market. Bonded cargo passing through without entering local shops does not need local retail certification and only requires standard transit manifests and carrier acceptance.`;
  }

  if (params.stop.coverage === "unreviewed") {
    return `${opener}, we reach ${shortName} as a destination market. We have not finished reviewing product-specific retail rules for ${shortName} yet, so you will want to confirm local consumer safety and import standards before shipping stock there.`;
  }

  if (plainRuleDescriptions.length > 0) {
    return `${opener}, selling to buyers in ${shortName} brings local import and retail rules into play. Before listing or shipping here, your product needs ${plainRuleDescriptions.slice(0, 2).join(" as well as ")}.`;
  }

  return `${opener}, selling in ${shortName} means meeting local consumer safety disclosures and standard customs clearance rules for ${params.productList}.`;
}

export function buildBaselineGraphWalkStops(params: {
  products: ProductSpec[];
  stops: RouteStop[];
  reports: MarketAssessmentReport[];
  roleStops: VisualStopSummary[];
}): GraphWalkStop[] {
  const productList = params.products.map((p) => p.name).join(" and ") || "your product";
  const hasBattery = isBatteryOrMobility(params.products);
  const hasSemi = isSemiconductor(params.products);
  const repById = new Map(params.reports.map((r) => [r.jurisdictionId, r]));

  return params.roleStops.map((stop, index) => {
    const atlasEntry = JURISDICTION_ATLAS.find((j) => j.id === stop.jurisdictionId);
    const shortName = stop.name.split(",")[0];

    const seenUrls = new Set<string>();
    const sources: Array<{ title: string; url: string }> = [];
    for (const r of stop.rules) {
      if (r.sourceUrl && !seenUrls.has(r.sourceUrl)) {
        seenUrls.add(r.sourceUrl);
        sources.push({ title: r.sourceTitle, url: r.sourceUrl });
      }
    }
    const rep = repById.get(stop.jurisdictionId);
    for (const s of rep?.sources ?? []) {
      if (s.url && !seenUrls.has(s.url)) {
        seenUrls.add(s.url);
        sources.push({ title: s.title, url: s.url });
      }
    }

    const headline =
      stop.role === "origin"
        ? `Made in ${shortName} · Export & shipping rules`
        : stop.role === "transit"
        ? `Transit via ${shortName} · Customs & hub screening`
        : stop.coverage === "unreviewed"
        ? `Selling in ${shortName} · Needs market review`
        : `Selling in ${shortName} · Local market rules`;

    const spokenScript = buildSpokenStopScript({
      index,
      total: params.roleStops.length,
      stop,
      productList,
      hasBattery,
      hasSemi,
    });

    const ruleBullets =
      stop.rules.length > 0
        ? stop.rules
            .map((r) => `- **${r.title}:** ${r.whatItIs}`)
            .join("\n")
        : stop.coverage === "unreviewed"
        ? `- Product-specific retail checklists have not been verified in our database for ${shortName} yet.`
        : `- No extra domestic retail rules triggered for this ${stop.roleLabel.toLowerCase()} stop.`;

    const fullMarkdown = [
      `### ${stop.name} (${stop.roleLabel})`,
      stop.summary,
      ruleBullets,
    ].join("\n\n");

    return {
      id: stop.jurisdictionId,
      name: stop.name,
      code: atlasEntry?.code ?? stop.jurisdictionId.slice(0, 3).toUpperCase(),
      role: stop.role,
      roleLabel: stop.roleLabel,
      lat: atlasEntry?.lat ?? 30,
      lon: atlasEntry?.lon ?? 10,
      headline,
      spokenScript,
      fullMarkdown,
      coverage: stop.coverage,
      sources: sources.slice(0, 4),
    };
  });
}
