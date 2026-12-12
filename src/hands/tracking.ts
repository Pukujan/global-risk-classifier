import type { Detection } from "./camera.js";

type Point = { x: number; y: number };
type Side = Detection["side"];
export type Hand = {
  side: Side;
  x: number;
  y: number;
  size: number;
  pinched: boolean;
  points: Point[];
};

const SIDES: Side[] = ["Left", "Right"];
const HOLD_MS = 110;
const CLOSE = 0.32;
const OPEN = 0.53;
const clamp = (v: number, min: number, max: number) =>
  Math.max(min, Math.min(max, v));
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const mix = (a: number, b: number, weight: number) => a + (b - a) * weight;

// Measure in camera-height units. A wide desktop must not stretch the hand
// or change the pinch threshold. Correct handedness is supplied by capture.
function measure({ side, points, aspect = 4 / 3 }: Detection) {
  if (points.length !== 21 || !Number.isFinite(aspect) || aspect <= 0)
    return null;
  const pose = points.map(({ x, y }) => ({ x: (1 - x) * aspect, y }));
  if (pose.some(({ x, y }) => !Number.isFinite(x) || !Number.isFinite(y)))
    return null;
  const size = Math.max(
    distance(pose[0], pose[9]),
    distance(pose[5], pose[17]),
  );
  if (size < 0.025) return null;
  const palm = {
    x: (pose[0].x + pose[9].x) / 2,
    y: (pose[0].y + pose[9].y) / 2,
  };
  return {
    side,
    pose,
    size,
    palm,
    aspect,
    gap: distance(pose[4], pose[8]) / size,
  };
}

type Sample = NonNullable<ReturnType<typeof measure>>;
type Track = {
  palm: Point;
  pose: Point[];
  time: number;
  size: number;
  armed: boolean;
  pending: boolean;
  hand: Hand;
};

// Compare both possible assignments. Handedness breaks close ties while
// position continuity survives reversed detector order and transient mislabels.
function cost(sample: Sample, side: Side, track?: Track) {
  const mismatch = sample.side !== side;
  if (!track) return mismatch ? 2 : 1;
  return (
    Math.min(1.6, distance(sample.palm, track.palm) / track.size) +
    (mismatch ? 0.65 : 0)
  );
}

export class HandTracker {
  private tracks = new Map<Side, Track>();

  update(
    detections: Detection[],
    width: number,
    height: number,
    timeMs: number,
    reach = 1,
  ): Hand[] {
    const samples = detections
      .map(measure)
      .filter((s): s is Sample => s !== null)
      .slice(0, 2);
    const score = (first: Side, second: Side) =>
      cost(samples[0], first, this.tracks.get(first)) +
      (samples[1] ? cost(samples[1], second, this.tracks.get(second)) : 0);
    const rightFirst =
      samples.length > 0 && score("Right", "Left") < score("Left", "Right");
    const gain = 1.45 * clamp(reach, 0.6, 2.5);
    const result: Hand[] = [];

    for (const [i, side] of SIDES.entries()) {
      const prev = this.tracks.get(side);
      const sample = samples[rightFirst ? 1 - i : i];
      const dt = prev ? timeMs - prev.time : 0;
      // Never emit an up edge on tracking loss. Omit a stale track for one
      // frame even if the camera returns after a stall, so capture is canceled.
      if (prev && (dt < 0 || dt > (sample ? 350 : HOLD_MS))) {
        this.tracks.delete(side);
        continue;
      }
      if (!sample) {
        if (prev) {
          prev.pending = false;
          result.push(prev.hand);
        }
        continue;
      }

      const { aspect, gap, palm } = sample;
      const armed = Boolean(prev?.armed) || gap >= OPEN;
      let pinched = prev?.hand.pinched ?? false;
      let pending = armed && (pinched ? gap >= OPEN : gap <= CLOSE);
      if (pending && prev?.pending) {
        pinched = !pinched;
        pending = false;
      }

      // Dampen small fingertip jitter while letting larger motions catch up.
      const motion = prev
        ? distance(sample.pose[8], prev.pose[8]) / prev.size
        : 0;
      const tau = 70 / (1 + 7 * motion);
      const blend = prev ? 1 - Math.exp(-dt / tau) : 1;
      const pose = prev
        ? sample.pose.map((p, index) => ({
            x: mix(prev.pose[index].x, p.x, blend),
            y: mix(prev.pose[index].y, p.y, blend),
          }))
        : sample.pose;
      const size = prev
        ? mix(prev.size, sample.size, 1 - Math.exp(-dt / 95))
        : sample.size;
      const tip = pose[8];
      const x = clamp(
        (0.5 + (tip.x / aspect - 0.5) * gain) * width,
        0,
        width - 1,
      );
      const y = clamp((0.5 + (tip.y - 0.5) * gain) * height, 0, height - 1);
      const points = pose.map((p) => ({
        x: x + (p.x - tip.x) * height,
        y: y + (p.y - tip.y) * height,
      }));
      const hand = { side, x, y, points, pinched, size: size * height };
      this.tracks.set(side, {
        palm,
        pose,
        hand,
        time: timeMs,
        size,
        armed,
        pending,
      });
      result.push(hand);
    }
    return result;
  }
}
