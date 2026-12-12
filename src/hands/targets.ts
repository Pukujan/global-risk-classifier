import type { Hand } from "./tracking.js";

export type Manipulation = {
  dx: number;
  dy: number;
  scale: number;
  angle: number;
  depth: number;
  hands: 1 | 2;
};
export interface HandTarget {
  id: string;
  label: string;
  hit(x: number, y: number, element: Element | null): boolean;
  move(delta: Manipulation): void;
  tap?(): void;
  reset?(): void;
  drop?(x: number, y: number): void;
  getPart?(): string | null;
}

// Only live view adapters, never session data or camera frames.
const targets = new Set<HandTarget>();
export function registerTarget(target: HandTarget): () => void {
  targets.add(target);
  return () => {
    targets.delete(target);
  };
}
export function resetTargets() {
  targets.forEach((t) => t.reset?.());
}
export function pickTarget(x: number, y: number, el: Element | null) {
  return [...targets].reverse().find((t) => t.hit(x, y, el));
}
export function current(t: HandTarget) {
  return targets.has(t);
}

type Side = Hand["side"];
type Grip = {
  start: Hand;
  last: Hand;
  target: HandTarget;
  moved: boolean;
  part: string | null;
};
const dist = (a: Hand, b: Hand) => Math.hypot(a.x - b.x, a.y - b.y);
const angle = (a: Hand, b: Hand) => Math.atan2(b.y - a.y, b.x - a.x);
const depth = (a: Hand, b: Hand) =>
  Math.log(Math.max(1, b.size) / Math.max(1, a.size));
const limit = (n: number, max: number) => Math.min(max, Math.max(-max, n));

// Capture at pinch start. Sharing a target changes the reference frame, so
// never apply a one-hand delta on a frame where ownership just changed.
export class Grips {
  readonly held = new Map<Side, Grip>();
  private closed = new Set<Side>();
  cancel() {
    this.held.clear();
  }
  update(
    hands: Hand[],
    pick: (hand: Hand) => HandTarget | undefined,
    valid: (target: HandTarget) => boolean,
    dropped: (part: string, hand: Hand) => void,
  ) {
    const next = new Map(hands.map((h) => [h.side, h]));
    const changed = new Set<HandTarget>();
    for (const hand of hands) {
      if (!hand.pinched || this.closed.has(hand.side)) continue;
      const target = pick(hand);
      if (!target) continue;
      changed.add(target);
      const other = [...this.held.values()].find((g) => g.target === target);
      if (other) other.moved = true;
      this.held.set(hand.side, {
        start: hand,
        last: hand,
        target,
        moved: !!other,
        part: other?.part ?? target.getPart?.() ?? null,
      });
    }
    this.closed = new Set(hands.filter((h) => h.pinched).map((h) => h.side));
    for (const [side, g] of this.held) {
      const hand = next.get(side);
      if (hand?.pinched && valid(g.target)) continue;
      this.held.delete(side);
      changed.add(g.target);
      if (
        !hand ||
        !valid(g.target) ||
        [...this.held.values()].some((v) => v.target === g.target)
      )
        continue;
      if (!g.moved && dist(hand, g.start) < 32) g.target.tap?.();
      else if (g.moved) {
        g.target.drop?.(hand.x, hand.y);
        if (g.part) dropped(g.part, hand);
      }
    }
    const groups = new Map<HandTarget, Grip[]>();
    for (const g of this.held.values()) {
      const group = groups.get(g.target) ?? [];
      group.push(g);
      groups.set(g.target, group);
    }
    for (const [target, [a, b]] of groups) {
      const x = next.get(a.last.side)!;
      const y = b && next.get(b.last.side)!;
      if (!changed.has(target)) {
        if (b && y) {
          const gap = dist(x, y),
            prev = dist(a.last, b.last);
          const turn = angle(x, y) - angle(a.last, b.last);
          const separated = Math.min(gap, prev) > 48;
          target.move({
            dx: (x.x + y.x - a.last.x - b.last.x) / 2,
            dy: (x.y + y.y - a.last.y - b.last.y) / 2,
            scale: separated ? Math.exp(limit(Math.log(gap / prev), 0.18)) : 1,
            angle: separated
              ? limit(Math.atan2(Math.sin(turn), Math.cos(turn)), 0.22)
              : 0,
            depth: limit((depth(a.last, x) + depth(b.last, y)) / 2, 0.12),
            hands: 2,
          });
        } else {
          if (dist(x, a.start) > 18 || Math.abs(depth(a.start, x)) > 0.18)
            a.moved = true;
          if (a.moved)
            target.move({
              dx: x.x - a.last.x,
              dy: x.y - a.last.y,
              scale: 1,
              angle: 0,
              depth: limit(depth(a.last, x), 0.12),
              hands: 1,
            });
        }
      }
      a.last = x;
      if (b && y) b.last = y;
    }
  }
}
