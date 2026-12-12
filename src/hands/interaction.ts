import {
  Grips,
  current,
  pickTarget,
  resetTargets,
  type HandTarget,
} from "./targets.js";
import type { Hand } from "./tracking.js";

export interface Controls {
  step(direction: number): void;
  transfer(id: string, hand: Hand, depth: number, source: string): void;
  message(text: string): void;
  partLabel(id: string): string | undefined;
}
// Resolve relative navigation from the current URL or the active room display.
export function adjacentView<T extends string>(
  order: readonly T[],
  current: string | undefined,
  direction: number,
): T {
  const index = order.findIndex((id) => id === current);
  if (index < 0) return order[direction > 0 ? 0 : order.length - 1];
  return order[(index + direction + order.length) % order.length];
}

const interactive =
  "button,a[href],summary,input,textarea,select,[role='button'],[data-hand-part]";
const at = (h: Hand) => document.elementFromPoint(h.x, h.y);
const controlAt = (h: Hand) => at(h)?.closest<HTMLElement>(interactive);
const isBlocked = (el: HTMLElement) =>
  el.matches(
    ":disabled,[aria-disabled=true],input[type=file],[data-no-hands]",
  ) || /^delete\b/i.test(el.getAttribute("aria-label") || el.innerText || "");
const fingers = [
  [0, 1, 2, 3, 4],
  [0, 5, 6, 7, 8],
  [5, 9, 10, 11, 12],
  [9, 13, 14, 15, 16],
  [13, 17, 18, 19, 20, 0],
];

function paint(
  canvas: HTMLCanvasElement,
  hands: Hand[],
  grips: Grips,
  controls: Controls,
) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const ratio = Math.min(devicePixelRatio, 2);
  if (
    canvas.width !== Math.round(innerWidth * ratio) ||
    canvas.height !== Math.round(innerHeight * ratio)
  ) {
    canvas.width = Math.round(innerWidth * ratio);
    canvas.height = Math.round(innerHeight * ratio);
  }
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.clearRect(0, 0, innerWidth, innerHeight);
  const [a, b] = hands;
  if (
    b &&
    grips.held.has(a.side) &&
    grips.held.get(a.side)?.target === grips.held.get(b.side)?.target
  ) {
    ctx.strokeStyle = "#bffdf68c";
    ctx.lineWidth = 2;
    ctx.setLineDash([5, 6]);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  for (const hand of hands) {
    const { x, y, side, points, pinched } = hand;
    const held = grips.held.get(side);
    const accent = side === "Right" ? "#6dffcc" : "#93daff";
    const hover = !pinched && controlAt(hand);
    if (hover && !isBlocked(hover)) {
      const r = hover.getBoundingClientRect();
      ctx.beginPath();
      ctx.roundRect(r.left - 2, r.top - 2, r.width + 4, r.height + 4, 9);
      ctx.strokeStyle = accent;
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    ctx.lineJoin = ctx.lineCap = "round";
    ctx.strokeStyle = accent + "70";
    ctx.lineWidth = 3;
    for (const path of fingers) {
      ctx.beginPath();
      for (const i of path) ctx.lineTo(points[i].x, points[i].y);
      ctx.stroke();
    }
    ctx.fillStyle = accent + "88";
    for (const p of points) {
      ctx.beginPath();
      ctx.arc(p.x, p.y, 3, 0, 2 * Math.PI);
      ctx.fill();
    }
    ctx.beginPath();
    ctx.arc(x, y, pinched ? 8 : 14, 0, Math.PI * 2);
    ctx.fillStyle = pinched ? accent : "#061424bb";
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = accent;
    ctx.stroke();
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.arc(x, y, 3, 0, Math.PI * 2);
    ctx.fill();
    const label =
      (held?.part && controls.partLabel(held.part)) ||
      held?.target.label ||
      side;
    ctx.font = "600 12px system-ui";
    const w = Math.min(250, ctx.measureText(label).width + 20);
    const bx = Math.max(4, Math.min(innerWidth - w - 4, x + 17)),
      by = y < 48 ? y + 20 : y - 40;
    ctx.fillStyle = "#061424ef";
    ctx.beginPath();
    ctx.roundRect(bx, by, w, 24, 9);
    ctx.fill();
    ctx.fillStyle = accent;
    ctx.fillText(label, bx + 10, by + 16, w - 20);
  }
}

export class Interaction {
  private grips = new Grips();
  private hands: Hand[] = [];
  private nodes = new WeakMap<HandTarget, HTMLElement>();
  constructor(
    private canvas: HTMLCanvasElement,
    private controls: Controls,
  ) {}
  cancel() {
    this.grips.cancel();
    this.hands = [];
    paint(this.canvas, [], this.grips, this.controls);
  }
  reset() {
    this.cancel();
    resetTargets();
    window.dispatchEvent(new Event("lab-hands-reset"));
  }
  parts() {
    return [
      ...new Set(
        [...this.grips.held.values()]
          .map((g) => g.part)
          .filter((id): id is string => !!id),
      ),
    ];
  }
  click() {
    if (this.hands.length !== 1 || this.hands[0].pinched) {
      this.controls.message("Point with one open hand to click.");
      return;
    }
    this.pick(this.hands[0])?.tap?.();
  }
  private pick(h: Hand) {
    const el = at(h);
    if (!el || el.closest("[inert]")) return;
    const btn = el.closest<HTMLElement>(interactive);
    if (btn && isBlocked(btn)) return;
    // A carried label is drawn on a pointer-transparent canvas. Catch the
    // moving grip itself before picking the 3D scene behind the label.
    if (!btn) {
      for (const g of this.grips.held.values()) {
        if (
          g.part &&
          g.moved &&
          g.target.id === "dom" &&
          Math.hypot(g.last.x - h.x, g.last.y - h.y) <= 64
        )
          return g.target;
      }

      const spatial = pickTarget(h.x, h.y, el);
      if (spatial) return spatial;
    }
    const scroll = getScrollParent(el);
    const part = btn?.dataset.handPart;
    if (part) {
      const same = [...this.grips.held.values()].find(
        (g) => g.part === part && this.nodes.get(g.target) === btn,
      );
      if (same) return same.target;
    }
    let sx = 0,
      sy = 0;
    const target: HandTarget = {
      id: "dom",
      label: part ? "Carry" : btn ? "Select" : scroll ? "Scroll" : "Swipe",
      hit: () => true,
      getPart: () => part ?? null,
      tap: () => {
        if (!btn || isBlocked(btn)) return;
        if (btn.matches("textarea,input,select")) btn.focus();
        if (!btn.matches("textarea,input[type=text],select")) btn.click();
      },
      move: ({ dx, dy }) => {
        sx += dx;
        sy += dy;
        if (scroll && !part) scroll.scrollTop -= dy;
      },
      drop: () => {
        if (
          !btn &&
          !scroll &&
          Math.abs(sx) > Math.max(115, innerWidth * 0.12) &&
          Math.abs(sx) > Math.abs(sy) * 2
        )
          this.controls.step(sx < 0 ? 1 : -1);
      },
    };
    this.nodes.set(target, btn ?? scroll ?? (el as HTMLElement));
    return target;
  }
  frame(hands: Hand[]) {
    this.hands = hands;
    const held = new Map(this.grips.held);
    this.grips.update(
      hands,
      (h) => this.pick(h),
      (t) => this.nodes.get(t)?.isConnected ?? current(t),
      (id, h) => {
        const g = held.get(h.side);
        if (g)
          this.controls.transfer(
            id,
            h,
            Math.log(h.size / g.start.size),
            g.target.id,
          );
      },
    );
    paint(this.canvas, hands, this.grips, this.controls);
  }
}
function getScrollParent(el: Element) {
  for (let p: Element | null = el; p; p = p.parentElement) {
    if (
      p instanceof HTMLElement &&
      p.scrollHeight > p.clientHeight + 2 &&
      /auto|scroll/.test(getComputedStyle(p).overflowY)
    )
      return p;
  }
  return null;
}
