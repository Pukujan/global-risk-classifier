import {useNavigate, useRouterState} from "@tanstack/react-router";
import {SupplyDisplay} from "./SupplyDisplay.js";
import {
  LabDock,
  ShowroomWall,
  Workshop,
  labAction,
  labButton,
  labDrawer,
  labHeader,
  labSheetPadding,
  labTitle,
  type LabMenu,
} from "./Workshop.js";
import {finishes, type Finish} from "./machinery.js";
import { useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Float, Grid, Html, OrbitControls } from "@react-three/drei";
import * as THREE from "three";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";
import {
  Activity,
  Box,
  ArrowLeft,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Compass,
  FolderOpen,
  GitBranch,
  Globe,
  Layers,
  Maximize2,
  MessageSquare,
  Minimize2,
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
import { useScreenProfile } from "./useScreenProfile.js";
import {
  CenterpieceHologram3D,
  type CenterpieceStationAnchor,
} from "./CenterpieceHologram3D.js";
import {
  VRAnalyticsDashboard,
  VRBlueprintDashboard,
  VRChatDashboard,
  VRGlobeDashboard,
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
const STATION_ICONS = {
  globe: Globe, blueprint: Box, multichain: GitBranch, projects: FolderOpen,
  graph: Network, chat: MessageSquare, analytics: Activity,
};
const STATIONS: StationSpec[] = [
  {
    id: "globe",
    label: "3D Globe · 0° Front",
    shortLabel: "Globe",
    yawDeg: 0,
    pitchDeg: -4,
    restRadius: 10.6,
    expandedRadius: 9.6,
    accent: "#78D5E3",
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
    accent: "#78D5E3",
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
    accent: "#78D5E3",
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
    accent: "#78D5E3",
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
    accent: "#78D5E3",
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
    accent: "#78D5E3",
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
    accent: "#78D5E3",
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
}: {
  kind: StationId;
  color: string;
}) {
  const ref = useRef<THREE.Group>(null);
  useFrame((_, delta) => {
    if (!ref.current) return;
    ref.current.rotation.y += delta * 0.5;
    if (kind === "graph" || kind === "blueprint") {
      ref.current.rotation.x += delta * 0.2;
    }
  });

  const yPos = 1.65;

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
            <meshBasicMaterial color="#78D5E3" transparent opacity={0.65} />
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
            <meshBasicMaterial color="#78D5E3" wireframe transparent opacity={0.66} />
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
            <meshBasicMaterial color="#F1F5F9" wireframe />
          </mesh>
          {[
            [0.54, 0.14, 0],
            [-0.5, -0.16, 0.24],
            [0.1, 0.36, -0.44],
          ].map((p, idx) => (
            <mesh key={idx} position={p as [number, number, number]}>
              <icosahedronGeometry args={[0.1, 1]} />
              <meshBasicMaterial
                color={idx === 1 ? "#94A3B8" : "#78D5E3"}
              />
            </mesh>
          ))}
        </group>
      </Float>
    );
  }

  return null;
}

function DomeEnvironment({ still }: { still: boolean }) {
  // Keep the wall beyond the 22 m flight limit.
  return (
    <group>
      <ShowroomWall freeFlight radius={26} floor={-4.4} height={16} />
      <Grid
        position={[0, -4.39, 0]}
        args={[52, 52]}
        cellSize={2.6}
        cellThickness={0.45}
        cellColor="#29384A"
        sectionSize={5.2}
        sectionThickness={0.75}
        sectionColor="#445469"
        fadeDistance={26}
        fadeStrength={1.5}
      />
      {[2.2, 4.6, 8.8].map((radius) => (
        <mesh key={radius} rotation={[-Math.PI / 2, 0, 0]} position={[0, -4.38, 0]}>
          <ringGeometry args={[radius, radius + 0.025, 128]} />
          <meshBasicMaterial color="#78D5E3" transparent opacity={still ? 0.12 : 0.23} side={THREE.DoubleSide} />
        </mesh>
      ))}
    </group>
  );
}

/**
 * Animated 3D station mount supporting smooth expand depth glide + user drag-and-drop 3D repositioning
 */
function AnimatedStationGroup({
  station,
  still,
  expanded,
  isFacing,
  offset,
  children,
}: {
  station: StationSpec;
  still: boolean;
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

  useFrame((_, delta) => {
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
      const blend = still ? 1 : 1 - Math.exp(-10 * delta);
      c.yaw += (tYaw - c.yaw) * blend;
      c.pitch += (tPitch - c.pitch) * blend;
      c.radius += (tRadius - c.radius) * blend;
      const pos = sphericalToCartesian(c.yaw, c.pitch, c.radius);
      grp.position.set(pos[0], pos[1], pos[2]);
      grp.lookAt(0, 0, 0);
    }
  });

  return (
    <group ref={groupRef} position={initialPos} rotation={initialRot}>
      {/* Thin rim on the rear of each spatial window. */}
      <mesh position={[0, 0, -0.14]}>
        <planeGeometry args={expanded ? [6.4, 5.2] : [3.8, 2.5]} />
        <meshBasicMaterial
          color={station.accent}
          side={THREE.BackSide}
          transparent
          opacity={expanded ? 0.34 : isFacing ? 0.28 : 0.14}
        />
      </mesh>
      <mesh position={[0, 0, -0.19]}>
        <planeGeometry args={expanded ? [6.2, 5.0] : [3.6, 2.3]} />
        <meshBasicMaterial
          color="#090D13"
          side={THREE.BackSide}
          transparent
          opacity={0.78}
        />
      </mesh>
      {!still && !expanded && <MiniHologramProp kind={station.id} color={station.accent} />}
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
  still,
  stationOffsets,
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
  still: boolean;
  stationOffsets: Partial<Record<StationId, StationOffset>>;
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
        vec: new THREE.Vector3(...sphericalToCartesian(
          st.yawDeg + (stationOffsets[st.id]?.dYaw ?? 0),
          THREE.MathUtils.clamp(st.pitchDeg + (stationOffsets[st.id]?.dPitch ?? 0), -34, 74),
          1
        )),
      })),
    [stationOffsets]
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
      flightTargetRef.current = null;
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
      if (e.metaKey || e.ctrlKey || e.altKey || e.defaultPrevented) return;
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

    const blend = still ? 1 : 1 - Math.exp(-7 * dt);
    // Smooth camera FOV glide
    if (camera instanceof THREE.PerspectiveCamera) {
      if (Math.abs(camera.fov - targetFovRef.current) > 0.05) {
        camera.fov += (targetFovRef.current - camera.fov) * blend;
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
    if (flightTargetRef.current) velRef.current.set(0, 0, 0);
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
      velRef.current.multiplyScalar(still ? 0 : 0.84);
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
      anchorRef.current.lerp(desiredAnchorRef.current, blend);
      // Keep a constant orbit radius even when moving to the opposite station.
      const from = new THREE.Spherical().setFromVector3(currentOffset);
      const to = new THREE.Spherical().setFromVector3(desiredCamOffsetRef.current);
      const turn = to.theta - from.theta;
      from.theta += Math.atan2(Math.sin(turn), Math.cos(turn)) * blend;
      from.phi += (to.phi - from.phi) * blend;
      from.radius = to.radius;
      currentOffset.setFromSpherical(from);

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
      const label = `${deg}°`;
      if (headingElRef.current.textContent !== label) headingElRef.current.textContent = label;
    }
    const travelDist = anchorRef.current.length();
    if (depthElRef.current) {
      const label = `${travelDist.toFixed(1)}m`;
      if (depthElRef.current.textContent !== label) depthElRef.current.textContent = label;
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
      enableDamping={!still}
      dampingFactor={0.08}
      rotateSpeed={-0.6}
      minPolarAngle={0.22}
      maxPolarAngle={Math.PI - 0.34}
    />
  );
}

export function VRRoom360(props: Omit<React.ComponentProps<typeof Panorama>, "onLab"> & {requestMotion: () => Promise<boolean>}) {
  const navigate = useNavigate();
  const panorama = useRouterState({ select: state => state.location.search.room === "panorama" });
  const switchRoom = () => void navigate({
    to: "/vr",
    search: prev => ({ ...prev, room: panorama ? undefined : "panorama" as const }),
  });
  return panorama
    ? <Panorama {...props} onLab={switchRoom}/>
    : <Workshop {...props} onPanorama={switchRoom}/>;
}

function Panorama({
  workspace,
  focusRequest,
  stats,
  liveData,
  callbacks,
  gyroRef,
  gyroEnabled,
  onToggleGyro,
  onExit,
  onLab,
}: {
  workspace: SpatialWorkspace;
  focusRequest?: { station: StationId; seq: number } | null;
  stats: CockpitPreviewStats;
  liveData: VRLiveDashboardData;
  callbacks: VRLiveDashboardCallbacks;
  gyroRef: React.MutableRefObject<GyroState>;
  gyroEnabled: boolean;
  onToggleGyro?: () => void;
  onExit: () => void;
  onLab: () => void;
}) {
  const screen = useScreenProfile();
  const isPhone = screen.tier === "phone";
  const isTablet = screen.tier === "tablet";
  const [reducedMotion, setReducedMotion] = useState(
    () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setReducedMotion(query.matches);
    query.addEventListener("change", sync);
    return () => query.removeEventListener("change", sync);
  }, []);

  const [facingStation, setFacingStation] = useState<StationId>(workspace);
  const [expandedStations, setExpandedStations] = useState<Set<StationId>>(
    () => new Set()
  );
  const [stationOffsets, setStationOffsets] = useState<
    Partial<Record<StationId, StationOffset>>
  >({});
  const [zoomedIn, setZoomedIn] = useState(false);
  const [traveledAway, setTraveledAway] = useState(false);
  const [menu, setMenu] = useState<LabMenu>(null);
  const [stageRailPinned, setStageRailPinned] = useState(false);
  const [stageRailHovered, setStageRailHovered] = useState(false);
  const [hoveredStageId, setHoveredStageId] = useState<StationId | null>(null);
  const [railCanScrollDown, setRailCanScrollDown] = useState(false);
  const [focusSheet, setFocusSheet] = useState<StationId | null>(
    null
  );

  // Sync default pin state when crossing between desktop and split/tablet breakpoints
  useEffect(() => {
    setStageRailPinned(false);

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

  const initialStation = STATIONS.find((station) => station.id === workspace) ?? STATIONS[0];
  const flightTargetRef = useRef<FlightCommand | null>({
    yawDeg: initialStation.yawDeg,
    pitchDeg: initialStation.pitchDeg,
    anchorPos: [0, 0, 0],
  });
  const targetFovRef = useRef<number>(68);
  const headingElRef = useRef<HTMLSpanElement>(null);
  const depthElRef = useRef<HTMLSpanElement>(null);
  const bgTapRef = useRef<{ x: number; y: number } | null>(null);

  const [finish,setFinish] = useState<Finish>("Technical");
  const [inspecting, setInspecting] = useState(false);
  const reading = expandedStations.size > 0 || Boolean(focusSheet);
  // Drei scales transformed HTML with canvas height. Bound its width at
  // the standard focus distance so portrait displays can still see the edges.
  const canvasHeight = Math.max(1, screen.height);
  const focusScale = Math.min(5.2, (screen.width - 48) * 3800 / (580 * canvasHeight));
  const previewScale = Math.min(6.8, (screen.width - 32) * 4100 / (342 * canvasHeight));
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
    setInspecting(false);
    setMenu(null);
    const st = STATIONS.find((s) => s.id === id);
    if (!st) return;
    const off = stationOffsets[id];
    const effYaw = st.yawDeg + (off?.dYaw ?? 0);
    const effPitch = THREE.MathUtils.clamp(st.pitchDeg + (off?.dPitch ?? 0), -34, 74);
    const effRadius =
      (openDashboard ? st.expandedRadius : st.restRadius) + (off?.dRadius ?? 0);

    setFacingStation(id);
    if (openDashboard && (isPhone || id === "graph" || (isTablet && id === "chat"))) {
      setFocusSheet(id);
      return;
    }
    setFocusSheet(null);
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

  const stepStation = (direction: number) => {
    const index = STATIONS.findIndex((s) => s.id === facingStation);
    focusAndOpenStation(STATIONS[(index + direction + STATIONS.length) % STATIONS.length].id);
  };

  const collapseStation = (id: StationId) => {
    if (focusSheet === id) setFocusSheet(null);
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
    setFocusSheet(null);
    setExpandedStations(new Set());
    setMenu(null);
    targetFovRef.current = 68;
    setZoomedIn(false);
  };

  const inspectProduct = () => {
    collapseAllStations();
    setInspecting(true);
    // Look down at the assembly from outside its orbit. Allow extra distance
    // in portrait so both ends of the exploded assembly fit in the frame.
    const distance = Math.max(4.4, 3.6 * canvasHeight / Math.max(screen.width, 1));
    const pitchDeg = -28;
    const [x, y, z] = sphericalToCartesian(0, pitchDeg, -Math.min(16, distance));
    flightTargetRef.current = { yawDeg: 0, pitchDeg, anchorPos: [x, y - 1.75, z] };
  };

  const flyBackToCenter = () => {
    setInspecting(false);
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

  // Escape closes open VR dashboards cleanly first before exiting the 360° room
  useEffect(() => {
    if (!inspecting && !reading && !menu) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (document.querySelector('[aria-label="Node details"]')) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        if (menu) {
          setMenu(null);
        } else if (inspecting) {
          flyBackToCenter();
        } else {
          collapseAllStations();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [inspecting, facingStation, reading, menu]);

  // Allow top bar or internal buttons to smoothly turn & open any station right inside the 360° room!
  useEffect(() => {
    if (!focusRequest) return;
    focusAndOpenStation(focusRequest.station, true);
  }, [focusRequest]);

  const wrappedCallbacks: VRLiveDashboardCallbacks = {
    ...callbacks,
    onFocusStation: (id) => focusAndOpenStation(id, true),
    onEnterFullScreen: (id, mode) => setFocusSheet(id === "graph" && mode === "2d" ? "multichain" : id),
    onEnterFocusPanel: (id) => setFocusSheet(id),
  };

  return (
    <div
      data-vr-overview="true"
      className="fixed inset-0 z-30 bg-[#05080D] text-[#F1F5F9] overflow-hidden select-none fade-slide-in"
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
            if (menu) {
              setMenu(null);
              return;
            }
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
        <color attach="background" args={["#070A0E"]} />
        <fog attach="fog" args={["#070A0E", 20, 52]} />

        <DomeEnvironment still={reducedMotion || reading} />
        <CenterpieceHologram3D
          key={liveData.productName}
          inspectionFinish={inspecting ? finish : undefined}
          hasProduct={liveData.hasProduct}
          productName={liveData.productName}
          supplyChain={liveData.supplyChain}
          hubOverrides={liveData.hubOverrides}
          facingStation={facingStation}
          expandedStations={expandedStations}
          stationAnchors={inspecting ? [] : STATIONS.map((st): CenterpieceStationAnchor => {
            const off = stationOffsets[st.id];
            const isExp = expandedStations.has(st.id);
            const pos = sphericalToCartesian(
              st.yawDeg + (off?.dYaw ?? 0),
              st.pitchDeg + (off?.dPitch ?? 0),
              (isExp ? st.expandedRadius : st.restRadius) + (off?.dRadius ?? 0)
            );
            return { id: st.id, accent: st.accent, position: pos };
          })}
          onInspectInBlueprint={() => focusAndOpenStation("blueprint")}
          onAskAboutPart={(q) => {
            focusAndOpenStation("chat", true);
            callbacks.onAskQuestion(q);
          }}
        />
        <VRFirstPersonRig
          still={reducedMotion}
          stationOffsets={stationOffsets}
          gyroRef={gyroRef}
          gyroEnabled={gyroEnabled}
          flightTargetRef={flightTargetRef}
          targetFovRef={targetFovRef}
          headingElRef={headingElRef}
          depthElRef={depthElRef}
          onFacingStationChange={setFacingStation}
          onTravelStateChange={(away) => {
            setTraveledAway(away);
            if (!away && !flightTargetRef.current) setInspecting(false);
          }}
        />

        {/* 7 Spacious Openable, Draggable Live Dashboards Floating Across Multi-Depth 360° Space */}
        {!inspecting && STATIONS.map((st) => {
          const isExpanded = !isPhone && expandedStations.has(st.id);
          const isFacing = facingStation === st.id;
          const anyExpanded = expandedStations.size > 0;
          const dragHandler = makeHeaderDragHandler(st.id);

          return (
            <AnimatedStationGroup
              key={st.id}
              still={reducedMotion}
              station={st}
              expanded={isExpanded}
              isFacing={isFacing}
              offset={stationOffsets[st.id]}
            >
              <Html
                transform
                zIndexRange={[20, 1]}
                distanceFactor={isExpanded ? focusScale : previewScale}
                position={[0, 0, 0]}
                style={{ pointerEvents: "auto" }}
              >
                <div
                  data-vr-card="true"
                  onPointerDown={(e) => {
                    if (isExpanded) e.stopPropagation();
                  }}
                  className={`${
                    isExpanded ? st.expandedWidthClass : "w-[342px]"
                  } rounded-[20px] border bg-gradient-to-br from-white/[0.055] to-transparent backdrop-blur-xl p-4 transition-colors duration-300 motion-reduce:transition-none ${
                    isExpanded
                      ? "border-[#78D5E3]/35 bg-[#090D13]/92 shadow-[0_26px_72px_rgba(0,0,0,0.65)]"
                      : isFacing
                      ? "border-[#78D5E3]/50 bg-[#0E141C]/90 shadow-[0_26px_72px_rgba(0,0,0,0.85)]"
                      : anyExpanded
                      ? "border-[#1E2936] bg-[#090D13]/70 opacity-45 hover:opacity-100 hover:border-[#78D5E3]/60 shadow-[0_18px_48px_rgba(0,0,0,0.75)]"
                      : "border-[#1E2936] bg-[#090D13]/85 hover:border-[#78D5E3]/60 shadow-[0_26px_72px_rgba(0,0,0,0.85)]"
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
                        <div className="h-[475px]">
                          <SupplyDisplay data={liveData} callbacks={wrappedCallbacks}
                            onCollapse={() => collapseStation("graph")} onDragMove={dragHandler}/>
                        </div>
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
                          className="inline-flex items-center gap-2 text-sm font-semibold"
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
                        <span className="inline-flex items-center gap-1 text-xs font-medium px-2.5 py-1 rounded-full bg-[#F1F5F9]/10 text-[#F1F5F9]">
                          Open <ChevronRight size={13} />
                        </span>
                      </div>

                      {st.id === "globe" && (
                        <div className="rounded-[8px] border border-[#1E2936] bg-[#070A0E]/75 px-3 py-2.5 text-center">
                          <div className="font-mono-code text-sm font-semibold text-[#F1F5F9]">
                            {stats.routeLabel}
                          </div>
                          <div className="text-[11px] text-[#94A3B8] mt-0.5">
                            {stats.stopCount} active stops · {stats.productName}
                          </div>
                        </div>
                      )}

                      {st.id === "blueprint" && (
                        <div className="grid grid-cols-2 gap-1.5">
                          <div className="rounded-[7px] border border-[#1E2936] bg-[#070A0E]/75 px-2.5 py-1.5">
                            <div className="font-mono-code text-base font-semibold text-[#78D5E3]">
                              {stats.partCount}
                            </div>
                            <div className="text-[10px] text-[#94A3B8]">Parts</div>
                          </div>
                          <div className="rounded-[7px] border border-[#1E2936] bg-[#070A0E]/75 px-2.5 py-1.5">
                            <div className="font-mono-code text-base font-semibold text-[#78D5E3]">
                              {Object.keys(liveData.hubOverrides).length}
                            </div>
                            <div className="text-[10px] text-[#94A3B8]">Hub swaps</div>
                          </div>
                        </div>
                      )}

                      {st.id === "multichain" && (
                        <div className="rounded-[8px] border border-[#1E2936] bg-[#070A0E]/75 px-3 py-2 flex items-center justify-between gap-2">
                          <span className="text-xs text-[#F1F5F9]">
                            5-tier flow map
                          </span>
                          <span className="font-mono-code text-[11px] text-[#78D5E3]">
                            2D Chain
                          </span>
                        </div>
                      )}

                      {st.id === "graph" && (
                        <div className="rounded-[8px] border border-[#1E2936] bg-[#070A0E]/75 px-3 py-2 flex items-baseline justify-between">
                          <span className="font-mono-code text-lg font-semibold text-[#F1F5F9]">
                            {stats.nodeCount}
                          </span>
                          <span className="text-[11px] text-[#94A3B8]">
                            orbital nodes
                          </span>
                        </div>
                      )}

                      {st.id === "analytics" && (
                        <div className="grid grid-cols-3 gap-1.5">
                          <div className="rounded-[7px] border border-[#1E2936] bg-[#070A0E]/75 px-2 py-1.5">
                            <div className="font-mono-code text-sm font-semibold text-[#78D5E3]">
                              {stats.activeRules}
                            </div>
                            <div className="text-[10px] text-[#94A3B8]">Rules</div>
                          </div>
                          <div className="rounded-[7px] border border-[#1E2936] bg-[#070A0E]/75 px-2 py-1.5">
                            <div className={`font-mono-code text-sm font-semibold ${stats.liveRecalls > 0 ? "text-[#E53935]" : "text-[#F1F5F9]"}`}>
                              {stats.liveRecalls}
                            </div>
                            <div className="text-[10px] text-[#94A3B8]">Recalls</div>
                          </div>
                          <div className="rounded-[7px] border border-[#1E2936] bg-[#070A0E]/75 px-2 py-1.5">
                            <div className="font-mono-code text-sm font-semibold text-[#94A3B8]">
                              {stats.upcomingCount}
                            </div>
                            <div className="text-[10px] text-[#94A3B8]">Upcoming</div>
                          </div>
                        </div>
                      )}

                      {st.id === "chat" && (
                        <div className="grid gap-1">
                          <div className="text-xs font-semibold text-[#F1F5F9] truncate">
                            {stats.productName}
                          </div>
                          <div className="text-[11px] text-[#94A3B8] line-clamp-2 leading-relaxed">
                            {stats.latestChatLine}
                          </div>
                        </div>
                      )}

                      {st.id === "projects" && (
                        <div className="rounded-[8px] border border-[#1E2936] bg-[#070A0E]/75 px-3 py-2 flex items-center justify-between">
                          <span className="text-xs text-[#F1F5F9]">
                            Projects
                          </span>
                          <span className="font-mono-code text-xs font-semibold text-[#78D5E3]">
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
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 transition-opacity duration-500 motion-reduce:transition-none"
          style={{
            background: "radial-gradient(ellipse at center, transparent 32%, rgba(1,5,14,.85) 100%)",
            opacity: reading ? 0.86 : 0.46,
          }}
        />
      </div>

      <header data-vr-card="true" className={labHeader + " items-center gap-2"}>
        <button type="button" aria-label="Exit VR Lab" onClick={onExit} className={labButton}>
          <ArrowLeft size={16} /> Exit VR Lab
        </button>
        {liveData.hasProduct && !inspecting && !focusSheet && (
          <div className={labTitle + " order-last w-full sm:order-none sm:w-auto sm:max-w-[42vw] sm:ml-3"}>
            {liveData.productPicker}
          </div>
        )}
        <div className="ml-auto flex items-center gap-2">
          {!reading && (inspecting || Boolean(liveData.supplyChain?.components.length)) && (
            <button type="button" aria-pressed={inspecting} onClick={inspecting ? flyBackToCenter : inspectProduct}
              className={labButton + " max-sm:!px-3"}>
              {inspecting ? <RotateCcw size={16} /> : <Box size={16} />}
              {inspecting ? "Back to room" : "Inspect"}
            </button>
          )}
          <button type="button" onClick={onLab} className={labButton + " max-sm:!px-3"}>
            <ChevronLeft size={16} className="text-[#78D5E3]" /> Lab
          </button>
        </div>
      </header>
      {inspecting && (
        <div data-vr-card="true" className="fixed top-[calc(max(28px,env(safe-area-inset-top))+56px)] left-1/2 -translate-x-1/2 z-40 flex gap-1 rounded-xl border border-[#1E2936] bg-[#090D13]/92 p-1">
          {finishes.map(mode => (
            <button key={mode} type="button" aria-pressed={finish === mode} onClick={() => setFinish(mode)} className={labAction}>
              {mode}
            </button>
          ))}
        </div>
      )}
      {focusSheet && (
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
              const curIdx = STATIONS.findIndex((s) => s.id === focusSheet);
              if (curIdx >= 0) {
                const nextIdx =
                  (curIdx + (dx < 0 ? 1 : -1) + STATIONS.length) % STATIONS.length;
                focusAndOpenStation(STATIONS[nextIdx].id, true);
              }
            }
          }}
          className={labSheetPadding + " fixed inset-0 z-[85] [&_.lab-resize]:hidden bg-[#070A0E] px-3.5 pb-3.5 flex flex-col overflow-hidden fade-slide-in"}
        >
          {focusSheet === "globe" && (
            <VRGlobeDashboard
              data={liveData}
              callbacks={wrappedCallbacks}
              onCollapse={() => setFocusSheet(null)}
              fillHeight
            />
          )}
          {focusSheet === "blueprint" && (
            <VRBlueprintDashboard
              data={liveData}
              callbacks={wrappedCallbacks}
              onCollapse={() => setFocusSheet(null)}
              fillHeight
            />
          )}
          {focusSheet === "multichain" && (
            <VRMultiChainDashboard
              data={liveData}
              callbacks={wrappedCallbacks}
              onCollapse={() => setFocusSheet(null)}
              fillHeight
            />
          )}
          {focusSheet === "graph" && (
            <SupplyDisplay
              data={liveData}
              callbacks={wrappedCallbacks}
              onCollapse={() => setFocusSheet(null)}
              fillHeight
            />
          )}
          {focusSheet === "analytics" && (
            <VRAnalyticsDashboard
              data={liveData}
              callbacks={wrappedCallbacks}
              onCollapse={() => setFocusSheet(null)}
              fillHeight
            />
          )}
          {focusSheet === "chat" && (
            <VRChatDashboard
              data={liveData}
              callbacks={wrappedCallbacks}
              onCollapse={() => setFocusSheet(null)}
              fillHeight
            />
          )}
          {focusSheet === "projects" && (
            <VRProjectsDashboard
              data={liveData}
              callbacks={wrappedCallbacks}
              onCollapse={() => setFocusSheet(null)}
              fillHeight
            />
          )}
        </div>
      )}

      {/* Optional station previews keep the center clear while reading. */}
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
          className="fixed left-2.5 top-[88px] bottom-[80px] z-[65] flex flex-col justify-center pointer-events-none"
        >
          {stageRailExpanded ? (
            <div className="pointer-events-auto relative flex flex-col max-h-full">
              <div className="flex items-center justify-between pl-2.5 pr-2 pb-1.5 shrink-0">
                <span className="text-[10px] font-semibold tracking-wide text-[#78D5E3]/90">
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
                        ? "border-[#78D5E3]/55 bg-[#78D5E3]/14 text-[#78D5E3]"
                        : "border-[#1E2936] bg-[#090D13]/92 text-[#94A3B8] hover:text-[#F1F5F9]"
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
                    className="h-5 w-5 rounded-[6px] border border-[#1E2936] bg-[#090D13]/92 text-[#94A3B8] hover:text-[#F1F5F9] hover:border-[#78D5E3]/50 flex items-center justify-center cursor-pointer transition-colors"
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
                  const badgeColor = isFacing || isOpen
                    ? "bg-[#0E141C] border-[#78D5E3]/50 text-[#78D5E3]"
                    : "bg-[#090D13] border-[#1E2936] text-[#94A3B8]";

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
                            className="pointer-events-none absolute left-2.5 top-0 w-[120px] h-[64px] rounded-[10px] border border-[#1E2936] bg-[#070A0E]/70 transition-all duration-200"
                          />
                          <div
                            aria-hidden="true"
                            style={{
                              transform: isHovered
                                ? "rotateY(8deg) translateX(7px) translateY(-1px) scale(0.97)"
                                : "rotateY(22deg) translateX(4px) scale(0.96)",
                              transformOrigin: "left center",
                            }}
                            className="pointer-events-none absolute left-2.5 top-0 w-[120px] h-[64px] rounded-[10px] border border-[#1E2936] bg-[#070A0E]/80 transition-all duration-200"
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
                            ? "border-[#78D5E3]/80 bg-[#0E141C]/95"
                            : isOpen
                            ? "border-[#78D5E3]/60 bg-[#0E141C]/92"
                            : "border-[#1E2936] bg-[#090D13]/92 hover:border-[#78D5E3]/65"
                        }`}
                      >
                        {/* Mini Window Header Bar */}
                        <div className="px-2 py-1 border-b border-white/10 bg-[#070A0E]/85 flex items-center justify-between gap-1 shrink-0">
                          <span className="text-[11px] font-semibold text-[#F1F5F9] truncate">
                            {st.shortLabel}
                          </span>
                          {isOpen && (
                            <span className="h-1.5 w-1.5 rounded-full bg-[#78D5E3] shrink-0" />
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
                                  stroke="#78D5E3"
                                  strokeWidth="1.4"
                                  strokeDasharray="3 2"
                                />
                                <circle cx="10" cy="14" r="2.3" fill="#78D5E3" />
                                <circle cx="78" cy="12" r="2.5" fill="#78D5E3" />
                              </svg>
                              <div className="pl-4 font-mono-code text-[10px] font-semibold text-[#F1F5F9] truncate">
                                {stats.stopCount > 0 ? stats.routeLabel : "No route yet"}
                              </div>
                            </>
                          )}

                          {st.id === "blueprint" && (
                            <>
                              <div className="flex items-center gap-1">
                                <span className="h-2 w-6 rounded-[2px] border border-[#78D5E3]/70 bg-[#78D5E3]/20" />
                                <span className="h-2.5 w-7 rounded-[2px] border border-[#78D5E3]/75 bg-[#78D5E3]/20" />
                                <span className="h-2 w-5 rounded-[2px] border border-[#94A3B8]/65 bg-[#94A3B8]/20" />
                              </div>
                              <div className="pl-4 font-mono-code text-[10px] text-[#94A3B8] truncate">
                                {liveData.hasProduct
                                  ? `${stats.partCount} parts · ${stats.productName}`
                                  : "No product yet"}
                              </div>
                            </>
                          )}

                          {st.id === "multichain" && (
                            <>
                              <svg viewBox="0 0 88 20" className="w-full h-4 block">
                                <line x1="16" y1="6" x2="44" y2="10" stroke="#94A3B8" strokeWidth="1" opacity="0.7" />
                                <line x1="16" y1="15" x2="44" y2="10" stroke="#94A3B8" strokeWidth="1" opacity="0.7" />
                                <line x1="44" y1="10" x2="74" y2="10" stroke="#78D5E3" strokeWidth="1.2" />
                                <rect x="6" y="3" width="14" height="5" rx="1.5" fill="#1E2936" stroke="#94A3B8" strokeWidth="0.7" />
                                <rect x="6" y="12" width="14" height="5" rx="1.5" fill="#1E2936" stroke="#94A3B8" strokeWidth="0.7" />
                                <rect x="36" y="7" width="16" height="6" rx="1.5" fill="#1E2936" stroke="#78D5E3" strokeWidth="0.8" />
                                <rect x="68" y="7" width="14" height="6" rx="1.5" fill="#1E2936" stroke="#78D5E3" strokeWidth="0.8" />
                              </svg>
                              <div className="pl-4 font-mono-code text-[10px] text-[#78D5E3] truncate">
                                5-tier chain
                              </div>
                            </>
                          )}

                          {st.id === "graph" && (
                            <>
                              <svg viewBox="0 0 88 20" className="w-full h-4 block">
                                <ellipse cx="44" cy="10" rx="28" ry="7.5" fill="none" stroke="#78D5E3" strokeWidth="0.8" opacity="0.45" />
                                <ellipse cx="44" cy="10" rx="16" ry="4.5" fill="none" stroke="#78D5E3" strokeWidth="0.8" opacity="0.65" />
                                <circle cx="44" cy="10" r="3" fill="#78D5E3" />
                                <circle cx="19" cy="9" r="1.8" fill="#94A3B8" />
                                <circle cx="67" cy="12" r="1.8" fill="#78D5E3" />
                                <circle cx="54" cy="5" r="1.6" fill="#94A3B8" />
                              </svg>
                              <div className="pl-4 font-mono-code text-[10px] text-[#F1F5F9] truncate">
                                {stats.nodeCount} nodes
                              </div>
                            </>
                          )}

                          {st.id === "analytics" && (
                            <>
                              <div className="flex items-end gap-1 h-4 pl-4">
                                <span className="w-2.5 h-2 rounded-t bg-[#78D5E3]/75" />
                                <span className="w-2.5 h-3.5 rounded-t bg-[#78D5E3]/85" />
                                <span className="w-2.5 h-2.5 rounded-t bg-[#94A3B8]/80" />
                                <span className="w-2.5 h-4 rounded-t bg-[#94A3B8]/80" />
                                <span className="w-2.5 h-3 rounded-t bg-[#78D5E3]/75" />
                              </div>
                              <div className="pl-4 font-mono-code text-[10px] text-[#F1F5F9] truncate">
                                {stats.activeRules} rules · {stats.liveRecalls} alerts
                              </div>
                            </>
                          )}

                          {st.id === "chat" && (
                            <>
                              <div className="grid gap-1">
                                <div className="h-1.5 w-14 rounded-full bg-[#78D5E3]/40 ml-auto" />
                                <div className="h-1.5 w-14 rounded-full bg-[#94A3B8]/35 ml-4" />
                              </div>
                              <div className="pl-4 text-[10px] font-medium text-[#F1F5F9] truncate">
                                {stats.productName}
                              </div>
                            </>
                          )}

                          {st.id === "projects" && (
                            <>
                              <div className="grid gap-1 pl-4">
                                <div className="h-1.5 w-16 rounded bg-[#78D5E3]/35" />
                                <div className="h-1.5 w-12 rounded bg-[#94A3B8]/28" />
                              </div>
                              <div className="pl-4 font-mono-code text-[10px] text-[#F1F5F9] truncate">
                                {liveData.sessions.length} saved
                              </div>
                            </>
                          )}
                        </div>
                      </button>

                      {/* Overlapping Bottom-Left App Icon Badge (macOS Stage Manager Style) */}
                      <div
                        className={`pointer-events-none absolute left-0.5 bottom-0 z-10 h-6 w-6 rounded-[7px] border shadow-md flex items-center justify-center transition-transform duration-200 ${badgeColor} ${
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
                          className="opacity-0 group-hover:opacity-100 absolute right-0 -top-1 z-20 h-4 w-4 rounded-full border border-[#1E2936] bg-[#090D13] text-[#F1F5F9] hover:text-[#78D5E3] flex items-center justify-center cursor-pointer transition-opacity shadow-md"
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
                      behavior: reducedMotion ? "instant" : "smooth",
                    });
                  }}
                  className="mx-auto mt-0.5 px-2 py-0.5 rounded-full border border-[#78D5E3]/35 bg-[#090D13]/92 text-[9px] font-semibold text-[#78D5E3] inline-flex items-center gap-0.5 cursor-pointer hover:border-[#78D5E3] shadow-md"
                >
                  <ChevronDown size={10} />
                  <span>More</span>
                </button>
              )}
            </div>
          ) : (
            <button
              type="button"
              title="Show station previews"
              aria-label="Show screen switcher"
              onClick={() => setStageRailPinned(true)}
              className="pointer-events-auto rounded-xl p-2.5 border border-[#1E2936] bg-[#090D13]/92 backdrop-blur-xl text-[#78D5E3] hover:bg-[#1E2936] cursor-pointer"
            >
              <Layers size={18} />
            </button>
          )}
        </aside>
      )}

      <div
        data-vr-compass="true"
        className="vr-tool-dock fixed left-1/2 -translate-x-1/2 z-[72] flex flex-col items-center gap-3"
      >
        {menu === "stations" && (
          <div className={labDrawer + " grid-cols-2"}>
            <div className="col-span-2 flex items-center justify-between border-b border-[#1E2936] pb-1">
              <button type="button" className={labAction} aria-label="Previous screen" onClick={() => stepStation(-1)}>
                <ChevronLeft size={17} />
              </button>
              <div className="flex items-center gap-2 font-mono-code text-xs">
                <Compass size={15} className="text-[#78D5E3]" />
                <span ref={headingElRef} className="w-8 text-right">0°</span>
                <span ref={depthElRef} className="w-10 text-right text-[#94A3B8]">0.0m</span>
              </div>
              <button type="button" className={labAction} aria-label="Next screen" onClick={() => stepStation(1)}>
                <ChevronRight size={17} />
              </button>
            </div>
            {STATIONS.map((st) => {
              const Icon = STATION_ICONS[st.id];
              const open = expandedStations.has(st.id);
              const facing = facingStation === st.id;
              return (
                <div key={st.id} className={`flex items-center rounded-lg ${facing ? "bg-[#78D5E3]/10" : ""}`}>
                  <button
                    type="button"
                    className={labAction + " flex-1"}
                    aria-current={facing ? "location" : undefined}
                    aria-expanded={open}
                    onClick={() => open && facing ? collapseStation(st.id) : focusAndOpenStation(st.id)}
                  >
                    <Icon size={16} className={open ? "text-[#78D5E3]" : ""} />
                    {st.shortLabel}
                  </button>
                  {open && (
                    <button type="button" aria-label={`Close ${st.shortLabel}`}
                      onClick={() => collapseStation(st.id)} className={labAction}>
                      <X size={14} />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
        {menu === "tools" && (
          <div className={labDrawer + " grid-cols-2"}>
            <button type="button" className={labAction} onClick={() => focusAndOpenStation("graph")}>
              <Layers size={16} /> Compare origins
            </button>
            <button type="button" className={labAction} onClick={() => { toggleOverviewZoom(); setMenu(null); }}>
              {zoomedIn ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
              {zoomedIn ? "Wide view" : "Zoom in"}
            </button>
            {hasCustomLayout && (
              <button type="button" className={labAction} onClick={() => { setStationOffsets({}); setMenu(null); }}>
                <RotateCcw size={16} /> Reset moved panels
              </button>
            )}
            {traveledAway && (
              <button type="button" className={labAction} onClick={() => { flyBackToCenter(); setMenu(null); }}>
                <Navigation size={16} /> Center room
              </button>
            )}
            {reading && (
              <button type="button" className={labAction} onClick={collapseAllStations}>
                <X size={16} /> Close all
              </button>
            )}
          </div>
        )}
        <LabDock {...{ menu, setMenu, gyroEnabled, onToggleGyro }} />
      </div>
    </div>
  );
}
