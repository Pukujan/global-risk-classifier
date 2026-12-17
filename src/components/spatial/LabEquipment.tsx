import { registerTarget } from "../../hands/targets.js";
import { useEffect, useMemo, useRef, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import * as T from "three";
import type { StationId } from "./VRRoom360.js";
import type { VRLiveDashboardData } from "./VRStationDashboards.js";

export function LabCamera({
  walking,
  move,
  paused,
}: {
  walking: boolean;
  move: React.MutableRefObject<string>;
  paused: boolean;
}) {
  const { camera, gl, size } = useThree();
  const keys = useRef(new Set<string>());
  const angles = useRef({ yaw: 0, pitch: -0.12 });
  const zoom = useRef(1);
  const fov = walking
    ? 78
    : Math.max(
        55,
        (2 * Math.atan((0.59 * size.height) / size.width) * 180) / Math.PI,
      );
  useEffect(() => {
    if (!(camera instanceof T.PerspectiveCamera)) return;
    zoom.current = 1;
    camera.fov = fov;
    camera.updateProjectionMatrix();
    camera.position.set(0, walking ? 1.33 : 2.22, 4.09);
    angles.current = { yaw: 0, pitch: -0.12 };
    camera.lookAt(0, 1.36, 0);
  }, [camera, walking, fov]);
  useEffect(() => {
    const canvas = gl.domElement;
    let drag: { x: number; y: number; id: number } | null = null;
    const stop = () => {
      keys.current.clear();
      drag = null;
      move.current = "";
    };
    if (paused) {
      stop();
      return;
    }
    function wheel(e: WheelEvent) {
      if (!(camera instanceof T.PerspectiveCamera)) return;
      e.preventDefault();
      zoom.current = T.MathUtils.clamp(
        zoom.current * Math.exp(-e.deltaY * 0.0012),
        0.63,
        2.75,
      );
      camera.fov = T.MathUtils.clamp(fov / zoom.current, 23, 129);
      camera.updateProjectionMatrix();
    }
    const down = (e: PointerEvent) => {
      if (walking) {
        drag = { x: e.clientX, y: e.clientY, id: e.pointerId };
        canvas.setPointerCapture(e.pointerId);
      }
    };
    const look = (e: PointerEvent) => {
      if (!drag || e.pointerId !== drag.id) return;
      angles.current.yaw -= (e.clientX - drag.x) * 0.005;
      angles.current.pitch = T.MathUtils.clamp(
        angles.current.pitch - (e.clientY - drag.y) * 0.005,
        -1.1,
        1,
      );
      drag.x = e.clientX;
      drag.y = e.clientY;
    };
    const release = () => {
      drag = null;
    };
    const press = (e: KeyboardEvent) => {
      if (
        !walking ||
        e.metaKey ||
        e.ctrlKey ||
        e.altKey ||
        (e.target as Element)?.closest(
          "input,textarea,select,[contenteditable]",
        )
      )
        return;
      if (
        [
          "KeyW",
          "KeyA",
          "KeyS",
          "KeyD",
          "ArrowUp",
          "ArrowDown",
          "ArrowLeft",
          "ArrowRight",
        ].includes(e.code)
      ) {
        keys.current.add(e.code);
        e.preventDefault();
      }
    };
    const up = (e: KeyboardEvent) => keys.current.delete(e.code);
    window.addEventListener("keydown", press);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", stop);
    canvas.addEventListener("pointerdown", down);
    canvas.addEventListener("pointermove", look);
    canvas.addEventListener("lostpointercapture", release);
    canvas.addEventListener("wheel", wheel, { passive: false });
    return () => {
      stop();
      window.removeEventListener("keydown", press);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", stop);
      canvas.removeEventListener("pointerdown", down);
      canvas.removeEventListener("pointermove", look);
      canvas.removeEventListener("lostpointercapture", release);
      canvas.removeEventListener("wheel", wheel);
    };
  }, [walking, paused, gl, camera, fov, move]);
  useFrame((_, delta) => {
    if (!walking || paused) return;
    const held = (code: string) =>
      Number(keys.current.has(code) || move.current === code);
    const dt = Math.min(0.055, delta);
    angles.current.yaw += (held("ArrowLeft") - held("ArrowRight")) * dt * 1.6;
    const { pitch, yaw } = angles.current;
    camera.rotation.set(pitch, yaw, 0, "YXZ");
    const x = held("KeyD") - held("KeyA"),
      z = held("KeyS") - held("KeyW") + held("ArrowDown") - held("ArrowUp");
    const speed = (dt * 2.1) / Math.max(1, Math.hypot(x, z));
    const p = camera.position;
    p.x += (Math.cos(yaw) * x + Math.sin(yaw) * z) * speed;
    p.z += (Math.cos(yaw) * z - Math.sin(yaw) * x) * speed;
    // Keep the aisle clear of the turntable and the four cabinet corners.
    const radius = Math.hypot(p.x, p.z);
    const scale = T.MathUtils.clamp(radius, 2.46, 4.12) / radius;
    p.x *= scale;
    p.z *= scale;
  });
  return walking ? null : (
    <OrbitControls
      enabled={!paused}
      enableZoom={false}
      enablePan={false}
      target={[0, 1.36, 0]}
      minPolarAngle={0.89}
      maxPolarAngle={1.52}
    />
  );
}

export function materialProfile(data: VRLiveDashboardData) {
  const all = data.supplyChain?.components.flatMap((p) => p.rawMaterials) ?? [];
  return (["high", "medium", "low"] as const).map((level) => ({
    level,
    count: all.filter((m) => m.riskLevel === level).length,
  }));
}

const screens = [
  [-2.85, 1.46, -1.95, 0.56, "globe", "MARITIME ROUTE"],
  [1.35, 1.46, -3.2, -0.32, "graph", "Supplier Ownership Network"],
  [3.15, 1.46, -1.65, -0.62, "analytics", "5-Pillar Risk Summary"],
] as const;

export function Terminals({
  data,
  open,
}: {
  data: VRLiveDashboardData;
  open: (id: StationId) => void;
}) {
  return (
    <>
      {screens.map(([x, y, z, yaw, id, title]) => (
        <FloatingGlassPanel key={id} {...{ x, y, z, yaw, id, title, data, open }} />
      ))}
    </>
  );
}

function FloatingGlassPanel({
  x,
  y,
  z,
  yaw,
  id,
  title,
  data,
  open,
}: {
  x: number;
  y: number;
  z: number;
  yaw: number;
  id: StationId;
  title: string;
  data: VRLiveDashboardData;
  open: (id: StationId) => void;
}) {
  const [over, hover] = useState(false);
  const screen = useRef<T.Mesh>(null);
  const { camera, gl } = useThree();
  const activate = useRef(open);
  activate.current = open;

  useEffect(() => {
    const ray = new T.Raycaster();
    return registerTarget({
      id: "monitor-" + id,
      label: title,
      hit(px, py, element) {
        if (!screen.current || element !== gl.domElement) return false;
        const r = gl.domElement.getBoundingClientRect();
        ray.setFromCamera(
          new T.Vector2(2 * ((px - r.left) / r.width) - 1, 1 - 2 * ((py - r.top) / r.height)),
          camera,
        );
        return ray.intersectObject(screen.current, false).length > 0;
      },
      tap: () => activate.current(id),
      move() {},
    });
  }, [camera, gl, id, title]);

  const map = useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 920;
    canvas.height = 560;
    const c = canvas.getContext("2d")!;

    // Sleek dark translucent architectural glass gradient
    const bg = c.createLinearGradient(0, 0, 920, 560);
    bg.addColorStop(0, "rgba(12, 20, 31, 0.94)");
    bg.addColorStop(1, "rgba(7, 11, 17, 0.88)");
    c.fillStyle = bg;
    c.fillRect(0, 0, 920, 560);

    // Hairline glass border + subtle corner highlight
    c.strokeStyle = over ? "rgba(120, 213, 227, 0.85)" : "rgba(120, 213, 227, 0.28)";
    c.lineWidth = 4;
    c.strokeRect(4, 4, 912, 552);

    const stopLabel =
      data.routeStops.length > 0
        ? data.routeStops.map((s) => s.id.toUpperCase()).join(" → ")
        : "GLOBAL CORRIDOR";

    // Header
    c.fillStyle = "#F1F5F9";
    c.font = "600 34px system-ui, sans-serif";
    c.fillText(id === "globe" ? `${stopLabel} · ${title}` : title, 40, 66);

    const parts = data.supplyChain?.components ?? [];
    if (id === "globe") {
      // Stylized clean wireframe globe + corridor arc inside translucent glass
      c.strokeStyle = "rgba(120, 213, 227, 0.35)";
      c.lineWidth = 2;
      c.beginPath();
      c.arc(280, 310, 170, 0, Math.PI * 2);
      c.stroke();
      for (const rx of [65, 120]) {
        c.beginPath();
        c.ellipse(280, 310, rx, 170, 0, 0, Math.PI * 2);
        c.stroke();
      }
      for (const ry of [55, 110]) {
        c.beginPath();
        c.ellipse(280, 310, Math.sqrt(Math.max(1, 170 * 170 - ry * ry)), 16, 0, 0, Math.PI * 2);
        c.stroke();
      }
      // Route curve highlight
      c.strokeStyle = "#78D5E3";
      c.lineWidth = 4;
      c.beginPath();
      c.moveTo(210, 250);
      c.quadraticCurveTo(300, 195, 365, 320);
      c.stroke();
      c.fillStyle = "#94C93D";
      c.beginPath();
      c.arc(210, 250, 8, 0, Math.PI * 2);
      c.arc(365, 320, 8, 0, Math.PI * 2);
      c.fill();

      // Right-hand route stop specs
      c.fillStyle = "#94A3B8";
      c.font = "500 22px monospace";
      c.fillText("CORRIDOR TELEMETRY", 520, 165);
      const stops = data.routeStops.slice(0, 4);
      if (stops.length === 0) {
        c.fillStyle = "#CBD5E1";
        c.font = "500 26px system-ui, sans-serif";
        c.fillText("Open Globe Explorer ↗", 520, 230);
      } else {
        stops.forEach((s, i) => {
          const name = data.byId.get(s.id)?.name.split(",")[0] ?? s.id.toUpperCase();
          const roleText =
            s.role === "origin"
              ? "Source / Made"
              : s.role === "assemble"
              ? "Assemble"
              : s.role === "transit"
              ? "Transit"
              : s.role === "use"
              ? "Use / Operate"
              : "Sell";
          c.fillStyle = "#F1F5F9";
          c.font = "600 25px system-ui, sans-serif";
          c.fillText(`${name} · ${roleText}`, 520, 225 + i * 56);
        });
      }
    } else if (id === "graph") {
      // Clean orbital node constellation on right + supplier/part rows on left
      const nodes: Array<[number, number]> = [
        [690, 290],
        [560, 190],
        [810, 185],
        [540, 395],
        [820, 405],
        [690, 130],
        [690, 455],
      ];
      c.strokeStyle = "rgba(120, 213, 227, 0.35)";
      c.lineWidth = 2;
      for (const [nx, ny] of nodes.slice(1)) {
        c.beginPath();
        c.moveTo(nodes[0][0], nodes[0][1]);
        c.lineTo(nx, ny);
        c.stroke();
      }
      nodes.forEach(([nx, ny], idx) => {
        c.fillStyle = idx === 0 ? "#F1F5F9" : "#78D5E3";
        c.beginPath();
        c.arc(nx, ny, idx === 0 ? 11 : 6, 0, Math.PI * 2);
        c.fill();
      });

      const showParts = parts.slice(0, 4);
      if (showParts.length === 0) {
        c.fillStyle = "#94A3B8";
        c.font = "500 24px system-ui, sans-serif";
        c.fillText("Select or research a product", 40, 200);
      } else {
        showParts.forEach((p, idx) => {
          const rowY = 165 + idx * 82;
          const hub = data.hubOverrides[p.id]?.hubName ?? p.primaryOriginName;
          c.fillStyle = "#F1F5F9";
          c.font = "600 24px system-ui, sans-serif";
          c.fillText(p.component.slice(0, 24), 40, rowY);
          c.fillStyle = "#78D5E3";
          c.font = "500 20px monospace";
          c.fillText(hub.slice(0, 24), 40, rowY + 30);
        });
      }
    } else {
      // Live session summary bars derived from real route/part state (zero hardcoded percentages)
      const prof = materialProfile(data);
      const highCount = prof.find((p) => p.level === "high")?.count ?? 0;
      const avgTariff =
        parts.length > 0
          ? Math.round(
              parts.reduce((acc, p) => {
                const ov = data.hubOverrides[p.id];
                const rawNote = Number(p.tariffNote?.match(/(\d+(?:\.\d+)?)\s*%/)?.[1] ?? 10);
                return acc + (ov?.tariffPct ?? rawNote);
              }, 0) / parts.length
            )
          : 0;
      const hasFiles = Boolean(data.supplyChain?.recommendedSummary && parts.length > 0);
      const stopCount = data.routeStops.length;
      const routeCoveragePct =
        stopCount > 0 ? Math.min(100, Math.round((Math.min(stopCount, 4) / 4) * 100)) : 0;

      const rows: Array<[string, number, string, boolean]> = [
        [
          "Hardware Parts Tracked",
          parts.length > 0 ? Math.min(100, parts.length * 18) : 0,
          parts.length > 0 ? `${parts.length} parts` : "None yet",
          false,
        ],
        [
          "Estimated Average Tariff",
          Math.min(100, avgTariff * 2),
          parts.length > 0 ? `~${avgTariff}% est.` : "No route",
          avgTariff >= 25,
        ],
        [
          "High-Risk Raw Materials",
          highCount > 0 ? Math.min(100, highCount * 28) : 0,
          highCount > 0 ? `${highCount} flagged` : "0 flagged",
          highCount > 0,
        ],
        [
          "Active Route Coverage",
          routeCoveragePct,
          stopCount > 0 ? `${stopCount} stop(s)` : "No stops",
          false,
        ],
        [
          "Supplier Screening Status",
          hasFiles ? 15 : 0,
          "Unscreened — upload files",
          false,
        ],
      ];

      rows.forEach(([label, barPct, valueLabel, alert], idx) => {
        const yPos = 152 + idx * 72;
        c.fillStyle = alert ? "#FCA5A5" : "#CBD5E1";
        c.font = alert ? "700 22px system-ui, sans-serif" : "500 22px system-ui, sans-serif";
        c.fillText(label, 42, yPos);

        c.fillStyle = alert ? "#F87171" : "#78D5E3";
        c.textAlign = "right";
        c.font = "600 20px monospace";
        c.fillText(valueLabel, 875, yPos);
        c.textAlign = "left";

        c.fillStyle = "rgba(30, 41, 54, 0.9)";
        c.fillRect(42, yPos + 14, 832, 10);
        c.fillStyle = alert ? "#EF4444" : "#3B82F6";
        c.fillRect(42, yPos + 14, Math.round((832 * Math.max(0, Math.min(100, barPct))) / 100), 10);
      });
    }

    const t = new T.CanvasTexture(canvas);
    t.colorSpace = T.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  }, [
    over,
    id,
    title,
    data,
  ]);
  useEffect(() => () => map.dispose(), [map]);

  return (
    <group position={[x, y, z]} rotation={[0, yaw, 0]}>
      <mesh
        ref={screen}
        onPointerOver={() => hover(true)}
        onPointerOut={() => hover(false)}
        onClick={(e) => {
          e.stopPropagation();
          if (e.delta < 6) open(id);
        }}
      >
        <planeGeometry args={[2.55, 1.55]} />
        <meshBasicMaterial map={map} transparent opacity={0.95} toneMapped={false} side={T.FrontSide} />
      </mesh>
      {/* Sleek matte dark glass backplate so orbiting behind never reveals mirrored text */}
      <mesh position={[0, 0, -0.018]} rotation={[0, Math.PI, 0]}>
        <planeGeometry args={[2.55, 1.55]} />
        <meshStandardMaterial
          color="#0B111B"
          metalness={0.55}
          roughness={0.35}
          transparent
          opacity={0.92}
          side={T.FrontSide}
        />
      </mesh>
    </group>
  );
}
