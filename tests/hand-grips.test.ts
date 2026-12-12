import { describe, expect, it, vi } from "vitest";
import { Group, PerspectiveCamera } from "three";
import {
  Grips,
  registerTarget,
  current,
  pickTarget,
  type HandTarget,
} from "../src/hands/targets.js";
import type { Hand } from "../src/hands/tracking.js";
import { moveProjection } from "../src/hands/projection.js";

const hand = (
  side: Hand["side"],
  x: number,
  pinched = true,
  y = 100,
  size = 100,
): Hand => ({ side, x, pinched, y, size, points: [] });
const left = (x: number, down = true) => hand("Left", x, down);
const right = (x: number, down = true) => hand("Right", x, down);
function makeTarget() {
  return {
    id: "test",
    label: "Test",
    hit: () => true,
    tap: vi.fn(),
    move: vi.fn(),
    drop: vi.fn(),
    getPart: () => "part",
  };
}
function setup() {
  const a = makeTarget(),
    b = makeTarget(),
    g = new Grips(),
    drop = vi.fn();
  const frame = (hands: Hand[], pick: (h: Hand) => HandTarget = () => a) =>
    g.update(hands, pick, () => true, drop);
  return { a, b, g, frame, drop };
}
describe("Two independent hand captures", () => {
  it("taps once despite jitter and ignores hover", () => {
    const { a, frame } = setup();
    frame([left(10, false)]);
    frame([left(10)]);
    frame([left(18)]);
    frame([left(17, false)]);
    frame([left(90, false)]);
    expect(a.tap).toHaveBeenCalledTimes(1);
    expect(a.move).not.toHaveBeenCalled();
  });
  it("moves separate displays without sharing transforms", () => {
    const { a, b, frame } = setup();
    frame([left(10), right(300)], (h) => (h.side === "Left" ? a : b));
    frame([right(240), left(40)]);
    expect(a.move).toHaveBeenCalledWith(
      expect.objectContaining({ dx: 30, hands: 1 }),
    );
    expect(b.move).toHaveBeenCalledWith(
      expect.objectContaining({ dx: -60, hands: 1 }),
    );
  });
  it("preserves a two-hand grip through ordering changes and hands off with no jump", () => {
    const { a, frame, drop } = setup();
    frame([left(50)]);
    frame([left(50), right(250)]);
    frame([
      hand("Right", 270, true, 120, 110),
      hand("Left", 30, true, 80, 110),
    ]);
    expect(a.move.mock.calls[0][0]).toMatchObject({ hands: 2, dx: 0, dy: 0 });
    expect(a.move.mock.calls[0][0].scale).toBeGreaterThan(1);
    expect(a.move.mock.calls[0][0].depth).toBeGreaterThan(0);
    expect(a.move.mock.calls[0][0].angle).toBeGreaterThan(0);
    frame([left(30, false), right(270)]);
    expect(drop).not.toHaveBeenCalled();
    frame([right(280)]);
    expect(a.move.mock.calls[1][0].dx).toBe(10);
    frame([right(280, false)]);
    expect(drop).toHaveBeenCalledTimes(1);
    expect(a.tap).not.toHaveBeenCalled();
  });
  it("does not tap or drop after camera loss or manual cancellation", () => {
    const { a, frame, g, drop } = setup();
    frame([left(55)]);
    frame([left(110)]);
    frame([]);
    frame([left(20)]);
    g.cancel();
    frame([left(20)]);
    frame([left(20, false)]);
    expect(drop).not.toHaveBeenCalled();
    expect(a.tap).not.toHaveBeenCalled();
  });
  it("avoids division by zero when hands cross", () => {
    const { a, frame } = setup();
    frame([left(80), right(80)]);
    frame([right(80), left(81)]);
    expect(a.move.mock.calls[0][0]).toMatchObject({ scale: 1, angle: 0 });
  });
  it("does not retain a removed scene", () => {
    const target = makeTarget(),
      off = registerTarget(target);
    expect(pickTarget(1, 2, null)).toBe(target);
    off();
    expect(current(target)).toBe(false);
  });
  it("bounds a model after a large motion, then preserves placement on invalid input", () => {
    const model = new Group(),
      camera = new PerspectiveCamera(39, 1.5, 0.035, 80);
    model.position.y = 1.51;
    camera.position.set(0, 2.7, 6.4);
    camera.lookAt(model.position);
    const move = (dx: number) =>
      moveProjection(
        model,
        camera,
        { width: 1200, height: 800 },
        { hands: 2, dx, dy: 0, scale: 10, angle: 0.4, depth: 0.1 },
      );
    move(3000);
    expect(model.scale.x).toBe(1.85);
    expect(model.position.x).toBeGreaterThan(0);
    expect(model.position.x).toBeLessThanOrEqual(3.2);
    const prior = model.position.clone();
    move(NaN);
    expect(model.position.equals(prior)).toBe(true);
  });
});
