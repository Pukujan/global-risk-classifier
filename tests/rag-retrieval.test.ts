import { describe, expect, it } from "vitest";
import {
  buildRagSearchQuery,
  buildVisualKnowledgeResponse,
  filterAndRankRagMatches,
  formatRagContextBlock,
  retrieveRerankedRagChunks,
} from "../server/knowledgeGuide.js";
import type { ClarifyingFacts, ProductSpec, RouteStop } from "../server/types.js";

const BATTERY_PRODUCT: ProductSpec = {
  id: "prod-battery",
  name: "Replacement Battery",
  type: "replacement_battery",
  modelNumber: "BAT-X100",
  isStandalone: true,
  salesChannel: "online",
};

const AGRI_PRODUCT: ProductSpec = {
  id: "prod-custom-agri",
  name: "Agri-Biotech & Gene Lab Systems",
  type: "custom",
  isStandalone: true,
  salesChannel: "b2b",
};

const SAMPLE_FACTS: ClarifyingFacts = {
  isStandalone: true,
  isRefurbished: false,
  salesChannel: "online",
  asOfDate: "2026-12-09",
  knownDestination: true,
};

describe("OctoDB Hybrid RAG Retrieval & Rerank Filtering", () => {
  it("buildRagSearchQuery appends active product and route hub names without duplicating existing terms", () => {
    const stops: RouteStop[] = [
      { id: "cn", role: "origin" },
      { id: "nyc", role: "sell" },
    ];
    const query = buildRagSearchQuery({
      question: "What battery certifications apply in New York City?",
      products: [BATTERY_PRODUCT],
      stops,
    });

    expect(query).toContain("What battery certifications apply in New York City?");
    expect(query).toContain("Replacement Battery");
    expect(query).toContain("China");
    // "New York City" is already in the question, so it shouldn't be appended twice
    expect(query.match(/New York City/gi)?.length).toBe(1);
  });

  it("filterAndRankRagMatches drops Probe Doc, preview stubs, off-route jurisdictions, and negative rerank noise while preserving NYC -> NYS -> US hierarchy", () => {
    const rawMatches: Array<Record<string, unknown>> = [
      {
        chunkId: "chk-probe",
        documentId: "doc-probe",
        title: "Probe Doc",
        content: "E-bike battery UL 2271 check.",
        metadata: {},
        rerankScore: 5.1,
        similarity: 0.65,
      },
      {
        chunkId: "chk-preview",
        documentId: "doc-preview",
        title: "Osaka, Japan · Micromobility & Lithium-Ion Battery Rules (Research Preview)",
        content: "Unreviewed research preview for Osaka.",
        metadata: { jurisdictionId: "osaka", perspective: "ai_research" },
        rerankScore: 3.9,
      },
      {
        chunkId: "chk-tx-offroute",
        documentId: "doc-tx",
        title: "Texas · Federal Transport Baseline (UN 38.3 Shipping Safety)",
        content:
          "Texas has no state-specific UL 2271 retail mandate.\nSource: https://www.phmsa.dot.gov/lithiumbatteries",
        metadata: { jurisdictionId: "tx", kind: "regulation", perspective: "policy_owner" },
        rerankScore: 2.8,
      },
      {
        chunkId: "chk-nys",
        documentId: "doc-nys",
        title: "NY State General Business Law § 495-a · Lithium-Ion & Second-Use Batteries",
        content:
          "NY State General Business Law § 495-a · Lithium-Ion & Second-Use Batteries\nJurisdiction: New York State, USA\nKind: active_law\nEffective: 2024-08-01\nNew York State § 495-a mandates UL 2849 / UL 2271 / EN 15194 compliance and restricts reconditioned packs.\nSource: https://www.nysenate.gov/legislation/laws/GBS/495-A",
        metadata: { jurisdictionId: "nys", kind: "active_law", perspective: "policy_owner" },
        rerankScore: 3.68,
        similarity: 0.37,
      },
      {
        chunkId: "chk-nyc",
        documentId: "doc-nyc",
        title: "NYC Local Law 39 · Standalone Lithium-Ion Storage Battery Certification (UL 2271)",
        content:
          "NYC Local Law 39 · Standalone Lithium-Ion Storage Battery Certification (UL 2271)\nJurisdiction: New York City, NY, USA\nKind: active_law\nEffective: 2023-09-16\nStorage batteries sold in New York City must be certified to UL 2271.\nSource: https://www.nyc.gov/site/dca/about/micromobility-notices.page",
        metadata: { jurisdictionId: "nyc", kind: "active_law", perspective: "policy_owner" },
        rerankScore: 4.41,
        similarity: 0.46,
      },
      {
        chunkId: "chk-us-live",
        documentId: "doc-us-fedreg",
        title: "U.S. Federal Register Open API · Lithium-Ion Micromobility Rules (Live Snapshot)",
        content:
          "Safety Standard for Lithium-Ion Batteries Used in Micromobility Products · Proposed Rule · 2026-06-24\nSource: https://www.federalregister.gov/api/v1/documents.json?conditions%5Bterm%5D=lithium-ion+bicycle+battery&per_page=5",
        metadata: { jurisdictionId: "us", kind: "agency_guidance", perspective: "ai_research" },
        rerankScore: 1.2,
      },
      {
        chunkId: "chk-noise",
        documentId: "doc-noise",
        title: "NYC Unrelated Low-Score Chunk",
        content: "Completely unrelated low score text in NYC.",
        metadata: { jurisdictionId: "nyc", perspective: "policy_owner" },
        rerankScore: -5.4,
        similarity: 0.21,
      },
    ];

    const filtered = filterAndRankRagMatches({
      matches: rawMatches,
      question: "What rules apply to selling lithium batteries in NYC?",
      products: [BATTERY_PRODUCT],
      stops: [{ id: "nyc", role: "sell" }],
    });

    expect(filtered.map((c) => c.documentId)).toEqual([
      "doc-nyc",
      "doc-nys",
      "doc-us-fedreg",
    ]);
    // Raw API URL is sanitized to human portal URL
    expect(filtered[2].sourceUrl).toBe(
      "https://www.federalregister.gov/documents/search?conditions%5Bterm%5D=lithium-ion+bicycle+battery"
    );
    expect(filtered[2].title).not.toContain("(Live Snapshot)");

    const promptBlock = formatRagContextBlock(filtered);
    expect(promptBlock).toContain("[Authoritative Policy Rule, rerank=4.41]");
    expect(promptBlock).toContain("[Live Feed Snapshot — advisory, unreviewed, rerank=1.20]");
  });

  it("prevents cross-domain micromobility/semiconductor contamination on custom non-battery products (M9/M11)", () => {
    const rawMatches: Array<Record<string, unknown>> = [
      {
        chunkId: "chk-ebike",
        documentId: "doc-ebike",
        title: "NYC Local Law 39 · Complete E-bike Electrical System Certification (UL 2849)",
        content:
          "Powered bicycles sold in NYC must have their complete electrical system certified to UL 2849.\nSource: https://www.nyc.gov/site/dca/about/micromobility-notices.page",
        metadata: { jurisdictionId: "in", perspective: "policy_owner" },
        rerankScore: 2.5,
      },
      {
        chunkId: "chk-india-agri",
        documentId: "doc-india-agri",
        title: "India CMVR & FMTTI · Agricultural & Powered Industrial Machinery Type Approval",
        content:
          "Mechanized agricultural equipment and farm hardware in India require FMTTI testing and safety approval.\nSource: https://agricoop.gov.in/",
        metadata: { jurisdictionId: "in", kind: "regulation", perspective: "policy_owner" },
        rerankScore: 2.1,
      },
    ];

    const filtered = filterAndRankRagMatches({
      matches: rawMatches,
      question: "What compliance rules apply to farm machinery and gene lab systems in India?",
      products: [AGRI_PRODUCT],
      stops: [{ id: "in", role: "sell" }],
    });

    expect(filtered).toHaveLength(1);
    expect(filtered[0].documentId).toBe("doc-india-agri");
    expect(JSON.stringify(filtered)).not.toMatch(/UL 2849|E-bike/i);
  });

  it("retrieveRerankedRagChunks degrades cleanly on timeout/errors and merges retrieved URLs into visual response sources", async () => {
    const failingRes = await retrieveRerankedRagChunks({
      question: "UL 2271 rules",
      products: [BATTERY_PRODUCT],
      stops: [{ id: "nyc", role: "sell" }],
      client: {
        hasApiKey: true,
        queryRag: async () => {
          throw new Error("Simulated network failure");
        },
      },
    });
    expect(failingRes.ragUsed).toBe(false);
    expect(failingRes.chunks).toEqual([]);

    const okRes = await retrieveRerankedRagChunks({
      question: "UL 2271 rules in NYC",
      products: [BATTERY_PRODUCT],
      stops: [{ id: "nyc", role: "sell" }],
      client: {
        hasApiKey: true,
        queryRag: async () => ({
          ok: true,
          mode: "hybrid",
          reranked: true,
          matches: [
            {
              chunkId: "c1",
              documentId: "d1",
              title: "NY State General Business Law § 495-a",
              content:
                "Effective: 2024-08-01\nMandates UL 2271 compliance statewide.\nSource: https://www.nysenate.gov/legislation/laws/GBS/495-A",
              metadata: { jurisdictionId: "nys", kind: "active_law", perspective: "policy_owner" },
              rerankScore: 3.7,
            },
          ],
        }),
      },
    });

    expect(okRes.ragUsed).toBe(true);
    expect(okRes.reranked).toBe(true);
    expect(okRes.chunks).toHaveLength(1);

    const visual = buildVisualKnowledgeResponse({
      question: "UL 2271 rules in NYC",
      products: [BATTERY_PRODUCT],
      stops: [{ id: "nyc", role: "sell" }],
      reports: [],
      facts: SAMPLE_FACTS,
      ragChunks: okRes.chunks,
    });
    expect(
      visual.sources.some(
        (s) => s.url === "https://www.nysenate.gov/legislation/laws/GBS/495-A"
      )
    ).toBe(true);
  });

  it("drops CPSC battery/power-bank recalls and unrelated records for biotech Thermal Cycler queries", () => {
    const rawMatches: Array<Record<string, unknown>> = [
      {
        chunkId: "chk-powerbank",
        documentId: "doc-powerbank",
        title: "CPSC Power Bank & Portable Charger Fire Hazard Recall",
        content:
          "Consumer power banks with lithium-ion battery packs recalled due to overheating and fire hazard.",
        metadata: { jurisdictionId: "us", kind: "incident", perspective: "policy_owner" },
        rerankScore: 3.1,
      },
      {
        chunkId: "chk-biotech",
        documentId: "doc-biotech",
        title: "EAR Dual-Use Nucleic Acid Synthesis & Thermal Cycler Export Controls",
        content:
          "Benchtop PCR thermal cycler and gene synthesis equipment follow export classification review for biological items.",
        metadata: { jurisdictionId: "us", kind: "regulation", perspective: "policy_owner" },
        rerankScore: 2.2,
      },
    ];

    const filtered = filterAndRankRagMatches({
      matches: rawMatches,
      question: "biotech gene replicator technology and Thermal Cycler compliance",
      products: [
        {
          id: "prod-cycler",
          name: "Thermal Cycler",
          type: "custom",
          isStandalone: true,
          salesChannel: "online",
        },
      ],
      stops: [{ id: "us", role: "sell" }],
    });

    expect(filtered).toHaveLength(1);
    expect(filtered[0].documentId).toBe("doc-biotech");
    expect(JSON.stringify(filtered)).not.toMatch(/power\s*bank|battery\s*pack|fire/i);
  });
});
