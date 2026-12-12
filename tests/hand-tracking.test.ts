import { describe, expect, it } from "vitest";
import { HandTracker } from "../src/hands/tracking.js";
import type { Detection } from "../src/hands/camera.js";

// Synthetic landmark vectors only. No camera, model downloads or research data.
function pose(
  side: Detection["side"],
  x: number,
  gap: number,
  aspect = 1,
  size = 0.12,
): Detection {
  const points = Array.from({ length: 21 }, () => ({ x, y: 0.5, z: 0 }));
  points[0].y += 2 * size;
  points[9].y += size;
  points[4].x += (gap * size) / aspect;
  return { side, points, aspect };
}

function run() {
  const tracker = new HandTracker();
  let t = 0;
  return (...detections: Detection[]) =>
    tracker.update(detections, 1200, 800, (t += 40));
}

describe("Desktop hand tracking", () => {
  it("mirrors a fingertip, preserves aspect, and calibrates reach within the viewport", () => {
    const d = pose("Right", 0.3, 1, 16 / 9);
    const get = (reach: number) =>
      new HandTracker().update([d], 1200, 800, 0, reach)[0];
    const hand = get(1);
    expect(hand.side).toBe("Right");
    expect(hand.x).toBeGreaterThan(600);
    expect(hand.points[8]).toEqual({ x: hand.x, y: hand.y });
    expect(hand.x - hand.points[4].x).toBeCloseTo(hand.size);
    expect(get(1.4).x).toBeGreaterThan(hand.x);
    expect(get(2).x).toBe(1199);
  });

  it("requires opening before arming and filters single-frame clicks and releases", () => {
    const update = run();
    const pinch = (gap: number) => update(pose("Left", 0.65, gap))[0].pinched;
    const gaps = [0.1, 0.1, 0.9, 0.2, 0.45, 0.2, 0.2, 0.42, 0.8, 0.4, 0.8, 0.8];
    expect(gaps.map(pinch)).toEqual([
      false,
      false,
      false,
      false,
      false,
      false,
      true,
      true,
      true,
      true,
      true,
      false,
    ]);
  });

  it("keeps independent captures through changes of detector order and a label glitch", () => {
    const update = run();
    const left = pose("Left", 0.8, 0.1);
    const right = pose("Right", 0.2, 0.82);
    update(right, pose("Left", 0.8, 0.91));
    update(left, right);
    const hands = update(right, left);
    expect(hands.map((h) => h.pinched)).toEqual([true, false]);
    const mislabeled = update(
      { ...right, side: "Left" },
      { ...left, side: "Right" },
    );
    expect(mislabeled.map((h) => [h.side, h.pinched, h.x])).toEqual(
      hands.map((h) => [h.side, h.pinched, h.x]),
    );
    expect(update(right).map((h) => h.side)).toEqual(["Left", "Right"]);
    update(right);
    expect(update(right).map((h) => h.side)).toEqual(["Right"]);
  });

  it("freezes briefly, cancels on loss, and ignores returning closed hands", () => {
    const update = run();
    const close = pose("Left", 0.5, 0.12);
    update(pose("Left", 0.5, 0.9));
    update(close);
    expect(update(close)[0].pinched).toBe(true);
    expect(update()[0].pinched).toBe(true);
    expect(update(close)[0].pinched).toBe(true);
    update();
    update();
    expect(update()).toEqual([]);
    update(close);
    expect(update(close)[0].pinched).toBe(false);
  });

  it("adapts to camera aspect and distance while smoothing jitter", () => {
    for (const aspect of [1, 4 / 3, 16 / 9]) {
      for (const size of [0.06, 0.18]) {
        const update = run();
        const start = update(pose("Right", 0.5, 1, aspect, size))[0];
        const close = pose("Right", 0.495, 0.25, aspect, size);
        const second = update(close)[0];
        expect(second.x - start.x).toBeGreaterThan(0);
        expect(second.x - start.x).toBeLessThan(0.005 * 1.45 * 1200);
        expect(update(close)[0].pinched).toBe(true);
      }
    }
  });

  it("rejects malformed poses and cancels stale input after a long camera stall", () => {
    const tracker = new HandTracker();
    const open = pose("Left", 0.5, 0.9);
    const close = pose("Left", 0.5, 0.2);
    expect(
      tracker.update(
        [{ ...open, points: [] }, pose("Right", NaN, 0)],
        1200,
        800,
        0,
      ),
    ).toEqual([]);
    tracker.update([open], 1200, 800, 20);
    tracker.update([close], 1200, 800, 65);
    expect(tracker.update([close], 1200, 800, 110)[0].pinched).toBe(true);
    expect(tracker.update([open], 1200, 800, 600)).toEqual([]);
  });
});
