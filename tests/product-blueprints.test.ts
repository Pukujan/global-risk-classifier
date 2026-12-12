import { describe, expect, it, vi } from "vitest";
import {
  analyzeSupplyChainDynamic,
  parseSolids,
} from "../server/supplyChainEngine.js";
import {
  buildBlueprintModel,
  finishes,
  renderPart,
} from "../src/components/spatial/machinery.js";
import { validateWorkspaceSearch } from "../src/routeUtils.js";

const product = (name: string) => ({ name, type: "custom" as const, id: name });
const solid = {
  form: "cylinder",
  size: [1, 0.2, 1],
  center: [0, 0, 0],
  finish: "steel",
};

describe("Live product blueprints", () => {
  it("bounds the model's geometry before allocating any meshes", () => {
    expect(
      parseSolids([
        null,
        {},
        { ...solid, size: [1, Infinity, 1] },
        { ...solid, center: [5, 0, 0] },
        { ...solid, form: "script" },
        solid,
      ]),
    ).toEqual([solid]);
    expect(parseSolids(Array(100).fill(solid))).toHaveLength(12);
  });

  it("keeps category choices separate from each generated component list", async () => {
    const generate = vi
      .fn()
      .mockResolvedValueOnce(
        JSON.stringify({
          productOptions: ["Test fan", "Test pump", "Test fan", ""],
          components: [
            { id: "a", component: "Blades", family: "fan" },
            { id: "b", component: "Housing", family: "housing" },
          ],
        }),
      )
      .mockResolvedValueOnce(
        JSON.stringify({
          productOptions: ["Unrequested product"],
          components: [
            { id: "c", component: "Shaft", family: "custom", solids: [solid] },
            { id: "d", component: "Bearing", family: "bearing" },
          ],
        }),
      );
    const get = (name: string, exactProduct = false) =>
      analyzeSupplyChainDynamic({
        products: [product(name)],
        exactProduct,
        stops: [],
        callLlm: generate,
      });
    const category = await get("Test catalog");
    const detail = await get("Test pump", true);
    expect(detail.productCategory).toBe("Test pump");
    expect(detail.productOptions).toEqual([]);
    expect(category.productOptions).toEqual(["Test fan", "Test pump"]);
    expect(category.productCategory).toBe("Test fan");
    expect(detail.components.map((c) => c.id)).toEqual(["c", "d"]);
    expect(await get("Test catalog")).toEqual(category);
    expect(generate).toHaveBeenCalledTimes(2);
    for (const chain of [category, detail]) {
      const model = buildBlueprintModel(chain.modelPreset, chain.components);
      expect(model.parts.map((p) => p.id)).toEqual(
        chain.components.map((c) => c.id),
      );
      for (const part of model.parts) {
        expect(part.hitMeshes.length).toBeGreaterThan(0);
        for (const style of finishes) renderPart(part, style, null);
        expect(part.lineMats.every((m) => !m.visible)).toBe(true);
      }
      model.dispose();
    }
  });

  it("rejects anonymous components instead of inventing a product", async () => {
    const result = await analyzeSupplyChainDynamic({
      products: [product("Unknown test model")],
      stops: [],
      callLlm: async () => '{"components":[{},{}]}',
    });
    expect(result.unavailable).toBe(true);
    expect(result.components).toEqual([]);
  });

  it("requires a category for a shareable subproduct", () => {
    expect(validateWorkspaceSearch({ session: "s", product: "X" })).toEqual({
      session: "s",
    });
    expect(
      validateWorkspaceSearch({
        session: "s",
        category: "Tools",
        product: " X ",
      }),
    ).toEqual({ session: "s", category: "Tools", product: "X" });
  });
});

it("does not cache a blind run or reuse its comparison model's output", async () => {
  const generate = vi
    .fn()
    .mockResolvedValue(
      JSON.stringify({
        components: [{ component: "Roller" }, { component: "Arm" }],
      }),
    );
  const args = {
    products: [product("blind trial")],
    stops: [],
    callLlm: generate,
    bypassCache: true,
  };
  await analyzeSupplyChainDynamic(args);
  await analyzeSupplyChainDynamic(args);
  expect(generate).toHaveBeenCalledTimes(2);
});

it("requests the first real product if only a catalog was returned", async () => {
  const generate = vi
    .fn()
    .mockResolvedValueOnce(
      '{"productOptions":["Label printer","Paper cutter"]}',
    )
    .mockResolvedValueOnce(
      '{"components":[{"component":"Print head"},{"component":"Feed roller"}]}',
    );
  const result = await analyzeSupplyChainDynamic({
    products: [product("Print equipment")],
    stops: [],
    callLlm: generate,
  });
  expect(generate).toHaveBeenCalledTimes(2);
  expect(result.productCategory).toBe("Label printer");
  expect(result.productOptions).toContain("Paper cutter");
  expect(result.components.map((c) => c.component)).toEqual([
    "Print head",
    "Feed roller",
  ]);
});
