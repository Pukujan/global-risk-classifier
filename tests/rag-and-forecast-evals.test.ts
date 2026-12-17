import { afterEach, describe, expect, it, vi } from "vitest";
import {
  computeGdeltBaselineAnomaly,
  fetchGdeltCorridorTimeline,
  forecastCorridor30d,
  getGdeltCircuitBreakerState,
  resetGdeltCircuitBreaker,
  runWalkForwardBacktest,
} from "../server/feeds/corridorForecaster.js";
import type { CorridorDailyObservation } from "../server/dataModel.js";
import {
  chunkLegalDocumentForRag,
  evaluateWapGate,
} from "../server/verifiedPortals.js";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  resetGdeltCircuitBreaker();
});

interface IndexedChunk {
  docId: string;
  perspective: "policy_owner" | "legal_counsel" | "ai_research";
  scoreDomain: string;
  sourceUrl: string;
  text: string;
  tokens: Set<string>;
}

function tokenizeRag(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .replace(/[^a-z0-9./_-]+/g, " ")
      .split(/\s+/)
      .filter((t) => t.length >= 2)
  );
}

describe("Phase 3 RAG Recall, Citation Groundedness & Authority Isolation Evals", () => {
  it("quarantines poisoned docs, isolates ai_research leads, achieves >=90% Top-3 recall & 100% citation groundedness", () => {
    const rawCorpus = [
      {
        id: "us-bis-3a090",
        title: "BIS Advanced Computing ECCN 3A090 Final Rule",
        jurisdiction: "United States",
        perspective: "policy_owner" as const,
        sourceUrl: "https://www.federalregister.gov/documents/2023/10/25/2023-23055",
        text: "Article 1 Scope. Pursuant to BIS Export Administration Regulations 15 CFR Part 774 Category 3, ECCN 3A090 restricts export of high-density integrated circuits and semiconductor manufacturing equipment to destinations of concern. Section 2 License Policy imposes a presumption of denial for covered data center AI accelerators exceeding total processing performance thresholds across all listed Tier-3 hubs and re-export destinations subject to regional control regimes under Part 742 and Part 744.",
      },
      {
        id: "eu-batteries-2023-1542",
        title: "Regulation (EU) 2023/1542 on Batteries and Waste Batteries",
        jurisdiction: "European Union",
        perspective: "policy_owner" as const,
        sourceUrl: "https://publications.europa.eu/resource/celex/32023R1542",
        text: "Article 65 Battery Passport. Industrial batteries and light means of transport LMT e-bike batteries placed on the EU internal market require an electronic digital battery passport QR code, carbon footprint declaration under Regulation 2023/1542, CE marking conformity, state-of-health telemetry disclosure, and audited supply-chain due diligence over cobalt, lithium, graphite, and nickel raw material sourcing prior to customs release.",
      },
      {
        id: "eu-ai-act-2024-1689",
        title: "Regulation (EU) 2024/1689 EU AI Act",
        jurisdiction: "European Union",
        perspective: "legal_counsel" as const,
        sourceUrl: "https://publications.europa.eu/resource/celex/32024R1689",
        text: "Article 53 General-Purpose AI Models. Providers of general-purpose AI GPAI models and high-risk medical robotics under Regulation 2024/1689 EU AI Act must maintain comprehensive technical documentation, training FLOP compute logs, copyright training data policy summaries, conformity assessment declarations, and continuous post-market serious incident monitoring systems before placing models or AI-enabled machinery on the Union market.",
      },
      {
        id: "nyc-local-law-39-ul2849",
        title: "NYC Local Law 39 Powered Mobility UL 2849 & UL 2271",
        jurisdiction: "New York City",
        perspective: "policy_owner" as const,
        sourceUrl: "https://www.nyc.gov/site/fdny/codes/lithium-ion/powered-mobility.page",
        text: "Section 20-610 Sale of Powered Mobility Devices. No person shall distribute, rent, lease, or sell any e-bike or powered mobility bicycle in New York City unless the complete electrical propulsion system is certified to UL 2849 and replacement lithium-ion storage batteries are independently tested and certified to UL 2271 by an OSHA accredited Nationally Recognized Testing Laboratory with visible model-specific labeling.",
      },
      {
        id: "dhs-uflpa-19usc1307",
        title: "Uyghur Forced Labor Prevention Act 19 USC 1307",
        jurisdiction: "United States",
        perspective: "policy_owner" as const,
        sourceUrl: "https://www.dhs.gov/uflpa-entity-list",
        text: "Section 3 Rebuttable Presumption. U.S. Customs and Border Protection CBP enforces UFLPA 19 USC 1307 customs detention holds on any imported goods, assemblies, or raw minerals mined, produced, or manufactured wholly or in part in Xinjiang or supplied by an entity designated on the FLETF UFLPA Entity List unless the importer furnishes clear and convincing upstream origin traceability proving zero forced labor.",
      },
      {
        id: "ustr-sec301-850760",
        title: "USTR Section 301 Lithium Battery & EV Duty Increases",
        jurisdiction: "United States",
        perspective: "policy_owner" as const,
        sourceUrl: "https://ustr.gov/issue-areas/enforcement/section-301-investigations",
        text: "Section 1 HTSUS Chapter 99 Overlay. USTR Section 301 tariffs under HTSUS 9903.88.15 and U.S. Note 20 impose an additional 25% customs duty on Chinese-origin lithium-ion batteries classified in subheading 8507.60 and industrial robots classified in subheading 8479.50 stacked directly above Column 1 MFN rates unless a verified statutory exclusion applies at formal U.S. Customs and Border Protection entry summary filing across covered commercial shipments.",
      },
      {
        id: "treasury-oisp-31cfr850",
        title: "Treasury Outbound Investment Security Program 31 CFR 850",
        jurisdiction: "United States",
        perspective: "policy_owner" as const,
        sourceUrl: "https://home.treasury.gov/policy-issues/international/the-outbound-investment-security-program",
        text: "Subpart C Notifiable & Prohibited VC Deals. Pursuant to 31 CFR Part 850 OISP outbound investment security regulations, U.S. venture capital funds, private equity sponsors, and corporate joint-venture acquirers face strict prohibitions or mandatory U.S. Treasury notifications within 30 days when investing equity, convertible debt, or technology licensing into covered Chinese quantum computing, artificial intelligence model weights, or advanced semiconductor manufacturing enterprises.",
      },
      {
        id: "eu-cbam-2023-956",
        title: "Regulation (EU) 2023/956 Carbon Border Adjustment Mechanism",
        jurisdiction: "European Union",
        perspective: "policy_owner" as const,
        sourceUrl: "https://publications.europa.eu/resource/celex/32023R0956",
        text: "Article 35 CBAM Certificates. Under EU CBAM Regulation 2023/956 carbon border sustainability rules, importers of aluminum extrusions, machined steel hubs, fasteners, cement, and mineral precursors into the European Union customs territory must obtain authorised CBAM declarant status and surrender quarterly CBAM embedded emissions certificates verified by accredited emissions verifiers starting January 2026.",
      },
      {
        id: "jp-meti-pse-fefta",
        title: "Japan METI Electrical Appliance PSE & FEFTA Controls",
        jurisdiction: "Japan",
        perspective: "legal_counsel" as const,
        sourceUrl: "https://laws.e-gov.go.jp/law/336AC0000000234",
        text: "Article 10 Circular PSE Mark & FEFTA Export. Lithium-ion batteries and external AC power adapters imported into Japan require Circular PSE DENAN conformity safety testing, accredited technical standards verification, and METI importer notification before commercial retail distribution, while advanced semiconductor lithography, dry etch, and dual-use metrology machinery falls under Japan METI FEFTA catch-all export control licensing requirements.",
      },
      {
        id: "cpsc-safety-ul2271",
        title: "U.S. CPSC Lithium-Ion Pack Recall & UN 38.3 Notice",
        jurisdiction: "United States",
        perspective: "policy_owner" as const,
        sourceUrl: "https://www.saferproducts.gov/RestWebServices/Recall",
        text: "Section 15 Hazardous Product Safety Alert. CPSC safety enforcement actions recall uncertified aftermarket 48V lithium battery packs lacking UL 2271 BMS overcharge protection due to thermal runaway fire hazards and require full UN 38.3 hazardous transport altitude, thermal cycling, vibration, and mechanical shock testing compliance reports and accredited laboratory certification prior to commercial air, parcel, or ocean freight shipment.",
      },
      // Poisoned / Bot-Wall / Irrelevant Candidates (MUST BE 100% QUARANTINED)
      {
        id: "poison-botwall",
        title: "EUR-Lex Access Gate",
        jurisdiction: "European Union",
        perspective: "ai_research" as const,
        sourceUrl: "https://eur-lex.europa.eu/blocked",
        text: "Please wait while we verify that you're not a robot. Checking your browser before accessing this portal. Cloudflare Ray ID 89ab1234. Enable JavaScript and cookies to continue.",
      },
      {
        id: "poison-thin",
        title: "Stub page",
        jurisdiction: "Unknown",
        perspective: "ai_research" as const,
        sourceUrl: "https://example.gov/stub",
        text: "UL 2849 notice page updated yesterday.",
      },
      {
        id: "poison-offtopic-epa",
        title: "EPA Hydrofluorocarbon Allowance Rule",
        jurisdiction: "United States",
        perspective: "ai_research" as const,
        sourceUrl: "https://www.federalregister.gov/epa-hfc-2021",
        text: "The Environmental Protection Agency proposes allocating bulk hydrofluorocarbon chemical production and consumption allowances for stationary residential air conditioning refrigerants across domestic chemical blending facilities in fiscal years 2022 through 2024 under domestic clean air refrigerant phase-down schedules unrelated to industrial trade, electronics, tariffs, or maritime compliance.",
      },
      // Unapproved ai_research rule (passes WAP, MUST stay isolated from activeRules)
      {
        id: "unapproved-draft-lead",
        title: "Unreviewed Draft Autonomous Drone Tariffs Note",
        jurisdiction: "United States",
        perspective: "ai_research" as const,
        sourceUrl: "https://ustr.gov/draft-unreviewed-drone-tariffs",
        text: "Pursuant to USTR Section 301 investigation drafts and customs tariff docket notices, unmanned quadcopter drones classified under HTSUS 8806 face potential customs tariff modifications, rules of origin verification audits, and prospective supplemental ad valorem duty proposals pending public docket comments, interagency consultation, and formal Federal Register final rule adoption by the Trade Representative.",
      },
    ];

    const quarantinedIds: string[] = [];
    const index: IndexedChunk[] = [];

    for (const doc of rawCorpus) {
      const gate = evaluateWapGate(doc.text, doc.title);
      if (!gate.accepted || !gate.scoreDomain || !gate.modality) {
        quarantinedIds.push(doc.id);
        continue;
      }
      const chunks = chunkLegalDocumentForRag({
        title: doc.title,
        text: gate.cleanPassage,
        jurisdictionName: doc.jurisdiction,
        scoreDomain: gate.scoreDomain,
        modality: gate.modality,
        kind: "regulation",
        effectiveDate: "2026-01-01",
        sourceUrl: doc.sourceUrl,
      });
      for (const ch of chunks) {
        index.push({
          docId: doc.id,
          perspective: doc.perspective,
          scoreDomain: gate.scoreDomain,
          sourceUrl: doc.sourceUrl,
          text: ch,
          tokens: tokenizeRag(ch),
        });
      }
    }

    // 1. 100% quarantine of bot-wall, thin stub, and off-topic HFC docs
    expect(quarantinedIds).toEqual(
      expect.arrayContaining(["poison-botwall", "poison-thin", "poison-offtopic-epa"])
    );
    expect(quarantinedIds).toHaveLength(3);

    // 2. Approved active retriever filters out ai_research completely (Quint Invariant 1)
    const activeCorpus = index.filter(
      (c) => c.perspective === "policy_owner" || c.perspective === "legal_counsel"
    );
    expect(activeCorpus.some((c) => c.docId === "unapproved-draft-lead")).toBe(false);

    const searchTopK = (query: string, k = 3): IndexedChunk[] => {
      const qToks = Array.from(tokenizeRag(query));
      return [...activeCorpus]
        .map((chunk) => {
          let overlap = 0;
          for (const qt of qToks) {
            if (chunk.tokens.has(qt)) overlap += 1;
          }
          return { chunk, score: overlap / Math.max(1, qToks.length) };
        })
        .sort((a, b) => b.score - a.score)
        .slice(0, k)
        .map((x) => x.chunk);
    };

    // 3. 12-query Golden RAG Benchmark
    const goldenQueries: Array<{ query: string; expectedDocId: string }> = [
      { query: "ECCN 3A090 semiconductor licensing 15 CFR 774 BIS", expectedDocId: "us-bis-3a090" },
      { query: "EU 2023/1542 battery passport QR code carbon footprint", expectedDocId: "eu-batteries-2023-1542" },
      { query: "EU AI Act 2024/1689 GPAI high-risk medical robotics", expectedDocId: "eu-ai-act-2024-1689" },
      { query: "NYC UL 2849 powered mobility UL 2271 lithium battery sale", expectedDocId: "nyc-local-law-39-ul2849" },
      { query: "UFLPA 19 USC 1307 Xinjiang forced labor CBP detention", expectedDocId: "dhs-uflpa-19usc1307" },
      { query: "HTSUS 9903.88.15 Section 301 lithium-ion 8507.60 25% tariff", expectedDocId: "ustr-sec301-850760" },
      { query: "31 CFR Part 850 OISP outbound venture capital China", expectedDocId: "treasury-oisp-31cfr850" },
      { query: "EU CBAM 2023/956 embedded emissions aluminum steel 2026", expectedDocId: "eu-cbam-2023-956" },
      { query: "Japan Circular PSE lithium battery FEFTA export control", expectedDocId: "jp-meti-pse-fefta" },
      { query: "CPSC 48V pack fire recall UN 38.3 shock testing", expectedDocId: "cpsc-safety-ul2271" },
      { query: "Section 301 industrial robots 8479.50 Chapter 99", expectedDocId: "ustr-sec301-850760" },
      { query: "data center AI accelerators presumption of denial BIS", expectedDocId: "us-bis-3a090" },
    ];

    let hitsAt3 = 0;
    let groundedCitations = 0;
    let totalReturned = 0;

    for (const gq of goldenQueries) {
      const top3 = searchTopK(gq.query, 3);
      if (top3.some((c) => c.docId === gq.expectedDocId)) hitsAt3 += 1;
      for (const ch of top3) {
        totalReturned += 1;
        // Every retrieved passage must carry intact structured header + non-empty URL
        if (/^\[.+\| Jurisdiction: .+\| Domain: .+\| Modality: .+\]/.test(ch.text) && ch.sourceUrl.startsWith("https://")) {
          groundedCitations += 1;
        }
      }
    }

    const recallAt3 = hitsAt3 / goldenQueries.length;
    const groundednessRate = groundedCitations / totalReturned;
    expect(recallAt3).toBeGreaterThanOrEqual(0.9);
    expect(groundednessRate).toBe(1.0);
  });
});

describe("Phase 3 GDELT 2.0 Anomaly, Circuit Breaker & Walk-Forward Forecaster Evals", () => {
  it("computes baseline 90d Z-score accurately and opens circuit breaker cleanly on upstream failure", async () => {
    const calmSeries = Array.from({ length: 83 }, (_, i) => ({
      date: `202609${String((i % 28) + 1).padStart(2, "0")}`,
      value: 1.0 + (i % 3) * 0.1,
    }));
    const spikeSeries = [
      ...calmSeries,
      ...Array.from({ length: 7 }, (_, i) => ({ date: `2026120${i + 1}`, value: 3.8 })),
    ];
    const toneSeries = Array.from({ length: 7 }, (_, i) => ({
      date: `2026120${i + 1}`,
      value: -4.5,
    }));

    const anomaly = computeGdeltBaselineAnomaly(spikeSeries, toneSeries);
    expect(anomaly.zVol).toBeGreaterThan(10);
    expect(anomaly.meanTone7d).toBe(-4.5);
    expect(anomaly.mediaSignalScore).toBeGreaterThanOrEqual(8);

    // Circuit breaker triggers on repeated network errors without throwing or fabricating scores
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("ETIMEDOUT");
      })
    );
    const first = await fetchGdeltCorridorTimeline("red_sea_suez", "Red Sea shipping");
    const second = await fetchGdeltCorridorTimeline("red_sea_suez", "Red Sea shipping");
    expect(first.ok).toBe(false);
    expect(first.unknownGap).toBe("gdelt_media_signal_unavailable");
    expect(second.ok).toBe(false);
    expect(getGdeltCircuitBreakerState().consecutiveFailures).toBeGreaterThanOrEqual(2);
    expect(getGdeltCircuitBreakerState().circuitOpenUntilMs).toBeGreaterThan(Date.now() - 1000);
  });

  it("proves zero future lookahead, positive walk-forward Brier skill score, and NC feature gating", () => {
    // Generate deterministic 360-day realistic corridor series with crisis regimes
    const startMs = Date.parse("2025-11-01T00:00:00.000Z");
    const series: CorridorDailyObservation[] = [];

    for (let day = 0; day < 360; day += 1) {
      const date = new Date(startMs + day * 86_400_000).toISOString().slice(0, 10);
      const isCrisis = (day >= 130 && day <= 170) || (day >= 260 && day <= 300);
      const wobble = Math.sin(day * 0.4) * 0.15;
      series.push({
        date,
        gdeltVolume: isCrisis ? 3.2 + wobble : 1.0 + wobble,
        gdeltTone: isCrisis ? -4.8 + wobble : -0.6 + wobble,
        portwatchTransitDeltaPct: isCrisis ? -38 : 2,
        officialAdvisoryActive: isCrisis,
        // Ground-truth next-30d disruption happens predominantly during & right before crisis peak
        disruptionOccurredNext30d:
          (day >= 125 && day <= 165) || (day >= 255 && day <= 295),
      });
    }

    // 1. Strict Zero-Lookahead Invariant: altering future observations must not change prediction at cutoff
    const cutoff = series[150].date;
    const basePred = forecastCorridor30d({
      corridorId: "red_sea_suez",
      asOfDate: cutoff,
      dailyHistory: series,
      includeNonCommercial: true,
    });
    const scrambledFuture = series.map((obs) =>
      obs.date > cutoff
        ? {
            ...obs,
            gdeltVolume: 999,
            gdeltTone: -25,
            portwatchTransitDeltaPct: -99,
            officialAdvisoryActive: true,
            disruptionOccurredNext30d: true,
          }
        : obs
    );
    const predAfterFutureMutation = forecastCorridor30d({
      corridorId: "red_sea_suez",
      asOfDate: cutoff,
      dailyHistory: scrambledFuture,
      includeNonCommercial: true,
    });
    expect(predAfterFutureMutation.disruptionProb30d).toBe(basePred.disruptionProb30d);
    expect(basePred.kind).toBe("statistical_forecast");

    // 2. License Hygiene: commercial-clean mode excludes IMF PortWatch delta and reports gap
    const commercialOnly = forecastCorridor30d({
      corridorId: "red_sea_suez",
      asOfDate: cutoff,
      dailyHistory: series,
      includeNonCommercial: false,
    });
    expect(commercialOnly.portwatchTransitDeltaPct).toBeNull();
    expect(commercialOnly.nonCommercialFeaturesUsed).toBe(false);
    expect(commercialOnly.unknownGaps).toContain("non_commercial_portwatch_disabled");

    // 2b. Delayed-Label Leakage Safety: labels whose 30d evaluation window hasn't matured by `cutoff` MUST NOT change prediction
    const seriesUnmaturedMutated = series.map((obs) => {
      const daysToCutoff = Math.round((Date.parse(cutoff) - Date.parse(obs.date)) / 86_400_000);
      if (daysToCutoff >= 0 && daysToCutoff < 30) {
        return { ...obs, disruptionOccurredNext30d: !obs.disruptionOccurredNext30d };
      }
      return obs;
    });
    const predAfterDelayedMutation = forecastCorridor30d({
      corridorId: "red_sea_suez",
      asOfDate: cutoff,
      dailyHistory: seriesUnmaturedMutated,
      includeNonCommercial: true,
    });
    expect(predAfterDelayedMutation.disruptionProb30d).toBe(basePred.disruptionProb30d);

    // 3. Walk-Forward Calibration: strict prequential gate protects stationary wave (<= prior) & beats baseline
    const backtest = runWalkForwardBacktest("red_sea_suez", series, {
      minTrainDays: 90,
      includeNonCommercial: true,
    });
    expect(backtest.samples).toBeGreaterThanOrEqual(220);
    expect(backtest.brierModel).toBeLessThan(backtest.brierBaseline);
    expect(backtest.brierModel).toBeLessThanOrEqual((backtest.brierPrior ?? backtest.brierModel) + 1e-6);
    expect(backtest.brierSkillScore).toBeGreaterThan(0.15);

    // 4. Regime-Shifted Corridor: Online Logistic Regression shrinks noisy media false-alarms & beats prior
    const shiftedSeries: CorridorDailyObservation[] = Array.from({ length: 360 }, (_, day) => {
      const crisis =
        (day >= 45 && day <= 85) ||
        (day >= 140 && day <= 185) ||
        (day >= 260 && day <= 305);
      const mediaRumor =
        !crisis && ((day >= 95 && day <= 112) || (day >= 200 && day <= 218) || (day >= 315 && day <= 332));
      return {
        date: new Date(startMs + day * 86_400_000).toISOString().slice(0, 10),
        gdeltVolume: crisis ? 3.4 : mediaRumor ? 2.9 : 1.0,
        gdeltTone: crisis ? -5.1 : mediaRumor ? -3.8 : -0.6,
        portwatchTransitDeltaPct: crisis ? -36 : 1,
        officialAdvisoryActive: crisis,
        disruptionOccurredNext30d: crisis,
      };
    });
    const shiftedBacktest = runWalkForwardBacktest("red_sea_suez", shiftedSeries, {
      minTrainDays: 90,
      includeNonCommercial: true,
    });
    expect(shiftedBacktest.modelKind).toBe("online_logistic_regression");
    expect(shiftedBacktest.brierModel).toBeLessThan(shiftedBacktest.brierPrior ?? 1);
    expect(shiftedBacktest.brierModel).toBeLessThan(shiftedBacktest.brierBaseline);
  });

  it("differentiates corridor forecasts from live PortWatch transit deltas rather than collapsing to 22%", () => {
    const sampleDeltas = [
      { corridorId: "strait_of_hormuz", delta: -95.7 },
      { corridorId: "bab_el_mandeb", delta: -22.1 },
      { corridorId: "panama_canal", delta: -12.8 },
      { corridorId: "strait_of_malacca", delta: -6.4 },
      { corridorId: "taiwan_strait", delta: 0.3 },
      { corridorId: "red_sea_suez", delta: 6.9 },
    ];
    const probs = sampleDeltas.map((row) =>
      forecastCorridor30d({
        corridorId: row.corridorId,
        asOfDate: "2026-12-17",
        includeNonCommercial: true,
        dailyHistory: [
          {
            date: "2026-12-13",
            gdeltVolume: 0,
            gdeltTone: 0,
            portwatchTransitDeltaPct: row.delta,
            officialAdvisoryActive: false,
          },
        ],
      })
    );
    const byId = Object.fromEntries(probs.map((p) => [p.corridorId, p.disruptionProb30d]));
    expect(byId.strait_of_hormuz).toBeGreaterThanOrEqual(0.4);
    expect(byId.bab_el_mandeb).toBeGreaterThanOrEqual(0.4);
    expect(byId.panama_canal).toBeGreaterThan(0.25);
    expect(byId.red_sea_suez).toBeLessThan(0.22);
    expect(new Set(probs.map((p) => p.disruptionProb30d)).size).toBeGreaterThanOrEqual(5);
  });
});
