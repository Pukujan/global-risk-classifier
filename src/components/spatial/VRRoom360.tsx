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
  GripVertical,
  Layers,
  Maximize2,
  MessageSquare,
  Minimize2,
  Navigation,
  Network,
  RotateCcw,
  X,
} from "lucide-react";
import type { SpatialWorkspace } from "../../state/appMachine.js";
import type { GyroState } from "./useGyroscope.js";
import type { CockpitPreviewStats } from "./SpatialCockpit.js";
import { DRAGGABLE_HUBS, SPATIAL_HUB_MIME } from "./hubCatalog.js";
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
    shortLabel: "Projects 180°",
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
    shortLabel: "Analytics Up",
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
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);

    return () => {
      window.removeEventListener("wheel", onWindowWheel);
      dom.removeEventListener("pointerdown", onPointerDown, true);
      dom.removeEventListener("contextmenu", onContextMenu);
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
    // Fly smoothly into a crisp front-row vantage ~9.8m away from the station (even if you were behind it!)
    const approachDist = openDashboard ? Math.max(0, effRadius - 9.8) : 0;
    const anchorPos = sphericalToCartesian(effYaw, effPitch, approachDist);
    flightTargetRef.current = { yawDeg: effYaw, pitchDeg: effPitch, anchorPos };

    if (openDashboard) {
      setExpandedStations((prev) => {
        const next = new Set(prev);
        next.add(id);
        return next;
      });
      targetFovRef.current = 54;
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
    setHubTrayOpen(false);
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
          const isExpanded = expandedStations.has(st.id);
          const isFacing = facingStation === st.id;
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
        className="fixed bottom-4 left-1/2 -translate-x-1/2 z-[70] max-w-[97vw] rounded-[12px] border border-[#94C5E8]/26 bg-[#061018]/96 backdrop-blur-xl px-3 py-2 flex items-center gap-2 shadow-[0_18px_50px_rgba(0,0,0,0.88)]"
      >
        <div className="inline-flex items-center gap-1.5 pr-2 border-r border-[#94C5E8]/20 shrink-0">
          <Compass size={14} className="text-[#00F59B]" />
          <span
            ref={headingElRef}
            className="font-mono-code text-xs font-semibold text-[#EBF4FA] w-8 text-center"
          >
            0°
          </span>
          <span
            ref={depthElRef}
            className="font-mono-code text-[10px] text-[#7DD3FC] hidden md:inline w-10 text-right"
          >
            0.0m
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
          aria-pressed={hubTrayOpen}
          onClick={() => setHubTrayOpen((v) => !v)}
          className={`h-7 px-2 rounded-[7px] border text-[10px] font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0 transition-colors ${
            hubTrayOpen
              ? "border-[#00F59B]/60 bg-[#00F59B]/16 text-[#00F59B]"
              : "border-[#94C5E8]/22 bg-[#0D1924]/80 text-[#7DD3FC] hover:border-[#00F59B]/50"
          }`}
        >
          <Layers size={11} />
          <span className="hidden sm:inline">Hubs</span>
        </button>

        {traveledAway && (
          <button
            type="button"
            aria-label="Return to room center"
            onClick={flyBackToCenter}
            className="h-7 px-2 rounded-[7px] border border-[#38BDF8]/40 bg-[#0C2A3E]/80 text-[#BAE6FD] hover:border-[#00F59B] text-[10px] font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0"
          >
            <Navigation size={10} />
            <span className="hidden md:inline">Center</span>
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
