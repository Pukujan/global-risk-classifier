import { describe, it, expect, vi, afterEach } from "vitest";
import {
  safeAction,
  localAction,
  alternatives,
} from "../src/components/spatial/labActions.js";
import { workshopAgent, validFrame } from "../server/workshopAgent.js";
import type { Request, Response } from "express";
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
async function request(body: unknown) {
  const res = { status: vi.fn().mockReturnThis(), json: vi.fn(), on: vi.fn() };
  await workshopAgent({ body } as Request, res as unknown as Response, vi.fn());
  return res;
}
describe("Workshop assistant", () => {
  it("arranges two screens in spoken order with no model", () => {
    const action = localAction("Show sourcing and risk side by side.")!;
    expect(safeAction(action, [], true).screens).toEqual([
      "graph",
      "analytics",
    ]);
    expect(safeAction(action, [], false).screens).toEqual(["graph"]);
    expect(localAction("open arbitrary URL")).toBeUndefined();
  });
  it("never runs unknown actions or focuses a nonexistent part", () => {
    expect(
      safeAction(
        { screens: ["delete"], partId: "missing", model: "upload" },
        [],
        true,
      ),
    ).toEqual({});
    expect(
      safeAction(
        { screens: ["chat", "chat", "analytics", "globe"], partId: "p" },
        ["p"],
        true,
      ),
    ).toEqual({ screens: ["chat", "analytics"], partId: "p" });
    expect(safeAction({ screens: [] }, [], true).screens).toEqual([]);
  });
  it("compares against the active override without changing it", () => {
    const p = {
      primaryOriginName: "A",
      primaryOriginId: "a",
      primaryTransitDays: 4,
      primaryTariffPct: 2,
      alternateOriginName: "B",
      alternateOriginId: "b",
      alternateTransitDays: 6,
      alternateTariffPct: 5,
    } as Parameters<typeof alternatives>[0];
    const override = Object.freeze({
      hubName: "B",
      hubId: "b",
      transitDays: 8,
      tariffPct: 4,
      code: "B",
      costTier: "",
      note: "",
    });
    expect(alternatives(p, undefined).next.days).toBe(6);
    const { base, next } = alternatives(p, override);
    expect(base.days).toBe(8);
    expect(next.id).toBe("a");
    expect(next.tariff - base.tariff).toBe(-2);
  });
  it("rejects remote image URLs, non-images and oversized input before inference", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    for (const image of [
      "https://example.com",
      "data:text/plain;base64,YQ==",
      "data:image/jpeg;base64,/9j/" + "x".repeat(1100000),
    ]) {
      expect(validFrame(image)).toBe(false);
      expect((await request({ image })).status).toHaveBeenCalledWith(400);
    }
    expect(fetch).not.toHaveBeenCalled();
  });
  it("reports missing vision configuration without guessing", async () => {
    vi.stubEnv("GRC_VISION_MODEL", "");
    expect(
      (await request({ image: "data:image/jpeg;base64,/9j/2Q==" })).status,
    ).toHaveBeenCalledWith(503);
  });
  it("sends just the still and preserves uncertain recognition", async () => {
    vi.stubEnv("GRC_VISION_MODEL", "test");
    const fetch = vi
      .fn()
      .mockResolvedValue({
        ok: true,
        json: async () => ({
          choices: [{ message: { content: '{"product":null}' } }],
        }),
      });
    vi.stubGlobal("fetch", fetch);
    const res = await request({
      image: "data:image/jpeg;base64,/9j/2Q==",
      context: "PRIVATE",
    });
    expect(fetch.mock.calls[0][1].body).not.toContain("PRIVATE");
    expect(res.json).toHaveBeenCalledWith({ product: null });
  });
});
