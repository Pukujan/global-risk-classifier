import { useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Float, Grid, Html, Line, OrbitControls, Stars } from "@react-three/drei";
import * as THREE from "three";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";
import {
  Activity,
  Box,
  Compass,
  FolderOpen,
  GitBranch,
  Globe,
  Maximize2,
  MessageSquare,
  Minimize2,
  Network,
  X,
} from "lucide-react";
import type { SpatialWorkspace } from "../../state/appMachine.js";
import type { GyroState } from "./useGyroscope.js";
import type { CockpitPreviewStats } from "./SpatialCockpit.js";
import {
  VRAnalyticsDashboard,
  VRBlueprintDashboard,
  VRChatDashboard,
  VRGlobeDashboard,
  VRGraphDashboard,
  VRMultiChainDashboard,
  VRProjectsDashboard,
  type VRLiveDashboardCallbacks,
  type VRLiveDashboardData,
} from "./VRStationDashboards.js";

export type StationId =
  | "globe"
  | "blueprint"
  | "multichain"
  | "graph"
  | "analytics"
  | "chat"
  | "projects";

interface StationSpec {
  id: StationId;
  label: string;
  shortLabel: string;
  yawDeg: number; // 0 = front (-Z), +90 = right (+X), -90 = left (-X), 180 = behind (+Z)
  pitchDeg: number; // + = up overhead, - = down
  restRadius: number;
  expandedRadius: number;
  accent: string;
  expandedWidthClass: string;
}

// Zero-overlap 360-degree VR Dome layout (60° symmetric separation around the horizon + 60° overhead)
// At expandedRadius=10.6 and distanceFactor=5.2, every pair of stations has >3.8 world units of clean empty space even if all 7 are open at once.
const STATIONS: StationSpec[] = [
  {
    id: "globe",
    label: "3D Globe · 0° Front",
    shortLabel: "Globe",
    yawDeg: 0,
    pitchDeg: -4,
    restRadius: 12.0,
    expandedRadius: 10.6,
    accent: "#00F59B",
    expandedWidthClass: "w-[515px]",
  },
  {
    id: "blueprint",
    label: "3D Blueprint · 60° Right",
    shortLabel: "Blueprint",
    yawDeg: 60,
    pitchDeg: 0,
    restRadius: 12.0,
    expandedRadius: 10.6,
    accent: "#38BDF8",
    expandedWidthClass: "w-[530px]",
  },
  {
    id: "multichain",
    label: "2D Multi-Chain · 120°",
    shortLabel: "2D Chain",
    yawDeg: 120,
    pitchDeg: 0,
    restRadius: 12.0,
    expandedRadius: 10.6,
    accent: "#00F59B",
    expandedWidthClass: "w-[580px]",
  },
  {
    id: "projects",
    label: "Projects & Hubs · 180°",
    shortLabel: "Projects 180°",
    yawDeg: 180,
    pitchDeg: 0,
    restRadius: 12.0,
    expandedRadius: 10.6,
    accent: "#38BDF8",
    expandedWidthClass: "w-[470px]",
  },
  {
    id: "graph",
    label: "3D Graph · -120° Back-Left",
    shortLabel: "3D Graph",
    yawDeg: -120,
    pitchDeg: 4,
    restRadius: 12.0,
    expandedRadius: 10.6,
    accent: "#7DD3FC",
    expandedWidthClass: "w-[515px]",
  },
  {
    id: "chat",
    label: "Research Chat · -60° Left",
    shortLabel: "Chat",
    yawDeg: -60,
    pitchDeg: 0,
    restRadius: 12.0,
    expandedRadius: 10.6,
    accent: "#00F59B",
    expandedWidthClass: "w-[500px]",
  },
  {
    id: "analytics",
    label: "Analytics · Overhead ↑",
    shortLabel: "Analytics Up",
    yawDeg: 0,
    pitchDeg: 56,
    restRadius: 11.8,
    expandedRadius: 10.6,
    accent: "#F59E0B",
    expandedWidthClass: "w-[530px]",
  },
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
  expanded,
}: {
  kind: StationId;
  color: string;
  expanded: boolean;
}) {
  const ref = useRef<THREE.Group>(null);
  useFrame((_, delta) => {
    if (!ref.current) return;
    ref.current.rotation.y += delta * 0.5;
    if (kind === "graph" || kind === "blueprint") {
      ref.current.rotation.x += delta * 0.2;
    }
  });

  const yPos = expanded ? 2.45 : 1.55;

  if (kind === "globe") {
    return (
      <Float speed={1.7} rotationIntensity={0.2} floatIntensity={0.3}>
        <group ref={ref} position={[0, yPos, 0.25]}>
          <mesh>
            <icosahedronGeometry args={[0.48, 2]} />
            <meshBasicMaterial color={color} wireframe transparent opacity={0.62} />
          </mesh>
          <mesh rotation={[Math.PI / 2.4, 0.2, 0]}>
            <torusGeometry args={[0.7, 0.015, 8, 48]} />
            <meshBasicMaterial color="#38BDF8" transparent opacity={0.65} />
          </mesh>
        </group>
      </Float>
    );
  }

  if (kind === "blueprint") {
    return (
      <Float speed={1.5} rotationIntensity={0.22} floatIntensity={0.28}>
        <group ref={ref} position={[0, yPos, 0.25]}>
          <mesh position={[0, 0.16, 0]}>
            <boxGeometry args={[0.68, 0.18, 0.48]} />
            <meshBasicMaterial color={color} wireframe transparent opacity={0.72} />
          </mesh>
          <mesh position={[0, -0.18, 0]}>
            <cylinderGeometry args={[0.3, 0.3, 0.16, 14]} />
            <meshBasicMaterial color="#00F59B" wireframe transparent opacity={0.66} />
          </mesh>
        </group>
      </Float>
    );
  }

  if (kind === "graph" || kind === "multichain") {
    return (
      <Float speed={1.9} rotationIntensity={0.26} floatIntensity={0.3}>
        <group ref={ref} position={[0, yPos, 0.25]}>
          <mesh>
            <octahedronGeometry args={[0.25, 0]} />
            <meshBasicMaterial color="#EBF4FA" wireframe />
          </mesh>
          {[
            [0.54, 0.14, 0],
            [-0.5, -0.16, 0.24],
            [0.1, 0.36, -0.44],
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
    for (let deg = 0; deg < 360; deg += 30) {
      const pts: Array<[number, number, number]> = [];
      for (let p = -36; p <= 84; p += 10) {
        pts.push(sphericalToCartesian(deg, p, 15.6));
      }
      arcs.push(pts);
    }
    return arcs;
  }, []);

  const horizonRing = useMemo(() => {
    const pts: Array<[number, number, number]> = [];
    for (let deg = 0; deg <= 360; deg += 5) {
      pts.push(sphericalToCartesian(deg, -18, 14.2));
    }
    return pts;
  }, []);

  const upperRing = useMemo(() => {
    const pts: Array<[number, number, number]> = [];
    for (let deg = 0; deg <= 360; deg += 6) {
      pts.push(sphericalToCartesian(deg, 52, 14.0));
    }
    return pts;
  }, []);

  return (
    <group>
      <Stars
        radius={42}
        depth={32}
        count={1600}
        factor={2.6}
        saturation={0.35}
        fade
        speed={0.4}
      />

      {/* Spacious 360-degree Geodesic VR Dome */}
      <mesh>
        <sphereGeometry args={[25, 36, 20]} />
        <meshBasicMaterial
          color="#1D4E72"
          wireframe
          side={THREE.BackSide}
          transparent
          opacity={0.14}
        />
      </mesh>

      {meridianPoints.map((pts, idx) => (
        <Line
          key={idx}
          points={pts}
          color="#38BDF8"
          transparent
          opacity={0.14}
          lineWidth={1}
        />
      ))}
      <Line
        points={horizonRing}
        color="#00F59B"
        transparent
        opacity={0.24}
        lineWidth={1.2}
      />
      <Line
        points={upperRing}
        color="#F59E0B"
        transparent
        opacity={0.2}
        lineWidth={1}
      />

      {/* Bigger Holographic VR Floor Grid */}
      <Grid
        position={[0, -4.4, 0]}
        args={[44, 44]}
        cellSize={1.3}
        cellThickness={0.55}
        cellColor="#1E3A54"
        sectionSize={5.2}
        sectionThickness={1.0}
        sectionColor="#00F59B"
        fadeDistance={24}
        fadeStrength={1.5}
        infiniteGrid
      />

      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -4.38, 0]}>
        <ringGeometry args={[2.2, 2.27, 64]} />
        <meshBasicMaterial color="#00F59B" transparent opacity={0.42} side={THREE.DoubleSide} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -4.38, 0]}>
        <ringGeometry args={[4.6, 4.66, 64]} />
        <meshBasicMaterial color="#38BDF8" transparent opacity={0.26} side={THREE.DoubleSide} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -4.38, 0]}>
        <ringGeometry args={[8.8, 8.85, 96]} />
        <meshBasicMaterial color="#38BDF8" transparent opacity={0.16} side={THREE.DoubleSide} />
      </mesh>
    </group>
  );
}

/**
 * Animated 3D station mount that smoothly glides closer in Z-space when expanded
 */
function AnimatedStationGroup({
  station,
  expanded,
  isFacing,
  children,
}: {
  station: StationSpec;
  expanded: boolean;
  isFacing: boolean;
  children: React.ReactNode;
}) {
  const groupRef = useRef<THREE.Group>(null);
  const currentRadiusRef = useRef(station.restRadius);

  const initialPos = useMemo(
    () => sphericalToCartesian(station.yawDeg, station.pitchDeg, station.restRadius),
    [station.yawDeg, station.pitchDeg, station.restRadius]
  );
  const rot = useMemo(() => lookAtOriginRotation(initialPos), [initialPos]);

  useFrame(() => {
    const grp = groupRef.current;
    if (!grp) return;
    const targetR = expanded ? station.expandedRadius : station.restRadius;
    if (Math.abs(currentRadiusRef.current - targetR) > 0.004) {
      currentRadiusRef.current += (targetR - currentRadiusRef.current) * 0.11;
      const [x, y, z] = sphericalToCartesian(
        station.yawDeg,
        station.pitchDeg,
        currentRadiusRef.current
      );
      grp.position.set(x, y, z);
    }
  });

  return (
    <group ref={groupRef} position={initialPos} rotation={rot}>
      <mesh position={[0, 0, -0.08]}>
        <planeGeometry args={expanded ? [5.0, 3.9] : [3.4, 2.25]} />
        <meshBasicMaterial
          color={station.accent}
          wireframe
          transparent
          opacity={expanded ? 0.34 : isFacing ? 0.28 : 0.12}
        />
      </mesh>
      <MiniHologramProp kind={station.id} color={station.accent} expanded={expanded} />
      {children}
    </group>
  );
}

function VRFirstPersonRig({
  gyroRef,
  gyroEnabled,
  lookTargetRef,
  targetFovRef,
  headingElRef,
  onFacingStationChange,
}: {
  gyroRef: React.MutableRefObject<GyroState>;
  gyroEnabled: boolean;
  lookTargetRef: React.MutableRefObject<{ yawDeg: number; pitchDeg: number } | null>;
  targetFovRef: React.MutableRefObject<number>;
  headingElRef: React.RefObject<HTMLSpanElement>;
  onFacingStationChange: (id: StationId) => void;
}) {
  const controlsRef = useRef<OrbitControlsImpl | null>(null);
  const { camera, gl } = useThree();
  const desiredPosRef = useRef(new THREE.Vector3());
  const prevGyroRef = useRef({ x: 0, y: 0 });
  const lastFacingRef = useRef<StationId>("globe");
  const stationUnitVecs = useMemo(
    () =>
      STATIONS.map((st) => ({
        id: st.id,
        vec: new THREE.Vector3(...sphericalToCartesian(st.yawDeg, st.pitchDeg, 1)).normalize(),
      })),
    []
  );

  useEffect(() => {
    camera.position.set(0, 0, 0.08);
    if (camera instanceof THREE.PerspectiveCamera) {
      camera.fov = targetFovRef.current;
      camera.updateProjectionMatrix();
    }
    const ctrl = controlsRef.current;
    if (ctrl) {
      ctrl.target.set(0, 0, 0);
      ctrl.update();
    }
  }, [camera, targetFovRef]);

  // Wheel on open 360 dome zooms camera FOV; scrolling inside an expanded dashboard stops propagation
  useEffect(() => {
    const dom = gl.domElement;
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey && e.altKey) return;
      e.preventDefault();
      targetFovRef.current = THREE.MathUtils.clamp(
        targetFovRef.current + e.deltaY * 0.035,
        38,
        86
      );
    };
    dom.addEventListener("wheel", onWheel, { passive: false });
    return () => dom.removeEventListener("wheel", onWheel);
  }, [gl, targetFovRef]);

  useFrame(() => {
    const ctrl = controlsRef.current;
    if (!ctrl) return;

    // Smooth auto-zoom FOV interpolation (panoramic 72° <-> focused 46°)
    if (camera instanceof THREE.PerspectiveCamera) {
      if (Math.abs(camera.fov - targetFovRef.current) > 0.05) {
        camera.fov += (targetFovRef.current - camera.fov) * 0.1;
        camera.updateProjectionMatrix();
      }
    }

    if (lookTargetRef.current) {
      const { yawDeg, pitchDeg } = lookTargetRef.current;
      const dir = sphericalToCartesian(yawDeg, pitchDeg, 1);
      desiredPosRef.current.set(-dir[0] * 0.08, -dir[1] * 0.08, -dir[2] * 0.08);
      camera.position.lerp(desiredPosRef.current, 0.12);
      if (camera.position.distanceTo(desiredPosRef.current) < 0.0022) {
        lookTargetRef.current = null;
      }
      ctrl.update();
    } else if (gyroEnabled && gyroRef.current) {
      const gx = gyroRef.current.x;
      const gy = gyroRef.current.y;
      const dx = gx - prevGyroRef.current.x;
      const dy = gy - prevGyroRef.current.y;
      prevGyroRef.current.x = gx;
      prevGyroRef.current.y = gy;
      if (Math.abs(dx) > 0.0002 || Math.abs(dy) > 0.0002) {
        const offset = camera.position.clone().sub(ctrl.target);
        const sph = new THREE.Spherical().setFromVector3(offset);
        sph.theta -= dx * 0.26;
        sph.phi = THREE.MathUtils.clamp(sph.phi + dy * 0.16, 0.24, Math.PI - 0.34);
        offset.setFromSpherical(sph);
        camera.position.copy(ctrl.target).add(offset);
        ctrl.update();
      }
    }

    // Live 360 compass heading + auto-sync which station you are currently facing
    const lookDir = new THREE.Vector3();
    camera.getWorldDirection(lookDir);
    if (headingElRef.current) {
      const deg =
        (Math.round(THREE.MathUtils.radToDeg(Math.atan2(lookDir.x, -lookDir.z))) +
          360) %
        360;
      headingElRef.current.textContent = `${deg}°`;
    }
    let bestId: StationId = lastFacingRef.current;
    let bestDot = -2;
    for (const s of stationUnitVecs) {
      const dot = lookDir.dot(s.vec);
      if (dot > bestDot) {
        bestDot = dot;
        bestId = s.id;
      }
    }
    if (bestId !== lastFacingRef.current) {
      lastFacingRef.current = bestId;
      onFacingStationChange(bestId);
    }
  });

  return (
    <OrbitControls
      ref={controlsRef}
      enableZoom={false}
      enablePan={false}
      enableDamping
      dampingFactor={0.075}
      rotateSpeed={-0.6}
      minPolarAngle={0.24}
      maxPolarAngle={Math.PI - 0.34}
    />
  );
}

export function VRRoom360({
  workspace,
  focusRequest,
  stats,
  liveData,
  callbacks,
  gyroRef,
  gyroEnabled,
  onExit,
}: {
  workspace: SpatialWorkspace;
  focusRequest?: { station: StationId; seq: number } | null;
  stats: CockpitPreviewStats;
  liveData: VRLiveDashboardData;
  callbacks: VRLiveDashboardCallbacks;
  gyroRef: React.MutableRefObject<GyroState>;
  gyroEnabled: boolean;
  onExit: () => void;
}) {
  const [facingStation, setFacingStation] = useState<StationId>(workspace);
  const [expandedStations, setExpandedStations] = useState<Set<StationId>>(
    () => new Set()
  );
  const [zoomedIn, setZoomedIn] = useState(false);

  const lookTargetRef = useRef<{ yawDeg: number; pitchDeg: number } | null>(null);
  const targetFovRef = useRef<number>(68);
  const headingElRef = useRef<HTMLSpanElement>(null);
  const bgTapRef = useRef<{ x: number; y: number } | null>(null);

  const focusAndOpenStation = (id: StationId, openDashboard = true) => {
    const st = STATIONS.find((s) => s.id === id);
    if (!st) return;
    setFacingStation(id);
    lookTargetRef.current = { yawDeg: st.yawDeg, pitchDeg: st.pitchDeg };
    if (openDashboard) {
      setExpandedStations((prev) => {
        const next = new Set(prev);
        next.add(id);
        return next;
      });
      targetFovRef.current = 52; // Crisp auto zoom-in framed cleanly between top bar & compass bar
      setZoomedIn(true);
    } else {
      targetFovRef.current = 68;
      setZoomedIn(false);
    }
  };

  const collapseStation = (id: StationId) => {
    setExpandedStations((prev) => {
      const next = new Set(prev);
      next.delete(id);
      if (next.size === 0) {
        targetFovRef.current = 68;
        setZoomedIn(false);
      }
      return next;
    });
  };

  const collapseAllStations = () => {
    setExpandedStations(new Set());
    targetFovRef.current = 68;
    setZoomedIn(false);
  };

  const toggleOverviewZoom = () => {
    if (zoomedIn || targetFovRef.current < 58) {
      targetFovRef.current = 70;
      setZoomedIn(false);
    } else {
      targetFovRef.current = 52;
      setZoomedIn(true);
    }
  };

  // Escape closes open VR dashboards first before exiting the 360° room
  useEffect(() => {
    if (expandedStations.size === 0) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopImmediatePropagation();
        collapseAllStations();
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [expandedStations.size]);

  // Allow top bar or internal buttons to smoothly turn & open any station right inside the 360° room!
  useEffect(() => {
    if (!focusRequest) return;
    focusAndOpenStation(focusRequest.station, true);
  }, [focusRequest]);

  const wrappedCallbacks: VRLiveDashboardCallbacks = {
    ...callbacks,
    onFocusStation: (id) => focusAndOpenStation(id, true),
  };

  return (
    <div
      data-vr-overview="true"
      className="fixed inset-0 z-30 bg-[#03070B] pt-[54px] overflow-hidden select-none fade-slide-in"
    >
      <div
        className="relative z-0 h-full w-full isolate"
        onPointerDown={(e) => {
          const el = e.target as HTMLElement | null;
          if (el?.closest('[data-vr-card="true"]')) {
            bgTapRef.current = null;
            return;
          }
          bgTapRef.current = { x: e.clientX, y: e.clientY };
        }}
        onPointerUp={(e) => {
          const down = bgTapRef.current;
          bgTapRef.current = null;
          if (!down) return;
          if (Math.hypot(e.clientX - down.x, e.clientY - down.y) < 6) {
            // Clean tap on empty starry space collapses the open panel you're facing
            if (expandedStations.has(facingStation)) {
              collapseStation(facingStation);
            }
          }
        }}
      >
        <Canvas
          dpr={[1, 1.75]}
          gl={{ antialias: true, powerPreference: "high-performance" }}
          camera={{ position: [0, 0, 0.08], fov: 68, near: 0.02, far: 180 }}
        >
        <color attach="background" args={["#03070B"]} />
        <fog attach="fog" args={["#03070B", 20, 52]} />

        <DomeEnvironment />
        <VRFirstPersonRig
          gyroRef={gyroRef}
          gyroEnabled={gyroEnabled}
          lookTargetRef={lookTargetRef}
          targetFovRef={targetFovRef}
          headingElRef={headingElRef}
          onFacingStationChange={setFacingStation}
        />

        {/* 7 Spacious Openable Live Dashboards Mounted 360° Around You */}
        {STATIONS.map((st) => {
          const isExpanded = expandedStations.has(st.id);
          const isFacing = facingStation === st.id;

          return (
            <AnimatedStationGroup
              key={st.id}
              station={st}
              expanded={isExpanded}
              isFacing={isFacing}
            >
              <Html
                transform
                zIndexRange={[20, 1]}
                distanceFactor={isExpanded ? 5.2 : 6.8}
                position={[0, 0, 0]}
                style={{ pointerEvents: "auto" }}
              >
                <div
                  data-vr-card="true"
                  onPointerDown={(e) => {
                    if (isExpanded) e.stopPropagation();
                  }}
                  className={`${
                    isExpanded ? st.expandedWidthClass : "w-[310px]"
                  } rounded-[14px] border backdrop-blur-xl p-4 shadow-[0_26px_72px_rgba(0,0,0,0.85)] transition-all duration-300 ${
                    isExpanded
                      ? "border-[#00F59B]/75 bg-[#06121C]/94"
                      : isFacing
                      ? "border-[#00F59B]/55 bg-[#07141F]/90"
                      : "border-[#94C5E8]/26 bg-[#07111A]/85 hover:border-[#00F59B]/60"
                  }`}
                >
                  {isExpanded ? (
                    <>
                      {st.id === "globe" && (
                        <VRGlobeDashboard
                          data={liveData}
                          callbacks={wrappedCallbacks}
                          onCollapse={() => collapseStation("globe")}
                        />
                      )}
                      {st.id === "blueprint" && (
                        <VRBlueprintDashboard
                          data={liveData}
                          callbacks={wrappedCallbacks}
                          onCollapse={() => collapseStation("blueprint")}
                        />
                      )}
                      {st.id === "multichain" && (
                        <VRMultiChainDashboard
                          data={liveData}
                          callbacks={wrappedCallbacks}
                          onCollapse={() => collapseStation("multichain")}
                        />
                      )}
                      {st.id === "graph" && (
                        <VRGraphDashboard
                          data={liveData}
                          callbacks={wrappedCallbacks}
                          onCollapse={() => collapseStation("graph")}
                        />
                      )}
                      {st.id === "analytics" && (
                        <VRAnalyticsDashboard
                          data={liveData}
                          callbacks={wrappedCallbacks}
                          onCollapse={() => collapseStation("analytics")}
                        />
                      )}
                      {st.id === "chat" && (
                        <VRChatDashboard
                          data={liveData}
                          callbacks={wrappedCallbacks}
                          onCollapse={() => collapseStation("chat")}
                        />
                      )}
                      {st.id === "projects" && (
                        <VRProjectsDashboard
                          data={liveData}
                          callbacks={wrappedCallbacks}
                          onCollapse={() => collapseStation("projects")}
                        />
                      )}
                    </>
                  ) : (
                    /* Compact Beacon Card — Click Anywhere to Open Right Here & Auto Zoom In! */
                    <button
                      type="button"
                      onClick={() => focusAndOpenStation(st.id, true)}
                      className="w-full text-left grid gap-2.5 cursor-pointer"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className="inline-flex items-center gap-1.5 text-xs font-semibold"
                          style={{ color: st.accent }}
                        >
                          {st.id === "globe" && <Globe size={14} />}
                          {st.id === "blueprint" && <Box size={14} />}
                          {st.id === "multichain" && <GitBranch size={14} />}
                          {st.id === "graph" && <Network size={14} />}
                          {st.id === "analytics" && <Activity size={14} />}
                          {st.id === "chat" && <MessageSquare size={14} />}
                          {st.id === "projects" && <FolderOpen size={14} />}
                          <span>{st.label}</span>
                        </span>
                        <span className="font-mono-code text-[10px] px-1.5 py-0.5 rounded bg-[#00F59B]/14 text-[#00F59B]">
                          Open
                        </span>
                      </div>

                      {st.id === "globe" && (
                        <div className="rounded-[8px] border border-[#38BDF8]/24 bg-[#04080B]/75 px-3 py-2.5 text-center">
                          <div className="font-mono-code text-sm font-semibold text-[#EBF4FA]">
                            {stats.routeLabel}
                          </div>
                          <div className="text-[11px] text-[#90A8BC] mt-0.5">
                            {stats.stopCount} active stops · {stats.productName}
                          </div>
                        </div>
                      )}

                      {st.id === "blueprint" && (
                        <div className="grid grid-cols-2 gap-1.5">
                          <div className="rounded-[7px] border border-[#38BDF8]/25 bg-[#04080B]/75 px-2.5 py-1.5">
                            <div className="font-mono-code text-base font-semibold text-[#38BDF8]">
                              {stats.partCount}
                            </div>
                            <div className="text-[10px] text-[#90A8BC]">Parts</div>
                          </div>
                          <div className="rounded-[7px] border border-[#00F59B]/25 bg-[#04080B]/75 px-2.5 py-1.5">
                            <div className="font-mono-code text-base font-semibold text-[#00F59B]">
                              Live
                            </div>
                            <div className="text-[10px] text-[#90A8BC]">Hub swaps</div>
                          </div>
                        </div>
                      )}

                      {st.id === "multichain" && (
                        <div className="rounded-[8px] border border-[#00F59B]/24 bg-[#04080B]/75 px-3 py-2 flex items-center justify-between gap-2">
                          <span className="text-xs text-[#C2D6E6]">
                            5-tier flow map
                          </span>
                          <span className="font-mono-code text-[11px] text-[#00F59B]">
                            2D Chain
                          </span>
                        </div>
                      )}

                      {st.id === "graph" && (
                        <div className="rounded-[8px] border border-[#94C5E8]/20 bg-[#04080B]/75 px-3 py-2 flex items-baseline justify-between">
                          <span className="font-mono-code text-lg font-semibold text-[#EBF4FA]">
                            {stats.nodeCount}
                          </span>
                          <span className="text-[11px] text-[#90A8BC]">
                            orbital nodes
                          </span>
                        </div>
                      )}

                      {st.id === "analytics" && (
                        <div className="grid grid-cols-3 gap-1.5">
                          <div className="rounded-[7px] border border-[#00F59B]/24 bg-[#04080B]/75 px-2 py-1.5">
                            <div className="font-mono-code text-sm font-semibold text-[#00F59B]">
                              {stats.activeRules}
                            </div>
                            <div className="text-[10px] text-[#90A8BC]">Rules</div>
                          </div>
                          <div className="rounded-[7px] border border-[#F87171]/24 bg-[#04080B]/75 px-2 py-1.5">
                            <div className="font-mono-code text-sm font-semibold text-[#F87171]">
                              {stats.liveRecalls}
                            </div>
                            <div className="text-[10px] text-[#90A8BC]">Recalls</div>
                          </div>
                          <div className="rounded-[7px] border border-[#F59E0B]/24 bg-[#04080B]/75 px-2 py-1.5">
                            <div className="font-mono-code text-sm font-semibold text-[#F59E0B]">
                              {stats.upcomingCount}
                            </div>
                            <div className="text-[10px] text-[#90A8BC]">Upcoming</div>
                          </div>
                        </div>
                      )}

                      {st.id === "chat" && (
                        <div className="grid gap-1">
                          <div className="text-xs font-semibold text-[#EBF4FA] truncate">
                            {stats.productName}
                          </div>
                          <div className="text-[11px] text-[#90A8BC] line-clamp-2 leading-relaxed">
                            {stats.latestChatLine}
                          </div>
                        </div>
                      )}

                      {st.id === "projects" && (
                        <div className="rounded-[8px] border border-[#38BDF8]/24 bg-[#04080B]/75 px-3 py-2 flex items-center justify-between">
                          <span className="text-xs text-[#C2D6E6]">
                            Projects
                          </span>
                          <span className="font-mono-code text-xs font-semibold text-[#7DD3FC]">
                            {liveData.sessions.length}
                          </span>
                        </div>
                      )}
                    </button>
                  )}
                </div>
              </Html>
            </AnimatedStationGroup>
          );
        })}
        </Canvas>
      </div>

      {/* Bottom 360° VR Compass, Open-In-Room Beacons & Auto-Zoom Controls */}
      <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-[70] max-w-[97vw] rounded-[12px] border border-[#94C5E8]/26 bg-[#061018]/96 backdrop-blur-xl px-3 py-2 flex items-center gap-2 shadow-[0_18px_50px_rgba(0,0,0,0.88)]">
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
          {STATIONS.map((st) => {
            const open = expandedStations.has(st.id);
            const active = facingStation === st.id;
            return (
              <div
                key={st.id}
                className={`rounded-[7px] text-[11px] font-semibold whitespace-nowrap transition-colors inline-flex items-center ${
                  active
                    ? "bg-[#00F59B]/18 text-[#00F59B] border border-[#00F59B]/50"
                    : open
                    ? "bg-[#38BDF8]/12 text-[#BAE6FD] border border-[#38BDF8]/35"
                    : "text-[#90A8BC] hover:text-[#EBF4FA] border border-transparent"
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    if (open && active) {
                      collapseStation(st.id);
                    } else {
                      focusAndOpenStation(st.id, true);
                    }
                  }}
                  className="px-2 py-1 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {open && (
                    <span className="h-1.5 w-1.5 rounded-full bg-[#00F59B]" />
                  )}
                  <span>{st.shortLabel}</span>
                </button>
                {open && (
                  <button
                    type="button"
                    aria-label={`Close ${st.shortLabel}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      collapseStation(st.id);
                    }}
                    className="pr-1.5 pl-0.5 py-1 text-[#90A8BC] hover:text-[#FECACA] cursor-pointer inline-flex items-center"
                  >
                    <X size={11} />
                  </button>
                )}
              </div>
            );
          })}
        </div>

        <button
          type="button"
          aria-label={zoomedIn ? "Zoom out 360 room" : "Zoom in 360 room"}
          onClick={toggleOverviewZoom}
          className="h-7 px-2 rounded-[7px] border border-[#94C5E8]/22 bg-[#0D1924]/80 text-[#90A8BC] hover:text-[#00F59B] text-[10px] font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0"
        >
          {zoomedIn ? <Minimize2 size={11} /> : <Maximize2 size={11} />}
          <span className="hidden sm:inline">{zoomedIn ? "Wide" : "Zoom"}</span>
        </button>

        {expandedStations.size > 0 && (
          <button
            type="button"
            aria-label="Close all dashboards"
            onClick={collapseAllStations}
            className="h-7 px-2 rounded-[7px] border border-[#F87171]/38 bg-[#3F1215]/45 text-[#FECACA] hover:border-[#F87171] hover:bg-[#3F1215]/75 text-[10px] font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0"
          >
            <X size={11} />
            <span className="hidden sm:inline">Close all</span>
          </button>
        )}

        <button
          type="button"
          onClick={onExit}
          className="px-2.5 py-1 rounded-[7px] border border-[#38BDF8]/40 bg-[#0C2A3E]/85 text-[#BAE6FD] hover:border-[#00F59B] text-[11px] font-semibold whitespace-nowrap cursor-pointer shrink-0"
        >
          Exit 360°
        </button>
      </div>
    </div>
  );
}
