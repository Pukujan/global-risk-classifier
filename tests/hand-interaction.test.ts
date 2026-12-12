import { afterEach, describe, expect, it, vi } from "vitest";
import { Interaction, adjacentView } from "../src/hands/interaction.js";
import type { Hand } from "../src/hands/tracking.js";
import { registerTarget } from "../src/hands/targets.js";

afterEach(() => vi.unstubAllGlobals());

describe("Desktop and lab navigation", () => {
  it("steps from the current display and wraps in either direction", () => {
    const views = ["globe", "blueprint", "graph", "analytics"] as const;
    const first = adjacentView(views, undefined, 1);
    const second = adjacentView(views, first, 1);
    expect(first).toBe("globe");
    expect(second).toBe("blueprint");
    expect(adjacentView(views, second, 1)).toBe("graph");
    expect(adjacentView(views, first, -1)).toBe("analytics");
    expect(adjacentView(views, "analytics", 1)).toBe(first);
  });

  it("hands a moving label across over a 3D target and drops only once", () => {
    const btn = {
      dataset: { handPart: "p" },
      isConnected: true,
      matches: () => false,
      innerText: "Part",
      getAttribute: () => null,
      click: vi.fn(),
    };
    const el = {
      closest: (selector: string) => (selector.includes("button") ? btn : null),
    };
    vi.stubGlobal("document", {
      elementFromPoint: (x: number) => (x < 100 ? el : { closest: () => null }),
    });
    vi.stubGlobal("HTMLElement", class {});
    const transfer = vi.fn();
    const hit = vi.fn(() => true);
    const unregister = registerTarget({
      id: "behind",
      label: "scene",
      hit,
      move: vi.fn(),
    });
    const desk = new Interaction(
      { getContext: () => null } as unknown as HTMLCanvasElement,
      {
        step: vi.fn(),
        message: vi.fn(),
        partLabel: () => undefined,
        transfer,
      },
    );
    const hand = (side: Hand["side"], x: number, pinched = true): Hand => ({
      side,
      x,
      y: 10,
      size: 80,
      points: [],
      pinched,
    });
    try {
      desk.frame([hand("Left", 50)]);
      desk.frame([hand("Left", 200)]);
      desk.frame([hand("Left", 210), hand("Right", 240)]);
      desk.frame([hand("Left", 210, false), hand("Right", 250)]);
      expect(transfer).not.toHaveBeenCalled();
      desk.frame([hand("Right", 380)]);
      desk.frame([hand("Right", 390, false)]);
      expect(hit).not.toHaveBeenCalled();
      expect(btn.click).not.toHaveBeenCalled();
      expect(transfer).toHaveBeenCalledTimes(1);
      expect(transfer).toHaveBeenCalledWith(
        "p",
        expect.objectContaining({ side: "Right", x: 390 }),
        0,
        "dom",
      );
    } finally {
      unregister();
    }
  });
});
