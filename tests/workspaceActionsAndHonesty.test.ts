import { existsSync, readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { createActor } from "xstate";
import { BriefingMarkdown } from "../src/components/spatial/BriefingReportModal.js";
import {
  buildBaselineGraphWalkStops,
  buildRoleAwareStops,
  filterAndRankRagMatches,
  inferProductsFromQuestion,
  inferStopsFromQuestion,
  isGenericNonProductName,
  normalizeRouteStops,
  roleLabelFor,
} from "../server/knowledgeGuide.js";
import { spatialInstructions } from "../server/spatialPrompt.js";
import { buildSupplyChainPromptContext } from "../server/supplyChainEngine.js";
import {
  detectNavigationIntent,
  extractDirectivesAndChoices,
} from "../server/tanstackAiStream.js";
import {
  filterAnalyticsForResearch,
  filterLocationMetricsForResearch,
} from "../src/lib/analyticsPivot.js";
import { appMachine } from "../src/state/appMachine.js";
import { buildBlueprintModel } from "../src/components/spatial/machinery.js";
import type { ComplianceAnalyticsData } from "../src/components/AnalyticsDropdown.js";
import type { ProductSpec, RouteStop } from "../server/types.js";

describe("Structured AI actions, 5-role stops, anti-hijack & location drawer filtering", () => {
  it("routes natural map navigation including 'show in map' and retry phrasing", () => {
    expect(detectNavigationIntent("show in map")).toEqual({ switchWorkspace: "globe" });
    expect(detectNavigationIntent("open map please")).toEqual({ switchWorkspace: "globe" });
    expect(detectNavigationIntent("put it on the map")).toEqual({ switchWorkspace: "globe" });
    expect(
      detectNavigationIntent("it did not open", [
        { role: "user", content: "show in map" },
        { role: "assistant", content: "Opening globe" },
      ])
    ).toEqual({ switchWorkspace: "globe" });
    expect(
      detectNavigationIntent("it didn't open", [
        { role: "user", content: "show blueprint" },
        { role: "assistant", content: "Opening blueprint" },
      ])
    ).toEqual({ switchWorkspace: "blueprint" });
    expect(detectNavigationIntent("start guided walk")).toEqual({
      switchWorkspace: "globe",
      startWalk: true,
    });
  });

  it("parses structured [[WORKSPACE_ACTION:...]] with 5 stop roles and strips raw tags", () => {
    const valid = new Set(["cn", "tw", "nj", "mx", "de"]);
    const parsed = extractDirectivesAndChoices(
      [
        "### Self-Operated Plan",
        "Buying equipment from China and operating in New Jersey.",
        '[[WORKSPACE_ACTION: {"product":"Solar-Powered Plastic Recycling Plant","stops":[{"id":"cn","role":"origin"},{"id":"tw","role":"assemble"},{"id":"nj","role":"use"}],"switchWorkspace":"globe","startWalk":true}]]',
      ].join("\n\n"),
      valid
    );

    expect(parsed.cleanText).not.toContain("WORKSPACE_ACTION");
    expect(parsed.directive.product).toBe("Solar-Powered Plastic Recycling Plant");
    expect(parsed.directive.stops).toEqual([
      { id: "cn", role: "origin" },
      { id: "tw", role: "assemble" },
      { id: "nj", role: "use" },
    ]);
    expect(parsed.directive.switchWorkspace).toBe("globe");
    expect(parsed.directive.startWalk).toBe(true);
  });

  it("never lets explain-only rule clicks hijack an active custom product to Complete E-bike", () => {
    const recycling: ProductSpec[] = [
      {
        id: "prod-custom-solar-recycling",
        name: "Solar-Powered Plastic Recycling Plant",
        type: "custom",
        isStandalone: true,
        salesChannel: "b2b",
      },
    ];

    const explained = inferProductsFromQuestion(
      'Explain "Safety Standard for Lithium-Ion Batteries Used in Micromobility Products and Electrical Systems" in New Jersey (Published 2026-06-24) in plain English',
      recycling,
      "b2b",
      { explainOnly: true }
    );
    expect(explained.inferred).toBe(false);
    expect(explained.products).toEqual(recycling);

    const noExplicitFlag = inferProductsFromQuestion(
      'Explain "Safety Standard for Lithium-Ion Batteries Used in Micromobility Products" in New Jersey in plain English',
      recycling,
      "b2b"
    );
    expect(noExplicitFlag.inferred).toBe(false);
    expect(noExplicitFlag.products[0].name).toBe("Solar-Powered Plastic Recycling Plant");

    const fromScratch = inferProductsFromQuestion(
      "im thinking of a green technology for plastic recycling but also utilizing a solar farm to power it",
      [],
      "b2b"
    );
    expect(fromScratch.inferred).toBe(true);
    expect(fromScratch.products[0].name).toBe("Solar-Powered Plastic Recycling Plant");
  });

  it("assigns 'use' instead of 'sell' when buying and assembling equipment for own company near New Jersey", () => {
    const base: RouteStop[] = [
      { id: "cn", role: "origin" },
      { id: "nj", role: "sell" },
    ];
    const clarifyOnly = inferStopsFromQuestion(
      "im not trying to sell it, i just need somewhere to buy, assemble and then use it for my own company",
      base
    );
    expect(clarifyOnly.inferred).toBe(true);
    expect(clarifyOnly.stops.find((s) => s.id === "nj")?.role).toBe("use");

    const njLocation = inferStopsFromQuestion(
      "i only wanna use it where i need it aka near new jersey, i just need a place to buy and assemble",
      [{ id: "cn", role: "origin" }]
    );
    expect(njLocation.inferred).toBe(true);
    expect(njLocation.stops).toEqual([
      { id: "cn", role: "origin" },
      { id: "nj", role: "use" },
    ]);

    expect(roleLabelFor("use")).toBe("Use / Operate here");
    expect(roleLabelFor("assemble")).toBe("Assemble here");
    expect(
      normalizeRouteStops([
        { id: "cn", role: "origin" },
        { id: "tw", role: "assemble" },
        { id: "nj", role: "use" },
      ])
    ).toEqual([
      { id: "cn", role: "origin" },
      { id: "tw", role: "assemble" },
      { id: "nj", role: "use" },
    ]);
  });

  it("filters New Jersey e-bike micromobility notices out for non-mobility research while keeping them for e-bikes", () => {
    const sampleMetrics = {
      totalRules: 2,
      incidentsCount: 1,
      upcomingCount: 1,
      rules: [
        {
          id: "r-nj-ebike",
          code: "NJ-CLASS-COMPLIANT",
          title: "New Jersey E-bike Sales Standard",
          summary: "E-bike and micromobility retail limits in New Jersey",
          effectiveDate: "2025-01-01",
          productTypes: ["ebike"],
          sourceTitle: "NJ",
          sourceUrl: "https://example.com/1",
        },
        {
          id: "r-nj-customs",
          code: "HTS-GENERAL",
          title: "Commercial Industrial Equipment Customs Entry",
          summary: "Commercial customs broker entry rules for machinery",
          effectiveDate: "2025-01-01",
          productTypes: ["custom"],
          sourceTitle: "CBP",
          sourceUrl: "https://example.com/2",
        },
      ],
      incidents: [
        {
          title: "Lithium-Ion Battery Pack Fire Recall in E-bike Fleet",
          date: "2026-03-01",
          summary: "Micromobility battery pack recall",
          sourceUrl: "https://example.com/3",
        },
      ],
      upcoming: [
        {
          title: "Safety Standard for Lithium-Ion Batteries Used in Micromobility Products",
          timeline: "Published 2026-06-24",
          summary: "CPSC proposed rule for e-bike and scooter batteries",
          sourceUrl: "https://example.com/4",
        },
      ],
    };

    const recycling: ProductSpec[] = [
      {
        id: "prod-custom-recycling",
        name: "Solar-Powered Plastic Recycling Plant",
        type: "custom",
      },
    ];
    const filtered = filterLocationMetricsForResearch(sampleMetrics, recycling);
    expect(filtered.isFiltered).toBe(true);
    expect(filtered.rules.map((r) => r.id)).toEqual(["r-nj-customs"]);
    expect(filtered.incidents).toHaveLength(0);
    expect(filtered.upcoming).toHaveLength(0);
    expect(filtered.rawTotals).toEqual({ rules: 2, incidents: 1, upcoming: 1 });

    const ebike: ProductSpec[] = [{ id: "prod-ebike", name: "Complete E-bike", type: "ebike" }];
    const unfilteredForEbike = filterLocationMetricsForResearch(sampleMetrics, ebike);
    expect(unfilteredForEbike.isFiltered).toBe(false);
    expect(unfilteredForEbike.upcoming).toHaveLength(1);
  });

  it("builds concrete non-boilerplate Guided Walk fallback stops for Assemble and Use roles", () => {
    const products: ProductSpec[] = [
      {
        id: "prod-custom-solar-recycling",
        name: "Solar-Powered Plastic Recycling Plant",
        type: "custom",
        salesChannel: "b2b",
      },
    ];
    const stops: RouteStop[] = [
      { id: "cn", role: "origin" },
      { id: "nj", role: "use" },
    ];
    const facts = {
      salesChannel: "b2b" as const,
      asOfDate: "2026-12-17",
      knownDestination: true,
    };
    const roleStops = buildRoleAwareStops({ products, stops, reports: [], facts });
    const walk = buildBaselineGraphWalkStops({
      products,
      stops,
      reports: [],
      roleStops,
    });

    expect(walk).toHaveLength(2);
    expect(walk[1].role).toBe("use");
    expect(walk[1].headline).toContain("Operate in New Jersey");
    expect(walk[1].spokenScript).not.toMatch(/selling to buyers/i);
    expect(walk[1].highlights && walk[1].highlights.length).toBeGreaterThanOrEqual(2);
  });

  it("excludes Ororo heated apparel and CPSC micromobility proposals from Intelligence Hub alerts on industrial machinery", () => {
    const raw: ComplianceAnalyticsData = {
      totals: { activeRules: 1, incidents: 1, upcoming: 2, reviewedMarkets: 1 },
      byRegion: [],
      byCategory: [],
      activeRulesList: [
        {
          id: "r1",
          code: "CPSC-EBIKE",
          title: "CPSC E-bike Micromobility Rule",
          jurisdictionId: "us",
          jurisdictionName: "United States",
          region: "Americas",
          effectiveDate: "2026-01-01",
          productTypes: ["ebike"],
          sourceTitle: "CPSC",
          sourceUrl: "https://example.com/r1",
        },
      ],
      incidents: [
        {
          id: "i1",
          title: "Ororo Heated Apparel Lithium Battery Recall",
          jurisdictionName: "United States",
          date: "2026-02-01",
          summary: "Consumer heated vest battery pack recall",
          sourceTitle: "CPSC",
          sourceUrl: "https://example.com/i1",
        },
      ],
      futureOutlook: [
        {
          id: "u1",
          title: "Safety Standard for Lithium-Ion Batteries Used in Micromobility Products",
          jurisdictionName: "United States",
          timeline: "2026-06-24",
          impact: "CPSC proposed micromobility battery rule",
          sourceTitle: "Federal Register",
          sourceUrl: "https://example.com/u1",
        },
        {
          id: "u2",
          title: "NJDEP Industrial Plastics Extrusion Air Permit Update",
          jurisdictionName: "New Jersey",
          timeline: "2026-09-01",
          impact: "Industrial recycling machinery air permitting guidance",
          sourceTitle: "NJDEP",
          sourceUrl: "https://example.com/u2",
        },
      ],
    };

    const recycling: ProductSpec[] = [
      { id: "prod-shredder", name: "Plastic Shredder Unit", type: "custom" },
    ];
    const filtered = filterAnalyticsForResearch(raw, {
      products: recycling,
      routeStops: [
        { id: "cn", role: "origin" },
        { id: "nj", role: "use" },
      ],
      scope: "active",
    });

    expect(filtered?.activeRulesList).toHaveLength(0);
    expect(filtered?.incidents).toHaveLength(0);
    expect(filtered?.futureOutlook.map((f) => f.title)).toEqual([
      "NJDEP Industrial Plastics Extrusion Air Permit Update",
    ]);
  });

  it("compares alternative routes temporarily on Globe without overwriting active stops until adopted", () => {
    const actor = createActor(appMachine).start();
    const initialStops: RouteStop[] = [
      { id: "cn", role: "origin" },
      { id: "nj", role: "use" },
    ];
    actor.send({
      type: "SET_PRODUCTS",
      products: [{ id: "prod-shredder", name: "Solar Plastic Recycler", type: "custom" }],
    });
    actor.send({ type: "ADOPT_ROUTE", stops: initialStops });
    actor.send({ type: "SWITCH_WORKSPACE", workspace: "blueprint" });

    const candidateStops: RouteStop[] = [
      { id: "vn", role: "origin" },
      { id: "sg", role: "sell" },
    ];

    actor.send({ type: "SET_PREVIEW_ROUTE", stops: candidateStops });
    let ctx = actor.getSnapshot().context;
    expect(ctx.routeStops).toEqual(initialStops);
    expect(ctx.previewStops).toEqual(candidateStops);
    expect(ctx.workspace).toBe("globe");

    actor.send({ type: "SET_PREVIEW_ROUTE", stops: null });
    ctx = actor.getSnapshot().context;
    expect(ctx.routeStops).toEqual(initialStops);
    expect(ctx.previewStops).toBeNull();

    actor.send({ type: "SET_PREVIEW_ROUTE", stops: candidateStops });
    actor.send({ type: "ADOPT_ROUTE", stops: candidateStops });
    ctx = actor.getSnapshot().context;
    expect(ctx.routeStops).toEqual(candidateStops);
    expect(ctx.previewStops).toBeNull();
    actor.stop();
  });

  it("parses and strips nested AGENT_UI cards alongside A2UI choices and WORKSPACE_ACTION", () => {
    const raw = [
      "Here is the clean takeaway on assembling in Vietnam vs Mexico.",
      "",
      '[[AGENT_UI: {"takeaway":{"title":"Vietnam wins on electronics ecosystem","body":"Component supply chain is mature, though US duty vetting is needed.","tone":"info"},"metrics":[{"label":"Est. Duty","value":"~7.5%","tone":"warn","source":"estimate"},{"label":"Transit","value":"~24d","tone":"good","source":"estimate"}],"comparison":[{"name":"Vietnam","badge":"Balanced","verdict":"Strong electrical cluster","pros":["Mature PCB cluster","Port capacity"],"tradeoff":"Rule-of-origin audits","riskScore":42}],"checklist":[{"title":"Confirm HTS classification","detail":"Check rotor & controller subheadings","priority":"must","action":"blueprint"}]}]]',
      '[[A2UI_CHOICES: [{"title":"Autonomous Sprayer","tag":"Drone","summary":"High-payload agricultural sprayer.","keyAngle":"Export dual-use checks","productName":"Agricultural Drone Sprayer"}]]]',
      '[[WORKSPACE_ACTION: {"product":"Agricultural Drone Sprayer","switchWorkspace":"blueprint"}]]',
    ].join("\n");

    const parsed = extractDirectivesAndChoices(raw, new Set(["vn", "mx", "nl", "cn"]));
    expect(parsed.cleanText).toBe(
      "Here is the clean takeaway on assembling in Vietnam vs Mexico."
    );
    expect(parsed.agentUi?.takeaway?.title).toBe("Vietnam wins on electronics ecosystem");
    expect(parsed.agentUi?.metrics).toHaveLength(2);
    expect(parsed.agentUi?.comparison?.[0]?.riskScore).toBe(42);
    expect(parsed.agentUi?.checklist?.[0]?.action).toBe("blueprint");
    expect(parsed.choices).toHaveLength(1);
    expect(parsed.directive.switchWorkspace).toBe("blueprint");
  });

  it("builds a 4-layer sculpted Agricultural Drone Sprayer blueprint without errors in both palettes", () => {
    const droneParts = [
      {
        id: "comp-rotors",
        component: "Brushless Propulsion Motor & Propellers",
        shape: "rotors",
        family: "propulsion",
        solids: [],
        primaryOriginId: "cn",
        primaryOriginName: "China",
        primaryTariffPct: 25,
        primaryTariffSource: "estimate",
        primaryTransitDays: 22,
        alternateHubs: [],
        rawMaterials: [],
      },
      {
        id: "comp-airframe",
        component: "Carbon X-Frame Airframe",
        shape: "chassis",
        family: "airframe",
        solids: [],
        primaryOriginId: "cn",
        primaryOriginName: "China",
        primaryTariffPct: 25,
        primaryTariffSource: "estimate",
        primaryTransitDays: 22,
        alternateHubs: [],
        rawMaterials: [],
      },
      {
        id: "comp-fc",
        component: "Flight Controller PCB",
        shape: "pcb",
        family: "avionics",
        solids: [],
        primaryOriginId: "tw",
        primaryOriginName: "Taiwan",
        primaryTariffPct: 5,
        primaryTariffSource: "estimate",
        primaryTransitDays: 18,
        alternateHubs: [],
        rawMaterials: [],
      },
      {
        id: "comp-spray",
        component: "Liquid Spray Tank & Brass Boom",
        shape: "tank",
        family: "sprayer",
        solids: [],
        primaryOriginId: "cn",
        primaryOriginName: "China",
        primaryTariffPct: 25,
        primaryTariffSource: "estimate",
        primaryTransitDays: 22,
        alternateHubs: [],
        rawMaterials: [],
      },
    ];

    for (const clarityPalette of [true, false]) {
      const model = buildBlueprintModel("procedural", droneParts as never, {
        clarityPalette,
      });
      expect(model.parts).toHaveLength(4);
      expect(model.hitObjects.length).toBeGreaterThan(0);
      model.dispose();
    }
  });

  it("never lets generic words like 'machinery' or 'regulations' hijack an active researched product", () => {
    const recycler = inferProductsFromQuestion("economical plastic recycler", [], "b2b");
    expect(recycler.inferred).toBe(true);
    expect(recycler.products[0].name).toBe("Plastic Recycling Machinery");

    const followup = inferProductsFromQuestion(
      "best machinery for this and best routes, and wht are the risk and requirements , can u generate me blueprint",
      recycler.products,
      "b2b"
    );
    expect(followup.inferred).toBe(false);
    expect(followup.products[0].name).toBe("Plastic Recycling Machinery");

    const regQuery = inferProductsFromQuestion(
      "Break down the component sourcing hubs, tariffs, and import/export regulations for Distributor Bridge Plan across my route",
      [{ id: "prod-pcb", name: "PCB Assembly", type: "custom", isStandalone: true, salesChannel: "b2b" }],
      "b2b"
    );
    expect(regQuery.inferred).toBe(false);
    expect(regQuery.products[0].name).toBe("PCB Assembly");

    expect(isGenericNonProductName("Machinery")).toBe(true);
    expect(isGenericNonProductName("Regulations")).toBe(true);
    expect(isGenericNonProductName("Plastic Recycling Machinery")).toBe(false);
    expect(isGenericNonProductName("Extruder Pelletizer")).toBe(false);
  });

  it("parses multi-machine authoritative products[] arrays and supports full correction overrides", () => {
    const valid = new Set(["cn", "ca"]);
    const leanTwo = extractDirectivesAndChoices(
      '### Lean 2-Machine Line\n\nUse shredder + pelletizer.\n\n[[WORKSPACE_ACTION: {"products":["Plastic Shredder","Extruder Pelletizer"],"stops":[{"id":"cn","role":"origin"},{"id":"ca","role":"use"}]}]]',
      valid
    );
    expect(leanTwo.directive.products).toEqual(["Plastic Shredder", "Extruder Pelletizer"]);
    expect(leanTwo.directive.product).toBe("Plastic Shredder");
    expect(leanTwo.directive.stops).toEqual([
      { id: "cn", role: "origin" },
      { id: "ca", role: "use" },
    ]);

    const corrected = extractDirectivesAndChoices(
      '### Switched to Freeze Dryer\n\nUpdated.\n\n[[WORKSPACE_ACTION: {"products":["Commercial Solar Freeze Dryer"],"stops":[{"id":"cn","role":"origin"},{"id":"ca","role":"use"}]}]]',
      valid
    );
    expect(corrected.directive.products).toEqual(["Commercial Solar Freeze Dryer"]);
  });

  it("strips dangling 'three concepts:' lead-ins when no valid choice cards were parsed", () => {
    const parsed = extractDirectivesAndChoices(
      "Here is how recycling works.\n\nHere are three functionally different machine concepts across the workflow:",
      new Set(["cn", "ca"])
    );
    expect(parsed.choices).toHaveLength(0);
    expect(parsed.cleanText).toBe("Here is how recycling works.");
  });

  it("uses direct Trans-Pacific lanes (never Panama Canal) for China -> California and removes hardcoded NJ prompt examples", () => {
    const ctx = buildSupplyChainPromptContext({
      primaryName: "Plastic Recycling Machinery",
      stops: [
        { id: "cn", role: "origin" },
        { id: "ca", role: "use" },
      ],
    });
    expect(ctx.corridorRiskSummary.toLowerCase()).toContain("trans-pacific");
    expect(ctx.corridorRiskSummary.toLowerCase()).toContain("never via panama canal");

    const promptText = spatialInstructions.join("\n");
    expect(promptText).not.toContain('"id":"nj"');
    expect(promptText).toContain('"products":');
    expect(promptText.toLowerCase()).toContain("never invent or assume a destination");
  });

  it("keeps cross-sector jurisdiction rules for custom products while still blocking e-bike/battery contamination", () => {
    const matches = [
      {
        title: "California AQMD Extrusion Air Quality Permit",
        content: "Industrial plastics facilities operating extrusion lines in California require local air quality discharge permits.",
        metadata: { jurisdictionId: "ca", perspective: "policy_owner" },
        similarity: 0.42,
      },
      {
        title: "CPSC Lithium-Ion E-Bike Battery Fire Recall",
        content: "Recall of micromobility lithium-ion battery packs for electric bicycles due to thermal runaway.",
        metadata: { jurisdictionId: "us", perspective: "policy_owner" },
        similarity: 0.85,
      },
    ];
    const ranked = filterAndRankRagMatches({
      matches,
      question: "economical plastic recycler",
      products: [{ id: "prod-rec", name: "Plastic Recycling Machinery", type: "custom" }],
      stops: [{ id: "cn", role: "origin" }, { id: "ca", role: "use" }],
    });
    expect(ranked.map((r) => r.title)).toEqual(["California AQMD Extrusion Air Quality Permit"]);
  });

  it("enforces frontend single-authority wiring (no Blueprint hijack, no Huawei/850760/robotic-arm leaks)", () => {
    const appSrc = readFileSync("src/App.tsx", "utf8");
    const bpSrc = readFileSync("src/components/spatial/BlueprintWorkspace.tsx", "utf8");
    const hubSrc = readFileSync("src/components/spatial/HubSubViews.tsx", "utf8");
    const apiSrc = readFileSync("src/components/spatial/ApiMcpShowcasePanel.tsx", "utf8");

    expect(appSrc).not.toContain("categoryQuery.data?.productOptions?.length && firstProduct");
    expect(appSrc).toContain("activeProducts={selectedProducts}");
    expect(bpSrc).not.toContain("productPicker: _productPicker");
    expect(bpSrc).toContain("{productPicker && (");
    expect(hubSrc).not.toContain('useState("Huawei")');
    expect(hubSrc).not.toContain('useState("850760")');
    expect(apiSrc).toContain("const hasWorkspaceContext = activeProducts.length > 0;");
    expect(apiSrc).toContain("Sample Benchmark Preview (no active search yet)");
  });

  it("switches cleanly when user rejects the previous product and names a new one", () => {
    const switchedFromRecycler = inferProductsFromQuestion(
      "actually no, not a plastic recycler — switch my research to a commercial solar freeze dryer for California",
      [{ id: "prod-shredder", name: "Plastic Shredder", type: "custom" }],
      "b2b"
    );
    expect(switchedFromRecycler.inferred).toBe(true);
    expect(switchedFromRecycler.products[0].name).toBe("Commercial Solar Freeze Dryer");

    const switchedFromEbike = inferProductsFromQuestion(
      "no, not an e-bike — switch to an ultrasonic plastic welder for Germany",
      [{ id: "prod-ebike", name: "Complete E-bike", type: "ebike" }],
      "b2b"
    );
    expect(switchedFromEbike.inferred).toBe(true);
    expect(switchedFromEbike.products[0].name).toBe("Ultrasonic Plastic Welder");
  });

  it("renders Executive PDF Briefing answers as formatted HTML without raw Markdown or directives", () => {
    const sample = [
      "### Economical Plastic Recycling — Lean Machine Line",
      "",
      "For an economical setup, pick a **small-scale mechanical recycling line** (~$15k–$60k *estimated*).",
      "",
      "1. **Shredder/Crusher** — turns scrap into flakes.",
      "2. **Extruder/Pelletizer** — melts flakes into pellets.",
      "",
      "- **Duty note:** Verify `HS 8477.80` locally.",
      "",
      "| Stage | Est. Role |",
      "| --- | --- |",
      "| China | Source |",
      "",
      '[[WORKSPACE_ACTION: {"products":["Plastic Shredder","Extruder Pelletizer"]}]]',
    ].join("\n");

    const html = renderToStaticMarkup(createElement(BriefingMarkdown, { text: sample }));
    expect(html).toContain("<h3");
    expect(html).toContain("<strong");
    expect(html).toContain("<em");
    expect(html).toContain("<ol");
    expect(html).toContain("<ul");
    expect(html).toContain("<li");
    expect(html).toContain("<table");
    expect(html).not.toContain("###");
    expect(html).not.toContain("**");
    expect(html).not.toContain("WORKSPACE_ACTION");

    const modalSrc = readFileSync("src/components/spatial/BriefingReportModal.tsx", "utf8");
    expect(modalSrc).toContain("<BriefingMarkdown");
    expect(modalSrc).not.toContain("whitespace-pre-line");
  });

  it("fixes chat deletion (executeGraph + soft-delete), Blueprint timeout, and Tilt 3D overlap", () => {
    const storageSrc = readFileSync("server/storage.ts", "utf8");
    const fleetSrc = readFileSync("server/fleetModels.ts", "utf8");
    const cockpitSrc = readFileSync("src/components/spatial/SpatialCockpit.tsx", "utf8");

    expect(storageSrc).toContain("this.client.executeGraph(");
    expect(storageSrc).toContain("deleted: true");
    expect(storageSrc).toContain("r.deleted === true");
    expect(fleetSrc).not.toContain("AbortSignal.timeout(60000)");
    expect(fleetSrc).toContain("timeoutMs = 15000");
    expect(cockpitSrc).not.toContain('emitTransientCue("Tilt 3D")');
    expect(cockpitSrc).toContain('isCompact ? "left-1/2 -translate-x-1/2" : "right-4"');
  });

  it("exposes Focus/Exit focus and panel actions inline without overflow menus, and ships SEO + Behance pack", () => {
    const instrumentsSrc = readFileSync("src/components/spatial/Instruments.tsx", "utf8");
    expect(instrumentsSrc).not.toContain("Move panel");
    expect(instrumentsSrc).not.toContain('className="panel-actions');
    expect(instrumentsSrc).toContain("Enter focus mode");
    expect(instrumentsSrc).toContain("Exit focus mode");
    expect(instrumentsSrc).toContain("{headerExtra}");

    const vrDashSrc = readFileSync("src/components/spatial/VRStationDashboards.tsx", "utf8");
    expect(vrDashSrc).not.toContain('className="panel-actions');

    const indexHtml = readFileSync("index.html", "utf8");
    expect(indexHtml).toContain('property="og:image" content="https://grc.design-bakery.com/og-preview.jpg"');
    expect(indexHtml).toContain('property="og:title"');
    expect(indexHtml).toContain('property="og:description"');
    expect(indexHtml).toContain('name="twitter:card" content="summary_large_image"');
    expect(indexHtml).toContain('rel="canonical" href="https://grc.design-bakery.com/"');
    expect(indexHtml).toContain('rel="icon" type="image/svg+xml" href="/favicon.svg"');
    expect(indexHtml).toContain('type="application/ld+json"');

    for (const file of [
      "public/og-preview.jpg",
      "public/favicon.svg",
      "public/robots.txt",
      "public/sitemap.xml",
      "docs/behance/README.md",
      "docs/behance/BRAND_MOOD_BOARD.md",
    ]) {
      expect(existsSync(file), `${file} should exist`).toBe(true);
    }

    expect(readFileSync("docs/behance/README.md", "utf8")).not.toContain("/Users/");
    expect(readFileSync("docs/behance/BRAND_MOOD_BOARD.md", "utf8")).not.toContain("/Users/");
  });
});
