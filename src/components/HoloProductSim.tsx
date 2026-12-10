import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { Expand, MapPin, RotateCw } from "lucide-react";
import type {
  ComponentOriginItem,
  SupplyChainAnalysis,
} from "../../server/supplyChainEngine.js";

const RISK_BADGE: Record<"low" | "medium" | "high", string> = {
  low: "border-[#34D399]/50 bg-[#0B3328]/85 text-[#A7F3D0]",
  medium: "border-[#F59E0B]/50 bg-[#3B2609]/85 text-[#FDE68A]",
  high: "border-[#F87171]/50 bg-[#3F1215]/85 text-[#FECACA]",
};

interface PartEntry {
  id: string;
  group: THREE.Group;
  restPos: THREE.Vector3;
  explodePos: THREE.Vector3;
  materials: THREE.LineBasicMaterial[];
}

function makeWireMesh(
  geo: THREE.BufferGeometry,
  color: string,
  opacity = 0.85
): { mesh: THREE.LineSegments; mat: THREE.LineBasicMaterial } {
  const edges = new THREE.EdgesGeometry(geo);
  const mat = new THREE.LineBasicMaterial({
    color,
    transparent: true,
    opacity,
  });
  const mesh = new THREE.LineSegments(edges, mat);
  return { mesh, mat };
}

function buildEbikeHolo(scene: THREE.Scene): {
  root: THREE.Group;
  parts: PartEntry[];
  dispose: () => void;
} {
  const root = new THREE.Group();
  const parts: PartEntry[] = [];
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];

  // 1. Alloy Frame & Wheels (comp-frame)
  const frameGroup = new THREE.Group();
  const frameMats: THREE.LineBasicMaterial[] = [];

  const wheelGeo = new THREE.TorusGeometry(0.92, 0.11, 8, 28);
  geos.push(wheelGeo);
  const rearWheel = makeWireMesh(wheelGeo, "#38BDF8", 0.78);
  rearWheel.mesh.position.set(-1.45, -0.45, 0);
  frameMats.push(rearWheel.mat);
  frameGroup.add(rearWheel.mesh);

  const frontWheel = makeWireMesh(wheelGeo, "#38BDF8", 0.78);
  frontWheel.mesh.position.set(1.45, -0.45, 0);
  frameMats.push(frontWheel.mat);
  frameGroup.add(frontWheel.mesh);

  const tubeSpecs: Array<{
    len: number;
    pos: [number, number, number];
    rotZ: number;
  }> = [
    { len: 1.55, pos: [-0.08, 0.42, 0], rotZ: -0.06 }, // top tube
    { len: 1.68, pos: [0.15, -0.02, 0], rotZ: 0.62 }, // down tube
    { len: 1.35, pos: [-0.55, 0.05, 0], rotZ: 0.22 }, // seat tube
    { len: 1.25, pos: [-1.02, -0.45, 0], rotZ: Math.PI / 2 }, // chain stay
    { len: 1.38, pos: [-1.05, 0.02, 0], rotZ: -0.78 }, // seat stay
    { len: 1.48, pos: [1.14, 0.14, 0], rotZ: 0.34 }, // front fork
  ];
  for (const t of tubeSpecs) {
    const g = new THREE.CylinderGeometry(0.055, 0.055, t.len, 8);
    geos.push(g);
    const w = makeWireMesh(g, "#7DD3FC", 0.85);
    w.mesh.position.set(t.pos[0], t.pos[1], t.pos[2]);
    w.mesh.rotation.z = t.rotZ;
    frameMats.push(w.mat);
    frameGroup.add(w.mesh);
  }

  // Handlebars
  const barGeo = new THREE.CylinderGeometry(0.04, 0.04, 0.95, 8);
  geos.push(barGeo);
  const bar = makeWireMesh(barGeo, "#7DD3FC", 0.85);
  bar.mesh.position.set(0.86, 0.86, 0);
  bar.mesh.rotation.x = Math.PI / 2;
  frameMats.push(bar.mat);
  frameGroup.add(bar.mesh);

  root.add(frameGroup);
  parts.push({
    id: "comp-frame",
    group: frameGroup,
    restPos: new THREE.Vector3(0, 0, 0),
    explodePos: new THREE.Vector3(0, 0.68, 0),
    materials: frameMats,
  });

  // 2. Lithium-Ion Battery Pack (comp-cells)
  const batGroup = new THREE.Group();
  const batMats: THREE.LineBasicMaterial[] = [];
  const batGeo = new THREE.BoxGeometry(0.95, 0.32, 0.28);
  geos.push(batGeo);
  const batWire = makeWireMesh(batGeo, "#34D399", 0.95);
  batWire.mesh.rotation.z = 0.62;
  batMats.push(batWire.mat);
  batGroup.add(batWire.mesh);

  const cellGeo = new THREE.CylinderGeometry(0.04, 0.04, 0.22, 8);
  geos.push(cellGeo);
  for (let i = -2; i <= 2; i++) {
    const cell = makeWireMesh(cellGeo, "#6EE7B7", 0.72);
    cell.mesh.position.set(i * 0.14, i * 0.095, 0);
    cell.mesh.rotation.x = Math.PI / 2;
    batMats.push(cell.mat);
    batGroup.add(cell.mesh);
  }
  batGroup.position.set(0.18, 0.04, 0);
  root.add(batGroup);
  parts.push({
    id: "comp-cells",
    group: batGroup,
    restPos: new THREE.Vector3(0.18, 0.04, 0),
    explodePos: new THREE.Vector3(0.65, -0.78, 0.55),
    materials: batMats,
  });

  // 3. Rear Hub Motor & Controller (comp-motor)
  const motorGroup = new THREE.Group();
  const motorMats: THREE.LineBasicMaterial[] = [];
  const hubGeo = new THREE.CylinderGeometry(0.36, 0.36, 0.34, 14);
  geos.push(hubGeo);
  const hub = makeWireMesh(hubGeo, "#F59E0B", 0.95);
  hub.mesh.rotation.x = Math.PI / 2;
  motorMats.push(hub.mat);
  motorGroup.add(hub.mesh);

  const ctrlGeo = new THREE.BoxGeometry(0.42, 0.22, 0.24);
  geos.push(ctrlGeo);
  const ctrl = makeWireMesh(ctrlGeo, "#FBBF24", 0.85);
  ctrl.mesh.position.set(0.62, 0.16, 0);
  motorMats.push(ctrl.mat);
  motorGroup.add(ctrl.mesh);

  motorGroup.position.set(-1.45, -0.45, 0);
  root.add(motorGroup);
  parts.push({
    id: "comp-motor",
    group: motorGroup,
    restPos: new THREE.Vector3(-1.45, -0.45, 0),
    explodePos: new THREE.Vector3(-2.15, -0.95, 0.45),
    materials: motorMats,
  });

  // Base holographic projection ring
  const baseRingGeo = new THREE.TorusGeometry(2.15, 0.015, 8, 64);
  const baseRingMat = new THREE.MeshBasicMaterial({
    color: "#38BDF8",
    transparent: true,
    opacity: 0.4,
  });
  geos.push(baseRingGeo);
  mats.push(baseRingMat);
  const baseRing = new THREE.Mesh(baseRingGeo, baseRingMat);
  baseRing.rotation.x = Math.PI / 2;
  baseRing.position.y = -1.42;
  root.add(baseRing);

  scene.add(root);

  return {
    root,
    parts,
    dispose: () => {
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
      parts.forEach((p) => p.materials.forEach((m) => m.dispose()));
    },
  };
}

function buildChipHolo(scene: THREE.Scene): {
  root: THREE.Group;
  parts: PartEntry[];
  dispose: () => void;
} {
  const root = new THREE.Group();
  const parts: PartEntry[] = [];
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];

  // 1. PCB & Thermal Chassis (comp-pcb)
  const pcbGroup = new THREE.Group();
  const pcbMats: THREE.LineBasicMaterial[] = [];
  const boardGeo = new THREE.BoxGeometry(2.8, 0.14, 2.0);
  geos.push(boardGeo);
  const board = makeWireMesh(boardGeo, "#F59E0B", 0.88);
  pcbMats.push(board.mat);
  pcbGroup.add(board.mesh);

  const finGeo = new THREE.BoxGeometry(2.4, 0.24, 0.06);
  geos.push(finGeo);
  for (let i = -3; i <= 3; i++) {
    const fin = makeWireMesh(finGeo, "#FBBF24", 0.55);
    fin.mesh.position.set(0, -0.22, i * 0.24);
    pcbMats.push(fin.mat);
    pcbGroup.add(fin.mesh);
  }
  pcbGroup.position.set(0, -0.55, 0);
  root.add(pcbGroup);
  parts.push({
    id: "comp-pcb",
    group: pcbGroup,
    restPos: new THREE.Vector3(0, -0.55, 0),
    explodePos: new THREE.Vector3(0, -1.25, 0),
    materials: pcbMats,
  });

  // 2. OSAT Interposer & HBM Stacks (comp-osat)
  const osatGroup = new THREE.Group();
  const osatMats: THREE.LineBasicMaterial[] = [];
  const interGeo = new THREE.BoxGeometry(1.8, 0.12, 1.45);
  geos.push(interGeo);
  const inter = makeWireMesh(interGeo, "#34D399", 0.92);
  osatMats.push(inter.mat);
  osatGroup.add(inter.mesh);

  const hbmGeo = new THREE.BoxGeometry(0.28, 0.22, 0.45);
  geos.push(hbmGeo);
  for (const x of [-0.62, 0.62]) {
    for (const z of [-0.34, 0.34]) {
      const hbm = makeWireMesh(hbmGeo, "#6EE7B7", 0.85);
      hbm.mesh.position.set(x, 0.16, z);
      osatMats.push(hbm.mat);
      osatGroup.add(hbm.mesh);
    }
  }
  osatGroup.position.set(0, -0.1, 0);
  root.add(osatGroup);
  parts.push({
    id: "comp-osat",
    group: osatGroup,
    restPos: new THREE.Vector3(0, -0.1, 0),
    explodePos: new THREE.Vector3(0, 0.05, 0),
    materials: osatMats,
  });

  // 3. Silicon Logic Die (comp-wafer)
  const dieGroup = new THREE.Group();
  const dieMats: THREE.LineBasicMaterial[] = [];
  const dieGeo = new THREE.BoxGeometry(0.88, 0.16, 0.88);
  geos.push(dieGeo);
  const die = makeWireMesh(dieGeo, "#38BDF8", 0.98);
  dieMats.push(die.mat);
  dieGroup.add(die.mesh);

  const coreGeo = new THREE.BoxGeometry(0.22, 0.18, 0.22);
  geos.push(coreGeo);
  for (const x of [-0.22, 0.22]) {
    for (const z of [-0.22, 0.22]) {
      const c = makeWireMesh(coreGeo, "#BAE6FD", 0.8);
      c.mesh.position.set(x, 0.04, z);
      dieMats.push(c.mat);
      dieGroup.add(c.mesh);
    }
  }
  dieGroup.position.set(0, 0.22, 0);
  root.add(dieGroup);
  parts.push({
    id: "comp-wafer",
    group: dieGroup,
    restPos: new THREE.Vector3(0, 0.22, 0),
    explodePos: new THREE.Vector3(0, 1.05, 0),
    materials: dieMats,
  });

  // Base holographic projection ring
  const baseRingGeo = new THREE.TorusGeometry(2.1, 0.015, 8, 64);
  const baseRingMat = new THREE.MeshBasicMaterial({
    color: "#38BDF8",
    transparent: true,
    opacity: 0.4,
  });
  geos.push(baseRingGeo);
  mats.push(baseRingMat);
  const baseRing = new THREE.Mesh(baseRingGeo, baseRingMat);
  baseRing.rotation.x = Math.PI / 2;
  baseRing.position.y = -1.35;
  root.add(baseRing);

  scene.add(root);

  return {
    root,
    parts,
    dispose: () => {
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
      parts.forEach((p) => p.materials.forEach((m) => m.dispose()));
    },
  };
}

export function HoloProductSim({
  supplyChain,
  isSemiconductor,
  onFocusOrigin,
}: {
  supplyChain: SupplyChainAnalysis | null;
  isSemiconductor: boolean;
  onFocusOrigin: (jurisdictionId: string) => void;
}) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const svgOverlayRef = useRef<SVGSVGElement | null>(null);
  const [exploded, setExploded] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const explodedRef = useRef(exploded);
  explodedRef.current = exploded;
  const selectedIdRef = useRef(selectedId);
  selectedIdRef.current = selectedId;

  const components: ComponentOriginItem[] = supplyChain?.components ?? [];
  const activeComp =
    components.find((c) => c.id === selectedId) ?? components[0] ?? null;

  useEffect(() => {
    if (components.length > 0 && !components.some((c) => c.id === selectedId)) {
      setSelectedId(components[0].id);
    }
  }, [components, selectedId]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const width = Math.max(240, container.clientWidth || 340);
    const height = Math.max(180, container.clientHeight || 220);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 100);
    camera.position.set(0, 0.85, 5.4);
    camera.lookAt(0, -0.1, 0);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(width, height);
      container.innerHTML = "";
      container.appendChild(renderer.domElement);
    } catch {
      return;
    }

    const holo = isSemiconductor
      ? buildChipHolo(scene)
      : buildEbikeHolo(scene);

    let dragging = false;
    let prevX = 0;
    let prevY = 0;
    let rotY = 0.35;
    let rotX = 0.16;

    const onDown = (e: PointerEvent) => {
      dragging = true;
      prevX = e.clientX;
      prevY = e.clientY;
    };
    const onMove = (e: PointerEvent) => {
      if (!dragging) return;
      rotY += (e.clientX - prevX) * 0.012;
      rotX = Math.max(-0.7, Math.min(0.7, rotX + (e.clientY - prevY) * 0.01));
      prevX = e.clientX;
      prevY = e.clientY;
    };
    const onUp = () => {
      dragging = false;
    };

    const dom = renderer.domElement;
    dom.style.cursor = "grab";
    dom.addEventListener("pointerdown", onDown);
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);

    let raf = 0;
    const tmpVec = new THREE.Vector3();
    const labelMap: Record<string, { short: string; side: "left" | "right"; ySlot: number }> =
      isSemiconductor
        ? {
            "comp-wafer": { short: "SILICON DIE · TW", side: "right", ySlot: 24 },
            "comp-osat": { short: "OSAT & HBM · SG", side: "left", ySlot: 52 },
            "comp-pcb": { short: "PCB & CHASSIS · CN", side: "right", ySlot: 80 },
          }
        : {
            "comp-frame": { short: "ALLOY FRAME · TW", side: "right", ySlot: 24 },
            "comp-cells": { short: "LI-ION PACK · CN", side: "right", ySlot: 58 },
            "comp-motor": { short: "HUB MOTOR · CN", side: "left", ySlot: 76 },
          };

    const animate = () => {
      if (!dragging) rotY += 0.005;
      holo.root.rotation.y = rotY;
      holo.root.rotation.x = rotX;

      for (const p of holo.parts) {
        const target = explodedRef.current ? p.explodePos : p.restPos;
        p.group.position.lerp(target, 0.08);
        const isSel =
          !selectedIdRef.current || selectedIdRef.current === p.id;
        for (const m of p.materials) {
          m.opacity = isSel ? 0.96 : 0.25;
        }
      }

      renderer.render(scene, camera);

      // Live 3D-tracked blueprint callout leader lines
      const svg = svgOverlayRef.current;
      if (svg) {
        for (const p of holo.parts) {
          const meta = labelMap[p.id];
          if (!meta) continue;
          p.group.getWorldPosition(tmpVec);
          tmpVec.project(camera);
          const px = Math.max(10, Math.min(90, (tmpVec.x * 0.5 + 0.5) * 100));
          const py = Math.max(12, Math.min(88, (-tmpVec.y * 0.5 + 0.5) * 100));
          const elbowX = meta.side === "right" ? 72 : 28;
          const endX = meta.side === "right" ? 96 : 4;
          const poly = svg.querySelector(`[data-callout-line="${p.id}"]`);
          const dot = svg.querySelector(`[data-callout-dot="${p.id}"]`);
          if (poly) {
            poly.setAttribute(
              "points",
              `${px.toFixed(1)},${py.toFixed(1)} ${elbowX},${meta.ySlot} ${endX},${meta.ySlot}`
            );
          }
          if (dot) {
            dot.setAttribute("cx", px.toFixed(1));
            dot.setAttribute("cy", py.toFixed(1));
          }
        }
      }

      raf = requestAnimationFrame(animate);
    };
    raf = requestAnimationFrame(animate);

    const ro = new ResizeObserver((entries) => {
      const e = entries[0];
      if (!e || e.contentRect.width < 40 || e.contentRect.height < 40) return;
      const w = Math.round(e.contentRect.width);
      const h = Math.round(e.contentRect.height);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    ro.observe(container);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      dom.removeEventListener("pointerdown", onDown);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      holo.dispose();
      renderer.dispose();
    };
  }, [isSemiconductor]);

  const calloutDefs = isSemiconductor
    ? [
        { id: "comp-wafer", label: "SILICON DIE", code: "TW", side: "right" as const, y: 24 },
        { id: "comp-osat", label: "OSAT & HBM", code: "SG", side: "left" as const, y: 52 },
        { id: "comp-pcb", label: "PCB CHASSIS", code: "CN", side: "right" as const, y: 80 },
      ]
    : [
        { id: "comp-frame", label: "ALLOY FRAME", code: "TW", side: "right" as const, y: 24 },
        { id: "comp-cells", label: "LI-ION PACK", code: "CN", side: "right" as const, y: 58 },
        { id: "comp-motor", label: "HUB MOTOR", code: "CN", side: "left" as const, y: 76 },
      ];

  return (
    <div className="flex flex-col gap-2.5 h-full">
      {/* Interactive 3D Blueprint Wireframe Stage with Live Callout Annotations */}
      <div className="relative h-[220px] w-full rounded-[8px] border border-[#38BDF8]/35 bg-[#061322] overflow-hidden shrink-0">
        {/* Blueprint SVG Grid */}
        <svg
          className="pointer-events-none absolute inset-0 w-full h-full opacity-35"
          width="100%"
          height="100%"
        >
          <defs>
            <pattern
              id="holo-blueprint-grid"
              width="18"
              height="18"
              patternUnits="userSpaceOnUse"
            >
              <path
                d="M 18 0 L 0 0 0 18"
                fill="none"
                stroke="#38BDF8"
                strokeOpacity="0.28"
                strokeWidth="0.75"
              />
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill="url(#holo-blueprint-grid)" />
        </svg>

        <div ref={mountRef} className="relative w-full h-full" />

        {/* Live 3D-tracked Engineering Callout Leader Lines */}
        <svg
          ref={svgOverlayRef}
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          className="pointer-events-none absolute inset-0 w-full h-full"
        >
          {calloutDefs.map((c) => {
            const isSel = activeComp?.id === c.id;
            const stroke = isSel ? "#34D399" : "#7DD3FC";
            return (
              <g key={c.id} opacity={isSel ? 0.95 : 0.6}>
                <polyline
                  data-callout-line={c.id}
                  points="50,50 72,24 96,24"
                  fill="none"
                  stroke={stroke}
                  strokeWidth="0.45"
                />
                <circle
                  data-callout-dot={c.id}
                  cx="50"
                  cy="50"
                  r="1.15"
                  fill={stroke}
                />
              </g>
            );
          })}
        </svg>

        {/* Clickable Callout Labels */}
        {calloutDefs.map((c) => {
          const isSel = activeComp?.id === c.id;
          return (
            <button
              key={c.id}
              type="button"
              onClick={() => setSelectedId(c.id)}
              style={{ top: `${c.y - 7}%` }}
              className={`absolute ${
                c.side === "right" ? "right-1.5 text-right" : "left-1.5 text-left"
              } px-1.5 py-0.5 rounded-[4px] border font-mono-code text-[9px] font-semibold cursor-pointer transition-colors ${
                isSel
                  ? "border-[#34D399] bg-[#0B3328]/90 text-[#A7F3D0]"
                  : "border-[#38BDF8]/35 bg-[#061322]/85 text-[#BAE6FD] hover:border-[#38BDF8]"
              }`}
            >
              {c.label} [{c.code}]
            </button>
          );
        })}

        <div className="absolute top-2 left-2 flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setExploded((v) => !v)}
            className={`px-2 py-1 rounded-[6px] border text-[11px] font-semibold flex items-center gap-1 cursor-pointer transition-colors ${
              exploded
                ? "border-[#34D399] bg-[#0B3328]/90 text-[#A7F3D0]"
                : "border-[#38BDF8]/40 bg-[#08131E]/85 text-[#BAE6FD]"
            }`}
          >
            <Expand size={11} />
            <span>{exploded ? "Exploded" : "Assembled"}</span>
          </button>
        </div>
        <div className="pointer-events-none absolute bottom-1.5 left-2 flex items-center gap-1 text-[10px] text-[#7DD3FC]/80">
          <RotateCw size={10} />
          <span>Drag to spin 3D</span>
        </div>
      </div>

      {/* Component Selector Chips */}
      <div className="flex flex-wrap gap-1.5 shrink-0">
        {components.map((comp) => {
          const isActive = activeComp?.id === comp.id;
          return (
            <button
              key={comp.id}
              type="button"
              onClick={() => setSelectedId(comp.id)}
              className={`px-2.5 py-1 rounded-[6px] border text-[11px] font-semibold cursor-pointer transition-colors ${
                isActive
                  ? "border-[#38BDF8] bg-[#0E2B40] text-[#E6F4F8]"
                  : "border-[#38BDF8]/25 bg-[#0A1A28]/80 text-[#94B8CD] hover:border-[#38BDF8]/55"
              }`}
            >
              {comp.component}
            </button>
          );
        })}
      </div>

      {/* Selected Component Raw Material Breakdown */}
      {activeComp && (
        <div className="flex-1 overflow-y-auto grid gap-2 content-start pr-0.5">
          <div className="rounded-[8px] border border-[#38BDF8]/25 bg-[#0A1A28]/85 p-2.5 grid gap-1">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#E6F4F8]">
                {activeComp.component}
              </span>
              <button
                type="button"
                onClick={() => onFocusOrigin(activeComp.primaryOriginId)}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[6px] border border-[#38BDF8]/45 bg-[#0C2A3E] text-[10px] font-semibold text-[#BAE6FD] hover:bg-[#133C57] cursor-pointer"
              >
                <MapPin size={10} />
                <span>{activeComp.primaryOriginName}</span>
              </button>
            </div>
            <span className="text-[11px] text-[#94B8CD] leading-snug">
              {activeComp.tariffNote}
            </span>
          </div>

          <div className="grid gap-1.5">
            <span className="text-[11px] font-semibold text-[#BAE6FD]">
              Raw materials required
            </span>
            {activeComp.rawMaterials.map((mat) => (
              <button
                key={mat.name}
                type="button"
                onClick={() => onFocusOrigin(mat.originId)}
                className="w-full rounded-[7px] border border-[#38BDF8]/20 bg-[#07131E]/90 hover:border-[#38BDF8]/55 px-2.5 py-1.5 flex items-center justify-between gap-2 text-left cursor-pointer transition-colors"
              >
                <div className="min-w-0">
                  <div className="text-xs font-medium text-[#E6F4F8] truncate">
                    {mat.name}
                  </div>
                  <div className="text-[10px] text-[#7DD3FC]">{mat.origin}</div>
                </div>
                <span
                  className={`px-1.5 py-0.5 rounded-[5px] border text-[10px] font-semibold shrink-0 ${RISK_BADGE[mat.riskLevel]}`}
                >
                  {mat.riskLevel}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
