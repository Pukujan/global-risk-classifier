import { describe, expect, it } from "vitest";
import { callJevDecision } from "../server/researchEngine.js";
import { retrieveRerankedRagChunks } from "../server/knowledgeGuide.js";
import { octoClient } from "../server/octoClient.js";
import { loadOntologySchema } from "../ontology/validator.js";

describe("Live OctoDB, Jev 1.14 & Living Ontology Integration", () => {
  it("L1: Live TypeSafe Jev 1.14 returns real probabilistic verdict through OctoDB Vault Proxy", async () => {
    const verdict = await callJevDecision({
      claim: "NYC requires UL 2271 certification for standalone lithium-ion storage batteries.",
      evidence:
        "NYC Local Law 39 and DCWP rules mandate that storage batteries for powered mobility devices sold in NYC meet UL 2271.",
    });

    expect(verdict.provider).toBe("jev-vault");
    expect(["supported", "contradicted", "insufficient_evidence"]).toContain(
      verdict.label
    );
    expect(verdict.confidence).toBeGreaterThan(0);
  }, 15000);

  it("L2: OctoDB default graph has live ingested Jurisdiction & LegalInstrument vertices", async () => {
    const stats = await octoClient.getGraphStats();
    expect(stats.provisioned).toBe(true);
    expect(stats.totalVertices).toBeGreaterThan(0);
    expect(stats.vertexCounts.Jurisdiction ?? 0).toBeGreaterThan(0);
    expect(stats.vertexCounts.LegalInstrument ?? 0).toBeGreaterThan(0);
  }, 15000);

  it("L3: Living Ontology v1 schema loads all 8 classes and 7 typed relations", () => {
    const schema = loadOntologySchema();
    expect(Object.keys(schema.classes)).toHaveLength(8);
    expect(Object.keys(schema.relations)).toHaveLength(7);
  });

  it("L4: OctoDB Qdrant Hybrid RAG returns cross-encoder reranked statutory passages for chat endpoints", async () => {
    const rag = await retrieveRerankedRagChunks({
      question: "What UL 2271 battery safety rules apply in New York City?",
      products: [
        {
          id: "prod-battery",
          name: "Replacement Battery",
          type: "replacement_battery",
          modelNumber: "BAT-X100",
          isStandalone: true,
          salesChannel: "online",
        },
      ],
      stops: [{ id: "nyc", role: "sell" }],
    });

    expect(rag.ragUsed).toBe(true);
    expect(rag.reranked).toBe(true);
    expect(rag.chunks.length).toBeGreaterThan(0);
    expect(rag.chunks[0].title).toMatch(/UL 2271|495-a/i);
    expect(rag.chunks.some((c) => c.title === "Probe Doc")).toBe(false);
  }, 15000);
});
