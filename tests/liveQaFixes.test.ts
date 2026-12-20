import fs from "node:fs";
import { execSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import {
  inferProductsFromQuestion,
  inferStopsFromQuestion,
} from "../server/knowledgeGuide.js";
import { detectNavigationIntent } from "../server/tanstackAiStream.js";
import { scoreEntityMatch } from "../server/feeds/entityResolution.js";
import { SEED_REGULATORY_RECORDS } from "../server/seedPipeline.js";

describe("60-test live QA bug sweep regressions", () => {
  it("never infers fake products/stops on pure navigation shortcuts and routes 'open duties' cleanly", () => {
    for (const cmd of ["show blueprint", "open suppliers", "open duties"]) {
      expect(inferProductsFromQuestion(cmd, [], "b2b")).toEqual({
        products: [],
        inferred: false,
      });
      expect(inferStopsFromQuestion(cmd, [])).toEqual({
        stops: [],
        inferred: false,
      });
    }
    expect(detectNavigationIntent("open duties")).toEqual({
      switchWorkspace: "analytics",
      hubTab: "tariffs",
    });
    expect(detectNavigationIntent("open suppliers")).toEqual({
      switchWorkspace: "analytics",
      hubTab: "suppliers",
    });
  });

  it("maps 'Complete electric bicycle' to ebike (not replacement_battery) and catches unseen industries", () => {
    const ebike = inferProductsFromQuestion(
      "Complete electric bicycle manufactured in China and sold in New York City",
      [],
      "b2b"
    );
    expect(ebike.inferred).toBe(true);
    expect(ebike.products[0].type).toBe("ebike");

    for (const [q, expectedRe] of [
      ["Solar freeze dryer built in Vietnam and sold in Germany", /freeze dryer/i],
      ["Gene sequencing PCR workstation built in Germany sold in California", /gene|pcr/i],
      ["Solar PV micro-inverter manufactured in China and sold in New Jersey", /inverter/i],
      ["Economical plastic shredder and recycler built in Vietnam and sold in Germany", /shredder|plastic/i],
      ["Organic cotton apparel and yarn imported from China to the United States", /cotton|apparel/i],
    ] as const) {
      const res = inferProductsFromQuestion(q, [], "b2b");
      expect(res.inferred, q).toBe(true);
      expect(res.products[0].type, q).toBe("custom");
      expect(res.products[0].name, q).toMatch(expectedRe);
    }
  });

  it("tracks multi-round product correction, destination pivot without role flip, US single-stop, and 3-stop assembly", () => {
    const turn1Stops = inferStopsFromQuestion("Agricultural drone moving from China to India", []).stops;
    const turn1Prods = inferProductsFromQuestion("Agricultural drone moving from China to India", [], "b2b").products;
    expect(turn1Stops).toEqual([
      { id: "cn", role: "origin" },
      { id: "in", role: "sell" },
    ]);

    const turn2Prods = inferProductsFromQuestion(
      "Actually no, switch this to a solar-powered cold-storage milk chiller instead of a drone",
      turn1Prods,
      "b2b"
    );
    expect(turn2Prods.inferred).toBe(true);
    expect(turn2Prods.products[0].name.toLowerCase()).toContain("milk chiller");

    const turn3Stops = inferStopsFromQuestion(
      "What if we sell it in Germany instead of India?",
      turn1Stops
    );
    expect(turn3Stops.inferred).toBe(true);
    expect(turn3Stops.stops).toEqual([
      { id: "cn", role: "origin" },
      { id: "de", role: "sell" },
    ]);

    const cottonStops = inferStopsFromQuestion(
      "Organic cotton apparel and yarn imported from China to the United States",
      []
    );
    expect(cottonStops.stops).toEqual([
      { id: "cn", role: "origin" },
      { id: "nyc", role: "sell" },
    ]);

    const gpuStops = inferStopsFromQuestion(
      "AI GPU server rack sourced in Taiwan, integrated in Singapore, and sold in UAE",
      []
    );
    expect(gpuStops.stops).toEqual([
      { id: "tw", role: "origin" },
      { id: "sg", role: "assemble" },
      { id: "ae", role: "sell" },
    ]);
  });

  it("matches parenthetical short-name sanctions aliases for Huawei and HiSilicon as confirmed matches", () => {
    const baseEntity = {
      normalizedTokens: "huawei technologies",
      aliases: [],
      entityKind: "company" as const,
      countryCode: "cn",
      listProgram: "BIS_ENTITY_LIST" as const,
      restrictionEffect: "license_presumption_denial" as const,
      parentEntityId: null,
      ownershipStakePct: null,
      sourceUrl: "https://www.bis.gov/",
      licenseTier: "public_domain" as const,
      attributionText: "Trade.gov CSL",
      validFrom: "2019-05-16",
      validTo: null,
      ingestedAt: "2026-12-19T00:00:00.000Z",
    };

    const huawei = scoreEntityMatch({
      queryName: "Huawei",
      candidate: {
        ...baseEntity,
        entityId: "csl:huawei",
        canonicalName: "Huawei Technologies Co., Ltd. (Huawei)",
      },
    });
    expect(huawei.verdict).toBe("confirmed_match");
    expect(huawei.score).toBeGreaterThanOrEqual(0.95);

    const hisilicon = scoreEntityMatch({
      queryName: "HiSilicon",
      candidate: {
        ...baseEntity,
        entityId: "csl:hisilicon",
        canonicalName: "HiSilicon Technologies Co., Ltd (HiSilicon)",
      },
    });
    expect(hisilicon.verdict).toBe("confirmed_match");
    expect(hisilicon.score).toBeGreaterThanOrEqual(0.95);

    const bosch = scoreEntityMatch({
      queryName: "Bosch GmbH",
      candidate: {
        ...baseEntity,
        entityId: "csl:huawei",
        canonicalName: "Huawei Technologies Co., Ltd. (Huawei)",
      },
    });
    expect(bosch.verdict).toBe("no_match");
  });

  it("includes verified official baseline records for EU CBAM, EU AI Act, U.S. UFLPA, and India DGCA Drone Rules", () => {
    const ids = new Set(SEED_REGULATORY_RECORDS.map((r) => r.id));
    expect(ids.has("eu-cbam-2023-956")).toBe(true);
    expect(ids.has("eu-ai-act-2024-1689")).toBe(true);
    expect(ids.has("us-uflpa-forced-labor")).toBe(true);
    expect(ids.has("in-dgca-drone-rules-2021")).toBe(true);

    // Core ontology/v1.yaml stays strictly untouched
    expect(fs.existsSync("ontology/v1.yaml")).toBe(true);
    const diff = execSync("git diff -- ontology/v1.yaml", { encoding: "utf8" }).trim();
    expect(diff).toBe("");
  });
});
