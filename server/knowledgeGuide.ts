import { JURISDICTION_ATLAS } from "./catalog.js";
import type {
  ClarifyingFacts,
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

export function normalizeRouteStops(raw: unknown): RouteStop[] {
  if (!Array.isArray(raw) || raw.length === 0) {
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
  return out.length > 0 ? out : [{ id: "nyc", role: "sell" }];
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
