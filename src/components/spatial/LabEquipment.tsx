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
  [-1, -1, "graph", "Supply network"],
  [1, -1, "analytics", "Risk & rules"],
  [-1, 1, "chat", "Research desk"],
  [1, 1, "globe", "Route map"],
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
      {screens.map(([x, z, id, title]) => (
        <Monitor key={id} {...{ x, z, id, title, data, open }} />
      ))}
    </>
  );
}
function Monitor({
  x,
  z,
  id,
  title,
  data,
  open,
}: {
  x: number;
  z: number;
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
      id: "monitor-" + id, label: title,
      hit(x, y, element) {
        if (!screen.current || element !== gl.domElement) return false;
        const r = gl.domElement.getBoundingClientRect();
        ray.setFromCamera(new T.Vector2(2 * (x-r.left)/r.width-1, 1-2*(y-r.top)/r.height), camera);
        return ray.intersectObject(screen.current, false).length > 0;
      },
      tap: () => activate.current(id),
      move() {},
    });
  }, [camera, gl, id, title]);
  const map = useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 768;
    canvas.height = 432;
    const c = canvas.getContext("2d")!;
    const accent = id === "analytics" ? "#ffc176" : "#68edff";
    c.fillStyle = "#04121f";
    c.fillRect(0, 0, 768, 432);
    c.fillStyle = accent;
    c.font = "bold 54px system-ui";
    c.fillText(title, 36, 78);
    c.font = "36px system-ui";
    c.fillText("↗", 680, 74);
    const parts = data.supplyChain?.components ?? [];
    const rows =
      id === "analytics"
        ? materialProfile(data).map((r) => [r.level + " risk", String(r.count)])
        : id === "graph"
          ? parts.map((p) => [
              p.component,
              data.hubOverrides[p.id]?.hubName ?? p.primaryOriginName,
            ])
          : id === "globe"
            ? data.routeStops.map((s) => [
                data.byId.get(s.id)?.name ?? s.id,
                s.role,
              ])
            : data.followUps.slice(-3).map((t) => [t.userText, ""]);
    c.font = "30px monospace";
    c.fillStyle = "#9cbdd4";
    c.fillText(
      id === "analytics"
        ? "MATERIAL FLAGS"
        : id === "graph"
          ? "PART   /   ORIGIN"
          : id === "chat"
            ? "RECENT QUESTIONS"
            : "TRADE STOPS",
      38,
      139,
    );
    if (!rows.length || (id === "analytics" && !parts.length)) {
      c.fillText("Open workspace", 40, 254);
    } else
      rows.slice(0, 3).forEach(([label, value], i) => {
        const y = 219 + i * 81;
        c.fillStyle = "#e8faff";
        c.font = "38px system-ui";
        c.fillText(label.slice(0, 26), 36, y, 442);
        c.fillStyle = accent;
        c.textAlign = "right";
        c.fillText(value, 730, y, 218);
        c.textAlign = "left";
        c.fillStyle = "#184358";
        c.fillRect(38, y + 19, 692, 5);
        if (id === "analytics") {
          c.fillStyle = ["#ff886a", "#ffca69", "#50e5be"][i];
          c.fillRect(
            38,
            y + 19,
            (692 * Number(value)) /
              Math.max(
                1,
                rows.reduce((s, r) => s + Number(r[1]), 0),
              ),
            9,
          );
        }
      });
    const t = new T.CanvasTexture(canvas);
    t.colorSpace = T.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  }, [
    id,
    title,
    data.supplyChain,
    data.hubOverrides,
    data.byId,
    data.routeStops,
    data.followUps,
  ]);
  useEffect(() => () => map.dispose(), [map]);
  return (
    <group
      position={[x * 4.08, 1.69, z * 3.06]}
      rotation={[0, Math.atan2(-x * 0.26, -z), 0]}
    >
      <mesh>
        <boxGeometry args={[2.54, 1.48, 0.1]} />
        <meshStandardMaterial
          color={over ? "#50daff" : "#1f3747"}
          metalness={0.7}
        />
      </mesh>
      <mesh
        ref={screen}
        position={[0, 0, 0.057]}
        onPointerOver={() => hover(true)}
        onPointerOut={() => hover(false)}
        onClick={(e) => {
          e.stopPropagation();
          if (e.delta < 6) open(id);
        }}
      >
        <planeGeometry args={[2.43, 1.37]} />
        <meshBasicMaterial map={map} toneMapped={false} />
      </mesh>
      <mesh position={[0, -0.96, 0]}>
        <boxGeometry args={[0.15, 0.55, 0.13]} />
        <meshStandardMaterial color="#334356" />
      </mesh>
    </group>
  );
}
