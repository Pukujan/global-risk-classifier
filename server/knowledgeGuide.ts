import { JURISDICTION_ATLAS, resolveJurisdictionChain } from "./catalog.js";
import { getOctoConfig, octoClient, type OctoClient } from "./octoClient.js";
import { fetchSourceDocument } from "./prefetchPipeline.js";
import {
  buildVerifiedLiveSearchQuery,
  matchVerifiedOfficialUrl,
} from "./verifiedPortals.js";
import type {
  ClarifyingFacts,
  ColdStartSnippet,
  GraphWalkStop,
  MarketAssessmentReport,
  ProductSpec,
  RagChunkSnippet,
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
  if (role === "origin") return "Source / Made here";
  if (role === "assemble") return "Assemble here";
  if (role === "transit") return "Transit";
  if (role === "use") return "Use / Operate here";
  return "Sell here";
}

const GENERIC_NON_PRODUCT_WORDS = new Set([
  "machinery", "machine", "machines", "equipment", "hardware", "device", "devices",
  "system", "systems", "product", "products", "regulations", "regulation", "rules",
  "rule", "tariffs", "tariff", "duties", "duty", "permits", "permit", "requirements",
  "requirement", "risks", "risk", "routes", "route", "options", "alternatives",
  "suppliers", "supplier", "components", "component", "parts", "part", "blueprint",
  "blueprints", "compliance", "controls", "sanctions", "standards", "certificates",
  "certifications", "reports", "plan", "plans", "strategy", "strategies", "costs",
  "cost", "prices", "price", "customs", "logistics", "shipping", "freight",
  "distributor bridge plan", "bridge plan",
]);

export function isGenericNonProductName(name: string): boolean {
  const normalized = name.trim().toLowerCase().replace(/\s+/g, " ");
  if (!normalized || normalized.length < 2) return true;
  if (GENERIC_NON_PRODUCT_WORDS.has(normalized)) return true;
  if (
    /^(?:the|my|our|this|that|best|new|these|those|import|export)\s+(?:machinery|machine|machines|equipment|hardware|regulations?|rules?|tariffs?|requirements?|risks?|routes?)$/i.test(
      normalized
    )
  ) {
    return true;
  }
  return false;
}

const PURE_NAVIGATION_COMMAND_RE =
  /^(?:show|open|go\s+to|switch\s+to|take\s+me\s+to|view|export)\s+(?:the\s+)?(?:3d\s+)?(?:blueprint|globe|map|world\s+map|route\s+map|3d\s+graph|graph|suppliers?|factories|duties|tariffs?|rulings?|customs\s+rulings?|logistics|ports?|uploads?|benchmarks?|data\s*&\s*benchmarks?|overview|analytics|hub|intelligence\s+hub|vr(?:\s+lab)?|pdf|report|briefing)(?:\s+(?:tab|view|page|screen))?$/i;

export function inferProductsFromQuestion(
  question: string,
  fallbackProducts: ProductSpec[],
  salesChannel: ClarifyingFacts["salesChannel"] = "online",
  options?: { explainOnly?: boolean }
): { products: ProductSpec[]; inferred: boolean } {
  const trimmedQ = question.trim();
  if (
    options?.explainOnly ||
    /^explain\s+["“]/i.test(trimmedQ) ||
    PURE_NAVIGATION_COMMAND_RE.test(trimmedQ)
  ) {
    return { products: fallbackProducts, inferred: false };
  }

  const rawQ = question.toLowerCase();

  // 1a. Explicit correction / switch target ("not a plastic recycler — switch my research to a commercial solar freeze dryer")
  const explicitTargetMatch = rawQ.match(
    /\b(?:switch(?:\s+(?:this|it|that|(?:my|our|the)\s+(?:research|project|guide|setup|system|focus|product)))?\s+to|change(?:\s+(?:my|our|the)\s+(?:research|project|guide|setup|system|product))?\s+to|pivot\s+to|replace\s+(?:it|this|that)\s+with|instead\s+(?:research|use|do|look\s+at|make|build|buy))\s+(?:a\s+|an\s+|the\s+|my\s+|our\s+)?([a-z0-9][a-z0-9 -]{2,64}?)(?:\s+(?:for|in|from|to|into|across|near|at|instead)\b|[.,!?;—–]|$)/i
  );
  if (explicitTargetMatch) {
    const targetRaw = explicitTargetMatch[1].trim().replace(/\s+/g, " ");
    if (
      targetRaw.length >= 3 &&
      !isGenericNonProductName(targetRaw) &&
      !/\b(e-?bike|e-?bikes|electric\s+bikes?|micromobility|scooter|battery\s+packs?|chargers?|silicon|semiconductors?|chips?|gpus?|wafers?)\b/i.test(
        targetRaw
      )
    ) {
      const label = targetRaw
        .split(/\s+/)
        .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
        .join(" ");
      return {
        products: [
          {
            id: `prod-custom-${targetRaw.replace(/[^a-z0-9]+/g, "-")}`,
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

  // 1b. Strip negated / rejected old-product clauses before keyword matching
  const q = rawQ.replace(
    /\b(?:not\s+(?:a|an|the|that)?\s+[a-z0-9][a-z0-9 -]{1,36}?|instead\s+of\s+(?:a|an|the|that)?\s+[a-z0-9][a-z0-9 -]{1,36}?)(?=\s*(?:[,;—–-]|\b(?:switch|change|pivot|use|make|build|buy|research|just|only)\b|$))/gi,
    " "
  );
  const hasNonEbikeActiveProduct =
    fallbackProducts.length > 0 &&
    fallbackProducts.every(
      (p) =>
        p.type !== "ebike" &&
        p.type !== "replacement_battery" &&
        p.type !== "charger"
    );
  const explicitMobilitySwitch =
    /\b(switch\s+to|change\s+to|research(?:ing)?|build(?:ing)?|import(?:ing)?|sell(?:ing)?|make|making|source|sourcing|evaluate|evaluating|assess(?:ing)?)\b[^.?!]{0,40}\b(e-?bike|e-?bikes|electric\s+bikes?|micromobility|scooter|battery\s+packs?|chargers?)\b/.test(
      q
    );

  const mentionsChip =
    /\b(silicon|chip|chips|semiconductor|semiconductors|gpu|gpus|processor|processors|asic|fpga|wafer|ai compute|compute chip)\b/.test(
      q
    );
  const mentionsEbike =
    /\b(e-?bike|e-?bikes|electric\s+bikes?|electric\s+bicycles?|micromobility|scooter)\b/.test(
      q
    ) && (!hasNonEbikeActiveProduct || explicitMobilitySwitch);
  const mentionsBattery =
    /\b(battery|batteries|lithium|li-ion|battery pack|cells)\b/.test(q) &&
    (!hasNonEbikeActiveProduct || explicitMobilitySwitch);
  const mentionsCharger =
    /\b(charger|chargers|charging adapter)\b/.test(q) &&
    (!hasNonEbikeActiveProduct || explicitMobilitySwitch);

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

  if (
    /\b(plastic\s+recycl\w*|recycl(?:ing|er)\s+(?:plant|line|machinery|system|facility)|solar[- ]powered\s+plastic)\b/.test(
      q
    ) ||
    (/\brecycl\w*\b/.test(q) && /\bsolar\b/.test(q))
  ) {
    const label = /\bsolar\b/.test(q)
      ? "Solar-Powered Plastic Recycling Plant"
      : "Plastic Recycling Machinery";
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
    /\b(solar\s+freeze\s+dryers?|freeze\s+dryers?|cold[- ]?storage\s+milk\s+chillers?|milk\s+chillers?|chillers?|solar\s+pv\s+micro-?inverters?|micro-?inverters?|plastic\s+shredders?(?:\s+and\s+recyclers?)?|organic\s+cotton(?:\s+apparel(?:\s+and\s+yarn)?)?|cotton\s+apparel|gene\s+sequenc\w*(?:\s+pcr)?(?:\s+workstations?|\s+instruments?)?|pcr\s+(?:workstations?|instruments?)|smart\s+health\s+wearables?|apparel|garments?|agricultural machinery|farm equipment|industrial machinery|food processing machinery|cold[- ]?chain equipment|cold[- ]?chain vaccine freezers?|vaccine freezers?|desalination units?|marine desalination|surgical robotics?|surgical robots?|coffee roasters?|thermal cyclers?|sequencing reagents?|construction equipment|tractors?|harvesters?|drones?|robotics?|robots?|solar panels?|solar inverters?|wind turbines?|heat pumps?|ev chargers?|electric vehicles?|smartwatch(?:es)?|smart glasses|wearables?|medical devices?|diagnostic equipment|ultrasound|biotech|lab equipment|espresso machines?|coffee machines?|electric skateboards?|consumer electronics|servers?|pcb|laptops?|phones?|sensors?|3d printers?|vr headsets?|smart irrigation|water purification|textiles|pharmaceuticals?)\b/
  );
  if (customMatch) {
    const label = customMatch[1]
      .split(/\s+/)
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
      .join(" ");
    if (!isGenericNonProductName(label)) {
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
  }

  // Catch phrasing like "build/make/sell/bring/export <custom product> in/to ..."
  const explicitSwitchVerb = /\b(switch\s+to|change\s+to|instead\s+(?:use|research|do)|pivot\s+to|replace\s+with)\b/.test(q);
  const verbPhrase = q.match(
    /\b(?:build|make|manufacture|assemble|sell|ship|import|export|source|bring|supply)\s+(?:a\s+|an\s+|my\s+|our\s+|advanced\s+|affordable\s+|modern\s+)?([a-z0-9][a-z0-9 -]{2,32}?)\s+(?:from|in|to|into|across|for)\b/
  );
  if (verbPhrase && (fallbackProducts.length === 0 || explicitSwitchVerb)) {
    const candidate = verbPhrase[1].trim();
    if (
      candidate.length >= 3 &&
      !isGenericNonProductName(candidate) &&
      !/\b(regulations?|rules?|tariffs?|requirements?|risks?|routes?|machinery|equipment)$/.test(candidate) &&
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

  // Catch leading-noun phrasing like "Solar freeze dryer built in Vietnam and sold in Germany"
  const leadingPhrase = trimmedQ.match(
    /^([a-z0-9][a-z0-9 &/-]{2,56}?)\s+(?:built|made|manufactured|assembled|sourced|exported|imported|shipped|moving|sold)\s+(?:in|from|to|into)\b/i
  );
  if (leadingPhrase && (fallbackProducts.length === 0 || explicitSwitchVerb)) {
    const candidate = leadingPhrase[1].trim().replace(/^(?:a|an|the|my|our)\s+/i, "");
    if (
      candidate.length >= 3 &&
      !isGenericNonProductName(candidate) &&
      !/\b(regulations?|rules?|tariffs?|requirements?|risks?|routes?|what|which|how|why|when|where|can|should|does)\b/i.test(
        candidate
      )
    ) {
      const label = candidate
        .split(/\s+/)
        .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
        .join(" ");
      return {
        products: [
          {
            id: `prod-custom-${candidate.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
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
  const trimmedQ = question.trim();
  if (PURE_NAVIGATION_COMMAND_RE.test(trimmedQ)) {
    return { stops: fallbackStops, inferred: false };
  }
  const q = trimmedQ.toLowerCase();

  // Multi-state USA pipeline (e.g. "build and sell e bikes in usa in multiple states")
  if (
    (/\b(usa|u\.s\.|us|united states)\b/.test(q) &&
      /\b(multiple states|multi[- ]?state|several states|across states|all states)\b/.test(q)) ||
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

  // Strip negated place clauses ("sell it in Germany instead of India") before place extraction
  const qPlaces = q.replace(
    /\b(?:instead\s+of|rather\s+than|not(?:\s+in|\s+from|\s+to)?)\s+(?:in\s+|from\s+|to\s+)?[a-z][a-z .]{1,24}(?=[,.;?!]|$)/gi,
    " "
  );

  const found: Array<{ id: string; pos: number }> = [];
  for (const [re, id] of placePatterns) {
    const m = re.exec(qPlaces);
    if (m && !found.some((f) => f.id === id)) {
      found.push({ id, pos: m.index });
    }
  }

  // Catch generic USA / United States mentions if no specific US state/city was already matched
  const hasUsStop = found.some((f) => ["nyc", "nj", "ca", "tx"].includes(f.id));
  if (!hasUsStop) {
    const usMatch = /\b(usa|u\.s\.a\.|u\.s\.|united states|america)\b/.exec(qPlaces);
    if (usMatch) {
      found.push({ id: "nyc", pos: usMatch.index });
    }
  }

  const selfUseIntent =
    /\b(not\s+(?:trying\s+to\s+)?sell|don'?t\s+(?:want|wanna)\s+to\s+sell|not\s+selling|for\s+my\s+own|own\s+company|self-?use|use\s+it|operate\s+it|run\s+it|internal\s+use|use\s+for\s+my)\b/.test(
      q
    );
  const assembleIntent = /\b(assemble|assembly|assembled|integrat\w*|packag\w*|final\s+test\w*)\b/.test(q);
  const destRole: RouteStopRole = selfUseIntent ? "use" : "sell";

  found.sort((a, b) => a.pos - b.pos);

  if (found.length >= 2) {
    const isCompare = /\b(compare|vs|versus)\b/.test(q);
    if (isCompare) {
      return {
        stops: found.map((f) => ({ id: f.id, role: destRole })),
        inferred: true,
      };
    }
    const hasSupplyChainWords =
      /\b(through|via|transit|combine|combines|hardware|assembl|integrat\w*|packag\w*|factory|manufactur|route|pipeline|supply chain)\b/.test(
        q
      );
    return {
      stops: found.map((f, idx) => ({
        id: f.id,
        role:
          idx === 0
            ? "origin"
            : idx === found.length - 1
            ? destRole
            : assembleIntent && !/\b(through|via|transit)\b/.test(q)
            ? "assemble"
            : hasSupplyChainWords
            ? "transit"
            : destRole,
      })),
      inferred: true,
    };
  }

  if (found.length === 1) {
    const targetId = found[0].id;
    const alreadyInFallback = fallbackStops.some((s) => s.id === targetId);
    const looksLikeNewRouteIntent =
      /\b(start|launch|import|export|ship|bring|sell|use|operate|run|assemble|buy|supply chain|business|machinery|build|manufacture|source|to|into|in|near|gaps?|boost|recommend|market|agricultur\w*|farm\w*|lab|biotech|tech\w*|product|opportunit\w*|innovat\w*|strategy)\b/.test(
        q
      );
    if (alreadyInFallback && selfUseIntent) {
      const updated = fallbackStops.map((s) =>
        s.id === targetId && s.role === "sell"
          ? { ...s, role: "use" as RouteStopRole }
          : s
      );
      const changed = updated.some((s, i) => s.role !== fallbackStops[i]?.role);
      if (changed) {
        return { stops: updated, inferred: true };
      }
    }
    if (!alreadyInFallback && looksLikeNewRouteIntent) {
      const originCue = new RegExp(
        `\\b(from|made in|manufactured in|sourced from|export(?:ing)? from|buy(?:ing)? from)\\s+[a-z\\s]{0,18}${qPlaces.slice(found[0].pos, found[0].pos + 4)}`
      ).test(qPlaces);
      if (originCue) {
        const existingDest = fallbackStops.filter(
          (s) => (s.role === "sell" || s.role === "use") && s.id !== targetId
        );
        return {
          stops: [
            { id: targetId, role: "origin" },
            ...(existingDest.length > 0
              ? existingDest.map((s) => ({
                  ...s,
                  role: selfUseIntent ? ("use" as RouteStopRole) : s.role,
                }))
              : [{ id: targetId === "nyc" ? "de" : "nyc", role: destRole }]),
          ],
          inferred: true,
        };
      }
      const existingOrigin = fallbackStops.find((s) => s.role === "origin")?.id;
      const defaultOrigin =
        existingOrigin && existingOrigin !== targetId
          ? existingOrigin
          : targetId === "cn"
          ? "jp"
          : "cn";
      return {
        stops: [
          { id: defaultOrigin, role: "origin" },
          { id: targetId, role: destRole },
        ],
        inferred: true,
      };
    }
  }

  if (found.length === 0 && selfUseIntent && fallbackStops.some((s) => s.role === "sell")) {
    return {
      stops: fallbackStops.map((s) =>
        s.role === "sell" ? { ...s, role: "use" as RouteStopRole } : s
      ),
      inferred: true,
    };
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
        rawRole === "origin" ||
        rawRole === "assemble" ||
        rawRole === "transit" ||
        rawRole === "use" ||
        rawRole === "sell"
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

    if (stop.role === "assemble") {
      return {
        jurisdictionId: stop.id,
        name,
        role: stop.role,
        roleLabel,
        summary: `Using ${shortName} as an assembly hub centers on component import duties, regional-content rules, and local workshop commissioning rather than domestic consumer retail listings.`,
        coverage: "reviewed",
        rules: [],
      };
    }

    if (stop.role === "use") {
      const isCustom = params.products.some((p) => p.type === "custom");
      return {
        jurisdictionId: stop.id,
        name,
        role: stop.role,
        roleLabel,
        summary: isCustom
          ? `Operating for internal company use in ${shortName} centers on commercial capital-equipment customs clearance, tariffs, and local industrial/environmental permits — consumer store-shelf retail rules do not apply.`
          : `Operating in ${shortName} for internal company use centers on commercial import clearance, tariffs, and local workplace safety/operating permits rather than consumer retail listings.`,
        coverage: "unreviewed",
        rules: [],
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
  ragChunks?: RagChunkSnippet[];
}): {
  prose: string;
  visual?: VisualBlock;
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
  for (const chunk of params.ragChunks ?? []) {
    if (chunk.sourceUrl && !seenUrls.has(chunk.sourceUrl)) {
      seenUrls.add(chunk.sourceUrl);
      sources.push({ title: chunk.title, url: chunk.sourceUrl });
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
    const compareStops = roleStops.filter((s) => s.role === "sell" || s.role === "use");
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

  // Route diagrams are useful for multi-stage flows or explicit visual requests.
  const nodes: VisualWhiteboardNode[] = [];
  const edges: VisualWhiteboardEdge[] = [];

  const origins = roleStops.filter((s) => s.role === "origin");
  const midStops = roleStops.filter((s) => s.role === "assemble" || s.role === "transit");
  const destinations = roleStops.filter((s) => s.role === "use" || s.role === "sell");

  const colOrigin = 0;
  const colMid = origins.length > 0 ? 1 : 0;
  const colDest =
    origins.length > 0 && midStops.length > 0
      ? 2
      : origins.length > 0 || midStops.length > 0
      ? 1
      : 0;

  origins.forEach((s) => {
    const primaryCode = s.rules[0]?.code;
    nodes.push({
      id: `stop-${s.jurisdictionId}-origin`,
      column: colOrigin,
      title: s.name.split(",")[0],
      subtitle: primaryCode ? `Made · ${primaryCode}` : "Source / Made here",
      tone: "origin",
      details: s.summary,
      sourceTitle: s.rules[0]?.sourceTitle,
      sourceUrl: s.rules[0]?.sourceUrl,
    });
  });

  midStops.forEach((s) => {
    const primaryCode = s.rules[0]?.code;
    const isAssemble = s.role === "assemble";
    nodes.push({
      id: `stop-${s.jurisdictionId}-${s.role}`,
      column: colMid,
      title: s.name.split(",")[0],
      subtitle: primaryCode
        ? `${isAssemble ? "Assemble" : "Transit"} · ${primaryCode}`
        : isAssemble
        ? "Assemble here"
        : "Transit",
      tone: s.role,
      details: s.summary,
      sourceTitle: s.rules[0]?.sourceTitle,
      sourceUrl: s.rules[0]?.sourceUrl,
    });
  });

  destinations.forEach((s) => {
    const primaryCode = s.rules[0]?.code;
    const isUse = s.role === "use";
    nodes.push({
      id: `stop-${s.jurisdictionId}-${s.role}`,
      column: colDest,
      title: s.name.split(",")[0],
      subtitle:
        isUse
          ? "Use / Operate here"
          : s.coverage === "unreviewed"
          ? "Not reviewed yet"
          : primaryCode
          ? `Sell · ${primaryCode}`
          : "Sell here",
      tone: s.coverage === "unreviewed" ? "unreviewed" : s.role,
      details:
        s.rules.length > 0
          ? `${s.summary} ${s.rules.map((r) => `${r.code}: ${r.whatItIs}`).join(" ")}`
          : s.summary,
      sourceTitle: s.rules[0]?.sourceTitle,
      sourceUrl: s.rules[0]?.sourceUrl,
    });
  });

  // Connect spine or fan-out cleanly
  if (origins.length > 0 && midStops.length > 0) {
    edges.push({
      from: `stop-${origins[0].jurisdictionId}-origin`,
      to: `stop-${midStops[0].jurisdictionId}-${midStops[0].role}`,
    });
    for (let i = 0; i < midStops.length - 1; i++) {
      edges.push({
        from: `stop-${midStops[i].jurisdictionId}-${midStops[i].role}`,
        to: `stop-${midStops[i + 1].jurisdictionId}-${midStops[i + 1].role}`,
      });
    }
    const lastMidId = `stop-${midStops[midStops.length - 1].jurisdictionId}-${midStops[midStops.length - 1].role}`;
    destinations.forEach((s) => {
      edges.push({ from: lastMidId, to: `stop-${s.jurisdictionId}-${s.role}` });
    });
  } else if (origins.length > 0 && destinations.length > 0) {
    const originId = `stop-${origins[0].jurisdictionId}-origin`;
    destinations.forEach((s) => {
      edges.push({ from: originId, to: `stop-${s.jurisdictionId}-${s.role}` });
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
    visual: nodes.length >= 3 || (nodes.length > 0 && /\b(draw|diagram|sketch|whiteboard|visuali[sz]e|flowchart)\b/i.test(q)) ? {
      type: "whiteboard",
      title: "Route diagram",
      whiteboard: { nodes, edges },
    } : undefined,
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

export interface HydratedColdStartSnippet extends ColdStartSnippet {
  fullText?: string;
  jurisdictionId?: string;
  verifiedOfficial?: boolean;
}

/**
 * Speed-2 query-aware live lookup on verified official portals (Federal Register, CPSC Recalls,
 * and TinyFish official-portal search) driven by the caller's actual `question` + product + stops.
 * Hydrates full cleaned text on verified official hits for post-response OctoDB write-back. Never throws.
 */
export async function runColdStartWebLookup(params: {
  products: ProductSpec[];
  roleStops: VisualStopSummary[];
  question?: string;
}): Promise<HydratedColdStartSnippet[]> {
  const stops: RouteStop[] = params.roleStops.map((s) => ({
    id: s.jurisdictionId,
    role: s.role,
  }));
  const primaryProduct = params.products[0]?.name.trim() || "";
  const rawQuestion = (params.question ?? "").trim();
  if (!primaryProduct && !rawQuestion && stops.length === 0) return [];

  const queryPlan = buildVerifiedLiveSearchQuery({
    question: rawQuestion,
    products: params.products,
    stops,
    includeSiteFilter: true,
  });

  const US_IDS = new Set(["us", "nyc", "nys", "ca", "tx", "nj"]);
  const hasUsStop =
    params.roleStops.some((s) => US_IDS.has(s.jurisdictionId)) ||
    /\b(us|u\.s\.|usa|section\s*(?:232|301)|cpsc|bis|ofac|cfius|coins\s+act|uflpa|fcc)\b/i.test(
      rawQuestion
    );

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
    "anything",
    "research",
    "regulation",
    "compliance",
  ]);
  const distinctiveWords = `${rawQuestion} ${primaryProduct}`
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !GENERIC_WORDS.has(w));
  const cpscKeyword = distinctiveWords[0] ?? "";

  const isSnippetRelevant = (title: string, snippet: string): boolean => {
    if (distinctiveWords.length === 0) return true;
    const hay = `${title} ${snippet}`.toLowerCase();
    return distinctiveWords.some((w) => hay.includes(w));
  };

  const controller = new AbortController();
  const outerAbortTimer = setTimeout(() => controller.abort(), 5200);

  const fedRegTask = async (): Promise<HydratedColdStartSnippet[]> => {
    if (!hasUsStop || !queryPlan.federalRegisterTerm) return [];
    try {
      const url = `https://www.federalregister.gov/api/v1/documents.json?conditions%5Bterm%5D=${encodeURIComponent(
        queryPlan.federalRegisterTerm
      )}&per_page=4`;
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
          body_html_url?: string;
          type?: string;
          publication_date?: string;
        }>;
      };
      return (json.results ?? [])
        .filter((d) => d.title && d.html_url && isSnippetRelevant(d.title, d.abstract || ""))
        .slice(0, 2)
        .map((d) => {
          const fullBody = [d.type, d.publication_date, d.title, d.abstract]
            .filter(Boolean)
            .join(" — ");
          return {
            title: `Federal Register · ${d.title}`,
            url: String(d.html_url),
            snippet: clipSnippet(fullBody, 380),
            fullText: fullBody,
            jurisdictionId: "us",
            verifiedOfficial: true,
            source: "U.S. Federal Register Open API",
          };
        });
    } catch {
      return [];
    }
  };

  const cpscTask = async (): Promise<HydratedColdStartSnippet[]> => {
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
        .filter((r) => r.Title && r.URL && isSnippetRelevant(r.Title, r.Description || ""))
        .slice(0, 1)
        .map((r) => {
          const fullBody = [r.RecallDate, r.Title, r.Description].filter(Boolean).join(" — ");
          return {
            title: `CPSC Recall Notice · ${r.Title}`,
            url: String(r.URL),
            snippet: clipSnippet(fullBody, 360),
            fullText: fullBody,
            jurisdictionId: "us",
            verifiedOfficial: true,
            source: "U.S. CPSC Recalls Open Data",
          };
        });
    } catch {
      return [];
    }
  };

  const tinyFishTask = async (): Promise<HydratedColdStartSnippet[]> => {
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
          query: queryPlan.searchQuery,
          limit: 4,
        },
        timeoutMs: 4200,
      });
      const hits = res.data?.results ?? res.data?.data ?? [];
      if (!res.ok || hits.length === 0) return [];

      const ranked = hits
        .filter((h) => h.title && h.url)
        .map((h) => {
          const urlStr = String(h.url);
          const check = matchVerifiedOfficialUrl(urlStr);
          return { hit: h, check };
        })
        .sort((a, b) => Number(b.check.verified) - Number(a.check.verified))
        .slice(0, 3);

      const hydrated: HydratedColdStartSnippet[] = [];
      for (const [idx, item] of ranked.entries()) {
        const urlStr = String(item.hit.url);
        let fullText = String(item.hit.snippet || item.hit.title || "");
        // Polite full-page fetch on the top verified official portal hit
        if (idx === 0 && item.check.verified) {
          try {
            const doc = await fetchSourceDocument(urlStr);
            if (doc.ok && doc.text.length > fullText.length) {
              fullText = doc.text.slice(0, 10_000);
            }
          } catch {
            // Keep search snippet if direct page fetch fails
          }
        }
        hydrated.push({
          title: String(item.hit.title),
          url: urlStr,
          snippet: clipSnippet(fullText || String(item.hit.title), 380),
          fullText,
          jurisdictionId: item.check.portal?.jurisdictionId ?? stops[stops.length - 1]?.id ?? "us",
          verifiedOfficial: item.check.verified,
          source: item.check.verified
            ? `Verified Official Portal (${item.check.domain ?? "gov"})`
            : "TinyFish Live Search",
        });
      }
      return hydrated;
    } catch {
      return [];
    }
  };

  try {
    const lookupPromise = Promise.allSettled([
      tinyFishTask(),
      fedRegTask(),
      cpscTask(),
    ]).then((settled) => {
      const collected: HydratedColdStartSnippet[] = [];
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
      collected.sort(
        (a, b) => Number(Boolean(b.verifiedOfficial)) - Number(Boolean(a.verifiedOfficial))
      );
      return collected.slice(0, 4);
    });

    const timeoutPromise = new Promise<HydratedColdStartSnippet[]>((resolve) =>
      setTimeout(() => resolve([]), 5500)
    );

    return await Promise.race([lookupPromise, timeoutPromise]);
  } catch {
    return [];
  } finally {
    clearTimeout(outerAbortTimer);
  }
}

function sanitizeRagSourceUrl(rawUrl: string | null): string | null {
  if (!rawUrl) return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  const lower = trimmed.toLowerCase();
  if (lower.includes("federalregister.gov/api/")) {
    return "https://www.federalregister.gov/documents/search?conditions%5Bterm%5D=lithium-ion+bicycle+battery";
  }
  if (lower.includes("saferproducts.gov/restwebservices")) {
    return "https://www.cpsc.gov/Recalls";
  }
  if (lower.includes("legistar.com") || lower.includes("legistar.council.nyc.gov")) {
    return "https://council.nyc.gov/legislation/";
  }
  return trimmed;
}

function cleanRagPassageText(rawContent: string, title: string): {
  passage: string;
  extractedUrl: string | null;
} {
  let extractedUrl: string | null = null;
  const lines = rawContent
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const kept: string[] = [];

  for (const line of lines) {
    const srcMatch = line.match(/^Source:\s*(https?:\/\/\S+)/i);
    if (srcMatch) {
      extractedUrl = sanitizeRagSourceUrl(srcMatch[1]);
      continue;
    }
    if (line.toLowerCase() === title.trim().toLowerCase()) continue;
    if (/^(Jurisdiction|Kind):\s*/i.test(line)) continue;
    kept.push(line);
  }

  return {
    passage: clipSnippet(kept.join(" "), 420),
    extractedUrl,
  };
}

export function buildRagSearchQuery(params: {
  question: string;
  products: ProductSpec[];
  stops: RouteStop[];
}): string {
  const base = params.question.trim();
  const lower = base.toLowerCase();
  const extras: string[] = [];

  for (const prod of params.products) {
    const name = prod.name.trim();
    if (name && !lower.includes(name.toLowerCase())) {
      extras.push(name);
    }
  }

  for (const stop of params.stops) {
    const loc = JURISDICTION_ATLAS.find((j) => j.id === stop.id);
    const shortName = loc?.name.split(",")[0]?.trim() ?? "";
    if (shortName && !lower.includes(shortName.toLowerCase())) {
      extras.push(shortName);
    }
  }

  return [base, ...extras].filter(Boolean).join(" ").slice(0, 320).trim();
}

export function filterAndRankRagMatches(params: {
  matches: Array<Record<string, unknown>>;
  question: string;
  products: ProductSpec[];
  stops: RouteStop[];
  maxChunks?: number;
}): RagChunkSnippet[] {
  const maxChunks = params.maxChunks ?? 4;
  const queryAndProdText = `${params.question} ${params.products
    .map((p) => p.name)
    .join(" ")}`.toLowerCase();

  const wantsBatteryOrBike =
    isBatteryOrMobility(params.products) ||
    /\b(e-?bike|bicycle|micromobility|scooter|ul\s*2849|ul\s*2271|un\s*38\.3|ccc|battery|batteries|lithium|charger)\b/.test(
      queryAndProdText
    );
  const wantsSemi =
    isSemiconductor(params.products) ||
    /\b(semiconductor|chip|chips|gpu|wafer|asic|fpga|fefta|shtc|eccn|dual-use|compute)\b/.test(
      queryAndProdText
    );

  const TOPIC_STOPWORDS = new Set([
    "about", "actually", "after", "already", "also", "alternative", "alternatives",
    "analysis", "anything", "around", "because", "between", "business", "businesses",
    "chain", "check", "compare", "compared", "compliance", "country", "countries",
    "current", "custom", "customer", "customers", "data", "details", "device", "devices",
    "difference", "earning", "earnings", "equipment", "existing", "export", "exports",
    "factory", "factories", "feature", "features", "global", "hardware", "import", "imports",
    "industry", "info", "insight", "insights", "legal", "load", "logistics", "machine",
    "machines", "machinery", "make", "makes", "manufacturing", "margin", "margins", "market",
    "markets", "model", "models", "needed", "needs", "numbers", "older", "operate", "operates",
    "overview", "partner", "partners", "parts", "price", "prices", "product", "products",
    "profit", "profitable", "question", "recent", "regulation", "regulations", "regulatory",
    "report", "reports", "research", "revenue", "right", "risk", "risks", "route", "routes",
    "rules", "scan", "sell", "selling", "sense", "ship", "shipping", "should", "show",
    "source", "sources", "state", "strategy", "supplier", "suppliers", "supply", "system",
    "systems", "tariff", "tariffs", "tech", "technology", "their", "there", "these", "thing",
    "things", "think", "tool", "tools", "trade", "using", "what", "whats", "where", "which",
    "while", "would", "your",
  ]);
  const distinctiveDomainTokens = Array.from(
    new Set(
      queryAndProdText
        .replace(/[^a-z0-9\s-]/g, " ")
        .split(/\s+/)
        .filter((w) => w.length >= 4 && !TOPIC_STOPWORDS.has(w))
    )
  );
  const hasCustomOrBlankProduct =
    params.products.length === 0 || params.products.some((p) => p.type === "custom");

  const allowedJurisdictions = new Set<string>();
  for (const stop of params.stops) {
    for (const id of resolveJurisdictionChain(stop.id)) {
      allowedJurisdictions.add(id.toLowerCase());
    }
  }
  if (allowedJurisdictions.has("eu")) {
    allowedJurisdictions.add("eu");
  }

  const candidates: Array<RagChunkSnippet & { effectiveRank: number }> = [];

  for (const raw of params.matches) {
    const rawTitle = String(raw.title ?? "").trim();
    const rawContent = String(raw.content ?? raw.text ?? "").trim();
    if (!rawTitle || rawContent.length < 25) continue;

    const lowerTitle = rawTitle.toLowerCase();
    const lowerContent = rawContent.toLowerCase();

    // Drop health-probe documents, unreviewed placeholder stubs, and bot walls
    if (
      lowerTitle === "probe doc" ||
      lowerTitle.startsWith("probe ") ||
      lowerTitle.includes("(research preview)") ||
      lowerContent.includes("unreviewed research preview") ||
      lowerContent.includes("verify that you're not a robot") ||
      lowerContent.includes("javascript is disabled")
    ) {
      continue;
    }

    const meta =
      raw.metadata && typeof raw.metadata === "object"
        ? (raw.metadata as Record<string, unknown>)
        : {};
    const jurisdictionId =
      typeof meta.jurisdictionId === "string" && meta.jurisdictionId.trim()
        ? meta.jurisdictionId.trim().toLowerCase()
        : null;
    const kind =
      typeof meta.kind === "string" && meta.kind.trim()
        ? meta.kind.trim()
        : null;
    const perspective =
      typeof meta.perspective === "string" && meta.perspective.trim()
        ? meta.perspective.trim()
        : "policy_owner";

    // Enforce route-jurisdiction hierarchy isolation when active stops exist
    const inAllowedJurisdiction =
      !jurisdictionId ||
      allowedJurisdictions.size === 0 ||
      allowedJurisdictions.has(jurisdictionId);
    if (!inAllowedJurisdiction) continue;

    // Enforce zero cross-domain contamination (M9 / M11)
    const combinedHay = `${lowerTitle} ${lowerContent}`;
    if (
      !wantsBatteryOrBike &&
      /\b(e-?bike|powered bicycle|electric bicycle|micromobility|ul\s*2849|ul\s*2271|power\s*bank|lithium[-\s]?ion\s+battery|battery\s+pack|portable\s+charger|hoverboard|scooter|battery\s+fire|thermal\s+runaway)\b/.test(
        combinedHay
      )
    ) {
      continue;
    }
    if (
      !wantsSemi &&
      /\b(semiconductor|foundry wafer|3a090|4a090|shtc|cowos)\b/.test(combinedHay)
    ) {
      continue;
    }
    const isCrossSectorRule =
      inAllowedJurisdiction &&
      /\b(customs|tariff|duties|duty|hs\s*code|hts|section\s*301|usmca|evfta|rcep|cepa|forced\s+labor|uflpa|sanctions|ofac|bis\s+ear|export\s+control|dual-?use|ce\s+mark|ukca|machinery\s+directive|2023\/1230|qcvn|bis-?crs|import(?:er)?\s+code|iec|environmental|air\s+quality|aqmd|wastewater|discharge|epr|conformity)\b/.test(
        combinedHay
      );
    if (
      hasCustomOrBlankProduct &&
      !wantsBatteryOrBike &&
      !wantsSemi &&
      !isCrossSectorRule &&
      distinctiveDomainTokens.length > 0 &&
      !distinctiveDomainTokens.some((tok) => combinedHay.includes(tok))
    ) {
      continue;
    }

    const rerankScore =
      typeof raw.rerankScore === "number" && Number.isFinite(raw.rerankScore)
        ? raw.rerankScore
        : null;
    const similarity =
      typeof raw.similarity === "number" && Number.isFinite(raw.similarity)
        ? raw.similarity
        : null;
    const lexicalScore =
      typeof raw.lexicalScore === "number" && Number.isFinite(raw.lexicalScore)
        ? raw.lexicalScore
        : null;

    // Cross-encoder rerank & hybrid similarity threshold
    if (rerankScore !== null) {
      const strongHybridMatch =
        (lexicalScore !== null && lexicalScore >= 24) ||
        (similarity !== null && similarity >= 0.45);
      if (rerankScore < -2.5 && !(inAllowedJurisdiction && strongHybridMatch && rerankScore > -4.2)) {
        continue;
      }
    } else if ((similarity ?? 0) < 0.34 && (lexicalScore ?? 0) < 18) {
      continue;
    }

    const { passage, extractedUrl } = cleanRagPassageText(rawContent, rawTitle);
    if (!passage) continue;

    const metaUrl =
      typeof meta.sourceUrl === "string" ? sanitizeRagSourceUrl(meta.sourceUrl) : null;
    const cleanTitle = rawTitle
      .replace(/\s*\(Live Snapshot\)/gi, "")
      .replace(/\s*Open (Data Feed|API)/gi, "")
      .trim();

    const authorityBonus =
      perspective === "policy_owner" || perspective === "legal_counsel" ? 0.15 : 0;
    const baseRank =
      rerankScore !== null
        ? rerankScore
        : (similarity ?? 0) * 4 + ((lexicalScore ?? 0) > 0 ? 0.5 : 0);

    candidates.push({
      chunkId: String(raw.chunkId ?? raw.id ?? `rag_${candidates.length}`),
      documentId: String(raw.documentId ?? cleanTitle.toLowerCase()),
      title: cleanTitle,
      content: passage,
      jurisdictionId,
      kind,
      perspective,
      sourceUrl: extractedUrl ?? metaUrl,
      rerankScore,
      similarity,
      lexicalScore,
      effectiveRank: baseRank + authorityBonus,
    });
  }

  candidates.sort((a, b) => b.effectiveRank - a.effectiveRank);

  const deduped: RagChunkSnippet[] = [];
  const seenDocs = new Set<string>();
  const seenTitles = new Set<string>();

  for (const item of candidates) {
    const titleKey = item.title.toLowerCase();
    if (seenDocs.has(item.documentId) || seenTitles.has(titleKey)) continue;
    seenDocs.add(item.documentId);
    seenTitles.add(titleKey);
    const { effectiveRank: _rank, ...cleanChunk } = item;
    deduped.push(cleanChunk);
    if (deduped.length >= maxChunks) break;
  }

  return deduped;
}

export function formatRagContextBlock(chunks: RagChunkSnippet[]): string {
  if (chunks.length === 0) return "";
  return [
    "",
    "[OctoDB Hybrid RAG — Reranked Regulatory Passages]",
    "Ground statutory specifics in these retrieved OctoDB passages while respecting stop roles ('Made here' vs 'Transit' vs 'Sell here') and treating unreviewed snapshots as advisory context only:",
    ...chunks.map((c, idx) => {
      const authorityTag =
        c.perspective === "policy_owner" || c.perspective === "legal_counsel"
          ? "Authoritative Policy Rule"
          : "Live Feed Snapshot — advisory, unreviewed";
      const scoreTag =
        c.rerankScore !== null ? `, rerank=${c.rerankScore.toFixed(2)}` : "";
      const srcTag = c.sourceUrl ? ` (${c.sourceUrl})` : "";
      return `${idx + 1}. [${authorityTag}${scoreTag}] ${c.title}${srcTag} — ${c.content}`;
    }),
  ].join("\n");
}

export async function retrieveRerankedRagChunks(params: {
  question: string;
  products: ProductSpec[];
  stops: RouteStop[];
  topK?: number;
  maxChunks?: number;
  timeoutMs?: number;
  client?: Pick<OctoClient, "queryRag" | "hasApiKey">;
}): Promise<{
  ragUsed: boolean;
  reranked: boolean;
  query: string;
  chunks: RagChunkSnippet[];
}> {
  const client = params.client ?? octoClient;
  const query = buildRagSearchQuery({
    question: params.question,
    products: params.products,
    stops: params.stops,
  });
  if (!query || !client.hasApiKey) {
    return { ragUsed: false, reranked: false, query, chunks: [] };
  }

  const timeoutMs = params.timeoutMs ?? 4200;
  let timeoutHandle: ReturnType<typeof setTimeout> | undefined;
  try {
    const ragPromise = client.queryRag(query, {
      topK: params.topK ?? 8,
      graph: true,
      timeoutMs,
    });
    const timeoutPromise = new Promise<{
      ok: false;
      reranked: false;
      matches: never[];
    }>((resolve) => {
      timeoutHandle = setTimeout(
        () => resolve({ ok: false, reranked: false, matches: [] }),
        timeoutMs + 250
      );
    });

    const res = await Promise.race([ragPromise, timeoutPromise]);
    if (!res.ok || !Array.isArray(res.matches) || res.matches.length === 0) {
      return { ragUsed: false, reranked: Boolean(res.reranked), query, chunks: [] };
    }

    const chunks = filterAndRankRagMatches({
      matches: res.matches,
      question: params.question,
      products: params.products,
      stops: params.stops,
      maxChunks: params.maxChunks ?? 4,
    });

    return {
      ragUsed: chunks.length > 0,
      reranked: Boolean(res.reranked),
      query,
      chunks,
    };
  } catch {
    return { ragUsed: false, reranked: false, query, chunks: [] };
  } finally {
    if (timeoutHandle) clearTimeout(timeoutHandle);
  }
}

const ROLE_ORDER: Record<RouteStopRole, number> = {
  origin: 0,
  assemble: 1,
  transit: 2,
  use: 3,
  sell: 4,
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

  if (params.stop.role === "assemble") {
    return `${opener}, ${shortName} handles component assembly for your ${params.productList}. Focus on sub-assembly import tariffs, country-of-origin content rules, and local workshop safety rather than consumer store-shelf rules.`;
  }

  if (params.stop.role === "use") {
    return `${opener}, you bring ${params.productList} to ${shortName} for your company's own operational use — not consumer retail sale. Expect commercial capital-equipment customs clearance, tariffs, and local facility or environmental permits rather than retail certification.`;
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
        ? `Source from ${shortName} · Export & shipping`
        : stop.role === "assemble"
        ? `Assemble in ${shortName} · Parts & commissioning`
        : stop.role === "transit"
        ? `Transit via ${shortName} · Customs screening`
        : stop.role === "use"
        ? `Operate in ${shortName} · Capital import & permits`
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
        : stop.role === "use"
        ? `- Commercial machinery / capital-equipment import clearance and local operating permits for ${shortName} (not consumer store-shelf rules).`
        : stop.role === "assemble"
        ? `- Component import classification and regional-content rules for assembly in ${shortName}.`
        : stop.coverage === "unreviewed"
        ? `- Product-specific retail checklists have not been verified in our database for ${shortName} yet.`
        : `- No extra domestic retail rules triggered for this ${stop.roleLabel.toLowerCase()} stop.`;

    const highlights =
      stop.rules.length > 0
        ? stop.rules.slice(0, 3).map((r) => `${r.code}: ${r.title}`)
        : stop.role === "origin"
        ? [
            `${shortName} export customs paperwork & commercial invoice`,
            "Carrier safety classification & HS tariff check",
          ]
        : stop.role === "assemble"
        ? [
            `Import sub-assemblies into ${shortName} under parts HTS schedule`,
            "Check local assembly & commissioning permit needs",
          ]
        : stop.role === "use"
        ? [
            `Capital-equipment customs clearance into ${shortName} (non-retail)`,
            "Check local facility, electrical & environmental operating permits",
          ]
        : stop.role === "transit"
        ? [
            `Bonded transit manifest through ${shortName}`,
            "No local consumer store-shelf rules required",
          ]
        : [
            `Verify ${shortName} import conformity before retail listing`,
            sources.length === 0 ? "No verified local database rules matched yet" : `${sources.length} tracked reference source(s)`,
          ];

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
      highlights,
      coverage: stop.coverage,
      sources: sources.slice(0, 4),
    };
  });
}
