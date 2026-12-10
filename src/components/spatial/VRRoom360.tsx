import { useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Float, Grid, Html, Line, OrbitControls, Stars } from "@react-three/drei";
import * as THREE from "three";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";
import {
  Activity,
  ArrowUp,
  Box,
  Compass,
  FolderOpen,
  Globe,
  MessageSquare,
  Network,
  RotateCcw,
} from "lucide-react";
import type { SpatialWorkspace } from "../../state/appMachine.js";
import type { GyroState } from "./useGyroscope.js";
import type { CockpitPreviewStats } from "./SpatialCockpit.js";
import { DRAGGABLE_HUBS } from "./hubCatalog.js";

export type StationId =
  | "globe"
  | "blueprint"
  | "graph"
  | "analytics"
  | "chat"
  | "projects";

interface StationSpec {
  id: StationId;
  label: string;
  yawDeg: number; // 0 = front (-Z), +90 = right (+X), -90 = left (-X), 180 = behind (+Z)
  pitchDeg: number; // + = up overhead, - = down
  radius: number;
  accent: string;
}

const STATIONS: StationSpec[] = [
  { id: "globe", label: "Globe", yawDeg: 0, pitchDeg: 0, radius: 6.4, accent: "#00F59B" },
  { id: "blueprint", label: "Blueprint", yawDeg: 64, pitchDeg: -2, radius: 6.4, accent: "#38BDF8" },
  { id: "graph", label: "3D Graph", yawDeg: 46, pitchDeg: 28, radius: 6.5, accent: "#7DD3FC" },
  { id: "analytics", label: "Analytics", yawDeg: 0, pitchDeg: 38, radius: 6.2, accent: "#F59E0B" },
  { id: "chat", label: "Chat", yawDeg: -64, pitchDeg: -2, radius: 6.4, accent: "#00F59B" },
  { id: "projects", label: "Projects", yawDeg: 180, pitchDeg: 0, radius: 6.4, accent: "#38BDF8" },
];

function sphericalToCartesian(
  yawDeg: number,
  pitchDeg: number,
  radius: number
): [number, number, number] {
  const yaw = THREE.MathUtils.degToRad(yawDeg);
  const pitch = THREE.MathUtils.degToRad(pitchDeg);
  const cosP = Math.cos(pitch);
  const x = Math.sin(yaw) * cosP * radius;
  const y = Math.sin(pitch) * radius;
  const z = -Math.cos(yaw) * cosP * radius;
  return [x, y, z];
}

function lookAtOriginRotation(pos: [number, number, number]): [number, number, number] {
  const dummy = new THREE.Object3D();
  dummy.position.set(pos[0], pos[1], pos[2]);
  dummy.lookAt(0, 0, 0);
  return [dummy.rotation.x, dummy.rotation.y, dummy.rotation.z];
}

function MiniHologramProp({
  kind,
  color,
}: {
  kind: StationId;
  color: string;
}) {
  const ref = useRef<THREE.Group>(null);
  useFrame((_, delta) => {
    if (!ref.current) return;
    ref.current.rotation.y += delta * 0.55;
    if (kind === "graph" || kind === "blueprint") {
      ref.current.rotation.x += delta * 0.22;
    }
  });

  if (kind === "globe") {
    return (
      <Float speed={1.8} rotationIntensity={0.2} floatIntensity={0.35}>
        <group ref={ref} position={[0, 1.55, 0.2]}>
          <mesh>
            <icosahedronGeometry args={[0.46, 2]} />
            <meshBasicMaterial color={color} wireframe transparent opacity={0.62} />
          </mesh>
          <mesh rotation={[Math.PI / 2.4, 0.2, 0]}>
            <torusGeometry args={[0.66, 0.014, 8, 48]} />
            <meshBasicMaterial color="#38BDF8" transparent opacity={0.65} />
          </mesh>
        </group>
      </Float>
    );
  }

  if (kind === "blueprint") {
    return (
      <Float speed={1.6} rotationIntensity={0.25} floatIntensity={0.3}>
        <group ref={ref} position={[0, 1.5, 0.2]}>
          <mesh position={[0, 0.16, 0]}>
            <boxGeometry args={[0.65, 0.18, 0.45]} />
            <meshBasicMaterial color={color} wireframe transparent opacity={0.7} />
          </mesh>
          <mesh position={[0, -0.18, 0]}>
            <cylinderGeometry args={[0.28, 0.28, 0.16, 14]} />
            <meshBasicMaterial color="#00F59B" wireframe transparent opacity={0.65} />
          </mesh>
        </group>
      </Float>
    );
  }

  if (kind === "graph") {
    return (
      <Float speed={2.0} rotationIntensity={0.3} floatIntensity={0.35}>
        <group ref={ref} position={[0, 1.38, 0.2]}>
          <mesh>
            <octahedronGeometry args={[0.24, 0]} />
            <meshBasicMaterial color="#EBF4FA" wireframe />
          </mesh>
          {[
            [0.52, 0.14, 0],
            [-0.48, -0.16, 0.22],
            [0.08, 0.35, -0.42],
          ].map((p, idx) => (
            <mesh key={idx} position={p as [number, number, number]}>
              <icosahedronGeometry args={[0.1, 1]} />
              <meshBasicMaterial
                color={idx === 0 ? "#00F59B" : idx === 1 ? "#F59E0B" : "#38BDF8"}
              />
            </mesh>
          ))}
        </group>
      </Float>
    );
  }

  return null;
}

function DomeEnvironment() {
  const meridianPoints = useMemo(() => {
    const arcs: Array<Array<[number, number, number]>> = [];
    for (let deg = 0; deg < 360; deg += 45) {
      const pts: Array<[number, number, number]> = [];
      for (let p = -36; p <= 84; p += 10) {
        pts.push(sphericalToCartesian(deg, p, 10.6));
      }
      arcs.push(pts);
    }
    return arcs;
  }, []);

  const horizonRing = useMemo(() => {
    const pts: Array<[number, number, number]> = [];
    for (let deg = 0; deg <= 360; deg += 6) {
      pts.push(sphericalToCartesian(deg, -18, 9.8));
    }
    return pts;
  }, []);

  const zenithRing = useMemo(() => {
    const pts: Array<[number, number, number]> = [];
    for (let deg = 0; deg <= 360; deg += 8) {
      pts.push(sphericalToCartesian(deg, 54, 9.6));
    }
    return pts;
  }, []);

  return (
    <group>
      <Stars
        radius={28}
        depth={24}
        count={1300}
        factor={2.4}
        saturation={0.35}
        fade
        speed={0.45}
      />

      {/* Full 360-degree Geodesic VR Dome surrounding the viewer */}
      <mesh>
        <sphereGeometry args={[13.5, 32, 18]} />
        <meshBasicMaterial
          color="#1D4E72"
          wireframe
          side={THREE.BackSide}
          transparent
          opacity={0.14}
        />
      </mesh>

      {/* Meridian Ribs & Horizon / Overhead Compass Rings */}
      {meridianPoints.map((pts, idx) => (
        <Line
          key={idx}
          points={pts}
          color="#38BDF8"
          transparent
          opacity={0.16}
          lineWidth={1}
        />
      ))}
      <Line
        points={horizonRing}
        color="#00F59B"
        transparent
        opacity={0.26}
        lineWidth={1.2}
      />
      <Line
        points={zenithRing}
        color="#F59E0B"
        transparent
        opacity={0.22}
        lineWidth={1}
      />

      {/* Holographic VR Floor Grid */}
      <Grid
        position={[0, -3.4, 0]}
        args={[26, 26]}
        cellSize={1.1}
        cellThickness={0.55}
        cellColor="#1E3A54"
        sectionSize={4.4}
        sectionThickness={1.0}
        sectionColor="#00F59B"
        fadeDistance={16}
        fadeStrength={1.6}
        infiniteGrid
      />

      {/* Floor Center Telemetry Rings under your feet */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -3.38, 0]}>
        <ringGeometry args={[1.6, 1.66, 64]} />
        <meshBasicMaterial color="#00F59B" transparent opacity={0.45} side={THREE.DoubleSide} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -3.38, 0]}>
        <ringGeometry args={[3.2, 3.25, 64]} />
        <meshBasicMaterial color="#38BDF8" transparent opacity={0.28} side={THREE.DoubleSide} />
      </mesh>
    </group>
  );
}

function VRFirstPersonRig({
  gyroRef,
  gyroEnabled,
  lookTargetRef,
  headingElRef,
}: {
  gyroRef: React.MutableRefObject<GyroState>;
  gyroEnabled: boolean;
  lookTargetRef: React.MutableRefObject<{ yawDeg: number; pitchDeg: number } | null>;
  headingElRef: React.RefObject<HTMLSpanElement>;
}) {
  const controlsRef = useRef<OrbitControlsImpl | null>(null);
  const { camera, gl } = useThree();
  const desiredPosRef = useRef(new THREE.Vector3());
  const prevGyroRef = useRef({ x: 0, y: 0 });
  const targetFovRef = useRef(66);

  // Start inside the center looking straight ahead toward Globe (0 deg, -Z)
  useEffect(() => {
    camera.position.set(0, 0, 0.08);
    if (camera instanceof THREE.PerspectiveCamera) {
      camera.fov = 66;
      camera.updateProjectionMatrix();
    }
    const ctrl = controlsRef.current;
    if (ctrl) {
      ctrl.target.set(0, 0, 0);
      ctrl.update();
    }
  }, [camera]);

  // Smooth scroll / pinch FOV zoom in 360 space
  useEffect(() => {
    const dom = gl.domElement;
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey && e.altKey) return;
      e.preventDefault();
      targetFovRef.current = THREE.MathUtils.clamp(
        targetFovRef.current + e.deltaY * 0.035,
        40,
        84
      );
    };
    dom.addEventListener("wheel", onWheel, { passive: false });
    return () => dom.removeEventListener("wheel", onWheel);
  }, [gl]);

  useFrame(() => {
    const ctrl = controlsRef.current;
    if (!ctrl) return;

    // Smooth FOV zoom interpolation
    if (camera instanceof THREE.PerspectiveCamera) {
      if (Math.abs(camera.fov - targetFovRef.current) > 0.05) {
        camera.fov += (targetFovRef.current - camera.fov) * 0.12;
        camera.updateProjectionMatrix();
      }
    }

    // Smoothly turn 360 camera when user selects a compass beacon
    if (lookTargetRef.current) {
      const { yawDeg, pitchDeg } = lookTargetRef.current;
      // Put camera on opposite tiny point of sphere around origin so it looks toward (yaw, pitch)
      const dir = sphericalToCartesian(yawDeg, pitchDeg, 1);
      desiredPosRef.current.set(-dir[0] * 0.08, -dir[1] * 0.08, -dir[2] * 0.08);
      camera.position.lerp(desiredPosRef.current, 0.12);
      if (camera.position.distanceTo(desiredPosRef.current) < 0.0025) {
        lookTargetRef.current = null;
      }
      ctrl.update();
    } else if (gyroEnabled && gyroRef.current) {
      // Subtle incremental VR head-turn from laptop mouse or phone gyroscope
      const gx = gyroRef.current.x;
      const gy = gyroRef.current.y;
      const dx = gx - prevGyroRef.current.x;
      const dy = gy - prevGyroRef.current.y;
      prevGyroRef.current.x = gx;
      prevGyroRef.current.y = gy;
      if (Math.abs(dx) > 0.0002 || Math.abs(dy) > 0.0002) {
        const offset = camera.position.clone().sub(ctrl.target);
        const sph = new THREE.Spherical().setFromVector3(offset);
        sph.theta -= dx * 0.32;
        sph.phi = THREE.MathUtils.clamp(sph.phi + dy * 0.2, 0.28, Math.PI - 0.36);
        offset.setFromSpherical(sph);
        camera.position.copy(ctrl.target).add(offset);
        ctrl.update();
      }
    }

    // Update live 360 compass heading without React re-renders
    if (headingElRef.current) {
      const lookDir = new THREE.Vector3();
      camera.getWorldDirection(lookDir);
      const deg = (Math.round(THREE.MathUtils.radToDeg(Math.atan2(lookDir.x, -lookDir.z))) + 360) % 360;
      headingElRef.current.textContent = `${deg}°`;
    }
  });

  return (
    <OrbitControls
      ref={controlsRef}
      enableZoom={false}
      enablePan={false}
      enableDamping
      dampingFactor={0.075}
      rotateSpeed={-0.62}
      minPolarAngle={0.28}
      maxPolarAngle={Math.PI - 0.36}
    />
  );
}

export function VRRoom360({
  workspace,
  stats,
  gyroRef,
  gyroEnabled,
  sessionsCount,
  onEnterWorkspace,
  onOpenChat,
  onOpenProjects,
  onQuickAsk,
  onQuickAddHub,
  onExit,
}: {
  workspace: SpatialWorkspace;
  stats: CockpitPreviewStats;
  gyroRef: React.MutableRefObject<GyroState>;
  gyroEnabled: boolean;
  sessionsCount: number;
  onEnterWorkspace: (ws: SpatialWorkspace) => void;
  onOpenChat: () => void;
  onOpenProjects: () => void;
  onQuickAsk: (question: string) => void;
  onQuickAddHub: (hubId: string) => void;
  onExit: () => void;
}) {
  const [quickPrompt, setQuickPrompt] = useState("");
  const [activeStation, setActiveStation] = useState<StationId>(workspace);
  const lookTargetRef = useRef<{ yawDeg: number; pitchDeg: number } | null>(null);
  const headingElRef = useRef<HTMLSpanElement>(null);

  const lookAtStation = (station: StationSpec) => {
    setActiveStation(station.id);
    lookTargetRef.current = {
      yawDeg: station.yawDeg,
      pitchDeg: station.pitchDeg,
    };
  };

  return (
    <div
      data-vr-overview="true"
      className="fixed inset-0 z-30 bg-[#03070B] pt-[54px] overflow-hidden select-none fade-slide-in"
    >
      <Canvas
        dpr={[1, 1.75]}
        gl={{ antialias: true, powerPreference: "high-performance" }}
        camera={{ position: [0, 0, 0.08], fov: 66, near: 0.02, far: 120 }}
      >
        <color attach="background" args={["#03070B"]} />
        <fog attach="fog" args={["#03070B", 11, 30]} />

        <DomeEnvironment />
        <VRFirstPersonRig
          gyroRef={gyroRef}
          gyroEnabled={gyroEnabled}
          lookTargetRef={lookTargetRef}
          headingElRef={headingElRef}
        />

        {/* 6 Real Interactive 3D Screens Mounted 360° Around the Viewer */}
        {STATIONS.map((st) => {
          const pos = sphericalToCartesian(st.yawDeg, st.pitchDeg, st.radius);
          const rot = lookAtOriginRotation(pos);
          const isCurrent = workspace === st.id || activeStation === st.id;

          return (
            <group key={st.id} position={pos} rotation={rot}>
              {/* 3D Glowing Frame Bezel & Tether Line down to Floor Grid */}
              <mesh position={[0, 0, -0.06]}>
                <planeGeometry args={[3.4, 2.25]} />
                <meshBasicMaterial
                  color={st.accent}
                  wireframe
                  transparent
                  opacity={isCurrent ? 0.35 : 0.14}
                />
              </mesh>
              <MiniHologramProp kind={st.id} color={st.accent} />

              <Html
                transform
                distanceFactor={5.2}
                position={[0, 0, 0]}
                style={{ pointerEvents: "auto" }}
              >
                <div
                  className={`w-[320px] rounded-[14px] border backdrop-blur-xl p-4 shadow-[0_24px_65px_rgba(0,0,0,0.82)] transition-all ${
                    isCurrent
                      ? "border-[#00F59B]/75 bg-[#07141F]/92"
                      : "border-[#94C5E8]/28 bg-[#07111A]/88 hover:border-[#00F59B]/60"
                  }`}
                >
                  {st.id === "globe" && (
                    <button
                      type="button"
                      onClick={() => onEnterWorkspace("globe")}
                      className="w-full text-left grid gap-3 cursor-pointer"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#00F59B]">
                          <Globe size={15} />
                          <span>3D Globe · 0° Front</span>
                        </span>
                        <span className="font-mono-code text-[10px] px-1.5 py-0.5 rounded bg-[#00F59B]/14 text-[#00F59B]">
                          Enter
                        </span>
                      </div>
                      <div className="rounded-[9px] border border-[#38BDF8]/25 bg-[#04080B]/75 p-3 text-center grid gap-1">
                        <div className="font-mono-code text-base font-semibold text-[#EBF4FA]">
                          {stats.routeLabel}
                        </div>
                        <div className="text-[11px] text-[#90A8BC]">
                          {stats.stopCount} active stops · {stats.productName}
                        </div>
                      </div>
                    </button>
                  )}

                  {st.id === "blueprint" && (
                    <button
                      type="button"
                      onClick={() => onEnterWorkspace("blueprint")}
                      className="w-full text-left grid gap-3 cursor-pointer"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#38BDF8]">
                          <Box size={15} />
                          <span>3D Blueprint · 64° Right</span>
                        </span>
                        <span className="font-mono-code text-[10px] px-1.5 py-0.5 rounded bg-[#38BDF8]/15 text-[#7DD3FC]">
                          Enter
                        </span>
                      </div>
                      <div className="text-sm font-semibold text-[#EBF4FA] truncate">
                        {stats.productName}
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div className="rounded-[8px] border border-[#38BDF8]/25 bg-[#04080B]/75 px-3 py-2">
                          <div className="font-mono-code text-lg font-semibold text-[#38BDF8]">
                            {stats.partCount}
                          </div>
                          <div className="text-[10px] text-[#90A8BC]">Parts</div>
                        </div>
                        <div className="rounded-[8px] border border-[#00F59B]/25 bg-[#04080B]/75 px-3 py-2">
                          <div className="font-mono-code text-lg font-semibold text-[#00F59B]">
                            3D
                          </div>
                          <div className="text-[10px] text-[#90A8BC]">Explode</div>
                        </div>
                      </div>
                    </button>
                  )}

                  {st.id === "graph" && (
                    <button
                      type="button"
                      onClick={() => onEnterWorkspace("graph")}
                      className="w-full text-left grid gap-3 cursor-pointer"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#7DD3FC]">
                          <Network size={15} className="text-[#00F59B]" />
                          <span>3D Graph · 46° Diag</span>
                        </span>
                        <span className="font-mono-code text-[10px] px-1.5 py-0.5 rounded bg-[#00F59B]/14 text-[#00F59B]">
                          Enter
                        </span>
                      </div>
                      <div className="rounded-[9px] border border-[#94C5E8]/20 bg-[#04080B]/75 p-3 flex items-baseline justify-between">
                        <div>
                          <div className="font-mono-code text-2xl font-semibold text-[#EBF4FA]">
                            {stats.nodeCount}
                          </div>
                          <div className="text-[11px] text-[#90A8BC]">
                            Orbital supply nodes
                          </div>
                        </div>
                        <span className="font-mono-code text-xs text-[#00F59B]">
                          Expandable
                        </span>
                      </div>
                    </button>
                  )}

                  {st.id === "analytics" && (
                    <button
                      type="button"
                      onClick={() => onEnterWorkspace("analytics")}
                      className="w-full text-left grid gap-3 cursor-pointer"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#FDE68A]">
                          <Activity size={15} className="text-[#F59E0B]" />
                          <span>Analytics · Overhead ↑</span>
                        </span>
                        <span className="font-mono-code text-[10px] px-1.5 py-0.5 rounded bg-[#F59E0B]/16 text-[#FDE68A]">
                          Enter
                        </span>
                      </div>
                      <div className="grid grid-cols-3 gap-2">
                        <div className="rounded-[8px] border border-[#00F59B]/25 bg-[#04080B]/75 px-2.5 py-2">
                          <div className="font-mono-code text-lg font-semibold text-[#00F59B]">
                            {stats.activeRules}
                          </div>
                          <div className="text-[10px] text-[#90A8BC]">Rules</div>
                        </div>
                        <div className="rounded-[8px] border border-[#F87171]/25 bg-[#04080B]/75 px-2.5 py-2">
                          <div className="font-mono-code text-lg font-semibold text-[#F87171]">
                            {stats.liveRecalls}
                          </div>
                          <div className="text-[10px] text-[#90A8BC]">Recalls</div>
                        </div>
                        <div className="rounded-[8px] border border-[#F59E0B]/25 bg-[#04080B]/75 px-2.5 py-2">
                          <div className="font-mono-code text-lg font-semibold text-[#F59E0B]">
                            {stats.upcomingCount}
                          </div>
                          <div className="text-[10px] text-[#90A8BC]">Upcoming</div>
                        </div>
                      </div>
                    </button>
                  )}

                  {st.id === "chat" && (
                    <div className="grid gap-2.5">
                      <button
                        type="button"
                        onClick={onOpenChat}
                        className="w-full flex items-center justify-between gap-2 text-left cursor-pointer"
                      >
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#00F59B]">
                          <MessageSquare size={15} />
                          <span>Research Chat · -64° Left</span>
                        </span>
                        <span className="font-mono-code text-[10px] px-1.5 py-0.5 rounded bg-[#00F59B]/14 text-[#00F59B]">
                          Open
                        </span>
                      </button>
                      <div className="text-xs font-semibold text-[#EBF4FA] truncate">
                        {stats.productName}
                      </div>
                      <p className="m-0 text-[11px] text-[#90A8BC] line-clamp-2 leading-relaxed">
                        {stats.latestChatLine}
                      </p>
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          const q = quickPrompt.trim();
                          if (!q) return;
                          setQuickPrompt("");
                          onQuickAsk(q);
                        }}
                        className="flex items-center gap-1.5 rounded-[8px] border border-[#94C5E8]/25 bg-[#04080B]/90 p-1"
                      >
                        <div className="relative flex-1 min-w-0">
                          <input
                            id="vr360-quick-ask"
                            value={quickPrompt}
                            onChange={(e) => setQuickPrompt(e.target.value)}
                            placeholder=" "
                            aria-label="Ask inside 360 room"
                            className="peer w-full bg-transparent px-2 py-1 text-xs text-[#EBF4FA] outline-none"
                          />
                          <label
                            htmlFor="vr360-quick-ask"
                            className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-xs text-[#90A8BC] transition-opacity peer-focus:opacity-0 peer-[:not(:placeholder-shown)]:opacity-0"
                          >
                            Ask anything
                          </label>
                        </div>
                        <button
                          type="submit"
                          aria-label="Send"
                          className="h-7 w-7 rounded-[6px] border border-[#00F59B]/55 bg-[#00F59B]/18 text-[#00F59B] flex items-center justify-center cursor-pointer shrink-0"
                        >
                          <ArrowUp size={13} />
                        </button>
                      </form>
                    </div>
                  )}

                  {st.id === "projects" && (
                    <div className="grid gap-2.5">
                      <button
                        type="button"
                        onClick={onOpenProjects}
                        className="w-full flex items-center justify-between gap-2 text-left cursor-pointer"
                      >
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#7DD3FC]">
                          <FolderOpen size={15} />
                          <span>Projects & Hubs · 180° Behind</span>
                        </span>
                        <span className="font-mono-code text-[10px] px-1.5 py-0.5 rounded bg-[#38BDF8]/15 text-[#7DD3FC]">
                          {sessionsCount} saved
                        </span>
                      </button>
                      <div className="flex flex-wrap gap-1.5">
                        {DRAGGABLE_HUBS.slice(0, 6).map((hub) => (
                          <button
                            key={hub.id}
                            type="button"
                            onClick={() => onQuickAddHub(hub.id)}
                            className="px-2 py-1 rounded-[6px] border border-[#94C5E8]/22 bg-[#04080B]/80 hover:border-[#00F59B]/60 text-[11px] font-medium text-[#EBF4FA] hover:text-[#00F59B] cursor-pointer"
                          >
                            + {hub.name}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </Html>
            </group>
          );
        })}
      </Canvas>

      {/* Bottom 360° VR Compass & Quick-Look Beacon Strip */}
      <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-40 max-w-[96vw] rounded-[12px] spatial-glass px-3 py-2 flex items-center gap-2 shadow-[0_18px_50px_rgba(0,0,0,0.75)]">
        <div className="inline-flex items-center gap-1.5 pr-2 border-r border-[#94C5E8]/20 shrink-0">
          <Compass size={14} className="text-[#00F59B]" />
          <span
            ref={headingElRef}
            className="font-mono-code text-xs font-semibold text-[#EBF4FA] w-9 text-center"
          >
            0°
          </span>
        </div>

        <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
          {STATIONS.map((st) => (
            <button
              key={st.id}
              type="button"
              onClick={() => lookAtStation(st)}
              className={`px-2.5 py-1 rounded-[7px] text-[11px] font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                activeStation === st.id
                  ? "bg-[#00F59B]/18 text-[#00F59B] border border-[#00F59B]/50"
                  : "text-[#90A8BC] hover:text-[#EBF4FA] border border-transparent"
              }`}
            >
              {st.label}
              {st.id === "projects" ? " 180°" : st.id === "analytics" ? " Up" : st.id === "graph" ? " 46°" : ""}
            </button>
          ))}
        </div>

        <button
          type="button"
          aria-label="Center 360 view"
          onClick={() => lookAtStation(STATIONS[0])}
          className="h-7 w-7 rounded-[7px] border border-[#94C5E8]/22 bg-[#0D1924]/80 text-[#90A8BC] hover:text-[#EBF4FA] flex items-center justify-center cursor-pointer shrink-0"
        >
          <RotateCcw size={13} />
        </button>

        <button
          type="button"
          onClick={onExit}
          className="px-2.5 py-1 rounded-[7px] border border-[#38BDF8]/40 bg-[#0C2A3E]/85 text-[#BAE6FD] hover:border-[#00F59B] text-[11px] font-semibold whitespace-nowrap cursor-pointer shrink-0"
        >
          Focus view
        </button>
      </div>
    </div>
  );
}
