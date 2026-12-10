import { useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Float, Grid, Html, Line, OrbitControls, Stars } from "@react-three/drei";
import * as THREE from "three";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";
import {
  Activity,
  Box,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Compass,
  FolderOpen,
  GitBranch,
  Globe,
  GripVertical,
  Layers,
  Maximize2,
  MessageSquare,
  Minimize2,
  MoreHorizontal,
  Navigation,
  Network,
  Pin,
  PinOff,
  RotateCcw,
  X,
} from "lucide-react";
import type { SpatialWorkspace } from "../../state/appMachine.js";
import type { GyroState } from "./useGyroscope.js";
import type { CockpitPreviewStats } from "./SpatialCockpit.js";
import { DRAGGABLE_HUBS, SPATIAL_HUB_MIME } from "./hubCatalog.js";
import { useScreenProfile } from "./useScreenProfile.js";
import {
  VRAnalyticsDashboard,
  VRBlueprintDashboard,
  VRChatDashboard,
  VRGlobeDashboard,
  VRGraphDashboard,
  VRMultiChainDashboard,
  VRProjectsDashboard,
  type VRHeaderDragHandler,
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

// True multi-depth 360-degree VR Space (staggered 10.4m – 14.2m layers + 60° symmetric separation)
// Users can freely fly forward/backward past and behind screens, strafe around them, or drag panels anywhere in 3D space.
const STATIONS: StationSpec[] = [
  {
    id: "globe",
    label: "3D Globe · 0° Front",
    shortLabel: "Globe",
    yawDeg: 0,
    pitchDeg: -4,
    restRadius: 10.6,
    expandedRadius: 9.6,
    accent: "#00F59B",
    expandedWidthClass: "w-[515px]",
  },
  {
    id: "blueprint",
    label: "3D Blueprint · 60° Right",
    shortLabel: "Blueprint",
    yawDeg: 60,
    pitchDeg: 0,
    restRadius: 12.2,
    expandedRadius: 10.8,
    accent: "#38BDF8",
    expandedWidthClass: "w-[530px]",
  },
  {
    id: "multichain",
    label: "2D Multi-Chain · 120°",
    shortLabel: "2D Chain",
    yawDeg: 120,
    pitchDeg: 0,
    restRadius: 13.6,
    expandedRadius: 11.4,
    accent: "#00F59B",
    expandedWidthClass: "w-[580px]",
  },
  {
    id: "projects",
    label: "Projects & Hubs · 180°",
    shortLabel: "Projects",
    yawDeg: 180,
    pitchDeg: 0,
    restRadius: 14.2,
    expandedRadius: 11.8,
    accent: "#38BDF8",
    expandedWidthClass: "w-[470px]",
  },
  {
    id: "graph",
    label: "3D Graph · -120° Back-Left",
    shortLabel: "3D Graph",
    yawDeg: -120,
    pitchDeg: 4,
    restRadius: 13.4,
    expandedRadius: 11.2,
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
    shortLabel: "Analytics",
    yawDeg: 0,
    pitchDeg: 56,
    restRadius: 12.6,
    expandedRadius: 11.0,
    accent: "#F59E0B",
    expandedWidthClass: "w-[530px]",
  },
];

interface StationOffset {
  dYaw: number;
  dPitch: number;
  dRadius: number;
}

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
 * Live Glowing Holographic Centerpiece Pedestal + Radial Floor Tether Beams
 * Anchors the 360-degree room spatially and lights up the beam to whichever station you're focused on!
 */
function CenterHologramPedestal({
  hasProduct,
  facingStation,
  expandedStations,
}: {
  hasProduct: boolean;
  facingStation: StationId;
  expandedStations: Set<StationId>;
}) {
  const coreRef = useRef<THREE.Group>(null);
  const ringRef = useRef<THREE.Mesh>(null);

  useFrame((_, delta) => {
    if (coreRef.current) {
      coreRef.current.rotation.y += delta * 0.32;
    }
    if (ringRef.current) {
      ringRef.current.rotation.z -= delta * 0.45;
    }
  });

  const tetherLines = useMemo(
    () =>
      STATIONS.map((st) => {
        const end = sphericalToCartesian(st.yawDeg, -18, st.restRadius * 0.88);
        return {
          id: st.id,
          accent: st.accent,
          pts: [
            [0, -4.34, 0] as [number, number, number],
            [end[0], -4.34, end[2]] as [number, number, number],
          ],
        };
      }),
    []
  );

  const primaryColor = hasProduct ? "#00F59B" : "#38BDF8";

  return (
    <group>
      {/* Radial Floor Tether Beams linking the Center Pedestal to each Station */}
      {tetherLines.map((beam) => {
        const active =
          expandedStations.has(beam.id) || facingStation === beam.id;
        return (
          <Line
            key={beam.id}
            points={beam.pts}
            color={active ? "#00F59B" : beam.accent}
            transparent
            opacity={active ? 0.65 : 0.14}
            lineWidth={active ? 1.8 : 0.9}
          />
        );
      })}

      {/* Floating Central Holographic Globe & Orbital Rings */}
      <Float speed={1.4} rotationIntensity={0.12} floatIntensity={0.22}>
        <group position={[0, -2.55, 0]}>
          <group ref={coreRef}>
            <mesh>
              <icosahedronGeometry args={[0.92, 2]} />
              <meshBasicMaterial
                color={primaryColor}
                wireframe
                transparent
                opacity={0.34}
              />
            </mesh>
            <mesh>
              <octahedronGeometry args={[0.38, 0]} />
              <meshBasicMaterial
                color={hasProduct ? "#7CFFC9" : "#7DD3FC"}
                wireframe
                transparent
                opacity={0.62}
              />
            </mesh>
          </group>
          <mesh ref={ringRef} rotation={[Math.PI / 2.3, 0.25, 0]}>
            <torusGeometry args={[1.38, 0.018, 8, 72]} />
            <meshBasicMaterial
              color="#38BDF8"
              transparent
              opacity={0.48}
            />
          </mesh>
          <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, -1.78, 0]}>
            <ringGeometry args={[1.45, 1.56, 64]} />
            <meshBasicMaterial
              color={primaryColor}
              transparent
              opacity={0.42}
              side={THREE.DoubleSide}
            />
          </mesh>
        </group>
      </Float>
    </group>
  );
}

/**
 * Animated 3D station mount supporting smooth expand depth glide + user drag-and-drop 3D repositioning
 */
function AnimatedStationGroup({
  station,
  expanded,
  isFacing,
  offset,
  children,
}: {
  station: StationSpec;
  expanded: boolean;
  isFacing: boolean;
  offset?: StationOffset;
  children: React.ReactNode;
}) {
  const groupRef = useRef<THREE.Group>(null);
  const currentRef = useRef({
    yaw: station.yawDeg,
    pitch: station.pitchDeg,
    radius: station.restRadius,
  });

  const initialPos = useMemo(
    () => sphericalToCartesian(station.yawDeg, station.pitchDeg, station.restRadius),
    [station.yawDeg, station.pitchDeg, station.restRadius]
  );
  const initialRot = useMemo(() => lookAtOriginRotation(initialPos), [initialPos]);

  useFrame(() => {
    const grp = groupRef.current;
    if (!grp) return;
    const tYaw = station.yawDeg + (offset?.dYaw ?? 0);
    const tPitch = THREE.MathUtils.clamp(
      station.pitchDeg + (offset?.dPitch ?? 0),
      -34,
      74
    );
    const tRadius = THREE.MathUtils.clamp(
      (expanded ? station.expandedRadius : station.restRadius) + (offset?.dRadius ?? 0),
      4.5,
      20.0
    );

    const c = currentRef.current;
    if (
      Math.abs(c.yaw - tYaw) > 0.02 ||
      Math.abs(c.pitch - tPitch) > 0.02 ||
      Math.abs(c.radius - tRadius) > 0.006
    ) {
      c.yaw += (tYaw - c.yaw) * 0.16;
      c.pitch += (tPitch - c.pitch) * 0.16;
      c.radius += (tRadius - c.radius) * 0.14;
      const pos = sphericalToCartesian(c.yaw, c.pitch, c.radius);
      grp.position.set(pos[0], pos[1], pos[2]);
      grp.lookAt(0, 0, 0);
    }
  });

  return (
    <group ref={groupRef} position={initialPos} rotation={initialRot}>
      {/* Double-sided glowing holographic backplate visible when flying around & behind any panel */}
      <mesh position={[0, 0, -0.14]}>
        <planeGeometry args={expanded ? [6.4, 5.2] : [3.8, 2.5]} />
        <meshBasicMaterial
          color={station.accent}
          wireframe
          side={THREE.DoubleSide}
          transparent
          opacity={expanded ? 0.34 : isFacing ? 0.28 : 0.14}
        />
      </mesh>
      <mesh position={[0, 0, -0.18]}>
        <planeGeometry args={expanded ? [6.2, 5.0] : [3.6, 2.3]} />
        <meshBasicMaterial
          color="#061622"
          side={THREE.BackSide}
          transparent
          opacity={0.78}
        />
      </mesh>
      <MiniHologramProp kind={station.id} color={station.accent} expanded={expanded} />
      {children}
    </group>
  );
}

interface FlightCommand {
  yawDeg: number;
  pitchDeg: number;
  anchorPos: [number, number, number];
}

function VRFirstPersonRig({
  gyroRef,
  gyroEnabled,
  flightTargetRef,
  targetFovRef,
  headingElRef,
  depthElRef,
  onFacingStationChange,
  onTravelStateChange,
}: {
  gyroRef: React.MutableRefObject<GyroState>;
  gyroEnabled: boolean;
  flightTargetRef: React.MutableRefObject<FlightCommand | null>;
  targetFovRef: React.MutableRefObject<number>;
  headingElRef: React.RefObject<HTMLSpanElement>;
  depthElRef: React.RefObject<HTMLSpanElement>;
  onFacingStationChange: (id: StationId) => void;
  onTravelStateChange: (away: boolean) => void;
}) {
  const controlsRef = useRef<OrbitControlsImpl | null>(null);
  const { camera, gl } = useThree();
  const anchorRef = useRef(new THREE.Vector3(0, 0, 0));
  const velRef = useRef(new THREE.Vector3(0, 0, 0));
  const desiredAnchorRef = useRef(new THREE.Vector3());
  const desiredCamOffsetRef = useRef(new THREE.Vector3());
  const prevGyroRef = useRef({ x: 0, y: 0 });
  const lastFacingRef = useRef<StationId>("globe");
  const lastAwayRef = useRef(false);
  const keysHeldRef = useRef<Set<string>>(new Set());
  const strafeDragRef = useRef<{ x: number; y: number } | null>(null);

  const stationUnitVecs = useMemo(
    () =>
      STATIONS.map((st) => ({
        id: st.id,
        vec: new THREE.Vector3(...sphericalToCartesian(st.yawDeg, st.pitchDeg, 1)).normalize(),
      })),
    []
  );

  useEffect(() => {
    anchorRef.current.set(0, 0, 0);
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

  // Free 3D flight controls:
  // - Scroll on open 3D space (or Cmd/Ctrl + Scroll ANYWHERE in VR) = physically fly forward/backward in depth!
  // - Cmd/Ctrl + Drag, Shift + Drag, or Right-Click Drag = free 3D strafe/pan around & behind panels!
  // - W/A/S/D / Arrows / Q/E = smooth 6-DOF keyboard flight, R = return to room center!
  useEffect(() => {
    const dom = gl.domElement;

    const applyForwardImpulse = (deltaY: number, fast: boolean) => {
      flightTargetRef.current = null;
      const forward = new THREE.Vector3();
      camera.getWorldDirection(forward);
      const speed = fast ? 0.016 : 0.011;
      velRef.current.addScaledVector(forward, -deltaY * speed);
    };

    const onWindowWheel = (e: WheelEvent) => {
      const target = e.target as HTMLElement | null;
      const mod = e.ctrlKey || e.metaKey;
      const onCard = Boolean(target?.closest('[data-vr-card="true"]'));
      const onCompass = Boolean(target?.closest('[data-vr-compass="true"]'));
      if (onCompass) return;
      // Normal scroll inside a card scrolls the card's content; Cmd/Ctrl+scroll ALWAYS flies through 3D space!
      if (onCard && !mod) return;
      e.preventDefault();
      applyForwardImpulse(e.deltaY, mod);
    };

    const onPointerDown = (e: PointerEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      if (e.button === 2 || mod || e.shiftKey) {
        e.preventDefault();
        e.stopPropagation();
        flightTargetRef.current = null;
        strafeDragRef.current = { x: e.clientX, y: e.clientY };
        const ctrl = controlsRef.current;
        if (ctrl) ctrl.enabled = false;
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!strafeDragRef.current) return;
      const dx = e.clientX - strafeDragRef.current.x;
      const dy = e.clientY - strafeDragRef.current.y;
      strafeDragRef.current = { x: e.clientX, y: e.clientY };

      const forward = new THREE.Vector3();
      camera.getWorldDirection(forward);
      const right = new THREE.Vector3().crossVectors(forward, camera.up).normalize();
      const up = new THREE.Vector3().crossVectors(right, forward).normalize();

      const shiftVec = new THREE.Vector3()
        .addScaledVector(right, -dx * 0.022)
        .addScaledVector(up, dy * 0.022);
      anchorRef.current.add(shiftVec);
      if (anchorRef.current.length() > 22) {
        anchorRef.current.setLength(22);
      }
      camera.position.add(shiftVec);
      const ctrl = controlsRef.current;
      if (ctrl) {
        ctrl.target.add(shiftVec);
        ctrl.update();
      }
    };

    const onPointerUp = () => {
      if (!strafeDragRef.current) return;
      strafeDragRef.current = null;
      const ctrl = controlsRef.current;
      if (ctrl) ctrl.enabled = true;
    };

    const onContextMenu = (e: MouseEvent) => e.preventDefault();

    // Two-finger pinch depth flight for Tablet & Phone touch screens
    let pinchPrevDist: number | null = null;
    const getTouchDist = (t: TouchList) =>
      Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length === 2) {
        pinchPrevDist = getTouchDist(e.touches);
      } else {
        pinchPrevDist = null;
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length === 2 && pinchPrevDist !== null) {
        const dist = getTouchDist(e.touches);
        const delta = pinchPrevDist - dist;
        pinchPrevDist = dist;
        if (Math.abs(delta) > 1.5) {
          applyForwardImpulse(delta * 2.2, false);
        }
      }
    };

    const onTouchEnd = (e: TouchEvent) => {
      if (e.touches.length < 2) pinchPrevDist = null;
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      const k = e.key.toLowerCase();
      if (["w", "a", "s", "d", "q", "e", "arrowup", "arrowdown", "arrowleft", "arrowright"].includes(k)) {
        flightTargetRef.current = null;
        keysHeldRef.current.add(k);
      } else if (k === "r" && !e.metaKey && !e.ctrlKey) {
        flightTargetRef.current = {
          yawDeg: 0,
          pitchDeg: 0,
          anchorPos: [0, 0, 0],
        };
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      keysHeldRef.current.delete(e.key.toLowerCase());
    };

    const onBlur = () => {
      keysHeldRef.current.clear();
      onPointerUp();
    };

    window.addEventListener("wheel", onWindowWheel, { passive: false });
    dom.addEventListener("pointerdown", onPointerDown, true);
    dom.addEventListener("contextmenu", onContextMenu);
    dom.addEventListener("touchstart", onTouchStart, { passive: true });
    dom.addEventListener("touchmove", onTouchMove, { passive: true });
    dom.addEventListener("touchend", onTouchEnd, { passive: true });
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);

    return () => {
      window.removeEventListener("wheel", onWindowWheel);
      dom.removeEventListener("pointerdown", onPointerDown, true);
      dom.removeEventListener("contextmenu", onContextMenu);
      dom.removeEventListener("touchstart", onTouchStart);
      dom.removeEventListener("touchmove", onTouchMove);
      dom.removeEventListener("touchend", onTouchEnd);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
    };
  }, [camera, gl, flightTargetRef]);

  useFrame((_, delta) => {
    const ctrl = controlsRef.current;
    if (!ctrl) return;
    const dt = Math.min(0.05, delta);

    // Smooth camera FOV glide
    if (camera instanceof THREE.PerspectiveCamera) {
      if (Math.abs(camera.fov - targetFovRef.current) > 0.05) {
        camera.fov += (targetFovRef.current - camera.fov) * 0.1;
        camera.updateProjectionMatrix();
      }
    }

    // Keyboard 6-DOF flight velocity
    if (keysHeldRef.current.size > 0) {
      const forward = new THREE.Vector3();
      camera.getWorldDirection(forward);
      const right = new THREE.Vector3().crossVectors(forward, camera.up).normalize();
      const accel = 16 * dt;
      if (keysHeldRef.current.has("w") || keysHeldRef.current.has("arrowup")) {
        velRef.current.addScaledVector(forward, accel * 0.08);
      }
      if (keysHeldRef.current.has("s") || keysHeldRef.current.has("arrowdown")) {
        velRef.current.addScaledVector(forward, -accel * 0.08);
      }
      if (keysHeldRef.current.has("d") || keysHeldRef.current.has("arrowright")) {
        velRef.current.addScaledVector(right, accel * 0.08);
      }
      if (keysHeldRef.current.has("a") || keysHeldRef.current.has("arrowleft")) {
        velRef.current.addScaledVector(right, -accel * 0.08);
      }
      if (keysHeldRef.current.has("e")) {
        velRef.current.y += accel * 0.06;
      }
      if (keysHeldRef.current.has("q")) {
        velRef.current.y -= accel * 0.06;
      }
    }

    // Apply smooth flight inertia (lets user glide forward right past & behind screens or back out deep!)
    if (velRef.current.lengthSq() > 0.00001) {
      const step = velRef.current.clone();
      const prevLen = anchorRef.current.length();
      const nextAnchor = anchorRef.current.clone().add(step);
      if (nextAnchor.length() > 22) {
        nextAnchor.setLength(22);
      }
      const actualDelta = nextAnchor.clone().sub(anchorRef.current);
      anchorRef.current.copy(nextAnchor);
      camera.position.add(actualDelta);
      ctrl.target.add(actualDelta);
      velRef.current.multiplyScalar(0.84);
      if (prevLen > 21.9 && actualDelta.lengthSq() < 0.00001) {
        velRef.current.set(0, 0, 0);
      }
      ctrl.update();
    }

    if (flightTargetRef.current) {
      const { yawDeg, pitchDeg, anchorPos } = flightTargetRef.current;
      desiredAnchorRef.current.set(anchorPos[0], anchorPos[1], anchorPos[2]);
      const dir = sphericalToCartesian(yawDeg, pitchDeg, 1);
      desiredCamOffsetRef.current.set(-dir[0] * 0.08, -dir[1] * 0.08, -dir[2] * 0.08);

      const currentOffset = camera.position.clone().sub(ctrl.target);
      anchorRef.current.lerp(desiredAnchorRef.current, 0.11);
      currentOffset.lerp(desiredCamOffsetRef.current, 0.13);

      ctrl.target.copy(anchorRef.current);
      camera.position.copy(anchorRef.current).add(currentOffset);

      if (
        anchorRef.current.distanceTo(desiredAnchorRef.current) < 0.03 &&
        currentOffset.distanceTo(desiredCamOffsetRef.current) < 0.003
      ) {
        flightTargetRef.current = null;
      }
      ctrl.update();
    } else if (gyroEnabled && gyroRef.current?.isHardware) {
      // Strictly hardware phone/tablet gyro ONLY — zero desktop mouse auto-drift!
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
        sph.phi = THREE.MathUtils.clamp(sph.phi + dy * 0.16, 0.22, Math.PI - 0.34);
        offset.setFromSpherical(sph);
        camera.position.copy(ctrl.target).add(offset);
        ctrl.update();
      }
    }

    // Live 360 compass heading + 3D travel depth readout
    const lookDir = new THREE.Vector3();
    camera.getWorldDirection(lookDir);
    if (headingElRef.current) {
      const deg =
        (Math.round(THREE.MathUtils.radToDeg(Math.atan2(lookDir.x, -lookDir.z))) +
          360) %
        360;
      headingElRef.current.textContent = `${deg}°`;
    }
    const travelDist = anchorRef.current.length();
    if (depthElRef.current) {
      depthElRef.current.textContent = `${travelDist.toFixed(1)}m`;
    }
    const isAway = travelDist > 0.8;
    if (isAway !== lastAwayRef.current) {
      lastAwayRef.current = isAway;
      onTravelStateChange(isAway);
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
      dampingFactor={0.08}
      rotateSpeed={-0.6}
      minPolarAngle={0.22}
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
  const screen = useScreenProfile();
  const isPhone = screen.tier === "phone";
  const isTablet = screen.tier === "tablet";
  const isSplit = screen.tier === "split";
  const isCompactBar = isPhone || isTablet || isSplit;

  const [facingStation, setFacingStation] = useState<StationId>(workspace);
  const [expandedStations, setExpandedStations] = useState<Set<StationId>>(
    () => new Set()
  );
  const [stationOffsets, setStationOffsets] = useState<
    Partial<Record<StationId, StationOffset>>
  >({});
  const [zoomedIn, setZoomedIn] = useState(false);
  const [traveledAway, setTraveledAway] = useState(false);
  const [hubTrayOpen, setHubTrayOpen] = useState(false);
  const [toolsMenuOpen, setToolsMenuOpen] = useState(false);
  const [stationMenuOpen, setStationMenuOpen] = useState(false);
  const [stageRailPinned, setStageRailPinned] = useState(
    () => screen.tier === "desktop"
  );
  const [stageRailHovered, setStageRailHovered] = useState(false);
  const [hoveredStageId, setHoveredStageId] = useState<StationId | null>(null);
  const [railCanScrollDown, setRailCanScrollDown] = useState(false);
  const [phoneSheetStation, setPhoneSheetStation] = useState<StationId | null>(
    null
  );

  // Sync default pin state when crossing between desktop and split/tablet breakpoints
  useEffect(() => {
    setStageRailPinned(screen.tier === "desktop");
    if (screen.tier !== "phone") {
      setPhoneSheetStation(null);
    }
  }, [screen.tier]);

  const stageRailExpanded = stageRailPinned || stageRailHovered;
  const stageRailScrollRef = useRef<HTMLDivElement | null>(null);
  const phoneSwipeRef = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    const el = stageRailScrollRef.current;
    if (!el) return;
    const check = () => {
      setRailCanScrollDown(el.scrollHeight - el.scrollTop - el.clientHeight > 12);
    };
    check();
    el.addEventListener("scroll", check, { passive: true });
    window.addEventListener("resize", check);
    return () => {
      el.removeEventListener("scroll", check);
      window.removeEventListener("resize", check);
    };
  }, [stageRailExpanded, screen.height]);

  const flightTargetRef = useRef<FlightCommand | null>(null);
  const targetFovRef = useRef<number>(68);
  const headingElRef = useRef<HTMLSpanElement>(null);
  const depthElRef = useRef<HTMLSpanElement>(null);
  const bgTapRef = useRef<{ x: number; y: number } | null>(null);

  const hasCustomLayout = Object.keys(stationOffsets).length > 0;

  const makeHeaderDragHandler =
    (id: StationId): VRHeaderDragHandler =>
    (dx, dy, depthMod) => {
      setStationOffsets((prev) => {
        const cur = prev[id] ?? { dYaw: 0, dPitch: 0, dRadius: 0 };
        if (depthMod) {
          return {
            ...prev,
            [id]: {
              ...cur,
              dRadius: THREE.MathUtils.clamp(cur.dRadius + dy * 0.025, -5.0, 6.5),
            },
          };
        }
        return {
          ...prev,
          [id]: {
            ...cur,
            dYaw: cur.dYaw + dx * 0.14,
            dPitch: THREE.MathUtils.clamp(cur.dPitch - dy * 0.11, -35, 55),
          },
        };
      });
    };

  const focusAndOpenStation = (id: StationId, openDashboard = true) => {
    const st = STATIONS.find((s) => s.id === id);
    if (!st) return;
    const off = stationOffsets[id];
    const effYaw = st.yawDeg + (off?.dYaw ?? 0);
    const effPitch = THREE.MathUtils.clamp(st.pitchDeg + (off?.dPitch ?? 0), -34, 74);
    const effRadius =
      (openDashboard ? st.expandedRadius : st.restRadius) + (off?.dRadius ?? 0);

    setFacingStation(id);
    if (isPhone && openDashboard) {
      setPhoneSheetStation(id);
    }
    // Fly smoothly into a crisp front-row vantage ~9.8m away from the station (even if you were behind it!)
    const approachDist = openDashboard ? Math.max(0, effRadius - 9.8) : 0;
    const anchorPos = sphericalToCartesian(effYaw, effPitch, approachDist);
    flightTargetRef.current = { yawDeg: effYaw, pitchDeg: effPitch, anchorPos };

    if (openDashboard && !isPhone) {
      setExpandedStations((prev) => {
        const next = new Set(prev);
        next.add(id);
        return next;
      });
      targetFovRef.current = 54;
      setZoomedIn(true);
    } else if (!openDashboard) {
      targetFovRef.current = 68;
      setZoomedIn(false);
    }
  };

  const collapseStation = (id: StationId) => {
    if (phoneSheetStation === id) setPhoneSheetStation(null);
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
    setPhoneSheetStation(null);
    setExpandedStations(new Set());
    setHubTrayOpen(false);
    setToolsMenuOpen(false);
    targetFovRef.current = 68;
    setZoomedIn(false);
  };

  const flyBackToCenter = () => {
    const st = STATIONS.find((s) => s.id === facingStation) ?? STATIONS[0];
    flightTargetRef.current = {
      yawDeg: st.yawDeg,
      pitchDeg: 0,
      anchorPos: [0, 0, 0],
    };
    targetFovRef.current = 68;
    setZoomedIn(false);
  };

  const toggleOverviewZoom = () => {
    if (zoomedIn || targetFovRef.current < 58) {
      targetFovRef.current = 72;
      setZoomedIn(false);
    } else {
      targetFovRef.current = 52;
      setZoomedIn(true);
    }
  };

  // Escape closes Hub tray / open VR dashboards cleanly first before exiting the 360° room
  useEffect(() => {
    if (expandedStations.size === 0 && !hubTrayOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopImmediatePropagation();
        if (hubTrayOpen) {
          setHubTrayOpen(false);
        } else {
          collapseAllStations();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [expandedStations.size, hubTrayOpen]);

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
        <CenterHologramPedestal
          hasProduct={liveData.hasProduct}
          facingStation={facingStation}
          expandedStations={expandedStations}
        />
        <VRFirstPersonRig
          gyroRef={gyroRef}
          gyroEnabled={gyroEnabled}
          flightTargetRef={flightTargetRef}
          targetFovRef={targetFovRef}
          headingElRef={headingElRef}
          depthElRef={depthElRef}
          onFacingStationChange={setFacingStation}
          onTravelStateChange={setTraveledAway}
        />

        {/* 7 Spacious Openable, Draggable Live Dashboards Floating Across Multi-Depth 360° Space */}
        {STATIONS.map((st) => {
          const isExpanded = !isPhone && expandedStations.has(st.id);
          const isFacing = facingStation === st.id;
          const anyExpanded = expandedStations.size > 0;
          const dragHandler = makeHeaderDragHandler(st.id);

          return (
            <AnimatedStationGroup
              key={st.id}
              station={st}
              expanded={isExpanded}
              isFacing={isFacing}
              offset={stationOffsets[st.id]}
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
                  } rounded-[14px] border backdrop-blur-xl p-4 transition-all duration-300 ${
                    isExpanded
                      ? "border-[#00F59B]/80 bg-[#06121C]/95 shadow-[0_0_48px_rgba(0,245,155,0.2),0_26px_72px_rgba(0,0,0,0.88)]"
                      : isFacing
                      ? "border-[#00F59B]/55 bg-[#07141F]/90 shadow-[0_26px_72px_rgba(0,0,0,0.85)]"
                      : anyExpanded
                      ? "border-[#94C5E8]/18 bg-[#07111A]/70 opacity-65 hover:opacity-100 hover:border-[#00F59B]/60 shadow-[0_18px_48px_rgba(0,0,0,0.75)]"
                      : "border-[#94C5E8]/26 bg-[#07111A]/85 hover:border-[#00F59B]/60 shadow-[0_26px_72px_rgba(0,0,0,0.85)]"
                  }`}
                >
                  {isExpanded ? (
                    <>
                      {st.id === "globe" && (
                        <VRGlobeDashboard
                          data={liveData}
                          callbacks={wrappedCallbacks}
                          onCollapse={() => collapseStation("globe")}
                          onDragMove={dragHandler}
                        />
                      )}
                      {st.id === "blueprint" && (
                        <VRBlueprintDashboard
                          data={liveData}
                          callbacks={wrappedCallbacks}
                          onCollapse={() => collapseStation("blueprint")}
                          onDragMove={dragHandler}
                        />
                      )}
                      {st.id === "multichain" && (
                        <VRMultiChainDashboard
                          data={liveData}
                          callbacks={wrappedCallbacks}
                          onCollapse={() => collapseStation("multichain")}
                          onDragMove={dragHandler}
                        />
                      )}
                      {st.id === "graph" && (
                        <VRGraphDashboard
                          data={liveData}
                          callbacks={wrappedCallbacks}
                          onCollapse={() => collapseStation("graph")}
                          onDragMove={dragHandler}
                        />
                      )}
                      {st.id === "analytics" && (
                        <VRAnalyticsDashboard
                          data={liveData}
                          callbacks={wrappedCallbacks}
                          onCollapse={() => collapseStation("analytics")}
                          onDragMove={dragHandler}
                        />
                      )}
                      {st.id === "chat" && (
                        <VRChatDashboard
                          data={liveData}
                          callbacks={wrappedCallbacks}
                          onCollapse={() => collapseStation("chat")}
                          onDragMove={dragHandler}
                        />
                      )}
                      {st.id === "projects" && (
                        <VRProjectsDashboard
                          data={liveData}
                          callbacks={wrappedCallbacks}
                          onCollapse={() => collapseStation("projects")}
                          onDragMove={dragHandler}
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

      {/* Phone Full-Width Swipeable Focus Sheet (Clean Touch Experience on < 640px Screens) */}
      {isPhone && phoneSheetStation && (
        <div
          data-vr-compass="true"
          onTouchStart={(e) => {
            if (e.touches.length === 1) {
              phoneSwipeRef.current = {
                x: e.touches[0].clientX,
                y: e.touches[0].clientY,
              };
            }
          }}
          onTouchEnd={(e) => {
            const start = phoneSwipeRef.current;
            phoneSwipeRef.current = null;
            if (!start || e.changedTouches.length === 0) return;
            const dx = e.changedTouches[0].clientX - start.x;
            const dy = e.changedTouches[0].clientY - start.y;
            if (Math.abs(dx) > 64 && Math.abs(dx) > Math.abs(dy) * 1.4) {
              const curIdx = STATIONS.findIndex((s) => s.id === phoneSheetStation);
              if (curIdx >= 0) {
                const nextIdx =
                  (curIdx + (dx < 0 ? 1 : -1) + STATIONS.length) % STATIONS.length;
                focusAndOpenStation(STATIONS[nextIdx].id, true);
              }
            }
          }}
          className="fixed inset-x-2.5 top-[60px] bottom-[68px] z-[66] rounded-[14px] border border-[#00F59B]/65 bg-[#06121C]/96 backdrop-blur-xl p-3.5 shadow-[0_24px_70px_rgba(0,0,0,0.92)] flex flex-col overflow-hidden fade-slide-in"
        >
          {phoneSheetStation === "globe" && (
            <VRGlobeDashboard
              data={liveData}
              callbacks={wrappedCallbacks}
              onCollapse={() => setPhoneSheetStation(null)}
              fillHeight
            />
          )}
          {phoneSheetStation === "blueprint" && (
            <VRBlueprintDashboard
              data={liveData}
              callbacks={wrappedCallbacks}
              onCollapse={() => setPhoneSheetStation(null)}
              fillHeight
            />
          )}
          {phoneSheetStation === "multichain" && (
            <VRMultiChainDashboard
              data={liveData}
              callbacks={wrappedCallbacks}
              onCollapse={() => setPhoneSheetStation(null)}
              fillHeight
            />
          )}
          {phoneSheetStation === "graph" && (
            <VRGraphDashboard
              data={liveData}
              callbacks={wrappedCallbacks}
              onCollapse={() => setPhoneSheetStation(null)}
              fillHeight
            />
          )}
          {phoneSheetStation === "analytics" && (
            <VRAnalyticsDashboard
              data={liveData}
              callbacks={wrappedCallbacks}
              onCollapse={() => setPhoneSheetStation(null)}
              fillHeight
            />
          )}
          {phoneSheetStation === "chat" && (
            <VRChatDashboard
              data={liveData}
              callbacks={wrappedCallbacks}
              onCollapse={() => setPhoneSheetStation(null)}
              fillHeight
            />
          )}
          {phoneSheetStation === "projects" && (
            <VRProjectsDashboard
              data={liveData}
              callbacks={wrappedCallbacks}
              onCollapse={() => setPhoneSheetStation(null)}
              fillHeight
            />
          )}
        </div>
      )}

      {/* Left-Edge Stage Manager Rail: Pinned on Desktop, Auto-Peek Icon Dock on Split-Pane & Tablet */}
      {!isPhone && (
        <aside
          data-vr-compass="true"
          data-stage-mode={stageRailExpanded ? "expanded" : "peek"}
          aria-label="Quick screen switcher"
          onPointerDown={(e) => e.stopPropagation()}
          onMouseEnter={() => {
            if (!stageRailPinned) setStageRailHovered(true);
          }}
          onMouseLeave={() => {
            setStageRailHovered(false);
            setHoveredStageId(null);
          }}
          className="fixed left-2.5 top-[64px] bottom-[80px] z-[65] flex flex-col justify-center pointer-events-none"
        >
          {stageRailExpanded ? (
            <div className="pointer-events-auto relative flex flex-col max-h-full">
              <div className="flex items-center justify-between pl-2.5 pr-2 pb-1.5 shrink-0">
                <span className="text-[10px] font-semibold tracking-wide text-[#7DD3FC]/90">
                  Screens
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    aria-label={
                      stageRailPinned
                        ? "Switch screen switcher to auto-peek"
                        : "Pin screen switcher open"
                    }
                    onClick={() => {
                      setStageRailPinned((v) => !v);
                      if (stageRailPinned) setStageRailHovered(false);
                    }}
                    className={`h-5 w-5 rounded-[6px] border flex items-center justify-center cursor-pointer transition-colors ${
                      stageRailPinned
                        ? "border-[#00F59B]/55 bg-[#00F59B]/14 text-[#00F59B]"
                        : "border-[#94C5E8]/22 bg-[#06121C]/88 text-[#90A8BC] hover:text-[#EBF4FA]"
                    }`}
                  >
                    {stageRailPinned ? <Pin size={10} /> : <PinOff size={10} />}
                  </button>
                  <button
                    type="button"
                    aria-label="Hide screen switcher"
                    onClick={() => {
                      setStageRailPinned(false);
                      setStageRailHovered(false);
                    }}
                    className="h-5 w-5 rounded-[6px] border border-[#94C5E8]/22 bg-[#06121C]/88 text-[#90A8BC] hover:text-[#EBF4FA] hover:border-[#00F59B]/50 flex items-center justify-center cursor-pointer transition-colors"
                  >
                    <ChevronLeft size={12} />
                  </button>
                </div>
              </div>

              <div
                ref={stageRailScrollRef}
                className="flex flex-col gap-2 max-h-full py-1 pr-3 overflow-y-auto no-scrollbar"
              >
                {STATIONS.map((st) => {
                  const isOpen = expandedStations.has(st.id);
                  const isFacing = facingStation === st.id;
                  const isHovered = hoveredStageId === st.id;
                  const hasFannedStack =
                    st.id === "graph" ||
                    st.id === "multichain" ||
                    (st.id === "projects" && liveData.sessions.length > 1);
                  const badgeGrad =
                    st.id === "globe"
                      ? "from-[#00F59B]/35 to-[#0B4B3A] border-[#00F59B]/65 text-[#00F59B]"
                      : st.id === "blueprint"
                      ? "from-[#38BDF8]/35 to-[#0C3554] border-[#38BDF8]/65 text-[#7DD3FC]"
                      : st.id === "multichain"
                      ? "from-[#10B981]/35 to-[#083B33] border-[#00F59B]/60 text-[#34D399]"
                      : st.id === "graph"
                      ? "from-[#60A5FA]/35 to-[#162C54] border-[#7DD3FC]/65 text-[#BAE6FD]"
                      : st.id === "analytics"
                      ? "from-[#F59E0B]/35 to-[#4A2B07] border-[#F59E0B]/65 text-[#FCD34D]"
                      : st.id === "chat"
                      ? "from-[#00F59B]/35 to-[#0A3D36] border-[#00F59B]/65 text-[#6EE7B7]"
                      : "from-[#38BDF8]/32 to-[#132944] border-[#38BDF8]/60 text-[#93C5FD]";

                  return (
                    <div
                      key={st.id}
                      onMouseEnter={() => setHoveredStageId(st.id)}
                      onMouseLeave={() =>
                        setHoveredStageId((cur) => (cur === st.id ? null : cur))
                      }
                      style={{ perspective: "680px" }}
                      className="relative pl-2.5 pb-1 group shrink-0"
                    >
                      {/* macOS Stage Manager Fanned 3D Ghost Stack Cards behind Multi-View Stations */}
                      {hasFannedStack && (
                        <>
                          <div
                            aria-hidden="true"
                            style={{
                              transform: isHovered
                                ? "rotateY(10deg) translateX(13px) translateY(-2px) scale(0.94)"
                                : "rotateY(22deg) translateX(8px) scale(0.92)",
                              transformOrigin: "left center",
                            }}
                            className="pointer-events-none absolute left-2.5 top-0 w-[120px] h-[64px] rounded-[10px] border border-[#94C5E8]/16 bg-[#040D16]/70 transition-all duration-200"
                          />
                          <div
                            aria-hidden="true"
                            style={{
                              transform: isHovered
                                ? "rotateY(8deg) translateX(7px) translateY(-1px) scale(0.97)"
                                : "rotateY(22deg) translateX(4px) scale(0.96)",
                              transformOrigin: "left center",
                            }}
                            className="pointer-events-none absolute left-2.5 top-0 w-[120px] h-[64px] rounded-[10px] border border-[#38BDF8]/22 bg-[#05101B]/80 transition-all duration-200"
                          />
                        </>
                      )}

                      <button
                        type="button"
                        aria-label={`Jump to ${st.shortLabel}`}
                        onClick={() => focusAndOpenStation(st.id, true)}
                        style={{
                          transform: isHovered
                            ? "rotateY(6deg) translateX(6px) scale(1.05)"
                            : isFacing
                            ? "rotateY(12deg) translateX(4px) scale(1.02)"
                            : "rotateY(22deg) rotateX(1deg)",
                          transformOrigin: "left center",
                        }}
                        className={`relative z-[2] w-[120px] h-[64px] rounded-[10px] border backdrop-blur-xl text-left flex flex-col overflow-hidden cursor-pointer transition-all duration-200 shadow-[0_14px_30px_rgba(0,0,0,0.72)] ${
                          isFacing
                            ? "border-[#00F59B]/80 bg-[#071824]/95 shadow-[0_12px_28px_rgba(0,245,155,0.22)]"
                            : isOpen
                            ? "border-[#38BDF8]/60 bg-[#071420]/92"
                            : "border-[#94C5E8]/26 bg-[#06111B]/86 hover:border-[#00F59B]/65"
                        }`}
                      >
                        {/* Mini Window Header Bar */}
                        <div className="px-2 py-1 border-b border-white/10 bg-[#030A11]/85 flex items-center justify-between gap-1 shrink-0">
                          <span className="text-[9.5px] font-semibold text-[#EBF4FA] truncate">
                            {st.shortLabel}
                          </span>
                          {isOpen && (
                            <span className="h-1.5 w-1.5 rounded-full bg-[#00F59B] shrink-0 shadow-[0_0_6px_#00F59B]" />
                          )}
                        </div>

                        {/* Live Miniature Preview Content */}
                        <div className="flex-1 px-2 py-1 flex flex-col justify-center gap-0.5 overflow-hidden">
                          {st.id === "globe" && (
                            <>
                              <svg viewBox="0 0 88 18" className="w-full h-4 block">
                                <path
                                  d="M10,14 Q44,1 78,12"
                                  fill="none"
                                  stroke="#00F59B"
                                  strokeWidth="1.4"
                                  strokeDasharray="3 2"
                                />
                                <circle cx="10" cy="14" r="2.3" fill="#38BDF8" />
                                <circle cx="78" cy="12" r="2.5" fill="#00F59B" />
                              </svg>
                              <div className="pl-4 font-mono-code text-[8.5px] font-semibold text-[#BAE6FD] truncate">
                                {stats.stopCount > 0 ? stats.routeLabel : "No route yet"}
                              </div>
                            </>
                          )}

                          {st.id === "blueprint" && (
                            <>
                              <div className="flex items-center gap-1">
                                <span className="h-2 w-6 rounded-[2px] border border-[#38BDF8]/70 bg-[#38BDF8]/20" />
                                <span className="h-2.5 w-7 rounded-[2px] border border-[#00F59B]/75 bg-[#00F59B]/20" />
                                <span className="h-2 w-5 rounded-[2px] border border-[#F59E0B]/65 bg-[#F59E0B]/20" />
                              </div>
                              <div className="pl-4 font-mono-code text-[8.5px] text-[#90A8BC] truncate">
                                {liveData.hasProduct
                                  ? `${stats.partCount} parts · ${stats.productName}`
                                  : "No product yet"}
                              </div>
                            </>
                          )}

                          {st.id === "multichain" && (
                            <>
                              <svg viewBox="0 0 88 20" className="w-full h-4 block">
                                <line x1="16" y1="6" x2="44" y2="10" stroke="#F87171" strokeWidth="1" opacity="0.7" />
                                <line x1="16" y1="15" x2="44" y2="10" stroke="#F59E0B" strokeWidth="1" opacity="0.7" />
                                <line x1="44" y1="10" x2="74" y2="10" stroke="#00F59B" strokeWidth="1.2" />
                                <rect x="6" y="3" width="14" height="5" rx="1.5" fill="#7F1D1D" stroke="#F87171" strokeWidth="0.7" />
                                <rect x="6" y="12" width="14" height="5" rx="1.5" fill="#78350F" stroke="#F59E0B" strokeWidth="0.7" />
                                <rect x="36" y="7" width="16" height="6" rx="1.5" fill="#0C3554" stroke="#38BDF8" strokeWidth="0.8" />
                                <rect x="68" y="7" width="14" height="6" rx="1.5" fill="#064E3B" stroke="#00F59B" strokeWidth="0.8" />
                              </svg>
                              <div className="pl-4 font-mono-code text-[8.5px] text-[#6EE7B7] truncate">
                                5-tier chain
                              </div>
                            </>
                          )}

                          {st.id === "graph" && (
                            <>
                              <svg viewBox="0 0 88 20" className="w-full h-4 block">
                                <ellipse cx="44" cy="10" rx="28" ry="7.5" fill="none" stroke="#38BDF8" strokeWidth="0.8" opacity="0.45" />
                                <ellipse cx="44" cy="10" rx="16" ry="4.5" fill="none" stroke="#00F59B" strokeWidth="0.8" opacity="0.65" />
                                <circle cx="44" cy="10" r="3" fill="#00F59B" />
                                <circle cx="19" cy="9" r="1.8" fill="#F87171" />
                                <circle cx="67" cy="12" r="1.8" fill="#38BDF8" />
                                <circle cx="54" cy="5" r="1.6" fill="#F59E0B" />
                              </svg>
                              <div className="pl-4 font-mono-code text-[8.5px] text-[#BAE6FD] truncate">
                                {stats.nodeCount} nodes
                              </div>
                            </>
                          )}

                          {st.id === "analytics" && (
                            <>
                              <div className="flex items-end gap-1 h-4 pl-4">
                                <span className="w-2.5 h-2 rounded-t bg-[#38BDF8]/75" />
                                <span className="w-2.5 h-3.5 rounded-t bg-[#00F59B]/85" />
                                <span className="w-2.5 h-2.5 rounded-t bg-[#F59E0B]/80" />
                                <span className="w-2.5 h-4 rounded-t bg-[#F87171]/80" />
                                <span className="w-2.5 h-3 rounded-t bg-[#38BDF8]/75" />
                              </div>
                              <div className="pl-4 font-mono-code text-[8.5px] text-[#FCD34D] truncate">
                                {stats.activeRules} rules · {stats.liveRecalls} alerts
                              </div>
                            </>
                          )}

                          {st.id === "chat" && (
                            <>
                              <div className="grid gap-1">
                                <div className="h-1.5 w-14 rounded-full bg-[#00F59B]/40 ml-auto" />
                                <div className="h-1.5 w-14 rounded-full bg-[#94C5E8]/35 ml-4" />
                              </div>
                              <div className="pl-4 text-[8.5px] font-medium text-[#C2D6E6] truncate">
                                {stats.productName}
                              </div>
                            </>
                          )}

                          {st.id === "projects" && (
                            <>
                              <div className="grid gap-1 pl-4">
                                <div className="h-1.5 w-16 rounded bg-[#38BDF8]/35" />
                                <div className="h-1.5 w-12 rounded bg-[#94C5E8]/28" />
                              </div>
                              <div className="pl-4 font-mono-code text-[8.5px] text-[#93C5FD] truncate">
                                {liveData.sessions.length} saved
                              </div>
                            </>
                          )}
                        </div>
                      </button>

                      {/* Overlapping Bottom-Left App Icon Badge (macOS Stage Manager Style) */}
                      <div
                        className={`pointer-events-none absolute left-0.5 bottom-0 z-10 h-6 w-6 rounded-[7px] border bg-gradient-to-br backdrop-blur-md shadow-[0_6px_14px_rgba(0,0,0,0.8)] flex items-center justify-center transition-transform duration-200 ${badgeGrad} ${
                          isHovered || isFacing ? "scale-110" : ""
                        }`}
                      >
                        {st.id === "globe" && <Globe size={12} />}
                        {st.id === "blueprint" && <Box size={12} />}
                        {st.id === "multichain" && <GitBranch size={12} />}
                        {st.id === "graph" && <Network size={12} />}
                        {st.id === "analytics" && <Activity size={12} />}
                        {st.id === "chat" && <MessageSquare size={12} />}
                        {st.id === "projects" && <FolderOpen size={12} />}
                      </div>

                      {/* Quick Hover Close Button for Open Screens */}
                      {isOpen && (
                        <button
                          type="button"
                          aria-label={`Close ${st.shortLabel} from rail`}
                          onClick={(e) => {
                            e.stopPropagation();
                            collapseStation(st.id);
                          }}
                          className="opacity-0 group-hover:opacity-100 absolute right-0 -top-1 z-20 h-4 w-4 rounded-full border border-[#F87171]/60 bg-[#2B0C10]/95 text-[#FECACA] hover:bg-[#7F1D1D] flex items-center justify-center cursor-pointer transition-opacity shadow-md"
                        >
                          <X size={9} />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Subtle Bottom Scroll Cue when Viewport Height Overflows */}
              {railCanScrollDown && (
                <button
                  type="button"
                  aria-label="Scroll more screens"
                  onClick={() => {
                    stageRailScrollRef.current?.scrollBy({
                      top: 140,
                      behavior: "smooth",
                    });
                  }}
                  className="mx-auto mt-0.5 px-2 py-0.5 rounded-full border border-[#38BDF8]/35 bg-[#06121C]/92 text-[9px] font-semibold text-[#7DD3FC] inline-flex items-center gap-0.5 cursor-pointer hover:border-[#00F59B] shadow-md"
                >
                  <ChevronDown size={10} />
                  <span>More</span>
                </button>
              )}
            </div>
          ) : (
            /* Compact Auto-Peek Slim Icon Dock on Split-Pane & Tablet (Hover or Tap to Fan Out!) */
            <div className="pointer-events-auto flex flex-col items-center gap-1.5 rounded-[12px] border border-[#94C5E8]/24 bg-[#06121C]/88 backdrop-blur-xl p-1.5 shadow-[0_14px_34px_rgba(0,0,0,0.8)]">
              <button
                type="button"
                aria-label="Show screen switcher"
                onClick={() => setStageRailPinned(true)}
                className="h-6 w-7 rounded-[6px] border border-[#94C5E8]/20 bg-[#0D1924]/80 text-[#7DD3FC] hover:text-[#00F59B] hover:border-[#00F59B]/55 flex items-center justify-center cursor-pointer"
              >
                <ChevronRight size={12} />
              </button>
              {STATIONS.map((st) => {
                const isOpen = expandedStations.has(st.id);
                const isFacing = facingStation === st.id;
                return (
                  <button
                    key={st.id}
                    type="button"
                    aria-label={`Jump to ${st.shortLabel}`}
                    onClick={() => focusAndOpenStation(st.id, true)}
                    className={`relative h-7 w-7 rounded-[7px] border flex items-center justify-center cursor-pointer transition-all ${
                      isFacing
                        ? "border-[#00F59B]/75 bg-[#00F59B]/18 text-[#00F59B] scale-105"
                        : isOpen
                        ? "border-[#38BDF8]/55 bg-[#0C2A3E]/85 text-[#BAE6FD]"
                        : "border-[#94C5E8]/18 bg-[#0B1622]/80 text-[#90A8BC] hover:text-[#EBF4FA] hover:border-[#38BDF8]/45"
                    }`}
                  >
                    {st.id === "globe" && <Globe size={13} />}
                    {st.id === "blueprint" && <Box size={13} />}
                    {st.id === "multichain" && <GitBranch size={13} />}
                    {st.id === "graph" && <Network size={13} />}
                    {st.id === "analytics" && <Activity size={13} />}
                    {st.id === "chat" && <MessageSquare size={13} />}
                    {st.id === "projects" && <FolderOpen size={13} />}
                    {isOpen && (
                      <span className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-[#00F59B] border border-[#03070B]" />
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </aside>
      )}

      {/* Draggable Country Hub Strip Inside 360° VR (Drop Directly Onto Blueprint Parts, 2D Multi-Chain, or Globe) */}
      {hubTrayOpen && (
        <div
          data-vr-compass="true"
          className="fixed bottom-[66px] left-1/2 -translate-x-1/2 z-[71] max-w-[95vw] rounded-[11px] border border-[#00F59B]/40 bg-[#061018]/96 backdrop-blur-xl px-2.5 py-2 flex items-center gap-1.5 overflow-x-auto no-scrollbar shadow-[0_18px_48px_rgba(0,0,0,0.85)] fade-slide-in"
        >
          <span className="text-[10px] font-semibold text-[#7DD3FC] px-1 shrink-0">
            Drag hub onto part or chain
          </span>
          {DRAGGABLE_HUBS.map((hub) => (
            <div
              key={hub.id}
              draggable
              role="button"
              tabIndex={0}
              onDragStart={(e) => {
                e.dataTransfer.setData(SPATIAL_HUB_MIME, hub.id);
                e.dataTransfer.setData("text/plain", hub.id);
                e.dataTransfer.effectAllowed = "copy";
              }}
              onClick={() => {
                if (facingStation === "globe") {
                  callbacks.onAddHubWithRole(hub.id, "origin");
                } else {
                  const firstPart = liveData.supplyChain?.components?.[0];
                  if (firstPart) callbacks.onOverridePartHub(firstPart.id, hub.id);
                }
              }}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-[7px] border border-[#94C5E8]/24 bg-[#0D1924]/90 text-[#EBF4FA] hover:border-[#00F59B] hover:text-[#00F59B] text-[11px] font-semibold whitespace-nowrap select-none cursor-grab active:cursor-grabbing shrink-0"
            >
              <GripVertical size={10} className="text-[#7C8E9E]" />
              <span>{hub.name}</span>
              <span className="font-mono-code text-[10px] text-[#90A8BC]">
                ~{hub.tariffPct}%
              </span>
            </div>
          ))}
        </div>
      )}

      {/* Bottom 360° VR Compass, Flight Depth, Draggable Hubs & Easy Close Controls */}
      <div
        data-vr-compass="true"
        className="fixed bottom-4 left-1/2 -translate-x-1/2 z-[70] w-max max-w-[96vw] rounded-[12px] border border-[#94C5E8]/26 bg-[#061018]/96 backdrop-blur-xl px-2.5 py-1.5 flex items-center gap-1.5 shadow-[0_18px_50px_rgba(0,0,0,0.88)]"
      >
        <div className="inline-flex items-center gap-1 pr-1.5 border-r border-[#94C5E8]/20 shrink-0">
          <Compass size={13} className="text-[#00F59B]" />
          <span
            ref={headingElRef}
            className="font-mono-code text-[11px] font-semibold text-[#EBF4FA] w-8 text-center"
          >
            0°
          </span>
          <span
            ref={depthElRef}
            className="font-mono-code text-[10px] text-[#7DD3FC] hidden lg:inline w-9 text-right"
          >
            0.0m
          </span>
        </div>

        {isPhone || isTablet ? (
          <div className="relative flex items-center gap-1 shrink-0">
            <button
              type="button"
              aria-label="Previous screen"
              onClick={() => {
                const idx = STATIONS.findIndex((s) => s.id === facingStation);
                const prev = STATIONS[(idx - 1 + STATIONS.length) % STATIONS.length];
                setStationMenuOpen(false);
                focusAndOpenStation(prev.id, true);
              }}
              className="h-7 w-6 rounded-[7px] border border-[#94C5E8]/22 bg-[#0D1924]/80 text-[#90A8BC] hover:text-[#00F59B] flex items-center justify-center cursor-pointer"
            >
              <ChevronLeft size={12} />
            </button>

            <button
              type="button"
              aria-label="Choose screen"
              aria-expanded={stationMenuOpen}
              onClick={() => {
                setStationMenuOpen((v) => !v);
                setToolsMenuOpen(false);
              }}
              className="h-7 px-2.5 rounded-[7px] border border-[#00F59B]/55 bg-[#00F59B]/16 text-[#00F59B] text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <span>
                {STATIONS.find((s) => s.id === facingStation)?.shortLabel ?? "Globe"}
              </span>
              <ChevronDown size={11} />
            </button>

            <button
              type="button"
              aria-label="Next screen"
              onClick={() => {
                const idx = STATIONS.findIndex((s) => s.id === facingStation);
                const next = STATIONS[(idx + 1) % STATIONS.length];
                setStationMenuOpen(false);
                focusAndOpenStation(next.id, true);
              }}
              className="h-7 w-6 rounded-[7px] border border-[#94C5E8]/22 bg-[#0D1924]/80 text-[#90A8BC] hover:text-[#00F59B] flex items-center justify-center cursor-pointer"
            >
              <ChevronRight size={12} />
            </button>

            {stationMenuOpen && (
              <div className="absolute bottom-9 left-1/2 -translate-x-1/2 z-[72] w-48 rounded-[10px] border border-[#94C5E8]/28 bg-[#061018]/98 backdrop-blur-xl p-1.5 grid gap-1 shadow-[0_18px_48px_rgba(0,0,0,0.92)] fade-slide-in">
                {STATIONS.map((st) => {
                  const open =
                    expandedStations.has(st.id) || phoneSheetStation === st.id;
                  const active = facingStation === st.id;
                  return (
                    <div
                      key={st.id}
                      className={`rounded-[7px] flex items-center justify-between gap-1 ${
                        active
                          ? "bg-[#00F59B]/16 text-[#00F59B]"
                          : "text-[#EBF4FA] hover:bg-[#0D1924]"
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setStationMenuOpen(false);
                          focusAndOpenStation(st.id, true);
                        }}
                        className="flex-1 px-2.5 py-1.5 text-left text-[11px] font-semibold inline-flex items-center gap-2 cursor-pointer"
                      >
                        {st.id === "globe" && <Globe size={12} />}
                        {st.id === "blueprint" && <Box size={12} />}
                        {st.id === "multichain" && <GitBranch size={12} />}
                        {st.id === "graph" && <Network size={12} />}
                        {st.id === "analytics" && <Activity size={12} />}
                        {st.id === "chat" && <MessageSquare size={12} />}
                        {st.id === "projects" && <FolderOpen size={12} />}
                        <span className="truncate">{st.shortLabel}</span>
                      </button>
                      {open && (
                        <button
                          type="button"
                          aria-label={`Close ${st.shortLabel}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            collapseStation(st.id);
                          }}
                          className="pr-2 pl-1 py-1.5 text-[#90A8BC] hover:text-[#FECACA] cursor-pointer"
                        >
                          <X size={11} />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        ) : (
          <div className="flex items-center gap-0.5 overflow-x-auto no-scrollbar">
            {STATIONS.map((st) => {
              const open = expandedStations.has(st.id);
              const active = facingStation === st.id;
              return (
                <div
                  key={st.id}
                  className={`rounded-[7px] text-[10.5px] font-semibold whitespace-nowrap transition-colors inline-flex items-center shrink-0 ${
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
                    className="px-1.5 py-1 inline-flex items-center gap-1 cursor-pointer"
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
                      className="pr-1 pl-0.5 py-1 text-[#90A8BC] hover:text-[#FECACA] cursor-pointer inline-flex items-center"
                    >
                      <X size={10} />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Compact Tools Popover for Split-Pane / Tablet / Phone so Bottom Bar NEVER Clips */}
        {isCompactBar ? (
          <div className="relative shrink-0">
            <button
              type="button"
              aria-label="Room tools"
              aria-expanded={toolsMenuOpen}
              onClick={() => setToolsMenuOpen((v) => !v)}
              className={`h-7 px-2 rounded-[7px] border text-[10px] font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors ${
                toolsMenuOpen || hubTrayOpen
                  ? "border-[#00F59B]/60 bg-[#00F59B]/16 text-[#00F59B]"
                  : "border-[#94C5E8]/22 bg-[#0D1924]/80 text-[#7DD3FC] hover:border-[#00F59B]/50"
              }`}
            >
              <MoreHorizontal size={12} />
              <span className="hidden sm:inline">Tools</span>
            </button>
            {toolsMenuOpen && (
              <div className="absolute bottom-9 right-0 z-[72] w-40 rounded-[10px] border border-[#94C5E8]/26 bg-[#061018]/98 backdrop-blur-xl p-1.5 grid gap-1 shadow-[0_18px_48px_rgba(0,0,0,0.92)] fade-slide-in">
                <button
                  type="button"
                  onClick={() => {
                    setHubTrayOpen((v) => !v);
                    setToolsMenuOpen(false);
                  }}
                  className="px-2.5 py-1.5 rounded-[7px] text-left text-[11px] font-semibold text-[#7DD3FC] hover:bg-[#0D1924] flex items-center gap-2 cursor-pointer"
                >
                  <Layers size={12} />
                  <span>{hubTrayOpen ? "Hide hubs" : "Draggable hubs"}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    toggleOverviewZoom();
                    setToolsMenuOpen(false);
                  }}
                  className="px-2.5 py-1.5 rounded-[7px] text-left text-[11px] font-semibold text-[#EBF4FA] hover:bg-[#0D1924] flex items-center gap-2 cursor-pointer"
                >
                  {zoomedIn ? <Minimize2 size={12} /> : <Maximize2 size={12} />}
                  <span>{zoomedIn ? "Wide view" : "Zoom in"}</span>
                </button>
                {traveledAway && (
                  <button
                    type="button"
                    onClick={() => {
                      flyBackToCenter();
                      setToolsMenuOpen(false);
                    }}
                    className="px-2.5 py-1.5 rounded-[7px] text-left text-[11px] font-semibold text-[#BAE6FD] hover:bg-[#0D1924] flex items-center gap-2 cursor-pointer"
                  >
                    <Navigation size={12} />
                    <span>Center room</span>
                  </button>
                )}
                {(expandedStations.size > 0 || phoneSheetStation) && (
                  <button
                    type="button"
                    onClick={() => collapseAllStations()}
                    className="px-2.5 py-1.5 rounded-[7px] text-left text-[11px] font-semibold text-[#FECACA] hover:bg-[#3F1215]/70 flex items-center gap-2 cursor-pointer"
                  >
                    <X size={12} />
                    <span>Close all</span>
                  </button>
                )}
              </div>
            )}
          </div>
        ) : (
          <>
            <button
              type="button"
              aria-pressed={hubTrayOpen}
              onClick={() => setHubTrayOpen((v) => !v)}
              className={`h-7 px-2 rounded-[7px] border text-[10px] font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0 transition-colors ${
                hubTrayOpen
                  ? "border-[#00F59B]/60 bg-[#00F59B]/16 text-[#00F59B]"
                  : "border-[#94C5E8]/22 bg-[#0D1924]/80 text-[#7DD3FC] hover:border-[#00F59B]/50"
              }`}
            >
              <Layers size={11} />
              <span>Hubs</span>
            </button>

            {traveledAway && (
              <button
                type="button"
                aria-label="Return to room center"
                onClick={flyBackToCenter}
                className="h-7 px-2 rounded-[7px] border border-[#38BDF8]/40 bg-[#0C2A3E]/80 text-[#BAE6FD] hover:border-[#00F59B] text-[10px] font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0"
              >
                <Navigation size={10} />
                <span>Center</span>
              </button>
            )}

            {hasCustomLayout && (
              <button
                type="button"
                aria-label="Reset moved panels"
                onClick={() => setStationOffsets({})}
                className="h-7 w-7 rounded-[7px] border border-[#94C5E8]/22 bg-[#0D1924]/80 text-[#90A8BC] hover:text-[#00F59B] flex items-center justify-center cursor-pointer shrink-0"
              >
                <RotateCcw size={11} />
              </button>
            )}

            <button
              type="button"
              aria-label={zoomedIn ? "Zoom out 360 room" : "Zoom in 360 room"}
              onClick={toggleOverviewZoom}
              className="h-7 px-2 rounded-[7px] border border-[#94C5E8]/22 bg-[#0D1924]/80 text-[#90A8BC] hover:text-[#00F59B] text-[10px] font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0"
            >
              {zoomedIn ? <Minimize2 size={11} /> : <Maximize2 size={11} />}
              <span>{zoomedIn ? "Wide" : "Zoom"}</span>
            </button>

            {expandedStations.size > 0 && (
              <button
                type="button"
                aria-label="Close all dashboards"
                onClick={collapseAllStations}
                className="h-7 px-2 rounded-[7px] border border-[#F87171]/38 bg-[#3F1215]/45 text-[#FECACA] hover:border-[#F87171] hover:bg-[#3F1215]/75 text-[10px] font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0"
              >
                <X size={11} />
                <span>Close all</span>
              </button>
            )}
          </>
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
