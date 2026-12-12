import { Html } from "@react-three/drei";
import { useThree } from "@react-three/fiber";
import { MessageCircle, X } from "lucide-react";
import { useEffect, useState } from "react";
import { MathUtils, Raycaster, Vector2, Vector3 } from "three";
import type { VRLiveDashboardData } from "../components/spatial/VRStationDashboards.js";

type Props = { data: VRLiveDashboardData; ask: (question: string) => void };
type Drop = { id: string; x: number; y: number; depth: number };
type Pin = { id: string; position: [number, number, number] };

// Remount on context changes, even if the new product reuses component IDs.
export function RoomPins({ data, ask }: Props) {
  if (
    !data.hasProduct ||
    data.supplyChain?.unavailable ||
    !data.supplyChain?.components.length
  ) {
    return null;
  }
  return (
    <PinLayer
      key={JSON.stringify([data.activeSessionId, data.productName])}
      data={data}
      ask={ask}
    />
  );
}

function PinLayer({ data, ask }: Props) {
  const camera = useThree((s) => s.camera);
  const canvas = useThree((s) => s.gl.domElement);
  const parts = data.supplyChain!.components;
  const [pins, setPins] = useState<Pin[]>([]);

  useEffect(() => {
    const reset = () => setPins([]);
    const drop = (event: Event) => {
      const detail = (event as CustomEvent<Drop>).detail;
      if (!detail || !parts.some((part) => part.id === detail.id)) return;
      const { id, x, y, depth } = detail;
      if (![x, y, depth].every(Number.isFinite)) return;
      const { left, top, width, height } = canvas.getBoundingClientRect();
      const u = x - left;
      const v = y - top;
      if (
        width <= 0 ||
        height <= 0 ||
        u < 0 ||
        u > width ||
        v < 0 ||
        v > height
      )
        return;

      // Keep the chip clear of the viewport edges and the workshop controls.
      const mx = Math.min(width / 2, 136);
      const my = Math.min(height / 2, 100);
      const ndc = new Vector2(
        (2 * MathUtils.clamp(u, mx, width - mx)) / width - 1,
        1 - (2 * MathUtils.clamp(v, my, height - my)) / height,
      );
      camera.updateWorldMatrix(true, false);
      const caster = new Raycaster();
      caster.setFromCamera(ndc, camera);
      const ray = caster.ray;
      setPins((current) => {
        const old = current.find((pin) => pin.id === id);
        const distance = old
          ? ray.origin.distanceTo(new Vector3(...old.position))
          : 3.4;
        const reach = distance * Math.exp(-MathUtils.clamp(depth, -1, 1));
        const point = ray.at(MathUtils.clamp(reach, 1.1, 6), new Vector3());
        point.clamp(new Vector3(-7, -0.8, -7), new Vector3(7, 4.7, 7));
        return [
          ...current.filter((pin) => pin.id !== id),
          { id, position: point.toArray() },
        ];
      });
    };
    window.addEventListener("lab-part-drop", drop);
    window.addEventListener("lab-hands-reset", reset);
    return () => {
      window.removeEventListener("lab-part-drop", drop);
      window.removeEventListener("lab-hands-reset", reset);
    };
  }, [camera, canvas, parts]);

  return (
    <>
      {pins.map(({ id, position }) => {
        const part = parts.find((component) => component.id === id);
        if (!part) return null;
        const name = part.component;
        return (
          <Html key={id} position={position} center zIndexRange={[20, 2]}>
            <div
              className="flex w-max max-w-[250px] items-center rounded-2xl border border-cyan-200/35 bg-[#071928]/95 p-1 text-sky-50 shadow-xl"
              onPointerDown={(event) => event.stopPropagation()}
            >
              <button
                type="button"
                data-hand-part={id}
                disabled={data.busyQuery}
                aria-label={`Ask about ${name}`}
                title={`Pinch and drag to move. Click to ask about ${name}.`}
                onClick={() =>
                  ask(
                    `Explain the role and sourcing of ${name} in ${data.productName}. Show the supporting evidence.`,
                  )
                }
                className="flex h-10 min-w-0 items-center gap-2 rounded-xl px-2 text-sm hover:bg-cyan-200/10 disabled:opacity-60"
              >
                <span className="truncate">{name}</span>
                <MessageCircle size={15} className="shrink-0 text-cyan-200" />
                <span className="text-xs text-cyan-200">Ask</span>
              </button>
              <button
                type="button"
                aria-label={`Remove ${name} from room`}
                onClick={() =>
                  setPins((current) => current.filter((pin) => pin.id !== id))
                }
                className="grid size-10 shrink-0 place-items-center rounded-xl hover:bg-sky-200/10"
              >
                <X size={16} />
              </button>
            </div>
          </Html>
        );
      })}
    </>
  );
}
